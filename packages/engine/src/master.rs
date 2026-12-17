//! The master's last stage, after the master fader: what keeps the mix from ever clipping.
//!
//! 1. A soft clipper, run at 2× the sample rate (half-band up, clip, half-band down) so its edges don't
//!    fold back as aliasing. It leaves everything under −3 dBFS untouched and rounds the peaks above it
//!    towards 0 dBFS (a tanh knee): fast drum transients lose a dB or two without the limiter pumping.
//! 2. A look-ahead, stereo-linked limiter with a true-peak detector (4× interpolation, as ITU-R BS.1770
//!    measures it): the gain falls to what the coming peak needs before the peak arrives, so the output's
//!    true peak stays under −1 dBTP, the ceiling streaming services ask for. Gain path: the required gain,
//!    held at its minimum over the look-ahead window, a release glide, then a moving average as long as
//!    the window (Giannoulis, Massberg & Reiss's smooth branching-free design; FabFilter Pro-L style).
//!
//! 0. (with the low-end switch) Mono under 120 Hz: the side signal goes through a 2-pole high-pass.
//!
//! Latency: 31.5 + 31.5 samples (clipper's filters) + the look-ahead. Everything is fixed-size: no allocation.

use crate::dsp::halfband::{Decimator, Interpolator};
use crate::dsp::one_pole_coef;

/// Look-ahead and averaging window, in samples (1 ms at 48 kHz).
const LA: usize = 48;
/// Taps a phase of the true-peak detector's interpolator.
const TP_TAPS: usize = 16;
/// Hold window: the look-ahead plus the detector's own spread, so a peak is seen for a whole average.
const HOLD: usize = LA + TP_TAPS;
/// The audio waits for the gain. A sample s is seen by the detector from step s (its own value) to step
/// s + TP_TAPS (the last interpolation it is part of); the gain at step i averages the held minimum of steps
/// i − LA + 1 … i, each over its last HOLD steps, and all of those windows share steps i − HOLD + 1 … i − LA + 1:
/// exactly where s's detections fall when s = i − HOLD + 1.
const DELAY: usize = HOLD - 1;
/// Ceiling: −1 dBTP, aimed a little lower (−1.3 dB) for the small overshoot of a moving gain.
pub const CEILING_DB: f32 = -1.0;
const AIM: f32 = 0.8610; // 10^(−1.3 / 20)
/// The clipper's knee: linear below, tanh-rounded above, never past 1.
const KNEE: f32 = 0.7079; // −3 dBFS

#[inline(always)]
fn soft_clip(x: f32) -> f32 {
    let a = x.abs();
    if a <= KNEE {
        x
    } else {
        let r = 1.0 - KNEE;
        let y = KNEE + r * libm::tanhf((a - KNEE) / r);
        if x < 0.0 {
            -y
        } else {
            y
        }
    }
}

pub struct Glue {
    pub on: bool,
    /// Mono under 120 Hz (the side signal high-passed): bass and kick sit in the middle, on any speaker.
    pub mono_low: bool,
    side_lp: (f32, f32),
    mono_a: (f32, f32, f32),
    up: [Interpolator; 2],
    down: [Decimator; 2],
    /// The odd 2× sample waiting for its pair.
    odd: [f32; 2],
    /// 4-phase true-peak FIR (TP_TAPS taps a phase) and its input history per side.
    tp: [[f32; TP_TAPS]; 4],
    hist: [[f32; TP_TAPS]; 2],
    /// Audio delay lines, a ring each.
    line: [[f32; DELAY]; 2],
    /// Required gains over the hold window (a ring) for the running minimum.
    req: [f32; HOLD],
    /// Recent smoothed gains (a ring) and their sum, for the moving average.
    avg: [f32; LA],
    sum: f64,
    pos: usize,
    held: f32,
    rel: f32,
    /// Lowest gain since the meters were last read (1 = no limiting).
    pub min_gain: f32,
}

impl Glue {
    pub fn new(sample_rate: f32) -> Glue {
        // 4× interpolation taps: windowed sinc (Blackman), phase p = offset p/4
        let mut tp = [[0.0f32; TP_TAPS]; 4];
        let n = TP_TAPS * 4;
        let c = (n as f32 - 1.0) / 2.0;
        for k in 0..n {
            let t = (k as f32 - c) / 4.0;
            let sinc = if t.abs() < 1e-6 { 1.0 } else { libm::sinf(core::f32::consts::PI * t) / (core::f32::consts::PI * t) };
            let x = k as f32 / (n as f32 - 1.0);
            let w = 0.42 - 0.5 * libm::cosf(core::f32::consts::TAU * x) + 0.08 * libm::cosf(2.0 * core::f32::consts::TAU * x);
            tp[k % 4][k / 4] = sinc * w;
        }
        Glue {
            on: true,
            mono_low: true,
            side_lp: (0.0, 0.0),
            mono_a: {
                let g = libm::tanf(core::f32::consts::PI * 120.0 / sample_rate);
                let a1 = 1.0 / (1.0 + g * (g + core::f32::consts::SQRT_2));
                (a1, g * a1, g * g * a1)
            },
            up: [Interpolator::new(), Interpolator::new()],
            down: [Decimator::new(), Decimator::new()],
            odd: [0.0; 2],
            tp,
            hist: [[0.0; TP_TAPS]; 2],
            line: [[0.0; DELAY]; 2],
            req: [1.0; HOLD],
            avg: [1.0; LA],
            sum: LA as f64,
            pos: 0,
            held: 1.0,
            rel: one_pole_coef(0.12, sample_rate),
            min_gain: 1.0,
        }
    }

    #[inline(always)]
    fn true_peak(&self, side: usize) -> f32 {
        let h = &self.hist[side];
        let mut m = 0.0f32;
        for ph in &self.tp {
            let mut s = 0.0;
            for k in 0..TP_TAPS {
                s += ph[k] * h[k];
            }
            m = m.max(s.abs());
        }
        m
    }

    /// In place, after the master fader.
    pub fn process(&mut self, left: &mut [f32], right: &mut [f32]) {
        if self.mono_low {
            let (a1, a2, a3) = self.mono_a;
            let (mut s1, mut s2) = self.side_lp;
            for (l, r) in left.iter_mut().zip(right.iter_mut()) {
                let (m, sd) = (0.5 * (*l + *r), 0.5 * (*l - *r));
                let v3 = sd - s2;
                let v1 = a1 * s1 + a2 * v3;
                let v2 = s2 + a2 * s1 + a3 * v3;
                s1 = 2.0 * v1 - s1;
                s2 = 2.0 * v2 - s2;
                let sd = sd - v2;
                *l = m + sd;
                *r = m - sd;
            }
            self.side_lp = (if s1.abs() < 1e-20 { 0.0 } else { s1 }, if s2.abs() < 1e-20 { 0.0 } else { s2 });
        }
        if !self.on {
            return;
        }
        let mut lo = self.min_gain;
        for (l, r) in left.iter_mut().zip(right.iter_mut()) {
            // 1. the clipper at 2×
            let mut x = [*l, *r];
            for s in 0..2 {
                // the decimator takes the last odd sample with this even one: a whole-sample delay (63), not 62.5
                let (a, b) = self.up[s].process(x[s]);
                x[s] = self.down[s].process(self.odd[s], soft_clip(a));
                self.odd[s] = soft_clip(b);
            }
            // 2. the detector: newest sample at the end of the history
            let mut pk = 0.0f32;
            for s in 0..2 {
                self.hist[s].copy_within(1.., 0);
                self.hist[s][TP_TAPS - 1] = x[s];
                pk = pk.max(self.true_peak(s)).max(x[s].abs());
            }
            let need = if pk > AIM { AIM / pk } else { 1.0 };
            // hold the minimum over the window, glide back up slowly, average over the look-ahead
            let i = self.pos;
            self.req[i % HOLD] = need;
            let mut m = 1.0f32;
            for g in &self.req {
                m = m.min(*g);
            }
            self.held = if m < self.held { m } else { self.held + (m - self.held) * self.rel };
            let j = i % LA;
            self.sum += (self.held - self.avg[j]) as f64;
            self.avg[j] = self.held;
            let g = (self.sum / LA as f64) as f32;
            lo = lo.min(g);
            // 3. the delayed audio, through the gain
            let d = i % DELAY;
            let (ol, or) = (self.line[0][d], self.line[1][d]);
            self.line[0][d] = x[0];
            self.line[1][d] = x[1];
            *l = ol * g;
            *r = or * g;
            // the running sum drifts by rounding: rebuild it once a window
            self.pos = (i + 1) % (HOLD * LA * DELAY);
            if j == LA - 1 {
                self.sum = self.avg.iter().map(|v| *v as f64).sum();
            }
        }
        self.min_gain = lo;
    }
}

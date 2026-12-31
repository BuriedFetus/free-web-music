//! Distortion, four ways:
//! - Warm: one soft, slightly lopsided bend (even harmonics, like a tube). The lows go in softer and come back after, so
//!   a bass keeps its weight.
//! - Fuzz: two bends in a row and a dip in the mids after them, thick and singing.
//! - Hard: cut off flat, with its lows kept: drums, acid.
//! - Fold: what goes over the top comes back down; the more Drive, the more folds. Metallic.
//!
//! Clean of digital fizz two ways at once: at twice the rate, and each bend gives the average of its curve between two
//! samples instead of a point on it ("antiderivative antialiasing"). All four averages are written so nothing divides by
//! a tiny difference.
//!
//! The volume is matched by itself from the settings, never from the sound (as the Compressor's): Drive makes it
//! dirtier, not louder. It sounds 63 samples late; the dry part of Mix waits for it.

use super::line::{lp_coef, one_pole};
use super::swap::Swap;
use crate::dsp::halfband::{Decimator, Interpolator};
use crate::dsp::{biquad::Biquad, flush, one_pole_coef, powf, sinf, smooth::Smoother, TAU};

pub const WARM: u8 = 0;
pub const FUZZ: u8 = 1;
pub const HARD: u8 = 2;
pub const FOLD: u8 = 3;

const LATE: usize = 63;
/// Warm's lean, and what it gives with nothing coming in.
const LEAN: f32 = 0.35;
const LEAN0: f32 = 0.330_350_4; // LEAN / sqrt(1 + LEAN²)
/// Fuzz: how hard the first bend drives the second.
const SECOND: f32 = 4.0;
/// The level (peak) the volume is matched at: a typical instrument.
const REF: f32 = 0.25;

/// Drive (0..1) as gain into the bend.
pub fn gain(style: u8, drive: f32) -> f32 {
    let d = drive.clamp(0.0, 1.0);
    match style {
        FUZZ => 3.0 * powf(10.0, d * 1.5),
        HARD => powf(10.0, d * 1.9),
        FOLD => 1.5 * powf(10.0, d * 1.5),
        _ => powf(10.0, d * 1.7),
    }
}
fn soft(x: f32) -> f32 {
    x / libm::sqrtf(1.0 + x * x)
}
/// The bend itself (the picture and the volume match).
pub fn curve(style: u8, x: f32) -> f32 {
    match style {
        FUZZ => soft(SECOND * soft(x)),
        HARD => x.clamp(-1.0, 1.0),
        FOLD => sinf(x),
        _ => soft(x + LEAN) - LEAN0,
    }
}
/// `soft`, averaged from `a` to `b`.
#[inline(always)]
fn soft_avg(a: f32, b: f32) -> f32 {
    (a + b) / (libm::sqrtf(1.0 + a * a) + libm::sqrtf(1.0 + b * b))
}
#[inline(always)]
fn hard_avg(a: f32, b: f32) -> f32 {
    let (lo, hi) = (a.min(b), a.max(b));
    if hi - lo < 1e-4 {
        return (0.5 * (a + b)).clamp(-1.0, 1.0);
    }
    let (l, h) = (lo.clamp(-1.0, 1.0), hi.clamp(-1.0, 1.0));
    // its flat bottom, its slope, its flat top
    ((h - l) * (h + l) * 0.5 - (hi.min(-1.0) - lo).max(0.0) + (hi - lo.max(1.0)).max(0.0)) / (hi - lo)
}
#[inline(always)]
fn fold_avg(a: f32, b: f32) -> f32 {
    let h = 0.5 * (b - a);
    sinf(0.5 * (a + b)) * if h.abs() < 1e-3 { 1.0 } else { sinf(h) / h }
}

struct Side {
    up: Interpolator,
    down: Decimator,
    late: [f32; LATE],
    held: f32,
    low: f32,
    x: f32,
    mid: f32,
    y: f32,
    dc: f32,
    body: f32,
    scoop: Biquad,
    top: [f32; 2],
}

pub struct Dist {
    fs: f32,
    drive: f32,
    side: [Side; 2],
    at: usize,
    style: Swap,
    s_gain: Smoother,
    s_level: Smoother,
    s_tone: Smoother,
    s_mix: Smoother,
    glide: f32,
    low_c: [f32; 4],
    body_c: [f32; 4],
    mid_c: f32,
    dc_c: f32,
}

impl Dist {
    pub fn new(fs: f32) -> Dist {
        let side = || {
            let mut scoop = Biquad::new();
            scoop.peaking(650.0, 0.6, -8.0, fs);
            Side { up: Interpolator::new(), down: Decimator::new(), late: [0.0; LATE], held: 0.0, low: 0.0, x: 0.0, mid: 0.0, y: 0.0, dc: 0.0, body: 0.0, scoop, top: [0.0; 2] }
        };
        let lows = [180.0, 60.0, 120.0, 20.0];
        let mut d = Dist {
            fs,
            drive: 0.4,
            side: [side(), side()],
            at: 0,
            style: Swap::new(fs),
            s_gain: Smoother::new(1.0),
            s_level: Smoother::new(1.0),
            s_tone: Smoother::new(lp_coef(20000.0, fs)),
            s_mix: Smoother::new(1.0),
            glide: one_pole_coef(0.015, fs),
            low_c: lows.map(|f| lp_coef(f, fs)),
            body_c: lows.map(|f| lp_coef(f * 0.5, fs)),
            mid_c: lp_coef(40.0, fs * 2.0),
            dc_c: lp_coef(8.0, fs),
        };
        d.aim();
        d.settle();
        d
    }
    /// Tone (0..1) in Hz: 400 Hz … 20 kHz.
    pub fn tone_hz(v: f32) -> f32 {
        400.0 * powf(50.0, v.clamp(0.0, 1.0))
    }
    fn aim(&mut self) {
        let st = self.style.now;
        let g = gain(st, self.drive);
        self.s_gain.target = g;
        // what brings a tone of this level back to how loud it was
        let back = |level: f32| {
            let mut sum = 0.0;
            for i in 0..32 {
                let y = curve(st, level * g * sinf(TAU * (i as f32 + 0.5) / 32.0));
                sum += y * y;
            }
            level / libm::sqrtf(sum / 16.0).max(1e-6)
        };
        let loud = back(REF);
        self.s_level.target = loud * match st {
            FUZZ => 1.2, // its dip takes some away again
            FOLD => powf(back(REF / 3.0) / loud, 0.4), // quiet notes come out as loud as loud ones: meet them part of the way
            _ => 1.0,
        };
    }
    pub fn set(&mut self, p: u32, v: f32) {
        use super::insert::param::*;
        match p {
            DS_STYLE => self.style.set((v.max(0.0) as u8).min(FOLD)),
            DS_DRIVE => self.drive = v,
            DS_TONE => self.s_tone.target = lp_coef(Self::tone_hz(v), self.fs),
            DS_MIX => self.s_mix.target = v.clamp(0.0, 1.0),
            _ => return,
        }
        self.aim();
    }
    pub fn settle(&mut self) {
        self.style.settle();
        self.aim();
        self.jump();
        for s in [&mut self.s_tone, &mut self.s_mix] {
            s.value = s.target;
        }
    }
    fn jump(&mut self) {
        for s in [&mut self.s_gain, &mut self.s_level] {
            s.value = s.target;
        }
    }

    pub fn process(&mut self, l: &mut [f32], r: &mut [f32]) {
        let c = self.glide;
        for (a, b) in l.iter_mut().zip(r.iter_mut()) {
            let (gate, changed) = self.style.tick();
            if changed {
                self.aim();
                self.jump();
            }
            let st = self.style.now;
            let (gain, level, tone, mix) = (self.s_gain.next(c), self.s_level.next(c) * gate, self.s_tone.next(c), self.s_mix.next(c));
            let (low_c, body_c) = (self.low_c[st as usize], self.body_c[st as usize]);
            for (s, io) in self.side.iter_mut().zip([a, b]) {
                let low = one_pole(&mut s.low, *io, low_c);
                let x = match st {
                    WARM | HARD => *io - 0.5 * low,
                    FUZZ => *io - low,
                    _ => *io,
                } * gain;
                let (e, o) = s.up.process(x);
                let mut bend = |x: f32| {
                    let was = core::mem::replace(&mut s.x, x);
                    match st {
                        WARM => soft_avg(was + LEAN, x + LEAN) - LEAN0,
                        HARD => hard_avg(was, x),
                        FOLD => fold_avg(was, x),
                        _ => {
                            let m = soft_avg(was, x);
                            let y = SECOND * (m - one_pole(&mut s.mid, m, self.mid_c));
                            soft_avg(core::mem::replace(&mut s.y, y), y)
                        }
                    }
                };
                let (e, o) = (bend(e), bend(o));
                let mut y = s.down.process(core::mem::replace(&mut s.held, o), e);
                y -= one_pole(&mut s.dc, y, self.dc_c);
                match st {
                    WARM | HARD => y += one_pole(&mut s.body, y, body_c), // the lows it did not hear come back
                    FUZZ => y = s.scoop.process(y),
                    _ => {}
                }
                y = one_pole(&mut s.top[0], y, tone);
                y = one_pole(&mut s.top[1], y, tone);
                let dry = core::mem::replace(&mut s.late[self.at], *io);
                *io = flush(dry + (y * level - dry) * mix);
            }
            self.at = (self.at + 1) % LATE;
        }
    }
}

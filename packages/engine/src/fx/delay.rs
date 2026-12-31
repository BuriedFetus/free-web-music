//! Delay: stereo echoes that follow the tempo (the host sends the time in seconds).
//! Each repeat passes a low cut (80 Hz), the Tone low-pass and a soft saturator, so the echoes
//! darken and blur like an analog delay and high feedback can never run away. Ping-pong feeds the
//! input to the left side and crosses every repeat to the other side. A time change glides.
//!
//! That is the Analog style, and what an instrument's own echo uses. The Delay effect has three more, on the same lines:
//! - Digital: clean repeats. Nothing is worn down but what Tone takes, and a new time crossfades instead of sliding.
//! - Tape: the repeats waver (wow, flutter and a slow drift: Wobble), lose highs and body, and press into the tape.
//! - Reverse: the last echo-time of sound, played backwards, again and again.
//! Changing style dips the echoes for ~20 ms; what is in the lines carries on in the new style.

use super::line::{lp_coef, one_pole, Line};
use crate::dsp::{sat, sinf, smooth::Smoother, TAU};

pub const ANALOG: u8 = 0;
pub const DIGITAL: u8 = 1;
pub const TAPE: u8 = 2;
pub const REVERSE: u8 = 3;

pub const MAX_SECONDS: f32 = 2.0;

pub struct Delay {
    fs: f32,
    l: Line,
    r: Line,
    lp: [f32; 2],
    hp: [f32; 2],
    pub time: f32,
    pub feedback: f32,
    pub tone: f32,
    pub ping_pong: bool,
    pub ret: f32,
    pub on: bool,
    pub style: u8,
    /// Tape: how much it wavers (0..1).
    pub wobble: f32,
    /// The style that is heard; `vol` dips the echoes while it changes.
    now: u8,
    vol: f32,
    step: f32,
    lp2: [f32; 2],
    /// Digital: the time it plays, the one it fades to, and how far it is.
    from: f32,
    to: f32,
    cross: f32,
    /// Tape: wow, flutter (0..1 of a turn), and the drift.
    turn: [f32; 2],
    drift: [f32; 2],
    seed: u32,
    /// Reverse: its piece in samples, and where in it (two pieces long).
    piece: f32,
    at: f32,
    t: Smoother,
    fb: Smoother,
    gain: Smoother,
    input: Smoother,
    tone_c: f32,
    hp_c: f32,
    coef: f32,
    glide: f32,
}

impl Delay {
    pub fn new(fs: f32) -> Delay {
        Delay::with_max(fs, MAX_SECONDS)
    }

    /// Delay memory a full one takes (samples).
    pub fn mem_size(fs: f32) -> usize {
        2 * ((MAX_SECONDS * fs) as usize + 8)
    }

    /// A delay that holds at most `seconds` (less memory, for an instrument's own echo).
    pub fn with_max(fs: f32, seconds: f32) -> Delay {
        let max = (seconds.clamp(0.05, MAX_SECONDS) * fs) as usize + 4;
        let mut d = Delay {
            fs,
            l: Line::new(max),
            r: Line::new(max),
            lp: [0.0; 2],
            hp: [0.0; 2],
            time: 0.4,
            feedback: 0.45,
            tone: 0.55,
            ping_pong: true,
            ret: 0.6,
            on: true,
            style: ANALOG,
            wobble: 0.35,
            now: ANALOG,
            vol: 1.0,
            step: 1.0 / (0.012 * fs),
            lp2: [0.0; 2],
            from: 0.4 * fs,
            to: 0.4 * fs,
            cross: 1.0,
            turn: [0.0; 2],
            drift: [0.0; 2],
            seed: 0x2545_f491,
            piece: 0.4 * fs,
            at: 0.0,
            t: Smoother::new(0.4 * fs),
            fb: Smoother::new(0.4),
            gain: Smoother::new(0.6),
            input: Smoother::new(1.0),
            tone_c: 0.5,
            hp_c: lp_coef(80.0, fs),
            coef: crate::dsp::one_pole_coef(0.01, fs),
            glide: crate::dsp::one_pole_coef(0.08, fs),
        };
        d.update();
        d
    }

    /// Tone (0..1) to the repeats' cutoff in Hz: 500 Hz … 14 kHz.
    pub fn tone_hz(tone: f32) -> f32 {
        500.0 * crate::dsp::powf(28.0, tone.clamp(0.0, 1.0))
    }

    pub fn update(&mut self) {
        self.t.target = (self.time.clamp(0.01, MAX_SECONDS) * self.fs).min((self.l.len() - 4) as f32);
        self.fb.target = self.feedback.clamp(0.0, 1.0) * 0.92;
        self.gain.target = self.ret.clamp(0.0, 1.0);
        self.input.target = if self.on { 1.0 } else { 0.0 };
        self.tone_c = lp_coef(Self::tone_hz(self.tone), self.fs);
    }

    pub fn clear(&mut self) {
        self.l.clear();
        self.r.clear();
        self.lp = [0.0; 2];
        self.hp = [0.0; 2];
        self.lp2 = [0.0; 2];
    }

    /// Longest silence between two echoes, in seconds: it may only sleep after that.
    pub fn gap(&self) -> f32 {
        self.time.clamp(0.01, MAX_SECONDS) * if self.style == REVERSE || self.now == REVERSE { 2.1 } else { 1.0 } + 0.1
    }

    /// Reverse reads back over two pieces: one that does not fit is halved, so it stays in time.
    fn piece_for(&self) -> f32 {
        let mut p = self.t.target;
        while 2.0 * (p + self.edge(p)) + 4.0 > self.l.len() as f32 {
            p *= 0.5;
        }
        p
    }
    fn edge(&self, piece: f32) -> f32 {
        (0.02 * self.fs).min(0.25 * piece)
    }

    /// The other styles. Adds the echoes of (in_l, in_r) to (out_l, out_r).
    fn styled(&mut self, in_l: &[f32], in_r: &[f32], out_l: &mut [f32], out_r: &mut [f32]) {
        let c = self.coef;
        let leaving = |d: &Delay| d.now != d.style || (d.now == REVERSE && libm::fabsf(d.piece - d.piece_for()) > 0.5);
        let away = leaving(self);
        let slow = crate::dsp::one_pole_coef(0.25, self.fs); // a tape machine takes its time to change speed
        let hp_tape = lp_coef(120.0, self.fs);
        let hp_clean = lp_coef(20.0, self.fs);
        let edge = self.edge(self.piece);
        let ms = self.fs * 0.001;
        // the drift: a new place to wander to each span
        self.seed = self.seed.wrapping_mul(1664525).wrapping_add(1013904223);
        let aim = (self.seed >> 8) as f32 / 8_388_608.0 - 1.0;
        let drift_c = 1.0 / (0.15 * self.fs);
        let open = self.tone > 0.995;
        for i in 0..out_l.len() {
            let fb = self.fb.next(c);
            let gain = self.gain.next(c);
            let g_in = self.input.next(c);
            self.vol = (self.vol + if away { -self.step } else { self.step }).clamp(0.0, 1.0);
            let t = self.t.next(if self.now == TAPE { slow } else { self.glide });
            let (el, er) = match self.now {
                DIGITAL => {
                    if self.cross >= 1.0 && self.to != self.t.target {
                        (self.from, self.to, self.cross) = (self.to, self.t.target, 0.0);
                    }
                    let (l, r) = (self.l.read_frac(self.to), self.r.read_frac(self.to));
                    if self.cross < 1.0 {
                        self.cross = (self.cross + 0.4 * self.step).min(1.0);
                        let (a, b) = (self.l.read_frac(self.from), self.r.read_frac(self.from));
                        (a + (l - a) * self.cross, b + (r - b) * self.cross)
                    } else {
                        (l, r)
                    }
                }
                TAPE => {
                    for (p, hz) in self.turn.iter_mut().zip([0.55, 6.3]) {
                        *p += hz / self.fs;
                        if *p >= 1.0 {
                            *p -= 1.0;
                        }
                    }
                    self.drift[0] += (aim - self.drift[0]) * drift_c;
                    self.drift[1] += (self.drift[0] - self.drift[1]) * drift_c;
                    let m = 1.6 * sinf(TAU * self.turn[0]) + 0.09 * sinf(TAU * self.turn[1]) + 14.0 * self.drift[1];
                    let t = t + self.wobble * m * ms;
                    (self.l.read_frac(t), self.r.read_frac(t))
                }
                REVERSE => {
                    let two = 2.0 * self.piece;
                    self.at += 1.0;
                    if self.at >= two {
                        self.at -= two;
                    }
                    let (mut l, mut r) = (0.0, 0.0);
                    for k in 0..2 {
                        let mut a = self.at + k as f32 * self.piece;
                        if a >= two {
                            a -= two;
                        }
                        if a < self.piece + edge {
                            let w = (a / edge).min((self.piece + edge - a) / edge).min(1.0);
                            l += w * self.l.read((2.0 * a) as usize + 1);
                            r += w * self.r.read((2.0 * a) as usize + 1);
                        }
                    }
                    (l, r)
                }
                _ => (self.l.read_frac(t), self.r.read_frac(t)),
            };
            let tape = self.now == TAPE;
            let (tone_c, hp_c, vol) = (self.tone_c, if tape { hp_tape } else { hp_clean }, self.vol);
            let mut shape = |k: usize, x: f32| {
                let x = x - one_pole(&mut self.hp[k], x, hp_c);
                let mut y = if open { x } else { one_pole(&mut self.lp[k], x, tone_c) };
                if tape {
                    y = one_pole(&mut self.lp2[k], y, tone_c);
                    return sat(y * fb * 1.7) / 1.7 * vol;
                }
                clip(y * fb) * vol
            };
            let fl = shape(0, el);
            let fr = shape(1, er);
            if self.ping_pong {
                self.l.push(0.5 * (in_l[i] + in_r[i]) * g_in + fr);
                self.r.push(fl);
            } else {
                self.l.push(in_l[i] * g_in + fl);
                self.r.push(in_r[i] * g_in + fr);
            }
            out_l[i] += el * gain * self.vol;
            out_r[i] += er * gain * self.vol;
        }
        if away && self.vol <= 0.0 {
            self.switch();
        }
    }
    fn switch(&mut self) {
        self.now = self.style;
        self.t.value = self.t.target;
        (self.from, self.to, self.cross) = (self.t.target, self.t.target, 1.0);
        self.piece = self.piece_for();
        self.at = 0.0;
    }
    /// While it is silent (asleep): a new style and time are simply there, no dip when it wakes.
    pub fn settle(&mut self) {
        if self.style != self.now || self.t.value != self.t.target {
            self.switch();
            self.vol = 1.0;
        }
    }

    /// Adds the echoes of (in_l, in_r) to (out_l, out_r).
    pub fn process(&mut self, in_l: &[f32], in_r: &[f32], out_l: &mut [f32], out_r: &mut [f32]) {
        if self.now != ANALOG || self.style != ANALOG || self.vol < 1.0 {
            return self.styled(in_l, in_r, out_l, out_r);
        }
        let c = self.coef;
        for i in 0..out_l.len() {
            let t = self.t.next(self.glide);
            let fb = self.fb.next(c);
            let gain = self.gain.next(c);
            let g_in = self.input.next(c);
            let el = self.l.read_frac(t);
            let er = self.r.read_frac(t);
            // repeats: low cut (one-pole high-pass), tone, soft saturation
            let mut shape = |k: usize, x: f32| {
                let low = one_pole(&mut self.hp[k], x, self.hp_c);
                sat(one_pole(&mut self.lp[k], x - low, self.tone_c) * fb)
            };
            let fl = shape(0, el);
            let fr = shape(1, er);
            if self.ping_pong {
                self.l.push(0.5 * (in_l[i] + in_r[i]) * g_in + fr);
                self.r.push(fl);
            } else {
                self.l.push(in_l[i] * g_in + fl);
                self.r.push(in_r[i] * g_in + fr);
            }
            out_l[i] += el * gain;
            out_r[i] += er * gain;
        }
    }
}

/// Untouched up to 0.8, then rounded, never past 1.3: clean repeats that still can't run away.
#[inline(always)]
fn clip(x: f32) -> f32 {
    let a = libm::fabsf(x);
    if a <= 0.8 {
        return x;
    }
    let y = 0.8 + 0.5 * sat((a - 0.8) * 2.0);
    if x < 0.0 { -y } else { y }
}

//! Compressor: turns the loud parts down, so a sound sits closer together. Three characters of our own:
//! - Punch: hears every peak, a firm bend, and some grit that grows with how hard it squeezes.
//! - Smooth: hears the average (about 8 ms), a wide bend. Its release has two speeds: quick after a short hit, slow
//!   after it has been held down for a while.
//! - Glue: hears peaks but the deep lows less (a kick does not pull everything down), clean.
//!
//! One gain for both sides, so the stereo picture stays still. Level in dB → gain computer (threshold, ratio, knee) →
//! release (a peak hold that falls) → attack, all on the dip in dB, so the times are the same at any level.
//! Attack and Release: the time to do 90 % of the way.
//!
//! The volume is matched by itself (`match_db`): from the settings only, never from the sound, so it does not drift
//! and two people hear the same.

use crate::dsp::{flush, one_pole_coef, smooth::Smoother};

pub const PUNCH: u8 = 0;
pub const SMOOTH: u8 = 1;
pub const GLUE: u8 = 2;

/// Width of the bend around Threshold (dB), per character.
const KNEE: [f32; 3] = [4.0, 12.0, 8.0];
/// 90 % of the way, in time constants.
const T90: f32 = 2.3026;
/// The volume match: the dip a sound at this level (dBFS) gets, and how much of it is given back.
const MATCH_AT: f32 = -9.0;
const MATCH: f32 = 0.7;

/// How far down (dB) a level goes, `over` dB above the threshold. `slope` = 1 - 1 / ratio.
pub fn dip_db(over: f32, slope: f32, knee: f32) -> f32 {
    if 2.0 * over <= -knee {
        0.0
    } else if 2.0 * over < knee {
        let x = over + 0.5 * knee;
        slope * x * x / (2.0 * knee)
    } else {
        slope * over
    }
}

pub struct Comp {
    fs: f32,
    character: u8,
    threshold: f32,
    slope: f32,
    att: f32,
    rel: f32,
    rel_slow: f32,
    charge: f32,
    mean_c: f32,
    low_c: f32,
    glide: f32,
    mix: Smoother,
    makeup: Smoother,
    gain_db: f32,
    grit: Smoother,
    mean: f32,
    low: [f32; 2],
    hold: f32,
    slow: f32,
    /// The dip now, in dB.
    pub dip: f32,
    /// For its live picture, since last read (see `Chain::take_seen`).
    pub heard: f32,
    pub lowest: f32,
}

impl Comp {
    pub fn new(fs: f32) -> Comp {
        let mut c = Comp {
            fs, character: PUNCH, threshold: -18.0, slope: 0.75, att: 0.0, rel: 0.0, rel_slow: 0.0,
            charge: one_pole_coef(0.35, fs), mean_c: one_pole_coef(0.008, fs), low_c: one_pole_coef(1.0 / (core::f32::consts::TAU * 90.0), fs),
            glide: one_pole_coef(0.006, fs), mix: Smoother::new(1.0), makeup: Smoother::new(1.0), gain_db: 0.0, grit: Smoother::new(0.0),
            mean: 0.0, low: [0.0; 2], hold: 0.0, slow: 0.0, dip: 0.0, heard: 0.0, lowest: 1.0,
        };
        c.set(4, 0.005);
        c.set(5, 0.1);
        c.makeup.snap(c.makeup.target);
        c
    }
    /// See `insert::param::CP_*`.
    pub fn set(&mut self, p: u32, v: f32) {
        match p {
            1 => self.character = (v.max(0.0) as u8).min(GLUE),
            2 => self.threshold = v.clamp(-60.0, 0.0),
            3 => self.slope = 1.0 - 1.0 / v.clamp(1.0, 100.0),
            4 => self.att = one_pole_coef(v.clamp(0.00005, 1.0) / T90, self.fs),
            5 => {
                let t = v.clamp(0.005, 10.0) / T90;
                self.rel = one_pole_coef(t, self.fs);
                self.rel_slow = one_pole_coef(t * 6.0, self.fs);
            }
            6 => self.mix.target = v.clamp(0.0, 1.0),
            7 => self.gain_db = v.clamp(-24.0, 24.0),
            _ => return,
        }
        self.grit.target = if self.character == PUNCH { 1.0 } else { 0.0 };
        self.makeup.target = libm::powf(10.0, (self.match_db() + self.gain_db) / 20.0);
    }
    pub fn match_db(&self) -> f32 {
        MATCH * dip_db(MATCH_AT - self.threshold, self.slope, KNEE[self.character as usize])
    }
    pub fn process(&mut self, l: &mut [f32], r: &mut [f32]) {
        let knee = KNEE[self.character as usize];
        let floor = libm::powf(10.0, (self.threshold - 0.5 * knee) / 20.0);
        for (a, b) in l.iter_mut().zip(r.iter_mut()) {
            let (mut x, mut y) = (*a, *b);
            self.heard = self.heard.max(x.abs().max(y.abs()));
            if self.character == GLUE {
                self.low[0] = flush(self.low[0] + (x - self.low[0]) * self.low_c);
                self.low[1] = flush(self.low[1] + (y - self.low[1]) * self.low_c);
                (x, y) = (x - self.low[0], y - self.low[1]);
            }
            let mut level = x.abs().max(y.abs());
            if self.character == SMOOTH {
                self.mean = flush(self.mean + (level * level - self.mean) * self.mean_c);
                level = libm::sqrtf(2.0 * self.mean); // a steady tone reads the same as its peak
            }
            let want = if level > floor { dip_db(20.0 * libm::log10f(level) - self.threshold, self.slope, knee) } else { 0.0 };
            self.hold = if want > self.hold { want } else { flush(self.hold + (want - self.hold) * self.rel) };
            let mut to = self.hold;
            if self.character == SMOOTH {
                self.slow = flush(self.slow + (want - self.slow) * if want > self.slow { self.charge } else { self.rel_slow });
                to = to.max(0.6 * self.slow);
            }
            self.dip = flush(self.dip + (to - self.dip) * if to > self.dip { self.att } else { self.att.max(self.rel) });
            let g = if self.dip > 1e-4 { libm::powf(10.0, -self.dip / 20.0) } else { 1.0 };
            self.lowest = self.lowest.min(g);
            let grit = 0.16 * self.grit.next(self.glide) * (self.dip / 12.0).min(1.0);
            let (mk, mix) = (self.makeup.next(self.glide), self.mix.next(self.glide));
            let wet = |v: f32| {
                let v = v * g;
                v * (1.0 - grit * (v * v * 4.0).min(1.0)) * mk
            };
            *a += (wet(*a) - *a) * mix;
            *b += (wet(*b) - *b) * mix;
        }
    }
}

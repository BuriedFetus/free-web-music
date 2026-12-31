//! Chorus: copies of the sound a few milliseconds late, whose lateness moves, so they drift in and out of tune.
//! - Vintage: one copy a side, the two moving in opposite directions, slow and even: wide and warm.
//! - Wide: two copies moving against each other, each also upside down (softer) in the other side. Their bends cancel, so
//!   it is big without a wobble; the lows stay in the middle.
//! - Drift: two copies a side, each wandering its own way and never the same twice, a little dark: old tape.
//!
//! Faster than about 1 Hz the movement gets smaller, so the bend in pitch stays the same instead of turning seasick.

use super::line::{lp_coef, one_pole, Line};
use super::swap::{blend, Swap};
use crate::dsp::{one_pole_coef, sinf, smooth::Smoother, TAU};

pub const VINTAGE: u8 = 0;
pub const WIDE: u8 = 1;
pub const DRIFT: u8 = 2;

/// Seconds a side's line holds.
const HOLD: f32 = 0.036;
/// The movement is worked out this often (samples) and is a straight line in between.
const STEP: usize = 16;

pub struct Chorus {
    fs: f32,
    lines: [Line; 2],
    rate: f32,
    depth: Smoother,
    mix: Smoother,
    style: Swap,
    ph: f32,
    wander: [f32; 3],
    /// Where the four copies are now (samples late), and their step a sample.
    late: [f32; 4],
    go: [f32; 4],
    left: usize,
    top: [f32; 2],
    low: [f32; 2],
    glide: f32,
    top_c: [f32; 3],
    low_c: f32,
}

fn tri(p: f32) -> f32 {
    let p = p - libm::floorf(p);
    1.0 - 4.0 * (p - 0.5).abs()
}

impl Chorus {
    pub fn new(fs: f32) -> Chorus {
        let mut c = Chorus {
            fs,
            lines: core::array::from_fn(|_| Line::new((HOLD * fs) as usize)),
            rate: 0.5,
            depth: Smoother::new(0.5),
            mix: Smoother::new(0.5),
            style: Swap::new(fs),
            ph: 0.0,
            wander: [0.1, 0.45, 0.8],
            late: [0.0; 4],
            go: [0.0; 4],
            left: 0,
            top: [0.0; 2],
            low: [0.0; 2],
            glide: one_pole_coef(0.02, fs),
            top_c: [10000.0, 9000.0, 6000.0].map(|f| lp_coef(f, fs)),
            low_c: lp_coef(280.0, fs),
        };
        c.settle();
        c
    }
    pub fn set(&mut self, p: u32, v: f32) {
        use super::insert::param::*;
        match p {
            CH_STYLE => self.style.set((v.max(0.0) as u8).min(DRIFT)),
            CH_RATE => self.rate = v.clamp(0.01, 16.0),
            CH_DEPTH => self.depth.target = v.clamp(0.0, 1.0),
            CH_MIX => self.mix.target = v.clamp(0.0, 1.0),
            _ => {}
        }
    }
    pub fn settle(&mut self) {
        self.style.settle();
        self.depth.value = self.depth.target;
        self.mix.value = self.mix.target;
        self.late = self.aims();
        self.left = 0;
    }
    /// How late each copy should be, in samples.
    fn aims(&self) -> [f32; 4] {
        let d = self.depth.value * (1.2 / self.rate).min(1.0);
        let ms = match self.style.now {
            WIDE => {
                let t = tri(self.ph) * 1.6 * d;
                [10.5 + t, 10.5 - t, 0.0, 0.0]
            }
            DRIFT => {
                let w = |k: f32| {
                    let s = |i: usize, m: f32| sinf(TAU * (self.wander[i] + k * m));
                    (s(0, 0.27) + 0.6 * s(1, 0.61) + 0.35 * s(2, 0.43)) * 2.2 * d
                };
                [9.0 + w(0.0), 9.8 + w(1.0), 15.0 + w(2.0), 16.6 + w(3.0)]
            }
            _ => {
                let t = tri(self.ph) * 3.0 * d;
                [3.6 + t, 3.6 - t, 0.0, 0.0]
            }
        };
        ms.map(|x| x * 0.001 * self.fs)
    }

    pub fn process(&mut self, l: &mut [f32], r: &mut [f32]) {
        let c = self.glide;
        for (a, b) in l.iter_mut().zip(r.iter_mut()) {
            let (gate, changed) = self.style.tick();
            let mix = self.mix.next(c);
            self.depth.next(c);
            if changed {
                self.late = self.aims();
                self.left = 0;
            }
            if self.left == 0 {
                self.left = STEP;
                let t = self.rate * STEP as f32 / self.fs;
                self.ph += t;
                self.ph -= libm::floorf(self.ph);
                for (w, k) in self.wander.iter_mut().zip([0.71, 1.27, 2.63]) {
                    *w += t * k;
                    *w -= libm::floorf(*w);
                }
                let to = self.aims();
                for i in 0..4 {
                    self.go[i] = (to[i] - self.late[i]) / STEP as f32;
                }
            }
            self.left -= 1;
            for i in 0..4 {
                self.late[i] += self.go[i];
            }
            let (dl, dr) = (*a, *b);
            let st = self.style.now;
            let [p, q] = &mut self.lines;
            let (mut x, mut y);
            if st == WIDE {
                let m = 0.5 * (dl + dr);
                p.push(m);
                q.push(m);
                let (u, v) = (p.read_smooth(self.late[0]), q.read_smooth(self.late[1]));
                (x, y) = (1.25 * (u - 0.45 * v), 1.25 * (v - 0.45 * u));
                x -= one_pole(&mut self.low[0], x, self.low_c);
                y -= one_pole(&mut self.low[1], y, self.low_c);
            } else {
                p.push(dl);
                q.push(dr);
                (x, y) = (p.read_smooth(self.late[0]), q.read_smooth(self.late[1]));
                if st == DRIFT {
                    x = 0.72 * (x + p.read_smooth(self.late[2]));
                    y = 0.72 * (y + q.read_smooth(self.late[3]));
                }
            }
            x = one_pole(&mut self.top[0], x, self.top_c[st as usize]) * gate;
            y = one_pole(&mut self.top[1], y, self.top_c[st as usize]) * gate;
            let (d, w) = blend(mix);
            *a = dl * d + x * w;
            *b = dr * d + y * w;
        }
    }
}

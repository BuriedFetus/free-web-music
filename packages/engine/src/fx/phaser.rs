//! Phaser: a row of stages that turn the sound's phase, more at some notes than at others, mixed back with the sound:
//! where the two meet upside down there is a notch. An LFO moves the notches up and down.
//! - Soft: four stages, two notches, a gentle swirl.
//! - Deep: four stages that sweep further, made to sing with Feedback: vocal.
//! - Lush: eight stages, four notches, left and right a quarter turn apart.
//!
//! Feedback leaves the lows out (they would boom) and is bent softly, so it can sing but never run away.

use super::line::{lp_coef, one_pole};
use super::swap::{blend, Swap};
use crate::dsp::{exp2, flush, one_pole_coef, sat, sinf, smooth::Smoother, tanf, PI, TAU};

pub const SOFT: u8 = 0;
pub const DEEP: u8 = 1;
pub const LUSH: u8 = 2;

/// Stages, the middle of the sweep (Hz), how far it goes each way (octaves), right behind left (turns).
const STYLES: [(usize, f32, f32, f32); 3] = [(4, 700.0, 1.6, 0.08), (4, 520.0, 2.4, 0.0), (8, 900.0, 1.9, 0.25)];
const STEP: usize = 16;

pub struct Phaser {
    fs: f32,
    z: [[f32; 8]; 2],
    back: [f32; 2],
    low: [f32; 2],
    a: [f32; 2],
    go: [f32; 2],
    left: usize,
    ph: f32,
    rate: f32,
    depth: Smoother,
    feedback: Smoother,
    mix: Smoother,
    style: Swap,
    glide: f32,
    low_c: f32,
}

impl Phaser {
    pub fn new(fs: f32) -> Phaser {
        let mut p = Phaser {
            fs,
            z: [[0.0; 8]; 2],
            back: [0.0; 2],
            low: [0.0; 2],
            a: [0.0; 2],
            go: [0.0; 2],
            left: 0,
            ph: 0.0,
            rate: 0.3,
            depth: Smoother::new(0.7),
            feedback: Smoother::new(0.0),
            mix: Smoother::new(0.5),
            style: Swap::new(fs),
            glide: one_pole_coef(0.02, fs),
            low_c: lp_coef(250.0, fs),
        };
        p.settle();
        p
    }
    pub fn set(&mut self, p: u32, v: f32) {
        use super::insert::param::*;
        match p {
            PH_STYLE => self.style.set((v.max(0.0) as u8).min(LUSH)),
            PH_RATE => self.rate = v.clamp(0.01, 16.0),
            PH_DEPTH => self.depth.target = v.clamp(0.0, 1.0),
            PH_FEEDBACK => self.feedback.target = v.clamp(0.0, 1.0) * 0.88,
            PH_MIX => self.mix.target = v.clamp(0.0, 1.0),
            _ => {}
        }
    }
    pub fn settle(&mut self) {
        self.style.settle();
        for s in [&mut self.depth, &mut self.feedback, &mut self.mix] {
            s.value = s.target;
        }
        self.a = self.aims();
        self.left = 0;
    }
    fn aims(&self) -> [f32; 2] {
        let (_, mid, oct, apart) = STYLES[self.style.now as usize];
        [0.0, apart].map(|o| {
            let f = mid * exp2(oct * self.depth.value * sinf(TAU * (self.ph + o)));
            let t = tanf(PI * f.min(0.4 * self.fs) / self.fs);
            (t - 1.0) / (t + 1.0)
        })
    }

    pub fn process(&mut self, l: &mut [f32], r: &mut [f32]) {
        let c = self.glide;
        for (a, b) in l.iter_mut().zip(r.iter_mut()) {
            let (gate, changed) = self.style.tick();
            let (fb, mix) = (self.feedback.next(c), self.mix.next(c));
            self.depth.next(c);
            if changed {
                self.a = self.aims();
                self.z = [[0.0; 8]; 2];
                self.back = [0.0; 2];
                self.left = 0;
            }
            if self.left == 0 {
                self.left = STEP;
                self.ph += self.rate * STEP as f32 / self.fs;
                self.ph -= libm::floorf(self.ph);
                let to = self.aims();
                for i in 0..2 {
                    self.go[i] = (to[i] - self.a[i]) / STEP as f32;
                }
            }
            self.left -= 1;
            let n = STYLES[self.style.now as usize].0;
            let (d, w) = blend(mix);
            for (k, io) in [a, b].into_iter().enumerate() {
                self.a[k] += self.go[k];
                let g = self.a[k];
                let back = self.back[k] - one_pole(&mut self.low[k], self.back[k], self.low_c);
                let mut x = *io + sat(back * fb);
                for z in &mut self.z[k][..n] {
                    let y = g * x + *z;
                    *z = flush(x - g * y);
                    x = y;
                }
                self.back[k] = x;
                // the more it sings, the louder: taken back
                *io = *io * d + x * w * gate * (1.0 - 0.35 * fb);
            }
        }
    }
}

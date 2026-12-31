//! EQ: three points: a low shelf, a bell in the middle, a high shelf. The bell gets narrower the further it is pushed, so
//! a little is broad and gentle and a lot is precise. At 0 dB a point does nothing at all.

use crate::dsp::{biquad::Biquad, exp2, one_pole_coef, smooth::Smoother};

const STEP: usize = 16;

pub struct Eq {
    fs: f32,
    /// Low, Mid, High: octaves over 20 Hz, dB.
    at: [Smoother; 3],
    db: [Smoother; 3],
    f: [[Biquad; 3]; 2],
    left: usize,
    glide: f32,
    dirty: bool,
}

/// The bell's width for its gain.
pub fn bell_q(db: f32) -> f32 {
    0.5 + 0.09 * db.abs()
}

impl Eq {
    pub fn new(fs: f32) -> Eq {
        Eq {
            fs,
            at: [110.0f32, 900.0, 6000.0].map(|f| Smoother::new(libm::log2f(f / 20.0))),
            db: core::array::from_fn(|_| Smoother::new(0.0)),
            f: [[Biquad::new(); 3]; 2],
            left: 0,
            glide: one_pole_coef(0.015, fs / STEP as f32),
            dirty: true,
        }
    }
    pub fn set(&mut self, p: u32, v: f32) {
        use super::insert::param::*;
        match p {
            EQ_HZ..=EQ_HZ_LAST => self.at[(p - EQ_HZ) as usize].target = libm::log2f(v.clamp(20.0, 20000.0) / 20.0),
            EQ_DB..=EQ_DB_LAST => self.db[(p - EQ_DB) as usize].target = v.clamp(-24.0, 24.0),
            _ => return,
        }
        self.dirty = true;
    }
    pub fn settle(&mut self) {
        for s in self.at.iter_mut().chain(&mut self.db) {
            s.value = s.target;
        }
        self.dirty = true;
    }
    fn tune(&mut self) {
        let mut still = true;
        for s in self.at.iter_mut().chain(&mut self.db) {
            s.next(self.glide);
            if (s.value - s.target).abs() < 1e-3 {
                s.value = s.target;
            } else {
                still = false;
            }
        }
        for f in &mut self.f {
            for (k, b) in f.iter_mut().enumerate() {
                let (hz, db) = (20.0 * exp2(self.at[k].value), self.db[k].value);
                match k {
                    0 => b.lowshelf(hz, db, self.fs),
                    1 => b.peaking(hz, bell_q(db), db, self.fs),
                    _ => b.highshelf(hz, db, self.fs),
                }
            }
        }
        self.dirty = !still;
    }
    pub fn process(&mut self, l: &mut [f32], r: &mut [f32]) {
        for (a, b) in l.iter_mut().zip(r.iter_mut()) {
            if self.left == 0 {
                self.left = STEP;
                if self.dirty {
                    self.tune();
                }
            }
            self.left -= 1;
            for k in 0..3 {
                if self.db[k].value != 0.0 || self.db[k].target != 0.0 {
                    *a = self.f[0][k].process(*a);
                    *b = self.f[1][k].process(*b);
                }
            }
        }
    }
}

//! A diode-ladder low-pass, the filter of the classic acid basslines: four stages that load each other, so it opens
//! more gently than a 24 dB filter, needs a loop gain of 18.4 (not 4) before it sings, and has a high-pass inside the
//! loop, so the resonance never eats the bass notes. Solved without a delay in the loop (trapezoidal rule), with
//! one saturation where the loop closes.

use super::{sat, tanf, PI};

/// Loop gain at which it would oscillate for ever (from its polynomial s⁴ + 7s³ + 15s² + 10s + 1).
pub const SINGS_AT: f32 = 18.4;
/// It rings at √(10/7) of a stage's own frequency.
const RING: f32 = 1.195_229;

#[derive(Clone, Copy)]
pub struct Diode {
    s: [f32; 4],
    hp: f32,
}
impl Diode {
    pub const fn new() -> Diode {
        Diode { s: [0.0; 4], hp: 0.0 }
    }
    /// The coefficient for a ringing frequency.
    pub fn g(hz: f32, fs: f32) -> f32 {
        tanf(PI * (hz / RING).min(fs * 0.45) / fs)
    }
    /// `k`: loop gain; `gh`: `tan(pi * hz / fs)` of the high-pass in the loop.
    #[inline]
    pub fn tick(&mut self, x: f32, g: f32, k: f32, gh: f32) -> f32 {
        let s = &mut self.s;
        // the four stages from the far end: y4 = (s4 + g y3) / c4, and so on
        let c4 = 1.0 + g;
        let r4 = s[3] / c4;
        let c3 = 1.0 + 2.0 * g - g * g / c4;
        let r3 = (s[2] + g * r4) / c3;
        let c2 = 1.0 + 2.0 * g - g * g / c3;
        let r2 = (s[1] + g * r3) / c2;
        let c1 = 1.0 + 2.0 * g - g * g / c2;
        let r1 = (s[0] + g * r2) / c1;
        // y4 = a u + b
        let (a1, a2, a3, a4) = (g / c1, g / c2, g / c3, g / c4);
        let a = a1 * a2 * a3 * a4;
        let b = r4 + a4 * (r3 + a3 * (r2 + a2 * r1));
        let h = 1.0 / (1.0 + gh);
        // u = x - k (y4 - hp) h
        let u = (x - k * h * (b - self.hp)) / (1.0 + k * h * a);
        let u = 3.0 * sat(u * (1.0 / 3.0));
        let y1 = r1 + a1 * u;
        let y2 = r2 + a2 * y1;
        let y3 = r3 + a3 * y2;
        let y4 = r4 + a4 * y3;
        s[0] = 2.0 * y1 - s[0];
        s[1] = 2.0 * y2 - s[1];
        s[2] = 2.0 * y3 - s[2];
        s[3] = 2.0 * y4 - s[3];
        let v = (y4 - self.hp) * gh * h;
        self.hp += 2.0 * v;
        for q in s.iter_mut() {
            *q = super::flush(*q);
        }
        y4
    }
}

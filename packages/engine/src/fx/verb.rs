//! The Reverb effect: five styles behind the same settings (Size, Pre-delay, Tone; Shimmer for the last one).
//!
//! - Plate: `reverb.rs` (Dattorro), exactly as it always was.
//! - Room and Hall: a feedback delay network. Eight delay lines mixed by a Hadamard matrix (it keeps the energy, so the
//!   decay time is set by each line's own gain and nothing can run away), damped on every pass. Room: short lines and
//!   strong first reflections off the walls. Hall: long, slowly moving lines, few reflections.
//! - Shimmer: the Hall with an octave-up shifter inside two of its eight lines. The tail climbs as it rings; the shifter
//!   blends, it never adds energy, so it stays as stable as the Hall.
//! - Spring: two springs. Each is a delay loop through a long chain of stretched allpasses (Välimäki, Parker, Abel 2010):
//!   lows arrive before highs, so every echo is a little chirp. Band-limited to about 4 kHz like the real thing, so it
//!   runs at a half or a quarter of the sample rate.
//!
//! Changing style fades the tail out and starts the new one clean (~20 ms).

use super::line::{lp_coef, one_pole, take_mem, Line};
use super::reverb::Reverb;
use crate::dsp::{flush, one_pole_coef, powf, sat, sinf, smooth::Smoother, TAU};
use crate::BLOCK;

pub const PLATE: u8 = 0;
pub const ROOM: u8 = 1;
pub const HALL: u8 = 2;
pub const SPRING: u8 = 3;
pub const SHIMMER: u8 = 4;

/// Decay time in seconds of a style for a Size (0..1). Shown in the panel (model/fx.ts has the same table).
pub fn seconds(style: u8, size: f32) -> f32 {
    let (a, b) = match style {
        ROOM => (0.2, 2.3),
        HALL => (1.0, 11.0),
        SPRING => (0.6, 3.9),
        SHIMMER => (2.0, 10.0),
        _ => return Reverb::seconds(size),
    };
    a + b * size.clamp(0.0, 1.0)
}

const PRE_S: f32 = 0.1;
const EARLY_S: f32 = 0.05;
const ROOM_MS: [f32; 8] = [11.3, 13.7, 16.1, 18.7, 21.1, 24.7, 28.3, 31.9];
const HALL_MS: [f32; 8] = [41.3, 47.9, 53.9, 61.1, 67.3, 73.9, 83.3, 91.1];
/// First reflections: (ms, level) from the same side, then from the other one.
const EARLY: [(f32, f32); 4] = [(4.3, 0.62), (11.9, -0.48), (21.7, 0.40), (34.1, -0.28)];
const EARLY_X: [(f32, f32); 3] = [(7.9, 0.45), (16.3, 0.38), (28.7, -0.30)];
const DIFF_MS: [[f32; 2]; 2] = [[4.77, 9.31], [5.13, 8.73]];
const MOD_MS: f32 = 0.18;
const MOD_HZ: [f32; 4] = [0.31, 0.43, 0.57, 0.71];
const GRAIN_S: f32 = 0.07;

/// Room, Hall and Shimmer.
struct Fdn {
    fs: f32,
    pre: [Line; 2],
    diff: [[Line; 2]; 2],
    lines: [Line; 8],
    shift: [Line; 2],
    n: [f32; 8],
    g: [f32; 8],
    lp: [f32; 8],
    hp: [f32; 2],
    out_lp: [f32; 2],
    phase: [f32; 4],
    grain: f32,
    early: f32,
    late: f32,
    moving: f32,
    up: Smoother,
    pre_n: Smoother,
    damp_c: f32,
    out_c: f32,
    hp_c: f32,
}

#[inline(always)]
fn hadamard(v: &mut [f32; 8]) {
    let mut step = 1;
    while step < 8 {
        let mut i = 0;
        while i < 8 {
            for k in i..i + step {
                let (a, b) = (v[k], v[k + step]);
                v[k] = a + b;
                v[k + step] = a - b;
            }
            i += step * 2;
        }
        step *= 2;
    }
    for x in v.iter_mut() {
        *x *= 0.353_553_4;
    }
}

impl Fdn {
    fn new(fs: f32) -> Fdn {
        let n = |ms: f32| (ms * 0.001 * fs) as usize + 4;
        Fdn {
            fs,
            pre: core::array::from_fn(|_| Line::new(((PRE_S + EARLY_S) * fs) as usize + 4)),
            diff: core::array::from_fn(|s| core::array::from_fn(|k| Line::new(n(DIFF_MS[s][k])))),
            lines: core::array::from_fn(|i| Line::new(n(HALL_MS[i] + 2.0 * MOD_MS))),
            shift: core::array::from_fn(|_| Line::new((GRAIN_S * fs) as usize + 4)),
            n: [1.0; 8],
            g: [0.0; 8],
            lp: [0.0; 8],
            hp: [0.0; 2],
            out_lp: [0.0; 2],
            phase: [0.0, 0.25, 0.5, 0.75],
            grain: 0.0,
            early: 0.0,
            late: 1.0,
            moving: 0.0,
            up: Smoother::new(0.0),
            pre_n: Smoother::new(1.0),
            damp_c: 0.5,
            out_c: 0.5,
            hp_c: lp_coef(70.0, fs),
        }
    }
    fn mem(fs: f32) -> usize {
        let ms: f32 = HALL_MS.iter().sum::<f32>() + 16.0 * MOD_MS + DIFF_MS.iter().flatten().sum::<f32>();
        ((ms * 0.001 + 2.0 * (PRE_S + EARLY_S) + 2.0 * GRAIN_S) * fs) as usize + 16 * 8
    }
    fn update(&mut self, style: u8, size: f32, pre_s: f32, tone: f32, shimmer: f32) {
        let room = style == ROOM;
        let t60 = seconds(style, size);
        for i in 0..8 {
            let ms = if room { ROOM_MS[i] } else { HALL_MS[i] };
            self.n[i] = ((ms * 0.001 * self.fs) as usize | 1) as f32;
            self.g[i] = powf(10.0, -3.0 * self.n[i] / (t60 * self.fs));
        }
        // a shorter loop is damped more often: a gentler filter for the same tone
        let fc = Reverb::tone_hz(tone);
        self.damp_c = lp_coef(if room { fc * 2.5 } else { fc * 1.3 }, self.fs);
        self.out_c = lp_coef((fc * 1.5).min(18000.0), self.fs);
        self.pre_n.target = (pre_s.clamp(0.0, PRE_S) * self.fs).max(1.0);
        self.up.target = if style == SHIMMER { shimmer.clamp(0.0, 1.0) } else { 0.0 };
        // levels: every style about as loud as the Plate (measured, tests/space.rs)
        (self.early, self.late, self.moving) = if room { (0.62, 0.56, 0.0) } else { (0.2, 0.8, MOD_MS * 0.001 * self.fs) };
    }
    fn clear(&mut self) {
        for l in self.pre.iter_mut().chain(self.diff.iter_mut().flatten()).chain(self.lines.iter_mut()).chain(self.shift.iter_mut()) {
            l.clear();
        }
        self.lp = [0.0; 8];
        self.hp = [0.0; 2];
        self.out_lp = [0.0; 2];
        self.up.value = self.up.target;
        self.pre_n.value = self.pre_n.target;
    }
    /// Replaces (out_l, out_r) by the reverb of (in_l, in_r).
    fn process(&mut self, in_l: &[f32], in_r: &[f32], out_l: &mut [f32], out_r: &mut [f32], c: f32) {
        let n = out_l.len();
        let ms = self.fs * 0.001;
        // the lines' slow movement: a straight ramp over the span
        let (mut at, mut by) = ([0f32; 4], [0f32; 4]);
        for k in 0..4 {
            at[k] = self.moving * (1.0 + sinf(TAU * self.phase[k]));
            self.phase[k] += MOD_HZ[k] * n as f32 / self.fs;
            self.phase[k] -= libm::floorf(self.phase[k]);
            by[k] = (self.moving * (1.0 + sinf(TAU * self.phase[k])) - at[k]) / n as f32;
        }
        let w = libm::floorf(GRAIN_S * self.fs);
        let shimmer = self.up.target > 0.0 || self.up.value > 1e-4;
        for i in 0..n {
            let p = self.pre_n.next(c);
            let x = [in_l[i], in_r[i]];
            let mut d = [0f32; 2];
            for s in 0..2 {
                let y = x[s] - one_pole(&mut self.hp[s], x[s], self.hp_c);
                self.pre[s].push(y);
            }
            let mut early = [0f32; 2];
            for s in 0..2 {
                for (t, g) in EARLY {
                    early[s] += g * self.pre[s].read_frac(p + t * ms);
                }
                for (t, g) in EARLY_X {
                    early[s] += g * self.pre[1 - s].read_frac(p + t * ms);
                }
                let mut y = self.pre[s].read_frac(p);
                for k in 0..2 {
                    y = self.diff[s][k].allpass(y, libm::floorf(DIFF_MS[s][k] * ms), 0.62);
                }
                d[s] = y;
            }
            let mut v = [0f32; 8];
            for k in 0..8 {
                let y = if k < 4 && self.moving > 0.0 {
                    at[k] += by[k];
                    self.lines[k].read_frac(self.n[k] + at[k])
                } else {
                    self.lines[k].read(self.n[k] as usize)
                };
                v[k] = one_pole(&mut self.lp[k], y, self.damp_c) * self.g[k];
            }
            let late = [v[0] - v[2] + v[4] - v[6], v[1] - v[3] + v[5] - v[7]];
            hadamard(&mut v);
            if shimmer {
                // an octave up: two reading heads that run at double speed, crossfaded (sin² windows add up to 1)
                let a = self.up.next(c);
                self.grain += 1.0;
                if self.grain >= w {
                    self.grain -= w;
                }
                let other = if self.grain >= 0.5 * w { self.grain - 0.5 * w } else { self.grain + 0.5 * w };
                let win = sinf(0.5 * TAU * self.grain / w);
                let win = win * win;
                for (s, k) in [(0, 6), (1, 7)] {
                    self.shift[s].push(v[k]);
                    let up = win * self.shift[s].read((w - self.grain) as usize) + (1.0 - win) * self.shift[s].read((w - other) as usize);
                    v[k] += a * (up - v[k]);
                }
            }
            for k in 0..8 {
                let s = d[k & 1] * if k & 2 == 0 { 0.5 } else { -0.5 };
                self.lines[k].push(flush(v[k] + s));
            }
            out_l[i] = one_pole(&mut self.out_lp[0], late[0] * self.late + early[0] * self.early, self.out_c);
            out_r[i] = one_pole(&mut self.out_lp[1], late[1] * self.late + early[1] * self.early, self.out_c);
        }
    }
}

const STAGES: usize = 48;
const STRETCH: usize = 3;
const DISPERSE: f32 = 0.6;
const SPRING_MS: [f32; 2] = [33.7, 41.9];

struct Spring {
    /// It runs once every `div` samples (about 24 kHz).
    div: usize,
    fs: f32,
    count: usize,
    pre: Line,
    loops: [Line; 2],
    blur: [Line; 2],
    /// The allpasses' memory: per spring, STRETCH × STAGES.
    ap: [&'static mut [f32]; 2],
    at: usize,
    aa: [f32; 4],
    hp: f32,
    lp: [f32; 2],
    from: [f32; 2],
    to: [f32; 2],
    out_lp: [[f32; 2]; 2],
    phase: f32,
    g: [f32; 2],
    damp_c: f32,
    out_c: f32,
    aa_c: f32,
    hp_c: f32,
    pre_n: Smoother,
}

impl Spring {
    fn new(fs: f32) -> Spring {
        let div = (libm::roundf(fs / 24000.0) as usize).max(1);
        let r = fs / div as f32;
        Spring {
            div,
            fs: r,
            count: 0,
            pre: Line::new((PRE_S * r) as usize + 4),
            loops: core::array::from_fn(|k| Line::new((SPRING_MS[k] * 0.001 * r) as usize + 16)),
            blur: core::array::from_fn(|_| Line::new((0.006 * r) as usize + 4)),
            ap: core::array::from_fn(|_| take_mem(STAGES * STRETCH)),
            at: 0,
            aa: [0.0; 4],
            hp: 0.0,
            lp: [0.0; 2],
            from: [0.0; 2],
            to: [0.0; 2],
            out_lp: [[0.0; 2]; 2],
            phase: 0.0,
            g: [0.0; 2],
            damp_c: 0.5,
            out_c: 0.5,
            aa_c: lp_coef(6500.0, fs),
            hp_c: lp_coef(110.0, r),
            pre_n: Smoother::new(1.0),
        }
    }
    fn mem(fs: f32) -> usize {
        // at its own rate, 24–36 kHz: never more than the full one
        ((PRE_S + 0.012 + 0.001 * (SPRING_MS[0] + SPRING_MS[1])) * fs) as usize + 2 * STAGES * STRETCH + 96
    }
    fn update(&mut self, size: f32, pre_s: f32, tone: f32) {
        let t60 = seconds(SPRING, size);
        for k in 0..2 {
            self.g[k] = -powf(10.0, -3.0 * SPRING_MS[k] * 0.001 / t60);
        }
        let fc = Reverb::tone_hz(tone);
        self.damp_c = lp_coef((fc * 1.6).max(2000.0), self.fs);
        self.out_c = lp_coef(fc.min(5000.0), self.fs * self.div as f32);
        self.pre_n.target = (pre_s.clamp(0.0, PRE_S) * self.fs).max(1.0);
    }
    fn clear(&mut self) {
        for l in self.loops.iter_mut().chain(self.blur.iter_mut()) {
            l.clear();
        }
        self.pre.clear();
        for a in self.ap.iter_mut() {
            a.fill(0.0);
        }
        self.aa = [0.0; 4];
        self.hp = 0.0;
        self.lp = [0.0; 2];
        self.from = [0.0; 2];
        self.to = [0.0; 2];
        self.out_lp = [[0.0; 2]; 2];
        self.pre_n.value = self.pre_n.target;
    }
    fn process(&mut self, in_l: &[f32], in_r: &[f32], out_l: &mut [f32], out_r: &mut [f32], c: f32) {
        for i in 0..out_l.len() {
            let mut x = 0.5 * (in_l[i] + in_r[i]);
            for s in self.aa.iter_mut() {
                x = one_pole(s, x, self.aa_c);
            }
            self.count += 1;
            if self.count >= self.div {
                self.count = 0;
                self.step(x, c * self.div as f32);
            }
            let f = (self.count + 1) as f32 / self.div as f32;
            for (s, o) in [&mut *out_l, &mut *out_r].into_iter().enumerate() {
                let mut y = self.from[s] + (self.to[s] - self.from[s]) * f;
                for z in self.out_lp[s].iter_mut() {
                    y = one_pole(z, y, self.out_c);
                }
                o[i] = y;
            }
        }
    }
    #[inline(always)]
    fn step(&mut self, x: f32, c: f32) {
        self.pre.push(x);
        let x = self.pre.read_frac(self.pre_n.next(c.min(1.0)));
        // the pickup's transformer: no deep lows, and it rounds the loudest hits
        let x = sat(x - one_pole(&mut self.hp, x, self.hp_c));
        self.phase += 0.9 / self.fs;
        if self.phase >= 1.0 {
            self.phase -= 1.0;
        }
        let m = 2.0 * sinf(TAU * self.phase);
        let mut y = [0f32; 2];
        for k in 0..2 {
            let d = self.loops[k].read_frac(SPRING_MS[k] * 0.001 * self.fs + if k == 0 { m } else { -m });
            y[k] = d;
            let mut v = x + self.g[k] * one_pole(&mut self.lp[k], d, self.damp_c);
            v = self.blur[k].allpass(v, libm::floorf([0.0041, 0.0053][k] * self.fs), 0.35);
            let mem = &mut self.ap[k][self.at * STAGES..(self.at + 1) * STAGES];
            for z in mem.iter_mut() {
                let u = v - DISPERSE * *z;
                v = DISPERSE * u + *z;
                *z = u;
            }
            self.loops[k].push(flush(v));
        }
        self.at = (self.at + 1) % STRETCH;
        self.from = self.to;
        self.to = [1.15 * (y[0] + 0.4 * y[1]), 1.15 * (y[1] + 0.4 * y[0])];
    }
}

pub struct Verb {
    pub plate: Reverb,
    fdn: Fdn,
    spring: Spring,
    // settings
    pub style: u8,
    pub on: bool,
    pub size: f32,
    pub pre_s: f32,
    pub tone: f32,
    pub shimmer: f32,
    pub ret: f32,
    /// The style that is heard; `vol` dips while it changes.
    now: u8,
    vol: f32,
    step: f32,
    input: Smoother,
    gain: Smoother,
    coef: f32,
}

impl Verb {
    /// Delay memory it takes (samples).
    pub fn mem_size(fs: f32) -> usize {
        // the plate: its pre-delay and 22,418 samples at 29,761 Hz, and a few per line
        let plate = PRE_S * fs + 22_418.0 / 29_761.0 * fs;
        plate as usize + 13 * 8 + Fdn::mem(fs) + Spring::mem(fs)
    }
    pub fn new(fs: f32) -> Verb {
        let mut v = Verb {
            plate: Reverb::new(fs),
            fdn: Fdn::new(fs),
            spring: Spring::new(fs),
            style: PLATE,
            on: true,
            size: 0.45,
            pre_s: 0.02,
            tone: 0.6,
            shimmer: 0.5,
            ret: 0.7,
            now: PLATE,
            vol: 1.0,
            step: 1.0 / (0.012 * fs),
            input: Smoother::new(1.0),
            gain: Smoother::new(0.7),
            coef: one_pole_coef(0.05, fs),
        };
        v.update();
        v
    }
    /// Apply the settings (call after changing them).
    pub fn update(&mut self) {
        self.input.target = if self.on { 1.0 } else { 0.0 };
        self.gain.target = self.ret.clamp(0.0, 1.0);
        if self.style == self.now {
            self.apply();
        }
    }
    fn apply(&mut self) {
        match self.now {
            SPRING => self.spring.update(self.size, self.pre_s, self.tone),
            ROOM | HALL | SHIMMER => self.fdn.update(self.now, self.size, self.pre_s, self.tone, self.shimmer),
            _ => {
                let p = &mut self.plate;
                (p.on, p.size, p.pre_s, p.tone, p.ret) = (self.on, self.size, self.pre_s, self.tone, self.ret);
                p.update();
            }
        }
    }
    /// While it is silent (asleep): a new style is simply there, no dip when it wakes.
    pub fn settle(&mut self) {
        if self.style != self.now {
            self.switch();
            self.vol = 1.0;
        }
    }
    fn switch(&mut self) {
        self.now = self.style;
        self.apply();
        match self.now {
            SPRING => self.spring.clear(),
            ROOM | HALL | SHIMMER => self.fdn.clear(),
            _ => self.plate.clear(),
        }
    }
    /// Adds the reverb of (in_l, in_r) to (out_l, out_r).
    pub fn process(&mut self, in_l: &[f32], in_r: &[f32], out_l: &mut [f32], out_r: &mut [f32]) {
        let n = out_l.len().min(BLOCK);
        if self.now == PLATE && self.style == PLATE && self.vol >= 1.0 {
            (self.input.value, self.gain.value) = (self.input.target, self.gain.target);
            return self.plate.process(in_l, in_r, out_l, out_r);
        }
        let mut wet = [[0f32; BLOCK]; 2];
        let [wl, wr] = &mut wet;
        if self.now == PLATE {
            self.plate.process(&in_l[..n], &in_r[..n], &mut wl[..n], &mut wr[..n]);
            (self.input.value, self.gain.value) = (self.input.target, self.gain.target);
        } else {
            let mut x = [[0f32; BLOCK]; 2];
            for i in 0..n {
                let g = self.input.next(self.coef);
                (x[0][i], x[1][i]) = (in_l[i] * g, in_r[i] * g);
            }
            let (a, b) = (&x[0][..n], &x[1][..n]);
            if self.now == SPRING {
                self.spring.process(a, b, &mut wl[..n], &mut wr[..n], self.coef);
            } else {
                self.fdn.process(a, b, &mut wl[..n], &mut wr[..n], self.coef);
            }
            for i in 0..n {
                let g = self.gain.next(self.coef);
                wl[i] *= g;
                wr[i] *= g;
            }
        }
        let leaving = self.now != self.style;
        for i in 0..n {
            self.vol = (self.vol + if leaving { -self.step } else { self.step }).clamp(0.0, 1.0);
            out_l[i] += wl[i] * self.vol;
            out_r[i] += wr[i] * self.vol;
        }
        if leaving && self.vol <= 0.0 {
            self.switch();
        }
    }
}

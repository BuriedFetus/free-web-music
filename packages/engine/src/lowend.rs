//! The band's low end, worked out between the instruments (on their sound before the fader, judged at the level you hear), so a kick, a bass, a guitar
//! and a pad don't pile up under 150 Hz into mud. Automatic, as an engineer would mix it:
//!
//! 1. The kick ducks the rest: when a drum machine's low band hits, every other instrument's low band dips
//!    (up to 5 dB, back in ~90 ms), the more the closer they were in level (sidechain on the sub only).
//! 2. One owner for the low end: the instrument that is clearly a bass (most of its energy under 150 Hz)
//!    owns it; while it plays, the others' low band is cut by up to 6 dB (the high-pass an engineer puts on
//!    guitars, keys and pads), reaching into the 150–250 Hz mud.
//!
//! Each is a low shelf (Simper's state-variable shelf, Q 0.707: monotonic, no bump above the corner): the duck at
//! 120 Hz, the give-way cut at 220 Hz. At 0 dB a shelf is exactly its input, so nothing changes until there is
//! something to fix. The detectors listen to a 2-pole low-pass at 150 Hz.
//! Masking-reduction background: Hafezi & Reiss 2015, Ronan et al. 2018 (arXiv 1803.09960).

use crate::{BLOCK, MAX_SLOTS};

const SPLIT_HZ: f32 = 150.0;
const DUCK_HZ: f32 = 120.0;
const CUT_HZ: f32 = 220.0;
const DUCK_DB: f32 = 5.0;
const OWNER_CUT_DB: f32 = 6.0;
/// Targets are worked out every this many samples; the gains glide every sample.
const STEP: usize = 16;

/// A clean 2-pole low-pass (TPT state-variable, Q 0.707), one per side.
#[derive(Clone, Copy)]
struct Lp2 {
    s1: f32,
    s2: f32,
}
impl Lp2 {
    const fn new() -> Lp2 {
        Lp2 { s1: 0.0, s2: 0.0 }
    }
    #[inline(always)]
    fn tick(&mut self, x: f32, a1: f32, a2: f32, a3: f32) -> f32 {
        let v3 = x - self.s2;
        let v1 = a1 * self.s1 + a2 * v3;
        let v2 = self.s2 + a2 * self.s1 + a3 * v3;
        self.s1 = 2.0 * v1 - self.s1;
        self.s2 = 2.0 * v2 - self.s2;
        if self.s1.abs() < 1e-20 {
            self.s1 = 0.0;
        }
        if self.s2.abs() < 1e-20 {
            self.s2 = 0.0;
        }
        v2
    }
}

/// A low shelf (Simper, "SVF linear trapezoidal", low shelf: y = x + k(A − 1)·bp + (A² − 1)·lp, with g scaled by
/// 1/√A), one per side; coefficients set every STEP samples from the gliding gain.
#[derive(Clone, Copy)]
struct Shelf {
    s: [[f32; 2]; 2],
    a: (f32, f32, f32),
    m1: f32,
    m2: f32,
}
impl Shelf {
    const fn new() -> Shelf {
        Shelf { s: [[0.0; 2]; 2], a: (0.0, 0.0, 0.0), m1: 0.0, m2: 0.0 }
    }
    fn set(&mut self, gain: f32, tan_w: f32) {
        let a = libm::sqrtf(gain.max(1e-4)); // A² = the shelf's gain
        let g = tan_w / libm::sqrtf(a);
        let k = core::f32::consts::SQRT_2;
        let a1 = 1.0 / (1.0 + g * (g + k));
        self.a = (a1, g * a1, g * g * a1);
        self.m1 = k * (a - 1.0);
        self.m2 = a * a - 1.0;
    }
    #[inline(always)]
    fn tick(&mut self, side: usize, x: f32) -> f32 {
        if self.m2 == 0.0 && self.s[side] == [0.0, 0.0] {
            return x;
        }
        let (a1, a2, a3) = self.a;
        let [s1, s2] = self.s[side];
        let v3 = x - s2;
        let v1 = a1 * s1 + a2 * v3;
        let v2 = s2 + a2 * s1 + a3 * v3;
        let n1 = 2.0 * v1 - s1;
        let n2 = 2.0 * v2 - s2;
        self.s[side] = [if n1.abs() < 1e-20 { 0.0 } else { n1 }, if n2.abs() < 1e-20 { 0.0 } else { n2 }];
        x + self.m1 * v1 + self.m2 * v2
    }
}

#[derive(Clone, Copy)]
struct Lane {
    lp: [Lp2; 2],
    duck: Shelf,
    cut: Shelf,
    /// Fast low-band level (peak follower), slow low-band and full power (~300 ms).
    fast: f32,
    slow_low: f32,
    slow_full: f32,
    /// The shelves' gains now (linear), and where they are going.
    g_duck: f32,
    g_cut: f32,
    t_duck: f32,
    t_cut: f32,
    /// How much it is being ducked / cut right now (dB, for tests and meters).
    pub duck_db: f32,
    pub cut_db: f32,
}
impl Lane {
    const fn new() -> Lane {
        Lane { lp: [Lp2::new(); 2], duck: Shelf::new(), cut: Shelf::new(), fast: 0.0, slow_low: 0.0, slow_full: 0.0, g_duck: 1.0, g_cut: 1.0, t_duck: 1.0, t_cut: 1.0, duck_db: 0.0, cut_db: 0.0 }
    }
}

#[inline(always)]
fn db(x: f32) -> f32 {
    20.0 * libm::log10f(x.max(1e-9))
}

pub struct LowEnd {
    pub on: bool,
    lanes: [Lane; MAX_SLOTS],
    a: (f32, f32, f32),
    /// tan(π f / fs) of the duck and cut shelves' corners.
    w_duck: f32,
    w_cut: f32,
    /// The drum machines' low band, summed, for this block; and its follower.
    drum_low: [f32; BLOCK],
    drum_env: f32,
    /// Follower coefficients: attack, release (fast), slow power, gain glide down / up.
    att: f32,
    rel: f32,
    slow: f32,
    g_down: f32,
    g_up: f32,
    /// The slot that owns the low end, if any; a different answer waiting to last long enough, and for how long.
    pub owner: Option<usize>,
    pending: Option<usize>,
    pending_for: f32,
    hold: f32,
}

impl LowEnd {
    pub fn new(fs: f32) -> LowEnd {
        let g = libm::tanf(core::f32::consts::PI * SPLIT_HZ / fs);
        let k = core::f32::consts::SQRT_2;
        let a1 = 1.0 / (1.0 + g * (g + k));
        let c = |s: f32| 1.0 - libm::expf(-1.0 / (s * fs));
        LowEnd {
            on: true,
            lanes: [Lane::new(); MAX_SLOTS],
            a: (a1, g * a1, g * g * a1),
            w_duck: libm::tanf(core::f32::consts::PI * DUCK_HZ / fs),
            w_cut: libm::tanf(core::f32::consts::PI * CUT_HZ / fs),
            drum_low: [0.0; BLOCK],
            drum_env: 0.0,
            att: c(0.001),
            rel: c(0.06),
            slow: c(0.3),
            g_down: c(0.003),
            g_up: c(0.09),
            owner: None,
            pending: None,
            pending_for: 0.0,
            hold: 0.4 * fs, // samples a new owner must last
        }
    }

    pub fn reset(&mut self, slot: usize) {
        if let Some(l) = self.lanes.get_mut(slot) {
            *l = Lane::new();
        }
        if self.owner == Some(slot) {
            self.owner = None;
        }
    }

    /// Before a block's slots render.
    pub fn begin(&mut self, n: usize) {
        self.drum_low[..n].fill(0.0);
    }

    /// A drum machine's output (span `from..`): it is listened to, never changed. `heard`: its strip's gain now.
    pub fn drum(&mut self, slot: usize, heard: f32, l: &[f32], r: &[f32], from: usize) {
        if !self.on {
            return;
        }
        let (a1, a2, a3) = self.a;
        let ln = &mut self.lanes[slot];
        for (k, (x, y)) in l.iter().zip(r.iter()).enumerate() {
            let m = 0.5 * heard * (x + y);
            let lo = ln.lp[0].tick(m, a1, a2, a3);
            self.drum_low[from + k] += lo;
            ln.slow_low += (lo * lo - ln.slow_low) * self.slow;
            ln.slow_full += (m * m - ln.slow_full) * self.slow;
        }
    }

    /// The drums' low-band envelope over the span, once all drum machines have rendered it.
    fn drum_env_at(&mut self, i: usize) -> f32 {
        let x = self.drum_low[i].abs();
        let c = if x > self.drum_env { self.att } else { self.rel };
        self.drum_env += (x - self.drum_env) * c;
        self.drum_low[i] = self.drum_env; // from here on the buffer holds the envelope
        self.drum_env
    }

    /// Turn the summed drum low band (span) into its envelope. Call after every drum slot, before the others.
    pub fn drums_done(&mut self, from: usize, to: usize) {
        if !self.on {
            return;
        }
        for i in from..to {
            self.drum_env_at(i);
        }
    }

    /// Any other instrument's output (span `from..`), in place. `heard`: its strip's gain now (the levels compared
    /// are the ones in the mix; the sound itself is still before its fader).
    pub fn tonal(&mut self, slot: usize, heard: f32, l: &mut [f32], r: &mut [f32], from: usize) {
        let (a1, a2, a3) = self.a;
        let owner = self.owner;
        let owner_low = owner.map_or(0.0, |o| self.lanes[o].slow_low);
        let (wd, wc) = (self.w_duck, self.w_cut);
        let ln = &mut self.lanes[slot];
        if !self.on {
            *ln = Lane::new();
            return;
        }
        // the owner's presence (−50 … −30 dB RMS → 0 … 1) sets how much the others give way
        let presence = ((10.0 * libm::log10f(owner_low.max(1e-12)) + 50.0) / 20.0).clamp(0.0, 1.0);
        let cut = if owner.is_some() && owner != Some(slot) { OWNER_CUT_DB * presence } else { 0.0 };
        for (k, (x, y)) in l.iter_mut().zip(r.iter_mut()).enumerate() {
            let m = 0.5 * heard * (*x + *y);
            let lo_m = ln.lp[0].tick(m, a1, a2, a3);
            let a = lo_m.abs();
            ln.fast += (a - ln.fast) * if a > ln.fast { self.att } else { self.rel };
            ln.slow_low += (lo_m * lo_m - ln.slow_low) * self.slow;
            ln.slow_full += (m * m - ln.slow_full) * self.slow;
            if k % STEP == 0 {
                let d = self.drum_low[from + k];
                let duck = if d > 0.003 && ln.fast > 0.001 { DUCK_DB * ((db(d) - db(ln.fast) + 6.0) / 12.0).clamp(0.0, 1.0) } else { 0.0 };
                ln.duck_db = duck;
                ln.cut_db = cut;
                ln.t_duck = libm::powf(10.0, -duck / 20.0);
                ln.t_cut = libm::powf(10.0, -cut / 20.0);
                // glide (per STEP: the glide coefficients are per sample) and set the shelves
                let glide = |g: &mut f32, t: f32, down: f32, up: f32| {
                    let c = if t < *g { down } else { up };
                    *g += (t - *g) * (1.0 - libm::powf(1.0 - c, STEP as f32));
                    if (*g - 1.0).abs() < 1e-4 && t == 1.0 {
                        *g = 1.0;
                    }
                };
                glide(&mut ln.g_duck, ln.t_duck, self.g_down, self.g_up);
                glide(&mut ln.g_cut, ln.t_cut, self.g_down, self.g_up);
                if ln.g_duck == 1.0 { ln.duck.m1 = 0.0; ln.duck.m2 = 0.0; } else { ln.duck.set(ln.g_duck, wd); }
                if ln.g_cut == 1.0 { ln.cut.m1 = 0.0; ln.cut.m2 = 0.0; } else { ln.cut.set(ln.g_cut, wc); }
            }
            *x = ln.cut.tick(0, ln.duck.tick(0, *x));
            *y = ln.cut.tick(1, ln.duck.tick(1, *y));
        }
    }

    /// After a block: who owns the low end now? A clear bass (≥ 55 % of its power under 150 Hz, above −50 dB);
    /// a new one takes over only when 3 dB stronger, so ownership doesn't flutter.
    pub fn end(&mut self, n: usize, is_tonal: impl Fn(usize) -> bool) {
        if !self.on {
            self.owner = None;
            self.pending = None;
            return;
        }
        let mut best: Option<(usize, f32)> = None;
        for (i, ln) in self.lanes.iter().enumerate() {
            if !is_tonal(i) || ln.slow_low < 1e-5 || ln.slow_low < 0.55 * ln.slow_full {
                continue;
            }
            if best.map_or(true, |(_, p)| ln.slow_low > p) {
                best = Some((i, ln.slow_low));
            }
        }
        let want = match (self.owner, best) {
            (_, None) => None,
            (Some(o), Some((b, p))) if o != b && is_tonal(o) && self.lanes[o].slow_low >= 0.55 * self.lanes[o].slow_full && p < 2.0 * self.lanes[o].slow_low => Some(o),
            (_, Some((b, _))) => Some(b),
        };
        // a change only counts once it has lasted 0.4 s: ownership must not flutter between two parts
        if want == self.owner {
            self.pending = None;
            self.pending_for = 0.0;
        } else if want == self.pending {
            self.pending_for += n as f32;
            if self.pending_for >= self.hold {
                self.owner = want;
                self.pending = None;
                self.pending_for = 0.0;
            }
        } else {
            self.pending = want;
            self.pending_for = n as f32;
        }
    }

    pub fn lane(&self, slot: usize) -> (f32, f32) {
        (self.lanes[slot].duck_db, self.lanes[slot].cut_db)
    }
}

//! SNAP: chords, keys and plucks in a night greenhouse (plan and research: docs/SNAP.md). VA_BEER's sibling: it leaves
//! the bass alone. Ten voices, each one of two plants:
//!   Flytrap = an analog polysynth: a pulse whose width moves (or a saw, or between: Tone), a second one detuned to the
//!     other side (Thick), a sub, Air (noise), Drive, a warm 4-pole low-pass with its own envelope and a slow Breath;
//!   Pitcher = phase distortion: a cosine read with a bent phase, eight ways. How far it is bent follows Tone and the
//!     filter envelope, like a lid that opens and shuts.
//! Every note starts with a snap (a click of noise and a pitch blip), so plucks bite without velocity.
//! Then: Bloom (six sympathetic strings tuned to the chord), the chorus (a mono sum through two short delays that move
//! in opposite directions), tape age, a synced echo whose repeats get darker, the well (a plate reverb), a low cut, the level.
//! Modulation: two envelopes and two LFOs, one set for the whole instrument, move any continuous param but their own.
//! Chords (the seed jars), voice leading, strum and the arpeggiator run here too, on time to 16 samples.

use crate::device::{Device, ModSource, RouteError, MAX_ROUTES};
use crate::dsp::env::{Adsr, AdsrCoefs, AdsrTimes};
use crate::dsp::osc::{blep4, crossed, Sub};
use crate::dsp::rng::Rng;
use crate::dsp::svf::Svf;
use crate::dsp::{clamp01, cosf, exp2, flush, note_hz, one_pole_coef, sat, sinf, tanf, PI, TAU};
use crate::fx::line::{self, lp_coef, one_pole, Line};
use crate::fx::reverb::Reverb;

pub const VOICES: usize = 10;
const STRINGS: usize = 6;
const CTL: usize = 16;
const MAX_HELD: usize = 16;
const MAX_PEND: usize = 48;
/// Longest echo, seconds (a longer note value is halved until it fits).
const ECHO_MAX: f32 = 1.5;
/// Notes a chord has at most.
pub const CHORD_MAX: usize = 5;
/// A voice the arpeggiator started (no key lets it go: its gate does).
const ARP_KEY: u8 = 255;
pub const VIZ: usize = 28;
/// Modulation and the shared settings move every this many samples.
const CHUNK: usize = 32;

pub mod p {
    pub const PLANT: usize = 0;
    pub const WAVE: usize = 1;
    pub const TONE: usize = 2;
    pub const THICK: usize = 3;
    pub const SUB: usize = 4;
    pub const AIR: usize = 5;
    pub const BITE: usize = 6;
    pub const CUT: usize = 7;
    pub const RES: usize = 8;
    pub const FENV: usize = 9;
    pub const FDEC: usize = 10;
    pub const BREATH: usize = 11;
    pub const BRATE: usize = 12;
    pub const ATK: usize = 13;
    pub const DEC: usize = 14;
    pub const SUS: usize = 15;
    pub const REL: usize = 16;
    pub const DRIFT: usize = 17;
    pub const VIB: usize = 18;
    pub const HEAT: usize = 19;
    pub const CHORUS: usize = 20;
    pub const SPORES: usize = 21;
    pub const WIDTH: usize = 22;
    pub const FOG: usize = 23;
    pub const DRIP: usize = 24;
    pub const DTIME: usize = 25;
    pub const DFB: usize = 26;
    pub const BLOOM: usize = 27;
    pub const BRING: usize = 28;
    pub const BTUNE: usize = 29;
    pub const CHORD: usize = 30;
    pub const VOICING: usize = 31;
    pub const LEAD: usize = 32;
    pub const STRUM: usize = 33;
    pub const ARP: usize = 34;
    pub const MODE: usize = 35;
    pub const RATE: usize = 36;
    pub const OCT: usize = 37;
    pub const GATE: usize = 38;
    pub const HOLD: usize = 39;
    pub const LOWCUT: usize = 40;
    pub const LVL: usize = 41;
    pub const WELL: usize = 42;
    pub const WSIZE: usize = 43;
    pub const WTONE: usize = 44;
    pub const WPRE: usize = 45;
    pub const L1W: usize = 46;
    pub const L1R: usize = 47;
    pub const L1Y: usize = 48;
    pub const L1D: usize = 49;
    pub const L1M: usize = 50;
    pub const L2W: usize = 51;
    pub const L2R: usize = 52;
    pub const L2Y: usize = 53;
    pub const L2D: usize = 54;
    pub const L2M: usize = 55;
    pub const E1A: usize = 56;
    pub const E1D: usize = 57;
    pub const E1S: usize = 58;
    pub const E1R: usize = 59;
    pub const E1M: usize = 60;
    pub const E2A: usize = 61;
    pub const E2D: usize = 62;
    pub const E2S: usize = 63;
    pub const E2R: usize = 64;
    pub const E2M: usize = 65;
    pub const COUNT: usize = 66;
}

/// Parameter ids, in index order (they match `devices/snap.json`).
pub const IDS: [&str; p::COUNT] = [
    "plant", "wave", "tone", "thick", "sub", "air", "bite", "cut", "res", "fenv", "fdec", "breath", "brate", "atk", "dec", "sus", "rel", "drift", "vib", "heat", "chorus", "spores", "width", "fog", "drip", "dtime", "dfb", "bloom", "bring", "btune", "chord", "voicing", "lead", "strum", "arp", "mode", "rate", "oct", "gate", "hold", "lowcut", "lvl", "well", "wsize", "wtone", "wpre", "l1w", "l1r", "l1y", "l1d", "l1m", "l2w", "l2r", "l2y", "l2d", "l2m", "e1A", "e1D", "e1S", "e1R", "e1m", "e2A", "e2D", "e2S", "e2R", "e2m",
];

/// "Midnight snap", stored values (enums: their index).
pub const DEFAULTS: [f32; p::COUNT] = [
    0.0, 0.0, 0.62, 0.35, 0.3, 0.0, 0.5, 0.5, 0.2, 0.55, 0.45, 0.1, 0.35, 0.13, 0.52, 0.15, 0.45, 0.3, 0.1, 0.25, 1.0, 0.45, 0.6, 0.15, 0.2, 3.0, 0.4, 0.15, 0.6, 0.0, 0.0, 0.0, 1.0, 0.12, 0.0, 0.0, 1.0, 0.0, 0.5, 0.0, 0.57, 0.7, 0.0, 0.55, 0.4, 0.35, 0.0, 0.45, 0.0, 2.0, 0.0, 0.0, 0.3, 0.0, 4.0, 0.0, 0.1, 0.55, 0.0, 0.45, 0.0, 0.7, 0.55, 0.7, 0.45, 0.0,
];

/// Number of choices (0 = a continuous param).
pub const CHOICES: [u8; p::COUNT] = [
    2, 8, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 4, 0, 0, 0, 0, 7, 0, 0, 0, 3, 7, 3, 2, 0, 2, 4, 4, 3, 0, 2, 0, 0, 0, 0, 0, 0, 5, 0, 2, 8, 2, 5, 0, 2, 8, 2, 0, 0, 0, 0, 2, 0, 0, 0, 0, 2,
];

const JARS: [&[i32]; 7] = [&[0], &[0, 4, 7], &[0, 3, 7], &[0, 4, 7, 10], &[0, 5, 7], &[0, 4, 7, 14], &[0, 3, 7, 10]];
/// Lengths in 16th notes.
const ARP_LEN: [f64; 4] = [2.0, 1.0, 2.0 / 3.0, 0.5];
/// The LFOs' lengths in time with the song.
const LFO_LEN: [f64; 8] = [64.0, 32.0, 16.0, 8.0, 4.0, 2.0, 4.0 / 3.0, 1.0];
/// Each LFO's params: shape, speed, clock, length, start. Each envelope's: A, D, S, R, start.
const LFO_P: [[usize; 5]; 2] = [[p::L1W, p::L1R, p::L1Y, p::L1D, p::L1M], [p::L2W, p::L2R, p::L2Y, p::L2D, p::L2M]];
const ENV_P: [[usize; 5]; 2] = [[p::E1A, p::E1D, p::E1S, p::E1R, p::E1M], [p::E2A, p::E2D, p::E2S, p::E2R, p::E2M]];
const ECHO_LEN: [f32; 7] = [1.0, 4.0 / 3.0, 2.0, 3.0, 4.0, 6.0, 8.0];

#[inline]
fn exp_map(v: f32, lo: f32, hi: f32) -> f32 {
    lo * exp2(v * libm::log2f(hi / lo))
}
/// Physical value of a continuous param. Must match the "map" entries in snap.json (ms here are seconds).
pub fn phys(i: usize, v: f32) -> f32 {
    match i {
        p::CUT => exp_map(v, 80.0, 16_000.0),
        p::FDEC => exp_map(v, 0.02, 4.0),
        p::BRATE => exp_map(v, 0.05, 8.0),
        p::ATK => exp_map(v, 0.001, 3.0),
        p::DEC => exp_map(v, 0.02, 5.0),
        p::REL => exp_map(v, 0.02, 6.0),
        p::BRING => exp_map(v, 0.3, 8.0),
        p::LOWCUT => exp_map(v, 20.0, 400.0),
        p::WSIZE => exp_map(v, 0.4, 10.0),
        p::WPRE => exp_map(v, 0.002, 0.1),
        p::L1R | p::L2R => exp_map(v, 0.05, 20.0),
        p::E1A | p::E2A => exp_map(v, 0.001, 5.0),
        p::E1D | p::E1R | p::E2D | p::E2R => exp_map(v, 0.02, 8.0),
        _ => v,
    }
}

/// A chord as sorted notes.
#[derive(Clone, Copy, PartialEq, Debug)]
pub struct Chord {
    pub n: [i32; CHORD_MAX],
    pub len: usize,
}
impl Chord {
    pub fn notes(&self) -> &[i32] {
        &self.n[..self.len]
    }
    fn sort(&mut self) {
        self.n[..self.len].sort_unstable();
    }
    /// How far the hands move from `prev` (semitones, all fingers).
    pub fn moved(&self, prev: &Chord) -> i32 {
        let m = self.len.max(prev.len);
        (0..m).map(|i| (self.n[i.min(self.len - 1)] - prev.n[i.min(prev.len - 1)]).abs()).sum()
    }
}
/// The notes a key plays: the jar's chord on `root`, spread by `voicing`, in the inversion nearest to `prev`.
pub fn chord(root: i32, jar: usize, voicing: usize, prev: Option<&Chord>) -> Chord {
    let iv = JARS[jar.min(JARS.len() - 1)];
    let mut c = Chord { n: [root; CHORD_MAX], len: iv.len() };
    for (o, i) in c.n.iter_mut().zip(iv) {
        *o = root + i;
    }
    if c.len == 1 {
        return c;
    }
    if voicing > 0 {
        c.n[1] += 12; // open: the third (or fourth) an octave up
    }
    if voicing > 1 {
        c.n[c.len] = root + 24; // wide: and the root on top
        c.len += 1;
    }
    c.sort();
    let Some(prev) = prev else { return c };
    // inversions: the lowest note up an octave, or the highest down, up to a whole turn each way
    let (mut best, mut cost) = (c, c.moved(prev));
    for up in [true, false] {
        let mut x = c;
        for _ in 0..c.len {
            if up {
                x.n[0] += 12;
            } else {
                x.n[x.len - 1] -= 12;
            }
            x.sort();
            if (1..x.len).any(|i| x.n[i] == x.n[i - 1]) {
                continue; // two fingers on one key (a wide chord folded onto itself)
            }
            let m = x.moved(prev);
            if m < cost {
                best = x;
                cost = m;
            }
        }
    }
    best
}

/// Saw → pulse in one oscillator: a saw minus `mix` × a second one `pw` of a cycle later. Edges are band-limited
/// (as in `dsp::osc`). The width changes only where a cycle starts, so no edge is ever skipped.
#[derive(Clone, Copy)]
struct Morph {
    t: f32,
    pw: f32,
    d1: f32,
    d2: f32,
    carry: f32,
}
impl Morph {
    const fn new() -> Morph {
        Morph { t: 0.0, pw: 0.5, d1: 0.0, d2: 0.0, carry: 0.0 }
    }
    #[inline(always)]
    fn edge(&mut self, y: &mut f32, f: f32, h: f32) {
        self.d2 += h * blep4(f - 2.0);
        self.d1 += h * blep4(f - 1.0);
        *y += h * blep4(f);
        self.carry += h * blep4(f + 1.0);
    }
    #[inline]
    fn next(&mut self, dt: f32, pw: f32, mix: f32) -> f32 {
        let t0 = self.t;
        let mut t = t0 + dt;
        let wrapped = t >= 1.0;
        if wrapped {
            t -= 1.0;
        }
        self.t = t;
        let mut y = core::mem::take(&mut self.carry) + 2.0 * t - 1.0;
        if let Some(f) = crossed(0.0, t0, dt) {
            self.edge(&mut y, f, -2.0);
        }
        if mix > 0.0 {
            let t2 = if t >= self.pw { t - self.pw } else { t - self.pw + 1.0 };
            y -= mix * (2.0 * t2 - 1.0);
            if let Some(f) = crossed(self.pw, t0, dt) {
                self.edge(&mut y, f, 2.0 * mix);
            }
        }
        if wrapped && t < pw && t < self.pw {
            self.pw = pw;
        }
        let out = self.d2;
        self.d2 = self.d1;
        self.d1 = y;
        out
    }
}

/// One sample of a bent cosine: `t` the phase 0..1, `a` how far it is bent 0..1, `dt` the phase step (no part of the
/// bend is quicker than a few samples, which keeps high notes clean). DC is taken out where the shape has any.
#[inline]
pub fn pd(wave: usize, t: f32, a: f32, dt: f32) -> f32 {
    let fast = |x: f32| x.max(5.0 * dt).min(0.5);
    match wave {
        1 => {
            let s = fast(0.5 * (1.0 - 0.96 * a));
            let ph = if t < 0.5 { (0.5 * t / s).min(0.5) } else { 0.5 + (0.5 * (t - 0.5) / s).min(0.5) };
            cosf(TAU * ph)
        }
        2 => {
            let s = (1.0 - 0.93 * a).max(8.0 * dt).min(1.0);
            if t < s { cosf(TAU * t / s) - (1.0 - s) } else { s }
        }
        3 => {
            let d = 1.0 - (0.65 * a).min(1.0 - (8.0 * dt).min(1.0));
            if t < d { sinf(TAU * t / d) } else { sinf(TAU * (t - d) / (1.0 - d).max(1e-4)) }
        }
        4 => {
            let s = fast(0.5 * (1.0 - 0.96 * a));
            let mean = 0.5 - s;
            if t < 0.5 { cosf(TAU * t) - mean } else { cosf(TAU * (0.5 + (0.5 * (t - 0.5) / s).min(0.5))) - mean }
        }
        5..=7 => {
            // a cosine that starts again with every cycle under a window that ends at nothing: a filter's ring, without one
            let r = (1.0 + a * 14.0).min(0.17 / dt).max(1.0);
            let (w, mean) = match wave {
                5 => (1.0 - t, 0.5),
                6 => (1.0 - (2.0 * t - 1.0).abs(), 0.5),
                _ => (if t < 0.5 { 1.0 } else { 2.0 - 2.0 * t }, 0.75),
            };
            // the ring's own part of the DC, which only counts while it is slow
            let ring = if r < 4.0 {
                let k = TAU * r;
                let (c1, c2) = (cosf(0.5 * k), cosf(k));
                match wave {
                    5 => (1.0 - c2) / (k * k),
                    6 => 2.0 * (2.0 * c1 - 1.0 - c2) / (k * k),
                    _ => 2.0 * (c1 - c2) / (k * k),
                }
            } else {
                0.0
            };
            (1.0 - cosf(TAU * r * t)) * w - mean + ring
        }
        _ => {
            let d = fast(0.5 * (1.0 - 0.97 * a));
            let ph = if t < d { 0.5 * t / d } else { 0.5 + 0.5 * (t - d) / (1.0 - d) };
            cosf(TAU * ph)
        }
    }
}

#[derive(Clone, Copy)]
struct Voice {
    note: i32,
    key: u8,
    vel: f32,
    held: bool,
    live: bool,
    age: u32,
    /// Samples until its gate shuts (the arpeggiator), or -1.
    gate: i32,
    /// Seconds since it started.
    t: f32,
    m: [Morph; 2],
    ph: [f32; 2],
    sub: Sub,
    bend: f32,
    click: f32,
    drift: f32,
    dgoal: f32,
    lp: [[Svf; 2]; 2],
    amp: Adsr,
    filt: Adsr,
    // per control period
    dt: [f32; 2],
    g: f32,
    pw: f32,
    bend_to: f32,
}
impl Voice {
    const fn new() -> Voice {
        Voice {
            note: 0, key: 0, vel: 0.0, held: false, live: false, age: 0, gate: -1, t: 0.0, m: [Morph::new(); 2], ph: [0.0; 2], sub: Sub::new(), bend: 0.0, click: 0.0, drift: 0.0,
            dgoal: 0.0, lp: [[Svf::new(); 2]; 2], amp: Adsr::new(), filt: Adsr::new(), dt: [0.0; 2], g: 0.1, pw: 0.5, bend_to: 0.0,
        }
    }
    fn release(&mut self) {
        self.held = false;
        self.gate = -1;
        self.amp.gate_off();
        self.filt.gate_off();
    }
}

#[derive(Clone, Copy, Default)]
struct Held {
    note: u8,
    vel: f32,
}
/// A strummed note waiting for its turn.
#[derive(Clone, Copy, Default)]
struct Pend {
    at: i32,
    note: i32,
    key: u8,
    vel: f32,
}

#[derive(Clone, Copy)]
struct Lfo {
    ph: f32,
    held: f32,
    out: f32,
}
#[derive(Clone, Copy)]
struct Route {
    src: usize, // 0, 1: the envelopes; 2, 3: the LFOs
    target: usize,
    depth: f32,
}
fn source_index(src: ModSource) -> Option<usize> {
    match src {
        ModSource::Env1 => Some(0),
        ModSource::Env2 => Some(1),
        ModSource::Lfo1 => Some(2),
        ModSource::Lfo2 => Some(3),
        _ => None,
    }
}
/// Any continuous param but the source's own.
pub fn route_allowed(src: ModSource, target: usize) -> bool {
    let Some(s) = source_index(src) else { return false };
    let own = if s < 2 { ENV_P[s] } else { LFO_P[s - 2] };
    target < p::COUNT && CHOICES[target] == 0 && !own.contains(&target)
}

struct Str {
    line: Line,
    note: f32,
    d: f32,
    lp: f32,
    fb: f32,
}

pub struct Snap {
    fs: f32,
    params: [f32; p::COUNT],
    eff: [f32; p::COUNT],
    /// What is set, eased; `eff` adds the links.
    base: [f32; p::COUNT],
    routes: [Option<Route>; MAX_ROUTES],
    menv: [Adsr; 2],
    lfo: [Lfo; 2],
    /// What each source puts out now: ENV 1, 2 (0..1), LFO 1, 2 (-1..1).
    src: [f32; 4],
    gain: f32,
    primed: bool,
    v: [Voice; VOICES],
    clock: u32,
    rng: Rng,
    ctl_n: usize,
    amp_c: AdsrCoefs,
    filt_c: AdsrCoefs,
    /// Slow clocks, 0..1: the garden's two sways, the breath, the vibrato.
    sway_ph: [f32; 2],
    sway: f32,
    breath_ph: f32,
    breath: f32,
    vib_ph: f32,
    // playing
    held: [Held; MAX_HELD],
    held_n: usize,
    latched: [Held; MAX_HELD],
    latched_n: usize,
    pend: [Pend; MAX_PEND],
    pend_n: usize,
    prev: Option<Chord>,
    bpm: f32,
    pos: f64,
    playing: bool,
    arp_i: usize,
    arp_wait: f32,
    arp_step: i64,
    arp_last: i32,
    // effects
    strings: [Str; STRINGS],
    next_string: usize,
    str_hp: f32,
    chorus: Line,
    ch_ph: f32,
    ch_wet: f32,
    ch_mode: usize,
    ch_lp: [f32; 2],
    tape: [Line; 2],
    /// Wow (two slow waves) and flutter, 0..1.
    tape_ph: [f32; 3],
    tape_lp: [f32; 2],
    follow: f32,
    pop: f32,
    echo: [Line; 2],
    echo_d: f32,
    echo_lp: [f32; 2],
    well: Reverb,
    /// Samples the well still has to run after its last sound.
    well_tail: i32,
    well_lvl: f32,
    hp: [Svf; 2],
    lvl: [f32; 2],
    drip_ph: f32,
    viz: [f32; VIZ],
}

/// What a `Reverb` needs, seconds (its lines: 0.1 s + 26 158 samples at 29 761 Hz).
const WELL_S: f32 = 0.1 + 26_300.0 / 29_761.0;

fn sizes(fs: f32) -> (usize, usize, usize, usize) {
    let s = |x: f32| (x * fs) as usize + 8;
    (s(1.0 / 38.0), s(0.012), s(0.02), s(ECHO_MAX))
}
/// Delay memory one SNAP needs (floats).
pub fn mem_size(fs: f32) -> usize {
    let (a, b, c, d) = sizes(fs);
    a * STRINGS + b + 2 * c + 2 * d + (WELL_S * fs) as usize + 256
}

impl Snap {
    /// For tests: takes its own memory.
    pub fn new(fs: f32) -> Snap {
        Snap::with_memory(line::take_big(mem_size(fs)), fs)
    }
    pub fn with_memory(mem: &'static mut [f32], fs: f32) -> Snap {
        let (a, b, c, d) = sizes(fs);
        let z = AdsrCoefs::new(&AdsrTimes { a: 0.01, d: 0.1, s: 1.0, r: 0.1 }, fs);
        let ((strings, chorus, tape, echo, well), fits) = line::with_arena(mem, || {
            (
                core::array::from_fn(|i| Str { line: Line::new(a), note: 57.0 + 7.0 * i as f32, d: 100.0, lp: 0.0, fb: 0.0 }),
                Line::new(b),
                [Line::new(c), Line::new(c)],
                [Line::new(d), Line::new(d)],
                Reverb::new(fs),
            )
        });
        debug_assert!(fits, "mem_size is too small");
        let _ = fits;
        Snap {
            fs, params: DEFAULTS, eff: DEFAULTS, base: DEFAULTS, routes: [None; MAX_ROUTES], menv: [Adsr::new(); 2], lfo: [Lfo { ph: 0.0, held: 0.0, out: 0.0 }; 2], src: [0.0; 4], gain: 0.0, primed: false, v: [Voice::new(); VOICES], clock: 0, rng: Rng::new(0x54A9), ctl_n: 0, amp_c: z, filt_c: z,
            sway_ph: [0.0, 0.16], sway: 0.0, breath_ph: 0.0, breath: 0.0, vib_ph: 0.0,
            held: [Held::default(); MAX_HELD], held_n: 0, latched: [Held::default(); MAX_HELD], latched_n: 0, pend: [Pend::default(); MAX_PEND], pend_n: 0, prev: None,
            bpm: 120.0, pos: 0.0, playing: false, arp_i: 0, arp_wait: 0.0, arp_step: i64::MIN, arp_last: -1,
            strings, next_string: 0, str_hp: 0.0, chorus, ch_ph: 0.0, ch_wet: 0.0, ch_mode: 1, ch_lp: [0.0; 2], tape, tape_ph: [0.0, 0.2, 0.0], tape_lp: [0.0; 2], follow: 0.0, pop: 0.0,
            echo, echo_d: 0.25 * fs, echo_lp: [0.0; 2], well, well_tail: 0, well_lvl: 0.0, hp: [Svf::new(); 2], lvl: [0.0; 2], drip_ph: 0.0, viz: [0.0; VIZ],
        }
    }
    fn choice(&self, i: usize) -> usize {
        self.params[i] as usize
    }
    /// Voices sounding now (held or releasing).
    pub fn active(&self) -> usize {
        self.v.iter().filter(|v| v.live).count()
    }
    /// The notes sounding with a gate open, sorted (tests, and what the strings are tuned to).
    pub fn sounding(&self) -> ([i32; VOICES], usize) {
        let (mut out, mut n) = ([0; VOICES], 0);
        for v in self.v.iter().filter(|v| v.live && v.held) {
            out[n] = v.note;
            n += 1;
        }
        out[..n].sort_unstable();
        (out, n)
    }
    /// The note the firefly sits on (the arpeggiator's last one), or -1.
    pub fn firefly(&self) -> i32 {
        self.arp_last
    }

    // ---- playing ----
    fn start(&mut self, note: i32, vel: f32, key: u8, gate: i32) {
        let note = note.clamp(0, 127);
        let fresh = !self.v.iter().any(|v| v.live && v.held);
        for i in 0..2 {
            if fresh || self.choice(ENV_P[i][4]) == 0 {
                self.menv[i].gate_on();
            }
            if self.choice(LFO_P[i][4]) == 1 {
                self.lfo[i].ph = 0.0;
                self.lfo[i].held = self.rng.bipolar();
            }
        }
        let find = |f: &dyn Fn(&Voice) -> bool| (0..VOICES).filter(|&i| f(&self.v[i])).min_by_key(|&i| self.v[i].age);
        let i = find(&|v| v.live && v.note == note).or_else(|| find(&|v| !v.live)).or_else(|| find(&|v| !v.held)).or_else(|| find(&|_| true)).unwrap_or(0);
        self.clock = self.clock.wrapping_add(1);
        let (p0, p1) = ((self.rng.next_u32() >> 8) as f32 / 16_777_216.0, (self.rng.next_u32() >> 8) as f32 / 16_777_216.0);
        let d = self.rng.bipolar();
        let v = &mut self.v[i];
        if !v.live {
            *v = Voice::new();
            v.m[0].t = p0;
            v.m[1].t = p1;
            v.ph[1] = p1; // the pitcher's first phase starts at 0: the same glassy attack every time
            v.drift = d;
            v.dgoal = d;
        }
        v.note = note;
        v.key = key;
        v.vel = 0.35 + 0.65 * vel.clamp(0.0, 1.0);
        v.held = true;
        v.live = true;
        v.age = self.clock;
        v.gate = gate;
        v.t = 0.0;
        v.click = 1.0;
        v.amp.gate_on();
        v.filt.gate_on();
        self.tune_strings(note);
        self.ctl_n = 0;
    }
    fn tune_strings(&mut self, note: i32) {
        let fold = |mut n: f32| {
            while n < 48.0 {
                n += 12.0;
            }
            while n > 88.0 {
                n -= 12.0;
            }
            n
        };
        match self.choice(p::BTUNE) {
            0 => {
                // the chord's own notes: each new one takes the string that was tuned longest ago
                let n = fold(note as f32 + if self.next_string % 2 == 1 { 12.0 } else { 0.0 });
                if self.strings.iter().any(|s| (s.note - n).abs() < 0.01) {
                    return;
                }
                self.strings[self.next_string].note = n;
                self.next_string = (self.next_string + 1) % STRINGS;
            }
            kind => {
                let low = self.v.iter().filter(|v| v.live && v.held).map(|v| v.note).min().unwrap_or(note) as f32;
                let iv: [f32; STRINGS] = if kind == 1 { [0.0, 7.0, 12.0, 19.0, 24.0, 31.0] } else { [0.0, 12.0, 24.0, 0.07, 12.09, 23.92] };
                for (s, i) in self.strings.iter_mut().zip(iv) {
                    s.note = fold(low + i);
                }
            }
        }
    }
    fn release_all(&mut self) {
        self.pend_n = 0;
        for v in self.v.iter_mut().filter(|v| v.live && v.held) {
            v.release();
        }
    }
    fn arp_on(&self) -> bool {
        self.params[p::ARP] > 0.5
    }
    /// Where the song is on the arpeggiator's grid: the step, and how far into it.
    fn arp_grid(&self) -> (i64, f64) {
        let x = self.pos / ARP_LEN[self.choice(p::RATE)] + 1e-6;
        let i = libm::floor(x);
        (i as i64, x - i)
    }
    /// The arpeggiator's notes in the order it plays them: (notes, how many, velocity).
    fn pool(&self) -> ([i32; 64], usize, f32) {
        let src = if self.held_n > 0 { &self.held[..self.held_n] } else { &self.latched[..self.latched_n] };
        let (mut one, mut n) = ([0i32; 20], 0);
        for h in src {
            let c = chord(h.note as i32, self.choice(p::CHORD), self.choice(p::VOICING), None);
            for &x in c.notes() {
                if n < one.len() && !one[..n].contains(&x) {
                    one[n] = x;
                    n += 1;
                }
            }
        }
        let mode = self.choice(p::MODE);
        if mode != 3 {
            one[..n].sort_unstable();
        }
        let (mut all, mut m) = ([0i32; 64], 0);
        for o in 0..=self.choice(p::OCT) as i32 {
            for &x in &one[..n] {
                if m < all.len() && x + 12 * o < 128 {
                    all[m] = x + 12 * o;
                    m += 1;
                }
            }
        }
        if mode == 1 {
            all[..m].reverse();
        }
        (all, m, src.first().map_or(0.8, |h| h.vel))
    }
    fn arp_fire(&mut self) {
        let (all, n, vel) = self.pool();
        if n == 0 {
            return;
        }
        let k = if self.choice(p::MODE) == 2 {
            let k = self.rng.next_u32() as usize % n;
            if n > 1 && all[k] == self.arp_last { (k + 1) % n } else { k }
        } else {
            self.arp_i % n
        };
        let accent = if self.arp_i % 4 == 0 { 1.0 } else { 0.85 };
        self.arp_i = self.arp_i.wrapping_add(1);
        self.arp_last = all[k];
        let step = ARP_LEN[self.choice(p::RATE)] as f32 * 15.0 / self.bpm * self.fs;
        self.start(all[k], vel * accent, ARP_KEY, (step * (0.08 + 0.9 * self.eff[p::GATE])) as i32);
    }
    fn arp_tick(&mut self) {
        if !self.arp_on() || self.held_n + self.latched_n == 0 {
            return;
        }
        if self.playing {
            let (i, _) = self.arp_grid();
            if i != self.arp_step {
                self.arp_step = i;
                self.arp_fire();
            }
        } else {
            if self.arp_wait <= 0.0 {
                self.arp_fire();
                self.arp_wait += ARP_LEN[self.choice(p::RATE)] as f32 * 15.0 / self.bpm * self.fs;
            }
            self.arp_wait -= CTL as f32;
        }
    }

    // ---- the envelopes and LFOs, and what they move ----
    fn modulate(&mut self, n: usize) {
        let fs = self.fs;
        let held = self.v.iter().any(|v| v.live && v.held);
        for i in 0..2 {
            let [a, d, s, r, _] = ENV_P[i];
            let c = AdsrCoefs::new(&AdsrTimes { a: phys(a, self.eff[a]), d: phys(d, self.eff[d]), s: self.eff[s], r: phys(r, self.eff[r]) }, fs);
            let e = &mut self.menv[i];
            if !held {
                e.gate_off();
            }
            for _ in 0..n {
                e.next(&c);
            }
            self.src[i] = e.level;
            let [w, r, y, len, start] = LFO_P[i];
            let (w, sync, own) = (self.choice(w), self.choice(y) == 1, self.choice(start) == 1);
            let len = LFO_LEN[self.choice(len)];
            let was = self.lfo[i].ph;
            let ph = if sync && self.playing && !own {
                let x = self.pos / len;
                (x - libm::floor(x)) as f32
            } else {
                let hz = if sync { self.bpm / 15.0 / len as f32 } else { phys(r, self.eff[r]) };
                (was + hz * n as f32 / fs) % 1.0
            };
            if ph < was {
                self.lfo[i].held = self.rng.bipolar();
            }
            let l = &mut self.lfo[i];
            l.ph = ph;
            l.out = match w {
                0 => sinf(TAU * ph),
                1 => 1.0 - 4.0 * ((ph + 0.25) % 1.0 - 0.5).abs(),
                2 => 1.0 - 2.0 * ph,
                3 => if ph < 0.5 { 1.0 } else { -1.0 },
                _ => l.held,
            };
            if w == 1 {
                l.out = -l.out;
            }
            self.src[2 + i] = l.out;
        }
        let per = fs / n.max(1) as f32;
        let (k, fast) = if self.primed { (one_pole_coef(0.012, per), one_pole_coef(0.002, per)) } else { (1.0, 1.0) };
        let mut moved = [0.0f32; p::COUNT];
        let mut linked = [false; p::COUNT];
        for r in self.routes.iter().flatten() {
            moved[r.target] += r.depth * self.src[r.src] * if r.src >= 2 { 0.5 } else { 1.0 };
            linked[r.target] = true;
        }
        for i in 0..p::COUNT {
            if CHOICES[i] > 0 {
                self.eff[i] = self.params[i];
                continue;
            }
            self.base[i] = flush(self.base[i] + (self.params[i] - self.base[i]) * k);
            let to = clamp01(self.base[i] + moved[i]);
            // a square LFO's jump is eased over 2 ms: no click
            self.eff[i] = if linked[i] { flush(self.eff[i] + (to - self.eff[i]) * fast) } else { to };
        }
    }

    // ---- every 16 samples ----
    fn control(&mut self) {
        let fs = self.fs;
        let per = CTL as f32 / fs;
        // strummed notes, the arpeggiator, gates
        let mut k = 0;
        while k < self.pend_n {
            self.pend[k].at -= CTL as i32;
            if self.pend[k].at < 0 {
                let x = self.pend[k];
                self.pend_n -= 1;
                self.pend.copy_within(k + 1..self.pend_n + 1, k);
                self.start(x.note, x.vel, x.key, -1);
            } else {
                k += 1;
            }
        }
        self.arp_tick();
        let e = self.eff;
        // slow movements
        for (ph, hz) in self.sway_ph.iter_mut().zip([0.23, 0.37]) {
            *ph = (*ph + hz * per) % 1.0;
        }
        self.sway = 0.6 * sinf(TAU * self.sway_ph[0]) + 0.4 * sinf(TAU * self.sway_ph[1]);
        self.breath_ph = (self.breath_ph + phys(p::BRATE, e[p::BRATE]) * per) % 1.0;
        self.breath = sinf(TAU * self.breath_ph);
        self.vib_ph = (self.vib_ph + 5.3 * per) % 1.0;
        let vib = sinf(TAU * self.vib_ph) * e[p::VIB] * 0.4;
        let atk = phys(p::ATK, e[p::ATK]);
        self.amp_c = AdsrCoefs::new(&AdsrTimes { a: atk, d: phys(p::DEC, e[p::DEC]), s: e[p::SUS], r: phys(p::REL, e[p::REL]) }, fs);
        self.filt_c = AdsrCoefs::new(&AdsrTimes { a: (atk * 0.6).max(0.0008), d: phys(p::FDEC, e[p::FDEC]), s: 0.0, r: phys(p::REL, e[p::REL]) }, fs);
        let cut = phys(p::CUT, e[p::CUT]);
        let wide = e[p::THICK] * e[p::THICK] * 0.2 + e[p::THICK] * 0.03; // semitones each side
        let blip = e[p::BITE] * 6.0 / (1.0 + atk * 40.0);
        let pitcher = self.choice(p::PLANT) == 1;
        let (tone, fenv) = (e[p::TONE], e[p::FENV]);
        let (sway, breath) = (self.sway, self.breath);
        for v in self.v.iter_mut().filter(|v| v.live) {
            if v.gate >= 0 {
                v.gate -= CTL as i32;
                if v.gate < 0 {
                    v.release();
                }
            }
            v.t += per;
            if self.rng.next_u32() % 2400 == 0 {
                v.dgoal = self.rng.bipolar();
            }
            v.drift += (v.dgoal - v.drift) * per * 1.6;
            let fade = clamp01((v.t - 0.3) / 0.6);
            let n = v.note as f32 + e[p::DRIFT] * (0.14 * v.drift + 0.09 * sway) + vib * fade + blip * exp2(-v.t / 0.005);
            v.dt = [(note_hz(n - wide) / fs).min(0.4), (note_hz(n + wide) / fs).min(0.4)];
            let fe = v.filt.level;
            let track = (v.note - 60) as f32 / 12.0;
            let fc = cut * exp2(fenv * 4.5 * fe + e[p::BREATH] * 1.6 * breath + track * 0.5 + (v.vel - 0.8) * 1.6 + e[p::DRIFT] * 0.15 * v.drift);
            v.g = tanf(PI * fc.clamp(30.0, fs * 0.42) / fs);
            v.pw = (0.5 - 0.42 * clamp01(1.0 - tone * 2.0) + e[p::BREATH] * 0.3 * breath * (1.0 - tone)).clamp(0.06, 0.94);
            if pitcher {
                v.bend_to = clamp01(tone * (1.0 - 0.7 * fenv) + fenv * fe * (0.3 + 0.7 * tone) + e[p::BREATH] * 0.25 * breath - track * 0.06);
            }
        }
        for s in self.strings.iter_mut() {
            const DAMP: f32 = 0.42;
            let per = fs / note_hz(s.note);
            let d = (per - (1.0 - DAMP) / DAMP).max(4.0);
            s.d += (d - s.d) * 0.02;
            s.fb = exp2(-9.966 * per / (fs * phys(p::BRING, e[p::BRING])));
        }
        // the echo's time glides like a tape, never longer than its memory
        let mut d = ECHO_LEN[self.choice(p::DTIME)] * 15.0 / self.bpm;
        while d > ECHO_MAX * 0.98 {
            d *= 0.5;
        }
        self.echo_d += (d * fs - self.echo_d) * if self.primed { 0.004 } else { 1.0 };
        self.drip_ph = if self.playing { (self.pos / (d / 15.0 * self.bpm) as f64 % 1.0) as f32 } else { (self.drip_ph + per / d) % 1.0 };
    }
}

impl Device for Snap {
    fn prepare(&mut self, sample_rate: f32) {
        self.fs = sample_rate; // the memory was made for this rate (`with_memory`)
        self.primed = false;
    }
    fn param_count(&self) -> usize {
        p::COUNT
    }
    fn set_param(&mut self, index: usize, value: f32) {
        if index >= p::COUNT || !value.is_finite() {
            return;
        }
        let was = self.params[index];
        self.params[index] = match CHOICES[index] {
            0 => clamp01(value),
            n => libm::roundf(value).clamp(0.0, n as f32 - 1.0),
        };
        if self.params[index] == was {
            return;
        }
        match index {
            p::ARP => {
                self.release_all();
                self.latched_n = 0;
                self.arp_last = -1;
                self.arp_step = i64::MIN;
                self.arp_i = 0;
                self.arp_wait = 0.0;
            }
            p::HOLD => {
                // switched on under held keys: it catches them
                self.latched = self.held;
                self.latched_n = if self.params[index] > 0.5 && self.arp_on() { self.held_n } else { 0 };
            }
            p::CHORD | p::VOICING | p::LEAD => self.prev = None,
            p::RATE => self.arp_step = if self.playing { self.arp_grid().0 } else { i64::MIN },
            _ => {}
        }
    }
    fn param(&self, index: usize) -> f32 {
        self.params.get(index).copied().unwrap_or(0.0)
    }
    fn effective(&self) -> &[f32] {
        &self.eff
    }
    fn set_route(&mut self, slot: usize, src: ModSource, target: usize, depth: f32) -> Result<(), RouteError> {
        if slot >= MAX_ROUTES {
            return Err(RouteError::NoSlot);
        }
        if !route_allowed(src, target) || !depth.is_finite() {
            return Err(RouteError::NotAllowed);
        }
        self.routes[slot] = Some(Route { src: source_index(src).unwrap_or(0), target, depth: depth.clamp(-1.0, 1.0) });
        Ok(())
    }
    fn clear_route(&mut self, slot: usize) {
        if slot < MAX_ROUTES {
            self.routes[slot] = None;
        }
    }
    fn mod_source_value(&self, src: ModSource) -> f32 {
        source_index(src).map_or(0.0, |s| self.src[s])
    }
    fn note_on(&mut self, note: u8, velocity: f32) {
        if velocity <= 0.0 {
            return self.note_off(note);
        }
        let first = self.held_n == 0;
        if let Some(i) = self.held[..self.held_n].iter().position(|h| h.note == note) {
            self.held.copy_within(i + 1..self.held_n, i);
            self.held_n -= 1;
        }
        if self.held_n < MAX_HELD {
            self.held[self.held_n] = Held { note, vel: velocity };
            self.held_n += 1;
        }
        if self.arp_on() {
            if first && self.latched_n == 0 {
                // a fresh chord starts at once if a step has just begun, else on the next one
                self.arp_i = 0;
                self.arp_wait = 0.0;
                let (i, into) = self.arp_grid();
                if into < 0.35 && self.arp_step != i {
                    self.arp_step = i - 1;
                } else {
                    self.arp_step = i;
                }
            }
            if self.params[p::HOLD] > 0.5 {
                self.latched = self.held; // the new hands replace the held chord
                self.latched_n = self.held_n;
            }
            return;
        }
        let jar = self.choice(p::CHORD);
        let prev = if self.params[p::LEAD] > 0.5 { self.prev } else { None };
        let c = chord(note as i32, jar, self.choice(p::VOICING), prev.as_ref());
        if jar > 0 {
            self.prev = Some(c);
        }
        let gap = self.eff[p::STRUM] * 0.15 * self.fs / (c.len.max(2) - 1) as f32;
        for (i, &x) in c.notes().iter().enumerate() {
            let vel = velocity * (1.0 - 0.04 * i as f32);
            let at = (gap * i as f32) as i32;
            if at < CTL as i32 || self.pend_n == MAX_PEND {
                self.start(x, vel, note, -1);
            } else {
                self.pend[self.pend_n] = Pend { at, note: x, key: note, vel };
                self.pend_n += 1;
            }
        }
    }
    fn note_off(&mut self, note: u8) {
        if let Some(i) = self.held[..self.held_n].iter().position(|h| h.note == note) {
            self.held.copy_within(i + 1..self.held_n, i);
            self.held_n -= 1;
        }
        let mut k = 0;
        for i in 0..self.pend_n {
            if self.pend[i].key != note {
                self.pend[k] = self.pend[i];
                k += 1;
            }
        }
        self.pend_n = k;
        for v in self.v.iter_mut().filter(|v| v.held && v.key == note) {
            v.release();
        }
    }
    fn all_notes_off(&mut self) {
        self.held_n = 0;
        self.latched_n = 0;
        self.arp_last = -1;
        self.release_all();
    }
    fn tempo(&mut self, bpm: f32, pos: f64, playing: bool) {
        if bpm.is_finite() && bpm > 0.0 {
            self.bpm = bpm.clamp(20.0, 400.0);
        }
        if playing && (!self.playing || (pos - self.pos).abs() > 0.5) {
            self.arp_step = i64::MIN; // Play, or a jump: the step it lands on plays
        }
        self.pos = pos;
        self.playing = playing;
    }
    fn viz_len(&self) -> usize {
        VIZ
    }
    /// 0–11 each note name's snap, 12 the firefly's note (-1 none), 13 sway, 14 voices, 15 echo level, 16 bloom level,
    /// 17 where the drip is (0..1), 18 breath, 19 the filter envelope of the loudest voice, 20 keys held or latched,
    /// 21–24 the envelopes and LFOs, 25 the well's level.
    fn viz(&mut self) -> &[f32] {
        self.viz = [0.0; VIZ];
        let mut top = 0.0;
        for v in self.v.iter().filter(|v| v.live) {
            let l = v.amp.level * if v.held { 1.0 } else { 0.6 };
            let o = &mut self.viz[v.note as usize % 12];
            *o = o.max(l);
            if l > top {
                top = l;
                self.viz[19] = v.filt.level;
            }
        }
        self.viz[12] = if self.arp_on() && self.held_n + self.latched_n > 0 { self.arp_last as f32 } else { -1.0 };
        self.viz[13] = self.sway;
        self.viz[14] = self.active() as f32;
        self.viz[15] = self.lvl[0];
        self.viz[16] = self.lvl[1];
        self.viz[17] = self.drip_ph;
        self.viz[18] = self.breath;
        self.viz[20] = (self.held_n + self.latched_n) as f32;
        self.viz[21..25].copy_from_slice(&self.src);
        self.viz[25] = self.well_lvl;
        &self.viz
    }

    fn render(&mut self, left: &mut [f32], right: &mut [f32]) {
        for (l, r) in left.chunks_mut(CHUNK).zip(right.chunks_mut(CHUNK)) {
            self.modulate(l.len());
            self.render_chunk(l, r);
        }
    }
}

impl Snap {
    fn render_chunk(&mut self, left: &mut [f32], right: &mut [f32]) {
        let n = left.len().min(right.len());
        let fs = self.fs;
        self.ctl_n = 0;
        let e = self.eff;
        let step16 = self.bpm as f64 / 15.0 / fs as f64;
        let pitcher = self.choice(p::PLANT) == 1;
        let wave = self.choice(p::WAVE);
        let tone = e[p::TONE];
        let mix = 1.0 - clamp01((tone - 0.5) * 2.5);
        let shine = clamp01((tone - 0.85) / 0.15) * 0.5;
        let two = clamp01(e[p::THICK] * 3.0);
        let (sub, air) = (e[p::SUB] * 0.8, e[p::AIR] * e[p::AIR] * 0.7);
        let drive = 1.0 + e[p::HEAT] * e[p::HEAT] * 7.0;
        let dnorm = 0.6 / sat(0.6 * drive);
        let rk = 2.0 - 1.82 * e[p::RES];
        let bite = e[p::BITE] / (1.0 + phys(p::ATK, e[p::ATK]) * 40.0);
        let click_k = 1.0 - exp2(-1.0 / (0.0022 * fs));
        let bend_k = one_pole_coef(0.0008, fs);
        // chorus: rate, middle and depth of the delay (ms). I slow, II quicker, I+II a fast shallow shimmer
        const CH: [(f32, f32, f32); 4] = [(0.51, 3.5, 1.85), (0.51, 3.5, 1.85), (0.86, 3.5, 1.85), (9.75, 3.4, 0.17)];
        if self.ch_wet < 0.01 {
            self.ch_mode = self.choice(p::CHORUS);
        }
        let (ch_hz, ch_mid, ch_dep) = CH[self.ch_mode];
        let ch_to = if self.choice(p::CHORUS) == 0 || self.choice(p::CHORUS) != self.ch_mode { 0.0 } else { e[p::SPORES] };
        let ch_k = one_pole_coef(0.02, fs);
        let ch_lp = lp_coef(8500.0, fs);
        let fog = e[p::FOG];
        let fog_lp = lp_coef(17_000.0 * exp2(-1.9 * fog), fs);
        let (echo_wet, echo_fb) = (e[p::DRIP] * e[p::DRIP] * 0.9, e[p::DFB] * 0.86);
        let echo_lp = lp_coef(3400.0, fs);
        let bloom = e[p::BLOOM] * e[p::BLOOM];
        let hpg = tanf(PI * phys(p::LOWCUT, e[p::LOWCUT]) / fs);
        let str_hp = lp_coef(160.0, fs);
        let gain_to = e[p::LVL] * e[p::LVL] * 0.9;
        let gain_step = if self.primed { (gain_to - self.gain) / n.max(1) as f32 } else { 0.0 };
        if !self.primed {
            self.gain = gain_to;
        }
        let ms = fs * 0.001;
        for i in 0..n {
            if self.ctl_n == 0 {
                self.control();
            }
            self.ctl_n = (self.ctl_n + 1) % CTL;
            self.pos += step16;
            let (mut l, mut r) = (0.0f32, 0.0f32);
            for (vi, v) in self.v.iter_mut().enumerate() {
                if !v.live {
                    continue;
                }
                let (a, b);
                if pitcher {
                    v.bend += (v.bend_to - v.bend) * bend_k;
                    a = pd(wave, v.ph[0], v.bend, v.dt[0]) * 1.1;
                    b = if two > 0.0 { pd(wave, v.ph[1], v.bend, v.dt[1]) * 1.1 } else { 0.0 };
                    for j in 0..2 {
                        v.ph[j] += v.dt[j];
                        if v.ph[j] >= 1.0 {
                            v.ph[j] -= 1.0;
                        }
                    }
                } else {
                    a = v.m[0].next(v.dt[0], v.pw, mix) + if shine > 0.0 { sinf(TAU * 3.0 * v.m[0].t) * shine * v.amp.level } else { 0.0 };
                    b = if two > 0.0 { v.m[1].next(v.dt[1], v.pw, mix) } else { 0.0 };
                }
                let mut c = v.sub.next(v.dt[0]) * sub;
                let nz = self.rng.bipolar();
                v.click -= v.click * click_k;
                c += nz * (air + v.click * bite * 1.6);
                let en = v.amp.next(&self.amp_c) * v.vel;
                v.filt.next(&self.filt_c);
                let mut s = [a + 0.4 * two * b + c, a * (1.0 - 0.6 * two) + two * b + c];
                for (x, lp) in s.iter_mut().zip(v.lp.iter_mut()) {
                    let y = sat(*x * 0.5 * drive) * dnorm;
                    let y = lp[0].tick(y, v.g, 1.6).lp;
                    *x = lp[1].tick(y, v.g, rk).lp * en + nz * v.click * bite * 0.1 * v.vel;
                }
                let pan = (if vi % 2 == 0 { -0.45 } else { 0.45 }) * ((vi / 2) as f32 + 1.0) / (VOICES / 2) as f32 * e[p::WIDTH];
                l += s[0] * (1.0 - pan);
                r += s[1] * (1.0 + pan);
                if !v.held && v.amp.is_idle() || v.amp.is_idle() && e[p::SUS] <= 0.0 {
                    v.live = false;
                    v.held = false;
                }
            }
            // bloom: the strings nobody plucks
            let mono = 0.5 * (l + r);
            if bloom > 1e-5 || self.lvl[1] > 1e-6 {
                self.str_hp = flush(self.str_hp + (mono - self.str_hp) * str_hp);
                let x = mono - self.str_hp;
                let (mut bl, mut br) = (0.0, 0.0);
                for (j, s) in self.strings.iter_mut().enumerate() {
                    let y = s.line.read_frac(s.d);
                    s.lp = flush(s.lp + (y - s.lp) * 0.42);
                    s.line.push(sat(x * (0.012 + 2.2 * (1.0 - s.fb)) + s.lp * s.fb));
                    let pan = if j % 2 == 0 { 0.75 } else { 0.25 };
                    bl += s.lp * pan;
                    br += s.lp * (1.0 - pan);
                }
                l += bl * bloom * 2.6;
                r += br * bloom * 2.6;
                let a = (bl.abs() + br.abs()) * bloom;
                self.lvl[1] = flush(self.lvl[1] + (a - self.lvl[1]) * if a > self.lvl[1] { 0.01 } else { 0.0004 });
            }
            // chorus: both sides hear the same middle through delays that move against each other
            self.ch_wet = flush(self.ch_wet + (ch_to - self.ch_wet) * ch_k);
            self.chorus.push(0.5 * (l + r));
            if self.ch_wet > 1e-4 {
                self.ch_ph = (self.ch_ph + ch_hz / fs) % 1.0;
                let t = 4.0 * (self.ch_ph - 0.5).abs() - 1.0;
                let a = one_pole(&mut self.ch_lp[0], self.chorus.read_frac((ch_mid + ch_dep * t) * ms), ch_lp);
                let b = one_pole(&mut self.ch_lp[1], self.chorus.read_frac((ch_mid - ch_dep * t) * ms), ch_lp);
                let (w, d) = (self.ch_wet * 0.95, 1.0 - 0.35 * self.ch_wet);
                l = l * d + a * w;
                r = r * d + b * w;
            }
            // tape age: it wavers, loses its top, and hisses and crackles only under the notes
            if fog > 0.001 {
                for (ph, hz) in self.tape_ph.iter_mut().zip([0.55, 0.93, 7.1]) {
                    *ph += hz / fs;
                    if *ph >= 1.0 {
                        *ph -= 1.0;
                    }
                }
                let [a, b, c] = self.tape_ph.map(|x| sinf(TAU * x));
                let d = (6.0 + fog * (1.7 * (a + 0.35 * b) + 0.11 * c)) * ms;
                self.tape[0].push(l);
                self.tape[1].push(r);
                l = one_pole(&mut self.tape_lp[0], self.tape[0].read_frac(d), fog_lp);
                r = one_pole(&mut self.tape_lp[1], self.tape[1].read_frac(d), fog_lp);
                let a = l.abs().max(r.abs());
                self.follow = flush(self.follow + (a - self.follow) * if a > self.follow { 0.004 } else { 0.0002 });
                let under = clamp01((self.follow - 0.003) * 8.0) * fog;
                if (self.rng.next_u32() >> 8) as f32 / 16_777_216.0 < fog * fog * 0.0005 {
                    self.pop = self.rng.bipolar() * 0.14;
                }
                let h = (self.rng.bipolar() * 0.006 + self.pop) * under;
                self.pop = flush(self.pop * 0.6);
                l += h;
                r += h * 0.8;
            }
            // echo: left and right take turns, each repeat darker
            {
                let a = self.echo[0].read_frac(self.echo_d);
                let b = self.echo[1].read_frac(self.echo_d);
                let a = one_pole(&mut self.echo_lp[0], a, echo_lp);
                let b = one_pole(&mut self.echo_lp[1], b, echo_lp);
                self.echo[0].push(flush(sat((0.75 * l + 0.25 * r) * echo_wet.min(0.9) + b * echo_fb)));
                self.echo[1].push(flush(sat((0.25 * l + 0.75 * r) * echo_wet.min(0.9) + a * echo_fb)));
                l += a;
                r += b;
                let x = a.abs() + b.abs();
                self.lvl[0] = flush(self.lvl[0] + (x - self.lvl[0]) * if x > self.lvl[0] { 0.01 } else { 0.0006 });
            }
            left[i] = l;
            right[i] = r;
        }
        // the well: what falls in comes back up, from as deep as it is
        let wet = e[p::WELL];
        if wet > 1e-4 {
            self.well_tail = (phys(p::WSIZE, e[p::WSIZE]) * 1.5 * fs) as i32 + (0.2 * fs) as i32;
        }
        if self.well_tail > 0 {
            self.well_tail -= n as i32;
            let (t60, pre) = (phys(p::WSIZE, e[p::WSIZE]), phys(p::WPRE, e[p::WPRE]));
            let w = &mut self.well;
            if (t60 / w.t60.max(0.01) - 1.0).abs() > 0.01 || (pre - w.pre_s).abs() > 2e-4 || (e[p::WTONE] - w.tone).abs() > 0.004 {
                w.t60 = t60;
                w.pre_s = pre;
                w.tone = e[p::WTONE];
                w.ret = 1.0;
                w.update();
            }
            let (mut il, mut ir) = ([0.0f32; CHUNK], [0.0f32; CHUNK]);
            let send = wet * wet * 1.1;
            for i in 0..n {
                il[i] = left[i] * send;
                ir[i] = right[i] * send;
            }
            let (mut ol, mut or) = ([0.0f32; CHUNK], [0.0f32; CHUNK]);
            w.process(&il[..n], &ir[..n], &mut ol[..n], &mut or[..n]);
            let mut a = 0.0f32;
            for i in 0..n {
                left[i] = left[i] * (1.0 - 0.3 * wet) + ol[i];
                right[i] = right[i] * (1.0 - 0.3 * wet) + or[i];
                a = a.max(ol[i].abs());
            }
            self.well_lvl = flush(self.well_lvl + (a - self.well_lvl) * if a > self.well_lvl { 0.3 } else { 0.02 });
            if self.well_tail <= 0 {
                w.clear();
                self.well_lvl = 0.0;
            }
        }
        for i in 0..n {
            // the bass is VA_BEER's
            let l = self.hp[0].tick(left[i], hpg, 1.41).hp;
            let r = self.hp[1].tick(right[i], hpg, 1.41).hp;
            self.gain += gain_step;
            left[i] = 0.98 * sat(l * self.gain);
            right[i] = 0.98 * sat(r * self.gain);
        }
        self.primed = true;
    }
}

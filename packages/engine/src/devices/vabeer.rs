//! VA_BEER: two drinkers at a bar are the two oscillators (mock-up: `design/kit/vabeer.html`, notes: `docs/VABEER.md`).
//!
//! Per voice (8), at 2× the output rate: the left and the right drinker each play their drink (seven waveform
//! recipes, each with Head and Fizz), merged by closeness (Share = they taste each other's drink, Cheers = ring
//! modulation, Arm in arm = FM, Same round = sync), each through their own drive and sunglasses (a TPT
//! state-variable filter; tint = wet / dry), each with their own beer envelope; foam = the filter envelope, buzz =
//! a mod envelope, tipsy = each drinker's sway LFO, the lamp = a song-synced LFO. The voices are summed per drinker
//! (stereo) at 2× and decimated once per channel. Then each drinker's three effects (stomach → heart → brain:
//! Reverb, Delay, Drift, Chorus, Lo-fi, Rowdy), the level, and a clean look-ahead limiter (gain only).
//!
//! Quality (measured in `docs/VABEER.md`, held by `tests/vabeer.rs`): every edge is corrected with the 4-point
//! residuals of `dsp/osc.rs` (wraps, pulse edges, triangle corners through the fold, and every phase reset: IPA's
//! inner sync, Same round, Share), Arm in arm moves the carrier's phase *step* so its edges stay corrected, drive is
//! anti-aliased (ADAA), a stolen voice fades out over 3 ms, parameters glide.
//!
//! Modulation: three envelopes and three LFOs (the boxes on the counter; Retrig / Free, seconds or Hz / Sync on the
//! song tempo) drive up to 24 links (`set_route`) to any continuous param but their own box's.

use crate::device::{Device, ModSource, RouteError, MAX_ROUTES};
use crate::dsp::halfband::Decimator;
use crate::dsp::osc::{blamp4, blep4};
use crate::dsp::rng::Rng;
use crate::dsp::smooth::Smoother;
use crate::dsp::svf::Svf;
use crate::dsp::{clamp01, exp2, flush, one_pole_coef, sinf, PI, TAU};
use crate::fx::delay::Delay;
use crate::fx::line::{self, Line};
use crate::fx::lofi::Lofi;
use crate::fx::reverb::Reverb;
use libm::{expf, fabsf, log1pf, log2f, roundf, tanhf};

// ---------------------------------------------------------------------------------------------------------------
// Parameters: generated from one table with `devices/vabeer.json` (a test checks they match).
pub const COUNT: usize = 114;
pub const IDS: [&str; COUNT] = ["d1k", "d1h", "d1z", "d1g", "d1t", "d1b", "d2k", "d2h", "d2z", "d2g", "d2t", "d2b", "dist", "mm", "v1", "v2", "lamp", "lampRate", "cut1", "res1", "ft1", "wet1", "cut2", "res2", "ft2", "wet2", "foam", "blush", "a0fx", "a0", "a1fx", "a1", "a2fx", "a2", "b0fx", "b0", "b1fx", "b1", "b2fx", "b2", "vmode", "glide", "aA", "aD", "aS", "aR", "cA", "cD", "cS", "cR", "fA", "fD", "fS", "fR", "bA", "bD", "bS", "bR", "e1A", "e1D", "e1S", "e1R", "e1L", "e1m", "e1y", "e2A", "e2D", "e2S", "e2R", "e2L", "e2m", "e2y", "e3A", "e3D", "e3S", "e3R", "e3L", "e3m", "e3y", "l1r", "l1s", "l1L", "l1m", "l1y", "l2r", "l2s", "l2L", "l2m", "l2y", "l3r", "l3s", "l3L", "l3m", "l3y", "swayHz", "drive", "keytrack", "uni", "level", "L_tipsyPitch", "L_tipsyPan", "L_tipsyHead", "L_tipsyRate", "L_lampCut", "L_lampDist", "L_foamOct", "L_blushHead", "L_blushDist", "L_revSize", "L_dlyFb", "L_drift", "L_cho", "L_lofi", "L_rowdy"];
pub const DEFAULTS: [f32; COUNT] = [0.0, 0.35, 0.3, 1.0, 0.12, 0.0, 3.0, 0.5, 0.4, 1.0, 0.2, 1.0, 0.3, 1.0, 1.0, 1.0, 0.2, 1.0, 0.62, 0.2632, 0.0, 1.0, 0.62, 0.2632, 0.0, 1.0, 0.4, 0.3, 4.0, 0.35, 2.0, 0.25, 1.0, 0.4, 4.0, 0.35, 2.0, 0.25, 1.0, 0.4, 0.0, 0.15, 0.2379, 0.555, 0.7, 0.555, 0.2379, 0.555, 0.7, 0.555, 0.1663, 0.5, 0.3, 0.5302, 0.6905, 0.6792, 0.6, 0.6489, 0.4041, 0.5302, 0.5, 0.555, 1.0, 0.0, 0.0, 0.4041, 0.5302, 0.5, 0.555, 1.0, 0.0, 0.0, 0.4041, 0.5302, 0.5, 0.555, 1.0, 0.0, 0.0, 0.45, 0.0, 1.0, 1.0, 0.0, 0.3, 1.0, 1.0, 1.0, 0.0, 0.6, 2.0, 1.0, 1.0, 0.0, 0.5671, 0.15, 0.5, 0.35, 0.9, 0.3, 0.5, 0.25, 0.4, 0.375, 0.4, 0.5714, 0.5, 0.5, 0.5333, 0.7222, 0.4375, 0.375, 0.66, 0.5];
/// Enum params: how many choices (0 = continuous).
pub const CHOICES: [u8; COUNT] = [7, 0, 0, 4, 0, 4, 7, 0, 0, 4, 0, 4, 0, 4, 0, 0, 0, 5, 0, 0, 3, 0, 0, 0, 3, 0, 0, 0, 7, 0, 7, 0, 7, 0, 7, 0, 7, 0, 7, 0, 3, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 2, 2, 0, 0, 0, 0, 0, 2, 2, 0, 0, 0, 0, 0, 2, 2, 0, 5, 0, 2, 2, 0, 5, 0, 2, 2, 0, 5, 0, 2, 2, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
/// Continuous params: (min, max, exp map).
pub const RANGE: [(f32, f32, bool); COUNT] = [(0.0, 0.0, false), (0.0, 1.0, false), (0.0, 1.0, false), (0.0, 0.0, false), (0.0, 1.0, false), (0.0, 0.0, false), (0.0, 0.0, false), (0.0, 1.0, false), (0.0, 1.0, false), (0.0, 0.0, false), (0.0, 1.0, false), (0.0, 0.0, false), (0.0, 1.0, false), (0.0, 0.0, false), (0.0, 1.0, false), (0.0, 1.0, false), (0.0, 1.0, false), (0.0, 0.0, false), (0.0, 1.0, false), (0.0, 0.95, false), (0.0, 0.0, false), (0.0, 1.0, false), (0.0, 1.0, false), (0.0, 0.95, false), (0.0, 0.0, false), (0.0, 1.0, false), (0.0, 1.0, false), (0.0, 1.0, false), (0.0, 0.0, false), (0.0, 1.0, false), (0.0, 0.0, false), (0.0, 1.0, false), (0.0, 0.0, false), (0.0, 1.0, false), (0.0, 0.0, false), (0.0, 1.0, false), (0.0, 0.0, false), (0.0, 1.0, false), (0.0, 0.0, false), (0.0, 1.0, false), (0.0, 0.0, false), (0.0, 1.0, false), (0.001, 16.0, true), (0.01, 16.0, true), (0.0, 1.0, false), (0.01, 16.0, true), (0.001, 16.0, true), (0.01, 16.0, true), (0.0, 1.0, false), (0.01, 16.0, true), (0.001, 16.0, true), (0.01, 16.0, true), (0.0, 1.0, false), (0.01, 16.0, true), (0.001, 16.0, true), (0.01, 16.0, true), (0.0, 1.0, false), (0.01, 16.0, true), (0.001, 16.0, true), (0.01, 16.0, true), (0.0, 1.0, false), (0.01, 16.0, true), (0.0, 1.0, false), (0.0, 0.0, false), (0.0, 0.0, false), (0.001, 16.0, true), (0.01, 16.0, true), (0.0, 1.0, false), (0.01, 16.0, true), (0.0, 1.0, false), (0.0, 0.0, false), (0.0, 0.0, false), (0.001, 16.0, true), (0.01, 16.0, true), (0.0, 1.0, false), (0.01, 16.0, true), (0.0, 1.0, false), (0.0, 0.0, false), (0.0, 0.0, false), (0.0, 1.0, false), (0.0, 0.0, false), (0.0, 1.0, false), (0.0, 0.0, false), (0.0, 0.0, false), (0.0, 1.0, false), (0.0, 0.0, false), (0.0, 1.0, false), (0.0, 0.0, false), (0.0, 0.0, false), (0.0, 1.0, false), (0.0, 0.0, false), (0.0, 1.0, false), (0.0, 0.0, false), (0.0, 0.0, false), (0.05, 4.0, true), (0.0, 1.0, false), (0.0, 1.0, false), (0.0, 40.0, false), (0.0, 1.0, false), (0.0, 100.0, false), (0.0, 1.0, false), (0.0, 1.0, false), (0.0, 3.0, false), (0.0, 4.0, false), (0.0, 0.5, false), (0.0, 7.0, false), (0.0, 1.0, false), (0.0, 0.6, false), (0.5, 8.0, false), (0.0, 0.9, false), (0.0, 8.0, false), (0.0, 8.0, false), (0.0, 5.0, false), (0.0, 60.0, false)];
pub const MODDABLE: [bool; COUNT] = [false, true, true, false, true, false, false, true, true, false, true, false, true, false, true, true, true, false, true, false, false, true, true, false, false, true, true, true, false, true, false, true, false, true, false, true, false, true, false, true, false, false, true, true, true, true, true, true, true, true, true, true, true, true, true, true, true, true, true, true, true, true, true, false, false, true, true, true, true, true, false, false, true, true, true, true, true, false, false, true, false, true, false, false, true, false, true, false, false, true, false, true, false, false, false, false, false, false, false, false, false, false, false, false, false, false, false, false, false, false, false, false, false, false];
pub mod p {
    pub const D1K: usize = 0;
    pub const D1H: usize = 1;
    pub const D1Z: usize = 2;
    pub const D1G: usize = 3;
    pub const D1T: usize = 4;
    pub const D1B: usize = 5;
    pub const D2K: usize = 6;
    pub const D2H: usize = 7;
    pub const D2Z: usize = 8;
    pub const D2G: usize = 9;
    pub const D2T: usize = 10;
    pub const D2B: usize = 11;
    pub const DIST: usize = 12;
    pub const MM: usize = 13;
    pub const V1: usize = 14;
    pub const V2: usize = 15;
    pub const LAMP: usize = 16;
    pub const LAMPRATE: usize = 17;
    pub const CUT1: usize = 18;
    pub const RES1: usize = 19;
    pub const FT1: usize = 20;
    pub const WET1: usize = 21;
    pub const CUT2: usize = 22;
    pub const RES2: usize = 23;
    pub const FT2: usize = 24;
    pub const WET2: usize = 25;
    pub const FOAM: usize = 26;
    pub const BLUSH: usize = 27;
    pub const A0FX: usize = 28;
    pub const A0: usize = 29;
    pub const A1FX: usize = 30;
    pub const A1: usize = 31;
    pub const A2FX: usize = 32;
    pub const A2: usize = 33;
    pub const B0FX: usize = 34;
    pub const B0: usize = 35;
    pub const B1FX: usize = 36;
    pub const B1: usize = 37;
    pub const B2FX: usize = 38;
    pub const B2: usize = 39;
    pub const VMODE: usize = 40;
    pub const GLIDE: usize = 41;
    pub const AA: usize = 42;
    pub const AD: usize = 43;
    pub const AS: usize = 44;
    pub const AR: usize = 45;
    pub const CA: usize = 46;
    pub const CD: usize = 47;
    pub const CS: usize = 48;
    pub const CR: usize = 49;
    pub const FA: usize = 50;
    pub const FD: usize = 51;
    pub const FS: usize = 52;
    pub const FR: usize = 53;
    pub const BA: usize = 54;
    pub const BD: usize = 55;
    pub const BS: usize = 56;
    pub const BR: usize = 57;
    pub const E1A: usize = 58;
    pub const E1D: usize = 59;
    pub const E1S: usize = 60;
    pub const E1R: usize = 61;
    pub const E1L: usize = 62;
    pub const E1M: usize = 63;
    pub const E1Y: usize = 64;
    pub const E2A: usize = 65;
    pub const E2D: usize = 66;
    pub const E2S: usize = 67;
    pub const E2R: usize = 68;
    pub const E2L: usize = 69;
    pub const E2M: usize = 70;
    pub const E2Y: usize = 71;
    pub const E3A: usize = 72;
    pub const E3D: usize = 73;
    pub const E3S: usize = 74;
    pub const E3R: usize = 75;
    pub const E3L: usize = 76;
    pub const E3M: usize = 77;
    pub const E3Y: usize = 78;
    pub const L1R: usize = 79;
    pub const L1S: usize = 80;
    pub const L1L: usize = 81;
    pub const L1M: usize = 82;
    pub const L1Y: usize = 83;
    pub const L2R: usize = 84;
    pub const L2S: usize = 85;
    pub const L2L: usize = 86;
    pub const L2M: usize = 87;
    pub const L2Y: usize = 88;
    pub const L3R: usize = 89;
    pub const L3S: usize = 90;
    pub const L3L: usize = 91;
    pub const L3M: usize = 92;
    pub const L3Y: usize = 93;
    pub const SWAYHZ: usize = 94;
    pub const DRIVE: usize = 95;
    pub const KEYTRACK: usize = 96;
    pub const UNI: usize = 97;
    pub const LEVEL: usize = 98;
    pub const L_TIPSYPITCH: usize = 99;
    pub const L_TIPSYPAN: usize = 100;
    pub const L_TIPSYHEAD: usize = 101;
    pub const L_TIPSYRATE: usize = 102;
    pub const L_LAMPCUT: usize = 103;
    pub const L_LAMPDIST: usize = 104;
    pub const L_FOAMOCT: usize = 105;
    pub const L_BLUSHHEAD: usize = 106;
    pub const L_BLUSHDIST: usize = 107;
    pub const L_REVSIZE: usize = 108;
    pub const L_DLYFB: usize = 109;
    pub const L_DRIFT: usize = 110;
    pub const L_CHO: usize = 111;
    pub const L_LOFI: usize = 112;
    pub const L_ROWDY: usize = 113;
}
// ---------------------------------------------------------------------------------------------------------------

pub const VOICES: usize = 8;
/// Control period in output samples: boxes, sway, closeness, filter cutoffs and params update every 16 samples.
const CTL: usize = 16;
/// Level of each drink, so they sit at about the same loudness (from the mock-up's self-test).
const GAIN: [f32; 7] = [0.75, 0.85, 0.7, 0.8, 0.9, 1.0, 1.4];
/// One voice's share of full scale: a single note peaks well under it, so chords and resonance have room.
const VOICE_G: f32 = 0.62;
/// Glass → octave (semitones).
const GLASS: [f32; 4] = [12.0, 0.0, -12.0, -24.0];
/// The sync choices, short to long, in beats (1/64 … 1/1 = a bar … 64 beats).
pub const SYNC_BEATS: [f32; 11] = [1.0 / 16.0, 0.125, 0.25, 0.5, 1.0, 2.0, 4.0, 8.0, 16.0, 32.0, 64.0];
/// Lamp speed: cycles per beat (4 bars … 1/4 bar).
const LAMP: [f32; 5] = [1.0 / 16.0, 0.125, 0.25, 0.5, 1.0];
/// Most a voice's effects delay can hold (a dotted eighth at 37.5 bpm).
const ECHO_MAX: f32 = 1.2;
/// Numbers `viz` gives: see `viz`.
pub const VIZ_LEN: usize = 18 + 2 * WAVE;
const WAVE: usize = 64;

/// A param's physical value from its normalised one (`RANGE`): lin = min + v·(max − min), exp = min·(max/min)^v.
#[inline]
pub fn phys(i: usize, v: f32) -> f32 {
    let (lo, hi, e) = RANGE[i];
    if e {
        lo * exp2(v * log2f(hi / lo))
    } else {
        lo + v * (hi - lo)
    }
}

/// A synced time (Env box): its normalised setting picks one of the 11 choices across the handle's travel.
#[inline]
pub fn sync_index(v: f32) -> usize {
    roundf(clamp01(v) * 10.0) as usize
}

// ---------------------------------------------------------------------------------------------------------------
// Edge correction (the 4-point residuals of dsp/osc.rs): output is 2 samples late.

#[derive(Clone, Copy, Default)]
struct Edges {
    d1: f32,
    d2: f32,
    carry: f32,
}

impl Edges {
    #[inline(always)]
    fn begin(&mut self) -> f32 {
        let c = self.carry;
        self.carry = 0.0;
        c
    }
    /// A jump of `h` that happened `ago` (0..1) samples ago.
    #[inline(always)]
    fn step(&mut self, y: &mut f32, ago: f32, h: f32) {
        self.d2 += h * blep4(ago - 2.0);
        self.d1 += h * blep4(ago - 1.0);
        *y += h * blep4(ago);
        self.carry += h * blep4(ago + 1.0);
    }
    /// A change of slope of `h` per sample.
    #[inline(always)]
    fn ramp(&mut self, y: &mut f32, ago: f32, h: f32) {
        self.d2 += h * blamp4(ago - 2.0);
        self.d1 += h * blamp4(ago - 1.0);
        *y += h * blamp4(ago);
        self.carry += h * blamp4(ago + 1.0);
    }
    #[inline(always)]
    fn end(&mut self, y: f32) -> f32 {
        let o = self.d2;
        self.d2 = self.d1;
        self.d1 = y;
        o
    }
}

/// Advances a phase over a stretch of `len` samples that ends `end_ago` samples ago. If it wrapped (either way),
/// returns how many samples ago and the direction (+1 forward through 1 → 0, −1 backward).
#[inline(always)]
fn adv(p: &mut f32, inc: f32, len: f32, end_ago: f32) -> Option<(f32, f32)> {
    let mut t = *p + inc * len;
    let r = if t >= 1.0 {
        t -= 1.0;
        Some((end_ago + (t / inc).clamp(0.0, len), 1.0))
    } else if t < 0.0 {
        t += 1.0;
        Some((end_ago + ((1.0 - t) / -inc).clamp(0.0, len), -1.0))
    } else {
        None
    };
    *p = t - libm::floorf(t);
    r
}

/// If a forward-moving phase passed `edge` (0 < edge < 1) going from `prev` by `step`, how many samples ago.
#[inline(always)]
fn crossed(edge: f32, prev: f32, step: f32, inc: f32, end_ago: f32) -> Option<f32> {
    if step <= 0.0 {
        return None;
    }
    let mut u = edge - prev;
    if u <= 0.0 {
        u += 1.0;
    }
    if u <= step {
        Some(end_ago + (step - u) / inc)
    } else {
        None
    }
}

/// sin(2π·t), t in turns: a 9th-order polynomial on the quarter wave (error < 4e-6, -108 dB), much cheaper than
/// libm in the per-sample voice loop.
#[inline(always)]
fn sin_t(t: f32) -> f32 {
    let mut x = t - roundf(t); // -0.5 … 0.5
    if x > 0.25 {
        x = 0.5 - x;
    } else if x < -0.25 {
        x = -0.5 - x;
    }
    let z = TAU * x;
    let z2 = z * z;
    z * (1.0 + z2 * (-1.0 / 6.0 + z2 * (1.0 / 120.0 + z2 * (-1.0 / 5040.0 + z2 * (1.0 / 362880.0)))))
}

/// tanh by Lambert's continued fraction (error < 1e-6 where it matters), clamped to ±1.
#[inline(always)]
fn tanh_f(x: f32) -> f32 {
    let x = x.clamp(-4.97, 4.97);
    let x2 = x * x;
    (x * (135135.0 + x2 * (17325.0 + x2 * (378.0 + x2))) / (135135.0 + x2 * (62370.0 + x2 * (3150.0 + x2 * 28.0)))).clamp(-1.0, 1.0)
}

#[inline(always)]
fn lncosh(x: f32) -> f32 {
    let a = fabsf(x);
    a + log1pf(expf(-2.0 * a)) - core::f32::consts::LN_2
}

/// tanh with first-order antiderivative anti-aliasing. `st` is the previous input and its antiderivative
/// (kept, so each sample costs one antiderivative, not two).
#[inline(always)]
fn adaa_tanh(x: f32, st: &mut [f32; 2]) -> f32 {
    let lx = lncosh(x);
    let d = x - st[0];
    let y = if fabsf(d) < 1e-3 { tanhf(0.5 * (x + st[0])) } else { (lx - st[1]) / d };
    *st = [x, lx];
    y
}

// ---------------------------------------------------------------------------------------------------------------
// A drinker: one drink's oscillator (up to five phases), with every edge corrected.

#[derive(Clone, Copy)]
struct Drinker {
    p: [f32; 5],
    e: Edges,
    /// Seltzer's band-pass and crackle.
    i1: f32,
    i2: f32,
    cr: f32,
    rng: Rng,
    /// Rate ratios worked out once for the current drink and fizz (twins, Wheat's side glasses) and Seltzer's
    /// band-pass coefficient for the current note: (drink, fizz, f) they were made for.
    ck: (usize, f32, f32),
    cm: [f32; 4],
    /// Did the main phase wrap this sample (how many samples ago)? Others sync to it.
    pub wrap: Option<f32>,
    /// The sub's rate against the note (Stout, IPA): an octave down, or the note itself when an octave down
    /// would fall under ~40 Hz (felt, not heard; it only ate headroom and muddied the low end).
    sub: f32,
}

/// One cycle of Lager's tone at phase q: saw → square → thin pulse (m = how square, pw = pulse width), DC-free.
#[inline(always)]
fn lager(q: f32, m: f32, pw: f32) -> f32 {
    (2.0 * q - 1.0) * (1.0 - m) + ((if q < pw { 1.0 } else { -1.0 }) - (2.0 * pw - 1.0)) * m
}

impl Drinker {
    const fn new(seed: u32) -> Drinker {
        Drinker { p: [0.0; 5], e: Edges { d1: 0.0, d2: 0.0, carry: 0.0 }, i1: 0.0, i2: 0.0, cr: 0.0, rng: Rng::new(seed), ck: (99, -1.0, -1.0), cm: [1.0; 4], wrap: None, sub: 0.5 }
    }

    /// A new note: the main phase at 0, the others anywhere (a fresh twin / side detune each time).
    fn start(&mut self) {
        self.p[0] = 0.0;
        for i in 1..5 {
            self.p[i] = 0.5 + 0.5 * self.rng.bipolar();
        }
        self.e = Edges::default();
    }

    /// The drink's value at its current phases (no correction): what a reset jumps from and to.
    #[inline]
    fn naive(&self, k: usize, head: f32, fizz: f32) -> f32 {
        let p = &self.p;
        let y = match k {
            0 => {
                let m = (head * 2.0).min(1.0);
                let pw = if head < 0.5 { 0.5 } else { 0.5 - (head - 0.5) * 0.84 };
                if fizz > 0.001 {
                    lager(p[0], m, pw) * (1.0 - fizz * 0.45) + (lager(p[1], m, pw) + lager(p[2], m, pw)) * 0.4 * fizz
                } else {
                    lager(p[0], m, pw)
                }
            }
            1 => {
                let tri = 4.0 * fabsf(p[0] - 0.5) - 1.0;
                sin_t(tri * (1.0 + head * 4.5) * 0.25) * (1.0 - fizz * 0.45) + tanh_f(1.6 * sin_t(p[1])) * fizz * 0.8 // the sub: a round sine-ish, not a square (its harmonics were mud)
            }
            2 => (2.0 * p[1] - 1.0) * (1.0 - fizz * 0.4) + sin_t(p[2]) * fizz * 0.7,
            3 => {
                let side = 0.25 + head * 0.75;
                let mut y = 2.0 * p[0] - 1.0;
                for i in 1..5 {
                    y += (2.0 * p[i] - 1.0) * side;
                }
                y / (1.0 + side * 2.2)
            }
            4 => sin_t(p[0] + head * 5.0 / TAU * sin_t(p[1])),
            5 => {
                let a = sin_t(p[0]);
                let b = sin_t(p[1]);
                0.25 * a + 0.75 * a * (b * (1.0 - fizz) + tanh_f(4.0 * b) * fizz)
            }
            _ => 0.0,
        };
        y * GAIN[k.min(6)]
    }

    /// Runs the phases over `len` samples ending `ago` samples ago, adding a correction for every edge on the way.
    /// `inc0` = the main phase's step (Arm in arm adds the modulator's change: it may be negative).
    fn seg(&mut self, y: &mut f32, k: usize, dt: f32, inc0: f32, head: f32, fizz: f32, len: f32, ago: f32) {
        let g = GAIN[k.min(6)];
        match k {
            0 => {
                let m = (head * 2.0).min(1.0);
                let pw = if head < 0.5 { 0.5 } else { 0.5 - (head - 0.5) * 0.84 };
                let wrap_h = -2.0 * (1.0 - m) + 2.0 * m; // the saw falls, the pulse rises
                let twins = fizz > 0.001;
                let r = self.cm[0];
                let (a0, at) = if twins { (1.0 - fizz * 0.45, 0.4 * fizz) } else { (1.0, 0.0) };
                for (i, inc, amp) in [(0usize, inc0, a0), (1, dt * r, at), (2, dt / r, at)] {
                    if i > 0 && !twins {
                        continue;
                    }
                    let prev = self.p[i];
                    if let Some((w, dir)) = adv(&mut self.p[i], inc, len, ago) {
                        self.e.step(y, w, dir * wrap_h * amp * g);
                        if i == 0 && dir > 0.0 {
                            self.wrap = Some(w);
                        }
                    }
                    if m > 0.0 {
                        if let Some(w) = crossed(pw, prev, inc * len, inc, ago) {
                            self.e.step(y, w, -2.0 * m * amp * g);
                        }
                    }
                }
            }
            1 => {
                // triangle corners, through the fold: the slope change times the fold's slope at ±1
                let c = (1.0 + head * 4.5) * PI * 0.5;
                let fk = c * libm::cosf(c) * (1.0 - fizz * 0.45) * g;
                let prev = self.p[0];
                if let Some((w, dir)) = adv(&mut self.p[0], inc0, len, ago) {
                    self.e.ramp(y, w, -8.0 * inc0.abs() * fk); // the peak at 0: rising then falling, whichever way the phase moves
                    if dir > 0.0 {
                        self.wrap = Some(w);
                    }
                }
                if let Some(w) = crossed(0.5, prev, inc0 * len, inc0, ago) {
                    self.e.ramp(y, w, 8.0 * inc0 * fk);
                }
                adv(&mut self.p[1], dt * self.sub, len, ago);
            }
            2 => {
                // IPA: a hidden master (p0) restarts the slave saw (p1) every round, at the exact moment
                let r = 1.0 + head * 6.0;
                let inc1 = (dt * r).min(0.45);
                let amp = (1.0 - fizz * 0.4) * g;
                let prev0 = self.p[0];
                let w0 = adv(&mut self.p[0], inc0, len, ago).filter(|w| w.1 > 0.0);
                adv(&mut self.p[2], dt * self.sub, len, ago);
                match w0 {
                    Some((w, _)) => {
                        self.wrap = Some(w);
                        let before = (len - (w - ago)).clamp(0.0, len); // samples of the stretch before the reset
                        let _ = prev0;
                        if let Some((ws, _)) = adv(&mut self.p[1], inc1, before, w) {
                            self.e.step(y, ws, -2.0 * amp);
                        }
                        self.e.step(y, w, -2.0 * self.p[1] * amp); // from saw(p1) down to -1
                        self.p[1] = 0.0;
                        if let Some((ws, _)) = adv(&mut self.p[1], inc1, w - ago, ago) {
                            self.e.step(y, ws, -2.0 * amp);
                        }
                    }
                    None => {
                        if let Some((ws, _)) = adv(&mut self.p[1], inc1, len, ago) {
                            self.e.step(y, ws, -2.0 * amp);
                        }
                    }
                }
            }
            3 => {
                let side = 0.25 + head * 0.75;
                let norm = 1.0 / (1.0 + side * 2.2);
                if let Some((w, dir)) = adv(&mut self.p[0], inc0, len, ago) {
                    self.e.step(y, w, -2.0 * dir * norm * g);
                    if dir > 0.0 {
                        self.wrap = Some(w);
                    }
                }
                for i in 0..4 {
                    let inc = dt * self.cm[i];
                    if let Some((w, dir)) = adv(&mut self.p[1 + i], inc, len, ago) {
                        self.e.step(y, w, -2.0 * dir * side * norm * g);
                    }
                }
            }
            4 | 5 => {
                if let Some((w, dir)) = adv(&mut self.p[0], inc0, len, ago) {
                    if dir > 0.0 {
                        self.wrap = Some(w);
                    }
                }
                let r = if k == 4 { 0.5 + fizz * 6.5 } else { 1.0 + head * 4.0 };
                adv(&mut self.p[1], dt * r, len, ago);
            }
            _ => {}
        }
    }

    /// One sample (2 samples late) of drink `k` at `dt` (= f / rate). `pmd` = Arm in arm's change of phase offset
    /// this sample; `reset` = restart every phase `ago` samples before now (Same round, Share), corrected.
    fn gen(&mut self, k: usize, dt: f32, head: f32, fizz: f32, pmd: f32, reset: Option<f32>, inv: f32, f: f32) -> f32 {
        self.wrap = None;
        // the sub's octave, with a little hysteresis so vibrato or a glide over the line doesn't flutter
        if self.sub < 1.0 && f < 78.0 {
            self.sub = 1.0;
        } else if self.sub >= 1.0 && f > 82.0 {
            self.sub = 0.5;
        }
        let mut y = self.e.begin();
        if k >= 6 {
            // Seltzer: noise through a band-pass at the note; Head = how pitched (whistle), Fizz = crackle
            let n = self.rng.bipolar();
            if self.ck.0 != k || self.ck.2 != f {
                self.ck = (k, fizz, f);
                self.cm[0] = libm::tanf(PI * (f * inv).min(0.45));
            }
            let g = self.cm[0];
            let kq = 2.0 - 1.96 * head;
            let a1 = 1.0 / (1.0 + g * (g + kq));
            let a2 = g * a1;
            let a3 = g * a2;
            let v3 = n - self.i2;
            let v1 = a1 * self.i1 + a2 * v3;
            let v2 = self.i2 + a2 * self.i1 + a3 * v3;
            self.i1 = flush(2.0 * v1 - self.i1);
            self.i2 = flush(2.0 * v2 - self.i2);
            let mut s = v1 * kq * (1.2 + head * 1.5);
            if fabsf(self.rng.bipolar()) < fizz * 0.01 {
                self.cr = self.rng.bipolar();
            } else {
                self.cr = flush(self.cr * 0.93);
            }
            s = s * (1.0 - fizz * 0.3) + self.cr * fizz * 1.2;
            let _ = dt;
            return self.e.end(y + s * GAIN[6]);
        }
        if self.ck.0 != k || self.ck.1 != fizz {
            self.ck = (k, fizz, -1.0);
            if k == 0 {
                self.cm[0] = exp2(fizz * 0.45 / 12.0);
            } else if k == 3 {
                const DET: [f32; 4] = [-1.0, -0.45, 0.45, 1.0];
                for i in 0..4 {
                    self.cm[i] = exp2(DET[i] * (0.05 + fizz * 0.7) / 12.0);
                }
            }
        }
        let inc0 = dt + pmd;
        match reset {
            Some(ago) => {
                let ago = ago.clamp(0.0, 1.0);
                self.seg(&mut y, k, dt, inc0, head, fizz, 1.0 - ago, ago);
                let before = self.naive(k, head, fizz);
                self.p = [0.0; 5];
                let after = self.naive(k, head, fizz);
                self.e.step(&mut y, ago, after - before);
                self.seg(&mut y, k, dt, inc0, head, fizz, ago, 0.0);
                self.wrap = self.wrap.or(Some(ago));
            }
            None => self.seg(&mut y, k, dt, inc0, head, fizz, 1.0, 0.0),
        }
        y += self.naive(k, head, fizz);
        self.e.end(y)
    }
}

// ---------------------------------------------------------------------------------------------------------------
// Envelopes (as in the mock-up: linear attack, exponential decay and release) and voices.

#[derive(Clone, Copy, Default)]
struct Env {
    st: u8, // 0 idle, 1 attack, 2 decay, 3 sustain, 4 release
    v: f32,
}
#[derive(Clone, Copy, Default)]
struct EnvC {
    a: f32,
    d: f32,
    s: f32,
    r: f32,
}
impl EnvC {
    fn new(a: f32, d: f32, s: f32, r: f32, fs: f32) -> EnvC {
        EnvC { a: 1.0 / (a * fs).max(1.0), d: expf(-4.6 / (d * fs).max(1.0)), s, r: expf(-4.6 / (r * fs).max(1.0)) }
    }
}
impl Env {
    #[inline(always)]
    fn step(&mut self, c: &EnvC) -> f32 {
        match self.st {
            1 => {
                self.v += c.a;
                if self.v >= 1.0 {
                    self.v = 1.0;
                    self.st = 2;
                }
            }
            2 => {
                self.v = c.s + (self.v - c.s) * c.d;
                if fabsf(self.v - c.s) < 1e-4 {
                    self.v = c.s;
                    self.st = 3;
                }
            }
            3 => self.v = c.s,
            4 => {
                self.v *= c.r;
                if self.v < 1e-4 {
                    self.v = 0.0;
                    self.st = 0;
                }
            }
            _ => {}
        }
        self.v
    }
}

#[derive(Clone, Copy)]
struct Voice {
    on: bool,
    note: u8,
    f: f32,
    ft: f32,
    vel: f32,
    det: f32,
    upan: f32,
    age: u32,
    amp: Env,
    amp2: Env,
    foam: Env,
    buzz: Env,
    a: Drinker,
    b: Drinker,
    /// The right drinker's twin: synced (Same round) or playing the left's drink (Share).
    bs: Drinker,
    /// The left drinker playing the right's drink (Share).
    am: Drinker,
    sway: [f32; 2],
    sh: [f32; 2],
    sw: [f32; 2],
    fa: Svf,
    fb: Svf,
    /// Closeness, smoothed (~10 ms), and the merge amount from it.
    ds: f32,
    m: f32,
    sep: f32,
    pm: f32,
    xa: [f32; 2],
    xb: [f32; 2],
    xm: [f32; 2],
    /// DC blockers (5 Hz) per drinker: IPA's off-ratio sync and Cheers leave an offset.
    dca: f32,
    dcb: f32,
    /// A stolen voice fades out over 3 ms, then starts the note waiting in `next`.
    fade: f32,
    next: Option<(u8, f32, f32, f32, f32)>,
    // control-rate values (set every CTL samples)
    k: Kc,
}

/// One voice's values for the next CTL samples.
#[derive(Clone, Copy, Default)]
struct Kc {
    dt1: f32,
    dt2: f32,
    dt2s: f32,
    f1: f32,
    f2: f32,
    h1: f32,
    h2: f32,
    pa: [f32; 2],
    pb: [f32; 2],
    ga: f32,
    ka: f32,
    gb: f32,
    kb: f32,
}

impl Voice {
    fn new(i: u32) -> Voice {
        Voice {
            on: false,
            note: 60,
            f: 220.0,
            ft: 220.0,
            vel: 1.0,
            det: 0.0,
            upan: 0.0,
            age: 0,
            amp: Env::default(),
            amp2: Env::default(),
            foam: Env::default(),
            buzz: Env::default(),
            a: Drinker::new(0x1234_5671 ^ i * 977),
            b: Drinker::new(0x2234_5672 ^ i * 1931),
            bs: Drinker::new(0x3234_5673 ^ i * 2713),
            am: Drinker::new(0x4234_5674 ^ i * 3571),
            sway: [0.0; 2],
            sh: [0.0; 2],
            sw: [0.0; 2],
            fa: Svf::new(),
            fb: Svf::new(),
            ds: -1.0,
            m: 0.0,
            sep: 0.0,
            pm: 0.0,
            xa: [0.0; 2],
            xb: [0.0; 2],
            xm: [0.0; 2],
            dca: 0.0,
            dcb: 0.0,
            fade: 1.0,
            next: None,
            k: Kc::default(),
        }
    }
    /// Still keyed while either drinker's beer has not been released.
    fn keyed(&self) -> bool {
        (self.amp.st > 0 && self.amp.st < 4) || (self.amp2.st > 0 && self.amp2.st < 4)
    }
    fn release(&mut self) {
        for e in [&mut self.amp, &mut self.amp2, &mut self.foam, &mut self.buzz] {
            if e.st != 0 {
                e.st = 4;
            }
        }
    }
    fn sounding(&self) -> bool {
        self.on && (self.amp.v > 1e-3 || self.amp2.v > 1e-3)
    }
}

// ---------------------------------------------------------------------------------------------------------------
// Each drinker's effects (stomach → heart → brain), built in that slot's own memory when its choice changes.

pub const FX_EMPTY: u8 = 0;
pub const FX_REVERB: u8 = 1;
pub const FX_DELAY: u8 = 2;
pub const FX_DRIFT: u8 = 3;
pub const FX_CHORUS: u8 = 4;
pub const FX_LOFI: u8 = 5;
pub const FX_ROWDY: u8 = 6;

/// Drift / Chorus: a modulated short delay per channel.
struct Wobble {
    l: [Line; 2],
    ph: [f32; 4],
}
struct Rowdy {
    x1: [[f32; 2]; 2],
    lp: [Svf; 2],
}
enum Unit {
    None,
    Reverb(Reverb),
    Delay(Delay),
    Wobble(Wobble),
    Lofi(Lofi),
    Rowdy(Rowdy),
}
struct Organ {
    kind: u8,
    unit: Unit,
    amt: f32,
    mem: (*mut f32, usize),
}

/// Floats of effect memory per organ (the biggest effect: the echo's two lines).
pub fn organ_mem(fs: f32) -> usize {
    2 * ((ECHO_MAX * fs) as usize + 8) + 64
}
/// Floats a VA_BEER keeps for its six organs.
pub fn mem_size(fs: f32) -> usize {
    6 * organ_mem(fs)
}

impl Organ {
    fn build(&mut self, kind: u8, fs: f32) {
        self.unit = Unit::None; // the old effect lets go of the memory first
        self.kind = kind;
        // Safety: this block belongs to this organ alone and the effect that used it was just dropped.
        let mem: &'static mut [f32] = unsafe { core::slice::from_raw_parts_mut(self.mem.0, self.mem.1) };
        let (unit, _fits) = line::with_arena(mem, || match kind {
            FX_REVERB => {
                let mut r = Reverb::new(fs);
                r.on = true;
                r.ret = 1.0;
                r.tone = 0.55;
                r.pre_s = 0.01;
                Unit::Reverb(r)
            }
            FX_DELAY => {
                let mut d = Delay::with_max(fs, ECHO_MAX);
                d.on = true;
                d.ret = 1.0;
                d.ping_pong = true;
                d.tone = 0.557; // repeats darken at ~3.2 kHz
                Unit::Delay(d)
            }
            FX_DRIFT | FX_CHORUS => Unit::Wobble(Wobble { l: [Line::new((0.05 * fs) as usize), Line::new((0.05 * fs) as usize)], ph: [0.0, 0.25, 0.5, 0.75] }),
            FX_LOFI => {
                let mut l = Lofi::new(fs);
                l.on = true;
                l.vinyl = false;
                l.follow = true; // the age rides the notes: no noise floor between them
                Unit::Lofi(l)
            }
            FX_ROWDY => Unit::Rowdy(Rowdy { x1: [[0.0; 2]; 2], lp: [Svf::new(); 2] }),
            _ => Unit::None,
        });
        self.unit = unit;
    }
}

// ---------------------------------------------------------------------------------------------------------------
// The boxes on the counter: three envelopes, three LFOs.

#[derive(Clone, Copy, Default)]
struct BoxEnv {
    st: u8,
    v: f32,
    t: f32,
}
#[derive(Clone, Copy, Default)]
struct BoxLfo {
    ph: f32,
    held: f32,
    out: f32,
}

#[derive(Clone, Copy)]
struct Route {
    src: usize, // 0..6: ENV 1–3, LFO 1–3
    target: usize,
    depth: f32,
}

fn box_index(src: ModSource) -> Option<usize> {
    match src {
        ModSource::Env1 => Some(0),
        ModSource::Env2 => Some(1),
        ModSource::Env3 => Some(2),
        ModSource::Lfo1 => Some(3),
        ModSource::Lfo2 => Some(4),
        ModSource::Lfo3 => Some(5),
        _ => None,
    }
}

/// A box may move anything you drag in the bar (a continuous, moddable param) except its own settings.
pub fn route_allowed(src: ModSource, target: usize) -> bool {
    let Some(b) = box_index(src) else { return false };
    if target >= COUNT || CHOICES[target] != 0 || !MODDABLE[target] {
        return false;
    }
    let own = if b < 3 { [b'e', b'1' + b as u8] } else { [b'l', b'1' + (b - 3) as u8] };
    !IDS[target].as_bytes().starts_with(&own)
}

const BOX_ENV: [[usize; 7]; 3] = [
    [p::E1A, p::E1D, p::E1S, p::E1R, p::E1L, p::E1M, p::E1Y],
    [p::E2A, p::E2D, p::E2S, p::E2R, p::E2L, p::E2M, p::E2Y],
    [p::E3A, p::E3D, p::E3S, p::E3R, p::E3L, p::E3M, p::E3Y],
];
const BOX_LFO: [[usize; 5]; 3] = [
    [p::L1R, p::L1S, p::L1L, p::L1M, p::L1Y],
    [p::L2R, p::L2S, p::L2L, p::L2M, p::L2Y],
    [p::L3R, p::L3S, p::L3L, p::L3M, p::L3Y],
];

/// An LFO box's speed in Hz: free (0.05 … 12.8 Hz) or synced to the song (64 beats … 1/64).
pub fn lfo_hz(r: f32, sync: bool, bpm: f32) -> f32 {
    if sync {
        bpm / 60.0 / SYNC_BEATS[10 - sync_index(r)]
    } else {
        0.05 * exp2(clamp01(r) * 8.0)
    }
}

/// The clean look-ahead limiter at the end: gain only (no shaping), ceiling 0.97, 64 samples ahead.
struct Limiter {
    bl: [f32; 64],
    br: [f32; 64],
    i: usize,
    g: f32,
    gr: f32,
    att: f32,
    rel: f32,
}
impl Limiter {
    fn new(fs: f32) -> Limiter {
        Limiter { bl: [0.0; 64], br: [0.0; 64], i: 0, g: 1.0, gr: 0.0, att: 1.0 - expf(-5.0 / 64.0), rel: expf(-1.0 / (0.15 * fs)) }
    }
    #[inline]
    fn tick(&mut self, xl: f32, xr: f32) -> (f32, f32) {
        let j = self.i;
        let (ol, or) = (self.bl[j], self.br[j]);
        self.bl[j] = xl;
        self.br[j] = xr;
        self.i = (j + 1) & 63;
        let mut pk = 0.0f32;
        for k in 0..64 {
            pk = pk.max(fabsf(self.bl[k])).max(fabsf(self.br[k]));
        }
        let want = if pk > 0.97 { 0.97 / pk } else { 1.0 };
        self.g = if want < self.g { self.g + (want - self.g) * self.att } else { want + (self.g - want) * self.rel };
        self.gr = self.gr.max(1.0 - self.g);
        ((ol * self.g).clamp(-1.0, 1.0), (or * self.g).clamp(-1.0, 1.0))
    }
}

// ---------------------------------------------------------------------------------------------------------------

pub struct VaBeer {
    fs: f32,
    base: [Smoother; COUNT],
    eff: [f32; COUNT],
    scoef: f32,
    routes: [Option<Route>; MAX_ROUTES],
    voices: [Voice; VOICES],
    age: u32,
    held: [u8; 16],
    n_held: usize,
    boxes: [f32; 6],
    benv: [BoxEnv; 3],
    blfo: [BoxLfo; 3],
    rng: Rng,
    lamp_ph: f32,
    lamp_v: f32,
    bpm: f32,
    envc: [EnvC; 4],
    dec: [Decimator; 4],
    ctl_n: usize,
    organs: [Organ; 6],
    buf: [[f32; crate::BLOCK]; 4],
    wet: [[f32; crate::BLOCK]; 2],
    lim: Limiter,
    /// Limiter bypass, for the tests that check the sound stays under it.
    pub bypass_limiter: bool,
    peaks: [f32; 2],
    viz: [f32; VIZ_LEN],
    wave: [[f32; WAVE]; 2],
    wi: usize,
    newest: usize,
    /// Until the first sound, a set value jumps there (a loaded preset does not glide in from the defaults).
    started: bool,
}

impl VaBeer {
    /// For tests and native use: takes its own effect memory.
    pub fn new(fs: f32) -> VaBeer {
        VaBeer::with_memory(line::take_big(mem_size(fs)), fs)
    }

    /// `mem` (at least `mem_size(fs)` floats) holds the six organs' effects.
    pub fn with_memory(mem: &'static mut [f32], fs: f32) -> VaBeer {
        let om = mem.len() / 6;
        let ptr = mem.as_mut_ptr();
        let mut base = [Smoother::new(0.0); COUNT];
        for (s, d) in base.iter_mut().zip(DEFAULTS.iter()) {
            s.snap(*d);
        }
        let organ = |i: usize| Organ { kind: 255, unit: Unit::None, amt: 0.0, mem: (unsafe { ptr.add(i * om) }, om) };
        let mut v = VaBeer {
            fs,
            base,
            eff: DEFAULTS,
            scoef: 1.0,
            routes: [None; MAX_ROUTES],
            voices: core::array::from_fn(|i| Voice::new(i as u32)),
            age: 0,
            held: [0; 16],
            n_held: 0,
            boxes: [0.0; 6],
            benv: [BoxEnv::default(); 3],
            blfo: [BoxLfo { ph: 0.0, held: 0.0, out: 0.0 }; 3],
            rng: Rng::new(0xbee5),
            lamp_ph: 0.0,
            lamp_v: 0.0,
            bpm: 120.0,
            envc: [EnvC::default(); 4],
            dec: [Decimator::new(), Decimator::new(), Decimator::new(), Decimator::new()],
            ctl_n: 0,
            organs: [organ(0), organ(1), organ(2), organ(3), organ(4), organ(5)],
            buf: [[0.0; crate::BLOCK]; 4],
            wet: [[0.0; crate::BLOCK]; 2],
            lim: Limiter::new(fs),
            bypass_limiter: false,
            peaks: [0.0; 2],
            viz: [0.0; VIZ_LEN],
            wave: [[0.0; WAVE]; 2],
            wi: 0,
            newest: 0,
            started: false,
        };
        v.prepare(fs);
        v
    }

    #[inline]
    fn e(&self, i: usize) -> f32 {
        self.eff[i]
    }
    #[inline]
    fn x(&self, i: usize) -> f32 {
        phys(i, self.eff[i])
    }
    #[inline]
    fn choice(&self, i: usize) -> usize {
        (self.base[i].target as usize).min((CHOICES[i] as usize).max(1) - 1)
    }

    /// An envelope time: as set, or (a box with Sync on) the chosen note length at the song's tempo.
    fn box_time(&self, i: usize, sync: bool) -> f32 {
        if sync {
            SYNC_BEATS[sync_index(self.eff[i])] * 60.0 / self.bpm
        } else {
            self.x(i)
        }
    }

    /// A new note for the boxes set to Retrig; `on = false` when the last key lets go.
    fn boxes_gate(&mut self, on: bool) {
        for b in 0..3 {
            if self.choice(BOX_ENV[b][5]) == 1 {
                continue;
            }
            let e = &mut self.benv[b];
            e.st = if on { 1 } else if e.st != 0 { 4 } else { 0 };
        }
        if on {
            for b in 0..3 {
                if self.choice(BOX_LFO[b][3]) == 0 {
                    self.blfo[b].ph = 0.0;
                }
            }
        }
    }

    fn start(&mut self, vi: usize, n: u8, vel: f32, det: f32, upan: f32, glide_from: f32) {
        self.age += 1;
        let age = self.age;
        let v = &mut self.voices[vi];
        v.note = n;
        v.ft = 440.0 * exp2((n as f32 - 69.0) / 12.0);
        v.f = if glide_from > 0.0 { glide_from } else { v.ft };
        v.vel = vel;
        v.det = det;
        v.upan = upan;
        v.age = age;
        v.on = true;
        v.fade = 1.0;
        v.next = None;
        if glide_from <= 0.0 || (v.amp.st == 0 && v.amp2.st == 0) {
            v.a.start();
            v.b.start();
            v.bs.start();
            v.am.start();
            v.ds = -1.0;
            v.pm = 0.0;
        }
        for e in [&mut v.amp, &mut v.amp2, &mut v.foam, &mut v.buzz] {
            e.st = 1;
            if glide_from <= 0.0 {
                e.v = 0.0;
            }
        }
    }

    /// Starts a note on a voice, or (if it is still sounding) fades it out over 3 ms first.
    fn start_or_steal(&mut self, vi: usize, n: u8, vel: f32, det: f32, upan: f32) {
        if self.voices[vi].sounding() {
            let v = &mut self.voices[vi];
            v.next = Some((n, vel, det, upan, 0.0));
        } else {
            self.start(vi, n, vel, det, upan, 0.0);
        }
    }

    fn pick(&self) -> usize {
        if let Some(i) = self.voices.iter().position(|v| !v.on) {
            return i;
        }
        let mut best: Option<usize> = None;
        for (i, v) in self.voices.iter().enumerate() {
            if !v.keyed() && best.map_or(true, |b| v.age < self.voices[b].age) {
                best = Some(i);
            }
        }
        if let Some(b) = best {
            return b;
        }
        (0..VOICES).min_by_key(|&i| self.voices[i].age).unwrap_or(0)
    }

    // -- control rate ---------------------------------------------------------------------------------------------

    fn tick(&mut self) {
        let dtk = CTL as f32 / self.fs;
        for s in self.base.iter_mut() {
            s.next(self.scoef);
        }
        // the boxes (they read last tick's modulated values: a box can move another box)
        for b in 0..3 {
            let [ia, id, is, ir, il, im, iy] = BOX_ENV[b];
            let sync = self.choice(iy) == 1;
            let free = self.choice(im) == 1;
            let (a, d, su, r, lv) = (self.box_time(ia, sync), self.box_time(id, sync), self.e(is), self.box_time(ir, sync), self.e(il));
            let e = &mut self.benv[b];
            if free && e.st == 0 {
                e.st = 1; // free run: it loops on its own (attack → decay → release → again)
            }
            match e.st {
                1 => {
                    e.v += dtk / a.max(0.001);
                    if e.v >= 1.0 {
                        e.v = 1.0;
                        e.st = 2;
                        e.t = 0.0;
                    }
                }
                2 => {
                    e.v = su + (e.v - su) * expf(-4.6 * dtk / d.max(0.01));
                    e.t += dtk;
                    if fabsf(e.v - su) < 1e-3 || e.t > d {
                        e.st = if free { 4 } else { 3 };
                    }
                }
                3 => {
                    e.v = su;
                    if free {
                        e.st = 4;
                    }
                }
                4 => {
                    e.v *= expf(-4.6 * dtk / r.max(0.01));
                    if e.v < 1e-3 {
                        e.v = 0.0;
                        e.st = if free { 1 } else { 0 };
                    }
                }
                _ => {}
            }
            self.boxes[b] = e.v * lv;
        }
        let slew = one_pole_coef(0.002, self.fs / CTL as f32);
        for b in 0..3 {
            let [ir, is, il, _im, iy] = BOX_LFO[b];
            let hz = lfo_hz(self.e(ir), self.choice(iy) == 1, self.bpm);
            let shape = self.choice(is);
            let lv = self.e(il);
            let l = &mut self.blfo[b];
            let old = l.ph;
            l.ph += hz * dtk;
            l.ph -= libm::floorf(l.ph);
            if l.ph < old {
                l.held = self.rng.bipolar();
            }
            let x = l.ph;
            let w = match shape {
                0 => sinf(TAU * x),
                1 => 1.0 - 4.0 * fabsf(x - 0.5),
                2 => {
                    if x < 0.5 {
                        1.0
                    } else {
                        -1.0
                    }
                }
                3 => 2.0 * x - 1.0,
                _ => l.held,
            };
            l.out += (w * lv - l.out) * slew; // jumps (square, saw, random) glide over ~2 ms: no clicks
            self.boxes[3 + b] = l.out;
        }
        // what you hear: what you set + every link
        for i in 0..COUNT {
            self.eff[i] = self.base[i].value;
        }
        for r in self.routes.iter().flatten() {
            let s = self.boxes[r.src] * if r.src >= 3 { 0.5 } else { 1.0 };
            self.eff[r.target] += r.depth * s;
        }
        for i in 0..COUNT {
            if CHOICES[i] == 0 {
                self.eff[i] = clamp01(self.eff[i]);
            }
        }
        // the lamp: a song-synced swing
        self.lamp_ph += self.bpm / 60.0 * LAMP[self.choice(p::LAMPRATE)] * dtk;
        self.lamp_ph -= libm::floorf(self.lamp_ph);
        self.lamp_v = sinf(TAU * self.lamp_ph) * self.e(p::LAMP);
        let fs2 = 2.0 * self.fs;
        let t = |s: &Self, i: usize| s.x(i);
        self.envc = [
            EnvC::new(t(self, p::AA), t(self, p::AD), self.e(p::AS), t(self, p::AR), fs2),
            EnvC::new(t(self, p::CA), t(self, p::CD), self.e(p::CS), t(self, p::CR), fs2),
            EnvC::new(t(self, p::FA), t(self, p::FD), self.e(p::FS), t(self, p::FR), fs2),
            EnvC::new(t(self, p::BA), t(self, p::BD), self.e(p::BS), t(self, p::BR), fs2),
        ];
        self.voice_ticks();
        self.organ_ticks();
    }

    fn voice_ticks(&mut self) {
        let fs2 = 2.0 * self.fs;
        let inv2 = 1.0 / fs2;
        let ctl_s = self.fs / CTL as f32;
        let tipsy = [self.e(p::D1T), self.e(p::D2T)];
        let hab = [self.choice(p::D1B), self.choice(p::D2B)];
        let sway_hz = self.x(p::SWAYHZ);
        let l_rate = self.x(p::L_TIPSYRATE);
        let rate = [sway_hz * (1.0 + tipsy[0] * l_rate), sway_hz * 1.13 * (1.0 + tipsy[1] * l_rate)];
        let (sw_pitch, sw_pan, sw_head) = (self.x(p::L_TIPSYPITCH), self.x(p::L_TIPSYPAN), self.x(p::L_TIPSYHEAD));
        let buzz_amt = self.e(p::BLUSH);
        let (b_head, b_dist) = (self.x(p::L_BLUSHHEAD), self.x(p::L_BLUSHDIST));
        let lamp_v = self.lamp_v;
        let (lamp_cut, lamp_dist) = (self.x(p::L_LAMPCUT), self.x(p::L_LAMPDIST));
        let dist0 = self.e(p::DIST);
        let mm = self.choice(p::MM);
        let (h1, h2) = (self.e(p::D1H), self.e(p::D2H));
        let (o1, o2) = (GLASS[self.choice(p::D1G)], GLASS[self.choice(p::D2G)]);
        let mono = self.choice(p::VMODE) != 0;
        let glide = self.e(p::GLIDE) * 0.8;
        let glide_c = if glide > 0.001 && mono { expf(-1.0 / (glide * 0.6 * ctl_s)) } else { 0.0 };
        let f_oct = self.e(p::FOAM) * self.x(p::L_FOAMOCT);
        let keytrack = self.e(p::KEYTRACK);
        let cut = [40.0 * exp2(self.e(p::CUT1) * 9.0), 40.0 * exp2(self.e(p::CUT2) * 9.0)];
        let res = [self.x(p::RES1), self.x(p::RES2)];
        let ds_c = one_pole_coef(0.010, ctl_s);
        let dtk = CTL as f32 / self.fs;
        let mut rng = self.rng;
        for v in self.voices.iter_mut().filter(|v| v.on) {
            for d in 0..2 {
                let old = v.sway[d];
                v.sway[d] += rate[d] * dtk;
                v.sway[d] -= libm::floorf(v.sway[d]);
                let ph = v.sway[d];
                let w = match hab[d] {
                    0 => sinf(TAU * ph),
                    1 => 4.0 * fabsf(ph - 0.5) - 1.0,
                    2 => {
                        if ph < 0.5 {
                            1.0
                        } else {
                            -1.0
                        }
                    }
                    _ => {
                        if ph < old {
                            v.sh[d] = rng.bipolar();
                        }
                        v.sh[d]
                    }
                };
                v.sw[d] = w * tipsy[d];
            }
            let bl = v.buzz.v * buzz_amt;
            let dist = (dist0 + lamp_v * lamp_dist + bl * b_dist).clamp(0.0, 1.0);
            v.ds = if v.ds < 0.0 { dist } else { v.ds + (dist - v.ds) * ds_c }; // a fast drag glides, never steps
            let ease = |x: f32| x * x * (3.0 - 2.0 * x); // far / middle / close fade into each other
            v.sep = ease((1.0 - 2.0 * v.ds).clamp(0.0, 1.0));
            v.m = ease((2.0 * v.ds - 1.0).clamp(0.0, 1.0));
            if glide_c > 0.0 {
                v.f = v.ft + (v.f - v.ft) * glide_c;
            } else {
                v.f = v.ft;
            }
            let base = v.f * exp2(v.det / 1200.0);
            let f1 = base * exp2((o1 + v.sw[0] * sw_pitch / 100.0) / 12.0);
            let f2 = base * exp2((o2 + v.sw[1] * sw_pitch / 100.0) / 12.0);
            let f2s = if mm == 3 { f2 * exp2(v.m * 19.0 / 12.0) } else { f2 };
            let pan = |x: f32| {
                let a = (x.clamp(-1.0, 1.0) + 1.0) * PI * 0.25;
                [libm::cosf(a), sinf(a)]
            };
            let md = exp2(v.foam.v * f_oct + lamp_v * lamp_cut + (v.note as f32 - 60.0) / 12.0 * keytrack);
            v.k = Kc {
                dt1: (f1 * inv2).min(0.45),
                dt2: (f2 * inv2).min(0.45),
                dt2s: (f2s * inv2).min(0.45),
                f1,
                f2: f2s,
                h1: clamp01(h1 + v.sw[0] * sw_head),
                h2: clamp01(h2 + v.sw[1] * sw_head + bl * b_head),
                pa: pan(-0.85 * v.sep + v.sw[0] * sw_pan + v.upan),
                pb: pan(0.85 * v.sep + v.sw[1] * sw_pan + v.upan),
                ga: Svf::g((cut[0] * md).clamp(30.0, 18000.0), fs2),
                ka: 2.0 - 1.95 * res[0],
                gb: Svf::g((cut[1] * md).clamp(30.0, 18000.0), fs2),
                kb: 2.0 - 1.95 * res[1],
            };
        }
        self.rng = rng;
    }

    fn organ_ticks(&mut self) {
        const KIND: [usize; 6] = [p::A0FX, p::A1FX, p::A2FX, p::B0FX, p::B1FX, p::B2FX];
        const AMT: [usize; 6] = [p::A0, p::A1, p::A2, p::B0, p::B1, p::B2];
        for o in 0..6 {
            let want = self.choice(KIND[o]) as u8;
            if want != self.organs[o].kind {
                let fs = self.fs;
                self.organs[o].build(want, fs);
            }
            self.organs[o].amt = self.e(AMT[o]);
        }
    }

    // -- audio rate -----------------------------------------------------------------------------------------------

    /// One sub-sample (at 2×) of voice `vi`: (left drinker, right drinker), before panning.
    #[inline]
    fn voice_sample(&mut self, vi: usize, c: &Sub2, capture: bool) -> (f32, f32) {
        let v = &mut self.voices[vi];
        let e1 = v.amp.step(&self.envc[0]);
        let e2 = v.amp2.step(&self.envc[1]);
        v.foam.step(&self.envc[2]);
        v.buzz.step(&self.envc[3]);
        let k = v.k;
        let m = v.m;
        let (a, b);
        if c.mm == 2 && m > 0.0 {
            b = v.b.gen(c.k2, k.dt2, k.h2, c.z2, 0.0, None, c.inv2, k.f2);
            let pm = b * m * 0.32 * e2;
            let pmd = pm - v.pm;
            v.pm = pm;
            a = v.a.gen(c.k1, k.dt1, k.h1, c.z1, pmd, None, c.inv2, k.f1);
        } else {
            v.pm = 0.0;
            let mut a0 = v.a.gen(c.k1, k.dt1, k.h1, c.z1, 0.0, None, c.inv2, k.f1);
            let mut b0 = v.b.gen(c.k2, k.dt2, k.h2, c.z2, 0.0, None, c.inv2, k.f2);
            if c.mm == 0 && m > 0.0 {
                // Share: each also plays the other's drink, in step with itself, and blends toward it
                let ax = v.am.gen(c.k2, k.dt1, k.h2, c.z2, 0.0, v.a.wrap, c.inv2, k.f1);
                let bx = v.bs.gen(c.k1, k.dt2, k.h1, c.z1, 0.0, v.b.wrap, c.inv2, k.f2);
                a0 += (ax - a0) * 0.5 * m;
                b0 += (bx - b0) * 0.5 * m;
            } else if c.mm == 3 && m > 0.0 {
                // Same round: the right drinker's synced twin (the left starts every round) fades in
                let bx = v.bs.gen(c.k2, k.dt2s, k.h2, c.z2, 0.0, v.a.wrap, c.inv2, k.f2);
                b0 += (bx - b0) * m;
            }
            a = a0;
            b = b0;
        }
        let (mut ao, mut bo, mut mid) = (a, b, 0.0);
        if c.mm == 1 {
            mid = a * b * 1.5 * m;
            ao *= 1.0 - m;
            bo *= 1.0 - m;
        } else if c.mm == 2 {
            bo *= 1.0 - m;
        }
        if capture && vi == self.newest {
            self.wave[0][self.wi] = a;
            self.wave[1][self.wi] = b;
        }
        if c.drv > 1.01 {
            ao = adaa_tanh(ao * c.drv, &mut v.xa) * c.nd;
            bo = adaa_tanh(bo * c.drv, &mut v.xb) * c.nd;
            if c.mm == 1 && m > 0.0 {
                mid = adaa_tanh(mid * c.drv, &mut v.xm) * c.nd;
            }
        }
        ao *= e1 * c.ga;
        bo *= e2 * c.gb;
        if mid != 0.0 {
            mid *= libm::sqrtf(e1 * e2 * c.ga * c.gb);
        }
        let mut xa = ao + mid * 0.5;
        let mut xb = bo + mid * 0.5;
        v.dca = flush(v.dca + (xa - v.dca) * c.dc);
        v.dcb = flush(v.dcb + (xb - v.dcb) * c.dc);
        xa -= v.dca;
        xb -= v.dcb;
        let vel = (0.55 + 0.45 * v.vel) * 0.5 * v.fade;
        let fa = v.fa.tick(xa, k.ga, k.ka);
        let fb = v.fb.tick(xb, k.gb, k.kb);
        let morph = |o: crate::dsp::svf::SvfOut, kk: f32, mo: f32| {
            let bp = o.bp * kk;
            if mo < 0.5 {
                o.lp + (bp - o.lp) * mo * 2.0
            } else {
                bp + (o.hp - bp) * (mo - 0.5) * 2.0
            }
        };
        let ya = (xa + (morph(fa, k.ka, c.morph1) - xa) * c.wet1) * c.rc1 * vel;
        let yb = (xb + (morph(fb, k.kb, c.morph2) - xb) * c.wet2) * c.rc2 * vel;
        (ya, yb)
    }
}

/// Values shared by every voice for one output sample.
struct Sub2 {
    mm: usize,
    k1: usize,
    k2: usize,
    z1: f32,
    z2: f32,
    inv2: f32,
    drv: f32,
    nd: f32,
    ga: f32,
    gb: f32,
    wet1: f32,
    wet2: f32,
    rc1: f32,
    rc2: f32,
    morph1: f32,
    morph2: f32,
    dc: f32,
}

impl VaBeer {
    /// One drinker's three effects over (l, r), in place.
    fn organs_run(&mut self, d: usize, n: usize) {
        let (l_rev, l_dly, l_drift, l_cho, l_lofi, l_rowdy) =
            (self.x(p::L_REVSIZE), self.x(p::L_DLYFB), self.x(p::L_DRIFT), self.x(p::L_CHO), self.x(p::L_LOFI), self.x(p::L_ROWDY));
        let fs = self.fs;
        let bpm = self.bpm;
        let (bl, br) = {
            let (a, b) = self.buf.split_at_mut(2 * d + 1);
            (&mut a[2 * d], &mut b[0])
        };
        let (wl, wr) = {
            let (a, b) = self.wet.split_at_mut(1);
            (&mut a[0], &mut b[0])
        };
        for o in self.organs[3 * d..3 * d + 3].iter_mut() {
            let a = o.amt;
            match &mut o.unit {
                Unit::None => {}
                Unit::Reverb(r) => {
                    let t60 = 0.6 + a * l_rev;
                    if fabsf(t60 - r.t60) > 0.01 {
                        r.t60 = t60;
                        r.update();
                    }
                    wl[..n].fill(0.0);
                    wr[..n].fill(0.0);
                    r.process(&bl[..n], &br[..n], &mut wl[..n], &mut wr[..n]);
                    for i in 0..n {
                        bl[i] = bl[i] * (1.0 - a * 0.25) + wl[i] * a * 0.75;
                        br[i] = br[i] * (1.0 - a * 0.25) + wr[i] * a * 0.75;
                    }
                }
                Unit::Delay(dl) => {
                    dl.time = (60.0 / bpm * 0.75).min(ECHO_MAX - 0.01);
                    dl.feedback = ((0.1 + a * l_dly) / 0.92).min(1.0);
                    dl.update();
                    wl[..n].fill(0.0);
                    wr[..n].fill(0.0);
                    dl.process(&bl[..n], &br[..n], &mut wl[..n], &mut wr[..n]);
                    for i in 0..n {
                        bl[i] += wl[i] * a * 0.6;
                        br[i] += wr[i] * a * 0.6;
                    }
                }
                Unit::Wobble(w) => {
                    let drift = o.kind == FX_DRIFT;
                    let ms = fs / 1000.0;
                    let rates: [f32; 4] = if drift { [0.33, 0.35, 1.7, 1.8] } else { [0.8, 1.1, 0.0, 0.0] };
                    let mix = if drift { (a * 4.0).min(1.0) } else { a * 0.75 };
                    for i in 0..n {
                        for c in 0..2 {
                            let x = if c == 0 { bl[i] } else { br[i] };
                            w.l[c].push(x);
                            let dms = if drift {
                                12.0 + a * l_drift * sin_t(w.ph[c]) + a * l_drift * 0.25 * sin_t(w.ph[2 + c])
                            } else {
                                15.0 + 6.0 * c as f32 + a * l_cho * sin_t(w.ph[c])
                            };
                            let y = w.l[c].read_frac(dms * ms);
                            let out = if drift { x * (1.0 - mix) + y * mix } else { x + y * mix };
                            if c == 0 {
                                bl[i] = out;
                            } else {
                                br[i] = out;
                            }
                        }
                        for (ph, r) in w.ph.iter_mut().zip(rates) {
                            *ph += r / fs;
                            *ph -= libm::floorf(*ph);
                        }
                    }
                }
                Unit::Lofi(lf) => {
                    // an old tape, not a noise source: wow and flutter bend the pitch a few cents, the top
                    // darkens, a faint hiss and a little dust ride on the notes
                    lf.saturation = a;
                    lf.age = (a * l_lofi / 2.585).min(1.0);
                    lf.wow = a * 0.6;
                    lf.flutter = a * 0.5;
                    lf.hiss = a * 0.1;
                    lf.crackle = a * 0.4;
                    lf.mix = a;
                    lf.update();
                    lf.process(&mut bl[..n], &mut br[..n]);
                }
                Unit::Rowdy(rw) => {
                    let k = 1.0 + a * l_rowdy;
                    let nk = 1.0 / tanhf(k);
                    let g = Svf::g(7000.0 - 3500.0 * a, fs);
                    let wet = a * (1.0 - a * 0.35);
                    for i in 0..n {
                        for c in 0..2 {
                            let x = if c == 0 { bl[i] } else { br[i] };
                            let y = adaa_tanh(k * x, &mut rw.x1[c]) * nk;
                            let y = rw.lp[c].tick(y, g, 1.41).lp;
                            let out = x * (1.0 - a) + y * wet;
                            if c == 0 {
                                bl[i] = out;
                            } else {
                                br[i] = out;
                            }
                        }
                    }
                }
            }
        }
    }
}

impl Device for VaBeer {
    fn prepare(&mut self, sample_rate: f32) {
        self.fs = sample_rate;
        self.scoef = one_pole_coef(0.010 / 3.0, sample_rate / CTL as f32);
        self.lim = Limiter::new(sample_rate);
        for o in self.organs.iter_mut() {
            o.kind = 255; // rebuilt at the new rate on the next tick
        }
        self.ctl_n = 0;
    }
    fn param_count(&self) -> usize {
        COUNT
    }
    fn set_param(&mut self, index: usize, value: f32) {
        if index >= COUNT || !value.is_finite() {
            return;
        }
        if CHOICES[index] != 0 {
            self.base[index].snap(roundf(value).clamp(0.0, (CHOICES[index] - 1) as f32));
        } else if self.started {
            self.base[index].target = clamp01(value);
        } else {
            self.base[index].snap(clamp01(value));
        }
    }
    fn param(&self, index: usize) -> f32 {
        self.base.get(index).map_or(0.0, |s| s.target)
    }
    fn effective(&self) -> &[f32] {
        &self.eff
    }
    fn set_route(&mut self, slot: usize, src: ModSource, target: usize, depth: f32) -> Result<(), RouteError> {
        if slot >= MAX_ROUTES {
            return Err(RouteError::NoSlot);
        }
        if !route_allowed(src, target) {
            return Err(RouteError::NotAllowed);
        }
        self.routes[slot] = Some(Route { src: box_index(src).unwrap_or(0), target, depth: depth.clamp(-1.0, 1.0) });
        Ok(())
    }
    fn clear_route(&mut self, slot: usize) {
        if slot < MAX_ROUTES {
            self.routes[slot] = None;
        }
    }
    fn mod_source_value(&self, src: ModSource) -> f32 {
        box_index(src).map_or(0.0, |b| self.boxes[b])
    }
    fn note_on(&mut self, note: u8, velocity: f32) {
        let vel = velocity.clamp(0.0, 1.0);
        // held keys, newest last
        if let Some(i) = self.held[..self.n_held].iter().position(|&h| h == note) {
            self.held.copy_within(i + 1..self.n_held, i);
            self.n_held -= 1;
        }
        if self.n_held == self.held.len() {
            self.held.copy_within(1.., 0);
            self.n_held -= 1;
        }
        self.held[self.n_held] = note;
        self.n_held += 1;
        self.boxes_gate(true);
        match self.choice(p::VMODE) {
            1 => {
                // mono: one voice, glides, legato
                let legato = self.voices[0].on && self.voices[0].keyed();
                for v in self.voices[1..].iter_mut() {
                    v.release();
                }
                if legato {
                    self.age += 1;
                    let v = &mut self.voices[0];
                    v.note = note;
                    v.ft = 440.0 * exp2((note as f32 - 69.0) / 12.0);
                    v.age = self.age;
                } else {
                    let from = if self.e(p::GLIDE) > 0.001 && self.voices[0].on { self.voices[0].f } else { 0.0 };
                    self.start(0, note, vel, 0.0, 0.0, from);
                }
            }
            2 => {
                // unison: four voices on one note, detuned and spread
                let uni = self.x(p::UNI);
                let prev = if self.voices[0].on { self.voices[0].f } else { 0.0 };
                const D: [f32; 4] = [-1.0, -0.33, 0.33, 1.0];
                for i in 0..VOICES {
                    if i < 4 {
                        let from = if self.e(p::GLIDE) > 0.001 && prev > 0.0 { prev * exp2(D[i] * uni / 1200.0) } else { 0.0 };
                        self.start(i, note, vel, D[i] * uni, D[i] * 0.7, from);
                    } else if self.voices[i].on {
                        self.voices[i].release();
                    }
                }
            }
            _ => {
                for v in self.voices.iter_mut() {
                    if v.on && v.note == note && v.keyed() {
                        v.release();
                    }
                }
                let vi = self.pick();
                self.start_or_steal(vi, note, vel, 0.0, 0.0);
            }
        }
    }
    fn note_off(&mut self, note: u8) {
        if let Some(i) = self.held[..self.n_held].iter().position(|&h| h == note) {
            self.held.copy_within(i + 1..self.n_held, i);
            self.n_held -= 1;
        }
        let mode = self.choice(p::VMODE);
        let last = if self.n_held > 0 { Some(self.held[self.n_held - 1]) } else { None };
        if mode == 1 {
            if let Some(m) = last {
                let v = &mut self.voices[0];
                v.note = m;
                v.ft = 440.0 * exp2((m as f32 - 69.0) / 12.0);
                return;
            }
        }
        for v in self.voices.iter_mut() {
            if v.on && (v.note == note || mode == 2) && v.keyed() {
                if let (2, Some(m)) = (mode, last) {
                    v.note = m;
                    v.ft = 440.0 * exp2((m as f32 - 69.0) / 12.0);
                    continue;
                }
                v.release();
            }
            if v.next.map_or(false, |x| x.0 == note) {
                v.next = None; // a note still waiting for its stolen voice: let go of it too
            }
        }
        if self.n_held == 0 {
            self.boxes_gate(false);
        }
    }
    fn all_notes_off(&mut self) {
        for v in self.voices.iter_mut() {
            v.on = false;
            v.next = None;
            v.amp = Env::default();
            v.amp2 = Env::default();
            v.foam = Env::default();
            v.buzz = Env::default();
        }
        self.n_held = 0;
        self.boxes_gate(false);
    }
    fn tempo(&mut self, bpm: f32, _pos: f64, _playing: bool) {
        if bpm.is_finite() && bpm > 0.0 {
            self.bpm = bpm.clamp(20.0, 400.0);
        }
    }

    fn render(&mut self, left: &mut [f32], right: &mut [f32]) {
        let n = left.len().min(crate::BLOCK);
        let fade_inc = 1.0 / (0.003 * 2.0 * self.fs);
        self.started = true;
        for i in 0..n {
            if self.ctl_n == 0 {
                self.tick();
            }
            self.ctl_n = (self.ctl_n + 1) % CTL;
            let res = [self.x(p::RES1) * self.e(p::WET1), self.x(p::RES2) * self.e(p::WET2)];
            let drv = 1.0 + self.e(p::DRIVE) * 6.0;
            let (v1, v2) = (self.e(p::V1), self.e(p::V2));
            const MORPH: [f32; 3] = [0.0, 0.5, 1.0];
            let c = Sub2 {
                mm: self.choice(p::MM),
                k1: self.choice(p::D1K),
                k2: self.choice(p::D2K),
                z1: self.e(p::D1Z),
                z2: self.e(p::D2Z),
                inv2: 1.0 / (2.0 * self.fs),
                drv,
                nd: 1.0 / tanhf(drv),
                ga: v1 * v1,
                gb: v2 * v2,
                wet1: self.e(p::WET1),
                wet2: self.e(p::WET2),
                rc1: VOICE_G / (1.0 + 2.2 * res[0] * res[0]),
                rc2: VOICE_G / (1.0 + 2.2 * res[1] * res[1]),
                morph1: MORPH[self.choice(p::FT1)],
                morph2: MORPH[self.choice(p::FT2)],
                dc: TAU * 5.0 / (2.0 * self.fs),
            };
            let mut s = [[0.0f32; 4]; 2];
            for j in 0..2 {
                for vi in 0..VOICES {
                    if !self.voices[vi].on {
                        continue;
                    }
                    let (ya, yb) = self.voice_sample(vi, &c, j == 0); // the pictures: each drinker's last 64 samples
                    let v = &mut self.voices[vi];
                    let (pa, pb) = (v.k.pa, v.k.pb);
                    s[j][0] += ya * pa[0];
                    s[j][1] += ya * pa[1];
                    s[j][2] += yb * pb[0];
                    s[j][3] += yb * pb[1];
                    if let Some((nn, vel, det, upan, _)) = v.next {
                        v.fade -= fade_inc;
                        if v.fade <= 0.0 {
                            self.start(vi, nn, vel, det, upan, 0.0);
                        }
                    } else if v.amp.st == 0 && v.amp2.st == 0 {
                        v.on = false;
                    }
                }
            }
            self.wi = (self.wi + 1) % WAVE;
            for ch in 0..4 {
                self.buf[ch][i] = self.dec[ch].process(s[0][ch], s[1][ch]);
            }
        }
        // newest voice (for the pictures)
        self.newest = (0..VOICES).filter(|&i| self.voices[i].on).max_by_key(|&i| self.voices[i].age).unwrap_or(0);
        // level, then each drinker's effects
        let lv = self.e(p::LEVEL);
        for ch in 0..4 {
            for x in self.buf[ch][..n].iter_mut() {
                *x *= lv;
            }
        }
        self.organs_run(0, n);
        self.organs_run(1, n);
        for d in 0..2 {
            let mut pk = self.peaks[d] * 0.97;
            for i in 0..n {
                pk = pk.max(fabsf(self.buf[2 * d][i])).max(fabsf(self.buf[2 * d + 1][i]));
            }
            self.peaks[d] = flush(pk);
        }
        for i in 0..n {
            let xl = self.buf[0][i] + self.buf[2][i];
            let xr = self.buf[1][i] + self.buf[3][i];
            let (l, r) = if self.bypass_limiter { (xl, xr) } else { self.lim.tick(xl, xr) };
            left[i] = l;
            right[i] = r;
        }
    }

    /// 0 amp (left beer), 1 amp2 (right beer), 2 foam, 3 buzz (loudest voice each), 4 voices sounding, 5 lamp,
    /// 6–7 the newest voice's sway (left, right), 8 its merge amount, 9–10 each drinker's peak after its effects,
    /// 11 limiter gain reduction, 12–17 the boxes (ENV 1–3, LFO 1–3), then 64 + 64 samples of each drinker's wave.
    fn viz(&mut self) -> &[f32] {
        let mut amp = [0.0f32; 4];
        let mut cnt = 0.0;
        for v in self.voices.iter().filter(|v| v.on) {
            cnt += 1.0;
            amp[0] = amp[0].max(v.amp.v);
            amp[1] = amp[1].max(v.amp2.v);
            amp[2] = amp[2].max(v.foam.v);
            amp[3] = amp[3].max(v.buzz.v);
        }
        let nv = &self.voices[self.newest];
        let head = [amp[0], amp[1], amp[2], amp[3], cnt, self.lamp_v, nv.sw[0], nv.sw[1], if nv.on { nv.m } else { 0.0 }, self.peaks[0], self.peaks[1], self.lim.gr];
        self.viz[..12].copy_from_slice(&head);
        self.viz[12..18].copy_from_slice(&self.boxes);
        for k in 0..WAVE {
            let j = (self.wi + k) % WAVE;
            self.viz[18 + k] = self.wave[0][j];
            self.viz[18 + WAVE + k] = self.wave[1][j];
        }
        self.lim.gr = 0.0;
        &self.viz
    }
    fn viz_len(&self) -> usize {
        VIZ_LEN
    }
}

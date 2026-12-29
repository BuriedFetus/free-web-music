//! Vitriol: acid lines in a night laboratory (plan and research: docs/VITRIOL.md). One voice:
//!   a saw that turns into a square, a sub → a diode ladder (dsp/diode.rs) → the amp → the burner (dirt) → echo → reverb.
//! What makes a line acid:
//!   - every note starts the filter's envelope; Decay is that envelope's, the amp has its own slow fade;
//!   - an accent makes the envelope short, adds it to the loudness, and charges a second, slower push on the filter.
//!     That charge has not run out when the next accent comes, so accents in a row climb. Reso sets how far;
//!   - a note that starts while the last one is held slides: the pitch glides, no envelope starts.
//! Two LFOs (the flies) move any continuous param but their own.

use crate::device::{Device, ModSource, RouteError, MAX_ROUTES};
use crate::dsp::diode::{Diode, SINGS_AT};
use crate::dsp::halfband::Decimator;
use crate::dsp::osc::{Osc, Sub, Wave};
use crate::dsp::rng::Rng;
use crate::dsp::song_lfo::{SongLfo, SongLfoSet};
use crate::dsp::svf::Svf;
use crate::dsp::{clamp01, exp2, flush, note_hz, one_pole_coef, sat, sinf, tanf, PI};
use crate::fx::line::{self, lp_coef, one_pole, Line};
use crate::fx::reverb::Reverb;

const CHUNK: usize = 16;
const MAX_HELD: usize = 16;
const ECHO_MAX: f32 = 1.5;
/// Velocity from which a note is an accent (the studio's tubes write 1.0).
pub const ACCENT_VEL: f32 = 0.93;
pub const VIZ: usize = 16;

pub mod p {
    pub const WAVE: usize = 0;
    pub const TUNE: usize = 1;
    pub const SUB: usize = 2;
    pub const CUT: usize = 3;
    pub const RES: usize = 4;
    pub const ENV: usize = 5;
    pub const DEC: usize = 6;
    pub const TRACK: usize = 7;
    pub const ACC: usize = 8;
    pub const SLIDE: usize = 9;
    pub const ADEC: usize = 10;
    pub const BURN: usize = 11;
    pub const KIND: usize = 12;
    pub const BTONE: usize = 13;
    pub const ECHO: usize = 14;
    pub const ETIME: usize = 15;
    pub const EFB: usize = 16;
    pub const DUCT: usize = 17;
    pub const DSIZE: usize = 18;
    pub const LVL: usize = 19;
    pub const L1W: usize = 20;
    pub const L1R: usize = 21;
    pub const L1Y: usize = 22;
    pub const L1D: usize = 23;
    pub const L1M: usize = 24;
    pub const L2W: usize = 25;
    pub const L2R: usize = 26;
    pub const L2Y: usize = 27;
    pub const L2D: usize = 28;
    pub const L2M: usize = 29;
    pub const COUNT: usize = 30;
}

/// Parameter ids, in index order (they match `devices/vitriol.json`).
pub const IDS: [&str; p::COUNT] = [
    "wave", "tune", "sub", "cut", "res", "env", "dec", "track", "acc", "slide", "adec", "burn", "kind", "btone", "echo", "etime", "efb", "duct", "dsize", "lvl", "l1w", "l1r", "l1y", "l1d", "l1m", "l2w", "l2r", "l2y", "l2d", "l2m",
];

/// Stored values of the first preset (enums: their index).
pub const DEFAULTS: [f32; p::COUNT] = [
    0.0, 0.5, 0.0, 0.35, 0.7, 0.55, 0.4, 0.0, 0.6, 0.46, 0.75, 0.2, 0.0, 0.7, 0.15, 3.0, 0.4, 0.08, 0.45, 0.7, 0.0, 0.3, 1.0, 0.0, 0.0, 0.0, 0.55, 0.0, 4.0, 0.0,
];

/// Number of choices (0 = a continuous param).
pub const CHOICES: [u8; p::COUNT] = [
    0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 3, 0, 0, 7, 0, 0, 0, 0, 5, 0, 2, 8, 2, 5, 0, 2, 8, 2,
];

const ECHO_LEN: [f32; 7] = [1.0, 4.0 / 3.0, 2.0, 3.0, 4.0, 6.0, 8.0];
/// Each LFO's params: shape, speed, clock, length, start.
const LFO_P: [[usize; 5]; 2] = [[p::L1W, p::L1R, p::L1Y, p::L1D, p::L1M], [p::L2W, p::L2R, p::L2Y, p::L2D, p::L2M]];

#[inline]
fn exp_map(v: f32, lo: f32, hi: f32) -> f32 {
    lo * exp2(v * libm::log2f(hi / lo))
}
/// Physical value of a continuous param (ms here are seconds). Must match the "map" entries in vitriol.json.
pub fn phys(i: usize, v: f32) -> f32 {
    match i {
        p::TUNE => -12.0 + 24.0 * v,
        p::CUT => exp_map(v, 80.0, 5000.0),
        p::DEC => exp_map(v, 0.06, 3.0),
        p::SLIDE => exp_map(v, 0.01, 0.5),
        p::ADEC => exp_map(v, 0.15, 8.0),
        p::DSIZE => exp_map(v, 0.3, 8.0),
        p::L1R | p::L2R => exp_map(v, 0.05, 20.0),
        _ => v,
    }
}
fn source_index(src: ModSource) -> Option<usize> {
    match src {
        ModSource::Lfo1 => Some(0),
        ModSource::Lfo2 => Some(1),
        _ => None,
    }
}
/// Any continuous param but the source's own.
pub fn route_allowed(src: ModSource, target: usize) -> bool {
    source_index(src).is_some_and(|s| target < p::COUNT && CHOICES[target] == 0 && !LFO_P[s].contains(&target))
}

#[derive(Clone, Copy)]
struct Route {
    src: usize,
    target: usize,
    depth: f32,
}

pub struct Vitriol {
    fs: f32,
    params: [f32; p::COUNT],
    base: [f32; p::COUNT],
    eff: [f32; p::COUNT],
    primed: bool,
    routes: [Option<Route>; MAX_ROUTES],
    lfo: [SongLfo; 2],
    src: [f32; 2],
    rng: Rng,
    // playing: the held notes, newest last
    held: [(u8, bool); MAX_HELD],
    held_n: usize,
    /// Let go with no sample rendered since: a note that starts now was joined to it (the sequencer ends a note
    /// before it starts the next one on the same pitch).
    just_off: bool,
    gate: bool,
    accent: bool,
    note: f32,
    pitch: f32,
    // the voice
    saw: Osc,
    sqr: Osc,
    sub: Sub,
    ladder: Diode,
    deci: Decimator,
    /// The filter's envelope, its eased start, the accent's slow charge, the amp's fade and its gate.
    meg: f32,
    meg_on: f32,
    charge: f32,
    veg: f32,
    vca: f32,
    dc: [f32; 2],
    btone: f32,
    // the air
    echo: [Line; 2],
    echo_d: f32,
    echo_lp: [f32; 2],
    room: Reverb,
    room_tail: i32,
    hp: [Svf; 2],
    gain: f32,
    lvl: [f32; 3],
    bpm: f32,
    pos: f64,
    playing: bool,
    open: f32,
    viz: [f32; VIZ],
}

/// Delay memory one Vitriol needs (floats): two echo lines and a `Reverb` (0.1 s + 26 158 samples at 29 761 Hz).
pub fn mem_size(fs: f32) -> usize {
    2 * ((ECHO_MAX * fs) as usize + 8) + ((0.1 + 26_300.0 / 29_761.0) * fs) as usize + 256
}

impl Vitriol {
    /// For tests: takes its own memory.
    pub fn new(fs: f32) -> Vitriol {
        Vitriol::with_memory(line::take_big(mem_size(fs)), fs)
    }
    pub fn with_memory(mem: &'static mut [f32], fs: f32) -> Vitriol {
        let n = (ECHO_MAX * fs) as usize + 8;
        let ((echo, room), fits) = line::with_arena(mem, || ([Line::new(n), Line::new(n)], Reverb::new(fs)));
        debug_assert!(fits, "mem_size is too small");
        let _ = fits;
        Vitriol {
            fs, params: DEFAULTS, base: DEFAULTS, eff: DEFAULTS, primed: false, routes: [None; MAX_ROUTES], lfo: [SongLfo::new(); 2], src: [0.0; 2], rng: Rng::new(0xAC1D),
            held: [(0, false); MAX_HELD], held_n: 0, just_off: false, gate: false, accent: false, note: 36.0, pitch: 36.0, saw: Osc::new(), sqr: Osc::new(), sub: Sub::new(), ladder: Diode::new(),
            deci: Decimator::new(), meg: 0.0, meg_on: 0.0, charge: 0.0, veg: 0.0, vca: 0.0, dc: [0.0; 2], btone: 0.0, echo, echo_d: 0.25 * fs, echo_lp: [0.0; 2], room, room_tail: 0, hp: [Svf::new(); 2],
            gain: 0.0, lvl: [0.0; 3], bpm: 120.0, pos: 0.0, playing: false, open: 0.0, viz: [0.0; VIZ],
        }
    }
    fn choice(&self, i: usize) -> usize {
        self.params[i] as usize
    }
    /// The pitch now, gliding included (tests).
    pub fn pitch(&self) -> f32 {
        self.pitch
    }
    /// The cutoff now, 0 (shut) .. 1 (wide open): the toad's mouth.
    pub fn open(&self) -> f32 {
        self.open
    }
    fn begin(&mut self, note: u8, accent: bool, joined: bool) {
        self.note = note as f32;
        self.accent = accent;
        if joined {
            return; // it slides: the pitch moves, the envelopes go on
        }
        self.pitch = self.note;
        self.gate = true;
        self.meg = 1.0;
        self.meg_on = 0.0;
        self.veg = 1.0;
        for i in 0..2 {
            if self.choice(LFO_P[i][4]) == 1 {
                self.lfo[i].restart(&mut self.rng);
            }
        }
    }
    fn modulate(&mut self, n: usize) {
        let fs = self.fs;
        for i in 0..2 {
            let [w, r, y, d, m] = LFO_P[i];
            let set = SongLfoSet { wave: self.choice(w), hz: phys(r, self.eff[r]), in_time: self.choice(y) == 1, length: self.choice(d), each_note: self.choice(m) == 1, bpm: self.bpm, pos: self.pos, playing: self.playing };
            self.src[i] = self.lfo[i].advance(&set, n, fs, &mut self.rng);
        }
        let per = fs / n.max(1) as f32;
        let (k, fast) = if self.primed { (one_pole_coef(0.012, per), one_pole_coef(0.002, per)) } else { (1.0, 1.0) };
        let (mut moved, mut linked) = ([0.0f32; p::COUNT], [false; p::COUNT]);
        for r in self.routes.iter().flatten() {
            moved[r.target] += r.depth * self.src[r.src] * 0.5;
            linked[r.target] = true;
        }
        for i in 0..p::COUNT {
            if CHOICES[i] > 0 {
                self.eff[i] = self.params[i];
                continue;
            }
            self.base[i] = flush(self.base[i] + (self.params[i] - self.base[i]) * k);
            let to = clamp01(self.base[i] + moved[i]);
            self.eff[i] = if linked[i] { flush(self.eff[i] + (to - self.eff[i]) * fast) } else { to };
        }
    }
    fn chunk(&mut self, left: &mut [f32], right: &mut [f32]) {
        let (n, fs, e) = (left.len(), self.fs, self.eff);
        let os = 2.0 * fs;
        // the envelopes, once per chunk is enough for their times, not for their starts (below, per sample)
        let acc = e[p::ACC];
        let dec = if self.accent { phys(p::DEC, e[p::DEC]).min(0.2) } else { phys(p::DEC, e[p::DEC]) };
        let (meg_k, on_k) = (exp2(-3.3 / (dec * fs)), one_pole_coef(0.0012, fs));
        let veg_k = exp2(-3.3 / (phys(p::ADEC, e[p::ADEC]) * fs));
        let (up_k, down_k) = (one_pole_coef(0.0012, fs), one_pole_coef(0.004, fs));
        let (fill_k, drain_k) = (one_pole_coef(0.03, fs), one_pole_coef(0.13 + 0.12 * e[p::RES], fs));
        let slide_k = one_pole_coef(phys(p::SLIDE, e[p::SLIDE]) * 0.4, fs);
        let res = e[p::RES];
        // close to singing at the top, like the original, and even over the knob's way
        let k = SINGS_AT * 1.02 * (1.0 - (1.0 - res) * (1.0 - res) * (1.0 - 0.25 * res)).min(1.0);
        let gh = tanf(PI * 100.0 / os);
        let make = 1.0 + 0.24 * k; // the loop takes the bass down as it grows: this gives it back
        let cut = phys(p::CUT, e[p::CUT]);
        let (wave, subl) = (e[p::WAVE], e[p::SUB] * 0.8);
        let tune = phys(p::TUNE, e[p::TUNE]);
        let burn = e[p::BURN];
        let kind = self.choice(p::KIND);
        let drive = exp2(burn * [5.0, 7.0, 3.6][kind]);
        // the same loudness whatever the dirt: a wave of the usual size comes out as big as it went in
        let level = match kind { 0 => 0.2 / sat(0.2 * drive), 1 => 0.2 / (0.2 * drive).min(0.62), _ => 0.2 / (0.2 + 0.35 * burn) };
        let wet = clamp01(burn * 8.0);
        let btone = lp_coef(900.0 * exp2(e[p::BTONE] * 4.2), fs);
        let hpg = tanf(PI * 28.0 / fs);
        let mut d = ECHO_LEN[self.choice(p::ETIME)] * 15.0 / self.bpm;
        while d > ECHO_MAX * 0.98 {
            d *= 0.5;
        }
        self.echo_d += (d * fs - self.echo_d) * if self.primed { 0.004 } else { 1.0 };
        let (send, efb, elp) = (e[p::ECHO] * e[p::ECHO] * 0.9, e[p::EFB] * 0.86, lp_coef(2800.0, fs));
        let gain_to = e[p::LVL] * e[p::LVL] * 1.7;
        let step = if self.primed { (gain_to - self.gain) / n as f32 } else { 0.0 };
        if !self.primed {
            self.gain = gain_to;
        }
        let mut g = 0.0;
        let mut dt = 0.01;
        for i in 0..n {
            // pitch and envelopes
            self.pitch += (self.note - self.pitch) * slide_k;
            self.meg *= meg_k;
            self.meg_on += (1.0 - self.meg_on) * on_k;
            let env = self.meg * self.meg_on;
            let push = if self.accent { env } else { 0.0 };
            self.charge = flush(self.charge + (push - self.charge) * if push > self.charge { fill_k } else { drain_k });
            self.veg *= veg_k;
            let to = if self.gate { self.veg } else { 0.0 };
            self.vca = flush(self.vca + (to - self.vca) * if to > self.vca { up_k } else { down_k });
            if i % 4 == 0 {
                let note = self.pitch + tune;
                dt = (note_hz(note) / os).min(0.45);
                let oct = e[p::ENV] * (4.6 * env - 0.8) + acc * self.charge * (1.2 + 2.0 * res) + e[p::TRACK] * (self.pitch - 36.0) / 12.0;
                let hz = (cut * exp2(oct)).clamp(40.0, 14_000.0);
                g = Diode::g(hz, os);
                self.open = clamp01(libm::log2f(hz / 80.0) / 7.0);
            }
            let amp = self.vca * (0.62 + if self.accent { acc * (0.25 + 0.75 * env) } else { 0.0 });
            let mut two = [0.0f32; 2];
            for o in two.iter_mut() {
                let mut x = 0.0;
                let a = self.saw.next(Wave::Saw, dt, 0.0);
                let b = self.sqr.next(Wave::Square, dt, 0.0);
                x += a * (1.0 - wave) + b * wave * 0.75;
                x += self.sub.next(dt) * subl;
                let y = self.ladder.tick(x, g, k, gh) * make * amp;
                let y = if burn > 0.0 {
                    let z = y * drive;
                    let z = match kind {
                        0 => sat(z),
                        1 => (z + 0.12 * (drive - 1.0).min(1.0)).clamp(-0.55, 0.7),
                        _ => sinf(z * 1.5) * 0.75,
                    };
                    y + (z * level - y) * wet
                } else {
                    y
                };
                *o = y;
            }
            let y = self.deci.process(two[0], two[1]);
            // no DC (Fuzz leans to one side)
            self.dc[1] = flush(y - self.dc[0] + 0.9985 * self.dc[1]);
            self.dc[0] = y;
            let y = self.dc[1];
            let t = one_pole(&mut self.btone, y, btone);
            let y = y + (t - y) * wet;
            // echo: left and right take turns
            let a = one_pole(&mut self.echo_lp[0], self.echo[0].read_frac(self.echo_d), elp);
            let b = one_pole(&mut self.echo_lp[1], self.echo[1].read_frac(self.echo_d), elp);
            self.echo[0].push(flush(sat(y * send + b * efb)));
            self.echo[1].push(flush(sat(a * efb + y * send * 0.25)));
            left[i] = y + a;
            right[i] = y + b;
            let q = a.abs() + b.abs();
            self.lvl[0] = flush(self.lvl[0] + (q - self.lvl[0]) * if q > self.lvl[0] { 0.01 } else { 0.0006 });
            self.lvl[2] = flush(self.lvl[2] + (y.abs() - self.lvl[2]) * if y.abs() > self.lvl[2] { 0.02 } else { 0.0008 });
            self.pos += self.bpm as f64 / 15.0 / fs as f64;
        }
        // reverb: only while there is something to hear
        let w = e[p::DUCT];
        let t60 = phys(p::DSIZE, e[p::DSIZE]);
        if w > 1e-4 {
            self.room_tail = ((t60 * 1.5 + 0.2) * fs) as i32;
        }
        if self.room_tail > 0 {
            self.room_tail -= n as i32;
            let r = &mut self.room;
            if (t60 / r.t60.max(0.01) - 1.0).abs() > 0.01 {
                r.t60 = t60;
                r.pre_s = 0.012;
                r.tone = 0.45;
                r.ret = 1.0;
                r.update();
            }
            let (mut il, mut ir, mut ol, mut or) = ([0.0f32; CHUNK], [0.0f32; CHUNK], [0.0f32; CHUNK], [0.0f32; CHUNK]);
            for i in 0..n {
                il[i] = left[i] * w * w;
                ir[i] = right[i] * w * w;
            }
            r.process(&il[..n], &ir[..n], &mut ol[..n], &mut or[..n]);
            let mut a = 0.0f32;
            for i in 0..n {
                left[i] += ol[i];
                right[i] += or[i];
                a = a.max(ol[i].abs());
            }
            self.lvl[1] = flush(self.lvl[1] + (a - self.lvl[1]) * if a > self.lvl[1] { 0.3 } else { 0.01 });
            if self.room_tail <= 0 {
                r.clear();
                self.lvl[1] = 0.0;
            }
        }
        for i in 0..n {
            self.gain += step;
            left[i] = 0.98 * sat(self.hp[0].tick(left[i], hpg, 1.41).hp * self.gain);
            right[i] = 0.98 * sat(self.hp[1].tick(right[i], hpg, 1.41).hp * self.gain);
        }
        self.primed = true;
    }
}

impl Device for Vitriol {
    fn prepare(&mut self, sample_rate: f32) {
        self.fs = sample_rate; // the memory was made for this rate (`with_memory`)
        self.primed = false;
    }
    fn param_count(&self) -> usize {
        p::COUNT
    }
    fn set_param(&mut self, index: usize, value: f32) {
        if index < p::COUNT && value.is_finite() {
            self.params[index] = match CHOICES[index] {
                0 => clamp01(value),
                n => libm::roundf(value).clamp(0.0, n as f32 - 1.0),
            };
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
        let joined = (self.held_n > 0 && self.gate) || self.just_off;
        self.just_off = false;
        if let Some(i) = self.held[..self.held_n].iter().position(|h| h.0 == note) {
            self.held.copy_within(i + 1..self.held_n, i);
            self.held_n -= 1;
        }
        if self.held_n == MAX_HELD {
            self.held.copy_within(1.., 0);
            self.held_n -= 1;
        }
        let accent = velocity >= ACCENT_VEL;
        self.held[self.held_n] = (note, accent);
        self.held_n += 1;
        self.gate = true;
        self.begin(note, accent, joined);
    }
    fn note_off(&mut self, note: u8) {
        let Some(i) = self.held[..self.held_n].iter().position(|h| h.0 == note) else { return };
        let top = i + 1 == self.held_n;
        self.held.copy_within(i + 1..self.held_n, i);
        self.held_n -= 1;
        if self.held_n == 0 {
            self.just_off = self.gate;
            self.gate = false;
        } else if top {
            let (n, a) = self.held[self.held_n - 1];
            self.begin(n, a, true); // back to the note still held, sliding
        }
    }
    fn all_notes_off(&mut self) {
        self.held_n = 0;
        self.gate = false;
        self.just_off = false;
    }
    fn tempo(&mut self, bpm: f32, pos: f64, playing: bool) {
        if bpm.is_finite() && bpm > 0.0 {
            self.bpm = bpm.clamp(20.0, 400.0);
        }
        self.pos = pos;
        self.playing = playing;
    }
    fn viz_len(&self) -> usize {
        VIZ
    }
    /// 0 the pitch, 1 a note is held, 2 the filter's envelope, 3 how open the filter is (0..1), 4 the accent's charge,
    /// 5 echo level, 6 reverb level, 7 loudness, 8–9 the LFOs, 10 how far a slide still has to go (semitones), 11 accented.
    fn viz(&mut self) -> &[f32] {
        self.viz[0] = self.pitch;
        self.viz[1] = self.gate as u8 as f32;
        self.viz[2] = self.meg * self.meg_on;
        self.viz[3] = self.open * clamp01(self.vca * 6.0);
        self.viz[4] = self.charge;
        self.viz[5] = self.lvl[0];
        self.viz[6] = self.lvl[1];
        self.viz[7] = self.lvl[2];
        self.viz[8] = self.src[0];
        self.viz[9] = self.src[1];
        self.viz[10] = self.note - self.pitch;
        self.viz[11] = (self.accent && self.gate) as u8 as f32;
        &self.viz
    }
    fn render(&mut self, left: &mut [f32], right: &mut [f32]) {
        for (l, r) in left.chunks_mut(CHUNK).zip(right.chunks_mut(CHUNK)) {
            self.modulate(l.len());
            self.chunk(l, r);
            self.just_off = false;
        }
    }
}

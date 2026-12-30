//! Agate: two wavetables you draw (docs/AGATE.md). Eight voices; in each, wavetable A and wavetable B: up to eight layers
//! with Scan gliding between them, a warp of the phase or the wave, 1–7 detuned copies, slow drift, its own filter and
//! ADSR, and a level and pan in the mixer. Three LFOs, a MOD ENV and the two ADSRs move anything they are linked to.

use crate::device::{Device, ModSource, RouteError, MAX_ROUTES};
use crate::dsp::rng::Rng;
use crate::dsp::song_lfo::{sync_index, SongLfo, SongLfoSet, SYNC_BEATS};
use crate::dsp::svf::Svf;
use crate::dsp::wavetable::{read, Wavetable, LAYERS, N, SIZE};
use crate::dsp::{clamp01, exp2, expf, note_hz, one_pole_coef, sat, sinf, TAU};

pub const VOICES: usize = 8;
const UNI: usize = 7;
/// Samples between two looks at the settings; everything ramps in between.
const CTL: usize = 32;
const RING: usize = 2048;
/// Points of a scope in `viz`.
pub const PIC: usize = 160;
const VIZ: usize = 13 + 3 * PIC;

pub mod p {
    /// Wavetable A's settings; B's are the same, `OSC` further on.
    pub const ON: usize = 0;
    pub const SCAN: usize = 1;
    pub const PITCH: usize = 2;
    pub const WARP: usize = 3;
    pub const WAMT: usize = 4;
    pub const VOICES: usize = 5;
    pub const DETUNE: usize = 6;
    pub const DRIFT: usize = 7;
    pub const FTYPE: usize = 8;
    pub const CUT: usize = 9;
    pub const RES: usize = 10;
    pub const LEV: usize = 11;
    pub const PAN: usize = 12;
    pub const ATK: usize = 13;
    pub const DEC: usize = 14;
    pub const SUS: usize = 15;
    pub const REL: usize = 16;
    pub const OSC: usize = 17;
    /// LFO 1's settings; the next LFO's are `LFO_N` further on.
    pub const LFO: usize = 34;
    pub const LFO_N: usize = 5;
    /// The MOD ENV: attack, decay, sustain, release, trigger, tempo.
    pub const MENV: usize = 49;
    pub const COUNT: usize = 55;
}

/// Parameter ids, in index order (they match `devices/agate.json`).
pub const IDS: [&str; p::COUNT] = [
    "on1", "scan1", "pit1", "wk1", "wa1", "vo1", "det1", "dr1", "ft1", "cut1", "res1", "lev1", "pan1", "aA", "aD", "aS", "aR",
    "on2", "scan2", "pit2", "wk2", "wa2", "vo2", "det2", "dr2", "ft2", "cut2", "res2", "lev2", "pan2", "bA", "bD", "bS", "bR",
    "l1w", "l1r", "l1m", "l1y", "l1d", "l2w", "l2r", "l2m", "l2y", "l2d", "l3w", "l3r", "l3m", "l3y", "l3d", "mA", "mD",
    "mS", "mR", "mm", "my",
];
pub const DEFAULTS: [f32; p::COUNT] = [
    1.0, 0.45, 0.5, 0.0, 0.0, 1.0, 0.3, 0.35, 0.0, 0.6, 0.1, 0.75, 0.5, 0.6062, 0.6499, 0.8, 0.6846, 1.0, 0.2, 0.75, 0.0, 0.0, 1.0, 0.3, 0.35, 0.0, 0.75, 0.1, 0.5, 0.5, 0.6846, 0.7092, 0.7, 0.7283, 0.0, 0.24, 1.0, 0.0, 2.0, 1.0, 0.17, 1.0, 0.0, 2.0, 0.0, 0.3, 1.0, 0.0, 2.0, 0.5314, 0.6499, 0.4, 0.5906, 0.0, 0.0,
];
/// The last option of a choice; 0 = not a choice.
const LAST: [u8; p::COUNT] = [1, 0, 0, 3, 0, 3, 0, 0, 2, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 3, 0, 3, 0, 0, 2, 0, 0, 0, 0, 0, 0, 0, 0, 4, 0, 1, 1, 7, 4, 0, 1, 1, 7, 4, 0, 1, 1, 7, 0, 0, 0, 0, 1, 1];

#[inline]
fn exp_map(v: f32, lo: f32, hi: f32) -> f32 {
    lo * exp2(v * libm::log2f(hi / lo))
}
/// An envelope time, 1 ms to 2 minutes.
#[inline]
fn secs(v: f32) -> f32 {
    exp_map(v, 0.001, 120.0)
}

/// What a link may move: the settings a face's pictures drag, never a choice, a time or a speed.
fn route_allowed(target: usize) -> bool {
    target < 2 * p::OSC && matches!(target % p::OSC, p::SCAN | p::PITCH | p::WAMT | p::DETUNE | p::CUT | p::RES | p::LEV | p::PAN)
}

/// Attack straight up; decay and release fall 60 dB of their way in their time.
#[derive(Clone, Copy)]
struct Env {
    v: f32,
    /// 0 attack, 1 decay, 2 hold, 3 release.
    st: u8,
}
#[derive(Clone, Copy, Default)]
struct Times {
    a: f32,
    d: f32,
    s: f32,
    r: f32,
}
impl Env {
    fn next(&mut self, t: &Times, dt: f32) -> f32 {
        match self.st {
            0 => {
                self.v += dt / t.a;
                if self.v >= 1.0 {
                    self.v = 1.0;
                    self.st = 1;
                }
            }
            3 => {
                self.v *= expf(-6.9 * dt / t.r);
                if self.v < 1e-5 {
                    self.v = 0.0;
                }
            }
            _ => {
                self.v = t.s + (self.v - t.s) * expf(-6.9 * dt / t.d);
                if self.st == 1 && (self.v - t.s).abs() < 1e-3 {
                    self.st = 2;
                }
            }
        }
        self.v
    }
}

#[derive(Clone, Copy)]
struct Route {
    src: usize,
    target: usize,
    depth: f32,
}

#[derive(Clone, Copy)]
struct Voice {
    note: u8,
    vel: f32,
    held: bool,
    live: bool,
    /// Just started: nothing to glide from.
    fresh: bool,
    age: u32,
    ph: [[f32; UNI]; 2],
    env: [Env; 3],
    lfo: [SongLfo; 3],
    /// Slow wandering of each wavetable: where it is, where it goes.
    drift: [[f32; 2]; 2],
    svf: [[Svf; 2]; 2],
    scan: [f32; 2],
    gain: [[f32; 2]; 2],
}
impl Voice {
    const fn new() -> Voice {
        Voice {
            note: 0, vel: 0.0, held: false, live: false, fresh: true, age: 0, ph: [[0.0; UNI]; 2], env: [Env { v: 0.0, st: 0 }; 3], lfo: [SongLfo::new(); 3],
            drift: [[0.0; 2]; 2], svf: [[Svf::new(); 2]; 2], scan: [0.0; 2], gain: [[0.0; 2]; 2],
        }
    }
}

pub fn mem_size() -> usize {
    2 * SIZE + 2 * RING
}

pub struct Agate {
    fs: f32,
    params: [f32; p::COUNT],
    sm: [f32; p::COUNT],
    /// The loudest voice's settings after modulation (what the face shows moving).
    eff: [f32; p::COUNT],
    routes: [Option<Route>; MAX_ROUTES],
    tab: [Wavetable; 2],
    v: [Voice; VOICES],
    lfo: [SongLfo; 3],
    lfo_now: [f32; 3],
    /// The MOD ENV running free: seconds into its round.
    round: f32,
    rng: Rng,
    primed: bool,
    clock: u32,
    bpm: f32,
    pos: f64,
    playing: bool,
    /// The loudest voice.
    lead: Option<usize>,
    // pictures
    ring: [&'static mut [f32]; 2],
    at: usize,
    peak: [f32; 4],
    /// Cycles a sample of the lowest note on each side.
    low: [f32; 2],
    pic: [f32; VIZ],
}

impl Agate {
    pub fn new(fs: f32) -> Agate {
        Agate::with_memory(crate::fx::line::take_big(mem_size()), fs)
    }
    /// `mem`: `mem_size()` floats of its own.
    pub fn with_memory(mem: &'static mut [f32], fs: f32) -> Agate {
        let (a, m) = mem.split_at_mut(SIZE);
        let (b, m) = m.split_at_mut(SIZE);
        let (r1, r2) = m[..2 * RING].split_at_mut(RING);
        r1.fill(0.0);
        r2.fill(0.0);
        let mut tab = [Wavetable::new(a), Wavetable::new(b)];
        // something to hear before the host says what is drawn: A a sine to a saw, B a sine
        let mut w = [0.0f32; N];
        for (t, n) in tab.iter_mut().zip([2, 1]) {
            t.layers = n;
            for l in 0..n {
                for (i, x) in w.iter_mut().enumerate() {
                    let u = i as f32 / N as f32;
                    *x = if l == 0 { 0.45 * sinf(TAU * u) } else { 0.55 * (1.0 - 2.0 * u) };
                }
                t.set(l, &w);
            }
            t.finish();
        }
        Agate {
            fs, params: DEFAULTS, sm: DEFAULTS, eff: DEFAULTS, routes: [None; MAX_ROUTES], tab, v: [Voice::new(); VOICES], lfo: [SongLfo::new(); 3], lfo_now: [0.0; 3],
            round: 0.0, rng: Rng::new(0xA6A7E), primed: false, clock: 0, bpm: 120.0, pos: 0.0, playing: false, lead: None, ring: [r1, r2], at: 0, peak: [0.0; 4],
            low: [0.0; 2], pic: [0.0; VIZ],
        }
    }

    /// Voices sounding now.
    pub fn active(&self) -> usize {
        self.v.iter().filter(|v| v.live).count()
    }
    /// The waves just given, worked out at once (tests).
    pub fn finish_waves(&mut self) {
        self.tab.iter_mut().for_each(|t| t.finish());
    }

    fn choose(&self, note: u8) -> usize {
        let v = &self.v;
        if let Some(i) = (0..VOICES).find(|&i| v[i].live && v[i].note == note).or_else(|| (0..VOICES).find(|&i| !v[i].live)) {
            return i;
        }
        // the quietest one let go, or the oldest
        let loud = |i: usize| v[i].env[0].v.max(v[i].env[1].v);
        (0..VOICES).filter(|&i| !v[i].held).min_by(|&a, &b| loud(a).total_cmp(&loud(b))).or_else(|| (0..VOICES).min_by_key(|&i| v[i].age)).unwrap_or(0)
    }

    /// One wavetable of one voice, added to `l` / `r`. `e` is its settings after modulation, `amp` its level from → to.
    #[allow(clippy::too_many_arguments)]
    fn osc(&mut self, vi: usize, k: usize, e: &[f32], pitch: f32, amp: (f32, f32), at: usize, l: &mut [f32], r: &mut [f32]) {
        let (fs, tab, v) = (self.fs, &self.tab[k], &mut self.v[vi]);
        let n = l.len();
        let c = |i: usize| self.params[k * p::OSC + i];
        let uni = 1 + 2 * c(p::VOICES) as usize;
        let hz = note_hz(v.note as f32 + pitch + v.drift[k][0] * e[p::DRIFT] * 0.12);
        self.low[k] = if self.low[k] == 0.0 { hz / fs } else { self.low[k].min(hz / fs) };
        let (warp, a) = (if e[p::WAMT] < 0.005 { 4 } else { c(p::WARP) as usize }, e[p::WAMT]);
        let stretch = match warp { 0 | 1 => 1.0 + 2.0 * a, 2 => 1.0 + 3.0 * a, _ => 1.0 };
        let mip = Wavetable::mip(hz / fs * stretch);
        let mut inc = [0.0f32; UNI];
        let mut side = [0.0f32; UNI];
        for u in 0..uni {
            let x = if uni > 1 { 2.0 * u as f32 / (uni - 1) as f32 - 1.0 } else { 0.0 };
            inc[u] = hz / fs * exp2(x * e[p::DETUNE] * 30.0 / 1200.0);
            side[u] = 0.6 * x;
        }
        // where between the layers
        let last = (tab.layers - 1) as f32;
        let to = clamp01(e[p::SCAN] + v.drift[k][0] * e[p::DRIFT] * 0.1);
        let from = if v.fresh { to } else { v.scan[k] };
        v.scan[k] = to;
        // the mixer
        let lev = e[p::LEV] * e[p::LEV] * 0.62 * (0.35 + 0.65 * v.vel);
        let th = e[p::PAN] * core::f32::consts::FRAC_PI_2;
        let g1 = [libm::cosf(th) * 1.414 * lev, sinf(th) * 1.414 * lev];
        let g0 = if v.fresh { g1 } else { v.gain[k] };
        v.gain[k] = g1;
        let (d, inv) = (1.0 / n as f32, 1.0 / libm::sqrtf(uni as f32));
        // the filter; wide open it is not there
        let kind = c(p::FTYPE) as usize;
        let open = kind == 0 && e[p::CUT] > 0.995 && e[p::RES] < 0.02;
        let (g, q) = (Svf::g(exp_map(e[p::CUT], 40.0, 20_000.0).min(0.45 * fs), fs), 1.9 - 1.78 * e[p::RES]);
        let (bend, fold) = (0.5 + 0.46 * a, (1.0 + 5.0 * a) * 1.57);
        let (b1, b2) = (0.5 / bend, 0.5 / (1.0 - bend));
        let crush = exp2(7.0 - 6.6 * a);
        let ph = &mut v.ph[k];
        let [fl, fr] = &mut v.svf[k];
        let ring = &mut self.ring[k];
        let (mut pl, mut pr) = (0.0f32, 0.0f32);
        for i in 0..n {
            let w = i as f32 * d;
            let s = (from + (to - from) * w) * last;
            let la = (s as usize).min(tab.layers - 1);
            let t = s - la as f32;
            let lb = (la + 1).min(tab.layers - 1);
            let (wa, wb) = (tab.cycle(la, mip), tab.cycle(lb, mip));
            let (mut x, mut y) = (0.0f32, 0.0f32);
            for u in 0..uni {
                let mut h = ph[u] + inc[u];
                h -= (h as i32) as f32;
                ph[u] = h;
                let mut win = 1.0;
                match warp {
                    0 => h = if h < bend { h * b1 } else { 0.5 + (h - bend) * b2 },
                    2 => {
                        win = 1.0 - a * ((h - 0.8) * 5.0).max(0.0);
                        h *= stretch;
                        h -= (h as i32) as f32;
                    }
                    _ => {}
                }
                let z = h * N as f32;
                let j = z as usize;
                let f = z - j as f32;
                let (mut p, mut q) = (read(wa, j, f), read(wb, j, f));
                if tab.fading {
                    // a layer being drawn: from its old wave to the new one
                    for (y, l) in [(&mut p, la), (&mut q, lb)] {
                        if let Some((a, b)) = tab.fade[l] {
                            *y += (read(tab.coming(l, mip), j, f) - *y) * (a + (b - a) * w);
                        }
                    }
                }
                let mut o = (p + (q - p) * t) * win;
                match warp {
                    1 => o = sinf(o * fold) * 0.62,
                    3 => o = libm::floorf(o * crush + 0.5) / crush,
                    _ => {}
                }
                x += o * (1.0 - side[u]);
                y += o * (1.0 + side[u]);
            }
            let m = (amp.0 + (amp.1 - amp.0) * w) * inv;
            let (mut x, mut y) = (x * m, y * m);
            if !open {
                let (p, s) = (fl.tick(x, g, q), fr.tick(y, g, q));
                (x, y) = match kind { 0 => (p.lp, s.lp), 1 => (p.bp * q, s.bp * q), _ => (p.hp, s.hp) };
            }
            x *= g0[0] + (g1[0] - g0[0]) * w;
            y *= g0[1] + (g1[1] - g0[1]) * w;
            l[i] += x;
            r[i] += y;
            ring[(at + i) % RING] += x + y;
            pl = pl.max(x.abs());
            pr = pr.max(y.abs());
        }
        self.peak[2 * k] = self.peak[2 * k].max(pl);
        self.peak[2 * k + 1] = self.peak[2 * k + 1].max(pr);
    }

    fn chunk(&mut self, l: &mut [f32], r: &mut [f32]) {
        let (n, fs) = (l.len(), self.fs);
        let dt = n as f32 / fs;
        let q = &self.params;
        let set = |i: usize| {
            let c = |j: usize| q[p::LFO + i * p::LFO_N + j];
            SongLfoSet { wave: c(0) as usize, hz: exp_map(c(1), 0.005, 20.0), each_note: c(2) < 0.5, in_time: c(3) > 0.5, length: c(4) as usize, bpm: self.bpm, pos: self.pos, playing: self.playing }
        };
        let sets = [set(0), set(1), set(2)];
        let times = |o: usize| Times { a: secs(self.sm[o]), d: secs(self.sm[o + 1]), s: self.sm[o + 2], r: secs(self.sm[o + 3]) };
        let mut ts = [times(p::ATK), times(p::OSC + p::ATK), times(p::MENV)];
        if q[p::MENV + 5] > 0.5 {
            let beat = |i: usize| SYNC_BEATS[sync_index(q[p::MENV + i])] * 60.0 / self.bpm.max(1.0);
            ts[2] = Times { a: beat(0), d: beat(1), s: ts[2].s, r: beat(3) };
        }
        for i in 0..3 {
            self.lfo_now[i] = self.lfo[i].advance(&sets[i], n, fs, &mut self.rng);
        }
        // the MOD ENV on its own: up, down, and again; with the song when it is synced
        let free = q[p::MENV + 4] > 0.5;
        let m = ts[2];
        let whole = m.a + m.d;
        self.round += dt;
        if self.playing && q[p::MENV + 5] > 0.5 {
            self.round = libm::fmod(self.pos * 15.0 / self.bpm.max(1.0) as f64, whole as f64) as f32;
        } else if self.round >= whole {
            self.round = libm::fmodf(self.round, whole);
        }
        let going = if self.round < m.a { self.round / m.a } else { m.s + (1.0 - m.s) * expf(-6.9 * (self.round - m.a) / m.d) };
        let wander = one_pole_coef(1.25, 1.0 / dt);
        let routes = self.routes;
        let (mut lead, mut loud) = (None, -1.0f32);
        self.low = [0.0; 2];
        for k in 0..2 {
            for i in 0..n {
                self.ring[k][(self.at + i) % RING] = 0.0;
            }
        }
        for vi in 0..VOICES {
            if !self.v[vi].live {
                continue;
            }
            let v = &mut self.v[vi];
            let mut src = [0.0f32; 9];
            for i in 0..3 {
                src[6 + i] = if sets[i].each_note { v.lfo[i].advance(&sets[i], n, fs, &mut self.rng) } else { self.lfo_now[i] };
            }
            let was = [v.env[0].v, v.env[1].v];
            for i in 0..3 {
                src[3 + i] = v.env[i].next(&ts[i], dt);
            }
            if free {
                src[5] = going;
            }
            for k in 0..2 {
                if (self.rng.bipolar() + 1.0) < dt {
                    v.drift[k][1] = self.rng.bipolar();
                }
                v.drift[k][0] += (v.drift[k][1] - v.drift[k][0]) * wander;
            }
            let mut e = self.sm;
            let mut bent = [0.0f32; 2];
            for x in routes.iter().flatten() {
                let m = x.depth * src[x.src];
                if x.target % p::OSC == p::PITCH { bent[x.target / p::OSC] += m } else { e[x.target] = clamp01(e[x.target] + m) }
            }
            let now = [v.env[0].v, v.env[1].v];
            for k in 0..2 {
                let o = k * p::OSC;
                // steps of a semitone, and whatever moves it on top: small depths are vibrato, full depth two octaves
                let b = bent[k].clamp(-1.0, 1.0);
                let pitch = libm::roundf((self.params[o + p::PITCH] - 0.5) * 48.0) + b * b * b * 24.0;
                e[o + p::PITCH] = clamp01(0.5 + pitch / 48.0);
                if self.params[o + p::ON] > 0.5 && was[k].max(now[k]) > 1e-5 {
                    let set: [f32; p::OSC] = e[o..o + p::OSC].try_into().unwrap();
                    self.osc(vi, k, &set, pitch, (was[k], now[k]), self.at, l, r);
                } else {
                    self.v[vi].scan[k] = e[o + p::SCAN];
                }
            }
            let v = &mut self.v[vi];
            v.fresh = false;
            let top = now[0].max(now[1]) + v.held as u8 as f32 + v.age as f32 * 1e-6;
            if top > loud {
                (loud, lead) = (top, Some(vi));
                self.eff = e;
            }
            let heard = |k: usize| self.params[k * p::OSC + p::ON] > 0.5 && now[k] > 1e-5;
            if !v.held && !heard(0) && !heard(1) {
                v.live = false;
            }
        }
        if lead.is_none() {
            self.eff = self.sm;
            // at rest the face still shows what the running LFOs do
            for x in routes.iter().flatten().filter(|x| x.src >= 6) {
                let m = x.depth * self.lfo_now[x.src - 6];
                self.eff[x.target] = clamp01(self.eff[x.target] + if x.target % p::OSC == p::PITCH { m * m * m / 2.0 } else { m });
            }
        }
        self.lead = lead;
        for (x, y) in l.iter_mut().zip(r.iter_mut()) {
            *x = 0.98 * sat(*x);
            *y = 0.98 * sat(*y);
        }
        self.at = (self.at + n) % RING;
        self.pos += if self.playing { dt as f64 * self.bpm as f64 / 15.0 } else { 0.0 };
    }

    /// Scope `s` (A, B, C = A + B): about three waves of the lowest note, standing still.
    fn scope(&mut self, s: usize) {
        let out = 13 + s * PIC;
        let low = match s {
            0 | 1 => self.low[s],
            _ if self.low[0] == 0.0 => self.low[1],
            _ if self.low[1] == 0.0 => self.low[0],
            _ => self.low[0].min(self.low[1]),
        };
        if low == 0.0 {
            self.pic[out..out + PIC].fill(0.0);
            return;
        }
        let get = |i: usize| {
            let j = (self.at + i) % RING;
            match s { 2 => self.ring[0][j] + self.ring[1][j], k => self.ring[k][j] }
        };
        let len = ((3.0 / low) as usize).clamp(120, 1400);
        // start where the wave climbs through zero the most
        let (mut at, mut best, mut last) = (0, -1.0f32, get(0));
        for i in 1..RING - len - 24 {
            let x = get(i);
            if last < 0.0 && x >= 0.0 {
                let m = (i..i + 24).map(get).sum::<f32>();
                if m > best {
                    (best, at) = (m, i);
                }
            }
            last = x;
        }
        for k in 0..PIC {
            let x = at as f32 + k as f32 / (PIC - 1) as f32 * (len - 1) as f32;
            let j = x as usize;
            let (a, b) = (get(j), get(j + 1));
            self.pic[out + k] = a + (b - a) * (x - j as f32);
        }
    }
}

impl Device for Agate {
    fn prepare(&mut self, sample_rate: f32) {
        self.fs = sample_rate;
        self.v = [Voice::new(); VOICES];
        self.primed = false;
    }
    fn param_count(&self) -> usize {
        p::COUNT
    }
    fn set_param(&mut self, index: usize, value: f32) {
        if index >= p::COUNT || !value.is_finite() {
            return;
        }
        self.params[index] = if LAST[index] > 0 { libm::roundf(value).clamp(0.0, LAST[index] as f32) } else { clamp01(value) };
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
        // e1 and e2 are the ADSRs of A and B, e3 the MOD ENV
        if (src as usize) < ModSource::Env1 as usize || !route_allowed(target) || !depth.is_finite() {
            return Err(RouteError::NotAllowed);
        }
        self.routes[slot] = Some(Route { src: src as usize, target, depth: depth.clamp(-1.0, 1.0) });
        Ok(())
    }
    fn clear_route(&mut self, slot: usize) {
        if slot < MAX_ROUTES {
            self.routes[slot] = None;
        }
    }
    fn mod_source_value(&self, src: ModSource) -> f32 {
        match src as usize {
            i @ 3..=5 => self.lead.map_or(0.0, |v| self.v[v].env[i - 3].v),
            i @ 6..=8 => self.lfo_now[i - 6],
            _ => 0.0,
        }
    }
    fn note_on(&mut self, note: u8, velocity: f32) {
        if velocity <= 0.0 {
            return self.note_off(note);
        }
        let i = self.choose(note);
        self.clock = self.clock.wrapping_add(1);
        let rng = &mut self.rng;
        let v = &mut self.v[i];
        if !v.live {
            *v = Voice::new();
            for x in v.ph.iter_mut().flatten() {
                *x = 0.5 + 0.4999 * rng.bipolar();
            }
            for d in v.drift.iter_mut() {
                *d = [0.0, rng.bipolar()];
            }
        }
        v.note = note;
        v.vel = velocity.min(1.0);
        v.held = true;
        v.live = true;
        v.age = self.clock;
        // from where they are: a stolen or struck again note does not click
        v.env.iter_mut().for_each(|e| e.st = 0);
        v.lfo.iter_mut().for_each(|l| l.restart(rng));
    }
    fn note_off(&mut self, note: u8) {
        for v in self.v.iter_mut().filter(|v| v.held && v.note == note) {
            v.held = false;
            v.env.iter_mut().for_each(|e| e.st = 3);
        }
    }
    fn all_notes_off(&mut self) {
        for v in self.v.iter_mut().filter(|v| v.live) {
            v.held = false;
            v.env.iter_mut().for_each(|e| e.st = 3);
        }
    }
    fn render(&mut self, left: &mut [f32], right: &mut [f32]) {
        let n = left.len().min(right.len());
        left.fill(0.0);
        right.fill(0.0);
        let k = if self.primed { one_pole_coef(0.015, self.fs / n.max(1) as f32) } else { 1.0 };
        for i in 0..p::COUNT {
            self.sm[i] = if LAST[i] > 0 { self.params[i] } else { self.sm[i] + (self.params[i] - self.sm[i]) * k };
        }
        self.primed = true;
        let quiet = self.active() == 0;
        self.tab.iter_mut().for_each(|t| t.tend());
        for (l, r) in left[..n].chunks_mut(CTL).zip(right[..n].chunks_mut(CTL)) {
            self.tab.iter_mut().for_each(|t| t.advance(l.len(), quiet));
            self.chunk(l, r);
        }
    }
    fn tempo(&mut self, bpm: f32, pos: f64, playing: bool) {
        (self.bpm, self.pos, self.playing) = (bpm, pos, playing);
    }
    fn set_wave(&mut self, table: usize, layer: usize, wave: &[f32]) {
        if let Some(t) = self.tab.get_mut(table) {
            t.set(layer, wave);
        }
    }
    fn set_layers(&mut self, table: usize, n: usize) {
        if let Some(t) = self.tab.get_mut(table) {
            t.layers = n.clamp(1, LAYERS);
        }
    }
    fn viz(&mut self) -> &[f32] {
        self.pic[..4].copy_from_slice(&self.peak);
        self.peak = [0.0; 4];
        for i in 0..3 {
            let e = self.lead.map(|v| self.v[v].env[i]);
            self.pic[4 + i] = e.map_or(0.0, |e| e.v);
            self.pic[7 + i] = e.map_or(-1.0, |e| e.st as f32);
            let each = self.params[p::LFO + i * p::LFO_N + 2] < 0.5;
            self.pic[10 + i] = match self.lead { Some(v) if each => self.v[v].lfo[i].phase(), _ => self.lfo[i].phase() };
        }
        if self.params[p::MENV + 4] > 0.5 {
            let up = secs(self.sm[p::MENV]);
            let up = if self.params[p::MENV + 5] > 0.5 { SYNC_BEATS[sync_index(self.params[p::MENV])] * 60.0 / self.bpm.max(1.0) } else { up };
            (self.pic[6], self.pic[9]) = (if self.round < up { self.round / up } else { self.eff_env(up) }, (self.round >= up) as u8 as f32);
        }
        for s in 0..3 {
            self.scope(s);
        }
        &self.pic
    }
    fn viz_len(&self) -> usize {
        VIZ
    }
}

impl Agate {
    /// The free MOD ENV after its top, `up` seconds in.
    fn eff_env(&self, up: f32) -> f32 {
        let s = self.sm[p::MENV + 2];
        let d = if self.params[p::MENV + 5] > 0.5 { SYNC_BEATS[sync_index(self.params[p::MENV + 1])] * 60.0 / self.bpm.max(1.0) } else { secs(self.sm[p::MENV + 1]) };
        s + (1.0 - s) * expf(-6.9 * (self.round - up) / d)
    }
}

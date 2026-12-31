//! Effects you can add: a chain of up to 8 "cells" on each instrument (before its fader) and extra ones on Master.
//!
//! A cell holds one effect. The host picks a cell for each effect it adds and sends the order apart, so moving an
//! effect keeps its state. Nothing clicks: On / Off crossfades, an effect added at the end fades in, and any
//! other change of order happens in a ~20 ms dip. An instrument that is silent costs nothing but its sidechains.
//!
//! Sidechain: dips the sound while another one plays. It hears a whole instrument (after its effects, before its
//! fader: a muted "ghost" kick still pumps) or a single pad of a drum machine.
//! - Key: a peak follower (0.5 ms up; its fall is Release: the time to fall 18 dB).
//! - Dip: none under Threshold, the full Amount from 18 dB over it, in dB between: a soft hit dips less.
//! - Attack: how fast the sound goes down.
//!
//! Reverb and Delay (`verb.rs`, `delay.rs`): at most one of each in a chain (they share the chain's memory for it). Mix is
//! their dry/wet: up to the middle the reverb comes up under the untouched sound, past it the dry sound goes away.
//! Turned off, they take no new sound but ring out; they and what follows them stay awake until the tail is gone.
//!
//! EQ, Distortion, Chorus and Phaser: `eq.rs`, `dist.rs`, `chorus.rs`, `phaser.rs`.

use super::line::{take_big, with_arena};
use super::{chorus::Chorus, comp::Comp, delay::Delay, dist::Dist, eq::Eq, lofi::Lofi, lowpass::Lowpass, phaser::Phaser, verb::Verb};
use crate::dsp::{one_pole_coef, smooth::Smoother};
use crate::BLOCK;

/// Cells in a chain, and so the longest chain.
pub const CELLS: usize = 8;
/// No cell (the end of an order).
pub const END: u8 = 255;

/// Effect kinds for `fwm_ins`.
pub const SIDECHAIN: u32 = 1;
pub const FILTER: u32 = 2;
pub const LOFI: u32 = 3;
pub const COMPRESSOR: u32 = 4;
pub const REVERB: u32 = 5;
pub const DELAY: u32 = 6;
pub const EQ: u32 = 7;
pub const DISTORTION: u32 = 8;
pub const CHORUS: u32 = 9;
pub const PHASER: u32 = 10;

/// Parameter numbers for `fwm_ins_param`. 0 is On for every kind.
pub mod param {
    pub const ON: u32 = 0;
    /// Sidechain: what it hears: a slot, or slot + 16 × (pad + 1); -1 none. Then dB, dB, seconds, seconds.
    pub const SC_SRC: u32 = 1;
    pub const SC_THRESHOLD: u32 = 2;
    pub const SC_AMOUNT: u32 = 3;
    pub const SC_ATTACK: u32 = 4;
    pub const SC_RELEASE: u32 = 5;
    /// Filter: 0..1, 0..1, 0 low-pass / 1 high-pass.
    pub const FL_CUTOFF: u32 = 1;
    pub const FL_RESONANCE: u32 = 2;
    pub const FL_HIGH: u32 = 3;
    /// Lo-fi: wow, flutter, saturation, age, noise, crackle, mix (0..1), then 0 tape / 1 vinyl.
    pub const LO_WOW: u32 = 1;
    pub const LO_VINYL: u32 = 8;
    /// Compressor: 0 Punch / 1 Smooth / 2 Glue, dB, ratio (4 = 4:1), seconds, seconds, 0..1, dB.
    pub const CP_CHARACTER: u32 = 1;
    pub const CP_THRESHOLD: u32 = 2;
    pub const CP_RATIO: u32 = 3;
    pub const CP_ATTACK: u32 = 4;
    pub const CP_RELEASE: u32 = 5;
    pub const CP_MIX: u32 = 6;
    pub const CP_GAIN: u32 = 7;
    /// Reverb: 0..1, seconds, 0..1, 0..1 (dry/wet), `verb::PLATE`…, 0..1.
    pub const RV_SIZE: u32 = 1;
    pub const RV_PRE: u32 = 2;
    pub const RV_TONE: u32 = 3;
    pub const RV_MIX: u32 = 4;
    pub const RV_STYLE: u32 = 5;
    pub const RV_SHIMMER: u32 = 6;
    /// Delay: seconds, 0..1, 0..1, 0 / 1, 0..1 (dry/wet), `delay::ANALOG`…, 0..1.
    pub const DL_TIME: u32 = 1;
    pub const DL_FEEDBACK: u32 = 2;
    pub const DL_TONE: u32 = 3;
    pub const DL_PING_PONG: u32 = 4;
    pub const DL_MIX: u32 = 5;
    pub const DL_STYLE: u32 = 6;
    pub const DL_WOBBLE: u32 = 7;
    /// EQ: Low, Mid, High: Hz, then dB.
    pub const EQ_HZ: u32 = 1;
    pub const EQ_HZ_LAST: u32 = 3;
    pub const EQ_DB: u32 = 4;
    pub const EQ_DB_LAST: u32 = 6;
    /// Distortion: `dist::WARM`…, then 0..1.
    pub const DS_STYLE: u32 = 1;
    pub const DS_DRIVE: u32 = 2;
    pub const DS_TONE: u32 = 3;
    pub const DS_MIX: u32 = 4;
    /// Chorus: `chorus::VINTAGE`…, Hz, 0..1, 0..1 (dry/wet).
    pub const CH_STYLE: u32 = 1;
    pub const CH_RATE: u32 = 2;
    pub const CH_DEPTH: u32 = 3;
    pub const CH_MIX: u32 = 4;
    /// Phaser: `phaser::SOFT`…, Hz, 0..1, 0..1 (dry/wet), 0..1.
    pub const PH_STYLE: u32 = 1;
    pub const PH_RATE: u32 = 2;
    pub const PH_DEPTH: u32 = 3;
    pub const PH_MIX: u32 = 4;
    pub const PH_FEEDBACK: u32 = 5;
}

/// From the threshold to the full dip.
const KNEE_DB: f32 = 18.0;

pub struct Sidechain {
    fs: f32,
    pub src: i32,
    threshold: f32,
    amount: f32,
    env: f32,
    gain: f32,
    up: f32,
    rel: f32,
    att: f32,
    /// Deepest dip since it was last read (dB, for tests).
    pub deepest: f32,
    /// For its live picture, since last read: the loudest it heard (0..1), and how far it turned the sound down (1 = not).
    heard: f32,
    lowest: f32,
}

impl Sidechain {
    pub fn new(fs: f32) -> Sidechain {
        let mut s = Sidechain { fs, src: -1, threshold: -30.0, amount: 12.0, env: 0.0, gain: 1.0, up: one_pole_coef(0.0005, fs), rel: 0.0, att: 0.0, deepest: 0.0, heard: 0.0, lowest: 1.0 };
        s.set(param::SC_ATTACK, 0.0005);
        s.set(param::SC_RELEASE, 0.373);
        s
    }
    fn set(&mut self, p: u32, v: f32) {
        match p {
            param::SC_SRC => self.src = v as i32,
            param::SC_THRESHOLD => self.threshold = v.clamp(-60.0, 0.0),
            param::SC_AMOUNT => self.amount = v.clamp(0.0, 60.0),
            param::SC_ATTACK => self.att = one_pole_coef(v.clamp(0.0001, 1.0), self.fs),
            // a one-pole falls 8.686 dB per time constant
            param::SC_RELEASE => self.rel = one_pole_coef(v.clamp(0.005, 10.0) * 8.686 / KNEE_DB, self.fs),
            _ => {}
        }
    }
    /// `on`: how much of the dip is applied (the cell's crossfade).
    fn process(&mut self, l: &mut [f32], r: &mut [f32], key: Option<&[f32]>, on: &mut Smoother, c: f32) {
        let floor = libm::powf(10.0, self.threshold / 20.0);
        for (i, (a, b)) in l.iter_mut().zip(r.iter_mut()).enumerate() {
            let x = key.and_then(|k| k.get(i)).copied().unwrap_or(0.0);
            self.env += (x - self.env) * if x > self.env { self.up } else { self.rel };
            if self.env < 1e-9 {
                self.env = 0.0;
            }
            let dip = if self.env > floor { self.amount * ((20.0 * libm::log10f(self.env) - self.threshold) / KNEE_DB).min(1.0) } else { 0.0 };
            let t = if dip > 0.0 { libm::powf(10.0, -dip / 20.0) } else { 1.0 };
            // down at Attack's speed; back with the key's own release (no second lag)
            self.gain = if t < self.gain { self.gain + (t - self.gain) * self.att } else { t };
            self.deepest = self.deepest.max(dip);
            let g = 1.0 + (self.gain - 1.0) * on.next(c);
            self.heard = self.heard.max(x);
            self.lowest = self.lowest.min(g);
            *a *= g;
            *b *= g;
        }
    }
}

pub enum Unit {
    Sidechain(Sidechain),
    Filter(Lowpass),
    Lofi(Lofi),
    Compressor(Comp),
    Eq(Eq),
    /// In its cell's piece of the chain's memory, as Reverb: its filters are big.
    Distortion(&'static mut Dist),
    Chorus(Chorus),
    Phaser(Phaser),
    /// It lives in the chain's reverb memory, so that every cell stays small (a rack has 136, built on the stack).
    Reverb(&'static mut Verb),
    Delay(Delay),
}

pub struct Cell {
    pub unit: Unit,
    on: Smoother,
    /// Reverb and Delay: dry/wet, and samples since they last heard or made a sound.
    mix: Smoother,
    quiet: usize,
    fs: f32,
}

/// Below this a tail is over (-100 dB).
const SILENT: f32 = 1e-5;

impl Cell {
    fn set(&mut self, p: u32, v: f32) {
        if p == param::ON {
            self.on.target = if v >= 0.5 { 1.0 } else { 0.0 };
            match &mut self.unit {
                Unit::Reverb(x) => {
                    x.on = v >= 0.5;
                    x.update();
                }
                Unit::Delay(x) => {
                    x.on = v >= 0.5;
                    x.update();
                }
                _ => {}
            }
            return;
        }
        match &mut self.unit {
            Unit::Reverb(x) => {
                match p {
                    param::RV_SIZE => x.size = v,
                    param::RV_PRE => x.pre_s = v,
                    param::RV_TONE => x.tone = v,
                    param::RV_MIX => self.mix.target = v.clamp(0.0, 1.0),
                    param::RV_STYLE => x.style = v as u8,
                    param::RV_SHIMMER => x.shimmer = v,
                    _ => return,
                }
                x.update();
            }
            Unit::Delay(x) => {
                match p {
                    param::DL_TIME => x.time = v,
                    param::DL_FEEDBACK => x.feedback = v,
                    param::DL_TONE => x.tone = v,
                    param::DL_PING_PONG => x.ping_pong = v >= 0.5,
                    param::DL_MIX => self.mix.target = v.clamp(0.0, 1.0),
                    param::DL_STYLE => x.style = v as u8,
                    param::DL_WOBBLE => x.wobble = v,
                    _ => return,
                }
                x.update();
            }
            Unit::Sidechain(s) => s.set(p, v),
            Unit::Compressor(x) => x.set(p, v),
            Unit::Eq(x) => x.set(p, v),
            Unit::Distortion(x) => x.set(p, v),
            Unit::Chorus(x) => x.set(p, v),
            Unit::Phaser(x) => x.set(p, v),
            Unit::Filter(f) => {
                match p {
                    param::FL_CUTOFF => f.cutoff = v,
                    param::FL_RESONANCE => f.resonance = v,
                    param::FL_HIGH => f.high = v >= 0.5,
                    _ => return,
                }
                f.update();
            }
            Unit::Lofi(x) => {
                match p {
                    1 => x.wow = v,
                    2 => x.flutter = v,
                    3 => x.saturation = v,
                    4 => x.age = v,
                    5 => x.hiss = v,
                    6 => x.crackle = v,
                    7 => x.mix = v,
                    param::LO_VINYL => x.vinyl = v >= 0.5,
                    _ => return,
                }
                x.update();
            }
        }
    }
    fn idle(&self) -> bool {
        self.on.target == 0.0 && self.on.value == 0.0
    }
    /// Reverb and Delay. True while there is sound in them or a tail to come.
    fn space(&mut self, l: &mut [f32], r: &mut [f32], c: f32) -> bool {
        let n = l.len().min(BLOCK);
        let input = self.on.target > 0.0 && l[..n].iter().chain(&r[..n]).any(|x| x.abs() > SILENT);
        let gap = if let Unit::Delay(x) = &self.unit { x.gap() } else { 0.5 };
        if !input && self.quiet > (gap * self.fs) as usize {
            (self.on.value, self.mix.value) = (self.on.target, self.mix.target);
            match &mut self.unit {
                Unit::Reverb(x) => x.settle(),
                Unit::Delay(x) => x.settle(),
                _ => {}
            }
            return false;
        }
        let mut wet = [[0f32; BLOCK]; 2];
        let [wl, wr] = &mut wet;
        match &mut self.unit {
            Unit::Reverb(x) => x.process(&l[..n], &r[..n], &mut wl[..n], &mut wr[..n]),
            Unit::Delay(x) => x.process(&l[..n], &r[..n], &mut wl[..n], &mut wr[..n]),
            _ => return false,
        }
        let tail = wl[..n].iter().chain(&wr[..n]).any(|x| x.abs() > SILENT);
        self.quiet = if input || tail { 0 } else { self.quiet + n };
        for i in 0..n {
            let m = self.mix.next(c);
            // off: the dry sound comes back whole, the tail rings out
            let dry = 1.0 - self.on.next(c) * (1.0 - (2.0 - 2.0 * m).min(1.0));
            let w = (2.0 * m).min(1.0);
            l[i] = l[i] * dry + wl[i] * w;
            r[i] = r[i] * dry + wr[i] * w;
        }
        true
    }
    /// True when it still sounds with nothing coming in (a Reverb's or Delay's tail).
    /// `key(src)`: the sound a sidechain listens to, for this span. `asleep`: the input has been silent a while.
    pub fn process<'k>(&mut self, l: &mut [f32], r: &mut [f32], asleep: bool, c: f32, key: &dyn Fn(i32) -> Option<&'k [f32]>) -> bool {
        if matches!(self.unit, Unit::Reverb(_) | Unit::Delay(_)) {
            return self.space(l, r, c);
        }
        if self.idle() {
            return false;
        }
        if let Unit::Sidechain(s) = &mut self.unit {
            let k = key(s.src);
            s.process(l, r, k, &mut self.on, c);
            return false;
        }
        if asleep {
            // what changed in the silence is there from the first note
            match &mut self.unit {
                Unit::Eq(x) => x.settle(),
                Unit::Distortion(x) => x.settle(),
                Unit::Chorus(x) => x.settle(),
                Unit::Phaser(x) => x.settle(),
                _ => {}
            }
            return false;
        }
        let n = l.len().min(BLOCK);
        let mut dry = [[0f32; BLOCK]; 2];
        let fading = self.on.value != 1.0 || self.on.target != 1.0;
        if fading {
            dry[0][..n].copy_from_slice(&l[..n]);
            dry[1][..n].copy_from_slice(&r[..n]);
        }
        match &mut self.unit {
            Unit::Filter(f) => f.process(l, r),
            Unit::Lofi(x) => x.process(l, r),
            Unit::Compressor(x) => x.process(l, r),
            Unit::Eq(x) => x.process(l, r),
            Unit::Distortion(x) => x.process(l, r),
            Unit::Chorus(x) => x.process(l, r),
            Unit::Phaser(x) => x.process(l, r),
            _ => {}
        }
        if fading {
            for i in 0..n {
                let w = self.on.next(c);
                l[i] = dry[0][i] + (l[i] - dry[0][i]) * w;
                r[i] = dry[1][i] + (r[i] - dry[1][i]) * w;
            }
        }
        false
    }
}

/// Puts `x` in `mem`, which nothing else uses from then on. `None` when it does not fit.
fn place<T>(mem: &'static mut [f32], x: T) -> Option<&'static mut T> {
    let at = mem.as_mut_ptr().cast::<u8>();
    let skip = at.align_offset(core::mem::align_of::<T>());
    if skip + core::mem::size_of::<T>() > mem.len() * 4 {
        return None;
    }
    // Safety: aligned, inside `mem`, and `mem` was given away to it.
    unsafe {
        let at = at.add(skip).cast::<T>();
        at.write(x);
        Some(&mut *at)
    }
}

/// Delay memory each cell may use, in seconds (both sides together).
const CELL_SECONDS: f32 = 0.08;

/// The cells of one chain, and their memory.
pub struct Cells {
    fs: f32,
    pub cells: [Option<Cell>; CELLS],
    mem: Option<(*mut f32, usize)>,
    /// The chain's Reverb and Delay memory: taken when the first one is added, used again by the next.
    space: [Option<(*mut f32, usize)>; 2],
}

impl Cells {
    pub fn new(fs: f32) -> Cells {
        Cells { fs, cells: core::array::from_fn(|_| None), mem: None, space: [None; 2] }
    }
    /// Put an effect in a cell (it starts off and fades in when turned on); an unknown kind empties it.
    pub fn make(&mut self, cell: usize, kind: u32) {
        if cell >= CELLS {
            return;
        }
        self.cells[cell] = None;
        let fs = self.fs;
        if kind == REVERB || kind == DELAY {
            // one of each in a chain: an old one, still in its cell after it was taken out, gives its memory back
            for c in self.cells.iter_mut() {
                if matches!((c.as_ref().map(|c| &c.unit), kind), (Some(Unit::Reverb(_)), REVERB) | (Some(Unit::Delay(_)), DELAY)) {
                    *c = None;
                }
            }
        }
        let unit = match kind {
            SIDECHAIN => Unit::Sidechain(Sidechain::new(fs)),
            FILTER => Unit::Filter(Lowpass::new(fs)),
            COMPRESSOR => Unit::Compressor(Comp::new(fs)),
            EQ => Unit::Eq(Eq::new(fs)),
            PHASER => Unit::Phaser(Phaser::new(fs)),
            LOFI | CHORUS | DISTORTION => {
                let each = (CELL_SECONDS * fs) as usize;
                let (ptr, len) = *self.mem.get_or_insert_with(|| {
                    let m = take_big(each * CELLS);
                    (m.as_mut_ptr(), m.len())
                });
                if len < each * CELLS {
                    return; // no memory left: the effect is simply not there
                }
                // Safety: each cell has its own piece, and the effect that used it was just dropped.
                let piece = unsafe { core::slice::from_raw_parts_mut(ptr.add(cell * each), each) };
                match kind {
                    CHORUS => Unit::Chorus(with_arena(piece, || Chorus::new(fs)).0),
                    DISTORTION => match place(piece, Dist::new(fs)) {
                        Some(x) => Unit::Distortion(x),
                        None => return,
                    },
                    _ => {
                        let mut x = with_arena(piece, || Lofi::new(fs)).0;
                        x.on = true;
                        x.follow = true; // hiss and crackle ride the instrument: silence stays silent
                        x.update();
                        Unit::Lofi(x)
                    }
                }
            }
            REVERB | DELAY => {
                // the Reverb itself, at the front
                let own = core::mem::size_of::<Verb>() / 4 + 2;
                let need = if kind == REVERB { own + Verb::mem_size(fs) } else { Delay::mem_size(fs) };
                let (ptr, len) = *self.space[(kind == DELAY) as usize].get_or_insert_with(|| {
                    let m = take_big(need);
                    (m.as_mut_ptr(), m.len())
                });
                if len < need {
                    return;
                }
                // Safety: this block is only for the chain's one Reverb (or Delay), and the last one was just dropped.
                let mem = unsafe { core::slice::from_raw_parts_mut(ptr, len) };
                // off until told: nothing goes in; Mix sets its level, not a return
                if kind == REVERB {
                    let (front, lines) = mem.split_at_mut(own);
                    let mut x = with_arena(lines, || Verb::new(fs)).0;
                    (x.on, x.ret) = (false, 1.0);
                    x.update();
                    match place(front, x) {
                        Some(x) => Unit::Reverb(x),
                        None => return,
                    }
                } else {
                    let mut x = with_arena(mem, || Delay::new(fs)).0;
                    (x.on, x.ret) = (false, 1.0);
                    x.update();
                    Unit::Delay(x)
                }
            }
            _ => return,
        };
        self.cells[cell] = Some(Cell { unit, on: Smoother::new(0.0), mix: Smoother::new(0.0), quiet: usize::MAX / 2, fs });
    }
    pub fn set(&mut self, cell: usize, p: u32, v: f32) {
        if let Some(Some(c)) = self.cells.get_mut(cell) {
            c.set(p, if v.is_finite() { v } else { 0.0 });
        }
    }
    /// For the live picture of the effect in a cell: [the loudest it heard, its lowest gain] since the last call; 0, 1
    /// when it is no dynamics effect.
    pub fn take_seen(&mut self, cell: usize) -> (f32, f32) {
        let (heard, lowest) = match self.cells.get_mut(cell) {
            Some(Some(Cell { unit: Unit::Sidechain(s), .. })) => (&mut s.heard, &mut s.lowest),
            Some(Some(Cell { unit: Unit::Compressor(s), .. })) => (&mut s.heard, &mut s.lowest),
            _ => return (0.0, 1.0),
        };
        (core::mem::replace(heard, 0.0), core::mem::replace(lowest, 1.0))
    }
    pub fn clear(&mut self) {
        self.cells = core::array::from_fn(|_| None);
    }
}

/// An order of up to 8 entries that changes without a click.
pub struct Order {
    now: [u8; CELLS],
    next: [u8; CELLS],
    fade: f32,
    step: f32,
    /// Sound has gone through it: before that, a change is immediate.
    used: bool,
    /// Samples to stay silent after a change: the old sound still in an effect's delay line (Lo-fi: 8 ms and its
    /// wobble) has to pass.
    hold: usize,
    wait: usize,
}

impl Order {
    pub fn new(fs: f32, start: &[u8]) -> Order {
        let o = Self::pack(start);
        Order { now: o, next: o, fade: 1.0, step: 1.0 / (0.004 * fs), used: false, hold: (0.013 * fs) as usize, wait: 0 }
    }
    fn pack(ids: &[u8]) -> [u8; CELLS] {
        let mut o = [END; CELLS];
        let mut n = 0;
        for &id in ids {
            if id != END && n < CELLS && !o[..n].contains(&id) {
                o[n] = id;
                n += 1;
            }
        }
        o
    }
    pub fn set(&mut self, ids: &[u8]) {
        self.next = Self::pack(ids);
        // only added at the end (those fade in by themselves), or nothing there yet: no dip needed
        if !self.used || self.now.iter().zip(&self.next).all(|(a, b)| *a == END || a == b) {
            self.now = self.next;
        }
    }
    /// The order asked for (it may take a few ms to be heard).
    pub fn wanted(&self) -> [u8; CELLS] {
        self.next
    }
    pub fn now(&self) -> [u8; CELLS] {
        self.now
    }
    /// After the chain ran: the dip around a change of order.
    pub fn finish(&mut self, l: &mut [f32], r: &mut [f32]) {
        self.used = true;
        let changing = self.now != self.next;
        if !changing && self.fade >= 1.0 {
            return;
        }
        for (a, b) in l.iter_mut().zip(r.iter_mut()) {
            if self.wait > 0 {
                self.wait -= 1;
            } else {
                self.fade = (self.fade + if changing { -self.step } else { self.step }).clamp(0.0, 1.0);
            }
            *a *= self.fade;
            *b *= self.fade;
        }
        if changing && self.fade <= 0.0 {
            self.now = self.next;
            self.wait = self.hold;
        }
    }
    /// Nothing in it, and no dip under way.
    fn empty(&self) -> bool {
        self.now[0] == END && self.next[0] == END && self.fade >= 1.0
    }
}

/// One instrument's chain.
pub struct Chain {
    pub cells: Cells,
    pub order: Order,
    quiet: usize,
    sleep: usize,
    coef: f32,
}

impl Chain {
    pub fn new(fs: f32) -> Chain {
        Chain { cells: Cells::new(fs), order: Order::new(fs, &[]), quiet: 0, sleep: (0.5 * fs) as usize, coef: one_pole_coef(0.006, fs) }
    }
    /// A new instrument in the slot: no effects (its memory stays for the next ones).
    pub fn reset(&mut self) {
        self.cells.clear();
        self.order = Order { now: [END; CELLS], next: [END; CELLS], fade: 1.0, step: self.order.step, used: false, hold: self.order.hold, wait: 0 };
        self.quiet = 0;
    }
    /// What the sidechains in this chain listen to.
    pub fn sources(&self) -> impl Iterator<Item = i32> + '_ {
        self.order.now.iter().filter_map(|&i| match self.cells.cells.get(i as usize)?.as_ref()? {
            c @ Cell { unit: Unit::Sidechain(s), .. } if !c.idle() && s.src >= 0 => Some(s.src),
            _ => None,
        })
    }
    /// For the live pictures: `Cells::take_seen` of each step of the chain.
    pub fn take_seen(&mut self, out: &mut [f32; CELLS * 2]) {
        for (k, i) in self.order.now.into_iter().enumerate() {
            (out[k * 2], out[k * 2 + 1]) = self.cells.take_seen(i as usize);
        }
    }
    pub fn process<'k>(&mut self, l: &mut [f32], r: &mut [f32], key: &dyn Fn(i32) -> Option<&'k [f32]>) {
        if self.order.empty() {
            return;
        }
        let loud = l.iter().chain(r.iter()).any(|x| x.abs() > 1e-5);
        self.quiet = if loud { 0 } else { (self.quiet + l.len()).min(self.sleep + 1) };
        let mut asleep = self.quiet > self.sleep;
        for i in self.order.now {
            if let Some(Some(c)) = self.cells.cells.get_mut(i as usize) {
                // what follows a ringing Reverb or Delay has to stay awake for its tail
                if c.process(l, r, asleep, self.coef, key) {
                    asleep = false;
                }
            }
        }
        self.order.finish(l, r);
    }
}

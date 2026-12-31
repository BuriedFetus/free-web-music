//! free-web-music audio engine.
//!
//! A `Rack` holds device slots (one per track instrument for now). Each slot's sound goes through
//! its mixer strip, then the master. The host (the AudioWorklet) queues timestamped events, calls
//! `fwm_render` once per 128-frame block, and reads the master output, the scope ring, the meters
//! and each device's modulated parameter values from memory.
//!
//! Built as `no_std` for wasm32 (no allocator, nothing can allocate on the audio thread).
//! Native builds use std so `cargo test` works.
#![cfg_attr(target_arch = "wasm32", no_std)]
#![allow(static_mut_refs)]

pub mod device;
pub mod devices;
pub mod dsp;
pub mod events;
pub mod fx;
pub mod lowend;
pub mod master;
pub mod mixer;

use device::{Device, ModSource, RouteError};
use devices::agate::Agate;
use devices::basalt::Basalt;
use devices::flint::Flint;
use devices::garnet::Garnet;
use devices::geode::Geode;
use devices::opal::Opal;
use devices::quartz::Quartz;
use devices::snap::Snap;
use devices::vabeer::VaBeer;
use devices::vitriol::Vitriol;
use events::{Event, Kind, Queue};
use fx::Fx;
use mixer::Mixer;

#[cfg(all(target_arch = "wasm32", not(test)))]
#[panic_handler]
fn panic(_: &core::panic::PanicInfo) -> ! {
    core::arch::wasm32::unreachable()
}

pub const BLOCK: usize = 128;
pub const MAX_SLOTS: usize = 16;
pub const SCOPE_LEN: usize = 2048;
/// The Scope panel's probe: the master or one slot (post-fader), longer for slow zooms and the spectrum.
pub const PROBE_LEN: usize = 4096;
/// Probe source: off, or the master (after effects and master fader); 0.. = a slot.
pub const PROBE_OFF: i32 = -2;
pub const PROBE_MASTER: i32 = -1;

/// Device kinds the host can create. New devices get a new number here and a new arm in `Slot`.
#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub enum DeviceKind {
    Basalt = 1,
    Flint = 2,
    Garnet = 3,
    Opal = 4,
    Quartz = 5,
    Geode = 6,
    VaBeer = 7,
    Snap = 8,
    Vitriol = 9,
    Agate = 10,
}

impl DeviceKind {
    pub fn from_index(i: u32) -> Option<DeviceKind> {
        match i {
            1 => Some(DeviceKind::Basalt),
            2 => Some(DeviceKind::Flint),
            3 => Some(DeviceKind::Garnet),
            4 => Some(DeviceKind::Opal),
            5 => Some(DeviceKind::Quartz),
            6 => Some(DeviceKind::Geode),
            7 => Some(DeviceKind::VaBeer),
            8 => Some(DeviceKind::Snap),
            9 => Some(DeviceKind::Vitriol),
            10 => Some(DeviceKind::Agate),
            _ => None,
        }
    }
}

pub enum Slot {
    Empty,
    Basalt(Basalt),
    Flint(Flint),
    Garnet(Garnet),
    Opal(Opal),
    Quartz(Quartz),
    Geode(Geode),
    VaBeer(VaBeer),
    Snap(Snap),
    Vitriol(Vitriol),
    Agate(Agate),
}

impl Slot {
    fn device(&mut self) -> Option<&mut dyn Device> {
        match self {
            Slot::Empty => None,
            Slot::Basalt(d) => Some(d),
            Slot::Flint(d) => Some(d),
            Slot::Garnet(d) => Some(d),
            Slot::Opal(d) => Some(d),
            Slot::Quartz(d) => Some(d),
            Slot::Geode(d) => Some(d),
            Slot::VaBeer(d) => Some(d),
            Slot::Snap(d) => Some(d),
            Slot::Vitriol(d) => Some(d),
            Slot::Agate(d) => Some(d),
        }
    }

    fn device_ref(&self) -> Option<&dyn Device> {
        match self {
            Slot::Empty => None,
            Slot::Basalt(d) => Some(d),
            Slot::Flint(d) => Some(d),
            Slot::Garnet(d) => Some(d),
            Slot::Opal(d) => Some(d),
            Slot::Quartz(d) => Some(d),
            Slot::Geode(d) => Some(d),
            Slot::VaBeer(d) => Some(d),
            Slot::Snap(d) => Some(d),
            Slot::Vitriol(d) => Some(d),
            Slot::Agate(d) => Some(d),
        }
    }
}

pub struct Rack {
    pub sample_rate: f32,
    slots: [Slot; MAX_SLOTS],
    queue: Queue,
    carry: Queue,
    pub out_l: [f32; BLOCK],
    pub out_r: [f32; BLOCK],
    tmp_l: [f32; BLOCK],
    tmp_r: [f32; BLOCK],
    pub scope: [f32; SCOPE_LEN],
    pub scope_pos: usize,
    pub mixer: Mixer,
    /// The master's clipper and limiter, after the master fader.
    pub glue: master::Glue,
    /// The band's low end, worked out between the instruments (kick ducks the rest, one bass owns it).
    pub lowend: lowend::LowEnd,
    /// Each instrument's own effects, before its fader.
    pub inserts: [fx::insert::Chain; MAX_SLOTS],
    /// What sidechains hear of a whole instrument: |its louder side|, after its effects and before its fader. A source
    /// that renders after its listener (two instruments ducking under each other) is heard one block late.
    keys: [[f32; BLOCK]; MAX_SLOTS],
    /// The master effects chain (Reverb, Delay, Lo-fi, Filter, added ones), after the strips, before the master fader.
    pub fx: Fx,
    pub probe: [f32; PROBE_LEN],
    pub probe_pos: usize,
    pub probe_src: i32,
    /// One instrument's own sound for the little scope on its panel: before the low end, its effects and its fader.
    pub own: [f32; SCOPE_LEN],
    pub own_pos: usize,
    pub own_src: i32,
    /// Meter snapshot for the host (see `Mixer::take_meters`).
    pub meters: [f32; (MAX_SLOTS + 1) * 2 + 2],
    /// One chain's live numbers for the host (see `Chain::take_seen`).
    pub seen: [f32; fx::insert::CELLS * 2],
    /// Each slot's Garnet string memory, taken from the pool the first time and reused after.
    garnet_mem: [Option<(*mut f32, usize)>; MAX_SLOTS],
    /// Each slot's Geode block (its room, echo and chorus lines) and tape, made the first time and reused.
    geode_mem: [Option<(*mut f32, usize)>; MAX_SLOTS],
    geode_bank: [Option<(*mut f32, usize)>; MAX_SLOTS],
    /// Each slot's VA_BEER effect memory (its six organs), made the first time and reused.
    vabeer_mem: [Option<(*mut f32, usize)>; MAX_SLOTS],
    /// Each slot's SNAP delay memory (strings, chorus, tape, echo), made the first time and reused.
    snap_mem: [Option<(*mut f32, usize)>; MAX_SLOTS],
    /// Each slot's Vitriol memory (echo, reverb).
    vitriol_mem: [Option<(*mut f32, usize)>; MAX_SLOTS],
    /// Each slot's Agate memory (its wavetables, one copy per octave).
    agate_mem: [Option<(*mut f32, usize)>; MAX_SLOTS],
    /// Where the host writes a drawn wave before `wave_set`.
    pub wave_in: [f32; dsp::wavetable::N],
    /// Recording tap: which slot (after its fader) is copied into `cap_l` / `cap_r` each block (-1 = none).
    pub cap_src: i32,
    pub cap_l: [f32; BLOCK],
    pub cap_r: [f32; BLOCK],
    /// The song's tempo and place, given to the devices before each block.
    pub bpm: f32,
    pub song_pos: f64,
    pub playing: bool,
}

impl Rack {
    pub fn new(sample_rate: f32) -> Rack {
        Rack {
            sample_rate,
            slots: core::array::from_fn(|_| Slot::Empty),
            queue: Queue::new(),
            carry: Queue::new(),
            out_l: [0.0; BLOCK],
            out_r: [0.0; BLOCK],
            tmp_l: [0.0; BLOCK],
            tmp_r: [0.0; BLOCK],
            scope: [0.0; SCOPE_LEN],
            scope_pos: 0,
            mixer: Mixer::new(sample_rate),
            glue: master::Glue::new(sample_rate),
            lowend: lowend::LowEnd::new(sample_rate),
            inserts: core::array::from_fn(|_| fx::insert::Chain::new(sample_rate)),
            keys: [[0.0; BLOCK]; MAX_SLOTS],
            fx: Fx::new(sample_rate),
            probe: [0.0; PROBE_LEN],
            probe_pos: 0,
            probe_src: PROBE_OFF,
            own: [0.0; SCOPE_LEN],
            own_pos: 0,
            own_src: -1,
            meters: [0.0; (MAX_SLOTS + 1) * 2 + 2],
            seen: [0.0; fx::insert::CELLS * 2],
            garnet_mem: [None; MAX_SLOTS],
            geode_mem: [None; MAX_SLOTS],
            geode_bank: [None; MAX_SLOTS],
            vabeer_mem: [None; MAX_SLOTS],
            snap_mem: [None; MAX_SLOTS],
            vitriol_mem: [None; MAX_SLOTS],
            agate_mem: [None; MAX_SLOTS],
            wave_in: [0.0; dsp::wavetable::N],
            cap_src: -1,
            cap_l: [0.0; BLOCK],
            cap_r: [0.0; BLOCK],
            bpm: 120.0,
            song_pos: 0.0,
            playing: false,
        }
    }

    pub fn add_device(&mut self, slot: usize, kind: DeviceKind) -> bool {
        if slot >= MAX_SLOTS {
            return false;
        }
        let mut s = match kind {
            DeviceKind::Basalt => Slot::Basalt(Basalt::new()),
            DeviceKind::Flint => Slot::Flint(Flint::new()),
            DeviceKind::Opal => Slot::Opal(Opal::new()),
            DeviceKind::Quartz => Slot::Quartz(Quartz::new()),
            DeviceKind::Garnet => {
                // the old device in this slot (if any) goes first: its memory is about to be reused
                self.slots[slot] = Slot::Empty;
                let (ptr, len) = *self.garnet_mem[slot].get_or_insert_with(|| {
                    let m = fx::line::take_mem(devices::garnet::MEM);
                    (m.as_mut_ptr(), m.len())
                });
                // Safety: the block belongs to this slot only, and the device that used it was just dropped.
                Slot::Garnet(Garnet::with_memory(unsafe { core::slice::from_raw_parts_mut(ptr, len) }))
            }
            DeviceKind::Geode => {
                self.slots[slot] = Slot::Empty;
                let fs = self.sample_rate;
                let (ptr, len) = *self.geode_mem[slot].get_or_insert_with(|| {
                    let m = fx::line::take_big(devices::geode::mem_size(fs));
                    (m.as_mut_ptr(), m.len())
                });
                // Safety: as for Garnet, the block is this slot's alone.
                Slot::Geode(Geode::with_memory(unsafe { core::slice::from_raw_parts_mut(ptr, len) }, fs))
            }
            DeviceKind::VaBeer => {
                self.slots[slot] = Slot::Empty;
                let fs = self.sample_rate;
                let (ptr, len) = *self.vabeer_mem[slot].get_or_insert_with(|| {
                    let m = fx::line::take_big(devices::vabeer::mem_size(fs));
                    (m.as_mut_ptr(), m.len())
                });
                // Safety: as for Geode, the block is this slot's alone.
                Slot::VaBeer(VaBeer::with_memory(unsafe { core::slice::from_raw_parts_mut(ptr, len) }, fs))
            }
            DeviceKind::Snap => {
                self.slots[slot] = Slot::Empty;
                let fs = self.sample_rate;
                let (ptr, len) = *self.snap_mem[slot].get_or_insert_with(|| {
                    let m = fx::line::take_big(devices::snap::mem_size(fs));
                    (m.as_mut_ptr(), m.len())
                });
                // Safety: as for Geode, the block is this slot's alone.
                Slot::Snap(Snap::with_memory(unsafe { core::slice::from_raw_parts_mut(ptr, len) }, fs))
            }
            DeviceKind::Vitriol => {
                self.slots[slot] = Slot::Empty;
                let fs = self.sample_rate;
                let (ptr, len) = *self.vitriol_mem[slot].get_or_insert_with(|| {
                    let m = fx::line::take_big(devices::vitriol::mem_size(fs));
                    (m.as_mut_ptr(), m.len())
                });
                // Safety: as for Geode, the block is this slot's alone.
                Slot::Vitriol(Vitriol::with_memory(unsafe { core::slice::from_raw_parts_mut(ptr, len) }, fs))
            }
            DeviceKind::Agate => {
                self.slots[slot] = Slot::Empty;
                let (ptr, len) = *self.agate_mem[slot].get_or_insert_with(|| {
                    let m = fx::line::take_big(devices::agate::mem_size());
                    (m.as_mut_ptr(), m.len())
                });
                if len < devices::agate::mem_size() {
                    return false; // no memory left
                }
                // Safety: as for Geode, the block is this slot's alone.
                Slot::Agate(Agate::with_memory(unsafe { core::slice::from_raw_parts_mut(ptr, len) }, self.sample_rate))
            }
        };
        if let Some(d) = s.device() {
            d.prepare(self.sample_rate);
        }
        self.slots[slot] = s;
        self.mixer.reset(slot);
        self.lowend.reset(slot);
        self.inserts[slot].reset();
        self.keys[slot].fill(0.0);
        true
    }

    pub fn remove_device(&mut self, slot: usize) {
        if slot < MAX_SLOTS {
            self.slots[slot] = Slot::Empty;
            self.inserts[slot].reset();
            self.keys[slot].fill(0.0);
        }
    }

    pub fn device(&mut self, slot: usize) -> Option<&mut dyn Device> {
        self.slots.get_mut(slot).and_then(|s| s.device())
    }

    /// Geode: where to write a tape of `frames` × `chans` (planar) for the device in `slot`, or null
    /// (not a Geode, too long, or no memory). Stops the old tape; call `sample_set` once it is written.
    pub fn sample_alloc(&mut self, slot: usize, frames: usize, chans: usize) -> *mut f32 {
        let fs = self.sample_rate;
        let Some(Slot::Geode(g)) = self.slots.get_mut(slot) else { return core::ptr::null_mut() };
        if g.capacity(2) == 0 {
            let (ptr, len) = *self.geode_bank[slot].get_or_insert_with(|| {
                let m = fx::line::take_big(devices::geode::bank_size(fs));
                (m.as_mut_ptr(), m.len())
            });
            // Safety: the tape block belongs to this slot; a new Geode here takes it over.
            g.attach_bank(unsafe { core::slice::from_raw_parts_mut(ptr, len) });
        }
        g.bank_ptr(frames, chans).unwrap_or(core::ptr::null_mut())
    }

    pub fn sample_set(&mut self, slot: usize, frames: usize, chans: usize) {
        if let Some(Slot::Geode(g)) = self.slots.get_mut(slot) {
            g.set_sample(frames, chans);
        }
    }

    pub fn device_ref(&self, slot: usize) -> Option<&dyn Device> {
        self.slots.get(slot).and_then(|s| s.device_ref())
    }

    /// Queue an event `frame` samples into the next render call. Later frames carry over.
    pub fn push(&mut self, e: Event) -> bool {
        self.queue.push(e)
    }

    fn apply(&mut self, e: &Event) {
        if let Some(d) = self.device(e.slot as usize) {
            match e.kind {
                Kind::NoteOn { note, vel } => d.note_on(note, vel),
                Kind::NoteOff { note } => d.note_off(note),
                Kind::Param { index, value } => d.set_param(index as usize, value),
                Kind::AllOff => d.all_notes_off(),
            }
        }
    }

    fn render_span(&mut self, from: usize, to: usize) {
        if from >= to {
            return;
        }
        // drum machines and sidechain sources first: the others listen to them
        let mut is_src = [false; MAX_SLOTS];
        let mut pads = [0u8; MAX_SLOTS];
        for src in self.inserts.iter().flat_map(|c| c.sources()) {
            let (slot, pad) = (src as usize % MAX_SLOTS, src as usize / MAX_SLOTS);
            if pad == 0 {
                is_src[slot] = true;
            } else if pad <= 8 {
                pads[slot] |= 1 << (pad - 1);
            }
        }
        for (s, mask) in self.slots.iter_mut().zip(pads) {
            if let Slot::Flint(f) = s {
                f.tap_mask = mask;
            }
        }
        // pass 0 drums, 1 the other sidechain sources, 2 the rest
        for pass in 0..3 {
            for i in 0..MAX_SLOTS {
                let drum = matches!(self.slots[i], Slot::Flint(_));
                if (if drum { 0 } else if is_src[i] { 1 } else { 2 }) != pass {
                    continue;
                }
                let (l, r) = (&mut self.tmp_l[from..to], &mut self.tmp_r[from..to]);
                let Some(d) = self.slots[i].device() else { continue };
                d.render(l, r);
                if self.own_src == i as i32 {
                    for (a, b) in l.iter().zip(r.iter()) {
                        self.own[self.own_pos] = 0.5 * (a + b);
                        self.own_pos = (self.own_pos + 1) % SCOPE_LEN;
                    }
                }
                // the band's low end follows what you hear: a muted kick or bass shapes nothing
                let heard = self.mixer.gain(i);
                if drum {
                    self.lowend.drum(i, heard, l, r, from);
                } else {
                    self.lowend.tonal(i, heard, l, r, from);
                }
                let (slots, keys) = (&self.slots, &self.keys);
                self.inserts[i].process(l, r, &|src| {
                    let (slot, pad) = (src as usize % MAX_SLOTS, src as usize / MAX_SLOTS);
                    match (&slots[slot], pad) {
                        _ if src < 0 => None,
                        (Slot::Flint(f), 1..=8) => Some(&f.taps[pad - 1][..to - from]),
                        (Slot::Empty, _) => None,
                        _ => Some(&keys[slot][from..to]),
                    }
                });
                if is_src[i] {
                    // before its fader: muted or soloed away, it still pumps
                    for (k, (a, b)) in self.keys[i][from..to].iter_mut().zip(l.iter().zip(r.iter())) {
                        *k = a.abs().max(b.abs());
                    }
                }
                self.mixer.strip(i, l, r, Some((&mut self.fx.sends, from)));
                if self.cap_src == i as i32 {
                    self.cap_l[from..to].copy_from_slice(l);
                    self.cap_r[from..to].copy_from_slice(r);
                }
                if self.probe_src == i as i32 {
                    for (a, b) in l.iter().zip(r.iter()) {
                        self.probe[self.probe_pos] = 0.5 * (a + b);
                        self.probe_pos = (self.probe_pos + 1) % PROBE_LEN;
                    }
                }
                for (o, x) in self.out_l[from..to].iter_mut().zip(l.iter()) {
                    *o += *x;
                }
                for (o, x) in self.out_r[from..to].iter_mut().zip(r.iter()) {
                    *o += *x;
                }
            }
            if pass == 0 {
                self.lowend.drums_done(from, to);
            }
        }
    }

    /// Renders `frames` (≤ 128) samples into `out_l`/`out_r`, applying queued events on time.
    pub fn render(&mut self, frames: usize) {
        let n = frames.min(BLOCK);
        self.out_l[..n].fill(0.0);
        self.out_r[..n].fill(0.0);
        self.cap_l.fill(0.0);
        self.cap_r.fill(0.0);
        self.lowend.begin(n);
        let (bpm, pos, playing) = (self.bpm, self.song_pos, self.playing);
        for s in self.slots.iter_mut() {
            if let Some(d) = s.device() {
                d.tempo(bpm, pos, playing);
            }
        }
        let mut pos = 0;
        let mut i = 0;
        while i < self.queue.len() {
            let e = self.queue.as_slice()[i];
            let at = e.frame as usize;
            if at >= n {
                break;
            }
            self.render_span(pos, at);
            pos = pos.max(at);
            self.apply(&e);
            i += 1;
        }
        self.render_span(pos, n);
        // Carry later events into the next block.
        self.carry.clear();
        for e in &self.queue.as_slice()[i..] {
            let mut e = *e;
            e.frame -= n as u32;
            self.carry.push(e);
        }
        core::mem::swap(&mut self.queue, &mut self.carry);

        let slots = &self.slots;
        self.lowend.end(n, |i| !matches!(slots[i], Slot::Empty | Slot::Flint(_)));
        self.fx.process(&mut self.out_l, &mut self.out_r, n);
        self.mixer.master(&mut self.out_l[..n], &mut self.out_r[..n]);
        self.glue.process(&mut self.out_l[..n], &mut self.out_r[..n]);
        self.mixer.meter_master(&self.out_l[..n], &self.out_r[..n]);
        if self.probe_src == PROBE_MASTER {
            for k in 0..n {
                self.probe[self.probe_pos] = 0.5 * (self.out_l[k] + self.out_r[k]);
                self.probe_pos = (self.probe_pos + 1) % PROBE_LEN;
            }
        } else if self.probe_src >= 0 && self.slots.get(self.probe_src as usize).map_or(true, |s| matches!(s, Slot::Empty)) {
            // the probed slot is empty: keep the picture moving (silence), not frozen
            for _ in 0..n {
                self.probe[self.probe_pos] = 0.0;
                self.probe_pos = (self.probe_pos + 1) % PROBE_LEN;
            }
        }
        for k in 0..n {
            self.scope[self.scope_pos] = 0.5 * (self.out_l[k] + self.out_r[k]);
            self.scope_pos = (self.scope_pos + 1) % SCOPE_LEN;
        }
    }
}

// ---------------------------------------------------------------------------------------------
// WebAssembly interface (C ABI). One rack per worklet instance.

static mut RACK: Option<Rack> = None;

fn rack() -> Option<&'static mut Rack> {
    unsafe { RACK.as_mut() }
}

#[no_mangle]
pub extern "C" fn fwm_init(sample_rate: f32) {
    unsafe {
        RACK = None;
        fx::line::reset_pool();
        RACK = Some(Rack::new(sample_rate));
    }
}

/// Returns 1 on success.
#[no_mangle]
pub extern "C" fn fwm_add_device(slot: u32, kind: u32) -> i32 {
    match (rack(), DeviceKind::from_index(kind)) {
        (Some(r), Some(k)) => r.add_device(slot as usize, k) as i32,
        _ => 0,
    }
}

#[no_mangle]
pub extern "C" fn fwm_remove_device(slot: u32) {
    if let Some(r) = rack() {
        r.remove_device(slot as usize);
    }
}

fn push(slot: u32, frame: u32, kind: Kind) -> i32 {
    match rack() {
        Some(r) => r.push(Event { frame, slot: slot as u8, kind }) as i32,
        None => 0,
    }
}

#[no_mangle]
pub extern "C" fn fwm_note_on(slot: u32, frame: u32, note: u32, vel: f32) -> i32 {
    push(slot, frame, Kind::NoteOn { note: note.min(127) as u8, vel })
}

#[no_mangle]
pub extern "C" fn fwm_note_off(slot: u32, frame: u32, note: u32) -> i32 {
    push(slot, frame, Kind::NoteOff { note: note.min(127) as u8 })
}

#[no_mangle]
pub extern "C" fn fwm_param(slot: u32, frame: u32, index: u32, value: f32) -> i32 {
    push(slot, frame, Kind::Param { index: index as u16, value })
}

#[no_mangle]
pub extern "C" fn fwm_all_off(slot: u32) -> i32 {
    push(slot, 0, Kind::AllOff)
}

/// 0 = ok, -1 = no such route slot or device, -2 = not allowed (self-modulation or enum target).
#[no_mangle]
pub extern "C" fn fwm_set_route(slot: u32, route: u32, src: u32, target: u32, depth: f32) -> i32 {
    let (Some(r), Some(s)) = (rack(), ModSource::from_index(src)) else { return -1 };
    match r.device(slot as usize) {
        Some(d) => match d.set_route(route as usize, s, target as usize, depth) {
            Ok(()) => 0,
            Err(RouteError::NoSlot) => -1,
            Err(RouteError::NotAllowed) => -2,
        },
        None => -1,
    }
}

#[no_mangle]
pub extern "C" fn fwm_clear_route(slot: u32, route: u32) {
    if let Some(d) = rack().and_then(|r| r.device(slot as usize)) {
        d.clear_route(route as usize);
    }
}

#[no_mangle]
pub extern "C" fn fwm_render(frames: u32) {
    if let Some(r) = rack() {
        r.render(frames as usize);
    }
}

#[no_mangle]
pub extern "C" fn fwm_out_l() -> *const f32 {
    rack().map_or(core::ptr::null(), |r| r.out_l.as_ptr())
}

#[no_mangle]
pub extern "C" fn fwm_out_r() -> *const f32 {
    rack().map_or(core::ptr::null(), |r| r.out_r.as_ptr())
}

#[no_mangle]
pub extern "C" fn fwm_scope() -> *const f32 {
    rack().map_or(core::ptr::null(), |r| r.scope.as_ptr())
}

#[no_mangle]
pub extern "C" fn fwm_scope_pos() -> u32 {
    rack().map_or(0, |r| r.scope_pos as u32)
}

#[no_mangle]
pub extern "C" fn fwm_scope_len() -> u32 {
    SCOPE_LEN as u32
}

/// Pointer to the device's modulated parameter values (`fwm_param_count` floats).
#[no_mangle]
pub extern "C" fn fwm_effective(slot: u32) -> *const f32 {
    rack()
        .and_then(|r| r.device_ref(slot as usize))
        .map_or(core::ptr::null(), |d| d.effective().as_ptr())
}

#[no_mangle]
pub extern "C" fn fwm_param_count(slot: u32) -> u32 {
    rack().and_then(|r| r.device_ref(slot as usize)).map_or(0, |d| d.param_count() as u32)
}

#[no_mangle]
pub extern "C" fn fwm_mod_source(slot: u32, src: u32) -> f32 {
    match (rack().and_then(|r| r.device_ref(slot as usize)), ModSource::from_index(src)) {
        (Some(d), Some(s)) => d.mod_source_value(s),
        _ => 0.0,
    }
}

// ---- mixer ----

/// A strip setting: param 0 level (0..1, 0.8 = 0 dB), 1 pan (-1..1), 2 mute (0/1), 3 send A, 4 send B.
#[no_mangle]
pub extern "C" fn fwm_mix(slot: u32, param: u32, value: f32) {
    if let Some(r) = rack() {
        r.mixer.set(slot as usize, param, value);
    }
}

/// A master setting: param 0 level (0..1, 0.8 = 0 dB), 1 the clipper and limiter, 2 the band's low end
/// (kick ducking, one bass owning the lows, mono under 120 Hz); both 1 on (the default), 0 off.
/// 3 the clipper on/off, 4 dB into it (0..12), 5 the limiter on/off, 6 its ceiling in dBTP (-24..-1).
#[no_mangle]
pub extern "C" fn fwm_master(param: u32, value: f32) {
    if let Some(r) = rack() {
        if param == mixer::MASTER_GLUE {
            r.glue.on = value >= 0.5;
        }
        match param {
            3 => r.glue.clip = value >= 0.5,
            4 => r.glue.set_drive(value),
            5 => r.glue.limit = value >= 0.5,
            6 => r.glue.set_ceiling(value),
            _ => {}
        }
        if param == mixer::MASTER_LOWEND {
            r.lowend.on = value >= 0.5;
            r.glue.mono_low = value >= 0.5;
        }
        r.mixer.set_master(param, value);
    }
}

/// Peak levels since the last call, `(MAX_SLOTS + 1) * 2` floats: [slot0 L, slot0 R, …, master L, master R],
/// then what the clipper and the limiter left of the loudest peak since then (1 = they did nothing).
#[no_mangle]
pub extern "C" fn fwm_meters() -> *const f32 {
    match rack() {
        Some(r) => {
            r.mixer.take_meters(&mut r.meters);
            let n = (MAX_SLOTS + 1) * 2;
            r.meters[n] = core::mem::replace(&mut r.glue.min_clip, 1.0);
            r.meters[n + 1] = core::mem::replace(&mut r.glue.min_gain, 1.0);
            r.meters.as_ptr()
        }
        None => core::ptr::null(),
    }
}

#[no_mangle]
pub extern "C" fn fwm_meters_len() -> u32 {
    ((MAX_SLOTS + 1) * 2 + 2) as u32
}

// ---- master effects ----

/// An effect setting (see `fx::param`: 0–4 Reverb, 10–15 Delay, 20–28 Lo-fi, 30–33 Filter).
#[no_mangle]
pub extern "C" fn fwm_fx(param: u32, value: f32) {
    if let Some(r) = rack() {
        r.fx.set(param, value);
    }
}

/// The master chain's order, one byte each from the low end of `a` then `b`: 0 Reverb, 1 Delay, 2 Lo-fi, 3 Filter,
/// 16 + n an added effect in cell n, 255 none.
#[no_mangle]
pub extern "C" fn fwm_fx_chain(a: u32, b: u32) {
    if let Some(r) = rack() {
        r.fx.set_chain(&order_bytes(a, b));
    }
}

fn order_bytes(a: u32, b: u32) -> [u8; 8] {
    let (a, b) = (a.to_le_bytes(), b.to_le_bytes());
    [a[0], a[1], a[2], a[3], b[0], b[1], b[2], b[3]]
}

// ---- added effects (fx/insert.rs): on an instrument (its slot) or on Master (slot 16) ----

fn cells(slot: u32) -> Option<&'static mut fx::insert::Cells> {
    let r = rack()?;
    if slot as usize == MAX_SLOTS {
        return Some(&mut r.fx.added);
    }
    r.inserts.get_mut(slot as usize).map(|c| &mut c.cells)
}

/// Put an effect (`insert::SIDECHAIN`…) in one of a chain's 8 cells. It is off until its param 0 is 1.
#[no_mangle]
pub extern "C" fn fwm_ins(slot: u32, cell: u32, kind: u32) {
    if let Some(c) = cells(slot) {
        c.make(cell as usize, kind);
    }
}

/// A setting of an added effect (see `insert::param`).
#[no_mangle]
pub extern "C" fn fwm_ins_param(slot: u32, cell: u32, param: u32, value: f32) {
    if let Some(c) = cells(slot) {
        c.set(cell as usize, param, value);
    }
}

/// The order of an instrument's chain: cell numbers, packed like `fwm_fx_chain`.
#[no_mangle]
pub extern "C" fn fwm_ins_order(slot: u32, a: u32, b: u32) {
    if let Some(c) = rack().and_then(|r| r.inserts.get_mut(slot as usize)) {
        c.order.set(&order_bytes(a, b));
    }
}

/// What the sidechains and compressors of a chain (a slot, 16 = Master) heard and did since the last
/// call: 16 floats, [level, lowest gain] per step of the chain.
#[no_mangle]
pub extern "C" fn fwm_ins_seen(slot: u32) -> *const f32 {
    let Some(r) = rack() else { return core::ptr::null() };
    match r.inserts.get_mut(slot as usize) {
        Some(c) => c.take_seen(&mut r.seen),
        None => r.fx.take_seen(&mut r.seen), // 16: Master
    }
    r.seen.as_ptr()
}

// ---- scope probe ----

/// What the Scope panel watches: -2 off, -1 the master (after effects), 0.. a slot (after its fader).
#[no_mangle]
pub extern "C" fn fwm_probe(src: i32) {
    if let Some(r) = rack() {
        if r.probe_src != src {
            r.probe.fill(0.0);
        }
        r.probe_src = src;
    }
}

#[no_mangle]
pub extern "C" fn fwm_probe_ptr() -> *const f32 {
    rack().map_or(core::ptr::null(), |r| r.probe.as_ptr())
}

#[no_mangle]
pub extern "C" fn fwm_probe_pos() -> u32 {
    rack().map_or(0, |r| r.probe_pos as u32)
}

#[no_mangle]
pub extern "C" fn fwm_probe_len() -> u32 {
    PROBE_LEN as u32
}

/// Whose own sound the little scope on an instrument's panel shows: a slot, or -1 for none.
#[no_mangle]
pub extern "C" fn fwm_own(slot: i32) {
    if let Some(r) = rack() {
        if r.own_src != slot {
            r.own.fill(0.0);
        }
        r.own_src = slot;
    }
}

/// `fwm_scope_len` samples, a ring written at `fwm_own_pos`.
#[no_mangle]
pub extern "C" fn fwm_own_ptr() -> *const f32 {
    rack().map_or(core::ptr::null(), |r| r.own.as_ptr())
}

#[no_mangle]
pub extern "C" fn fwm_own_pos() -> u32 {
    rack().map_or(0, |r| r.own_pos as u32)
}

// ---- tempo, device pictures and commands ----

/// The song's tempo and place for the next block: `pos` in steps into the playing song row (or since Play).
#[no_mangle]
pub extern "C" fn fwm_tempo(bpm: f32, pos: f64, playing: u32) {
    if let Some(r) = rack() {
        r.bpm = bpm;
        r.song_pos = pos;
        r.playing = playing != 0;
    }
}

/// A device's numbers for its panel's pictures (`fwm_viz_len` floats; Geode: see `devices::geode::Geode::viz`).
#[no_mangle]
pub extern "C" fn fwm_viz(slot: u32) -> *const f32 {
    rack().and_then(|r| r.device(slot as usize)).map_or(core::ptr::null(), |d| d.viz().as_ptr())
}

#[no_mangle]
pub extern "C" fn fwm_viz_len(slot: u32) -> u32 {
    rack().and_then(|r| r.device_ref(slot as usize)).map_or(0, |d| d.viz_len() as u32)
}

/// A device action that is not a param (Geode: 1 play the tape (value 1) / stop (0), 2 seek, 3 clear the tape).
#[no_mangle]
pub extern "C" fn fwm_command(slot: u32, cmd: u32, value: f32) {
    if let Some(d) = rack().and_then(|r| r.device(slot as usize)) {
        d.command(cmd, value);
    }
}

// ---- drawn waves (Agate) ----

/// Where to write one cycle (`fwm_wave_len` points) before `fwm_wave_set`.
#[no_mangle]
pub extern "C" fn fwm_wave_ptr() -> *mut f32 {
    rack().map_or(core::ptr::null_mut(), |r| r.wave_in.as_mut_ptr())
}

#[no_mangle]
pub extern "C" fn fwm_wave_len() -> u32 {
    dsp::wavetable::N as u32
}

/// The cycle at `fwm_wave_ptr` is layer `layer` of a device's wavetable `table`.
#[no_mangle]
pub extern "C" fn fwm_wave_set(slot: u32, table: u32, layer: u32) {
    if let Some(r) = rack() {
        let w = r.wave_in;
        if let Some(d) = r.device(slot as usize) {
            d.set_wave(table as usize, layer as usize, &w);
        }
    }
}

/// How many layers a wavetable has.
#[no_mangle]
pub extern "C" fn fwm_wave_layers(slot: u32, table: u32, n: u32) {
    if let Some(d) = rack().and_then(|r| r.device(slot as usize)) {
        d.set_layers(table as usize, n as usize);
    }
}

// ---- Geode's tape ----

/// Where to write a tape for the Geode in `slot`: `frames` per channel, `chans` 1 or 2, planar (left, then right).
/// Null when it does not fit. The memory may grow: make new views of it after this call.
#[no_mangle]
pub extern "C" fn fwm_sample_alloc(slot: u32, frames: u32, chans: u32) -> *mut f32 {
    rack().map_or(core::ptr::null_mut(), |r| r.sample_alloc(slot as usize, frames as usize, chans as usize))
}

/// The tape written after `fwm_sample_alloc` is complete: the Geode plays it from now on.
#[no_mangle]
pub extern "C" fn fwm_sample_set(slot: u32, frames: u32, chans: u32) {
    if let Some(r) = rack() {
        r.sample_set(slot as usize, frames as usize, chans as usize);
    }
}

// ---- recording tap ----

/// Copy a slot's sound (after its fader) into the capture buffers every block; -1 = stop.
#[no_mangle]
pub extern "C" fn fwm_capture(src: i32) {
    if let Some(r) = rack() {
        r.cap_src = src;
    }
}

#[no_mangle]
pub extern "C" fn fwm_cap_l() -> *const f32 {
    rack().map_or(core::ptr::null(), |r| r.cap_l.as_ptr())
}

#[no_mangle]
pub extern "C" fn fwm_cap_r() -> *const f32 {
    rack().map_or(core::ptr::null(), |r| r.cap_r.as_ptr())
}

/// Which slot owns the low end right now (`lowend::LowEnd`): its number, or -1 (none, or the low end is off).
#[no_mangle]
pub extern "C" fn fwm_lowend_owner() -> i32 {
    rack().and_then(|r| r.lowend.owner).map_or(-1, |o| o as i32)
}

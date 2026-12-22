//! Sidechain ducking, set on each mixer strip: "duck under" another instrument, by an amount. When the source
//! plays (heard before its fader: its level, mute or someone's solo don't change the pump, and a muted "ghost"
//! kick still drives it), this strip's sound dips, before its own fader and sends, and swells back as the source
//! fades: the classic pump under a kick.
//!
//! Key: a peak follower of the source (attack 0.5 ms, release 180 ms: the release is the pump's shape).
//! Gain: down by amount × 24 dB × how far the key is over a threshold, in dB (none under −30 dBFS, all from
//! −12 dBFS), like a sidechain compressor's knee: a soft hit ducks less, a decaying tail soon stops counting.
//! Sources render before the strips that listen to them (lib.rs); a source that renders later in the same block
//! (two strips ducking under each other) is heard with its last level, 128 samples late at most.

use crate::{mixer::DUCK_MAX_DB, BLOCK, MAX_SLOTS};

/// Where the duck starts and where it reaches the full amount (dBFS of the key).
const FROM_DB: f32 = -30.0;
const FULL_DB: f32 = -12.0;

pub struct Ducker {
    key: [[f32; BLOCK]; MAX_SLOTS],
    env: [f32; MAX_SLOTS],
    done: [bool; MAX_SLOTS],
    gain: [f32; MAX_SLOTS],
    att: f32,
    rel: f32,
    g_att: f32,
    /// Deepest duck per strip since the meters were last read (dB, for tests and a meter).
    pub gr_db: [f32; MAX_SLOTS],
}

impl Ducker {
    pub fn new(fs: f32) -> Ducker {
        let c = |s: f32| 1.0 - libm::expf(-1.0 / (s * fs));
        Ducker { key: [[0.0; BLOCK]; MAX_SLOTS], env: [0.0; MAX_SLOTS], done: [false; MAX_SLOTS], gain: [1.0; MAX_SLOTS], att: c(0.0005), rel: c(0.18), g_att: c(0.0005), gr_db: [0.0; MAX_SLOTS] }
    }

    pub fn reset(&mut self, slot: usize) {
        if slot < MAX_SLOTS {
            self.env[slot] = 0.0;
            self.gain[slot] = 1.0;
            self.gr_db[slot] = 0.0;
        }
    }

    /// A new span: nothing heard yet.
    pub fn begin(&mut self) {
        self.done = [false; MAX_SLOTS];
    }

    /// A source's sound for the span starting at `from` (before its fader).
    pub fn listen(&mut self, slot: usize, l: &[f32], r: &[f32], from: usize) {
        let mut e = self.env[slot];
        for (k, (a, b)) in l.iter().zip(r.iter()).enumerate() {
            let x = a.abs().max(b.abs());
            e += (x - e) * if x > e { self.att } else { self.rel };
            if e < 1e-9 {
                e = 0.0;
            }
            self.key[slot][from + k] = e;
        }
        self.env[slot] = e;
        self.done[slot] = true;
    }

    /// Duck `slot` under `src` by `amt` (0..1), in place.
    pub fn apply(&mut self, slot: usize, src: usize, amt: f32, l: &mut [f32], r: &mut [f32], from: usize) {
        if src >= MAX_SLOTS {
            return;
        }
        let depth = amt.clamp(0.0, 1.0) * DUCK_MAX_DB;
        let mut g = self.gain[slot];
        let mut deepest = self.gr_db[slot];
        for (k, (a, b)) in l.iter_mut().zip(r.iter_mut()).enumerate() {
            let e = if self.done[src] { self.key[src][from + k] } else { self.env[src] };
            let gr = if e > 0.0316 { depth * ((20.0 * libm::log10f(e) - FROM_DB) / (FULL_DB - FROM_DB)).min(1.0) } else { 0.0 };
            let t = libm::powf(10.0, -gr / 20.0);
            // falls as fast as the key rises; rises with the key's own release (no second lag)
            g = if t < g { g + (t - g) * self.g_att } else { t };
            deepest = deepest.max(gr);
            *a *= g;
            *b *= g;
        }
        self.gain[slot] = g;
        self.gr_db[slot] = deepest;
    }
}

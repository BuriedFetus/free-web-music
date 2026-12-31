//! An LFO that runs free or in time with the song (SNAP's crickets, Vitriol's flies).

use super::rng::Rng;
use super::{clamp01, sinf, TAU};

/// Lengths in 16th notes, as the choices list them: 4 bars, 2 bars, 1 bar, 1/2, 1/4, 1/8, 1/8 T, 1/16.
pub const LENGTHS: [f64; 8] = [64.0, 32.0, 16.0, 8.0, 4.0, 2.0, 4.0 / 3.0, 1.0];

/// Note lengths an envelope's time (or a synced LFO's cycle) can take, short to long, in beats: 1/64 … 1 bar … 16 bars.
pub const SYNC_BEATS: [f32; 11] = [1.0 / 16.0, 0.125, 0.25, 0.5, 1.0, 2.0, 4.0, 8.0, 16.0, 32.0, 64.0];
/// A synced time (Env box): its normalised setting picks one of the 11 choices across the handle's travel.
#[inline]
pub fn sync_index(v: f32) -> usize {
    libm::roundf(clamp01(v) * 10.0) as usize
}

#[derive(Clone, Copy)]
pub struct SongLfo {
    ph: f32,
    held: f32,
}
/// How it is set, and where the song is.
#[derive(Clone, Copy)]
pub struct SongLfoSet {
    /// Sine, triangle, falling saw, square, random steps.
    pub wave: usize,
    pub hz: f32,
    pub in_time: bool,
    pub length: usize,
    pub each_note: bool,
    pub bpm: f32,
    pub pos: f64,
    pub playing: bool,
}
impl SongLfo {
    pub const fn new() -> SongLfo {
        SongLfo { ph: 0.0, held: 0.0 }
    }
    /// Where in its cycle it is, 0..1.
    pub fn phase(&self) -> f32 {
        self.ph
    }
    /// A new note starts it again (when it is set to).
    pub fn restart(&mut self, rng: &mut Rng) {
        self.ph = 0.0;
        self.held = rng.bipolar();
    }
    /// `n` samples on: its value, -1..1.
    pub fn advance(&mut self, s: &SongLfoSet, n: usize, fs: f32, rng: &mut Rng) -> f32 {
        let len = LENGTHS[s.length.min(LENGTHS.len() - 1)];
        let was = self.ph;
        self.ph = if s.in_time && s.playing && !s.each_note {
            let x = s.pos / len;
            (x - libm::floor(x)) as f32
        } else {
            let hz = if s.in_time { s.bpm / 15.0 / len as f32 } else { s.hz };
            (was + hz * n as f32 / fs) % 1.0
        };
        if self.ph < was {
            self.held = rng.bipolar();
        }
        let ph = self.ph;
        match s.wave {
            0 => sinf(TAU * ph),
            1 => 4.0 * ((ph + 0.25) % 1.0 - 0.5).abs() - 1.0,
            2 => 1.0 - 2.0 * ph,
            3 => if ph < 0.5 { 1.0 } else { -1.0 },
            _ => self.held,
        }
    }
}

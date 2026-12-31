//! Drawn wavetables: up to eight layers, each kept as one band-limited copy per octave, so a wave someone drew does
//! not alias however high it is played. A layer that changes is worked out a little at a time (never a long block)
//! and fades in, so drawing while it plays does not click.

use super::{sinf, TAU};

/// Points of one cycle.
pub const N: usize = 1024;
pub const LAYERS: usize = 8;
/// Copies of a layer: harmonics up to 512, 256, … 1.
pub const MIPS: usize = 10;
/// Samples a changed layer takes to fade in (about 10 ms).
const FADE: f32 = 480.0;

/// Floats a table needs: what sounds, where it goes, the drawn waves, and the workspace.
pub const SIZE: usize = 2 * LAYERS * MIPS * N + LAYERS * N + 4 * N + N / 2;

/// In place; `inverse` leaves the 1/N to the caller's scale.
fn fft(re: &mut [f32], im: &mut [f32], tw: &[f32], inverse: bool) {
    let mut j = 0;
    for i in 1..N {
        let mut bit = N >> 1;
        while j & bit != 0 {
            j ^= bit;
            bit >>= 1;
        }
        j |= bit;
        if i < j {
            re.swap(i, j);
            im.swap(i, j);
        }
    }
    let sign = if inverse { 1.0 } else { -1.0 };
    let mut len = 2;
    while len <= N {
        let (half, step) = (len / 2, N / len);
        for s in (0..N).step_by(len) {
            for k in 0..half {
                // tw holds a half turn of a sine; the cosine is the same table a quarter turn on
                let a = k * step;
                let wi = sign * tw[a];
                let wr = if a <= N / 4 { tw[N / 4 - a] } else { -tw[a - N / 4] };
                let (p, q) = (s + k, s + k + half);
                let (x, y) = (re[q] * wr - im[q] * wi, re[q] * wi + im[q] * wr);
                re[q] = re[p] - x;
                im[q] = im[p] - y;
                re[p] += x;
                im[p] += y;
            }
        }
        len *= 2;
    }
}

pub struct Wavetable {
    /// [layer][mip][point]
    now: &'static mut [f32],
    next: &'static mut [f32],
    raw: &'static mut [f32],
    /// The spectrum of the layer being worked out (re, im), and a workspace (re, im).
    sp: &'static mut [f32],
    tw: &'static mut [f32],
    pub layers: usize,
    dirty: u8,
    /// The layer being worked out and its next copy.
    busy: Option<(usize, usize)>,
    gain: f32,
    /// How far a changed layer is faded in, at the start and the end of these samples.
    pub fade: [Option<(f32, f32)>; LAYERS],
    pub fading: bool,
}

impl Wavetable {
    /// `mem`: `SIZE` floats of its own.
    pub fn new(mem: &'static mut [f32]) -> Wavetable {
        let (now, m) = mem.split_at_mut(LAYERS * MIPS * N);
        let (next, m) = m.split_at_mut(LAYERS * MIPS * N);
        let (raw, m) = m.split_at_mut(LAYERS * N);
        let (sp, m) = m.split_at_mut(4 * N);
        let tw = &mut m[..N / 2];
        for (i, t) in tw.iter_mut().enumerate() {
            *t = sinf(TAU * i as f32 / N as f32);
        }
        now.fill(0.0);
        next.fill(0.0);
        raw.fill(0.0);
        Wavetable { now, next, raw, sp, tw, layers: 1, dirty: 0, busy: None, gain: 1.0, fade: [None; LAYERS], fading: false }
    }

    /// A layer was drawn: one cycle of `N` points.
    pub fn set(&mut self, layer: usize, wave: &[f32]) {
        if layer >= LAYERS || wave.len() < N {
            return;
        }
        for (d, s) in self.raw[layer * N..][..N].iter_mut().zip(wave) {
            *d = if s.is_finite() { s.clamp(-1.0, 1.0) } else { 0.0 };
        }
        self.dirty |= 1 << layer;
        if matches!(self.busy, Some((l, _)) if l == layer) {
            self.busy = None; // start again with the new one
        }
    }

    /// One piece of work: at most one FFT. True while there is more.
    fn step(&mut self) -> bool {
        let (sr, rest) = self.sp.split_at_mut(N);
        let (si, rest) = rest.split_at_mut(N);
        let (re, im) = rest.split_at_mut(N);
        match self.busy {
            None => {
                // a layer still fading waits: its new copies are being heard
                let Some(l) = (0..LAYERS).find(|&l| self.dirty & (1 << l) != 0 && self.fade[l].is_none()) else { return false };
                self.dirty &= !(1 << l);
                sr.copy_from_slice(&self.raw[l * N..][..N]);
                si.fill(0.0);
                fft(sr, si, self.tw, false);
                // every layer about as loud as the others, whatever was drawn (a nearly empty one stays quiet)
                let e: f32 = (1..N).map(|k| sr[k] * sr[k] + si[k] * si[k]).sum();
                self.gain = 0.32 / (libm::sqrtf(e) / N as f32).max(0.02);
                self.busy = Some((l, 0));
            }
            Some((l, m)) => {
                let top = (N / 2) >> m; // harmonics up to here (never the very last: it has no sine)
                re.fill(0.0);
                im.fill(0.0);
                for k in 1..=top.min(N / 2 - 1) {
                    (re[k], im[k]) = (sr[k], si[k]);
                    (re[N - k], im[N - k]) = (sr[N - k], si[N - k]);
                }
                fft(re, im, self.tw, true);
                for (d, s) in self.next[(l * MIPS + m) * N..][..N].iter_mut().zip(re.iter()) {
                    *d = s * self.gain / N as f32;
                }
                if m + 1 == MIPS {
                    self.fade[l] = Some((0.0, 0.0));
                    self.busy = None;
                } else {
                    self.busy = Some((l, m + 1));
                }
            }
        }
        true
    }

    /// Every block: a little work.
    pub fn tend(&mut self) {
        for _ in 0..4 {
            if !self.step() {
                break;
            }
        }
    }
    /// The next `n` samples: a layer that was drawn again fades from its old wave to the new one (`fade`).
    /// `quiet`: nothing sounds, so it can go there at once.
    pub fn advance(&mut self, n: usize, quiet: bool) {
        self.fading = false;
        for l in 0..LAYERS {
            let Some((_, was)) = self.fade[l] else { continue };
            if was >= 1.0 || quiet {
                let o = l * MIPS * N;
                self.now[o..][..MIPS * N].copy_from_slice(&self.next[o..][..MIPS * N]);
                self.fade[l] = None;
            } else {
                self.fade[l] = Some((was, (was + n as f32 / FADE).min(1.0)));
                self.fading = true;
            }
        }
    }

    /// All of it, now (not on the audio thread: tests, and the default sound of a new instrument).
    pub fn finish(&mut self) {
        while self.step() || self.fade.iter().any(|f| f.is_some()) {
            self.advance(1, true);
        }
    }

    /// Which copy to play for a pitch (cycles a sample, times what a warp stretches it).
    #[inline]
    pub fn mip(cycles: f32) -> usize {
        // the highest harmonic stays under 0.47 of the sample rate
        let x = cycles * (N / 2) as f32 / 0.47;
        if x <= 1.0 {
            0
        } else {
            (libm::ceilf(libm::log2f(x)) as usize).min(MIPS - 1)
        }
    }

    #[inline]
    pub fn cycle(&self, layer: usize, mip: usize) -> &[f32; N] {
        let o = (layer.min(LAYERS - 1) * MIPS + mip.min(MIPS - 1)) * N;
        self.now[o..o + N].try_into().unwrap()
    }
    /// The same copy of the wave that fades in.
    #[inline]
    pub fn coming(&self, layer: usize, mip: usize) -> &[f32; N] {
        let o = (layer.min(LAYERS - 1) * MIPS + mip.min(MIPS - 1)) * N;
        self.next[o..o + N].try_into().unwrap()
    }
}

/// A point of a cycle, `ph` 0..1, linear in between.
#[inline(always)]
pub fn read(w: &[f32; N], j: usize, f: f32) -> f32 {
    let (a, b) = (w[j & (N - 1)], w[(j + 1) & (N - 1)]);
    a + (b - a) * f
}

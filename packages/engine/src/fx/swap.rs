//! Changing an effect's style without a click: its sound dips to nothing, the style changes, it comes back (~12 ms).

pub struct Swap {
    pub now: u8,
    next: u8,
    gain: f32,
    step: f32,
    wait: usize,
    hold: usize,
    used: bool,
}

impl Swap {
    pub fn new(fs: f32) -> Swap {
        Swap { now: 0, next: 0, gain: 1.0, step: 1.0 / (0.004 * fs), wait: 0, hold: (0.003 * fs) as usize, used: false }
    }
    /// Ask for a style: at once while nothing has sounded yet.
    pub fn set(&mut self, style: u8) {
        self.next = style;
        if !self.used {
            self.now = style;
        }
    }
    /// Nothing sounds: be there already.
    pub fn settle(&mut self) {
        (self.now, self.gain, self.wait) = (self.next, 1.0, 0);
    }
    /// The gain for this sample, and whether the style changed just now.
    #[inline(always)]
    pub fn tick(&mut self) -> (f32, bool) {
        self.used = true;
        if self.now == self.next && self.gain >= 1.0 {
            return (1.0, false);
        }
        if self.wait > 0 {
            self.wait -= 1;
            return (0.0, false);
        }
        if self.now != self.next {
            self.gain -= self.step;
            if self.gain <= 0.0 {
                (self.now, self.gain, self.wait) = (self.next, 0.0, self.hold);
                return (0.0, true);
            }
        } else {
            self.gain = (self.gain + self.step).min(1.0);
        }
        (self.gain, false)
    }
}

/// Dry and wet for a Mix of 0..1, as loud everywhere: the effect comes up under the sound to the middle, then the sound
/// goes away.
#[inline(always)]
pub fn blend(m: f32) -> (f32, f32) {
    let (a, b) = ((2.0 - 2.0 * m).min(1.0), (2.0 * m).min(1.0));
    let n = 1.0 / libm::sqrtf(a * a + b * b);
    (a * n, b * n)
}

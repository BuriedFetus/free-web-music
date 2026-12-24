// The band's low end: the kick ducks the bass's low band, the bass owns the lows (the pad gives way),
// and with nothing to fix (or switched off) the sound is untouched.
use fwm_engine::lowend::LowEnd;

const SR: f32 = 48000.0;
const N: usize = 128;

fn sine(f: f32, a: f32, i: usize) -> f32 {
    a * (std::f32::consts::TAU * f * i as f32 / SR).sin()
}
/// A kick every half second: a 55 Hz thump, 120 ms long.
fn kick(i: usize) -> f32 {
    let t = (i % (SR as usize / 2)) as f32 / SR;
    if t < 0.12 { 0.8 * (-t * 25.0).exp() * (std::f32::consts::TAU * 55.0 * t).sin() } else { 0.0 }
}

struct Run {
    duck_max: f32,
    pad_cut: f32,
    owner: Option<usize>,
    bass_rms_in: f32,
    bass_rms_out: f32,
}

/// Slots: 0 drums, 1 bass (A1 sine), 2 pad (a chord with some low body).
fn run(le: &mut LowEnd, blocks: usize, with_kick: bool) -> Run {
    let mut r = Run { duck_max: 0.0, pad_cut: 0.0, owner: None, bass_rms_in: 0.0, bass_rms_out: 0.0 };
    for b in 0..blocks {
        let base = b * N;
        le.begin(N);
        let d: Vec<f32> = (0..N).map(|k| if with_kick { kick(base + k) } else { 0.0 }).collect();
        le.drum(0, 1.0, &d, &d, 0);
        le.drums_done(0, N);
        let mut bl: Vec<f32> = (0..N).map(|k| sine(55.0, 0.5, base + k)).collect();
        let mut br = bl.clone();
        let src = bl.clone();
        le.tonal(1, 1.0, &mut bl, &mut br, 0);
        let mut pl: Vec<f32> = (0..N).map(|k| sine(130.8, 0.15, base + k) + sine(261.6, 0.2, base + k) + sine(329.6, 0.2, base + k)).collect();
        let mut pr = pl.clone();
        le.tonal(2, 1.0, &mut pl, &mut pr, 0);
        le.end(N, |i| i == 1 || i == 2);
        if b > blocks / 2 {
            r.duck_max = r.duck_max.max(le.lane(1).0);
            r.pad_cut = r.pad_cut.max(le.lane(2).1);
            r.bass_rms_in += src.iter().map(|x| x * x).sum::<f32>();
            r.bass_rms_out += bl.iter().map(|x| x * x).sum::<f32>();
        }
        r.owner = le.owner;
    }
    r
}

#[test]
fn the_kick_ducks_the_bass_and_the_bass_owns_the_lows() {
    let mut le = LowEnd::new(SR);
    let r = run(&mut le, 1500, true); // 4 s
    assert_eq!(r.owner, Some(1), "the bass owns the low end");
    assert!(r.duck_max > 3.0, "the kick ducks the bass: {:.1} dB", r.duck_max);
    assert!(r.pad_cut > 4.0, "the pad gives way: {:.1} dB", r.pad_cut);
    let lost = 10.0 * (r.bass_rms_in / r.bass_rms_out).log10();
    assert!(lost > 0.3 && lost < 3.0, "the bass dips under the kicks, not away: {lost:.2} dB on average");
}

#[test]
fn without_a_kick_the_bass_is_untouched() {
    let mut le = LowEnd::new(SR);
    let r = run(&mut le, 1500, false);
    assert!(r.duck_max == 0.0, "nothing to duck under: {}", r.duck_max);
    let lost = 10.0 * (r.bass_rms_in / r.bass_rms_out).log10();
    assert!(lost.abs() < 0.01, "the owner itself is not cut: {lost:.3} dB");
}

#[test]
fn off_changes_nothing() {
    let mut le = LowEnd::new(SR);
    le.on = false;
    let mut x: Vec<f32> = (0..N).map(|k| sine(55.0, 0.5, k)).collect();
    let src = x.clone();
    let mut y = x.clone();
    for _ in 0..100 {
        le.begin(N);
        le.drum(0, 1.0, &src, &src, 0);
        le.drums_done(0, N);
        x.copy_from_slice(&src);
        y.copy_from_slice(&src);
        le.tonal(1, 1.0, &mut x, &mut y, 0);
        le.end(N, |i| i == 1);
        assert_eq!(x, src);
    }
    assert_eq!(le.owner, None);
}

/// A held bass-heavy Basalt note (slot 1) and Flint's kick (slot 0) next to a pad (slot 2), in the whole rack.
/// Returns the pad's (deepest duck, final cut) in dB with the other two strips' level / mute set by `f`.
fn rack(f: impl Fn(&mut fwm_engine::Rack)) -> (f32, f32) {
    use fwm_engine::events::{Event, Kind};
    use fwm_engine::*;
    let mut r = Rack::new(SR);
    assert!(r.add_device(0, DeviceKind::Flint));
    assert!(r.add_device(1, DeviceKind::Basalt));
    assert!(r.add_device(2, DeviceKind::Opal));
    f(&mut r);
    r.push(Event { frame: 0, slot: 1, kind: Kind::NoteOn { note: 33, vel: 1.0 } });
    r.push(Event { frame: 0, slot: 2, kind: Kind::NoteOn { note: 48, vel: 0.9 } });
    let (mut duck, mut cut) = (0f32, 0f32);
    for b in 0..1500 {
        if b % 190 == 0 {
            r.push(Event { frame: 0, slot: 0, kind: Kind::NoteOn { note: 36, vel: 1.0 } });
        }
        r.render(N);
        if b > 750 {
            duck = duck.max(r.lowend.lane(2).0);
            cut = r.lowend.lane(2).1;
        }
    }
    (duck, cut)
}

#[test]
fn only_what_you_hear_shapes_the_low_end() {
    use fwm_engine::mixer::*;
    let (duck, cut) = rack(|_| {});
    assert!(duck > 1.0 && cut > 1.0, "heard: the kick ducks and the bass owns the lows: {duck:.1} / {cut:.1} dB");
    for (what, p, v) in [("muted", MIX_MUTE, 1.0), ("faded out", MIX_LEVEL, 0.0)] {
        let (duck, cut) = rack(|r| {
            r.mixer.set(0, p, v);
            r.mixer.set(1, p, v);
        });
        assert!(duck == 0.0 && cut == 0.0, "{what}: the pad is left alone: {duck:.1} / {cut:.1} dB");
    }
}

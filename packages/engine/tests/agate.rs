//! Agate tests: the scan, clean highs, the envelopes' times, the mixer, the links, and drawing while it plays.
//! `cargo test --release --test agate -- --nocapture` prints the numbers.

use fwm_engine::device::{Device, ModSource};
use fwm_engine::devices::agate::{p, Agate, DEFAULTS, IDS};
use fwm_engine::dsp::wavetable::N;
use fwm_engine::BLOCK;

const FS: f32 = 48_000.0;
const TAU: f32 = core::f32::consts::TAU;
const B: usize = p::OSC;

fn sine(u: f32) -> f32 {
    0.45 * (TAU * u).sin()
}
fn saw(u: f32) -> f32 {
    0.55 * (1.0 - 2.0 * u)
}
fn wave(f: impl Fn(f32) -> f32) -> Vec<f32> {
    (0..N).map(|i| f(i as f32 / N as f32)).collect()
}
/// One steady voice of A alone, wide open, with these layers.
fn plain(layers: &[fn(f32) -> f32], set: &[(usize, f32)]) -> Agate {
    let mut a = Agate::new(FS);
    a.prepare(FS);
    for o in [0, B] {
        for (i, v) in [(p::SCAN, 0.0), (p::PITCH, 0.5), (p::VOICES, 0.0), (p::DRIFT, 0.0), (p::CUT, 1.0), (p::RES, 0.0), (p::PAN, 0.5), (p::LEV, 0.75), (p::ATK, 0.0), (p::SUS, 1.0), (p::REL, 0.3)] {
            a.set_param(o + i, v);
        }
    }
    a.set_param(B + p::ON, 0.0);
    for t in 0..2 {
        a.set_layers(t, layers.len());
        for (l, f) in layers.iter().enumerate() {
            a.set_wave(t, l, &wave(f));
        }
    }
    a.finish_waves();
    for (i, v) in set {
        a.set_param(*i, *v);
    }
    a
}
fn render(a: &mut Agate, secs: f32) -> [Vec<f32>; 2] {
    let n = (secs * FS) as usize;
    let mut o = [vec![0.0; n], vec![0.0; n]];
    let [l, r] = &mut o;
    for (x, y) in l.chunks_mut(BLOCK).zip(r.chunks_mut(BLOCK)) {
        a.render(x, y);
    }
    assert!(o.iter().flatten().all(|x| x.is_finite() && x.abs() <= 1.0));
    o
}
fn rms(x: &[f32]) -> f32 {
    (x.iter().map(|v| v * v).sum::<f32>() / x.len().max(1) as f32).sqrt()
}
fn db(x: f32) -> f32 {
    20.0 * x.max(1e-9).log10()
}
/// How strong a frequency is (Hann window, the peak within 3 Hz).
fn tone(x: &[f32], hz: f32) -> f32 {
    let n = x.len() as f32;
    (-2..=2).map(|k| {
        let w = TAU * (hz + k as f32 * 1.5) / FS;
        let (mut c, mut s) = (0.0f64, 0.0f64);
        for (i, v) in x.iter().enumerate() {
            let h = (0.5 - 0.5 * (TAU * i as f32 / n).cos()) * v;
            c += (h * (w as f64 * i as f64).cos() as f32) as f64;
            s += (h * (w as f64 * i as f64).sin() as f32) as f64;
        }
        (4.0 * (c * c + s * s).sqrt() / n as f64) as f32
    }).fold(0.0, f32::max)
}
fn secs01(t: f32) -> f32 {
    (t / 0.001).ln() / 120_000f32.ln()
}

#[test]
fn matches_its_manifest() {
    let j = include_str!("../devices/agate.json");
    let params = &j[j.find("\"params\"").unwrap()..j.find("\"waves\": {").unwrap()];
    let ids: Vec<&str> = params.lines().filter_map(|l| l.trim().strip_prefix("\"id\": \"")).map(|l| l.trim_end_matches(['"', ','])).collect();
    assert_eq!(ids, IDS);
    let d: Vec<f32> = params.lines().filter_map(|l| l.trim().strip_prefix("\"default\": ")).map(|l| l.trim_end_matches(',').parse().unwrap()).collect();
    assert_eq!(d, DEFAULTS);
}

#[test]
fn scan_goes_from_the_first_layer_to_the_last() {
    let h2 = |scan: f32| {
        let mut a = plain(&[sine, saw], &[(p::SCAN, scan)]);
        a.note_on(57, 1.0);
        let o = render(&mut a, 0.7);
        db(tone(&o[0][9600..], 440.0) / tone(&o[0][9600..], 220.0))
    };
    let (a, b, c) = (h2(0.0), h2(0.5), h2(1.0));
    println!("2nd harmonic: {a:.0} / {b:.0} / {c:.0} dB");
    assert!(a < -60.0 && b > -20.0 && c > b + 2.0 && (c + 6.0).abs() < 1.0);
}

#[test]
fn a_high_saw_does_not_alias() {
    let mut worst = -200.0f32;
    for note in [84u8, 91, 96, 103] {
        let mut a = plain(&[saw], &[]);
        a.note_on(note, 1.0);
        let o = render(&mut a, 0.6);
        let (x, f0) = (&o[0][9600..], 440.0 * 2f32.powf((note as f32 - 69.0) / 12.0));
        let main = tone(x, f0);
        let mut f = 200.0;
        while f < 20_000.0 {
            if (f % f0).min(f0 - f % f0) > 60.0 {
                worst = worst.max(db(tone(x, f) / main));
            }
            f += 97.0;
        }
    }
    println!("aliasing: {worst:.0} dB");
    assert!(worst < -55.0);
}

#[test]
fn envelopes_keep_their_time_up_to_two_minutes() {
    let mut a = plain(&[sine], &[(p::ATK, secs01(2.0)), (p::REL, secs01(1.0))]);
    a.note_on(57, 1.0);
    let o = render(&mut a, 2.5);
    a.note_off(57);
    let t = render(&mut a, 1.2);
    let at = |x: &[f32], s: f32| rms(&x[((s - 0.03) * FS) as usize..((s + 0.03) * FS) as usize]);
    let top = at(&o[0], 2.3);
    println!("attack: {:.2} {:.2}, release: {:.0} dB", at(&o[0], 0.5) / top, at(&o[0], 1.0) / top, db(at(&t[0], 0.98) / top));
    assert!((at(&o[0], 0.5) / top - 0.25).abs() < 0.03 && (at(&o[0], 1.0) / top - 0.5).abs() < 0.03);
    assert!((db(at(&t[0], 0.98) / top) + 60.0).abs() < 4.0);
    // the longest: after 12 of its 120 seconds it is a tenth of the way
    let mut a = plain(&[sine], &[(p::ATK, 1.0)]);
    a.note_on(57, 1.0);
    let o = render(&mut a, 12.1);
    assert!((at(&o[0], 12.0) / top - 0.1).abs() < 0.01, "{}", at(&o[0], 12.0) / top);
}

#[test]
fn the_mixer_keeps_a_and_b_apart() {
    let mut a = plain(&[sine], &[(p::PAN, 0.0), (B + p::ON, 1.0), (B + p::PAN, 1.0), (B + p::PITCH, 0.75)]);
    a.note_on(57, 1.0);
    let o = render(&mut a, 0.6);
    assert!(db(tone(&o[0][9600..], 220.0) / tone(&o[0][9600..], 440.0)) > 40.0);
    assert!(db(tone(&o[1][9600..], 440.0) / tone(&o[1][9600..], 220.0)) > 40.0);
    let v = a.viz();
    println!("peaks {:?}", &v[..4]);
    assert!(v[0] > 0.05 && v[1] < 0.001 && v[2] < 0.001 && v[3] > 0.05);
    // the scopes: A about three waves, B about three of its own, C both
    let ups = |s: usize| v[13 + s * 160..13 + (s + 1) * 160].windows(2).filter(|w| w[0] < 0.0 && w[1] >= 0.0).count();
    assert!((2..=3).contains(&ups(0)) && (2..=3).contains(&ups(1)), "{} {}", ups(0), ups(1));
    assert!(v[13 + 320..].iter().any(|x| x.abs() > 0.05));
}

#[test]
fn both_in_the_middle_by_default() {
    assert_eq!((DEFAULTS[p::PAN], DEFAULTS[B + p::PAN]), (0.5, 0.5));
}

#[test]
fn every_link_moves_its_thing_and_only_those() {
    let mut a = plain(&[sine, saw], &[]);
    for t in 0..p::COUNT {
        let ok = a.set_route(0, ModSource::Env3, t, 0.5).is_ok();
        assert_eq!(ok, t < 2 * B && [p::SCAN, p::PITCH, p::WAMT, p::DETUNE, p::CUT, p::RES, p::LEV, p::PAN].contains(&(t % B)), "{}", IDS[t]);
        a.clear_route(0);
    }
    assert!(a.set_route(0, ModSource::Lfo, p::SCAN, 0.5).is_err());
    // the MOD ENV opens the filter
    let mut a = plain(&[saw], &[(p::CUT, 0.3), (p::MENV, secs01(1.0)), (p::MENV + 2, 1.0)]);
    a.set_route(0, ModSource::Env3, p::CUT, 0.6).unwrap();
    a.note_on(45, 1.0);
    let o = render(&mut a, 1.5);
    let up = db(tone(&o[0][57_600..], 2200.0) / tone(&o[0][2400..16_800], 2200.0));
    println!("MOD ENV on the cutoff: +{up:.0} dB at 2.2 kHz");
    assert!(up > 12.0);
    // an LFO on pitch: small depths are small
    let mut a = plain(&[sine], &[]);
    a.set_route(0, ModSource::Lfo1, p::PITCH, 0.35).unwrap();
    a.note_on(57, 1.0);
    let _ = render(&mut a, 0.2);
    assert!((a.effective()[p::PITCH] - 0.5).abs() < 1.05 / 48.0);
}

#[test]
fn each_warp_and_filter_changes_the_sound() {
    let spec = |set: &[(usize, f32)]| {
        let mut a = plain(&[saw], set);
        a.note_on(57, 1.0);
        let o = render(&mut a, 0.5);
        [1.0, 2.0, 3.0, 5.0, 8.0, 20.0].map(|h| db(tone(&o[0][9600..], 220.0 * h) + 1e-4))
    };
    let dry = spec(&[]);
    for (what, s) in [
        ("bend", vec![(p::WARP, 0.0), (p::WAMT, 0.8)]), ("fold", vec![(p::WARP, 1.0), (p::WAMT, 0.8)]), ("sync", vec![(p::WARP, 2.0), (p::WAMT, 0.8)]), ("crush", vec![(p::WARP, 3.0), (p::WAMT, 0.8)]),
        ("low-pass", vec![(p::CUT, 0.4)]), ("band-pass", vec![(p::FTYPE, 1.0), (p::CUT, 0.5)]), ("high-pass", vec![(p::FTYPE, 2.0), (p::CUT, 0.6)]),
    ] {
        let w = spec(&s);
        let most = w.iter().zip(&dry).map(|(a, b)| (a - b).abs()).fold(0.0, f32::max);
        println!("{what}: {most:.0} dB");
        assert!(most > 3.0, "{what}");
    }
}

/// The biggest jump between two samples.
fn jump(x: &[f32]) -> f32 {
    x.windows(2).map(|w| (w[1] - w[0]).abs()).fold(0.0, f32::max)
}

#[test]
fn drawing_while_it_plays_does_not_click() {
    let mut a = plain(&[sine], &[]);
    a.note_on(45, 1.0);
    let still = jump(&render(&mut a, 0.3)[0][4800..]);
    a.set_wave(0, 0, &wave(|u| -sine(u)));
    let turned = render(&mut a, 0.3);
    println!("a wave turned upside down under a note: jump {:.4} (steady: {still:.4})", jump(&turned[0]));
    assert!(jump(&turned[0]) < still * 2.5);
    // it did change: the last layer is what is drawn now
    a.set_wave(0, 0, &wave(|_| 0.0));
    let gone = render(&mut a, 0.4);
    assert!(rms(&gone[0][14_400..]) < 1e-4);
}

#[test]
fn stealing_a_voice_and_long_play_stay_calm() {
    let mut a = Agate::new(FS);
    a.prepare(FS);
    for o in [0, B] {
        a.set_param(o + p::VOICES, 3.0);
        a.set_param(o + p::RES, 1.0);
        a.set_param(o + p::LEV, 1.0);
    }
    for (i, t) in [p::SCAN, p::CUT, B + p::PITCH, B + p::PAN].into_iter().enumerate() {
        a.set_route(i, [ModSource::Lfo1, ModSource::Lfo2, ModSource::Lfo3, ModSource::Env1][i], t, 1.0).unwrap();
    }
    for k in 0..40u8 {
        a.note_on(30 + (k * 7) % 60, 1.0);
        let _ = render(&mut a, 0.05);
    }
    assert_eq!(a.active(), 8);
    a.all_notes_off();
    for o in [0, B] {
        a.set_param(o + p::REL, 0.3);
    }
    let _ = render(&mut a, 1.0);
    assert_eq!(a.active(), 0);
    assert_eq!(rms(&render(&mut a, 0.1)[0]), 0.0);
}

#[test]
fn cpu_budget() {
    let mut a = Agate::new(FS);
    a.prepare(FS);
    for (uni, name, max) in [(1.0, "3 voices", 0.25), (3.0, "7 voices", 0.45)] {
        for o in [0, B] {
            a.set_param(o + p::VOICES, uni);
        }
        for n in [48u8, 52, 55, 59, 60, 64, 67, 71] {
            a.note_on(n, 0.9);
        }
        let _ = render(&mut a, 0.2);
        let t = std::time::Instant::now();
        let _ = render(&mut a, 2.0);
        let share = t.elapsed().as_secs_f32() / 2.0;
        println!("8 notes, both wavetables, {name}: {:.1} % of real time", share * 100.0);
        assert!(share < max);
    }
}

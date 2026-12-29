//! Vitriol tests: what makes a line acid (docs/VITRIOL.md), and that nothing runs away.
//! `cargo test --release --test vitriol -- --nocapture` prints the numbers.

use fwm_engine::device::{Device, ModSource};
use fwm_engine::devices::vitriol::{p, Vitriol, DEFAULTS, IDS};
use fwm_engine::dsp::diode::{Diode, SINGS_AT};
use fwm_engine::BLOCK;

const FS: f32 = 48_000.0;

fn vit(s: &[(usize, f32)]) -> Vitriol {
    let mut v = Vitriol::new(FS);
    v.prepare(FS);
    for (i, x) in s {
        v.set_param(*i, *x);
    }
    v
}
const DRY: [(usize, f32); 3] = [(p::ECHO, 0.0), (p::DUCT, 0.0), (p::BURN, 0.0)];
fn dry(more: &[(usize, f32)]) -> Vitriol {
    let mut s = DRY.to_vec();
    s.extend_from_slice(more);
    vit(&s)
}
fn render(v: &mut Vitriol, secs: f32) -> Vec<f32> {
    let n = (secs * FS) as usize;
    let (mut l, mut r) = (vec![0.0; n], vec![0.0; n]);
    for (a, b) in l.chunks_mut(BLOCK).zip(r.chunks_mut(BLOCK)) {
        v.render(a, b);
    }
    assert!(l.iter().chain(&r).all(|x| x.is_finite() && x.abs() <= 1.0));
    l
}
fn peak(x: &[f32]) -> f32 {
    x.iter().fold(0.0f32, |a, v| a.max(v.abs()))
}
fn rms(x: &[f32]) -> f32 {
    (x.iter().map(|v| v * v).sum::<f32>() / x.len().max(1) as f32).sqrt()
}
fn db(x: f32) -> f32 {
    20.0 * x.max(1e-9).log10()
}

#[test]
fn matches_its_manifest() {
    let j = include_str!("../devices/vitriol.json");
    let ids: Vec<&str> = j.lines().filter_map(|l| l.trim().strip_prefix("\"id\": \"")).map(|l| l.trim_end_matches(['"', ','])).skip(1).filter(|x| !matches!(*x, "l1" | "l2")).collect();
    assert_eq!(ids, IDS);
    let d: Vec<f32> = j.lines().filter_map(|l| l.trim().strip_prefix("\"default\": ")).map(|l| l.trim_end_matches(',').parse().unwrap()).collect();
    assert_eq!(d, DEFAULTS);
}

#[test]
fn the_ladder_is_a_diode_ladder() {
    // how loud a sine comes out, with and without resonance
    let gain = |hz: f32, fc: f32, k: f32| {
        let (fs, amp) = (96_000.0, if k > 0.0 { 0.003 } else { 0.2 }); // small enough not to touch the saturation at the peak
        let (mut f, g, gh) = (Diode::new(), Diode::g(fc, fs), 0.0);
        let mut m = 0.0f32;
        for i in 0..48_000 {
            let y = f.tick(amp * (2.0 * std::f32::consts::PI * hz * i as f32 / fs).sin(), g, k, gh);
            if i > 24_000 { m = m.max(y.abs()) }
        }
        db(m / amp)
    };
    let slope = gain(2000.0, 500.0, 0.0) - gain(4000.0, 500.0, 0.0);
    println!("well above the cutoff: {slope:.1} dB an octave; peak at Reso near the top {:.1} dB over the bass", gain(1000.0, 1000.0, SINGS_AT * 0.97) - gain(60.0, 1000.0, SINGS_AT * 0.97));
    assert!((19.0..25.0).contains(&slope));
    // it peaks where it is set
    let at = (0..60).map(|i| 500.0 * 2f32.powf(i as f32 / 30.0)).max_by(|a, b| gain(*a, 1000.0, SINGS_AT * 0.97).total_cmp(&gain(*b, 1000.0, SINGS_AT * 0.97))).unwrap();
    assert!((at / 1000.0 - 1.0).abs() < 0.05, "peak at {at}");
    // just under the edge it rings out, just over it goes on, held by the saturation
    let ring = |k: f32| {
        let (mut f, g) = (Diode::new(), Diode::g(1000.0, 96_000.0));
        f.tick(1.0, g, k, 0.0);
        let x: Vec<f32> = (0..192_000).map(|_| f.tick(0.0, g, k, 0.0)).collect();
        peak(&x[180_000..])
    };
    assert!(ring(SINGS_AT * 0.97) < 1e-4 && (0.01..3.0).contains(&ring(SINGS_AT * 1.05)), "{} {}", ring(SINGS_AT * 0.97), ring(SINGS_AT * 1.05));
}

#[test]
fn reso_keeps_the_level() {
    for wave in [0.0, 1.0] {
        let at: Vec<f32> = [0.0, 0.2, 0.4, 0.6, 0.8, 1.0].iter().map(|res| {
            let mut v = dry(&[(p::RES, *res), (p::WAVE, wave)]);
            let mut x = Vec::new();
            for n in [36u8, 48, 39, 34] {
                v.note_on(n, 0.8);
                x.extend(render(&mut v, 0.1));
                v.note_off(n);
                x.extend(render(&mut v, 0.02));
            }
            db(rms(&x))
        }).collect();
        println!("wave {wave}: loudness over Reso {at:.1?} dB");
        assert!(at.iter().all(|a| (a - at[0]).abs() < 6.0));
    }
}

#[test]
fn accents_bite_and_climb() {
    // the same line at 130 bpm, plain and accented: louder, and each accent opens the filter further than the last
    let step = 60.0 / 130.0 / 4.0;
    let line = |vel: f32| {
        let mut v = dry(&[(p::RES, 0.8), (p::ACC, 1.0)]);
        let mut top = Vec::new();
        let mut loud = 0.0f32;
        for _ in 0..5 {
            v.note_on(36, vel);
            let mut m = 0.0f32;
            for _ in 0..(step * 0.5 * 1000.0) as usize {
                loud = loud.max(rms(&render(&mut v, 0.001)));
                m = m.max(v.open());
            }
            v.note_off(36);
            render(&mut v, step * 0.5);
            top.push(m);
        }
        (top, loud)
    };
    let ((plain, lp), (acc, la)) = (line(0.8), line(1.0));
    println!("filter tops, plain {plain:.3?}, accented {acc:.3?}; {:.1} dB louder", db(la / lp));
    assert!(plain.iter().all(|x| (x - plain[0]).abs() < 0.01));
    assert!(acc[0] > plain[0] && acc[1] > acc[0] + 0.005 && acc[2] >= acc[1] && la > 1.15 * lp);
}

#[test]
fn joined_notes_slide_and_apart_ones_do_not() {
    let mut v = dry(&[(p::ENV, 1.0), (p::SLIDE, 0.46)]);
    v.note_on(36, 0.8);
    render(&mut v, 0.1);
    let before = v.open();
    v.note_on(48, 0.8);
    v.note_off(36);
    render(&mut v, 0.01);
    assert!((36.5..45.0).contains(&v.pitch()), "{}", v.pitch());
    assert!(v.open() <= before + 0.01, "the envelope started again");
    render(&mut v, 0.12);
    assert!((v.pitch() - 48.0).abs() < 0.1);
    v.note_off(48);
    render(&mut v, 0.01);
    v.note_on(36, 0.8);
    assert_eq!(v.pitch(), 36.0);
    render(&mut v, 0.01);
    assert!(v.open() > before + 0.05, "a new note starts the envelope");
    // the sequencer ends a joined note on the same pitch in the same instant: still joined
    render(&mut v, 0.2);
    let low = v.open();
    v.note_off(36);
    v.note_on(36, 0.8);
    render(&mut v, 0.01);
    assert!(v.open() <= low);
    // two keys held: letting the new one go slides back
    v.note_on(43, 0.8);
    render(&mut v, 0.2);
    v.note_off(43);
    render(&mut v, 0.2);
    assert!((v.pitch() - 36.0).abs() < 0.1);
}

#[test]
fn silence_and_tails() {
    let mut v = vit(&[(p::ECHO, 1.0), (p::EFB, 1.0), (p::DUCT, 1.0), (p::BURN, 1.0), (p::RES, 1.0)]);
    assert_eq!(peak(&render(&mut v, 0.5)), 0.0);
    v.note_on(40, 1.0);
    let on = peak(&render(&mut v, 0.5));
    v.note_off(40);
    render(&mut v, 22.0);
    let after = peak(&render(&mut v, 0.5));
    println!("playing {:.1} dB, 22 s later {:.1} dB", db(on), db(after));
    assert!(on > 0.1 && after < 1e-3);
}

#[test]
fn any_setting_is_safe_and_dirt_keeps_the_level() {
    for kind in 0..3 {
        let loud = |burn: f32| {
            let mut v = vit(&[(p::ECHO, 0.0), (p::DUCT, 0.0), (p::KIND, kind as f32), (p::BURN, burn), (p::BTONE, 0.7)]);
            let mut x = Vec::new();
            for n in [36u8, 48, 39, 36] {
                v.note_on(n, 0.8);
                x.extend(render(&mut v, 0.1));
                v.note_off(n);
                x.extend(render(&mut v, 0.05));
            }
            db(rms(&x))
        };
        let (a, b, c) = (loud(0.0), loud(0.4), loud(1.0));
        println!("kind {kind}: clean {a:.1}, half {b:.1}, full {c:.1} dB");
        assert!((b - a).abs() < 5.0 && (c - a).abs() < 8.0);
        for (cut, res, wave) in [(0.0, 1.0, 0.0), (1.0, 1.0, 1.0), (0.5, 1.0, 0.0)] {
            let mut v = vit(&[(p::KIND, kind as f32), (p::BURN, 1.0), (p::CUT, cut), (p::RES, res), (p::WAVE, wave), (p::ENV, 1.0), (p::ACC, 1.0), (p::SUB, 1.0), (p::ECHO, 1.0), (p::EFB, 1.0), (p::DUCT, 1.0), (p::LVL, 1.0)]);
            for n in [24u8, 72, 36, 96] {
                v.note_on(n, 1.0);
                render(&mut v, 0.2);
            }
        }
    }
}

/// Energy off the harmonics of f0 below 12 kHz against the energy on them, dB.
fn alias_db(x: &[f32], f0: f32) -> f32 {
    let n = 8192;
    let w: Vec<f64> = (0..n).map(|i| { let t = 2.0 * std::f64::consts::PI * i as f64 / n as f64; x[i] as f64 * (0.35875 - 0.48829 * t.cos() + 0.14128 * (2.0 * t).cos() - 0.01168 * (3.0 * t).cos()) }).collect();
    let bin = FS as f64 / n as f64;
    let (mut on, mut off) = (0.0, 0.0);
    for k in 12..(12_000.0 / bin) as usize {
        let c = 2.0 * (2.0 * std::f64::consts::PI * k as f64 / n as f64).cos();
        let (mut a, mut b) = (0.0, 0.0);
        for s in &w { let t = s + c * a - b; b = a; a = t; }
        let f = k as f64 * bin;
        let h = (f / f0 as f64).round();
        if h >= 1.0 && (f - h * f0 as f64).abs() / bin <= 5.0 { on += a * a + b * b - c * a * b } else { off += a * a + b * b - c * a * b }
    }
    (10.0 * (off / on).log10()) as f32
}

#[test]
fn stays_clean_where_it_should() {
    for (what, set, limit) in [("open saw", vec![(p::CUT, 1.0)], -55.0), ("square", vec![(p::CUT, 1.0), (p::WAVE, 1.0)], -55.0), ("warm, half", vec![(p::CUT, 0.8), (p::BURN, 0.5)], -40.0), ("fuzz, full", vec![(p::CUT, 0.8), (p::BURN, 1.0), (p::KIND, 1.0)], -30.0)] {
        let mut s = vec![(p::RES, 0.3), (p::ENV, 0.0), (p::ADEC, 1.0)];
        s.extend(set);
        let mut v = dry(&s);
        v.note_on(60, 0.8);
        let x = render(&mut v, 0.6);
        let a = alias_db(&x[14_400..], 440.0 * 2f32.powf(-9.0 / 12.0));
        println!("{what}: {a:.1} dB (limit {limit})");
        assert!(a < limit);
    }
}

#[test]
fn flies_move_what_they_sit_on() {
    let mut v = dry(&[(p::L2R, 0.8), (p::CUT, 0.5)]);
    v.set_route(0, ModSource::Lfo2, p::CUT, 0.6).unwrap();
    let (mut lo, mut hi) = (1.0f32, 0.0f32);
    for _ in 0..300 {
        render(&mut v, 0.005);
        lo = lo.min(v.effective()[p::CUT]);
        hi = hi.max(v.effective()[p::CUT]);
    }
    assert!((lo - 0.2).abs() < 0.03 && (hi - 0.8).abs() < 0.03, "{lo} {hi}");
    assert!(v.set_route(1, ModSource::Lfo1, p::L1R, 0.5).is_err() && v.set_route(1, ModSource::Env1, p::CUT, 0.5).is_err() && v.set_route(1, ModSource::Lfo1, p::KIND, 0.5).is_err());
}

#[test]
fn cpu_budget() {
    let mut v = vit(&[(p::BURN, 0.8), (p::ECHO, 0.5), (p::DUCT, 0.5)]);
    v.note_on(36, 1.0);
    let t = std::time::Instant::now();
    render(&mut v, 4.0);
    let share = t.elapsed().as_secs_f32() / 4.0;
    println!("everything on: {:.1}% of real time (native)", share * 100.0);
    assert!(share < 0.12);
}

// EQ, Distortion, Chorus and Phaser, as cells of a chain. Measured, not just "it runs".
use fwm_engine::events::{Event, Kind};
use fwm_engine::fx::insert::{param::*, *};
use fwm_engine::fx::{chorus, dist, phaser};
use fwm_engine::*;
use std::f64::consts::TAU;

const FS: f32 = 48000.0;
type Set = &'static [(u32, f32)];
/// Kind, style number, name, and the studio's starting settings (model/fx.ts).
const ALL: [(u32, u8, &str, Set); 11] = [
    (EQ, 0, "eq", &[(4, 6.0), (5, -6.0), (6, 6.0)]),
    (DISTORTION, dist::WARM, "warm", &[(DS_DRIVE, 0.45), (DS_TONE, 0.8), (DS_MIX, 1.0)]),
    (DISTORTION, dist::FUZZ, "fuzz", &[(DS_DRIVE, 0.5), (DS_TONE, 0.6), (DS_MIX, 1.0)]),
    (DISTORTION, dist::HARD, "hard", &[(DS_DRIVE, 0.5), (DS_TONE, 0.75), (DS_MIX, 1.0)]),
    (DISTORTION, dist::FOLD, "fold", &[(DS_DRIVE, 0.65), (DS_TONE, 0.75), (DS_MIX, 1.0)]),
    (CHORUS, chorus::VINTAGE, "vintage", &[(CH_RATE, 0.5), (CH_DEPTH, 0.6), (CH_MIX, 0.5)]),
    (CHORUS, chorus::WIDE, "wide", &[(CH_RATE, 0.35), (CH_DEPTH, 0.5), (CH_MIX, 0.5)]),
    (CHORUS, chorus::DRIFT, "drift", &[(CH_RATE, 0.4), (CH_DEPTH, 0.5), (CH_MIX, 0.5)]),
    (PHASER, phaser::SOFT, "soft", &[(PH_RATE, 0.3), (PH_DEPTH, 0.7), (PH_MIX, 0.5), (PH_FEEDBACK, 0.0)]),
    (PHASER, phaser::DEEP, "deep", &[(PH_RATE, 0.2), (PH_DEPTH, 0.75), (PH_MIX, 0.5), (PH_FEEDBACK, 0.6)]),
    (PHASER, phaser::LUSH, "lush", &[(PH_RATE, 0.15), (PH_DEPTH, 0.6), (PH_MIX, 0.5), (PH_FEEDBACK, 0.35)]),
];
fn rms(x: &[f32]) -> f32 {
    (x.iter().map(|v| v * v).sum::<f32>() / x.len().max(1) as f32).sqrt()
}
fn db(x: f32) -> f32 {
    20.0 * (x + 1e-12).log10()
}
fn noise(seed: &mut u32) -> f32 {
    *seed = seed.wrapping_mul(1664525).wrapping_add(1013904223);
    (*seed >> 8) as f32 / 8_388_608.0 - 1.0
}
fn cells(kind: u32, style: u8, set: &[(u32, f32)]) -> Cells {
    let mut c = Cells::new(FS);
    c.make(2, kind);
    if kind != EQ {
        c.set(2, 1, style as f32);
    }
    for &(p, v) in set {
        c.set(2, p, v);
    }
    c.set(2, ON, 1.0);
    c
}
/// Through the cell, both sides; asleep first, so its settings are simply there.
fn run(c: &mut Cells, secs: f32, mut f: impl FnMut(usize) -> (f32, f32)) -> (Vec<f32>, Vec<f32>) {
    let u = c.cells[2].as_mut().unwrap();
    let none = |_: i32| None;
    u.process(&mut [0.0; 128], &mut [0.0; 128], true, 1.0, &none);
    let (mut l, mut r) = (vec![], vec![]);
    for b in 0..(secs * FS) as usize / 128 {
        let (mut x, mut y) = ([0f32; 128], [0f32; 128]);
        for i in 0..128 {
            (x[i], y[i]) = f(b * 128 + i);
        }
        u.process(&mut x, &mut y, false, 1.0, &none);
        l.extend(x);
        r.extend(y);
    }
    (l, r)
}
fn level_at(x: &[f32], hz: f64) -> f64 {
    let n = x.len() as f64;
    let (mut a, mut b) = (0.0, 0.0);
    for (i, v) in x.iter().enumerate() {
        let w = 0.5 - 0.5 * (TAU * i as f64 / n).cos();
        let p = TAU * hz * i as f64 / FS as f64;
        a += *v as f64 * w * p.cos();
        b += *v as f64 * w * p.sin();
    }
    4.0 * (a * a + b * b).sqrt() / n
}
fn sine(hz: f64, amp: f64) -> impl FnMut(usize) -> (f32, f32) {
    move |i| {
        let v = (amp * (TAU * hz * i as f64 / FS as f64).sin()) as f32;
        (v, v)
    }
}

#[test]
fn bounded_at_the_ends_and_silent_in_silence() {
    for (kind, style, name, _) in ALL {
        for v in [0.0, 1.0] {
            let set: Vec<(u32, f32)> = match kind {
                EQ => vec![(1, 20.0), (2, 20000.0 * v + 20.0), (3, 20000.0), (4, 15.0), (5, -15.0 + 30.0 * v), (6, 15.0)],
                DISTORTION => vec![(DS_DRIVE, v), (DS_TONE, v), (DS_MIX, 1.0)],
                CHORUS => vec![(CH_RATE, 0.05 + 8.0 * v), (CH_DEPTH, 1.0), (CH_MIX, 0.5 + 0.5 * v)],
                _ => vec![(PH_RATE, 0.05 + 8.0 * v), (PH_DEPTH, 1.0), (PH_MIX, 0.5 + 0.5 * v), (PH_FEEDBACK, 1.0)],
            };
            let mut s = 3u32;
            let mut c = cells(kind, style, &set);
            let (l, r) = run(&mut c, 2.0, |i| if i < 48000 { (noise(&mut s), noise(&mut s)) } else { (0.0, 0.0) });
            let peak = l.iter().chain(&r).fold(0f32, |m, x| if x.is_finite() { m.max(x.abs()) } else { 99.0 });
            assert!(peak < 14.0, "{name} at {v}: {peak}");
            assert!(rms(&l[72000..]) < 1e-4, "{name} at {v}: still {} half a second later", rms(&l[72000..]));
            let (l, _) = run(&mut cells(kind, style, &set), 0.3, |_| (0.0, 0.0));
            assert!(l.iter().all(|x| x.abs() < 1e-6), "{name}: silence stays silent");
        }
    }
}

#[test]
fn as_loud_as_without_on_real_instruments() {
    for (kind, style, name, set) in ALL {
        for (dev, notes, tol) in [(DeviceKind::Opal, &[48u8, 55, 60, 64][..], 4.0), (DeviceKind::Vitriol, &[36][..], 5.0), (DeviceKind::Quartz, &[60, 67][..], 5.0)] {
            let play = |with: bool| {
                let mut r = Box::new(Rack::new(FS));
                (r.glue.on, r.lowend.on) = (false, false);
                assert!(r.add_device(0, dev));
                if with {
                    let ch = &mut r.inserts[0];
                    ch.cells = cells(kind, style, set);
                    ch.order.set(&[2]);
                }
                for &n in notes {
                    r.push(Event { frame: 0, slot: 0, kind: Kind::NoteOn { note: n, vel: 0.8 } });
                }
                let mut x = vec![];
                for _ in 0..750 {
                    r.render(128);
                    x.extend_from_slice(&r.out_l[..128]);
                    x.extend_from_slice(&r.out_r[..128]);
                }
                rms(&x)
            };
            let d = db(play(true)) - db(play(false));
            println!("{name:8} on {}: {d:+.1} dB", dev as u32);
            if kind != EQ {
                // Fuzz and Fold hold on to a note that dies away: louder on average, not at its start
                assert!(d.abs() < tol + if name == "fuzz" || name == "fold" { 2.0 } else { 0.0 }, "{name}: {d:+.1} dB");
            }
        }
    }
}

#[test]
fn distortion_is_clean_of_digital_fizz() {
    // a high note, driven hard: what is not one of its harmonics is aliasing
    let hz = 3001.0;
    for (style, name) in [(dist::WARM, "warm"), (dist::FUZZ, "fuzz"), (dist::HARD, "hard"), (dist::FOLD, "fold")] {
        let set = [(DS_DRIVE, 0.6), (DS_TONE, 1.0), (DS_MIX, 1.0)];
        let (l, _) = run(&mut cells(DISTORTION, style, &set), 1.2, sine(hz, 0.25));
        let g = dist::gain(style, 0.6);
        let plain: Vec<f32> = (0..l.len()).map(|i| dist::curve(style, g * sine(hz, 0.25)(i).0)).collect();
        let worst = |x: &[f32]| {
            let x = &x[9600..];
            let top = level_at(x, hz);
            (2..60).map(|h| {
                let f = (hz * h as f64) % FS as f64;
                (f.min(FS as f64 - f), h)
            }).filter(|&(f, h)| hz * h as f64 > 24000.0 && f < 16000.0 && f > 50.0)
                .map(|(f, _)| level_at(x, f)).fold(0.0, f64::max) / top
        };
        let (ours, naive) = (db(worst(&l) as f32), db(worst(&plain) as f32));
        println!("{name}: aliasing {ours:.0} dB, done the simple way {naive:.0} dB");
        assert!(ours < naive - 15.0 && ours < -38.0, "{name}: {ours:.0} dB (simple way {naive:.0})");
    }
}

#[test]
fn distortion_adds_harmonics_with_drive_and_mix_zero_is_the_sound_itself() {
    for style in [dist::WARM, dist::FUZZ, dist::HARD, dist::FOLD] {
        let dirt = |drive| {
            let (l, _) = run(&mut cells(DISTORTION, style, &[(DS_DRIVE, drive), (DS_TONE, 1.0), (DS_MIX, 1.0)]), 0.6, sine(200.0, 0.25));
            let x = &l[4800..];
            ((2..20).map(|h| level_at(x, 200.0 * h as f64).powi(2)).sum::<f64>().sqrt() / level_at(x, 200.0)) as f32
        };
        let (a, b) = (dirt(0.0), dirt(0.9));
        println!("style {style}: dirt {:.1} % to {:.0} %", a * 100.0, b * 100.0);
        assert!(b > 0.25 && b > a * 2.0);
        let mut s = 5u32;
        let x: Vec<f32> = (0..9600).map(|_| noise(&mut s) * 0.3).collect();
        let (l, _) = run(&mut cells(DISTORTION, style, &[(DS_DRIVE, 0.8), (DS_MIX, 0.0)]), 0.2, |i| (x[i], x[i]));
        assert!(l[63..].iter().zip(&x).all(|(a, b)| (a - b).abs() < 1e-6), "Mix down: the same sound");
        // half and half stay in step: a clean-ish low drive must not comb
        let (l, _) = run(&mut cells(DISTORTION, dist::WARM, &[(DS_DRIVE, 0.0), (DS_TONE, 1.0), (DS_MIX, 0.5)]), 0.3, sine(5000.0, 0.02));
        assert!(db(level_at(&l[4800..], 5000.0) as f32 / 0.02).abs() < 2.0, "dry and dirty line up");
    }
}

/// How far a tone's pitch is bent, in cents (either way), from the time between its zero crossings.
fn bend(x: &[f32], hz: f32) -> f32 {
    let mut at = vec![];
    for i in 1..x.len() {
        if x[i - 1] < 0.0 && x[i] >= 0.0 {
            at.push(i as f32 - x[i] / (x[i] - x[i - 1]));
        }
    }
    let k = 40;
    at.windows(k + 1).map(|w| (1200.0 * (k as f32 * FS / (w[k] - w[0]) / hz).log2()).abs()).fold(0.0, f32::max)
}

#[test]
fn chorus_moves_as_it_should() {
    let wet = |style, rate, depth| run(&mut cells(CHORUS, style, &[(CH_RATE, rate), (CH_DEPTH, depth), (CH_MIX, 1.0)]), 5.0, sine(1000.0, 0.3));
    let (l, r) = wet(chorus::VINTAGE, 0.5, 0.6);
    let slow = bend(&l[9600..], 1000.0);
    let fast = bend(&wet(chorus::VINTAGE, 6.0, 0.6).0[9600..], 1000.0);
    println!("vintage bends {slow:.1} cents, at 6 Hz {fast:.1}");
    assert!((3.0..15.0).contains(&slow) && (3.0..20.0).contains(&fast), "a gentle bend at any speed: {slow} / {fast}");
    assert!(bend(&wet(chorus::VINTAGE, 0.5, 0.0).0[9600..], 1000.0) < 0.3, "Depth down: still");
    let apart: Vec<f32> = l.iter().zip(&r).map(|(a, b)| a - b).collect();
    assert!(rms(&apart[9600..]) > 0.3 * rms(&l[9600..]), "left and right differ");
    // Wide: the lows stay in the middle, the rest spreads
    let side = |hz| {
        let (l, r) = run(&mut cells(CHORUS, chorus::WIDE, &[(CH_RATE, 0.35), (CH_DEPTH, 0.5), (CH_MIX, 0.5)]), 4.0, sine(hz, 0.3));
        let d: Vec<f32> = l.iter().zip(&r).map(|(a, b)| a - b).collect();
        db(rms(&d[9600..]) / rms(&l[9600..]))
    };
    let (low, high) = (side(50.0), side(1500.0));
    println!("wide: sides {low:.0} dB at 50 Hz, {high:.0} dB at 1500 Hz");
    assert!(low < -20.0 && high > -10.0, "{low:.0} / {high:.0}");
}

/// The response, from the answer to one click.
fn response(kind: u32, style: u8, set: &[(u32, f32)], hz: &[f64]) -> Vec<f32> {
    let (l, _) = run(&mut cells(kind, style, set), 0.6, |i| if i == 64 { (0.01, 0.01) } else { (0.0, 0.0) });
    hz.iter().map(|&f| {
        let (mut a, mut b) = (0.0, 0.0);
        for (i, v) in l.iter().enumerate() {
            let p = TAU * f * i as f64 / FS as f64;
            a += *v as f64 * p.cos();
            b += *v as f64 * p.sin();
        }
        db(((a * a + b * b).sqrt() * 100.0) as f32)
    }).collect()
}

#[test]
fn phaser_has_its_notches() {
    let hz: Vec<f64> = (0..600).map(|i| 30.0 * 600f64.powf(i as f64 / 599.0)).collect();
    for (style, want) in [(phaser::SOFT, 2), (phaser::DEEP, 2), (phaser::LUSH, 4)] {
        let y = response(PHASER, style, &[(PH_RATE, 0.01), (PH_DEPTH, 0.0), (PH_MIX, 0.5), (PH_FEEDBACK, 0.0)], &hz);
        let n = (1..599).filter(|&i| y[i] < -15.0 && y[i] <= y[i - 1] && y[i] < y[i + 1]).count();
        assert_eq!(n, want, "style {style}");
        let sung = response(PHASER, style, &[(PH_RATE, 0.01), (PH_DEPTH, 0.0), (PH_MIX, 0.5), (PH_FEEDBACK, 0.8)], &hz);
        let (a, b) = (y[60..540].iter().cloned().fold(-99.0, f32::max), sung[60..540].iter().cloned().fold(-99.0, f32::max));
        println!("style {style}: {n} notches, peaks {a:.1} dB, with Feedback {b:.1} dB, 30 Hz {:.1} dB", sung[0]);
        assert!(b > a + 1.5, "Feedback makes it sing");
        assert!(sung[0] < 4.0, "and leaves the lows alone");
    }
}

#[test]
fn eq_does_what_its_points_say() {
    let y = response(EQ, 0, &[(1, 100.0), (2, 1000.0), (3, 8000.0), (4, 9.0), (5, -8.0), (6, 6.0)], &[25.0, 1000.0, 300.0, 18000.0]);
    println!("{y:?}");
    assert!((y[0] - 9.0).abs() < 1.0 && (y[1] + 8.0).abs() < 1.0 && y[2].abs() < 3.0 && (y[3] - 6.0).abs() < 1.0);
    let mut s = 9u32;
    let x: Vec<f32> = (0..4800).map(|_| noise(&mut s)).collect();
    let (l, _) = run(&mut cells(EQ, 0, &[]), 0.1, |i| (x[i], x[i]));
    assert!(l.iter().zip(&x).all(|(a, b)| a == b), "flat: untouched, to the bit");
}

#[test]
fn turning_things_never_clicks() {
    for (kind, style, name, set) in ALL {
        let steps = |edit: bool| {
            let mut r = Box::new(Rack::new(FS));
            (r.glue.on, r.lowend.on) = (false, false);
            r.add_device(0, DeviceKind::Opal);
            r.inserts[0].cells = cells(kind, style, set);
            r.inserts[0].order.set(&[2]);
            for n in [48, 55, 60] {
                r.push(Event { frame: 0, slot: 0, kind: Kind::NoteOn { note: n, vel: 0.7 } });
            }
            let (mut last, mut worst) = (0f32, 0f32);
            for b in 0..900 {
                if edit && b >= 300 && b % 60 == 0 {
                    let k = b / 60;
                    let c = &mut r.inserts[0].cells;
                    match k % 5 {
                        0 | 1 if kind != EQ => c.set(2, 1, (k % 3) as f32),
                        2 => c.set(2, ON, (k % 2) as f32),
                        _ => for &(p, v) in set {
                            c.set(2, p, v * if k % 2 == 0 { 0.4 } else { 1.0 });
                        },
                    }
                }
                r.render(128);
                for x in &r.out_l[..128] {
                    if b > 200 {
                        worst = worst.max((x - last).abs());
                    }
                    last = *x;
                }
            }
            worst
        };
        let (plain, edited) = (steps(false), steps(true));
        println!("{name:8} largest step {edited:.4}, untouched {plain:.4}");
        assert!(edited < plain * 2.5 + 0.02, "{name}: {edited:.4} / {plain:.4}");
    }
}

/// What each costs: run it alone, on the computer it is for.
#[test]
fn every_one_fits_the_budget() {
    for (kind, style, name, set) in ALL {
        let mut c = cells(kind, style, set);
        let mut s = 1u32;
        let x: Vec<f32> = (0..48000 * 4).map(|_| noise(&mut s) * 0.2).collect();
        let t = std::time::Instant::now();
        run(&mut c, 4.0, |i| (x[i], x[i]));
        let pct = t.elapsed().as_secs_f32() / 4.0 * 100.0;
        println!("{name:8} {pct:.2}% of real time (native)");
        assert!(pct < 6.0, "{name}: {pct}%");
    }
}

#[test]
fn a_rack_stays_small() {
    let k = core::mem::size_of::<Rack>() / 1024;
    println!("Rack: {k} KB");
    assert!(k < 480, "it is built on the stack: {k} KB");
}

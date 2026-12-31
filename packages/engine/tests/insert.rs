// Effects added to an instrument: the Sidechain (from an instrument or one drum pad), order changes, silence.
use fwm_engine::events::{Event, Kind};
use fwm_engine::fx::insert::{param::*, Unit, COMPRESSOR, FILTER, LOFI, SIDECHAIN};
use fwm_engine::mixer::*;
use fwm_engine::*;

const FS: f32 = 48000.0;
const KICK: u8 = 36;

fn rms(x: &[f32]) -> f32 {
    (x.iter().map(|v| v * v).sum::<f32>() / x.len() as f32).sqrt()
}
fn db(x: f32) -> f32 {
    20.0 * (x + 1e-9).log10()
}
fn note(slot: u8, note: u8, vel: f32) -> Event {
    Event { frame: 0, slot: slot as _, kind: Kind::NoteOn { note, vel } }
}
/// Slot 0 a held Opal pad, slot 1 a muted Flint.
fn rack() -> Rack {
    let mut r = Rack::new(FS);
    r.glue.on = false;
    r.lowend.on = false;
    r.glue.mono_low = false;
    assert!(r.add_device(0, DeviceKind::Opal));
    assert!(r.add_device(1, DeviceKind::Flint));
    r.mixer.set(1, MIX_MUTE, 1.0); // hear only the pad: a muted kick still pumps
    r
}
fn sidechain(r: &mut Rack, src: f32, amount: f32) {
    let c = &mut r.inserts[0];
    c.cells.make(3, SIDECHAIN);
    for (p, v) in [(SC_SRC, src), (SC_AMOUNT, amount), (ON, 1.0)] {
        c.cells.set(3, p, v);
    }
    c.order.set(&[3]);
}
/// The held pad's level per block, with a drum hit at block 200.
fn run(r: &mut Rack, hit: u8) -> Vec<f32> {
    r.push(note(0, 60, 0.9));
    (0..800)
        .map(|b| {
            if b == 200 {
                r.push(note(1, hit, 1.0));
            }
            r.render(128);
            rms(&r.out_l[..128])
        })
        .collect()
}
/// How much quieter `on` is than the same run without effects, per block (dB).
fn dips(hit: u8, f: impl Fn(&mut Rack)) -> Vec<f32> {
    let (mut a, mut b) = (rack(), rack());
    f(&mut b);
    run(&mut a, hit).iter().zip(run(&mut b, hit)).map(|(x, y)| db(*x) - db(y)).collect()
}
fn deepest(d: &[f32]) -> f32 {
    d[202..230].iter().fold(0f32, |m, x| m.max(*x))
}
const KICK_PAD: f32 = 1.0 + 16.0;

#[test]
fn it_dips_under_the_whole_drum_machine_and_comes_back() {
    let d = dips(KICK, |r| sidechain(r, 1.0, 14.4));
    assert!(d[190].abs() < 0.05, "nothing before the kick: {:.2} dB", d[190]);
    assert!(deepest(&d) > 6.0 && deepest(&d) < 15.0, "about its amount: {:.1} dB", deepest(&d));
    assert!(d[795].abs() < 0.5, "back 1.6 s after: {:.2} dB", d[795]);
}

#[test]
fn from_the_kick_pad_only_the_kick_counts() {
    let kick = dips(KICK, |r| sidechain(r, KICK_PAD, 14.4));
    let whole = dips(KICK, |r| sidechain(r, 1.0, 14.4));
    assert!((deepest(&kick) - deepest(&whole)).abs() < 0.5, "a lone kick: the pad pumps like the drums ({:.1} / {:.1})", deepest(&kick), deepest(&whole));
    for pad in 1..8 {
        let d = dips(KICK + pad, |r| sidechain(r, KICK_PAD, 14.4));
        assert!(deepest(&d) < 0.05, "pad {} leaves it alone: {:.2} dB", pad + 1, deepest(&d));
    }
    assert!(deepest(&dips(KICK + 1, |r| sidechain(r, 1.0, 14.4))) > 2.0, "from the whole drum machine, other pads count");
}

/// Songs made with the Mixer's old Duck knob must sound the same: this is that code's formula, kept as the reference.
#[test]
fn its_defaults_are_the_old_duck_knob_exactly() {
    // three engines at once need more than a test's 2 MB stack
    std::thread::Builder::new().stack_size(16 << 20).spawn(old_duck).unwrap().join().unwrap();
}

fn old_duck() {
    for amt in [0.3f32, 0.5, 1.0] {
        let (mut plain, mut new) = (rack(), rack());
        sidechain(&mut new, 1.0, amt * 24.0);
        let mut drums = Rack::new(FS); // the source alone, at 0 dB
        drums.glue.on = false;
        drums.lowend.on = false;
        drums.glue.mono_low = false;
        drums.add_device(1, DeviceKind::Flint);
        for r in [&mut plain, &mut new] {
            r.push(note(0, 60, 0.9));
        }
        let c = |s: f32| 1.0 - (-1.0 / (s * FS)).exp();
        let (att, rel) = (c(0.0005), c(0.18));
        let (mut env, mut g, mut worst) = (0f32, 1f32, 0f32);
        for b in 0..900 {
            if b % 150 == 100 {
                for r in [&mut plain, &mut new, &mut drums] {
                    r.push(note(1, KICK, 0.9));
                }
            }
            for r in [&mut plain, &mut new, &mut drums] {
                r.render(128);
            }
            for k in 0..128 {
                let x = drums.out_l[k].abs().max(drums.out_r[k].abs());
                env += (x - env) * if x > env { att } else { rel };
                let gr = if env > 0.0316 { amt * 24.0 * ((20.0 * env.log10() + 30.0) / 18.0).min(1.0) } else { 0.0 };
                let t = 10f32.powf(-gr / 20.0);
                g = if t < g { g + (t - g) * att } else { t };
                if b > 20 {
                    worst = worst.max((plain.out_l[k] * g - new.out_l[k]).abs());
                }
            }
        }
        assert!(worst < 0.002, "amount {amt}: the largest difference is {worst}");
    }
}

#[test]
fn threshold_attack_and_release_do_what_they_say() {
    let with = |set: &[(u32, f32)]| {
        dips(KICK, |r| {
            sidechain(r, KICK_PAD, 14.0);
            for (p, v) in set {
                r.inserts[0].cells.set(3, *p, *v);
            }
        })
    };
    let base = with(&[]);
    assert!(deepest(&with(&[(SC_THRESHOLD, 0.0)])) < 0.1, "nothing reaches 0 dB: no dip");
    let slow = with(&[(SC_ATTACK, 0.05)]);
    assert!(slow[201] < base[201] - 3.0, "a slow attack lets the hit through ({:.1} / {:.1} dB)", slow[201], base[201]);
    let back = |d: &[f32]| (d[210..].iter().position(|x| *x < 1.0).unwrap() + 10) as f32 * 128.0 / FS;
    let (short, mid, long) = (back(&with(&[(SC_RELEASE, 0.1)])), back(&base), back(&with(&[(SC_RELEASE, 0.8)])));
    assert!(short < mid && mid < long && long - short > 0.4, "release: back after {short:.2}, {mid:.2}, {long:.2} s");
}

#[test]
fn a_pump_needs_its_source() {
    let mut r = rack();
    sidechain(&mut r, 1.0, 14.4);
    r.push(note(0, 60, 0.9));
    r.push(note(1, KICK, 1.0));
    for _ in 0..20 {
        r.render(128);
    }
    r.remove_device(1);
    for _ in 0..600 {
        r.render(128);
    }
    if let Some(c) = &mut r.inserts[0].cells.cells[3] {
        if let Unit::Sidechain(s) = &mut c.unit {
            s.deepest = 0.0;
        }
    }
    r.render(128);
    let Some(c) = &r.inserts[0].cells.cells[3] else { panic!() };
    let Unit::Sidechain(s) = &c.unit else { panic!() };
    assert_eq!(s.deepest, 0.0, "the drums are gone: no dip hangs on");
}

/// The largest jump between two samples while the chain is edited, against the same sound left alone.
#[test]
fn editing_a_chain_never_clicks() {
    let steps = |edit: bool| {
        let mut r = rack();
        for (cell, kind) in [(0, LOFI), (1, FILTER)] {
            r.inserts[0].cells.make(cell, kind);
        }
        r.inserts[0].cells.set(1, FL_CUTOFF, 0.35);
        r.push(note(0, 48, 0.9));
        let (mut last, mut worst) = (0f32, [0f32; 12]); // the largest step in each stretch of 60 blocks
        for b in 0..700 {
            let c = &mut r.inserts[0];
            match (edit, b) {
                (true, 200) => { c.order.set(&[0]); c.cells.set(0, ON, 1.0); }
                (true, 260) => { c.order.set(&[0, 1]); c.cells.set(1, ON, 1.0); }
                (true, 320) => c.order.set(&[1, 0]),
                (true, 380) => c.cells.set(0, ON, 0.0),
                (true, 440) => c.cells.set(1, FL_HIGH, 1.0),
                (true, 500) => c.order.set(&[0]),
                (true, 560) => c.order.set(&[]),
                _ => {}
            }
            r.render(128);
            for k in 0..128 {
                if b > 150 {
                    worst[b / 60] = worst[b / 60].max((r.out_l[k] - last).abs());
                }
                last = r.out_l[k];
            }
        }
        worst
    };
    let (plain, edited) = (steps(false), steps(true));
    let most = plain.iter().fold(0f32, |m, x| m.max(*x));
    assert!(edited.iter().all(|x| *x < most * 1.6), "largest steps {edited:.4?}, untouched {plain:.4?}");
}

#[test]
fn silence_stays_silent_and_a_new_instrument_starts_clean() {
    let mut r = rack();
    r.inserts[0].cells.make(0, LOFI);
    for (p, v) in [(ON, 1.0), (5, 1.0), (6, 1.0)] {
        r.inserts[0].cells.set(0, p, v); // hiss and crackle all the way up
    }
    r.inserts[0].order.set(&[0]);
    for _ in 0..400 {
        r.render(128);
        assert!(r.out_l.iter().chain(&r.out_r).all(|x| x.abs() < 1e-5), "no note, no noise");
    }
    r.add_device(0, DeviceKind::Basalt);
    assert!(r.inserts[0].cells.cells.iter().all(|c| c.is_none()) && r.inserts[0].order.wanted()[0] == 255);
}

#[test]
fn an_added_filter_works_on_master_and_on_every_instrument() {
    for slot in 0..=1usize {
        let level = |high: Option<f32>| {
            let mut r = rack();
            if let Some(h) = high {
                let set = |c: &mut fx::insert::Cells| {
                    c.make(2, FILTER);
                    for (p, v) in [(FL_CUTOFF, 0.0), (FL_HIGH, h), (ON, 1.0)] {
                        c.set(2, p, v);
                    }
                };
                if slot == 0 {
                    set(&mut r.inserts[0].cells);
                    r.inserts[0].order.set(&[2]);
                } else {
                    set(&mut r.fx.added);
                    r.fx.set_chain(&[0, 1, 2, 3, fx::ADDED + 2]);
                }
            }
            r.push(note(0, 72, 0.9));
            (0..300).map(|_| { r.render(128); rms(&r.out_l) }).last().unwrap()
        };
        let (plain, low, high) = (level(None), level(Some(0.0)), level(Some(1.0)));
        assert!(db(low) - db(plain) < -25.0, "low-pass at 60 Hz: {:.1} dB", db(low) - db(plain));
        assert!((db(high) - db(plain)).abs() < 0.2, "high-pass all the way down: untouched");
    }
}

#[test]
fn its_live_numbers_are_what_it_heard_and_did() {
    let mut r = rack();
    sidechain(&mut r, KICK_PAD, 12.0);
    r.push(note(0, 60, 0.9));
    let mut seen = [9f32; 16];
    let mut go = |r: &mut Rack, blocks: usize| {
        for _ in 0..blocks {
            r.render(128);
        }
        r.inserts[0].take_seen(&mut seen);
        seen
    };
    assert_eq!(go(&mut r, 100)[..4], [0.0, 1.0, 0.0, 1.0], "no kick yet");
    r.push(note(1, KICK + 1, 1.0));
    assert_eq!(go(&mut r, 20)[..2], [0.0, 1.0], "another pad: not heard");
    r.push(note(1, KICK, 1.0));
    let s = go(&mut r, 20);
    assert!(s[0] > 0.2, "hears the kick: {}", s[0]);
    assert!((-db(s[1]) - 12.0).abs() < 0.5, "a full kick: the whole Amount, {:.1} dB", db(s[1]));
    go(&mut r, 1500);
    let s = go(&mut r, 5);
    assert!(s[0] < 1e-3 && s[1] > 0.999, "then nothing: {s:?}");
}

// ---- Compressor ----
use fwm_engine::fx::comp::{Comp, GLUE, PUNCH, SMOOTH};

/// character, threshold, ratio, attack, release
fn comp(ch: u8, t: f32, ratio: f32, a: f32, rel: f32) -> Comp {
    let mut c = Comp::new(FS);
    for (p, v) in [(CP_CHARACTER, ch as f32), (CP_THRESHOLD, t), (CP_RATIO, ratio), (CP_ATTACK, a), (CP_RELEASE, rel), (CP_MIX, 1.0)] {
        c.set(p, v);
    }
    c
}
/// A tone of `level` dBFS for `s` seconds; the dip after each millisecond.
fn tone(c: &mut Comp, hz: f32, level: f32, s: f32) -> Vec<f32> {
    let amp = 10f32.powf(level / 20.0);
    let mut out = vec![];
    for ms in 0..(s * 1000.0) as usize {
        let mut l: Vec<f32> = (0..48).map(|i| amp * (std::f32::consts::TAU * hz * (ms * 48 + i) as f32 / FS).sin()).collect();
        let mut r = l.clone();
        c.process(&mut l, &mut r);
        assert!(l.iter().all(|x| x.is_finite() && x.abs() < 8.0));
        out.push(c.dip);
    }
    out
}

#[test]
fn compressor_threshold_and_ratio_do_what_they_say() {
    for ch in [PUNCH, SMOOTH, GLUE] {
        for (level, ratio, want) in [(-8.0, 4.0, 12.0), (-8.0, 2.0, 8.0), (-40.0, 4.0, 0.0)] {
            let d = *tone(&mut comp(ch, -24.0, ratio, 0.001, 0.5), 1000.0, level, 2.0).last().unwrap();
            assert!((d - want).abs() < 0.8, "character {ch}, {level} dB in, {ratio}:1: {d:.1} dB, wanted {want}");
        }
    }
}

#[test]
fn compressor_attack_and_release_take_their_time() {
    let mut c = comp(PUNCH, -30.0, 4.0, 0.030, 0.200);
    let d = tone(&mut c, 2000.0, -6.0, 0.6);
    let full = d[599];
    let t = d.iter().position(|x| *x > 0.9 * full).unwrap();
    assert!((22..=42).contains(&t), "attack 30 ms: {t} ms");
    let u = tone(&mut c, 2000.0, -90.0, 1.0).iter().position(|x| *x < 0.1 * full).unwrap();
    assert!((160..=270).contains(&u), "release 200 ms: {u} ms");
    // Smooth: slower to let go after a long hold than after a short hit
    let back = |held: f32| {
        let mut c = comp(SMOOTH, -30.0, 4.0, 0.005, 0.200);
        let d = *tone(&mut c, 2000.0, -6.0, held).last().unwrap();
        tone(&mut c, 2000.0, -90.0, 3.0).iter().position(|x| *x < 0.1 * d).unwrap()
    };
    let (short, long) = (back(0.05), back(2.0));
    assert!(long > short * 2, "two speeds: {short} ms after a hit, {long} ms after a hold");
}

#[test]
fn compressor_mix_down_is_untouched_and_glue_minds_the_lows_less() {
    let mut c = comp(PUNCH, -40.0, 8.0, 0.001, 0.1);
    c.set(CP_MIX, 0.0);
    tone(&mut c, 500.0, -6.0, 0.2);
    let x: Vec<f32> = (0..480).map(|i| 0.5 * (i as f32 * 0.07).sin()).collect();
    let (mut l, mut r) = (x.clone(), x.clone());
    c.process(&mut l, &mut r);
    assert!(l.iter().zip(&x).all(|(a, b)| (a - b).abs() < 1e-4));
    let dip = |ch, hz| *tone(&mut comp(ch, -24.0, 2.0, 0.005, 0.3), hz, -8.0, 1.0).last().unwrap();
    assert!(dip(GLUE, 45.0) < dip(GLUE, 1000.0) - 2.0, "{:.1} / {:.1}", dip(GLUE, 45.0), dip(GLUE, 1000.0));
    assert!((dip(PUNCH, 45.0) - dip(PUNCH, 1000.0)).abs() < 1.0);
}

/// The studio's starting settings (model/fx.ts) on a held chord, on the instrument and on Master: about as loud as
/// without it, no jump when it is turned on or its character changes, live numbers, silent in silence.
#[test]
fn compressor_works_on_instruments_and_master() {
    for master in [false, true] {
        let mut out = [0f32; 2];
        for (k, on) in [false, true].into_iter().enumerate() {
            let mut r = rack();
            let set = |r: &mut Rack, p: u32, v: f32| if master { r.fx.added.set(5, p, v) } else { r.inserts[0].cells.set(5, p, v) };
            if master {
                r.fx.added.make(5, COMPRESSOR);
                r.fx.set_chain(&[0, 1, fx::ADDED + 5]);
            } else {
                r.inserts[0].cells.make(5, COMPRESSOR);
                r.inserts[0].order.set(&[5]);
            }
            for _ in 0..50 {
                r.render(128);
                assert!(r.out_l.iter().all(|x| x.abs() < 1e-5), "no note, no sound");
            }
            for n in [48, 55, 60, 64] {
                r.push(note(0, n, 0.8));
            }
            let mut seen = [0f32; 16];
            let (mut last, mut jump, mut usual) = (0f32, 0f32, 0f32);
            for b in 0..900 {
                if b == 300 && on {
                    set(&mut r, ON, 1.0);
                }
                if b == 500 && on {
                    set(&mut r, CP_CHARACTER, 1.0);
                }
                r.render(128);
                for x in &r.out_l[..128] {
                    let d = (x - last).abs();
                    if (300..302).contains(&b) || (500..502).contains(&b) { jump = jump.max(d) } else if b > 100 { usual = usual.max(d) }
                    last = *x;
                }
                if b >= 700 {
                    out[k] += r.out_l[..128].iter().map(|x| x * x).sum::<f32>();
                }
            }
            assert!(jump < usual * 1.6, "no click: {jump:.4} / {usual:.4}");
            if master { r.fx.take_seen(&mut seen) } else { r.inserts[0].take_seen(&mut seen) }
            let s = &seen[if master { 4 } else { 0 }..];
            if on {
                assert!(s[0] > 0.1 && s[1] < 0.9, "live numbers (master {master}): {:?}", &s[..2]);
            }
        }
        let d = 0.5 * db(out[1] / out[0]);
        assert!(d.abs() < 3.0, "about as loud (master {master}): {d:.1} dB");
    }
}

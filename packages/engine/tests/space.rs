// Reverb and Delay styles (fx/verb.rs, fx/delay.rs), on an instrument's chain and on Master. Measured, not just "it runs".
use fwm_engine::events::{Event, Kind};
use fwm_engine::fx::insert::{param::*, *};
use fwm_engine::fx::{delay::*, reverb::Reverb, verb, verb::Verb};
use fwm_engine::*;

const FS: f32 = 48000.0;
const REVERBS: [(u8, &str); 5] = [(verb::PLATE, "plate"), (verb::ROOM, "room"), (verb::HALL, "hall"), (verb::SPRING, "spring"), (verb::SHIMMER, "shimmer")];
const DELAYS: [(u8, &str); 4] = [(ANALOG, "analog"), (DIGITAL, "digital"), (TAPE, "tape"), (REVERSE, "reverse")];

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
fn go(secs: f32, mut f: impl FnMut(usize) -> f32, mut p: impl FnMut(&[f32], &[f32], &mut [f32], &mut [f32])) -> (Vec<f32>, Vec<f32>) {
    let (mut l, mut r) = (vec![], vec![]);
    for b in 0..(secs * FS) as usize / 128 {
        let x: Vec<f32> = (0..128).map(|k| f(b * 128 + k)).collect();
        let (mut a, mut c) = ([0f32; 128], [0f32; 128]);
        p(&x, &x, &mut a, &mut c);
        l.extend_from_slice(&a);
        r.extend_from_slice(&c);
    }
    (l, r)
}
fn reverb(style: u8, size: f32) -> Verb {
    let mut v = Verb::new(FS);
    (v.style, v.size, v.pre_s, v.ret) = (style, size, 0.0, 1.0);
    v.update();
    v.settle();
    v
}
fn echo(style: u8, time: f32, fb: f32) -> Delay {
    let mut d = Delay::new(FS);
    (d.style, d.time, d.feedback, d.ping_pong, d.ret) = (style, time, fb, false, 1.0);
    d.update();
    d.settle();
    d
}
/// About 1 kHz, where a decay time is measured.
fn band(x: &[f32]) -> Vec<f32> {
    let k = |hz: f32| 1.0 - (-std::f32::consts::TAU * hz / FS).exp();
    let (mut a, mut b) = (0f32, 0f32);
    x.iter().map(|&v| { a += k(1500.0) * (v - a); b += k(400.0) * (a - b); a - b }).collect()
}
/// Short bursts: 100 ms of noise every second.
fn bursts() -> impl FnMut(usize) -> f32 {
    let mut s = 7u32;
    move |i| if i % 48000 < 4800 { noise(&mut s) * 0.4 } else { 0.0 }
}

#[test]
fn memory_is_enough_at_every_rate() {
    for fs in [44100.0, 48000.0, 88200.0, 96000.0] {
        let big = |n: usize| -> &'static mut [f32] { Box::leak(vec![0f32; n].into_boxed_slice()) };
        assert!(fx::line::with_arena(big(Verb::mem_size(fs)), || Verb::new(fs)).1, "reverb at {fs}");
        assert!(fx::line::with_arena(big(Delay::mem_size(fs)), || Delay::new(fs)).1, "delay at {fs}");
    }
}

#[test]
fn plate_and_analog_are_what_songs_already_have() {
    let mut old = Reverb::new(FS);
    let mut new = Verb::new(FS);
    let (a, _) = go(2.0, bursts(), |x, y, l, r| old.process(x, y, l, r));
    let (b, _) = go(2.0, bursts(), |x, y, l, r| new.process(x, y, l, r));
    assert!(a == b, "the plate is untouched");
}

#[test]
fn size_is_the_decay_time_and_styles_are_as_loud() {
    let mut loud = vec![];
    for (style, name) in REVERBS {
        let mut last = 0.0;
        for size in [0.1, 0.5] {
            let mut v = reverb(style, size);
            v.shimmer = 0.0; // its tail climbs out of the band that is measured
            v.update();
            let want = verb::seconds(style, size);
            let mut s = 3u32;
            let (l, r) = go(want * 0.7 + 0.4, |i| if i < 4800 { noise(&mut s) * 0.5 } else { 0.0 }, |x, y, l, r| v.process(x, y, l, r));
            let y: Vec<f32> = band(&l).iter().zip(band(&r)).map(|(a, b)| a + b).collect();
            let at = |t: f32| rms(&y[(t * FS) as usize..((t + 0.08) * FS) as usize]);
            // from 0.15 s after the burst's end, over half the decay
            let (t0, len) = (0.18, want * 0.4);
            let got = 60.0 * len / (db(at(t0)) - db(at(t0 + len)));
            eprintln!("{name:8} size {size}: {got:.2} s (says {want:.2})");
            assert!(got > want * 0.55 && got < want * 1.5, "{name} {size}: {got:.2} s, says {want:.2}");
            assert!(got > last, "longer with Size");
            last = got;
        }
        let mut v = reverb(style, 0.3);
        let (l, r) = go(5.0, bursts(), |x, y, l, r| v.process(x, y, l, r));
        let same = l.iter().zip(&r).map(|(a, b)| (a - b).abs()).sum::<f32>() / l.iter().map(|a| a.abs()).sum::<f32>();
        assert!(same > 0.3, "{name}: wide ({same:.2})");
        loud.push((name, db(rms(&l)), db(l.iter().fold(0f32, |m, x| m.max(x.abs())))));
    }
    eprintln!("{loud:.1?}");
    for (name, d, peak) in &loud {
        assert!((d - loud[0].1).abs() < 3.0, "{name}: as loud as the plate");
        assert!(*peak < 3.0, "{name}: peak {peak}");
    }
}

#[test]
fn shimmer_climbs_and_the_spring_chirps() {
    // a 440 Hz note: with Shimmer its octaves grow in the tail, in the Hall they never come
    let tail = |style: u8, hz: f32| {
        let mut v = reverb(style, 0.5);
        v.shimmer = 1.0;
        v.update();
        let (l, _) = go(3.0, |i| if i < 14400 { (i as f32 * std::f32::consts::TAU * 440.0 / FS).sin() * 0.3 } else { 0.0 }, |x, y, l, r| v.process(x, y, l, r));
        let y = &l[48000..96000];
        let (mut re, mut im) = (0f32, 0f32);
        for hz in [hz - 6.0, hz - 3.0, hz, hz + 3.0, hz + 6.0] {
            let (mut a, mut b) = (0f32, 0f32);
            for (i, x) in y.iter().enumerate() {
                let (s, c) = (i as f32 * std::f32::consts::TAU * hz / FS).sin_cos();
                a += x * s;
                b += x * c;
            }
            re += a * a;
            im += b * b;
        }
        (re + im).sqrt() / y.len() as f32
    };
    let (up, none) = (db(tail(verb::SHIMMER, 880.0) / tail(verb::SHIMMER, 440.0)), db(tail(verb::HALL, 880.0) / tail(verb::HALL, 440.0)));
    eprintln!("880 Hz against 440 Hz: shimmer {up:.1} dB, hall {none:.1} dB");
    assert!(up > -18.0 && up > none + 12.0);
    // a click into the spring: the first echo's lows come before its highs
    let mut v = reverb(verb::SPRING, 0.4);
    v.tone = 1.0;
    v.update();
    let (l, _) = go(0.2, |i| if i == 0 { 1.0 } else { 0.0 }, |x, y, l, r| v.process(x, y, l, r));
    let middle = |lo: f32, hi: f32| {
        let k = |hz: f32| 1.0 - (-std::f32::consts::TAU * hz / FS).exp();
        let mut z = [0f32; 4];
        let (mut e, mut t) = (0.0, 0.0);
        for (i, &x) in l[..(0.075 * FS) as usize].iter().enumerate() {
            z[0] += k(hi) * (x - z[0]);
            z[1] += k(hi) * (z[0] - z[1]);
            z[2] += k(lo) * (z[1] - z[2]);
            let h = z[1] - z[2];
            z[3] += k(lo) * (h - z[3]);
            let y = h - z[3];
            e += y * y;
            t += y * y * i as f32 / FS;
        }
        t / e * 1000.0
    };
    let (low, high) = (middle(300.0, 600.0), middle(3000.0, 3600.0));
    eprintln!("spring: lows at {low:.1} ms, highs at {high:.1} ms");
    assert!(high > low + 3.0, "a chirp");
}

#[test]
fn echoes_are_on_time_in_every_style_and_never_run_away() {
    for (style, name) in DELAYS {
        let mut d = echo(style, 0.25, 0.5);
        d.wobble = 0.0;
        d.tone = 1.0;
        let e = (0.25 * FS) as usize;
        if style != REVERSE {
            let (l, _) = go(1.0, |i| if i == 0 { 1.0 } else { 0.0 }, |x, y, l, r| d.process(x, y, l, r));
            for k in 1..3 {
                let at = (k * e - 300..k * e + 300).max_by(|&a, &b| l[a].abs().total_cmp(&l[b].abs())).unwrap();
                assert!((at as i64 - (k * e) as i64).abs() < 12, "{name}: echo {k} at {at}");
            }
        } else {
            // a sound that dies away comes back growing
            let (l, _) = go(0.6, |i| if i < e { (i as f32 * 0.05).sin() * (-(i as f32) / 3000.0).exp() } else { 0.0 }, |x, y, l, r| d.process(x, y, l, r));
            let part = |a: f32| rms(&l[e + (a * e as f32) as usize..e + ((a + 0.25) * e as f32) as usize]);
            assert!(part(0.7) > 4.0 * part(0.1), "backwards: {} then {}", part(0.1), part(0.7));
        }
        let mut d = echo(style, 0.05, 1.0);
        d.wobble = 1.0;
        let mut s = 1u32;
        let (l, _) = go(10.0, |_| noise(&mut s), |x, y, l, r| d.process(x, y, l, r));
        assert!(l.iter().all(|x| x.is_finite() && x.abs() < 4.0), "{name}: bounded");
        let (l, _) = go(20.0, |_| 0.0, |x, y, l, r| d.process(x, y, l, r));
        assert!(rms(&l[l.len() - 4800..]) < 1e-3, "{name}: dies away");
    }
    // a time longer than half its memory still fits backwards, in time
    let mut d = echo(REVERSE, 2.0, 0.3);
    let (l, _) = go(6.0, |i| (i as f32 * 0.05).sin() * 0.3, |x, y, l, r| d.process(x, y, l, r));
    assert!(rms(&l[48000 * 4..]) > 0.05);
}

fn note(slot: u8, note: u8, vel: f32) -> Event {
    Event { frame: 0, slot, kind: Kind::NoteOn { note, vel } }
}
fn piano(kind: u32, style_param: u32, style: u8, mix_param: u32, mix: f32) -> Rack {
    let mut r = Rack::new(FS);
    r.add_device(0, DeviceKind::Quartz);
    r.inserts[0].cells.make(0, kind);
    for (p, v) in [(ON, 1.0), (style_param, style as f32), (mix_param, mix)] {
        r.inserts[0].cells.set(0, p, v);
    }
    r.inserts[0].order.set(&[0]);
    r
}
fn all() -> impl Iterator<Item = (u32, u32, u8, u32, &'static str)> {
    REVERBS.into_iter().map(|(s, n)| (REVERB, RV_STYLE, s, RV_MIX, n)).chain(DELAYS.into_iter().map(|(s, n)| (DELAY, DL_STYLE, s, DL_MIX, n)))
}
fn play(r: &mut Rack, blocks: usize) -> Vec<f32> {
    let mut out = vec![];
    for _ in 0..blocks {
        r.render(128);
        out.extend_from_slice(&r.out_l[..128]);
    }
    out
}

#[test]
fn on_an_instrument_mix_is_dry_to_wet() {
    for (kind, sp, style, mp, name) in all() {
        // nothing of it at 0
        let mut plain = Rack::new(FS);
        plain.add_device(0, DeviceKind::Quartz);
        let mut zero = piano(kind, sp, style, mp, 0.0);
        plain.push(note(0, 60, 0.8));
        zero.push(note(0, 60, 0.8));
        let (a, b) = (play(&mut plain, 200), play(&mut zero, 200));
        assert!(a.iter().zip(&b).all(|(x, y)| (x - y).abs() < 1e-5), "{name}: Mix 0 is the dry sound");
        // silent until a note; a tail after it, also through a filter that follows; then nothing at all
        let mut r = piano(kind, sp, style, mp, 0.4);
        r.inserts[0].cells.make(1, FILTER);
        r.inserts[0].cells.set(1, ON, 1.0);
        r.inserts[0].cells.set(1, FL_CUTOFF, 0.5);
        r.inserts[0].order.set(&[0, 1]);
        assert!(play(&mut r, 100).iter().all(|x| *x == 0.0), "{name}: silence stays silent");
        r.push(note(0, 60, 0.8));
        play(&mut r, 100);
        r.push(Event { frame: 0, slot: 0, kind: Kind::NoteOff { note: 60 } });
        let t = play(&mut r, 9000);
        let most = t.windows(2).map(|w| (w[1] - w[0]).abs()).fold(0f32, f32::max);
        assert!(rms(&t[..48000]) > 1e-4, "{name}: a tail");
        assert!(most < 0.2, "{name}: no jump in the tail {most}");
        assert!(t[t.len() - 4800..].iter().all(|x| x.abs() < 1e-5), "{name}: and then silence");
    }
}

#[test]
fn a_long_echo_is_not_forgotten() {
    // one short note, then silence longer than the chain's sleep: the echo 1.5 s later still comes
    for master in [false, true] {
        let mut r = Rack::new(FS);
        r.add_device(0, DeviceKind::Flint);
        if master {
            r.fx.set_chain(&[fx::DELAY]);
            r.fx.set(fx::param::DLY_TIME, 1.9);
            r.mixer.set(0, mixer::MIX_SEND_B, 1.0);
        } else {
            r.inserts[0].cells.make(0, DELAY);
            for (p, v) in [(ON, 1.0), (DL_TIME, 1.9), (DL_MIX, 0.5)] {
                r.inserts[0].cells.set(0, p, v);
            }
            r.inserts[0].order.set(&[0]);
        }
        play(&mut r, 400);
        r.push(note(0, 36, 1.0));
        let t = play(&mut r, 1000);
        let at = |s: f32| rms(&t[(s * FS) as usize..((s + 0.1) * FS) as usize]);
        assert!(at(1.9) > 1e-3, "master {master}: echo {}", at(1.9));
    }
}

#[test]
fn changing_style_never_clicks() {
    for (kind, sp, _, mp, name) in all() {
        let steps = |edit: bool| {
            let mut r = piano(kind, sp, 0, mp, 1.0);
            r.inserts[0].cells.set(0, if kind == DELAY { DL_TIME } else { RV_SIZE }, 0.2);
            for n in [48, 55, 60] {
                r.push(note(0, n, 0.7));
            }
            let (mut last, mut worst, mut b) = (0f32, 0f32, 0);
            for x in play(&mut r, 150).into_iter().chain((0..5).flat_map(|s| {
                if edit {
                    r.inserts[0].cells.set(0, sp, ((s + 1) % if kind == DELAY { 4 } else { 5 }) as f32);
                }
                play(&mut r, 100)
            })) {
                b += 1;
                if b > 128 * 150 {
                    worst = worst.max((x - last).abs());
                }
                last = x;
            }
            worst
        };
        let (plain, edited) = (steps(false), steps(true));
        assert!(edited < plain * 2.5 + 0.01, "{name}: largest step {edited:.4}, untouched {plain:.4}");
    }
}

#[test]
fn a_new_one_takes_the_old_ones_place() {
    let mut r = piano(REVERB, RV_STYLE, verb::HALL, RV_MIX, 0.5);
    r.inserts[0].cells.make(3, REVERB);
    assert!(r.inserts[0].cells.cells[0].is_none() && r.inserts[0].cells.cells[3].is_some(), "one reverb in a chain");
    r.inserts[0].cells.make(4, DELAY);
    assert!(r.inserts[0].cells.cells[3].is_some(), "a delay is another thing");
}

/// What each costs: run it alone, on the computer it is for.
#[test]
fn every_style_fits_the_budget() {
    for (kind, sp, style, mp, name) in all() {
        let mut c = Cells::new(FS);
        c.make(0, kind);
        for (p, v) in [(ON, 1.0), (sp, style as f32), (mp, 0.5)] {
            c.set(0, p, v);
        }
        let cell = c.cells[0].as_mut().unwrap();
        let mut s = 1u32;
        let x: Vec<f32> = (0..128).map(|_| noise(&mut s) * 0.2).collect();
        let t = std::time::Instant::now();
        for _ in 0..375 * 8 {
            let (mut l, mut r) = ([0f32; 128], [0f32; 128]);
            l.copy_from_slice(&x);
            r.copy_from_slice(&x);
            cell.process(&mut l, &mut r, false, 0.01, &|_| None);
        }
        let pct = t.elapsed().as_secs_f32() / 8.0 * 100.0;
        eprintln!("{name:8} {pct:.2}% of real time (native)");
        assert!(pct < 6.0, "{name}: {pct}%");
    }
}

//! Geode tests: the manifest matches, macros blend (never add), the tape plays in tune, Slices pick
//! their part, everything stays bounded and ends in silence, Temperature moves the tone the right
//! way, the echo repeats on the beat, Motion and walks follow the song, memory fits, CPU budget.
//! `cargo test --release --test geode -- --nocapture` prints the numbers.

use fwm_engine::device::{Device, ModSource};
use fwm_engine::devices::geode::{defaults, macro_mix, mem_size, p, Geode, IDS, SLICES, VIZ_LEN};
use fwm_engine::BLOCK;

fn geode(fs: f32) -> Geode {
    let mut g = Geode::new(fs);
    g.prepare(fs);
    g
}
fn render(g: &mut Geode, n: usize) -> (Vec<f32>, Vec<f32>) {
    let mut l = vec![0.0; n];
    let mut r = vec![0.0; n];
    for (a, b) in l.chunks_mut(BLOCK).zip(r.chunks_mut(BLOCK)) {
        g.render(a, b);
    }
    (l, r)
}
fn rms(x: &[f32]) -> f32 {
    (x.iter().map(|v| v * v).sum::<f32>() / x.len().max(1) as f32).sqrt()
}
fn sine(fs: f32, hz: f32, secs: f32) -> Vec<f32> {
    (0..(fs * secs) as usize).map(|i| (std::f32::consts::TAU * hz * i as f32 / fs).sin() * 0.5).collect()
}
/// Plain playback: no grains, no echo, no room, no motion, macros at rest, quick envelope.
fn plain(g: &mut Geode) {
    for (i, v) in [(p::GRAINS, 0.0), (p::EWET, 0.0), (p::WET, 0.0), (p::TEMP, 0.5), (p::AIR, 0.0), (p::BREATH, 0.5), (p::DRIVE, 0.0),
        (p::CHORUS, 0.0), (p::CUT, 1.0), (p::RES, 0.0), (p::TONE, 1.0), (p::THIN, 0.0), (p::ATK, 0.0), (p::SUS, 1.0), (p::CRUNCH, 0.0), (p::WOW, 0.0)] {
        g.set_param(i, v);
    }
}
fn freq(x: &[f32], fs: f32) -> f32 {
    let mut cross = vec![];
    for i in 1..x.len() {
        if x[i - 1] < 0.0 && x[i] >= 0.0 {
            cross.push(i as f32 - 1.0 + x[i - 1] / (x[i - 1] - x[i]));
        }
    }
    let n = cross.len() - 1;
    fs * n as f32 / (cross[n] - cross[0])
}

#[test]
fn manifest_matches_the_engine() {
    let json = std::fs::read_to_string(concat!(env!("CARGO_MANIFEST_DIR"), "/devices/geode.json")).unwrap();
    let json = json.split("\"modSources\"").next().unwrap().to_string();
    let ids: Vec<String> = json.split("\"id\": \"").skip(2).map(|s| s.split('"').next().unwrap().to_string()).collect();
    assert_eq!(ids, IDS.iter().map(|s| s.to_string()).collect::<Vec<_>>());
    let defs: Vec<f32> = json
        .split("\"default\": ")
        .skip(1)
        .map(|s| s.split(|c: char| c == ' ' || c == '}' || c == ',' || c == '\n').next().unwrap().parse().unwrap())
        .collect();
    assert_eq!(defs.len(), defaults().len());
    for (i, (a, b)) in defs.iter().zip(defaults().iter()).enumerate() {
        assert!((a - b).abs() < 1e-4, "{}: manifest {a}, engine {b}", IDS[i]);
    }
}

#[test]
fn macros_blend_never_add() {
    // one macro alone at full pull reaches its wish
    assert!((macro_mix(0.3, &[(1.0, 0.9)]) - 0.9).abs() < 1e-6);
    // two opposite macros meet in the middle, whatever the knob says
    assert!((macro_mix(0.3, &[(1.0, 1.0), (1.0, 0.0)]) - 0.5).abs() < 1e-6);
    assert!((macro_mix(0.5, &[(1.0, 1.0), (1.0, 0.0)]) - 0.5).abs() < 1e-6);
    // a scale of 0 does nothing; half a pull goes half way
    assert_eq!(macro_mix(0.4, &[(0.0, 1.0)]), 0.4);
    assert!((macro_mix(0.4, &[(0.5, 1.0)]) - 0.7).abs() < 1e-6);
    // many macros wishing the top never push past it (no cap reached by stacking)
    let v = macro_mix(0.9, &[(1.0, 1.0), (1.0, 1.0), (1.0, 1.0)]);
    assert!(v <= 1.0 && v >= 0.9);
}

#[test]
fn empty_tape_is_silent_and_safe() {
    let mut g = geode(48_000.0);
    g.note_on(60, 1.0);
    let (l, r) = render(&mut g, 24_000);
    assert!(l.iter().chain(r.iter()).all(|x| x.is_finite() && x.abs() < 1e-3), "an empty Geode makes no sound");
    g.note_off(60);
    render(&mut g, 48_000 * 6);
    assert_eq!(g.active(), 0);
}

#[test]
fn classic_plays_in_tune() {
    for fs in [44_100.0, 48_000.0] {
        for (note, want) in [(60u8, 261.63f32), (72, 523.25), (55, 196.0)] {
            let mut g = geode(fs);
            plain(&mut g);
            g.load(&sine(fs, 261.63, 2.0), None);
            g.note_on(note, 1.0);
            let (l, _) = render(&mut g, (fs * 0.5) as usize);
            let f = freq(&l[(fs * 0.1) as usize..], fs);
            let cents = 1200.0 * (f / want).log2();
            println!("{fs} Hz, note {note}: {f:.2} Hz ({cents:+.2} ct)");
            assert!(cents.abs() < 3.0, "note {note} at {fs}: {f} Hz");
        }
    }
}

#[test]
fn speed_follows_the_tape_speed() {
    let fs = 48_000.0;
    let mut g = geode(fs);
    plain(&mut g);
    g.set_param(p::SPEED, 1.0 / 3.0); // 0.25 × 8^(1/3) = 0.5×
    g.load(&sine(fs, 400.0, 2.0), None);
    g.note_on(60, 1.0);
    let (l, _) = render(&mut g, 24_000);
    let f = freq(&l[4800..], fs);
    assert!((f - 200.0).abs() < 2.0, "half speed: {f}");
}

#[test]
fn slices_pick_their_part_of_the_tape() {
    let fs = 48_000.0;
    let secs = 2.0;
    let per = (fs * secs) as usize / SLICES;
    let tape: Vec<f32> = (0..per * SLICES)
        .map(|i| {
            let k = i / per;
            (std::f32::consts::TAU * 200.0 * (k + 1) as f32 * i as f32 / fs).sin() * 0.5
        })
        .collect();
    for note in [60u8, 62, 64, 71] {
        let deg = [0, 0, 1, 1, 2, 3, 3, 4, 4, 5, 5, 6][(note % 12) as usize] + 7 * (note / 12) as usize;
        let k = deg % SLICES;
        let mut g = geode(fs);
        plain(&mut g);
        g.set_param(p::MODE, 2.0);
        g.load(&tape, None);
        g.note_on(note, 1.0);
        let (l, _) = render(&mut g, per / 2);
        let f = freq(&l[2400..], fs);
        let want = 200.0 * (k + 1) as f32;
        println!("note {note} → slice {k}: {f:.1} Hz");
        assert!((f - want).abs() < 4.0, "note {note}: slice {k} should be {want} Hz, got {f}");
    }
}

#[test]
fn bounded_everywhere_and_silent_after() {
    let mut seed = 0x1234_5678u32;
    let mut rnd = move || {
        seed ^= seed << 13;
        seed ^= seed >> 17;
        seed ^= seed << 5;
        (seed >> 8) as f32 / 16_777_216.0
    };
    for fs in [44_100.0, 48_000.0] {
        for round in 0..10 {
            let mut g = geode(fs);
            let noise: Vec<f32> = (0..(fs * 1.5) as usize).map(|i| ((i as f32 * 0.37).sin() + (rnd() * 2.0 - 1.0) * 0.5) * 0.9).collect();
            g.load(&noise, Some(&noise.iter().rev().cloned().collect::<Vec<_>>()));
            for i in 0..p::COUNT {
                let v = match i {
                    p::DIV => (rnd() * 4.99).floor(),
                    p::FREEZE => (round % 2) as f32,
                    p::MODE => (round % 3) as f32,
                    p::WALK => (rnd() * 4.99).floor(),
                    p::WBARS | p::MSHAPE => (rnd() * 3.99).floor(),
                    p::MRATE => (rnd() * 5.99).floor(),
                    p::MTO => (rnd() * 127.0).floor(),
                    p::LVL => 1.0,
                    p::CMAKE => 1.0,
                    p::SUS => 1.0,
                    _ => rnd(),
                };
                g.set_param(i, v);
            }
            g.tempo(60.0 + rnd() * 120.0, 0.0, round % 2 == 0);
            for n in [36u8, 48, 55, 60, 64, 67, 72, 84] {
                g.note_on(n, 1.0);
            }
            let (l, r) = render(&mut g, (fs * 1.5) as usize);
            let pk = l.iter().chain(r.iter()).fold(0.0f32, |m, x| m.max(x.abs()));
            assert!(l.iter().chain(r.iter()).all(|x| x.is_finite()), "round {round}: not finite");
            assert!(pk <= 1.0, "round {round}: peak {pk}");
            g.all_notes_off();
            for i in [p::FB, p::DECAY, p::ROOM] {
                g.set_param(i, 0.2);
            }
            render(&mut g, (fs * 12.0) as usize);
            let (l, _) = render(&mut g, (fs * 0.5) as usize);
            assert_eq!(g.active(), 0, "round {round}: voices left");
            assert!(rms(&l) < 1e-3, "round {round}: tail {}", rms(&l));
        }
    }
}

#[test]
fn temperature_moves_the_tone_the_right_way() {
    // FREEZING is thin and glassy (the high-pass comes up), WARM is round and full (more low end)
    let fs = 48_000.0;
    let tape: Vec<f32> = (0..96_000).map(|i| { let t = i as f32 / fs * std::f32::consts::TAU; (100.0 * t).sin() * 0.3 + (2000.0 * t).sin() * 0.3 }).collect();
    let low_share = |temp: f32| {
        let mut g = geode(fs);
        plain(&mut g);
        g.set_param(p::TEMP, temp);
        g.load(&tape, None);
        g.note_on(60, 1.0);
        render(&mut g, 48_000); // the thermometer eases in
        let (l, _) = render(&mut g, 24_000);
        let mut lp = 0.0f32;
        let mut lo = 0.0f32;
        for x in &l {
            lp += (x - lp) * 0.02; // ~150 Hz one-pole
            lo += lp * lp;
        }
        lo / l.iter().map(|x| x * x).sum::<f32>()
    };
    let (cold, warm) = (low_share(0.0), low_share(0.66));
    println!("low-end share: FREEZING {cold:.3}, WARM {warm:.3}");
    assert!(cold < warm * 0.8, "FREEZING should be thinner than WARM");
}

#[test]
fn the_thermometer_eases_in() {
    let mut g = geode(48_000.0);
    render(&mut g, 4800);
    g.set_param(p::TEMP, 1.0);
    render(&mut g, 4800); // 0.1 s later: on its way, not there
    let t = g.eased().0;
    assert!(t > 0.62 && t < 0.9, "after 0.1 s: {t}");
    render(&mut g, 96_000);
    assert!((g.eased().0 - 1.0).abs() < 0.01);
}

#[test]
fn echo_repeats_on_the_beat() {
    let fs = 48_000.0;
    let mut g = geode(fs);
    plain(&mut g);
    for (i, v) in [(p::EWET, 1.0), (p::FB, 0.4), (p::DIV, 3.0), (p::ATK, 0.0), (p::DEC, 0.0), (p::SUS, 0.0), (p::REL, 0.0)] {
        g.set_param(i, v);
    }
    g.tempo(120.0, 0.0, false); // 1/4 note = 0.5 s
    let mut click = vec![0.0f32; 48_000];
    for (i, x) in click.iter_mut().take(240).enumerate() {
        *x = (i as f32 * 0.3).sin() * (1.0 - i as f32 / 240.0);
    }
    g.load(&click, None);
    g.note_on(60, 1.0);
    render(&mut g, 64);
    g.note_off(60);
    let (l, _) = render(&mut g, 48_000);
    let env = |a: usize, b: usize| l[a..b].iter().fold(0.0f32, |m, x| m.max(x.abs()));
    let first = env(0, 2400);
    let gap = env(4800, 21_000);
    let echo = env(23_000, 26_000);
    println!("first {first:.3}, between {gap:.4}, echo at 0.5 s {echo:.3}");
    assert!(echo > first * 0.1 && gap < echo * 0.2, "one repeat half a second later");
}

#[test]
fn motion_follows_the_song_not_the_start_time() {
    // two people, one opened Geode later: at the same song position, Motion is at the same place
    let fs = 48_000.0;
    let mut a = geode(fs);
    let mut b = geode(fs);
    for g in [&mut a, &mut b] {
        g.set_param(p::MDEPTH, 1.0);
        g.set_param(p::MRATE, 3.0); // one bar
    }
    render(&mut a, 30_000); // a has been running longer
    for pos in [8.0f64, 8.5, 13.25] {
        a.tempo(100.0, pos, true);
        b.tempo(100.0, pos, true);
        render(&mut a, 4096);
        render(&mut b, 4096);
        let (x, y) = (a.mod_source_value(ModSource::Lfo), b.mod_source_value(ModSource::Lfo));
        assert!((x - y).abs() < 0.02, "pos {pos}: {x} vs {y}");
    }
}

#[test]
fn mica_walks_and_stays() {
    let fs = 48_000.0;
    let mut g = geode(fs);
    g.tempo(120.0, 0.0, true);
    let x0 = g.place().0;
    render(&mut g, 48_000);
    assert!((g.place().0 - x0).abs() < 1e-3, "Stay stays");
    g.set_param(p::WALK, 1.0); // left ↔ right
    g.set_param(p::WBARS, 0.0);
    // Motion at 0: the walk is part of Motion, so she stays put
    g.set_param(p::MDEPTH, 0.0);
    for k in 0..8 {
        g.tempo(120.0, k as f64 * 2.0, true);
        render(&mut g, 12_000);
        assert!((g.place().0 - x0).abs() < 1e-3, "Motion 0: no walk");
    }
    g.set_param(p::MDEPTH, 1.0);
    let mut xs = vec![];
    for k in 0..8 {
        g.tempo(120.0, k as f64 * 2.0, true);
        render(&mut g, 12_000);
        xs.push(g.place().0);
    }
    let (lo, hi) = xs.iter().fold((9.0f32, -9.0f32), |(a, b), &x| (a.min(x), b.max(x)));
    println!("walk x: {xs:?}");
    assert!(hi - lo > 0.3, "she walks: {lo}..{hi}");
}

#[test]
fn grains_and_tape_show_on_the_panel() {
    let fs = 48_000.0;
    let mut g = geode(fs);
    g.load(&sine(fs, 300.0, 1.0), None);
    g.set_param(p::GRAINS, 1.0);
    g.note_on(60, 1.0);
    render(&mut g, 4800);
    assert_eq!(g.viz_len(), VIZ_LEN, "asking the length drains nothing");
    let z = g.viz().to_vec();
    assert_eq!(z.len(), VIZ_LEN);
    assert_eq!(z[0], -1.0, "the tape is not playing on its own");
    assert_eq!(z[3], 60.0, "voice 1 plays note 60");
    assert!(z[4] > 0.1, "and is sounding");
    assert!(z[3 + 16] > 0.0, "grain events");
    assert_eq!(z[VIZ_LEN - 1], 1.0, "one note held");
    g.note_off(60);
    render(&mut g, 128);
    assert_eq!(g.viz()[VIZ_LEN - 1], 0.0, "let go: still fading, not held");
    g.command(1, 1.0);
    render(&mut g, 4800);
    let z = g.viz().to_vec();
    assert!(z[0] > 0.0 && z[0] < 1.0, "the tape plays: {}", z[0]);
    render(&mut g, 60_000);
    assert_eq!(g.viz()[0], -1.0, "and stops at its end");
}

#[test]
fn memory_fits_its_block() {
    for fs in [44_100.0, 48_000.0, 96_000.0] {
        assert!(Geode::new(fs).mem_ok, "{fs}: {} floats were not enough", mem_size(fs));
    }
}

#[test]
fn cpu_budget() {
    let fs = 48_000.0;
    let mut g = geode(fs);
    g.load(&sine(fs, 220.0, 3.0), Some(&sine(fs, 330.0, 3.0)));
    for (i, v) in [(p::GRAINS, 0.6), (p::GDENS, 1.0), (p::GSIZE, 1.0), (p::EWET, 0.5), (p::WET, 0.6), (p::DRIVE, 0.5), (p::CRUNCH, 0.3), (p::MDEPTH, 0.5), (p::MTO, 127.0)] {
        g.set_param(i, v);
    }
    for n in [48u8, 52, 55, 60, 64, 67, 71, 72] {
        g.note_on(n, 1.0);
    }
    render(&mut g, 4800);
    let t = std::time::Instant::now();
    render(&mut g, 48_000);
    let s = t.elapsed().as_secs_f32();
    println!("1 s of 8 granular voices + everything: {:.1} ms ({:.1}% of one core)", s * 1000.0, s * 100.0);
    assert!(s < 0.25, "too slow: {s} s");
}


#[test]
fn the_tape_plays_once_unless_looped() {
    // a 0.1 s tone: held for 0.5 s, it is heard once, then silence (and the voice ends)
    let fs = 48_000.0;
    let mut g = geode(fs);
    plain(&mut g);
    g.load(&sine(fs, 300.0, 0.1), None);
    g.note_on(60, 1.0);
    let (l, _) = render(&mut g, 24_000);
    println!("once: playing {:.4}, after {:.5}", rms(&l[0..4000]), rms(&l[8000..]));
    assert!(rms(&l[0..4000]) > 0.02, "it plays");
    assert!(rms(&l[8000..]) < 1e-3, "then it is over: {}", rms(&l[8000..]));
    render(&mut g, 48_000 * 4); // the release tail
    assert_eq!(g.active(), 0, "the note ended with the tape");
}

#[test]
fn a_loop_fades_each_new_pass_in_and_never_clicks() {
    let fs = 48_000.0;
    let mut g = geode(fs);
    plain(&mut g);
    g.set_param(p::LOOP, 1.0);
    g.set_param(p::LFADE, (0.05 - 0.005) / 0.245); // 50 ms
    // 0.2 s of 310 Hz: not a whole number of cycles, so looping it would jump at every seam
    let tape = sine(fs, 310.0, 0.2);
    g.load(&tape, None);
    g.note_on(60, 1.0);
    let (l, _) = render(&mut g, 48_000);
    let jump = l[2000..].windows(2).map(|w| (w[1] - w[0]).abs()).fold(0.0f32, f32::max);
    assert!(jump < 0.05, "a seam clicks: {jump}");
    // the second pass starts at 0.2 s: 10 ms in it is still quiet, 60 ms in it is back to full
    let at = |t: f32| l[(t * fs) as usize - 64..(t * fs) as usize + 64].iter().fold(0.0f32, |m, x| m.max(x.abs()));
    let (early, later, first_pass) = (at(0.2 + 0.01), at(0.2 + 0.06), at(0.06));
    println!("second pass: 10 ms {early:.3}, 60 ms {later:.3} (first pass at 60 ms {first_pass:.3})");
    assert!(early < later * 0.5, "the new pass fades in");
    assert!((later - first_pass).abs() < first_pass * 0.25 + 0.01, "and reaches full level");
    assert!(g.active() == 1, "a loop keeps going while held");
}

#[test]
fn pluck_dies_away_while_the_key_is_held() {
    // Breath at Pluck: a held key on a long tape (with grains) falls silent; at Swell it keeps singing
    let fs = 48_000.0;
    let level_after = |breath: f32| {
        let mut g = geode(fs);
        g.load(&sine(fs, 220.0, 3.0), None);
        for (i, v) in [(p::BREATH, breath), (p::EWET, 0.0), (p::WET, 0.0), (p::GRAINS, 0.8)] {
            g.set_param(i, v);
        }
        g.note_on(60, 1.0);
        let (l, _) = render(&mut g, (fs * 1.5) as usize);
        rms(&l[(fs * 1.2) as usize..])
    };
    let (pluck, edge, swell) = (level_after(0.0), level_after(0.15), level_after(1.0));
    println!("held 1.2 s: pluck {pluck:.5}, breath 15% {edge:.5}, swell {swell:.4}");
    assert!(pluck < 0.003 && edge < 0.006, "a pluck keeps going: {pluck} / {edge}");
    assert!(swell > 0.05, "a swell keeps singing");
}

#[test]
fn the_rug_soaks_up_the_room_and_dulls_the_echo() {
    let fs = 48_000.0;
    let tail = |rug: f32| {
        let mut g = geode(fs);
        plain(&mut g);
        for (i, v) in [(p::WET, 1.0), (p::ROOM, 0.7), (p::EWET, 0.0), (p::RUG, rug), (p::DEC, 0.0), (p::SUS, 0.0), (p::REL, 0.0)] {
            g.set_param(i, v);
        }
        let mut click = vec![0.0f32; 48_000];
        for (i, x) in click.iter_mut().take(480).enumerate() {
            *x = (i as f32 * 0.37).sin() * (1.0 - i as f32 / 480.0);
        }
        g.load(&click, None);
        render(&mut g, 4800); // let the macros settle
        g.note_on(60, 1.0);
        render(&mut g, 64);
        g.note_off(60);
        let (l, r) = render(&mut g, 96_000);
        let e = g.effective().to_vec();
        (rms(&l[24_000..72_000]) + rms(&r[24_000..72_000]), e[p::DAMP], e[p::DECAY], e[p::ER])
    };
    let (bare, d0, t0, er0) = tail(0.0);
    let (rugged, d1, t1, er1) = tail(1.0);
    println!("tail 0.5-1.5 s: no rug {bare:.5}, big rug {rugged:.5}; damp {d0:.2}->{d1:.2}, decay {t0:.2}->{t1:.2}, er {er0:.2}->{er1:.2}");
    assert!(rugged < bare * 0.7, "a big rug soaks up the tail");
    assert!(d1 < d0 && t1 < t0 && er1 < er0, "darker, shorter, softer slap-backs");
}

#[test]
fn the_mirror_sets_the_stereo_width() {
    let fs = 48_000.0;
    let side = |w: f32| {
        let mut g = geode(fs);
        plain(&mut g);
        for (i, v) in [(p::WIDTH, w), (p::CHORUS, 0.8)] {
            g.set_param(i, v);
        }
        g.load(&sine(fs, 330.0, 1.0), None);
        render(&mut g, 4800);
        g.note_on(60, 1.0);
        let (l, r) = render(&mut g, 24_000);
        let s: Vec<f32> = l.iter().zip(&r).map(|(a, b)| a - b).collect();
        let m: Vec<f32> = l.iter().zip(&r).map(|(a, b)| a + b).collect();
        rms(&s[4800..]) / rms(&m[4800..]).max(1e-9)
    };
    let (narrow, normal, wide) = (side(0.0), side(0.5), side(1.0));
    println!("side / mid: narrow {narrow:.3}, as is {normal:.3}, wide {wide:.3}");
    assert!(narrow < normal * 0.4 && wide > normal * 1.4, "narrow < as it is < wide");
}

/// How much of a pure tone at `hz` is in `x` (amplitude).
fn tone(x: &[f32], hz: f32, fs: f32) -> f32 {
    let (mut a, mut b) = (0.0f64, 0.0f64);
    for (i, v) in x.iter().enumerate() {
        let w = 0.5 - 0.5 * (std::f64::consts::TAU * i as f64 / x.len() as f64).cos();
        let ph = std::f64::consts::TAU * hz as f64 * i as f64 / fs as f64;
        a += *v as f64 * w * ph.cos();
        b += *v as f64 * w * ph.sin();
    }
    ((a * a + b * b).sqrt() * 4.0 / x.len() as f64) as f32
}
/// The energy within ± `cents` of `hz`.
fn near(x: &[f32], hz: f32, cents: i32, fs: f32) -> f32 {
    (-cents..=cents).step_by(3).map(|c| tone(x, hz * 2f32.powf(c as f32 / 1200.0), fs).powi(2)).sum::<f32>().sqrt()
}
/// Only grains, nothing after them.
fn cloud(g: &mut Geode) {
    plain(g);
    g.set_param(p::GRAINS, 1.0);
}

#[test]
fn grains_play_the_note_at_any_temperature() {
    // found 2026-12-24: at rest the cloud was a semitone sharp of the key, and at FREEZING a tritone
    let fs = 48_000.0;
    for temp in [0.0, 0.25, 0.5, 0.62, 0.8, 1.0] {
        let mut g = geode(fs);
        cloud(&mut g);
        g.set_param(p::TEMP, temp);
        g.set_param(p::GSIZE, 1.0); // long grains: a short one is wider than a semitone by nature
        g.load(&sine(fs, 261.63, 4.0), None);
        g.note_on(60, 1.0);
        render(&mut g, 24_000);
        let (l, _) = render(&mut g, 96_000);
        let at = |st: f32| near(&l, 261.63 * 2f32.powf(st / 12.0), 40, fs);
        let good = (at(0.0).powi(2) + at(12.0).powi(2) + at(-12.0).powi(2) + at(24.0).powi(2)).sqrt();
        let bad = [1.0, 2.0, 6.0, 7.0, -2.0, -3.0].iter().map(|s| at(*s)).fold(0.0, f32::max);
        println!("temp {temp}: the note and its octaves {good:.4}, the worst other note {bad:.4}");
        assert!(good > bad * 3.0, "temp {temp}: the cloud is off the key");
    }
}

#[test]
fn high_notes_do_not_fold_back() {
    let fs = 48_000.0;
    let mut g = geode(fs);
    plain(&mut g);
    g.load(&sine(fs, 9000.0, 4.0), None);
    g.note_on(84, 1.0); // 4×: 36 kHz would come back as a false 12 kHz
    let (l, _) = render(&mut g, 20_000);
    let f = tone(&l[6000..], 12_000.0, fs);
    assert!(f < 0.012, "a false tone: {f}");
}

#[test]
fn a_note_played_again_never_clicks_and_a_slice_ends_in_silence() {
    let fs = 48_000.0;
    let step = |x: &[f32]| x.windows(2).map(|w| (w[1] - w[0]).abs()).fold(0.0f32, f32::max);
    let mut g = geode(fs);
    plain(&mut g);
    g.load(&sine(fs, 203.0, 4.0), None);
    g.note_on(60, 1.0);
    let (a, _) = render(&mut g, 12_032);
    g.note_on(60, 1.0);
    let (b, _) = render(&mut g, 2000);
    g.set_param(p::MODE, 1.0); // backwards while it sounds
    let (c, _) = render(&mut g, 2000);
    println!("steps: steady {:.4}, again {:.4}, turned round {:.4}", step(&a[8000..]), step(&b), step(&c));
    assert!(step(&b) < step(&a[8000..]) * 2.5 && step(&c) < step(&a[8000..]) * 2.5);
    let mut g = geode(fs);
    plain(&mut g);
    g.set_param(p::MODE, 2.0);
    g.set_param(p::REL, 0.6);
    g.load(&sine(fs, 203.0, 2.0), None);
    g.note_on(62, 1.0);
    render(&mut g, 12_800); // the slice is 12 000 samples
    let (l, _) = render(&mut g, 2000);
    let m = l.iter().sum::<f32>() / 2000.0;
    assert!(m.abs() < 2e-3, "the slice holds its last sample: {m}");
}

#[test]
fn the_hourglass_holds_the_sound() {
    // a tape that climbs: frozen, a held note stays where it was; flowing, it moves on. Frozen, it never runs out.
    let fs = 48_000.0;
    let mut ph = 0.0f32;
    let tape: Vec<f32> = (0..96_000).map(|i| { ph += (200.0 + 800.0 * i as f32 / 96_000.0) / fs; (ph * std::f32::consts::TAU).sin() * 0.5 }).collect();
    let places = |frozen: f32| {
        let mut g = geode(fs);
        plain(&mut g);
        g.set_param(p::SPREAD, 0.0);
        g.set_param(p::FREEZE, frozen);
        g.set_param(p::GRAINS, 0.5);
        g.load(&tape, None);
        g.note_on(60, 1.0);
        render(&mut g, 24_000);
        g.viz();
        let (mut lo, mut hi, mut last) = (9.0f32, -9.0f32, vec![]);
        for _ in 0..375 {
            last = render(&mut g, 128).0;
            let z = g.viz();
            for k in 0..z[19] as usize {
                (lo, hi) = (lo.min(z[20 + k * 2]), hi.max(z[20 + k * 2]));
            }
        }
        render(&mut g, 48_000 * 5);
        (hi - lo, rms(&last), rms(&render(&mut g, 9600).0))
    };
    let (moved, _, _) = places(0.0);
    let (held, now, later) = places(1.0);
    println!("grains cover {moved:.3} of the tape flowing, {held:.3} frozen; level {now:.3}, 5 s later {later:.3}");
    assert!(moved > 0.3 && held < 0.08, "frozen stays put");
    assert!(later > 0.02, "and keeps sounding while the key is held");
}

#[test]
fn the_jar_adds_an_octave_and_the_pendulum_wobbles() {
    let fs = 48_000.0;
    let oct = |shim: f32| {
        let mut g = geode(fs);
        cloud(&mut g);
        g.set_param(p::SHIM, shim);
        g.load(&sine(fs, 261.63, 4.0), None);
        g.note_on(60, 1.0);
        render(&mut g, 24_000);
        let (l, _) = render(&mut g, 48_000);
        near(&l, 523.25, 40, fs) / near(&l, 261.63, 40, fs)
    };
    let (none, full) = (oct(0.0), oct(1.0));
    println!("octave up / the note: empty jar {none:.4}, full jar {full:.3}");
    assert!(none < 0.03 && full > 0.3);
    let drift = |wow: f32| {
        let mut g = geode(fs);
        plain(&mut g);
        g.set_param(p::WOW, wow);
        g.load(&sine(fs, 400.0, 8.0), None);
        g.note_on(60, 1.0);
        render(&mut g, 4800);
        let f: Vec<f32> = (0..30).map(|_| 1200.0 * (freq(&render(&mut g, 9600).0, fs) / 400.0).log2()).collect();
        f.iter().fold(-999.0f32, |a, b| a.max(*b)) - f.iter().fold(999.0f32, |a, b| a.min(*b))
    };
    let (still, rest, wild) = (drift(0.0), drift(0.15), drift(1.0));
    println!("pitch drift: {still:.1} / {rest:.1} / {wild:.1} cents");
    assert!(still < 1.0 && rest < 6.0 && wild > 40.0, "still, barely alive, seasick");
}

#[test]
fn the_clock_glides_like_a_reel() {
    let fs = 48_000.0;
    let mut g = geode(fs);
    plain(&mut g);
    g.load(&sine(fs, 400.0, 8.0), None);
    g.note_on(60, 1.0);
    render(&mut g, 9600);
    g.set_param(p::SPEED, 1.0 / 3.0); // one turn of the clock back: half speed
    let early = freq(&render(&mut g, 2400).0, fs);
    render(&mut g, 48_000);
    let late = freq(&render(&mut g, 9600).0, fs);
    println!("half speed: {early:.0} Hz in the first 50 ms, {late:.1} Hz after a second");
    assert!(early > 280.0 && (late - 200.0).abs() < 1.5);
}

#[test]
fn quiet_and_loud_tapes_come_out_alike() {
    let fs = 48_000.0;
    let level = |a: f32| {
        let mut g = geode(fs);
        plain(&mut g);
        g.load(&sine(fs, 300.0, 2.0).iter().map(|x| x * a).collect::<Vec<_>>(), None);
        g.note_on(60, 1.0);
        render(&mut g, 9600);
        rms(&render(&mut g, 24_000).0)
    };
    let (quiet, loud) = (level(0.2), level(2.0));
    println!("a quiet tape {quiet:.3}, a loud one {loud:.3}");
    assert!(quiet > loud * 0.6);
}

#[test]
fn dense_chords_keep_every_grain() {
    let fs = 48_000.0;
    let mut g = geode(fs);
    cloud(&mut g);
    for i in [p::GSIZE, p::GDENS] {
        g.set_param(i, 1.0);
    }
    g.load(&sine(fs, 220.0, 3.0), None);
    for n in [48u8, 52, 55, 60, 64, 67, 71, 72] {
        g.note_on(n, 1.0);
    }
    render(&mut g, 48_000);
    // the quietest 50 ms of a second stays close to the loudest: no holes
    let l: Vec<f32> = (0..20).map(|_| rms(&render(&mut g, 2400).0)).collect();
    let (lo, hi) = l.iter().fold((9.0f32, 0.0f32), |(a, b), x| (a.min(*x), b.max(*x)));
    println!("a dense chord: {lo:.3} .. {hi:.3}");
    assert!(lo > hi * 0.3, "it stutters");
}

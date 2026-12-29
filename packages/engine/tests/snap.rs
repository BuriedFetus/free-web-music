//! SNAP tests: what docs/SNAP.md promises about its sound and its playing.
//! `cargo test --release --test snap -- --nocapture` prints the numbers.

use fwm_engine::device::{Device, ModSource};
use fwm_engine::devices::snap::{chord, p, pd, Snap, CHOICES, DEFAULTS, IDS};
use fwm_engine::BLOCK;

const FS: f32 = 48_000.0;

fn snap(s: &[(usize, f32)]) -> Snap {
    let mut v = Snap::new(FS);
    v.prepare(FS);
    for (i, x) in s {
        v.set_param(*i, *x);
    }
    v
}
/// One plain voice: no effects, no movement, no snap, open filter, full sustain.
fn plain(more: &[(usize, f32)]) -> Snap {
    let mut s = vec![(p::THICK, 0.0), (p::SUB, 0.0), (p::BITE, 0.0), (p::CUT, 1.0), (p::RES, 0.0), (p::FENV, 0.0), (p::BREATH, 0.0), (p::SUS, 1.0), (p::DRIFT, 0.0), (p::VIB, 0.0), (p::HEAT, 0.0),
        (p::SPORES, 0.0), (p::FOG, 0.0), (p::DRIP, 0.0), (p::BLOOM, 0.0), (p::STRUM, 0.0), (p::LOWCUT, 0.0), (p::WIDTH, 0.0)];
    s.extend_from_slice(more);
    snap(&s)
}
fn render(v: &mut Snap, secs: f32) -> (Vec<f32>, Vec<f32>) {
    let n = (secs * FS) as usize;
    let (mut l, mut r) = (vec![0.0; n], vec![0.0; n]);
    for (a, b) in l.chunks_mut(BLOCK).zip(r.chunks_mut(BLOCK)) {
        v.render(a, b);
    }
    (l, r)
}
/// Renders with the song running from step 0, and says which notes the firefly plays and when (in 16ths).
fn song(v: &mut Snap, bpm: f32, steps: f64, from: f64) -> Vec<(i32, f64)> {
    let per = bpm as f64 / 15.0 / FS as f64 * 32.0;
    let (mut pos, mut out, mut was) = (from, Vec::new(), v.active());
    let mut last = -1;
    while pos < from + steps {
        v.tempo(bpm, pos, true);
        let (mut a, mut b) = ([0.0; 32], [0.0; 32]);
        v.render(&mut a, &mut b);
        let (now, fly) = (v.active(), v.firefly());
        if fly != last {
            out.push((fly, pos));
            last = fly;
        }
        was = was.max(now);
        pos += per;
    }
    out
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
    let j = include_str!("../devices/snap.json");
    let ids: Vec<&str> = j.lines().filter_map(|l| l.trim().strip_prefix("\"id\": \"")).map(|l| l.trim_end_matches(['"', ','])).skip(1).filter(|x| !matches!(*x, "e1" | "e2" | "l1" | "l2")).collect();
    assert_eq!(ids, IDS);
    let d: Vec<f32> = j.lines().filter_map(|l| l.trim().strip_prefix("\"default\": ")).map(|l| l.trim_end_matches(',').parse().unwrap()).collect();
    assert_eq!(d, DEFAULTS);
}

#[test]
fn silence_stays_silent_and_tails_end() {
    // fog, echo and bloom full: nothing without a note, and it all dies away after one
    let mut v = snap(&[(p::FOG, 1.0), (p::DRIP, 1.0), (p::DFB, 1.0), (p::BLOOM, 1.0), (p::BRING, 1.0), (p::HEAT, 1.0), (p::AIR, 1.0)]);
    let (l, r) = render(&mut v, 1.0);
    assert_eq!(peak(&l).max(peak(&r)), 0.0);
    for n in [57u8, 61, 64] {
        v.note_on(n, 1.0);
    }
    let (l, _) = render(&mut v, 1.0);
    for n in [57u8, 61, 64] {
        v.note_off(n);
    }
    render(&mut v, 24.0);
    let (tail, _) = render(&mut v, 1.0);
    println!("playing {:.1} dB, 24 s later {:.1} dB", db(peak(&l)), db(peak(&tail)));
    assert!(peak(&l) > 0.05 && peak(&tail) < 1e-3);
}

#[test]
fn nothing_blows_up() {
    // every plant and wave, hot and resonant, eight loud notes with everything on
    let mut worst = (0.0, String::new());
    for plant in 0..2 {
        for wave in 0..if plant == 1 { 8 } else { 1 } {
            for cut in [0.3, 0.9] {
                let mut v = snap(&[(p::PLANT, plant as f32), (p::WAVE, wave as f32), (p::CUT, cut), (p::RES, 1.0), (p::HEAT, 1.0), (p::BLOOM, 1.0), (p::BRING, 1.0), (p::DRIP, 1.0), (p::DFB, 1.0), (p::SPORES, 1.0), (p::FOG, 1.0), (p::WELL, 1.0), (p::WSIZE, 1.0),
                    (p::BITE, 1.0), (p::THICK, 1.0), (p::TONE, 1.0), (p::AIR, 1.0), (p::SUS, 1.0), (p::LVL, 1.0)]);
                for n in [45u8, 52, 57, 60, 64, 67, 72, 76] {
                    v.note_on(n, 1.0);
                }
                let (l, r) = render(&mut v, 1.5);
                assert!(l.iter().chain(&r).all(|x| x.is_finite()));
                let pk = peak(&l).max(peak(&r));
                if pk > worst.0 {
                    worst = (pk, format!("plant {plant} wave {wave} cut {cut}"));
                }
            }
        }
    }
    println!("worst peak {:.3} ({})", worst.0, worst.1);
    assert!(worst.0 <= 1.0);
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
        for s in &w {
            let t = s + c * a - b;
            b = a;
            a = t;
        }
        let pw = a * a + b * b - c * a * b;
        let f = k as f64 * bin;
        let h = (f / f0 as f64).round();
        if h >= 1.0 && (f - h * f0 as f64).abs() / bin <= 5.0 { on += pw } else { off += pw }
    }
    (10.0 * (off / on).log10()) as f32
}

#[test]
fn high_notes_stay_clean() {
    let hz = |n: u8| 440.0 * 2f32.powf((n as f32 - 69.0) / 12.0);
    let mut cases: Vec<(String, Vec<(usize, f32)>, u8, f32)> = vec![
        ("saw, C6".into(), vec![(p::TONE, 0.84)], 84, -55.0),
        ("thin pulse, C7".into(), vec![(p::TONE, 0.1)], 96, -45.0),
    ];
    for (w, limit) in [-40.0, -40.0, -40.0, -40.0, -40.0, -35.0, -35.0, -35.0].into_iter().enumerate() {
        cases.push((format!("pitcher wave {w}, C6"), vec![(p::PLANT, 1.0), (p::WAVE, w as f32), (p::TONE, 1.0)], 84, limit));
    }
    let mut bad = Vec::new();
    for (what, s, n, limit) in cases {
        let mut v = plain(&s);
        v.note_on(n, 1.0);
        let (l, _) = render(&mut v, 0.5);
        let a = alias_db(&l[9600..], hz(n));
        println!("{what}: {a:.1} dB (limit {limit})");
        if a > limit { bad.push(what) }
    }
    assert!(bad.is_empty(), "{bad:?}");
}

#[test]
fn pitcher_waves_have_no_dc_and_differ() {
    let mut seen: Vec<Vec<f32>> = Vec::new();
    for w in 0..8 {
        for a in [0.0, 0.5, 1.0] {
            let x: Vec<f32> = (0..1000).map(|i| pd(w, i as f32 / 1000.0, a, 0.002)).collect();
            let dc = x.iter().sum::<f32>() / 1000.0;
            assert!(dc.abs() < 0.12 && peak(&x) < 2.1, "wave {w} at {a}: dc {dc}, peak {}", peak(&x));
            if a == 0.5 {
                assert!(seen.iter().all(|y| x.iter().zip(y).map(|(p, q)| (p - q).abs()).sum::<f32>() > 40.0), "wave {w} sounds like another one");
                seen.push(x);
            }
        }
    }
}

#[test]
fn chords_move_the_fewest_keys() {
    assert_eq!(chord(60, 1, 0, None).notes(), [60, 64, 67]);
    assert_eq!(chord(60, 1, 1, None).notes(), [60, 67, 76]);
    assert_eq!(chord(60, 1, 2, None).notes(), [60, 67, 76, 84]);
    // C → G: the nearest G chord is B D G, not G B D
    let c = chord(60, 1, 0, None);
    let g = chord(67, 1, 0, Some(&c));
    assert_eq!(g.notes(), [59, 62, 67]);
    // every jar, voicing and move: never farther than the root position, and the same notes
    for jar in 1..7 {
        for vo in 0..3 {
            for a in 48..60 {
                for b in 48..60 {
                    let prev = chord(a, jar, vo, None);
                    let (near, root) = (chord(b, jar, vo, Some(&prev)), chord(b, jar, vo, None));
                    assert!(near.moved(&prev) <= root.moved(&prev));
                    let pcs = |c: &fwm_engine::devices::snap::Chord| { let mut x: Vec<i32> = c.notes().iter().map(|n| n.rem_euclid(12)).collect(); x.sort(); x };
                    assert_eq!(pcs(&near), pcs(&root));
                }
            }
        }
    }
    // in the instrument: one key = the chord, let go = all of it
    let mut v = plain(&[(p::CHORD, 2.0)]);
    v.note_on(57, 0.8);
    render(&mut v, 0.05);
    let (n, k) = v.sounding();
    assert_eq!(n[..k], [57, 60, 64]);
    v.note_off(57);
    render(&mut v, 0.05);
    assert_eq!(v.sounding().1, 0);
}

#[test]
fn strum_rolls_the_chord_in() {
    let mut v = plain(&[(p::CHORD, 1.0), (p::STRUM, 1.0)]);
    render(&mut v, 0.1); // the knob glides
    v.note_on(60, 0.8);
    let mut at = Vec::new();
    for i in 0..40 {
        render(&mut v, 0.005);
        at.push((v.sounding().1, i * 5));
    }
    let ms = |k: usize| at.iter().find(|x| x.0 >= k).unwrap().1;
    println!("notes at {} / {} / {} ms", ms(1), ms(2), ms(3));
    assert!(ms(1) < 10 && (60..95).contains(&ms(2)) && (135..170).contains(&ms(3)));
    // let go early: the rest never sounds
    let mut v = plain(&[(p::CHORD, 1.0), (p::STRUM, 1.0)]);
    render(&mut v, 0.1);
    v.note_on(60, 0.8);
    render(&mut v, 0.02);
    v.note_off(60);
    render(&mut v, 0.2);
    assert_eq!(v.sounding().1, 0);
}

#[test]
fn the_firefly_keeps_its_path_and_the_songs_grid() {
    let run = |mode: f32, oct: f32, rate: f32| {
        let mut v = plain(&[(p::ARP, 1.0), (p::MODE, mode), (p::OCT, oct), (p::RATE, rate)]);
        for n in [64u8, 60, 67] {
            v.note_on(n, 0.8);
        }
        song(&mut v, 120.0, 8.0, 0.0)
    };
    let notes = |x: &[(i32, f64)]| x.iter().filter(|y| y.0 >= 0).map(|y| y.0).collect::<Vec<_>>();
    assert_eq!(notes(&run(0.0, 0.0, 1.0))[..6], [60, 64, 67, 60, 64, 67]);
    assert_eq!(notes(&run(1.0, 1.0, 1.0))[..6], [79, 76, 72, 67, 64, 60]);
    assert_eq!(notes(&run(3.0, 0.0, 1.0))[..4], [64, 60, 67, 64]);
    let r = run(2.0, 2.0, 1.0);
    assert!(r.windows(2).all(|w| w[0].0 != w[1].0) && r.len() >= 7);
    // on the grid: every step starts within a block of its 16th; triplets three to an eighth
    for (rate, len) in [(0.0, 2.0), (1.0, 1.0), (2.0, 2.0 / 3.0), (3.0, 0.5)] {
        let x = run(0.0, 0.0, rate);
        assert!((x.len() as f64 - 8.0 / len).abs() <= 1.0, "rate {rate}: {} steps", x.len());
        for (_, at) in &x {
            let off = (at / len - (at / len).round()).abs() * len;
            assert!(off < 0.02, "rate {rate}: a step at {at:.3}");
        }
    }
    // pressed late in a step: it waits for the next one
    let mut v = plain(&[(p::ARP, 1.0)]);
    song(&mut v, 120.0, 0.6, 0.0);
    v.note_on(60, 0.8);
    let x = song(&mut v, 120.0, 2.0, 0.6);
    assert!((x[0].1 - 0.6).abs() > 0.3 || x[0].0 < 0, "{x:?}");
}

#[test]
fn hold_keeps_the_chord_until_new_hands() {
    let mut v = plain(&[(p::ARP, 1.0), (p::HOLD, 1.0)]);
    v.note_on(60, 0.8);
    v.note_on(64, 0.8);
    render(&mut v, 0.2);
    v.note_off(60);
    v.note_off(64);
    render(&mut v, 1.0);
    assert!(v.active() > 0 && [60, 64].contains(&v.firefly()));
    v.note_on(65, 0.8);
    v.note_off(65);
    render(&mut v, 0.6);
    assert_eq!(v.firefly(), 65);
    v.set_param(p::HOLD, 0.0);
    render(&mut v, 3.0);
    assert_eq!(v.active(), 0);
    // switched on under a held key: it keeps that one
    v.note_on(62, 0.8);
    v.set_param(p::HOLD, 1.0);
    v.note_off(62);
    render(&mut v, 1.0);
    assert_eq!(v.firefly(), 62);
}

#[test]
fn the_echo_is_in_time() {
    // a short pluck at 120 bpm, echo on 1/8: the repeat 0.25 s later
    let mut v = plain(&[(p::DRIP, 1.0), (p::DTIME, 2.0), (p::DFB, 0.0), (p::SUS, 0.0), (p::DEC, 0.1), (p::REL, 0.1)]);
    render(&mut v, 3.0);
    v.note_on(72, 1.0);
    let (l, _) = render(&mut v, 0.6);
    let loud = |a: f32| rms(&l[(a * FS) as usize..((a + 0.03) * FS) as usize]);
    println!("note {:.1} dB, before the echo {:.1}, echo {:.1}", db(loud(0.0)), db(loud(0.2)), db(loud(0.252)));
    assert!(loud(0.252) > 4.0 * loud(0.2));
}

#[test]
fn bloom_rings_after_the_note_and_chorus_is_wide() {
    let after = |b: f32| {
        let mut v = plain(&[(p::BLOOM, b), (p::BRING, 0.8), (p::REL, 0.0), (p::SUS, 1.0)]);
        v.note_on(57, 1.0);
        render(&mut v, 0.5);
        v.note_off(57);
        render(&mut v, 0.3);
        rms(&render(&mut v, 0.3).0)
    };
    println!("after the note: without {:.1} dB, with bloom {:.1} dB", db(after(0.0)), db(after(1.0)));
    assert!(after(1.0) > 0.003 && after(0.0) < 1e-4);
    let side = |s: f32| {
        let mut v = plain(&[(p::SPORES, s)]);
        v.note_on(57, 1.0);
        let (l, r) = render(&mut v, 1.0);
        let d: Vec<f32> = l.iter().zip(&r).map(|(a, b)| a - b).collect();
        rms(&d) / rms(&l)
    };
    assert!(side(0.0) < 0.01 && side(1.0) > 0.3, "{} {}", side(0.0), side(1.0));
}

#[test]
fn the_snap_bites_and_stealing_does_not_click() {
    // the first 6 ms have more top with the snap than without
    let top = |b: f32| {
        let mut v = plain(&[(p::BITE, b), (p::CUT, 0.4)]);
        v.note_on(60, 0.8);
        let (l, _) = render(&mut v, 0.006);
        l.windows(2).map(|w| (w[1] - w[0]).abs()).sum::<f32>()
    };
    println!("snap: {:.2} → {:.2}", top(0.0), top(1.0));
    assert!(top(1.0) > 1.5 * top(0.0));
    let mut v = plain(&[(p::CUT, 0.5), (p::REL, 0.9)]);
    for n in 0..10u8 {
        v.note_on(48 + 3 * n, 1.0);
    }
    let jump = |x: &[f32]| x.windows(2).fold(0.0f32, |a, w| a.max((w[1] - w[0]).abs()));
    let steady = jump(&render(&mut v, 0.4).0[4800..]);
    v.note_on(80, 1.0);
    let at = jump(&render(&mut v, 0.05).0);
    println!("largest step: steady {steady:.4}, stealing {at:.4}");
    assert!(at < steady * 1.7);
}

#[test]
fn cpu_budget() {
    for (what, plant) in [("Flytrap", 0.0), ("Pitcher", 1.0)] {
        let mut v = snap(&[(p::PLANT, plant), (p::THICK, 1.0), (p::SUS, 1.0), (p::FOG, 0.5), (p::BLOOM, 0.6), (p::DRIP, 0.5), (p::SPORES, 1.0), (p::TONE, 0.6), (p::WELL, 0.6)]);
        for n in 0..10u8 {
            v.note_on(48 + 3 * n, 0.9);
        }
        let t = std::time::Instant::now();
        render(&mut v, 2.0);
        let share = t.elapsed().as_secs_f32() / 2.0;
        println!("{what}, ten voices, everything on: {:.1}% of real time (native)", share * 100.0);
        assert!(share < 0.35);
    }
    assert_eq!(CHOICES.len(), p::COUNT);
}

#[test]
fn the_well_echoes_and_runs_dry() {
    let after = |well: f32, size: f32| {
        let mut v = plain(&[(p::WELL, well), (p::WSIZE, size), (p::REL, 0.0)]);
        v.note_on(69, 1.0);
        render(&mut v, 0.5);
        v.note_off(69);
        render(&mut v, 0.7);
        let near = rms(&render(&mut v, 0.3).0);
        render(&mut v, 16.0);
        (near, peak(&render(&mut v, 0.5).0))
    };
    let (dry, small, big) = (after(0.0, 0.5), after(0.7, 0.1), after(0.7, 0.8));
    println!("0.7 s after the note: dry {:.1} dB, small well {:.1}, big well {:.1}; 17 s later {:.1}", db(dry.0), db(small.0), db(big.0), db(big.1));
    assert!(dry.0 < 1e-5 && big.0 > 0.003 && big.0 > 5.0 * small.0 && big.1 < 1e-6);
}

#[test]
fn links_move_what_they_should() {
    let lowest_highest = |v: &mut Snap, i: usize, secs: f32| {
        let (mut lo, mut hi) = (1.0f32, 0.0f32);
        for _ in 0..(secs * 200.0) as usize {
            render(v, 0.005);
            lo = lo.min(v.effective()[i]);
            hi = hi.max(v.effective()[i]);
        }
        (lo, hi)
    };
    // an LFO swings both ways around the knob, an envelope pushes up and comes back
    let mut v = plain(&[(p::CUT, 0.5), (p::L1R, 0.7)]);
    v.set_route(0, ModSource::Lfo1, p::CUT, 0.4).unwrap();
    let (lo, hi) = lowest_highest(&mut v, p::CUT, 2.0);
    assert!((lo - 0.3).abs() < 0.02 && (hi - 0.7).abs() < 0.02, "{lo} {hi}");
    v.clear_route(0);
    render(&mut v, 0.1);
    assert!((v.effective()[p::CUT] - 0.5).abs() < 1e-3);
    v.set_route(1, ModSource::Env1, p::TONE, 0.3).unwrap();
    let rest = v.effective()[p::TONE];
    v.note_on(60, 0.8);
    let (_, hi) = lowest_highest(&mut v, p::TONE, 0.2);
    v.note_off(60);
    render(&mut v, 12.0);
    assert!((hi - rest - 0.3).abs() < 0.03 && (v.effective()[p::TONE] - rest).abs() < 0.01, "{rest} {hi}");
    // not itself, not a choice, not a source it has not; another bug's settings are fine
    for (s, t) in [(ModSource::Lfo1, p::L1R), (ModSource::Env2, p::E2S), (ModSource::Lfo1, p::PLANT), (ModSource::Lfo3, p::CUT), (ModSource::Lfo, p::CUT)] {
        assert!(v.set_route(2, s, t, 0.5).is_err());
    }
    assert!(v.set_route(2, ModSource::Lfo2, p::L1R, 0.5).is_ok());
}

#[test]
fn an_lfo_in_time_is_on_the_songs_grid_and_a_square_does_not_click() {
    let mut v = plain(&[(p::L1W, 2.0), (p::L1Y, 1.0), (p::L1D, 4.0)]); // a falling saw, one beat long
    for _ in 0..4 {
        song(&mut v, 120.0, 0.1, 8.0);
        assert!(v.mod_source_value(ModSource::Lfo1) > 0.9);
        song(&mut v, 120.0, 0.05, 11.9);
        assert!(v.mod_source_value(ModSource::Lfo1) < -0.9);
    }
    // a square on the level: the loudest step stays near the wave's own
    let step = |depth: f32| {
        let mut v = plain(&[(p::CUT, 0.2), (p::L1W, 3.0), (p::L1R, 0.8), (p::LVL, 0.6)]);
        v.set_route(0, ModSource::Lfo1, p::LVL, depth).unwrap();
        v.note_on(48, 0.8);
        render(&mut v, 0.3);
        let (l, _) = render(&mut v, 1.0);
        l.windows(2).fold(0.0f32, |a, w| a.max((w[1] - w[0]).abs())) / peak(&l)
    };
    println!("largest step / peak: still {:.4}, square on the level {:.4}", step(0.0), step(0.6));
    assert!(step(0.6) < 1.6 * step(0.0));
}

#[test]
fn a_free_running_envelope_loops_in_time_and_each_note_restarts_the_other() {
    // attack 1/16, decay 1/8, release 1/16, sustain 0: at 120 bpm a loop is 1/16 + 1/8 = 0.375 s, with nothing played
    let set = [(p::E1M, 1.0), (p::E1Y, 1.0), (p::E1A, 0.2), (p::E1D, 0.3), (p::E1S, 0.0), (p::E1R, 0.2)];
    let mut v = plain(&set);
    v.tempo(120.0, 0.0, false);
    let (mut was, mut tops, mut up) = (0.0, Vec::new(), true);
    for i in 0..3000 {
        render(&mut v, 0.001);
        let x = v.mod_source_value(ModSource::Env1);
        if up && x < was && was > 0.9 { tops.push(i); }
        if x != was { up = x > was; }
        was = x;
    }
    println!("tops at {tops:?} ms");
    assert!(tops.len() >= 6 && tops.windows(2).all(|w| (w[1] - w[0] - 375i32).abs() < 25));
    // Each note: silent until played, and a second note starts it again under a held one
    let mut v = plain(&[(p::E1A, 0.0), (p::E1D, 0.3), (p::E1S, 0.0)]);
    render(&mut v, 0.2);
    assert_eq!(v.mod_source_value(ModSource::Env1), 0.0);
    v.note_on(48, 0.8);
    render(&mut v, 1.0);
    let low = v.mod_source_value(ModSource::Env1);
    v.note_on(52, 0.8);
    let mut top = 0.0f32;
    for _ in 0..60 {
        render(&mut v, 0.001);
        top = top.max(v.mod_source_value(ModSource::Env1));
    }
    println!("before the second note {low:.3}, after it {top:.3}");
    assert!(low < 0.2 && top > 0.6);
}

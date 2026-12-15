//! VA_BEER tests: the sound guarantees of the mock-up's `?selftest` (design/kit/vabeer.html), the aliasing limits
//! measured before the port (docs/VABEER.md, "Sound check"), no click on stealing, and the CPU budget.
//! `cargo test --release --test vabeer -- --nocapture` prints the numbers.

use fwm_engine::device::{Device, ModSource};
use fwm_engine::devices::vabeer::{lfo_hz, p, phys, route_allowed, VaBeer, CHOICES, DEFAULTS, IDS, RANGE, SYNC_BEATS};
use fwm_engine::BLOCK;

const FS: f32 = 48_000.0;

fn idx(id: &str) -> usize {
    IDS.iter().position(|x| *x == id).unwrap_or_else(|| panic!("no param {id}"))
}
/// Sets a param by its physical value (enums: the index).
fn set(v: &mut VaBeer, id: &str, x: f32) {
    let i = idx(id);
    let n = if CHOICES[i] != 0 {
        x
    } else {
        let (lo, hi, e) = RANGE[i];
        if e { (x / lo).ln() / (hi / lo).ln() } else { (x - lo) / (hi - lo) }
    };
    v.set_param(i, n);
}
fn beer(settings: &[(&str, f32)]) -> VaBeer {
    let mut v = VaBeer::new(FS);
    v.prepare(FS);
    for (k, x) in settings {
        set(&mut v, k, *x);
    }
    v
}
fn render(v: &mut VaBeer, secs: f32) -> (Vec<f32>, Vec<f32>) {
    let n = (secs * FS) as usize;
    let (mut l, mut r) = (vec![0.0; n], vec![0.0; n]);
    for (a, b) in l.chunks_mut(BLOCK).zip(r.chunks_mut(BLOCK)) {
        v.render(a, b);
    }
    (l, r)
}
fn rms(x: &[f32]) -> f32 {
    (x.iter().map(|v| v * v).sum::<f32>() / x.len().max(1) as f32).sqrt()
}
fn peak(x: &[f32]) -> f32 {
    x.iter().fold(0.0f32, |a, v| a.max(v.abs()))
}
fn diff(a: &[f32], b: &[f32]) -> f32 {
    (a.iter().zip(b).map(|(x, y)| (x - y) * (x - y)).sum::<f32>() / a.len() as f32).sqrt()
}
/// Plain, steady settings: no effects, no sway, no lamp, no buzz, dry filters, full sustain.
fn plain() -> Vec<(&'static str, f32)> {
    let mut s = vec![("d1t", 0.0), ("d2t", 0.0), ("lamp", 0.0), ("blush", 0.0), ("foam", 0.0), ("wet1", 0.0), ("wet2", 0.0), ("drive", 0.0),
        ("aA", 0.002), ("aS", 1.0), ("cA", 0.002), ("cS", 1.0), ("d1z", 0.0), ("d2z", 0.0), ("d1h", 0.0), ("d2h", 0.0)];
    for o in ["a0fx", "a1fx", "a2fx", "b0fx", "b1fx", "b2fx"] {
        s.push((o, 0.0));
    }
    s
}
fn with(mut base: Vec<(&'static str, f32)>, more: &[(&'static str, f32)]) -> Vec<(&'static str, f32)> {
    base.extend_from_slice(more);
    base
}
fn note(settings: &[(&str, f32)], n: u8, secs: f32) -> (Vec<f32>, Vec<f32>) {
    let mut v = beer(settings);
    v.note_on(n, 0.9);
    render(&mut v, secs)
}

#[test]
fn manifest_matches_the_engine() {
    let json = std::fs::read_to_string(concat!(env!("CARGO_MANIFEST_DIR"), "/devices/vabeer.json")).unwrap();
    let params = json.split("\"modSources\"").next().unwrap();
    let ids: Vec<String> = params.split("{\"id\": \"").skip(1).map(|s| s.split('"').next().unwrap().to_string()).collect();
    assert_eq!(ids, IDS.iter().map(|s| s.to_string()).collect::<Vec<_>>());
    let defs: Vec<f32> = params.split("\"default\": ").skip(1).map(|s| s.split(|c: char| c == ',' || c == '}').next().unwrap().trim().parse().unwrap()).collect();
    assert_eq!(defs.len(), DEFAULTS.len());
    for (a, b) in defs.iter().zip(DEFAULTS.iter()) {
        assert!((a - b).abs() < 1e-6, "default {a} vs {b}");
    }
}

#[test]
fn every_drink_sounds_at_a_similar_level_and_stays_finite() {
    for k in 0..7 {
        let s = with(plain(), &[("d1k", k as f32), ("d1h", 0.4), ("d1z", 0.3), ("v2", 0.0)]);
        let (l, r) = note(&s, 57, 0.6);
        let e = rms(&l[9600..]).hypot(rms(&r[9600..]));
        println!("drink {k}: rms {e:.3}, peak {:.3}", peak(&l).max(peak(&r)));
        assert!(l.iter().chain(&r).all(|x| x.is_finite()));
        assert!(e > 0.03 && e < 0.5, "drink {k} level {e}");
    }
}

#[test]
fn in_tune() {
    // the left drinker, a plain saw, alone and centred
    let s = with(plain(), &[("d1k", 0.0), ("v2", 0.0), ("dist", 0.5)]);
    for n in [45u8, 57, 69] {
        let (l, _) = note(&s, n, 0.8);
        let x = &l[9600..];
        let mut cross = vec![];
        for i in 1..x.len() {
            if x[i - 1] > 0.0 && x[i] <= 0.0 {
                cross.push(i as f32 - 1.0 + x[i - 1] / (x[i - 1] - x[i]));
            }
        }
        let f = FS * (cross.len() - 1) as f32 / (cross[cross.len() - 1] - cross[0]);
        let want = 440.0 * 2f32.powf((n as f32 - 69.0) / 12.0);
        let cents = 1200.0 * (f / want).log2();
        println!("note {n}: {f:.2} Hz ({cents:+.2} ct)");
        assert!(cents.abs() < 2.0);
    }
}

#[test]
fn apart_is_stereo_and_close_is_mono() {
    // the left drinker alone: apart he stands on the left, in the middle he is centred
    let side = |d: f32| {
        let (l, r) = note(&with(plain(), &[("d1k", 0.0), ("v2", 0.0), ("dist", d)]), 57, 0.5);
        rms(&l[4800..]) / rms(&r[4800..])
    };
    let (apart, mid) = (side(0.0), side(0.5));
    println!("left drinker, left/right level: apart {apart:.2}, middle {mid:.3}");
    assert!(apart > 3.0 && (mid - 1.0).abs() < 0.01);
}

#[test]
fn merge_modes_differ_and_fade_in_from_the_middle() {
    let s = with(plain(), &[("d1k", 0.0), ("d2k", 0.0), ("d1h", 0.0), ("d2h", 1.0), ("d2g", 2.0)]);
    for mm in 0..4 {
        let at = |d: f32| note(&with(s.clone(), &[("mm", mm as f32), ("dist", d)]), 57, 0.5).0;
        let (mid, step, close) = (at(0.5), at(0.53), at(1.0));
        let near = diff(&mid[9600..], &step[9600..]);
        let full = diff(&mid[9600..], &close[9600..]);
        println!("merge {mm}: up close changes {:.0}% of the middle, a step past it {:.1}% of that", full / rms(&mid[9600..]) * 100.0, near / full * 100.0);
        assert!(full > rms(&mid[9600..]) * 0.15, "merge {mm} does something up close");
        assert!(near < full * 0.12, "merge {mm} fades in");
    }
}

#[test]
fn each_drinker_has_its_own_volume_filter_and_effects() {
    let s = with(plain(), &[("d1k", 0.0), ("d2k", 0.0), ("dist", 0.5)]);
    let e = |x: &(Vec<f32>, Vec<f32>)| rms(&x.0[9600..]).hypot(rms(&x.1[9600..]));
    // volumes
    let both = e(&note(&s, 57, 0.4));
    let none = e(&note(&with(s.clone(), &[("v1", 0.0), ("v2", 0.0)]), 57, 0.4));
    let half = e(&note(&with(s.clone(), &[("v1", 0.5), ("v2", 0.5)]), 57, 0.4));
    println!("volumes: both {both:.3}, half {half:.3}, none {none:.6}");
    assert!(none < 1e-5 && half < both * 0.4);
    // the left sunglasses only touch the left drinker
    let dark = with(s.clone(), &[("wet1", 1.0), ("cut1", 0.1)]);
    let left_only = e(&note(&with(dark.clone(), &[("v2", 0.0)]), 57, 0.4)) / e(&note(&with(s.clone(), &[("v2", 0.0)]), 57, 0.4));
    let right_only = e(&note(&with(dark, &[("v1", 0.0)]), 57, 0.4)) / e(&note(&with(s.clone(), &[("v1", 0.0)]), 57, 0.4));
    println!("left sunglasses dark: left drinker x{left_only:.2}, right drinker x{right_only:.3}");
    assert!(left_only < 0.5 && (right_only - 1.0).abs() < 0.02);
    // a reverb in the left brain: the left drinker rings on after the note, the right one does not
    let rev = with(s, &[("a2fx", 1.0), ("a2", 1.0)]);
    let tail = |v1: f32, v2: f32| {
        let mut v = beer(&with(rev.clone(), &[("v1", v1), ("v2", v2), ("aR", 0.02), ("cR", 0.02)]));
        v.note_on(57, 0.9);
        render(&mut v, 0.3);
        v.note_off(57);
        let (l, r) = render(&mut v, 0.6);
        rms(&l[9600..]).hypot(rms(&r[9600..]))
    };
    let (lt, rt) = (tail(1.0, 0.0), tail(0.0, 1.0));
    println!("after the note: left (reverb) {lt:.4}, right {rt:.6}");
    assert!(lt > 0.003 && rt < 1e-4);
}

#[test]
fn every_effect_does_something_and_stays_bounded() {
    for fx in 1..7 {
        let s = with(plain(), &[("d1k", 0.0), ("v2", 0.0), ("dist", 0.5), ("a0fx", fx as f32), ("a0", 0.8)]);
        let dry = note(&with(plain(), &[("d1k", 0.0), ("v2", 0.0), ("dist", 0.5)]), 57, 0.8).0;
        let (l, r) = note(&s, 57, 0.8);
        let d = diff(&l[9600..], &dry[9600..]) / rms(&dry[9600..]);
        println!("effect {fx}: changes {:.0}%, peak {:.2}", d * 100.0, peak(&l).max(peak(&r)));
        assert!(d > 0.05 && l.iter().chain(&r).all(|x| x.is_finite() && x.abs() <= 1.0), "effect {fx}");
    }
}

#[test]
fn headroom_before_the_limiter_and_the_limiter_holds() {
    // one note at the harshest settings stays under the limiter
    let mut worst = (0.0f32, String::new());
    for k in 0..7 {
        for mm in 0..4 {
            for (res, drive) in [(0.95, 1.0), (0.0, 1.0), (0.95, 0.0)] {
                for dist in [0.0, 1.0] {
                    let s = [("d1k", k as f32), ("d2k", k as f32), ("mm", mm as f32), ("dist", dist), ("res1", res), ("res2", res), ("drive", drive),
                        ("cut1", 0.5), ("cut2", 0.5), ("d1h", 1.0), ("d2h", 1.0), ("d1z", 1.0), ("d2z", 0.0), ("foam", 1.0), ("blush", 1.0), ("lamp", 1.0),
                        ("a0fx", 0.0), ("a1fx", 0.0), ("a2fx", 0.0), ("b0fx", 0.0), ("b1fx", 0.0), ("b2fx", 0.0)];
                    let mut v = beer(&s);
                    v.bypass_limiter = true;
                    v.note_on(45, 1.0);
                    let (l, r) = render(&mut v, 0.4);
                    let pk = peak(&l).max(peak(&r));
                    if pk > worst.0 {
                        worst = (pk, format!("drink {k} merge {mm} res {res} drive {drive} dist {dist}"));
                    }
                }
            }
        }
    }
    println!("one note, worst peak before the limiter: {:.2} ({})", worst.0, worst.1);
    assert!(worst.0 < 0.95);
    // eight loud notes through Rowdy, Chorus and Delay in both drinkers: the limiter holds
    let s = [("d1k", 3.0), ("d2k", 3.0), ("res1", 0.9), ("res2", 0.9), ("cut1", 0.5), ("cut2", 0.5), ("dist", 0.5), ("a0fx", 6.0), ("a0", 1.0), ("a1fx", 4.0), ("a1", 1.0),
        ("a2fx", 2.0), ("a2", 1.0), ("b0fx", 6.0), ("b0", 1.0), ("b1fx", 4.0), ("b1", 1.0), ("b2fx", 2.0), ("b2", 1.0)];
    let mut v = beer(&s);
    for n in [45u8, 52, 57, 60, 64, 67, 72, 76] {
        v.note_on(n, 1.0);
    }
    let (l, r) = render(&mut v, 1.2);
    let pk = peak(&l).max(peak(&r));
    println!("eight loud notes through effects: peak {pk:.3}");
    assert!(pk <= 1.0 && l.iter().all(|x| x.is_finite()));
}

#[test]
fn boxes_sync_free_retrig_and_links() {
    // sync choices: 11, 64 beats … 1/64
    assert_eq!(SYNC_BEATS.len(), 11);
    assert!((lfo_hz(0.0, true, 120.0) - 2.0 / 64.0).abs() < 1e-6 && (lfo_hz(1.0, true, 120.0) - 32.0).abs() < 1e-4);
    // links: a box may move anything you drag except its own settings and the choices
    assert!(route_allowed(ModSource::Lfo1, p::V1) && route_allowed(ModSource::Lfo3, p::L1R) && route_allowed(ModSource::Env1, p::E2A));
    assert!(!route_allowed(ModSource::Lfo1, p::L1R) && !route_allowed(ModSource::Env2, p::E2D) && !route_allowed(ModSource::Lfo1, p::D1K) && !route_allowed(ModSource::Lfo1, p::RES1));
    assert!(!route_allowed(ModSource::Lfo, p::V1), "the classic sources are not VA_BEER's");
    // an LFO linked to the left volume swings it; the set value stays
    let mut v = beer(&with(plain(), &[("l1s", 2.0), ("l1m", 1.0), ("l1r", 0.6)]));
    v.set_route(0, ModSource::Lfo1, p::V1, 1.0).unwrap();
    v.note_on(57, 0.9);
    let (mut lo, mut hi) = (1.0f32, 0.0f32);
    for _ in 0..200 {
        render(&mut v, 0.01);
        let e = v.effective()[p::V1];
        lo = lo.min(e);
        hi = hi.max(e);
    }
    println!("LFO 1 → left volume: {lo:.2} … {hi:.2} (set {})", v.param(p::V1));
    assert!(hi - lo > 0.4 && (v.param(p::V1) - 1.0).abs() < 1e-6);
    // ENV retrig: a note starts it, letting go ends it; free run loops on its own
    let mut v = beer(&[("e1A", 0.05), ("e1S", 0.5), ("e1R", 0.05)]);
    v.note_on(57, 0.9);
    render(&mut v, 0.2);
    let up = v.mod_source_value(ModSource::Env1);
    v.note_off(57);
    render(&mut v, 0.5);
    let down = v.mod_source_value(ModSource::Env1);
    println!("ENV 1 retrig: {up:.2} → {down:.3}");
    assert!(up > 0.4 && down < 0.01);
    let mut v = beer(&[("e2m", 1.0), ("e2A", 0.1), ("e2D", 0.2), ("e2R", 0.2)]);
    let (mut lo, mut hi) = (1.0f32, 0.0f32);
    for _ in 0..300 {
        render(&mut v, 0.01);
        let e = v.mod_source_value(ModSource::Env2);
        lo = lo.min(e);
        hi = hi.max(e);
    }
    println!("ENV 2 free run: {lo:.2} … {hi:.2}");
    assert!(hi > 0.9 && lo < 0.1);
    // a synced ENV: its decay at the far end is 64 beats (32 s at 120 bpm); a box can move another box
    assert!((phys(p::E1D, 1.0) - 16.0).abs() < 1e-3);
}

/// Energy away from the harmonics of f0, in dB below the energy on them, counting what lands below 12 kHz.
fn alias_db(x: &[f32], f0: f32) -> f32 {
    let n = 1 << 15;
    let mean = x[..n].iter().sum::<f32>() / n as f32;
    let x: Vec<f32> = x[..n].iter().map(|v| v - mean).collect();
    let mut re: Vec<f64> = (0..n).map(|i| {
        let w = 0.35875 - 0.48829 * (2.0 * std::f64::consts::PI * i as f64 / n as f64).cos() + 0.14128 * (4.0 * std::f64::consts::PI * i as f64 / n as f64).cos()
            - 0.01168 * (6.0 * std::f64::consts::PI * i as f64 / n as f64).cos();
        x[i] as f64 * w
    }).collect();
    let mut im = vec![0.0f64; n];
    let mut j = 0;
    for i in 1..n {
        let mut b = n >> 1;
        while j & b != 0 {
            j ^= b;
            b >>= 1;
        }
        j ^= b;
        if i < j {
            re.swap(i, j);
            im.swap(i, j);
        }
    }
    let mut len = 2;
    while len <= n {
        let a = -2.0 * std::f64::consts::PI / len as f64;
        for i in (0..n).step_by(len) {
            for k in 0..len / 2 {
                let (c, s) = ((a * k as f64).cos(), (a * k as f64).sin());
                let (ur, ui) = (re[i + k], im[i + k]);
                let (vr, vi) = (re[i + k + len / 2] * c - im[i + k + len / 2] * s, re[i + k + len / 2] * s + im[i + k + len / 2] * c);
                re[i + k] = ur + vr;
                im[i + k] = ui + vi;
                re[i + k + len / 2] = ur - vr;
                im[i + k + len / 2] = ui - vi;
            }
        }
        len <<= 1;
    }
    let bin = FS as f64 / n as f64;
    let (mut on, mut off) = (0.0, 0.0);
    for k in 2..n / 2 {
        let f = k as f64 * bin;
        let pw = re[k] * re[k] + im[k] * im[k];
        let h = (f / f0 as f64).round();
        if h >= 1.0 && (f - h * f0 as f64).abs() / bin <= 4.0 {
            on += pw;
        } else if f < 12000.0 {
            off += pw;
        }
    }
    if std::env::var("SPEC").is_ok() {
        let mut top: Vec<(f64, f64)> = (2..n / 2).map(|k| (k as f64 * bin, re[k] * re[k] + im[k] * im[k])).filter(|(f, _)| { let h = (f / f0 as f64).round(); !(h >= 1.0 && (f - h * f0 as f64).abs() / bin <= 4.0) && *f < 12000.0 }).collect();
        top.sort_by(|a, b| b.1.partial_cmp(&a.1).unwrap());
        for (f, pw) in top.iter().take(6) { println!("  {:.0} Hz ({:.2} harmonics) {:.1} dB", f, f / f0 as f64, 10.0 * (pw / on).log10()); }
    }
    (10.0 * (off / on).log10()) as f32
}

#[test]
fn aliasing_stays_under_the_limits() {
    // the left drinker alone, dry, steady; measured after the attack
    let s = with(plain(), &[("v2", 0.0), ("dist", 0.5), ("aA", 0.001)]);
    let hz = |n: u8| 440.0 * 2f32.powf((n as f32 - 69.0) / 12.0);
    // [what, settings, note, limit dB] — limits from the measurements in docs/VABEER.md (mock-up: −18 … −51 dB)
    let cases: Vec<(&str, Vec<(&str, f32)>, u8, f32)> = vec![
        ("Lager saw, C6", vec![("d1k", 0.0)], 84, -60.0),
        ("Lager thin pulse, C7", vec![("d1k", 0.0), ("d1h", 1.0)], 96, -55.0),
        ("Stout folded, C7", vec![("d1k", 1.0), ("d1h", 1.0)], 96, -50.0),
        ("IPA sync x3.4, C6", vec![("d1k", 2.0), ("d1h", 0.4)], 84, -50.0),
        ("Same round, C6", vec![("v2", 1.0), ("v1", 0.0), ("mm", 3.0), ("dist", 1.0), ("d2k", 0.0), ("d2g", 1.0)], 84, -45.0),
        ("Cheers, C6", vec![("mm", 1.0), ("dist", 1.0), ("d2k", 0.0), ("d2g", 0.0), ("v2", 1.0)], 84, -45.0),
        ("Arm in arm, C6", vec![("mm", 2.0), ("dist", 1.0), ("d2k", 0.0), ("v2", 1.0)], 84, -40.0),
        ("full drive, C6", vec![("d1k", 0.0), ("drive", 1.0)], 84, -40.0),
    ];
    for (what, more, n, limit) in cases {
        let st = with(s.clone(), &more);
        let (l, r) = note(&st, n, 1.0);
        let x: Vec<f32> = l.iter().zip(&r).map(|(a, b)| a + b).collect();
        let a = alias_db(&x[9600..], hz(n));
        println!("{what}: {a:.1} dB (limit {limit})");
        assert!(a < limit, "{what}: {a:.1} dB");
    }
}

#[test]
fn stealing_a_voice_does_not_click() {
    let s = with(plain(), &[("d1k", 4.0), ("d2k", 4.0), ("aR", 2.0), ("cR", 2.0)]);
    let mut v = beer(&s);
    for n in [48u8, 52, 55, 59, 62, 65, 69, 72] {
        v.note_on(n, 1.0);
    }
    let (l0, _) = render(&mut v, 0.3);
    let jump = |x: &[f32]| x.windows(2).fold(0.0f32, |a, w| a.max((w[1] - w[0]).abs()));
    let steady = jump(&l0[4800..]);
    v.note_on(76, 1.0); // a ninth note: a voice is stolen
    let (l1, _) = render(&mut v, 0.05);
    let at = jump(&l1);
    println!("largest step: steady {steady:.4}, while stealing {at:.4}");
    assert!(at < steady * 1.6);
}

#[test]
fn cpu_budget() {
    // the worst case and a usual patch, 8 voices each (on a Raspberry Pi 5, native: about 29% and 24%; wasm is slower)
    let fx = [("a0fx", 1.0), ("a1fx", 2.0), ("a2fx", 4.0), ("b0fx", 3.0), ("b1fx", 5.0), ("b2fx", 6.0)];
    for (what, s) in [
        ("Wheat, Share up close, six effects", vec![("d1k", 3.0), ("d2k", 3.0), ("mm", 0.0), ("dist", 0.8), ("drive", 0.5)]),
        ("Lager + Stout, apart, two effects", vec![("d1k", 0.0), ("d2k", 1.0), ("dist", 0.2), ("a1fx", 0.0), ("a2fx", 0.0), ("b0fx", 0.0), ("b1fx", 0.0)]),
    ] {
        let mut st: Vec<(&str, f32)> = fx.to_vec();
        st.extend(s);
        let mut v = beer(&st);
        for n in [45u8, 52, 57, 60, 64, 67, 72, 76] {
            v.note_on(n, 0.9);
        }
        let t = std::time::Instant::now();
        render(&mut v, 2.0);
        let share = t.elapsed().as_secs_f32() / 2.0;
        println!("{what}: {:.1}% of real time (native)", share * 100.0);
        assert!(share < 0.45, "{what}: {:.0}% of a core", share * 100.0);
    }
}

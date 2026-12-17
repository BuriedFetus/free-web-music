// The master's clipper and limiter: whatever comes in, the true peak out stays under −1 dBTP;
// a mix that is already quiet passes through untouched (only delayed).
use fwm_engine::master::{Glue, CEILING_DB};

const SR: f32 = 48000.0;

/// True peak as an ITU-R BS.1770-4 meter reads it (annex 2: 4× oversampling, a 48-tap interpolator; here a
/// Blackman-windowed sinc, the same as tools/sound/measure.ts).
fn true_peak(x: &[f32]) -> f32 {
    const P: usize = 4;
    const N: usize = 48;
    let c = (N as f64 - 1.0) / 2.0;
    let h: Vec<f64> = (0..N).map(|n| {
        let t = (n as f64 - c) / P as f64;
        let sinc = if t.abs() < 1e-9 { 1.0 } else { (std::f64::consts::PI * t).sin() / (std::f64::consts::PI * t) };
        let w = 0.42 - 0.5 * (2.0 * std::f64::consts::PI * n as f64 / (N as f64 - 1.0)).cos() + 0.08 * (4.0 * std::f64::consts::PI * n as f64 / (N as f64 - 1.0)).cos();
        sinc * w
    }).collect();
    let mut m = 0f32;
    for i in N / P..x.len() {
        for p in 0..P {
            let mut s = 0f64;
            for k in 0..N / P {
                s += h[k * P + p] * x[i - k] as f64;
            }
            m = m.max(s.abs() as f32);
        }
    }
    m
}

fn run(g: &mut Glue, l: &mut [f32], r: &mut [f32]) {
    for (a, b) in l.chunks_mut(128).zip(r.chunks_mut(128)) {
        g.process(a, b);
    }
}

fn db(x: f32) -> f32 {
    20.0 * x.log10()
}

/// A loud, dense test mix: a kick-like thump, a square bass and a noise burst, up to +9 dBFS.
fn loud_mix(n: usize) -> (Vec<f32>, Vec<f32>) {
    let mut seed = 1u32;
    let mut noise = move || {
        seed = seed.wrapping_mul(1664525).wrapping_add(1013904223);
        (seed >> 8) as f32 / (1u32 << 24) as f32 * 2.0 - 1.0
    };
    let (mut l, mut r) = (vec![0f32; n], vec![0f32; n]);
    for i in 0..n {
        let t = i as f32 / SR;
        let beat = t % 0.5;
        let kick = 2.2 * (-beat * 18.0).exp() * (std::f32::consts::TAU * (50.0 + 120.0 * (-beat * 30.0).exp()) * beat).sin();
        let bass = if (t * 55.0) % 1.0 < 0.5 { 0.9 } else { -0.9 };
        let hat = if (t % 0.25) < 0.02 { 0.8 * noise() } else { 0.0 };
        l[i] = kick + bass + hat + 0.3 * (std::f32::consts::TAU * 3520.0 * t).sin();
        r[i] = kick + bass * 0.8 - hat + 0.3 * (std::f32::consts::TAU * 3333.0 * t).sin();
    }
    (l, r)
}

#[test]
fn a_loud_mix_never_passes_the_ceiling() {
    let mut g = Glue::new(SR);
    let (mut l, mut r) = loud_mix(SR as usize * 4);
    let before = true_peak(&l).max(true_peak(&r));
    run(&mut g, &mut l, &mut r);
    let after = true_peak(&l[2000..]).max(true_peak(&r[2000..]));
    assert!(db(before) > 6.0, "the test mix should be far too loud: {}", db(before));
    assert!(db(after) <= CEILING_DB + 0.05, "true peak out {:.2} dBTP", db(after));
    assert!(db(after) > CEILING_DB - 1.5, "limits to the ceiling, not far under it: {:.2}", db(after));
    assert!(g.min_gain < 0.8, "the limiter had to work too (the clipper takes the first dB or two): lowest gain {}", g.min_gain);
}

#[test]
fn intersample_peaks_are_caught() {
    // a sine at fs/4, 45° off its peak: every sample reads 3 dB under the true peak
    let mut g = Glue::new(SR);
    let n = SR as usize;
    let mut l: Vec<f32> = (0..n).map(|i| 1.2 * (std::f32::consts::FRAC_PI_2 * i as f32 + std::f32::consts::FRAC_PI_4).sin()).collect();
    let mut r = l.clone();
    run(&mut g, &mut l, &mut r);
    let after = true_peak(&l[4000..]);
    assert!(db(after) <= CEILING_DB + 0.05, "true peak out {:.2} dBTP", db(after));
}

#[test]
fn a_quiet_mix_passes_untouched() {
    let mut g = Glue::new(SR);
    let n = SR as usize;
    // two tones that never line up (no false lag): a 0.5 peak, under the clipper's knee
    let src: Vec<f32> = (0..n).map(|i| { let t = i as f32 / SR; 0.3 * (std::f32::consts::TAU * 997.0 * t).sin() + 0.2 * (std::f32::consts::TAU * 3141.0 * t).sin() }).collect();
    let (mut l, mut r) = (src.clone(), src.clone());
    run(&mut g, &mut l, &mut r);
    assert_eq!(g.min_gain, 1.0, "no gain reduction under the ceiling");
    // only delayed: find the lag and compare
    let lag = (0..400).min_by(|&a, &b| {
        let e = |d: usize| (20000..21000).map(|i| (l[i] - src[i - d]).powi(2)).sum::<f32>();
        e(a).partial_cmp(&e(b)).unwrap()
    }).unwrap();
    let err = (20000..30000).map(|i| (l[i] - src[i - lag]).abs()).fold(0f32, f32::max);
    assert!(err < 2e-3, "lag {lag}: max error {err}");
    assert!(lag < 140, "latency {lag} samples");
}

#[test]
fn off_is_a_bypass() {
    let mut g = Glue::new(SR);
    g.on = false;
    g.mono_low = false;
    let (mut l, mut r) = loud_mix(4096);
    let (l0, r0) = (l.clone(), r.clone());
    run(&mut g, &mut l, &mut r);
    assert_eq!(l, l0);
    assert_eq!(r, r0);
}

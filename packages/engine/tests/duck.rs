// Sidechain ducking on a mixer strip: the strip dips while its source plays, by its amount, and swells back.
use fwm_engine::events::{Event, Kind};
use fwm_engine::mixer::*;
use fwm_engine::*;

fn rms(x: &[f32]) -> f32 {
    (x.iter().map(|v| v * v).sum::<f32>() / x.len() as f32).sqrt()
}

/// Slot 0 a held Opal pad, slot 1 Flint hitting the kick at frame `hit`. Returns the pad's level per block.
fn run(src: f32, amt: f32) -> Vec<f32> {
    let mut r = Rack::new(48000.0);
    r.glue.on = false;
    r.lowend.on = false;
    r.glue.mono_low = false;
    assert!(r.add_device(0, DeviceKind::Opal));
    assert!(r.add_device(1, DeviceKind::Flint));
    r.mixer.set(0, MIX_DUCK_SRC, src);
    r.mixer.set(0, MIX_DUCK_AMT, amt);
    r.mixer.set(1, MIX_MUTE, 1.0); // hear only the pad: the key is taken before the fader, so a muted kick still pumps
    r.push(Event { frame: 0, slot: 0, kind: Kind::NoteOn { note: 60, vel: 0.9 } });
    let mut lv = vec![];
    for b in 0..800 {
        if b == 200 {
            r.push(Event { frame: 0, slot: 1, kind: Kind::NoteOn { note: 36, vel: 1.0 } });
        }
        r.render(128);
        lv.push(rms(&r.out_l[..128]));
    }
    lv
}

#[test]
fn a_strip_ducks_under_its_source_and_comes_back() {
    let off = run(-1.0, 1.0);
    let on = run(1.0, 0.6);
    let db = |x: f32| 20.0 * x.log10();
    let diff = |b: usize| db(off[b]) - db(on[b]); // how much quieter the ducked run is, block by block
    assert!(diff(190).abs() < 0.05, "no duck before the kick: {:.2} dB", diff(190));
    let dip = (202..215).map(diff).fold(0f32, f32::max);
    assert!(dip > 6.0 && dip < 0.6 * 24.0 + 0.5, "ducks under the kick by about its amount: {dip:.1} dB");
    assert!(diff(795).abs() < 0.5, "back 1.6 s after it: {:.2} dB", diff(795));
}

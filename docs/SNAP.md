# SNAP: the sound design plan and its research

SNAP is a working name: VA_BEER's sibling for chords, keys and plucks. Branch `snap`. Mock-up: `design/kit/snap.html`
(serve with `python3 spikes/serve.py`; `?selftest` checks the levels, silence, the arp orders and chord memory; `?pose` gives
a still for screenshots). The instrument: `packages/engine/src/devices/snap.rs`, `packages/studio/src/devices/snap/`.

## Where it stands (2026-12-29)
Built in one go, all three steps of the plan, straight in the engine (the maintainer's choice). The mock-up had the look and the
interaction approved, but was too limited in sound. First listen (2026-12-29): approved so far; the overlap with Opal is fine, the two
are used differently. Asked for and added since: a reverb, envelopes and LFOs, and a sign on what can be clicked.

| Object | Drag | Click |
|---|---|---|
| plants on the shelf | (hold = play; higher = harder snap, Shift = accent) | |
| ⋯ at the end of the shelf | | how the plants sound: Flytrap / Pitcher and its eight waves, thick, sub, air, snap |
| moon | tone | |
| mushrooms | cutoff; sideways resonance | envelope, breath (slow LFO) and its rate |
| vines | note length: attack, decay, sustain, release, filter decay together | each of them |
| heat lamp | drive | low cut, level |
| moth | strum (sideways) | |
| seed jars | | the chord; under them the voicing (close / open / wide) and Smooth (voice leading) |
| firefly lantern | arp rate | arp on / off; the signs = its path, the dots = octaves, the rate = gate and hold |
| beer saucer | drift | vibrato |
| puffball | chorus; sideways width | chorus I / II / I+II |
| sundew | bloom (sympathetic strings) | their tuning (chord / fifths / octaves) and ring time |
| bucket under the cracked roof | echo; sideways repeats | echo time |
| stone well | reverb; sideways size | size, brightness, depth (pre-delay) |
| fog | tape age | |
| snails (ENV 1, 2) | drop one on a thing: its envelope moves that knob | trigger (each note / free run = loops), tempo (seconds / sync), attack, decay, sustain, release |
| crickets (LFO 1, 2) | the same, up and down | shape, trigger (each note / free run), tempo (Hz / sync), speed or length |
| a link's round mark | how much (below 0 = the other way); double-click removes it | |

A thing that opens more shows ⋯ under the pointer (contract `P10`).

New since the mock-up: the bucket, the sundew, the voicing and Smooth tags, the Pitcher. The puffball moved left to make room, one
vine went.

Measured (`cargo test --release --test snap`): silence stays silent and every tail ends; no aliasing above -53 dB on high
notes; each chord takes the nearest shape; the arpeggiator is on the song's grid; taking a voice over does not click.

## What VA_BEER already covers (SNAP must not copy it)
VA_BEER's drinks are a full virtual analog synth: saw / pulse, fold + sub, hard sync, supersaw, FM, ring modulation
and noise. Another analog synth would compete with BEER instead of completing it. On classic records, three kinds of
sound sit next to an analog bass and lead. They are the three engines below.

## Research

### 1. The classic polysynth and its chorus (Juno)
- The Juno chorus uses MN3009 BBD chips, with delays of about 0.64–12.8 ms ([Eventide forum][ev]).
- Its LFOs run at two fixed rates, one slow and one fast ([Eventide forum][ev]).
- It is modulated by a triangle wave of the same depth at one of two speeds, which gives a steady, distinct pitch
  shift ([synth-diy][sdiy]).
- Chorus generally uses short delays, mostly under 10 ms ([Electric Druid][ed]).
- Roland models the "JUNO-106 Chorus" as its own effect ([Roland][rj]).
- The exact rates still need a service manual or schematic. Measure before building the engine.

### 2. Phase distortion (Casio CZ)
- Two digital oscillators. The phase of the read-out is distorted in eight ways, one per wave shape ([Wikipedia][pdw]).
- **DCW** sets how much distortion is applied. It sweeps a sine towards a bright shape, like a filter opening
  ([Wikipedia][pdw], [MusicRadar][mr]).
- The CZ distorts the wave shape directly instead of modulating the whole phase as FM does. Casio framed it as a way
  around Yamaha's FM patent ([Wikipedia][pdw]).
- Resonant saw, triangle and trapezoid waves imitate filter resonance. The trick: a sine at the "resonance"
  frequency, reset each cycle, multiplied by a falling ramp so the reset doesn't click (the 1985 patent, in
  [Wikipedia][pdw]).
- Limits on the CZ: two resonant waves could not be combined ([Wikipedia][pdw]). We don't have to keep that limit.
- History and character: [Wikipedia: Casio CZ][cz], [Perfect Circuit][pc].
- Why it suits us: it sounds digital but warm and glassy, not acoustic. It's cheap on the Pi, and it covers
  electric-piano-like keys and plucks, which BEER doesn't do well.

### 3. Sympathetic strings and modal resonators (Mutable Instruments Rings)
- Rings models plates, strings, membranes and tubes as a set of resonant modes ([Sound On Sound][sos-r],
  [ask.audio][aa]).
- Sympathetic strings are strings that aren't struck themselves but ring because their neighbours do (as on a sitar).
  Rings builds them from a network of comb filters. Its Structure control sets the intervals between them, and a
  "chords" variant tunes them to chords instead of fifths and octaves ([Sound On Sound][sos-r], [ask.audio][aa]).
- Why it suits us: a bloom that rings after every note, tuned to the seed jar's chord. Through the fog (tape) it
  sounds dark and eerie, not acoustic. Nothing else in the studio does this.

### 4. Pads and plucks next to an analog bass (sound design practice)
- Cut a pad's low end so it doesn't fight the bass ([Native Instruments][ni], [EDMProd][edm]).
- A 24 dB low-pass with resonance near zero and the cutoff around a third of its range, plus a little pitch drift,
  sounds analog ([Sound On Sound: Perfect pads][sos-p]).
- Chorus thickens. Left / right modulation out of step ("spread") widens. Several chorus stages at different rates
  can be stacked ([Sound On Sound: Perfect pads][sos-p], [Ableton][ab]).
- A slow LFO on the filter cutoff gives pads movement ([EDMProd][edm], [Ableton][ab]).
- Plucks through heavy echo and reverb turn into a wash ([Ableton][ab]).
- Gap: nothing specific turned up on plucks over an analog bass in the mid range. Decide that by ear, with Band.

## Next
- [ ] The maintainer's ears: the well, the links and the three new sounds (*Down the well*, *Cricket choir*, *Snail trail*).
- [ ] The envelopes and LFOs are one set for the whole instrument, as VA_BEER's; one per note would let each note of a chord move on its own.
- [ ] The chorus rates (0.51, 0.86 and 9.75 Hz) and delays (1.65–5.35 ms) are the commonly quoted ones, not measured on hardware.
- [ ] Ideas not built: two Pitcher waves at once, a Breath synced to the song, a duck under VA_BEER by default (today: the
      Mixer's sidechain).
- [ ] The real name (the minerals rule, or another exception like VA_BEER).

## Sources
[ev]: https://www.eventideaudio.com/?p=154476
[sdiy]: https://synth-diy.org/pipermail/synth-diy/2026-June/176522.html
[ed]: https://electricdruid.net/weird-wiggles-bbd-clock-modulation/
[rj]: https://static.roland.com/manuals/jupiter-08_reference_v100/en-US/585758219600990859.html
[pdw]: https://en.wikipedia.org/wiki/Phase_distortion_synthesis
[cz]: https://en.wikipedia.org/wiki/Casio_CZ_synthesizers
[pc]: https://www.perfectcircuit.com/signal/casio-cz-series
[mr]: https://www.musicradar.com/news/tech/what-is-phase-distortion-synthesis-618081
[sos-r]: https://www.soundonsound.com/reviews/mutable-instruments-rings
[aa]: https://ask.audio/articles/review-mutable-instruments-rings
[sos-p]: https://www.soundonsound.com/techniques/perfect-pads
[ab]: https://www.ableton.com/blog/pad-it-out-10-ways-make-distinctive-pad-sounds/
[edm]: https://www.edmprod.com/synth-pads/
[ni]: https://www.native-instruments.com/blogs/blog/synth-pads

- Eventide forum, Juno chorus (MN3009, two fixed LFOs): <https://www.eventideaudio.com/?p=154476>
- synth-diy, Juno-106 chorus modulation: <https://synth-diy.org/pipermail/synth-diy/2026-June/176522.html>
- Electric Druid, what a BBD chorus really does: <https://electricdruid.net/weird-wiggles-bbd-clock-modulation/>
- Roland, JUNO-106 Chorus model: <https://static.roland.com/manuals/jupiter-08_reference_v100/en-US/585758219600990859.html>
- Phase distortion synthesis (Wikipedia): <https://en.wikipedia.org/wiki/Phase_distortion_synthesis>
- Casio CZ synthesizers (Wikipedia): <https://en.wikipedia.org/wiki/Casio_CZ_synthesizers>
- Perfect Circuit, CZ series history: <https://www.perfectcircuit.com/signal/casio-cz-series>
- MusicRadar, what is phase distortion: <https://www.musicradar.com/news/tech/what-is-phase-distortion-synthesis-618081>
- Sound On Sound, Rings review: <https://www.soundonsound.com/reviews/mutable-instruments-rings>
- ask.audio, Rings review: <https://ask.audio/articles/review-mutable-instruments-rings>
- Sound On Sound, Perfect pads: <https://www.soundonsound.com/techniques/perfect-pads>
- Ableton, 10 ways to make distinctive pads: <https://www.ableton.com/blog/pad-it-out-10-ways-make-distinctive-pad-sounds/>
- EDMProd, synth pads: <https://www.edmprod.com/synth-pads/>
- Native Instruments, synth pads: <https://www.native-instruments.com/blogs/blog/synth-pads>

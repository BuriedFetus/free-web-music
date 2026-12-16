# SNAP: the sound design plan and its research

SNAP is a working name: VA_BEER's sibling for chords, keys and plucks. Branch `snap`. Mock-up: `design/kit/snap.html`
(serve with `python3 spikes/serve.py`; `?selftest` checks the levels, silence, the arp orders and chord memory; `?pose` gives
a still for screenshots).

## Where it stands (2026-12-16)
- **Mock-up round 1: done.** A dark greenhouse at midnight with these objects:

  | Object | Controls |
  |---|---|
  | flytraps | the notes |
  | beer saucer | drift |
  | glowing mushrooms | filter |
  | puffball | ensemble |
  | vines | note length |
  | moon | tone |
  | fog | tape age |
  | moth | strum |
  | seed jars | chord memory |
  | heat lamp | drive |
  | firefly lantern | arpeggiator: Up / Down / Random / Order, 1/8 to 1/32, 1 to 3 octaves, Hold |

  **Band** plays Flint and a VA_BEER bass from the engine, so you can play along.
- **The maintainer's verdict:** "The interaction is great. The visual is great." But it is "quite limited in terms of
  sound design". The next rounds focus on the sound and keep the scene and the interaction.
- **No velocity:** the maintainer plays on a computer keyboard. Expression never depends on velocity alone. Shift is
  an accent, and clicking higher on a trap gives a harder snap.

## Why it sounds limited (the mock-up's engine today)
- One oscillator that morphs from pulse to saw, plus a sub and a detuned second saw.
- One 4-pole low-pass with a simple decay envelope.
- No modulation beyond drift: no LFOs and no pulse-width movement.
- Chord memory plays closed triads in root position.
- A generic three-tap ensemble and tape age. No echo.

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

## The plan
Each step is a mock-up round with sound, and an A/B against the previous version. The maintainer listens and approves
before the next step. The Rust engine (kind 8) starts only after the mock-up is approved, as VA_BEER did. Nothing on
screen moves without asking: new objects are proposed first (a place in the scene, an icon and a tooltip).

### Step 1: a proper polysynth (Flytrap) and what every engine needs
- [ ] **Voicings:** the seed jars also spread the chord (close, open, over two octaves). Each chord takes the
      inversion nearest the previous one (voice leading), so one finger gives smooth chord changes.
- [ ] **Oscillators:** pulse width that moves on its own (an LFO), a noise layer, two voices per note detuned
      (unison, spread left / right).
- [ ] **Juno-style chorus:** modes I, II and I+II. BBD-like delays of about 1–13 ms, triangle LFOs at two fixed
      rates, left / right in opposite phase. This replaces the puffball's generic ensemble.
- [ ] **Movement:** a slow filter "breath" LFO (synced as an option), vibrato that fades in, and a separate pluck
      envelope.
- [ ] **The snap:** a short noise click and a pitch blip at the start of each note, so plucks bite without velocity.
- [ ] **Echo:** synced (dotted 1/8 by default), each repeat darker and taped. Proposed object: a drip from the cracked
      roof into a bucket, where the drip rate is the echo time. To confirm with the maintainer.
- [ ] **Staying out of BEER's way:** keep the low cut, make brightness follow the keys, and preset the duck under BEER
      through the Mixer sidechain.
- [ ] `?selftest`: levels per preset within ±2 LU, silence stays silent, voice leading moves the fewest semitones,
      echo tails end, no clicks at note starts.
- [ ] A/B: today's sound against step 1, same notes, with Band.

### Step 2: Pitcher plant (phase distortion)
- [ ] A second engine, picked by the plant in the pot (click a pot to repot it; proposed, to confirm).
- [ ] PD waves: saw, square, pulse, double sine, half sine, and the resonant saw / triangle / trapezoid. Two can be
      combined.
- [ ] DCW with its own envelope = the pitcher's lid opening and closing. Key tracking so high notes stay sweet.
- [ ] Presets: keys (electric-piano-like), glassy plucks, bright stabs.

### Step 3: Sundew bloom (sympathetic strings)
- [ ] A comb-filter network after the voices, tuned to the current chord (seed jar), or to fifths / octaves.
- [ ] Amount, decay and darkness; the dew drops on the sundew light up as the strings ring. The object is to be
      designed.
- [ ] It works on both engines. A test checks that it rings out and never runs away (feedback < 1).

### After the mock-up
- [ ] The maintainer approves the sound and the look.
- [ ] Engine kind 8 in Rust (`packages/engine/src/devices/`), its manifest, tests. The studio face reuses the
      mock-up's scene (the VA_BEER route: `scene.ts` + the face).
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

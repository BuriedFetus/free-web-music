# Vitriol: acid lines from a night laboratory

A one-voice acid bassline synth, in the neon-line look of VA_BEER and SNAP. The *sound* follows the classic acid boxes; the
name (the old word for sulphuric acid, and a family of minerals), the art and the layout are ours. Branch `vitriol`.
Code: `packages/engine/src/devices/vitriol.rs`, `dsp/diode.rs`, `packages/studio/src/devices/vitriol/`.

## Where it stands (2026-12-29)
Built in one go and measured. **Not judged by ear yet.**

| Object | Drag | Click |
|---|---|---|
| test tube | the note (in the song's key) | pour a note in, or empty it |
| flame under a tube | | accent |
| pipe to the next tube | | slide into it; into an empty tube = hold |
| `1 / 2` (patterns over 16 steps) | | the next sixteen; while the song plays it follows |
| flask `?` | | shake: a new line in the song's key (one undo step) |
| toad | up = cutoff, sideways = resonance | the five filter settings, key tracking too |
| its throat | up = envelope amount, sideways = decay | the same five |
| spark coil | accent amount | |
| glass coil | slide time (sideways) | and how fast a held note fades |
| scope | saw → square (sideways) | tune, sub |
| burner | drive | warm / fuzz / fold, tone, level |
| pendulum | echo, sideways repeats | echo time |
| drain | reverb, sideways size | the same two |
| flies (LFO 1, 2) | drop one on a thing: it moves that knob | shape, trigger (each note / free run), tempo (Hz / sync), speed or length |

**The tubes are the open pattern's notes**, the ones the Piano roll shows, through `host.pattern` (`DeviceView.tsx`,
registry `showsPattern`). There is no second sequencer. Accent = velocity 0.93 and up, so a hard-played MIDI key is one too.
Slide = a note that reaches into the next, so playing legato on any keyboard slides as well.

## What makes it acid
- **The filter** is a diode ladder: four stages that load each other, solved without a delay in the loop, one saturation, and a
  high-pass inside the loop. It needs a loop gain of 18.4 to sing (a Moog-style ladder: 4). Measured 21.5 dB an octave.
- **Accents** shorten the filter's envelope to 0.2 s at most, add it to the loudness, and charge a second, slower push on the filter. The charge
  has not run out by the next accent, so accents in a row climb (measured over five: 0.69, 0.80, 0.83, 0.84, 0.85 open).
- **Slides** glide the pitch and start no envelope.
- **The burner** keeps the loudness within about 3.5 dB from clean to full.

Measured (`cargo test --release --test vitriol`): aliasing under -56 dB at worst (full fuzz); silence stays silent; 3% of one core
on the Raspberry Pi with everything on. The face: 60 pictures a second small, 30 at full size.

## Research
- An accent sets the filter's decay to its minimum, adds that envelope to the amp's, and adds another filter envelope
  ([Chris Meyer, on Robin Whittle's notes][cm]); that extra one is stronger with more resonance ([ladyada][ada]).
- A 4-pole diode ladder that behaves more like 3 poles ([ladyada][vcf]); it needs a feedback of about 17 against the
  Moog's 4, and one nonlinearity in the feedback is enough ([KVR][k1]).
- The filter model alone is not the sound: the cutoff envelope matters as much, and the original loses low bass after the filter
  ([a1k0n/303][a1]). We keep the bass on purpose.
- Not confirmed by a source: the slide time (about 60 ms is often quoted) and the amp's fade. Ours are knobs; judge by ear.

## Left
- A listen: the squelch, the accents, the twelve sounds.
- A slide between two notes of the *same* pitch is cut when the Piano roll tidies overlaps; the tubes can write it again.

[cm]: https://www.patreon.com/posts/patch-ideas-i-tb-41917616
[ada]: https://ladyada.net/wiki/x0x/envelopemods
[vcf]: https://ladyada.net/wiki/x0x/voltagecontrolledfilter
[k1]: https://www.kvraudio.com/forum/viewtopic.php?p=7430736
[a1]: https://github.com/a1k0n/303

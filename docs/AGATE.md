# Agate: two wavetables you draw

A computer-like wavetable synth. You draw the waves, stack them, and hear the sound travel from one to the next. No knobs: every
setting is a picture that changes while you drag it. The design is ours (mock-up: `design/kit/agate.html`).
Code: `packages/engine/src/devices/agate.rs`, `dsp/wavetable.rs`, `packages/studio/src/devices/agate/`, `model/waves.ts`.

## Where it stands (2026-12-30)
Built from the approved mock-up. The sound in the studio is not judged by ear yet.

| On screen | Drag | Click |
|---|---|---|
| landscape | up and down = Scan, through the layers | |
| layers | to another place | draw on that one; + = one more (up to 8) |
| draw screen | the wave, or a harmonic's bar | |
| tools | | pen, line, harmonics, shapes, smooth, duplicate, remove |
| five pictures | Pitch (two octaves either way), Warp, Voices (1, 3, 5, 7), Detune, Drift | Warp: bend, fold, hard sync, crush |
| FILTER A, B | sideways cutoff, up resonance | the icon: low-pass, band-pass, high-pass |
| ADSR A, B, MOD ENV | its points, 1 ms to 2 minutes | |
| mixer | a fader and a pan for each side; double-click = 0 dB, the middle | A, B above it = on / off |
| LFO 1, 2, 3 | sideways = speed, 200 s to 20 a second | shape, trigger, tempo |
| a coloured name (LFO, MOD ENV, ADSR) | onto a thing: that thing moves | |
| the small bar on a thing | how far; double-click = remove | |

Scopes: A and B after their filter, ADSR and fader; C = A + B, before the soft limit at the end. Flat when nothing sounds.

## The tube
The whole face is shown on a cathode ray tube (`primitives/tube.ts`, `createScene`'s `tube`): curved glass, scanlines, a phosphor glow that
follows the look's `--fwm-glow`, darker corners. The graphics chip does it to the finished picture. The pointer and the tooltips go through
the same curve (`toFace`, `toGlass`), so what you grab is what you see. Without WebGL the face is flat. The words use `--fwm-font-screen`.
A browser's own `--screenshot` shows a WebGL canvas empty: copy it onto a plain canvas first.

## The waves are song data
A layer is a short text: the name of a built-in wave, or a drawn cycle of 512 points (about 1.4 KB). In the shared song each layer has
its own key, so two people can draw on two layers at once, and Undo takes back only your own line. Song files, sounds and saved sounds
carry them. A line is heard while it is drawn and goes into the song when it is finished.

The engine takes 1024 points and makes ten copies, each with half the harmonics of the one before, so a high note does not alias. It does
a small part of that work in each block and fades the new wave in over 10 ms.

## Measured
`cargo test --release --test agate`: aliasing under -71 dB; a wave turned upside down under a held note makes no click; eight notes on
both wavetables cost 7 % of one core on the Raspberry Pi with 3 voices each, 10 % with 7 (native; the browser is about twice that).
The face: 58 pictures a second small, 30 at full size (1024×768, with the tube). The 14 sounds are within about 3 dB of -16 LUFS on chords (the bass and the pluck lower).

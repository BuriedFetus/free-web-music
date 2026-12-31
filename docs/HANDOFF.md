# Handoff: where the work stands

**This file says only what is true now. Keep it under about 100 lines:** when something is finished, move its notes to
[HISTORY.md](HISTORY.md) and rewrite this page, don't stack a new section on top.

## Now (2026-12-31)
Roadmap ([PLAN.md](PLAN.md)): steps 1 and 2 are done, **step 3 (new instruments built against the contract, #33)** is
under way. `main` has everything up to PR #53, and no pull request is open:
- **VA_BEER** (#42), the first instrument of step 3: `docs/VABEER.md`.
- **Flint and the Piano roll** (#41, #43, #44): Piano roll settings behind ⚙, drum grid tools, select / copy / paste,
  swap an instrument for another, EQ / Filter / Crunch / Bit per Flint pad.
- **Sound review** (#45): the mix can't clip (`engine/src/master.rs`), the low end works as a band (`lowend.rs`),
  sidechain (now `fx/insert.rs`). `npm run sound` (`tools/sound/`) renders a test song offline and measures it.
- **Sweep** (#46): short notes, `npm run ship` and `npm test` fixed, nine bugs from a code review of #43–#45.
- **Geode, hands on** (#47): objects to grab in the room instead of piano keys, and a rebuilt grain engine. Old songs with a
  Geode sound different (in tune, louder). Merged without a listen: the sound is not judged by ear yet.
- **MIDI** (#48): a phone or controller plays the instruments (instrument n = channel n) and gets their current values when it asks.
  Map and phone rules: `docs/MIDI.md`; test exchange: `docs/midi-ci-example.json`. Not tried yet: the real phone, Firefox,
  and recording a controller's knob moves (Rec + Play) in the browser.
- **The application** (#49): `apps/desktop`, the studio as an Electron app (`PLAN.md` → Direction). Songs are files, it survives a power
  cut. Geode's tapes are still in the app's own browser storage. Native MIDI 2.0 on Linux, tested with pretend controllers only.
- **SNAP** (#49, working name): chords, keys and plucks in a night greenhouse. `docs/SNAP.md`.
- **Vitriol** (#50): an acid bassline synth; its test tubes are the open pattern's own notes. First listen went very well.
  `docs/VITRIOL.md`. SNAP and Vitriol share pens (`primitives/pens.ts`), pop-up place (`useBeside.ts`) and LFO (`dsp/song_lfo.rs`).
- **Trigger and Tempo** (#50): every envelope and LFO asks the same two questions in the same words (UI rule 10).

**Effects** (`PLAN.md` → Effects & routing, `FEATURES.md`). Merged without a listen: not judged by ear yet.
- #51: a chain on every instrument, Sidechain as an effect with a live picture, Filter with high-pass, the new
  Effects panel; old Duck songs convert.
- #52: the Compressor. Volume match: within 3 dB of the plain sound on seven instruments, with each
  character's starting settings.
- Cost on the Raspberry Pi, of the time budget (native; the browser is about twice that): Sidechain 0.05 %, Filter 0.4 %, Compressor 0.6 %,
  Lo-fi 0.8 %, Reverb 1.0 % (Plate) to 1.6 % (Shimmer), Delay 0.3 % (Tape 0.6 %).
- #53: **Reverb and Delay on every instrument**, in five and four styles; the Mixer's Reverb / Delay knob is their dry/wet.
  Old songs keep their sound (Plate and Analog). Also fixed: an echo longer than a second could be forgotten in a quiet song.
- Branch `more-effects` (local, not pushed): **EQ, Distortion, Chorus, Phaser**, on instruments and Master. Cost, native: EQ 0.1 %, Distortion 1.1–1.4 %,
  Chorus 0.3–0.5 %, Phaser 0.4–0.5 %. Loudness within 4 dB of the plain sound on Opal, Vitriol and Quartz (Fuzz and Fold: up to 6 dB on short notes, they hold
  them). A synced Speed follows the tempo, not yet the place in the bar.

**Little scopes** (branch `more-effects`): Basalt, Opal, Quartz and Garnet show their own sound, before effects and fader, no longer the Master
(`engine.watchOwn`). Checked in the browser on Garnet only.

**Agate** (#53): the wavetable synth, built from the approved mock-up. `docs/AGATE.md`. Drawn
waves are a new shared part of the core (`model/waves.ts`). Same pull request: the **clipper and limiter** on the Mixer's Master strip,
and Agate's face on a CRT (`primitives/tube.ts`; full size draws 30 pictures a second on the Raspberry Pi, 57 without the tube).
The Mixer shows no effects any more (no icons on the strips, no chain under it at full size): they live in the Effects panel only.

**Fixed panels** (#53): Song arrangement, Device and Piano roll never change place; the bottom right panel shows Library, Mixer, Effects or
Scope, one at a time. Add (+) and swap (⇄) are in the Song arrangement now, not beside the 👁.

**Piano roll** (#53): scrolls from C0 to C9 on every instrument. The `roll` range in `devices/registry.ts` is no longer used.

## Next
1. SNAP: the maintainer tries the well, the snails (now also free running and in sync) and the crickets; then tuning, and its real name.
2. A review round for the controls that never had one: select (⬚) from #44, swap (⇄) in its new place.

## Waiting on the maintainer
- **Effects:** a listen to the Sidechain's pump, the Compressor, the nine Reverb and Delay styles, and the new Distortion, Chorus, Phaser and EQ.
- **Agate:** first listen went very well. Still open: a look at the CRT, and at the Master strip's clipper and limiter.
- **The application:** the notes of the other project, for the controller.
- **MIDI:** a try with the real phone; a look at the new ☰ → MIDI menu.
- **Sound:** where the low-end switch goes (the clipper and limiter are on the Master strip now); preset levels.
- **Listening:** Quartz; Geode's new grains and room (#47), once there are speakers or headphones.
- **Geode:** rings for Mica's voice only, with grains on the memory wall and as sparks (proposed); ideas for the other pop-ups.
- **Manual:** should its pictures be framed like the studio's panels?
- **Touch screens:** full size is Tab or a double-click. Is that enough?

## Known problems
- `design/check-skin.sh agate` fails on the flat style ("screenshot failed"), cause not looked into: Agate is unseen in flat and brand.
- Agate's smallest words are hard to read in a small panel.
- `?e2e=arrange` has two old drag failures. Garnet's strum timing check fails in about 1 headless run of 3.
- Shared Play measures 5–11 ms apart in about 1 run of 3 on the Raspberry Pi (limit 5 ms). Two real machines over Wi-Fi
  have not been measured.
- Browser checks that measure sound (`mixer`, `switch`) fail on the Raspberry Pi when two browsers run at once; run them alone.
- The engine's CPU budget test can fail when every engine test runs at once; run it alone before believing it.
- `?e2e=check` at 1920×1080 sometimes reports a "ResizeObserver loop" page error at the top bar, once with nothing else running; a
  second run passed. Cause not found.
- `?e2e=check` at 1920×1080 once measured Opal at 58 % of its panel; the repeat run passed. Perhaps caught while the panel zooms open.
- At the far ends of the Piano roll Garnet can't reach the notes below about F♯0 and Agate is very quiet near C9: left as is, on purpose.
- The checker's planted self-test depends on the last instrument in the registry.
- The Library manual's cards nest a button in a button (React warns in dev).
- The published design kit artifacts are older than the skins.

## Needs people or the host app
- Audio latency on real speakers.
- The friend's app: COOP/COEP headers, their Yjs provider, their live channel (checklist in `spikes/RESULTS.md`). With
  COEP, cross-origin fonts and images must be requested with CORS.

## How we work
- Plain language. Show the UI first; a big feature starts with what was understood and the open questions, then a yes.
- UI changes ship with a before / after review round, and each note becomes a rule everywhere (`docs/UI-RULES.md`).
- One branch and one draft PR per milestone. The maintainer merges with `npm run ship <PR>`; the agent never merges, and
  pushes when asked.
- Never `git add -A`: screenshots get dropped in the repo root.
- Checks: `npm test`, `npm run typecheck`, then the browser checks in `CLAUDE.md`.

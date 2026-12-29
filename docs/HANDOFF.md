# Handoff: where the work stands

**This file says only what is true now. Keep it under about 100 lines:** when something is finished, move its notes to
[HISTORY.md](HISTORY.md) and rewrite this page, don't stack a new section on top.

## Now (2026-12-29)
Roadmap ([PLAN.md](PLAN.md)): steps 1 and 2 are done, **step 3 (new instruments built against the contract, #33)** is
under way. `main` has everything up to PR #47:
- **VA_BEER** (#42), the first instrument of step 3: `docs/VABEER.md`.
- **Flint and the Piano roll** (#41, #43, #44): Piano roll settings behind ⚙, drum grid tools, select / copy / paste,
  swap an instrument for another, EQ / Filter / Crunch / Bit per Flint pad.
- **Sound review** (#45): the mix can't clip (`engine/src/master.rs`), the low end works as a band (`lowend.rs`),
  sidechain on every Mixer strip (`duck.rs`). `npm run sound` (`tools/sound/`) renders a test song offline and measures it.
- **Sweep** (#46): short notes, `npm run ship` and `npm test` fixed, nine bugs from a code review of #43–#45.
- **Geode, hands on** (#47): objects to grab in the room instead of piano keys, and a rebuilt grain engine. Old songs with a
  Geode sound different (in tune, louder). Merged without a listen: the sound is not judged by ear yet.

**In progress: SNAP** (working name), a chords / keys / plucks synth in a dark greenhouse, VA_BEER's sibling. Built whole on branch
`snap-synth` (draft PR #49, on top of #48): engine, greenhouse face, seventeen sounds, MIDI map, manual, tests. First listen went well;
then a well (reverb), two envelopes and two LFOs (snails, crickets) and ⋯ on what opens (contract `P10`, VA_BEER too) were added.
What each object does and what is left: `docs/SNAP.md`.

**In progress: Vitriol**, an acid bassline synth in a night laboratory. Built whole on branch `vitriol` (draft PR, on top
of #49): engine, face, twelve sounds, MIDI map, manual, tests. Its sixteen test tubes are the open pattern's own notes. Nobody has
heard it yet. Everything about it: `docs/VITRIOL.md`. SNAP and Vitriol now share their drawing pens (`primitives/pens.ts`), the pop-up's
place (`primitives/useBeside.ts`) and their LFO (`dsp/song_lfo.rs`). Every envelope and LFO, on every instrument,
now asks the same two questions: Trigger (Each note / Free run) and Tempo (Hz or Seconds / Sync), UI rule 10. SNAP's envelopes
gained Free run (they loop) and Sync for it.

**In progress: MIDI** (branch `midi`, draft PR #48): a phone or controller plays the instruments (instrument n = channel n) and
gets their current values when it asks. The map and the phone's rules: `docs/MIDI.md`. The maintainer's phone app is
adapted separately (`docs/midi-ci-example.json` is its test exchange). Not tried yet: the real phone, Firefox, and
recording a controller's knob moves (Rec + Play) in the browser.

**In progress: the application** (in draft PR #49 with SNAP, on top of #48): `apps/desktop`, the studio as an Electron
app (`PLAN.md` → Direction). It opens, keeps songs as files and survives a power cut. Geode's tapes are still in the app's own
browser storage, not beside the songs. It speaks native MIDI 2.0 on Linux (`docs/MIDI.md` → MIDI 2.0 messages), tested with
pretend controllers only: no real MIDI 2.0 device has been tried. Every new instrument needs its MIDI map (contract `P9`).

## Next
1. Vitriol: a listen (squelch, accents, slides, the twelve sounds), then tuning.
2. SNAP: the maintainer tries the well, the snails and the crickets; then tuning, and its real name.
3. A review round for the controls that never had one: swap (⇄) and select (⬚) from #44.

## Waiting on the maintainer
- **The application:** a try on the real screen with real sound (`npm run app`); the notes of the other project, for the controller.
- **MIDI (#48):** a try with the real phone; a look at the new ☰ → MIDI menu.
- **Sound:** where the glue and low-end switches go (Mixer master strip or ☰); whether to add a compressor effect;
  preset levels.
- **Listening:** Quartz; Geode's new grains and room (#47), once there are speakers or headphones.
- **Geode:** rings for Mica's voice only, with grains on the memory wall and as sparks (proposed); ideas for the other pop-ups.
- **Manual:** should its pictures be framed like the studio's panels?
- **Touch screens:** full size is Tab or a double-click. Is that enough?

## Known problems
- `?e2e=arrange` has two old drag failures. Garnet's strum timing check fails in about 1 headless run of 3.
- Shared Play measures 5–11 ms apart in about 1 run of 3 on the Raspberry Pi (limit 5 ms). Two real machines over Wi-Fi
  have not been measured.
- Browser checks that measure sound (`mixer`, `switch`) fail on the Raspberry Pi when two browsers run at once; run them alone.
- The engine's CPU budget test can fail when every engine test runs at once; run it alone before believing it.
- `?e2e=check` at 1920×1080 sometimes reports a "ResizeObserver loop" page error at the top bar, once with nothing else running; a
  second run passed. Cause not found.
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

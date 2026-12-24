# Handoff: where the work stands

**This file says only what is true now. Keep it under about 100 lines:** when something is finished, move its notes to
[HISTORY.md](HISTORY.md) and rewrite this page, don't stack a new section on top.

## Now (2026-12-24)
Roadmap ([PLAN.md](PLAN.md)): steps 1 and 2 are done, **step 3 (new instruments built against the contract, #33)** is
under way. `main` has everything up to PR #46:
- **VA_BEER** (#42), the first instrument of step 3: `docs/VABEER.md`.
- **Flint and the Piano roll** (#41, #43, #44): Piano roll settings behind ⚙, drum grid tools, select / copy / paste,
  swap an instrument for another, EQ / Filter / Crunch / Bit per Flint pad.
- **Sound review** (#45): the mix can't clip (`engine/src/master.rs`), the low end works as a band (`lowend.rs`),
  sidechain on every Mixer strip (`duck.rs`). `npm run sound` (`tools/sound/`) renders a test song offline and measures it.

- **Sweep** (#46): short notes, `npm run ship` and `npm test` fixed, nine bugs from a code review of #43–#45.

**On branch `geode-room` (not merged): Geode, hands on.** No piano keys: hold Mica and she sings, drag the film strip to
scrub. New things to grab: a grandfather clock (tape speed in semitones) with a pendulum (wobble), an hourglass (freeze,
grain size), a plant (density, spread), a jar of fireflies (octave shimmer). The grain engine was rebuilt: grains play
whole octaves only (at rest they were a semitone sharp), uneven onsets, a movable window, equal-power pan, none dropped in
dense chords, no fold-back on high notes, no clicks on a repeated note, and every tape comes in at about the same level.
**Old songs with a Geode sound different (in tune, louder).** Four new presets.

**In progress: SNAP** (working name), a chords / keys / plucks synth in a dark greenhouse, VA_BEER's sibling. On branch
`snap`: the mock-up `design/kit/snap.html` (look and interaction approved; the sound is too limited) and the sound plan
`docs/SNAP.md` (three steps).

## Next
1. The maintainer's go, or changes, for step 1 of `docs/SNAP.md`. It is done in the mock-up first, then in the engine.
2. A review round for the controls that never had one: swap (⇄) and select (⬚) from #44.

## Waiting on the maintainer
- **Sound:** where the glue and low-end switches go (Mixer master strip or ☰); whether to add a compressor effect;
  preset levels.
- **Listening:** Quartz; Geode's new grains and room (`geode-room`).
- **Geode:** rings for Mica's voice only, with grains on the memory wall and as sparks (proposed); ideas for the other pop-ups.
- **Manual:** should its pictures be framed like the studio's panels?
- **Touch screens:** full size is Tab or a double-click. Is that enough?

## Known problems
- `?e2e=arrange` has two old drag failures. Garnet's strum timing check fails in about 1 headless run of 3.
- Shared Play measures 5–11 ms apart in about 1 run of 3 on the Raspberry Pi (limit 5 ms). Two real machines over Wi-Fi
  have not been measured.
- Browser checks that measure sound (`mixer`, `switch`) fail on the Raspberry Pi when two browsers run at once; run them alone.
- The engine's CPU budget test can fail when every engine test runs at once; run it alone before believing it.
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

# Plan: Collaborative device-based music studio (core for a React host app)

## Context
We build the **core** of a collaborative music studio that will be embedded in a friend's **React** web app. The friend provides collab (live sync + persistence) via their Git repo, based on **Yjs**.

What the user wants:
- A big **library of instruments**; bringing one into the project creates a **track**; multiple copies of the same instrument allowed.
- A **main sequencer / clock** external to instruments; an instrument's window shows and edits the sequencer track that feeds it. Some instruments may also have their **own built-in sequencer**, synced to the main clock.
- **Multiple windows** in the app; each person's layout is private, but two people on the same window **see each other's interactions**.
- People **jam together with their computer keyboard** and **hear each other's playing** live.
- **Scalability first**: effects, tape/recording output, global and per-track time/pitch come later and must plug in without rework. Not built now.
- High-quality instruments and a polished UI. Visual reference: **KORG Gadget's feel** (bright, hardware-like mini-device panels, big touchable controls). We take inspiration only and use our own device designs, names and art, not copies.
- Built iteratively in vertical slices, with the UI designed and approved before each feature is built.

## Core architecture: everything is a Device
- **Device** = manifest (id, version, kind: instrument | sequencer | effect | recorder), typed **ports** (notes in/out, audio in/out, clock in, modulation), **parameter schema**, DSP factory, React UI component, state migration for version upgrades.
- **Device registry / library**: the core only loads, wires, persists devices. New devices need no core change.
- **Track** = note source(s) → instrument → effect slots (empty in v1) → mixer channel → master. Tape/recorder later inserts on a track or on the master.
- **Clock**: one global transport (tempo, rate, position) with a **per-track time/pitch offset** in the model from day one (inactive until later).

## State: three layers
| Layer | Contents | Sync |
|---|---|---|
| Project | devices, tracks, wiring, patterns/notes, params | Yjs doc (friend's provider) |
| Workspace | my open windows, positions, sizes, zoom, scroll | local per user, never shared |
| Presence / live | what I'm viewing and touching (control id, step id, drag), held keys, live notes | ephemeral channel |

- Presence is **semantic** (e.g. "user X turning `cutoff` on device `synth-2`"), not screen pixels, so each viewer's window renders it in place: colored ring on the knob, highlighted step, avatars on the window title bar.
- **Per-user undo** (Y.UndoManager scoped to the local origin).

## Live jamming
- Computer keyboard or a MIDI controller plays the focused instrument window, with optional record into its sequencer track.
- Live notes are sent as tiny timestamped events; every client plays them on **its own copy** of that instrument (no audio streamed).
- Shared transport: clock-offset estimation between peers, so play/stop and position agree; remote live notes go through a small **jitter buffer** for even timing. Network delay is unavoidable for live notes; recorded notes are exact.
- **Contract needed from friend's collab**: Yjs doc + awareness + a low-latency **ephemeral message channel** (Yjs awareness alone is too coarse for note streams). Asset/file storage is needed later for tape audio.
- The channel carries small JSON messages (`LiveMessage` in `packages/studio/src/collab/types.ts`) to everyone else in the session: live notes, plus the shared transport's `ping` / `pong` (about one per second per person), `hello` and `tp`. The host relays them as they are. In-order delivery is best but not required.

## Windows
- v1: floating windows inside one browser tab (desktop-style).
- The workspace layer is abstract, so **pop-out to a separate browser window / second monitor** can be added later without touching devices.

## Audio engine
- **AudioWorklet** audio thread; DSP in **Rust → WebAssembly**; sample-accurate scheduling inside the worklet.
- Quality bar: alias-free oscillators, analog-modelled filters, parameter smoothing, proper voice allocation, oversampling where needed.
- SharedArrayBuffer ring buffers need **COOP/COEP headers** in the host app; fall back to postMessage if unavailable.

## Modulation (LFOs etc.)
- Every device parameter is **modulatable** by design: the param schema carries range + modulation slots.
- **Sources**: per-device LFOs and envelopes, velocity, mod wheel/aftertouch, macros; later **track-level / global modulator devices** (an LFO device that can target any param on any track).
- **Routes** = `{ source, target param, depth (bipolar) }`, stored in the project doc, so collaborators see and hear them.
- UI: "assign" mode (pick a source, click a knob), purple depth arc + live position dot on modulated knobs, route list per device. Modulation is computed in the audio thread; the UI only mirrors it.

## Scopes & meters
- Every device header can show a **live scope** (waveform) of its own output; mixer strips get level meters.
- Data comes from the audio thread via a cheap snapshot buffer, drawn at screen refresh.

## Sequencer capabilities (required)
- Note editing: pitch, start, **length**, velocity; draw/move/resize/delete; keyboard nudging.
- **Live recording** from keys (quantised to steps), overdub while **looping**.
- **Automation**: per-step parameter lanes, drawn by hand or recorded from knob moves during Rec.
- Every envelope and LFO asks the same two questions (decided 2026-12-29, UI rule 10): **Trigger** (Each note / Free run) and **Tempo** (Hz or Seconds / Sync).

## Effects & routing
- Effects (**reverb, delay**, chorus, EQ, compressor, distortion…) are devices of kind `effect`, in the same library.
- Each track: **insert chain** (ordered effect slots) → fader/pan → **sends** to **return buses** (shared reverb/delay) → master.
- **Fixed panels** (maintainer, 2026-12-30, built): top left Song arrangement, top right Device, bottom left Piano roll, always; only the bottom right one changes
  (Library, Mixer, Effects, Scope). An instrument is chosen by its name in the Song arrangement; no name beside the 👁, and one click on the 👁 of a fixed panel does nothing.
- **Effects chain per instrument** (agreed 2026-12-30, built; mock-up `design/kit/effects.html`): shown in the Effects panel only, not in the Mixer (maintainer, 2026-12-30); add, remove and reorder up to 8 effects on each instrument and on Master (`fx/insert.rs`). **Sidechain is one of them** (from an instrument or one drum pad; threshold, amount, attack, release) and replaced the Mixer strip's Duck. **Reverb and Delay** (built 2026-12-30, `fx/verb.rs`, `fx/delay.rs`): shared on Master as before, and also an instrument's own; one knob per instrument (the Mixer's) feeds the shared one or is the dry/wet of its own; five and four styles. Taking one out turns that knob down, so the sound does not slip into Master's instead. **Compressor** (built 2026-12-30, `fx/comp.rs`): three characters, Punch, Smooth and Glue, on instruments and Master. **EQ, Distortion, Chorus, Phaser** (built 2026-12-31, `fx/eq.rs`, `dist.rs`, `chorus.rs`, `phaser.rs`): styles of our own, no copies of named pedals.
- **Routing graph** in the project model: any audio out → any audio in (buses, group tracks, sidechain inputs), with cycle prevention. A routing view shows and edits it.
- Tape/recorder devices later sit anywhere in that graph (one track or master).

## Theming (host can restyle everything)
- Full contract in [THEMING.md](THEMING.md). Three levels: app tokens (`--fwm-*`, incl. depth / glow / round dials), device skin tokens (`--dev-*`, declared at zero specificity), and replaceable React primitives (Knob, Fader, Button, Screen, Keys).
- Devices only use those primitives and tokens, never hard-coded colours, fonts or shadows. Package styles are scoped (prefix / optional Shadow DOM), and font loading is optional.

## Public API (to the host app)
```tsx
<Studio doc={ydoc} awareness={awareness} channel={ephemeralChannel} user={{ id, name, color }} theme={{ tokens, devices, components, loadFonts }} />
```
The core does no networking. The host owns providers, persistence and storage.
## Decisions that are locked
- **Sequencer:** notes `{s, l, m, v}` with float `s` / `l` in 16th steps (micro-timing). Patterns belong to an instrument
  (1 to 512 steps); the song is rows of patterns, and a row lasts as long as its longest one.
- **Modulation routes** `{src, target, depth}` live in the project doc. No self-modulation loops.
- **Remote activity never interrupts the local user.** Other people's edits must not close an open menu, steal focus or
  break a drag or typing: stable keys, no remounting of controls on remote updates.
- **Live playing:** remote notes play on each person's own copy of the instrument, at shared-clock time plus an adaptive
  buffer (Even), or on arrival (Tight).
- **A person's own things** (layout, look, saved presets) are never in the shared doc.
- **MIDI:** instrument n is on MIDI channel n, kept in the song (a 17th has none). A controller starts from the studio's current
  values, never INIT. The studio sends only to a device that asks or is switched on by hand. MIDI-CI runs over SysEx, because
  browsers have no native MIDI 2.0 messages; the application has them (Linux). Numbers in `docs/MIDI.md` never change once given.
- **Budget:** 2.67 ms per 128-sample block; no allocation on the audio thread. Silence stays silent: no effect or
  instrument makes noise without a note.
- **Design:** KORG Gadget's *feel* only, our own names and art. Devices are named after minerals (VA_BEER is the exception; SNAP is a working name).

## Roadmap (2026-11-29): the core first, so the studio can grow without breaking
The goal is many instruments, eventually AI-generated (VST-like), with nobody reviewing each one's layout. So the
core must make UI mistakes impossible, not a review round catch them (why: `docs/LESSONS.md`). In this order (GitHub
milestones):

| Step | Milestone | What |
|---|---|---|
| 1 | **Core guarantees: a new instrument can't break the UI** | the instrument contract (#32, `docs/INSTRUMENT-CONTRACT.md`) ✅, safe building blocks (#31, `primitives/space.ts`, `primitives/trace.ts`) ✅, the instrument shell (#12, `devices/Shell.tsx`) ✅, an automatic checker every instrument must pass (#24, `?e2e=check`) ✅ for instruments, tests in line (#25) ✅. ✅ merged (PR #37) |
| 2 | UI revamp: the instrument is the star | ✅ review rounds 9–11 (#21–#23) and the designer decisions (#16–#20), merged (PR #39, 2026-12-01); the Piano roll's ⚙ and help text (#14, #15) in PR #41 |
| 3 | AI-generated instruments (trial) | an instrument generated from the contract passes the checker with no review round (#33). VA_BEER ✅ (PR #42), SNAP ✅ (PR #49), Vitriol ✅ (PR #50), both liked at first listen |
| 4 | Hardware screen 800×480 (later) | #27, once the feature set is final |

No new instruments or big features before step 1 is done. Bugs found meanwhile are fixed by the core when they
are of the kind it should prevent (e.g. the Scope wave leaving its window: #31), not patched one by one.

### Direction (2026-12-28): a portable DAW
The goal: a portable DAW, an application rather than a page in a browser, running on the maintainer's Raspberry Pi 5 (mains
powered). The core stays an embeddable component; `apps/desktop` is a second host for it, beside the web version.
1. **The application** ✅ `apps/desktop` (Electron): own window, offline, songs as files, sound and MIDI on by themselves.
   Measured on the Pi 5 (no window, muted, Geode without a tape): seven instruments at once take 41% of one of four cores
   for sound, no dropouts in 20 s; the reported output delay is about 28 ms.
2. **Native MIDI 2.0** ✅ (Linux): `apps/desktop/midi`, a small Rust helper on the system's own MIDI. MIDI 2.0 devices get 32-bit
   values and may send turns (relative); MIDI 1.0 devices keep their bytes. The core takes any driver (`midi/driver.ts`).
   Every new instrument ships with its CC map and MIDI 2.0 (contract `P9`). *Idea:* Network MIDI 2.0 (UDP over Wi-Fi), so a
   phone can speak MIDI 2.0: Bluetooth can't carry it.
3. Native sound, for less delay. 4. The 800×480 touch layout (roadmap step 4, #27).

**Later, the maintainer's plan:** combine this with the notes of another project of theirs into one MIDI controller, then a
separate project for the hardware (3D prints and assembly).

### Backlog (low priority, after the roadmap)
- **Agate, a wavetable synth** (built, 2026-12-30: `docs/AGATE.md`; from the mock-up `design/kit/agate.html`): a computer-like
  face. Decided by the maintainer: two wavetables, each with its own filter and ADSR, and a mixer where both start centred; no knobs,
  each setting is a picture that changes as you drag it; LFOs and a further envelope; envelope times up to at least a minute (here 2);
  keys hidden by default; names ADSR A, ADSR B, MOD ENV, FILTER A, FILTER B; one mixer in the middle, no separate volume; a
  scope for each wavetable, and one under the mixer for C = A + B, the end
  result, as a single line; flat when nothing sounds. Proposed: up to 8 drawn layers each, sources dragged onto what they move. Own waves and code only: the
  free wavetable synths found are GPL, this repo is MIT.
- **Safe listening** (idea, 2026-12-30): a most-loud level for one's own headphones, kept in that person's settings and never in the song. The
  Master's Ceiling (Mixer) is the song's, shared by everyone. Not asked for yet.
- **Keys per instrument** (user, 2026-11-30: "there might be synths where we wouldn't have a keybed by default").
  The instrument contract (#32) declares `keys: shown | hidden | none`; the shell (#12) draws or hides the on-screen
  keys in the same place on every instrument (UI rule 7), so no instrument places `PanelKeys` itself. Geode and
  VA_BEER have none (their picture is the point), Opal / Quartz / Garnet show them. Where hidden keys are opened from is
  decided with the user first (a guess: a keys icon in the panel badge). The checker (#24) asks that an instrument
  without keys can still be played (its own pads, its picture, the Piano roll).

## Phases
Finished checklists, with the details of each build: [HISTORY.md](HISTORY.md), part 3.

| Phase | Status |
|---|---|
| 0 Design and tech tests · 1 Engine and Basalt · 2 Shared project · 3 Sequencer, songs, Flint · 4 Playing together | ✅ done |
| 5 More instruments: Garnet, Opal, Quartz, Geode, VA_BEER, SNAP, Vitriol | ✅ built |
| 6 Mixer and song arrangement | ✅ done |
| 7 Effects and routing | ✅ Reverb, Delay, sends, a chain on Master and on every instrument, Lo-fi, Filter, Sidechain, Compressor, master stage. EQ, Distortion, Chorus, Phaser. Open: routing view, global modulators |
| 8 Hand-off package and integration guide for the friend's app | open |
| Later | tape / recorder, time and pitch, 3D view |

### Still open from finished phases
- [ ] SharedArrayBuffer ring (MessagePort only so far)
- [ ] Skin check of the React Basalt in Flat / Brand, side by side
- [ ] Floating device windows (panels cover the need for now)
- [ ] Flint: sample pads, without a download from a server for everyone
- [ ] "Own seq": the plumbing is done; waits for an instrument with a built-in sequencer (Cobalt, parked)

Questions waiting for the maintainer are in [HANDOFF.md](HANDOFF.md).

### Geode: suggestions for later (mine, 2026-11-26; pick any; shimmer, freeze and reversed grains were built 2026-12-24)
Quality of life
- **Record the song**: an "arm with the song" option that starts recording on the next bar when Play starts, so a whole Opal phrase lands on the beat; and a count-in click.
- **Tape snapping**: when recording during Play, trim the start to the nearest beat so Classic loops stay in time.
- **Undo for a re-recording** already works (the old tape stays in the store); add a small "previous tapes" list in Mica's menu (the last 5 tapes of this browser) to swap back without undo.
- **Keyboard**: arrow keys move Mica when she has focus (accessibility for the pan drag); `R` in her menu = REC.
- **Pop-up memory**: remember which pop-up was last open per person (workspace).
- **Touch**: bigger hit area for Mica on small screens; long-press on the film strip to seek.
Sound
- **Per-voice filter envelope** for Classic mode (pluckier tapes).
- **Pitch-follow root**: detect the tape's pitch when recording and set the root note, so C plays the recorded note's pitch.
Sharing
- **Compression on the wire**: 16-bit PCM costs ~5.8 MB for 30 s of stereo at 48 kHz; mono detection already halves identical channels. Options: send at 24 kHz when the tape has little high end, or use the browser's Opus encoder (WebCodecs AudioEncoder) where it exists, keeping PCM as the fallback.
- **IndexedDB clean-up**: forget tapes no song has used for 30 days (the store keeps a `saved` time already).
- **Host hook**: the host may want to save tapes with the song (its server, its rules): `TapeStorage` already allows it.
Studio
- **Mixer strip** shows Mica's face on a Geode track; the Scope can watch a Geode like any slot already.
- **Republish** the device kit artifacts with the Geode skin when the user wants them.

## Verification
- Unit tests (Vitest; Rust tests for DSP): model ops, concurrent-edit merging across two Y.Docs, scheduler timing, DSP output checks (aliasing, clicks).
- Dev harness: two browser windows on one project → presence, edits, live jamming audible both sides; reload restores the project.
- Library build mounted in a plain React test page with a Yjs doc passed in.

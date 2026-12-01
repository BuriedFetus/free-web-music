# Plan: Collaborative device-based music studio (core for a React host app)

## Context
Empty project `free-web-music`. We build the **core** of a collaborative music studio that will be embedded in a friend's **React** web app. The friend provides collab (live sync + persistence) via their Git repo, based on **Yjs**.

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
- Computer keyboard (MIDI later) plays the focused instrument window, with optional record into its sequencer track.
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
- LFO modes per modulator: **Free** (runs freely), **Retrig** (restarts per note), **Poly** (one per voice).

## Effects & routing
- Effects (**reverb, delay**, chorus, EQ, compressor, distortion…) are devices of kind `effect`, in the same library.
- Each track: **insert chain** (ordered effect slots) → fader/pan → **sends** to **return buses** (shared reverb/delay) → master.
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

## Step 0a: Public GitHub repo (first action after approval)
- `git init`, branch `main`.
- Files: `README.md` (project summary, device concept, status "planning"), `docs/PLAN.md` (this plan), `LICENSE` (MIT, copyright holder: GitHub user BuriedFetus — no email/real name), `.gitignore` (Node, Rust/target, OS files).
- Commit with the Co-Authored-By attribution line.
- `gh repo create BuriedFetus/free-web-music --public --source . --push --description "Collaborative device-based music studio core (WIP)"`.
- Verify: `gh repo view BuriedFetus/free-web-music` and `git status` clean.
- No code until Phase 0 design is approved.

## Roadmap (2026-11-29): the core first, so the studio can grow without breaking
The goal is many instruments, eventually AI-generated (VST-like), with nobody reviewing each one's layout. So the
core must make UI mistakes impossible, not a review round catch them (why: `docs/LESSONS.md`). In this order (GitHub
milestones):

| Step | Milestone | What |
|---|---|---|
| 1 | **Core guarantees: a new instrument can't break the UI** | the instrument contract (#32, `docs/INSTRUMENT-CONTRACT.md`) ✅, safe building blocks (#31, `primitives/space.ts`, `primitives/trace.ts`) ✅, the instrument shell (#12, `devices/Shell.tsx`) ✅, an automatic checker every instrument must pass (#24, `?e2e=check`) ✅ for instruments, tests in line (#25) ✅. ✅ merged (PR #37) |
| 2 | UI revamp: the instrument is the star | ✅ review rounds 9–11 (#21–#23) and the designer decisions (#16–#20), merged (PR #39, 2026-12-01). Left: the Piano roll's ⚙ and help text (#14, #15) |
| 3 | AI-generated instruments (trial) | an instrument generated from the contract passes the checker with no review round (#33) |
| 4 | Hardware screen 800×480 (later) | #27, once the feature set is final |

No new instruments or big features before step 1 is done. Bugs found meanwhile are fixed by the core when they
are of the kind it should prevent (e.g. the Scope wave leaving its window: #31), not patched one by one.

### Backlog (low priority, after the roadmap)
- **Keys per instrument** (user, 2026-11-30: "there might be synths where we wouldn't have a keybed by default").
  The instrument contract (#32) declares `keys: shown | hidden | none`; the shell (#12) draws or hides the on-screen
  keys in the same place on every instrument (UI rule 7), so no instrument places `PanelKeys` itself. Geode would
  default to hidden (its room is the point), Opal / Quartz / Garnet shown. Where hidden keys are opened from is
  decided with the user first (a guess: a keys icon in the panel badge). The checker (#24) asks that an instrument
  without keys can still be played (its own pads, its picture, the Piano roll).

## Milestones (updated 2026-11-25)
| Phase | Status |
|---|---|
| 0 Design + tech tests | ✅ done, approved |
| 1 Engine + Basalt | ✅ done |
| 2 Shared project, presence, undo | ✅ done |
| 3 Sequencer → Song arrangement, songs, Flint (drums) | ✅ done, reviewed ("drums and tracks are good") |
| 4 Playing together (shared Play, clock sync, live keys Even/Tight, people chips) | ✅ done, signed off ("amazing") |
| 6 Mixer (strips, meters, master) — pulled forward | ✅ built, waiting for review |
| 7 (part) Effects: Reverb, Delay, sends, draggable chain, tape/vinyl Lo-fi, main Low-pass — pulled forward | ✅ built, waiting for review |
| Extra: Scope panel, pattern previews in the arrangement | ✅ built, waiting for review |
| **5 More instruments**: **Garnet** (string synth, mock-up `design/kit/garnet.html` approved 2026-11-25) first, then Opal (pads), then Quartz (FM keys, two oscillator rows + filter block on the right). Cobalt parked | ✅ Garnet built and approved (+ Distortion); next Opal mock-up |
| Later in 7: insert effects per instrument, routing view, global modulators | open |
| 8 Hand-off package for the friend's app | open |
| Later | Tape/recorder, time/pitch, 3D view, sample pads for Flint | open |

## Phases (each = design screen → you approve → build → review)
| # | Goal | You see / approve |
|---|---|---|
| 0 | Visual direction + clickable prototype (no sound): library + drag-to-track, window workspace, instrument window with its sequencer lane, main sequencer, two-user presence. Plus tech tests: WASM worklet latency, COOP/COEP in friend's app, peer clock sync. | Prototype + test results |
| 1 | Engine core: device registry, worklet + WASM, transport/clock, **one flagship instrument** (Basalt) at full quality with its LFO/modulation and live scope, keyboard playing | That instrument, playable, final UI |
| 2 | Project model on Yjs + collab stand-in (two tabs/windows), presence, per-user undo | Two people tweaking the same instrument, seeing each other |
| 3 | Main sequencer device + instrument-window lens on its track; built-in-sequencer support | Programming patterns from both places |
| 4 | Live jamming: shared transport, note events, jitter buffer | Two people playing together and hearing each other |
| 5 | More instruments, one per slice, each with designed UI | Each signed off |
| 6 | Mixer with meters, scenes/song arrangement | Building a full track |
| 7 | Effects + routing: reverb and delay devices, insert chains, sends/returns, routing view, global modulators | A mix with shared reverb/delay and custom routing |
| 8 | Hand-off package + integration guide for friend | Running inside their app |
| Later | Tape/recorder output, global + per-track time/pitch, 3D/immersive view | Fits on the existing device/track chain |

### Phase 0 progress
- [x] Device kit design sheet: Basalt, template anatomy, materials, presence states, editor colours (`design/kit/index.html`)
- [x] Live scope + LFO/modulation assignment on Basalt
- [x] Filter envelope (Amp/Filter tabs), LFO modes Free / Retrig / Poly
- [x] Sequencer lens as piano roll: pitch, length, velocity editing; play, live record, loop, 1–2 bar length, automation lanes (Cutoff, Reso)
- [x] Theming contract: tokens + skin examples (Default / Flat / Host brand), docs/THEMING.md
- [x] Modulation matrix on Basalt: sources LFO 1 / Amp env / Filter env → any knob or envelope fader, per-route depth, no self-modulation loops
- [x] Skins split into one file per device (`design/kit/skins/`), `design/check-skin.sh`, `CLAUDE.md` with reskin recipe
- [x] Clickable 4-panel workspace (`design/kit/workspace.html`): scene grid, piano roll, mixer, device; any panel can show any view; resizable/maximisable panels and floating device windows (private layout); library drawer with drag-to-track (multiple copies); transport (scene loop / song, rec); simulated collaborator presence
- [x] Two more device skins via the recipe: Flint (drums), Opal (pads)
- [x] Main sequencer view in the workspace: clock, swing, per-track length / direction / rate, Own seq, clear
- [x] Sequencer editing: micro-timing (float step positions, Snap 1/4–1/64 or Off), record quantize options, clear + undo clear
- [x] Tech tests (`spikes/`, results in `spikes/RESULTS.md`): isolation detection + fallback, Rust/WASM DSP ≈2.2× JS, clock sync <1 ms after 10 exchanges, jitter-buffer sizing
- [ ] Still needs people: live audio latency on real speakers; COOP/COEP inside the friend's app

### Phase 1 progress
- [x] Rust engine (`packages/engine`): rack of device slots, sample-accurate event queue, smoothing, no allocation, 14 quality tests
- [x] Basalt DSP: 4-point BLEP/BLAMP oscillators at 2× with half-band decimation (aliasing ≤ -79 dB), TPT filter + drive, analog-style ADSRs, LFO (Free/Retrig/Poly), mod matrix, glide, ~1.2% CPU
- [x] AudioWorklet host (`packages/engine/web`), browser smoke test
- [x] `@fwm/studio` React library: primitives (Knob, Fader, Button, Screen, Keys) with the THEMING contracts, Basalt front panel, 5 presets, theming levels 1–3
- [x] Vite harness with COOP/COEP; Basalt alone at `?basalt`
- [ ] SharedArrayBuffer ring (MessagePort only so far)
- [ ] Skin check of the React Basalt in Flat / Brand (renders, not yet reviewed side by side)

### Phase 2 progress
- [x] Project model on Yjs (`packages/studio/src/model/project.ts`): tracks, device params/routes/preset, patterns per scene, automation, tempo, swing. Top-level types only, nested maps created with their track (no creation races)
- [x] Per-user undo/redo (Y.UndoManager by origin). Discrete actions are always separate undo steps; drags merge
- [x] Semantic presence over awareness: who is on which track/scene, which control or note they are touching; rings and name tags on knobs/faders, outlined notes, avatars on tracks and devices, people chips
- [x] Private workspace: 2×2 resizable/maximisable panels, any view in any panel, saved per user in the browser
- [x] `<Studio doc awareness channel user theme onEngine />`; collaboration stand-in in the harness (`tabSync.ts`: BroadcastChannel between tabs + localStorage)
- [x] Live keys reach everyone through the host channel and play on each client's own copy of the instrument (immediate; Phase 4 adds the shared clock and jitter buffer)
- [x] Two-tab end-to-end test in real Firefox (`?e2e=a` / `?e2e=b`): 9 checks pass
- [ ] Floating device windows (prototype has them; panels cover the need for now)

### Phase 3 progress
- [x] Main sequencer on the audio thread (`Sequencer` in `worklet.js`): sample-accurate, per-track length / direction / rate, swing, micro-timing, same-pitch retrigger, automation per step, mute; 9 timing tests
- [x] Main sequencer view: step lanes, playhead, length, direction, rate, mute, clear (undoable), remove track (undoable)
- [x] Piano roll: add / move / resize / delete, Snap 1/4…1/64/Off, keyboard nudging, quantize, velocity lane, automation lanes for every continuous param, peer edits outlined
- [x] Live recording: notes (Rec quantize, latency-compensated) and knob moves (as automation) while Rec + Play
- [x] ~~Scenes A–D~~ replaced after user testing (2026-11-23) by the redesign below
- [x] Redesign, approved as a mock-up (`design/kit/arrange.html`): patterns belong to each instrument (named, 1 step–8 bars); the main sequencer is the **song arrangement** (instruments × TRACK rows; a TRACK lasts as long as its longest pattern); the audio thread plays the song (Loop TRACK / Loop SONG, jump to a TRACK on the beat); typed BPM; song-wide key
- [x] Songs: Save, Save as copy, saved-song list, New from INIT, "not saved" shared by everyone; storage through the host's `SongLibrary` (the harness uses localStorage)
- [x] Flint (drum machine), pulled forward from Phase 5 at the user's request: synthesized 8-pad kits (8 drum types × 4 characters), kit presets, drum grid in the Piano roll panel with a length per pad row, accent, rolls, velocity, pad mute / solo
- [ ] Flint: sample pads (later; goal: no download from a server for everyone)
- [ ] "Own seq": plumbing done (flag reaches the engine), waits for a device with a built-in sequencer (Cobalt, Phase 5)
- [x] ~~Play/stop is local per person~~ shared since Phase 4

### Phase 5 progress: Garnet (string synth)
User's asks (2026-11-25): fake strings you can strum; the scale's notes lit; Chord mode with chord types, each chord built in the song's key; a guitar-like analog sound. Family layout for the synths: two rows with the filter (Garnet: amp) block on the right.
- [x] Mock-up with real sound (`design/kit/garnet.html`): Chords mode (strips = chords of the key; Triad / 7th / sus2 / sus4 / add9 / Power; guitar voicings found by a search over shapes), Notes mode (frets 0–12, scale lit, root brightest, slide by dragging), Pick / Body / Amp / Play controls, 7 presets. `?selftest` checks tuning and levels offline at 44.1 / 48 kHz, `?livetest` a live strum
- [x] Slice 1, engine: `src/devices/garnet.rs` (device kind 3): six Karplus–Strong strings with pick position and hardness, tuning-compensated loop (tests: within 0.2 cents on every string at 44.1 and 48 kHz), notes given to strings like a guitarist's hand (strums land on the right strings), Ring (how long a string sounds after note-off), palm mute, vibrato, Slide (off by default: legato glides one string), body (Nylon / Steel / Hollow / Electric) and amp (Drive 2× oversampled and level-matched, Cab, Presence) with RBJ biquads (`dsp/biquad.rs`). String loops come from the static pool (now 4 MiB), one block per slot, reused. Manifest `devices/garnet.json`. Tests `tests/garnet.rs` (10). ~1.7% of a core for six strings
- [x] Slice 2, device in the studio: `devices/garnet/Garnet.tsx` (Pick / Body rows with a stepped Body dial, Amp block with a stepped Cab dial, Play row, 7 presets, shared knobs with presence), skin `skins/garnet.css` (the panel draws the sunburst glow; the token texture is a grain that tiles), Library category Strings, `engine.js` kind 3, manifest maps `sq` / `sq0`
- [x] Slice 3, the neck: Chords (strips = chords of the song's Key, no key = C major; types Triad / 7th / sus2 / sus4 / add9 / Power; shapes from `devices/garnet/music.ts`) and Notes (frets 0–12, scale lit, root brightest, Only scale notes). Drag across strings to strum (speed = velocity), click a chord name or keys 1–7 (Shift = up). A string rings until plucked again, a chord without it is strummed, or 4 s. Rec: notes recorded, and a strum stays a strum under quantize (Garnet notes within 75 ms keep their distance from the first). Mode / type are per person (localStorage). Tests: `test/garnet.test.ts` (5), browser `?e2e=garnet` (13)
- [x] Distortion knob (user, 2026-11-25: "distortion/fuzz warmth … electric metal guitar feel"): a pedal before the amp. It tightens as it gains (low cut, mid push, fizz cut), then an asymmetric stage (even harmonics: warm fuzz) and a second stage (high-gain metal); level-matched (+5 dB at full), sustain 0.07 → 0.75 a second in. The amp now runs 4× oversampled with a fast tanh (`sat`): 3% of a core for six strings. Presets Warm Fuzz and Metal; Crunch and Lead Drive use it. Tests in `tests/garnet.rs` (12)

### Phase 5 progress: Opal (pad synth; user, 2026-11-25: "Opal is important I love pads"; built in full auto at the user's request, no separate mock-up)
- [x] Engine `src/devices/opal.rs` (device kind 4): 8 voices; Osc 1 (Saw / Square / Triangle / Sine + Shape) stacked 1 / 3 / 5 / 7, detuned (up to ±40 cents at the outer ones) and spread left to right; Osc 2 an interval away (−1 oct, unison, +5th, +1 oct, +2 oct) with Fine; Air (noise); two SVF low-passes per voice (stereo) with Env and Swell (a filter envelope with its own slow attack) and gentle key tracking; ADSR; Drift (every oscillator wanders a few cents on its own); Movement (slow LFO on cutoff and Shape); ensemble chorus Off / I / II / I+II (two short modulated delays moving in opposite directions, darkened like a bucket-brigade chip); Width (mid/side); Level with a soft limiter. Free-running oscillators start at random phases. Manifest `devices/opal.json`. Tests `tests/opal.rs` (7): manifest, in tune within 1 cent at 44.1 / 48 kHz, bounded at every stack / chorus / extreme setting and silent after release, voice reuse and stealing, slow attack swells, chorus and width make it wide, 8 voices × 7 + chorus = ~4% of a core
- [x] Panel `devices/opal/Opal.tsx` in the synth family layout: OSC 1 / OSC 2 rows, FILTER block on the right, then AMP and MOTION (Chorus as four buttons). Shares Garnet's knob and stepped dial (`GKnob`, `StepDial`, now exported). Skin `skins/opal.css` (pearl casing, the panel draws a play of colour from `--dev-acc` and `--dev-lcdink`). 8 presets (Warm Pad, Ensemble Strings, Glass, Dark Drone, Choir Air, Super Saw, Dream Keys, Slow Bloom). Library: Keys & pads. Harness `?opal` shows it alone. Browser `?e2e=opal` (8)
- [x] User's listening review: "OPAL is perfect !" (2026-11-25)
- [x] Modulation like Basalt (user: "please make some LFO / Enveloppe modulation similar to the BASALT"): the Motion LFO (Rate + new LFO wave: Sine / Triangle / Square / Random), Amp env and Swell env (of the voice played last) assign to any continuous knob (Assign, then click the knob; purple sweep arcs; route list with depth −100…100 and ×). Engine routes in `opal.rs` (`eff` = knobs after modulation, used by the sound and shown on the knobs); a source can't move its own controls. Shares Basalt's `ParamKnob` (now exported, with a `format` override). Tests: `tests/opal.rs` routes test, browser `?e2e=opal` (assign → route → the engine's cutoff moves)

### Phase 5 progress: Quartz (FM keys; user, 2026-11-25: "Go with Quartz since it's easier")
- [x] Engine `src/devices/quartz.rs` (device kind 5): 8 voices; two rows, each a carrier pushed by its own modulator (phase modulation): Wave (Sine / Warm / Hollow / Pulse), Pitch (−1 oct … +2 oct), Harmonics (½ … 14), Depth (index up to 8), Env (the push falls to 20% after each strike: the bark), Level; low-pass with Touch (harder = brighter, the filter opens a little), ADSR, stereo Tremolo (Speed), Drive (level-matched), Level. Phases restart on each strike (the same attack every time); the push eases off above middle C. Manifest `devices/quartz.json`. Tests `tests/quartz.rs` (7): manifest, in tune, bounded at every wave / setting and silent after release, voices, a struck key barks then mellows and touch brightens, tremolo, ~2.6% of a core for 8 voices
- [x] Panel `devices/quartz/Quartz.tsx` (family layout: ROW 1 / ROW 2, FILTER block, AMP, PLAY), existing porcelain-and-teal skin `skins/quartz.css`, 8 presets (Tine Keys, Soft Rhodes, Bell Glass, Marimba, Digital Piano, Organ Pipe, Wurly Bark, FM Bass). Harness `?quartz`. Browser `?e2e=quartz` (6)
- [x] Modulation like Opal's (user, 2026-11-26): a mod LFO (LFO rate, LFO wave Sine / Triangle / Square / Random), Amp env and Bark env (row 1's push) assign to any knob. The Modulation row is shared: `devices/ModRow.tsx` (`useAssign`, `ModRow`). Tests: `tests/quartz.rs` routes test, browser `?e2e=quartz` (assign → route → the engine's cutoff moves)
- [ ] User's listening review

### SEND knobs on every instrument (user, 2026-11-25: "If I rotate the reverb … from OPAL I want to see it move also on the MIXER")
- [x] `devices/Sends.tsx` in the header of Basalt, Garnet, Opal, Quartz and Flint: Reverb / Delay = the Mixer strip's sends (`DeviceHost.sends`, the song's `mix.rev` / `mix.dly`), so either side moves the other, for everyone; presence uses the same `mix.rev` / `mix.dly` controls as the Mixer. Shown only inside the studio (a host). Browser: `?e2e=opal` checks both directions


### Play in the song's key (user, 2026-11-26: "When I choose a Key i'd like to have the keyboard note to match the scale … so that we never do wrong note")
- [x] With a Key set (top bar), the computer keys play only notes of the key: A = the root, the home row A S D F G H J K L ; walks up the scale, the row above (Q W E R T Y U I O P) plays it an octave higher; Z / X still change octave; "No key" = the usual piano layout. `model/scales.ts` (`SCALE_ROW`, `scaleStep`, `snapToKey`), `useComputerKeys({ songKey })`. On-screen piano keys (Basalt): notes outside the key are dimmed and play the nearest key note (a tie goes up); the root is marked. Drum pads unchanged; Garnet's neck already follows the key. Opal and Quartz got the same on-screen keys with octave buttons (`devices/PanelKeys.tsx`, user 2026-11-26). Octave + is on top and − below everywhere (user: the old order was confusing). Keys are taller (180 px). Computer keys light the panel's keys while held (`StudioCtx.myHeld` → `DeviceHost.myHeld`); on Garnet they light the note's place on the neck (the string the engine uses: highest that reaches it, frets 0–12) and ring that string (browser `?e2e=garnet`). Tests `test/scales-keys.test.ts` (3)

### Recording takes (user, 2026-11-26)
- [x] **Shift+Space** arms / disarms Rec (Space stays Play). Rec still records while playing.
- [x] A take runs past the loop: from its first note, time counts on from there (`recTake` in `Studio.tsx`), and the pattern grows a bar ahead of the playhead (so the song doesn't loop back mid-take), up to **MAX_LEN = 512 steps = 128 beats = 32 bars** (was 128 steps); past that the take wraps to the start and overdubs. Piano roll length buttons go to 32 bars.
- [x] Wait for a note (user: "WAIT till something is played to start if the song isn't already started"): Rec armed while stopped shows "· waiting"; the first note played starts the song (from the selected TRACK) and lands at step 0 of that instrument's pattern (a new one if the cell is empty); the take is pinned to the song's clock once it plays. Browser `?e2e=opal`
- [x] Head start fixed: a take that starts the song makes the transport start already that far in (`TransportSync.play(row, since)`), so the song's step 0 is the first note and later notes keep their timing (browser: the 2nd note lands within a step of where it was played)
- [x] Piano roll length: typed in bars (`LenInput`, 1.5 = a bar and a half), presets (1–32 bars) in a "bar ▾" dropdown instead of six buttons; **Duplicate pattern** (green, token `--fwm-ok`: twice as long, notes and automation repeated, one undo step, `Project.duplicatePattern`) next to **Clear pattern** (now red). Tests: project test, studio component test
- [x] Clicking Rec (or right-click) while stopped arms it and starts the song (user, 2026-11-26); Shift+Space while stopped arms and waits for the first note
- [x] Click Rec = overdub (adds notes); **right-click Rec = replace** (the take's first note clears that pattern). Tests: project test (512 max), browser `?e2e=opal` (Shift+Space, a take past the loop point, replace)

### Geode: a sampler with a little room in it (user, 2026-11-26; replaces the earlier "grow a sound" idea)
Full approved plan (5 rounds with the user): sample-based synth, starts empty, records up to 30 s from any instrument in the session, the tape lives in the browser and is sent live to the others (never stored on a server). Front = a wireframe room with **Mica** (our own crystal character; not Anthropic's Clawd), controls in a dock at the bottom centre (always visible): Mica's face (record menu: Trim / Remove / Rec, zooms into her head), Thermometer (FREEZING…HOT macro, Mica's clothes), Fan (Air = the window: filter sweep, blinds sway = LFO), Room (Geode's own reverb, the room stretches into the distance) + Wet, Echo (her voice wave bounces off the back wall, one round trip per repeat) + Wet, Breath (Pluck…Swell, her singing follows the ADSR), Light (master low-pass, the room dims), Grains (dry/wet; memory wall + sparks), Crunch (dry/wet). Macros blend (weighted average of their "wishes", each link scaled), never a plain sum. The back of the device (every knob, the macro scale matrix) is a hidden debug flip.
- [x] Slice 0: mock-up with sound `design/kit/geode.html` (published privately): JS AudioWorklet sampler (classic + grains, ADSR, crush), WebAudio chain (drive, body, thin, tone, window filter + LFO + air noise, chorus, echo, convolution room, lamp), the room on a canvas, Mica's outfits by temperature, rings that follow the envelope, echo wavefronts (spiky with drive, stepped with crunch, dotted with grains), memory wall + sparks, recording into her head (waits for sound, the keys play the input instrument while armed, trim, remove + undo), the back panel. `?selftest` renders offline at 44.1 / 48 kHz; preview options `?temp=&air=&room=&light=&crunch=&grains=&echo=&play&rec`
- [ ] Mock-up round 2 (user feedback, 2026-11-26: "design is good, sound isn't"):
  - [x] Compressor + limiter at the end of the chain (also in the engine plan)
  - [x] More control on the ADSR (Breath: the macro plus Attack / Decay / Sustain / Release)
  - [x] The window sweep should change the sound more, especially when warm
  - [x] Coloured noise for the wind, following the temperature: brown (HOT), pink (WARM), grey (CHILL), white (FREEZING)
  - [x] Neon: sharper and cooler when cold, softer and warmer glow when warm
  - [x] Grains come out of Mica's crystal outline as small fractal lines that split (not mouth bubbles)
  - [x] Tape speed on Mica's face icon
  - [x] More ways to shape the sound ("I don't feel that I can manipulate the sound that much"): grain size, density and spread on the Grains icon; drag on the memory wall to choose where the grains read
  - [x] Not only granular (user: "more ways to modulate effects and samples"): tape modes Classic / Reverse / Slices (8 slices on 8 keys) in Mica's menu; a **Motion** icon = the modulation hub (LFO shape sine / triangle / square / random, tempo-synced speed 1/8 … 4 bars, depth; moves Window, Pitch, Pan, Grain position, Echo, Room, Crunch; Mica sways with it)
  - [x] Stuck notes fixed (a note let go before the sound was ready never got its off); Escape = all notes off; popups sit to the side so Mica stays visible
  - [x] Image prompts for the user's image generator in `design/refs/prompt/` (git-ignored): Mica's outfits, the room, the dock icons, recording in her head, the temperature sequence
  - [x] Round 3 (user: "hard to play around, no sample playback on Mica's icon"; "drag and drop Mica for PAN … automated walk"): **▶ PLAY** in Mica's menu plays the trimmed tape once (a playhead runs along the film strip, the reels spin); **drag Mica** in the room: left / right = pan, farther back = quieter with more room (front/back is my addition: easy to drop); **Mica walks** (in Motion): Stay, Left ↔ right, Boomerang, Circle, Random, 1–8 bars, around where you dropped her, with stepping legs and a lean; "Back to the room" moved to the top right
- [ ] User review of the mock-up (later; the user asked me to build the rest of the milestone meanwhile, 2026-11-26: "do the rest of the milestone for the Geode app and commit")
- [x] **Slice 1, engine** (`src/devices/geode.rs`, kind 6, manifest `devices/geode.json`, 59 params, 15 tests in `tests/geode.rs`):
  - tape bank per slot from grown wasm memory (`fx::line::take_big`), never the shared 4 MiB pool; the room / echo / chorus lines carved from the slot's own block (`fx::line::with_arena`, also used by any future device with big effects)
  - 8 voices: Classic (key-pitched loop of the trimmed part), Reverse, Slices (8, one per scale degree), blended with Grains (64-grain pool, Hann table, 4-point Hermite reads, level kept steady across size/density); ADSR = the dsp `Adsr`
  - chain as in the mock-up: crunch → drive → body (new `Biquad::lowshelf`) → thin → tone → window filter (+ sway LFO, coloured wind noise that only blows while a voice sounds) → chorus → echo (fx `Delay`, tempo-synced) → room (fx `Reverb` with a new `t60` override + early reflections) → compressor + make-up + limiter → distance + place pan + motion pan → lamp → level
  - macros in the engine: `macro_mix` (weighted average, scaled links), Temperature / Air springs (the same easing for everyone), Room, Breath; Motion LFO and Mica's walks follow the song (`Device::tempo`, fed every block by the worklet: `fwm_tempo`), Random is hashed from the beat so every computer agrees
  - new generic hooks: `Device::viz` (`fwm_viz`: numbers for a panel's pictures, sent in `tick.devices[slot].viz`), `Device::command` (`fwm_command`: tape play / seek / clear), `fwm_sample_alloc` / `fwm_sample_set`, recording tap `fwm_capture` (`engine.capture(slot, fn)`)
  - CPU: worst case (8 voices, 64 grains of 300 ms, everything on) 16% of one core natively
- [x] **Slice 2, tapes** (`model/sampleStore.ts`, `studio/useTapes.ts`, 8 tests): REC arms a tap on any other track (after its fader), waits for sound, records up to 30 s, the keys meant for the Geode play the input while armed; trimmed, normalised, rounded to 16 bits, fingerprinted (FNV ×2 on the PCM: identical everywhere). Kept in IndexedDB (or a host `tapes: TapeStorage` prop), sent in paced chunks (`{t:'smp'}`, 24 KB PCM each, 4 per 40 ms) on the live channel; a newcomer asks (`{t:'smp?'}`), whoever has it answers after a random wait unless someone else already is. The song holds only `TapeMeta` (`Project.tape / setTape`, saved in song files, undoable). Peers at another sample rate resample on load.
- [x] **Slice 3, panel** (`devices/geode/`: `Geode.tsx`, `room.ts`, `presets.ts`, `types.ts`; skin `skins/geode.css`, tokens `--dev-geode-*` in device-base.css and the My look brief): the room painter is the mock-up's drawing, reading every colour from tokens; the dock and its pop-ups; Mica's memory (REC / STOP, TRIM with a waveform, REMOVE + Undo toast, PLAY, DEMO tape, Classic / Reverse / Slices, speed, position, "getting the tape 40%" / "waiting for someone who has it"); drag Mica (pan, distance), drag the film strip (grain position); the hidden back (`?geodeback`: every knob behind the macros with its macro arc, the Temperature scales, dynamics + squash meter, modulation); 8 presets that never move Mica or the trim; Library → Samplers; harness `?geode`; browser test `?e2e=ga` + `?e2e=gb` (two tabs: record an Opal through Mica's REC, play it, thermometer eases, PLAY, REMOVE + Undo; the other tab gets the tape live and plays it; the song stays ~3 KB)
- [x] QA pass: the Classic loop seam fade, the meter while armed, the muted-input warning, Escape, FILE / drop a file, grain events reaching the panel, full-width room, click Mica = her memory, presets keep her place, the back fixed, `?e2e=gp` (tape back after a reload), e2e at 44.1 kHz
- [x] User feedback 2026-11-27: lighter drawing (no blur, no dust), darker room, the lamp a dimmable neon, the tape plays once unless Loop is on (each new pass fades in, Fade in 5–250 ms)
- [x] User feedback 2026-11-27 (evening): a ring for every note, the Light dims only the lamp; live bars on every slider (what you hear), drag the back wall = room size, drag dock icons up / down = their amount (icons fill up), bare thermometer; Mica's walk and Motion no longer restart on a TRACK loop (`Sequencer.clock`); Pluck really plucks
- [ ] The user's ideas for the other pop-up menus (they are thinking about them)
- [x] Piano roll automation (2026-11-27): only lanes that hold something show (+ Automate a knob opens a new one), Clear per lane, Clear all automation of the instrument in every pattern (asks once, Ctrl+Z undoes)
- [x] Piano roll Shift+drag (2026-11-27): copies the note and drags the copy; the automation under the original (every knob, the steps it covers) is copied by the same number of steps on release
- [x] Piano roll fills its panel (2026-11-27): rows grow to fit (12-34 px, then scroll); Lanes dropdown (Hidden / Velocity / Automation (n)), remembered per browser, starts Hidden; the how-to text folds away
- [x] Piano roll zoom (2026-11-27): − / + (100-300%, 150% by default, remembered) sets how many keys are in view (100% = 2 octaves, 150% ≈ 16 keys, 300% = 8), rows never thinner than 14 px × zoom; the whole pattern always fits across (lines and ruler numbers thin out when steps get narrow); bigger keys and ruler text; note names inside the notes once rows are 18 px+. For a friend with glasses
- [x] Piano roll as a table (2026-11-27): every vertical line is its own element placed like the notes (step < beat < bold bar); the ruler is the table's sticky first row (same width as the grid, so no scrollbar offset); lanes leave the same scrollbar room. One toolbar row (Snap, Fold, Pattern ▾, zoom, Lanes); name/length/direction/rate/quantize/duplicate/clear fold into Pattern ▾. Panels get ⟷ Whole row
- [x] Geode Motion at 0 = nothing moves (2026-11-27): Mica's walk is scaled by Motion depth (sound and picture); picking a walk at 0 turns Motion to half
- [x] Geode room (2026-11-27): + / − beside the Room icon in the dock (size steps of 10%); drag the ceiling lamp up / down = Light; drag the window up / down = Air (open / closed; the sash follows the finger: a drag the window's own size opens it fully, the 250 px scaling is only for the dock icons)
- [ ] Wall objects for more macros: suggestions given to the user (clock, mirror, rug, plant, door, hourglass, shelf of jars, metronome); user loves them (2026-11-27): clock and metronome benched; rug also muffles the echo tail (low-pass in the echo loop). Jars must show shimmer from anywhere (TEMP's FREEZING shimmer and others fill the jar too, a ghost level). Mock-up built (2026-11-27): `design/kit/geode-objects.html` (rug soaks up the room and dulls echo repeats, door = SEND knobs, mirror = width + click to flip the tape; `?selftest` at 44.1/48 kHz passes), approved and built (2026-11-27): engine params rug (61) and width (62): the rug is a macro (darker, shorter tail, softer slap-backs, echo tone ×0.3), the mirror is M/S width and its click toggles mode Classic/Reverse; the door is the track's SEND knobs (rev = door × 0.8, delay from a quarter open, up to 0.5). Browser test `?e2e=gobj`. Next: build order rug + door, mirror + plant, hourglass + jars
- [x] Saved presets, every instrument (2026-11-27, user's pick C + A): **Save** beside the preset screen (name, Save as new, Replace, list with delete); "Mine" come after the factory presets in ‹ ›, shown as ★ name. Kept by the host's `PresetLibrary` (`<Studio presets={…}>`: list / save / remove per instrument, per person) or, without one, in this browser (`browserPresetLibrary`, localStorage `fwm.presets.<user>.<device>`). Never in the shared song. Geode presets skip Mica's place and the trim. Shared component `devices/PresetBar.tsx`, cache `model/myPresets.ts`
- [x] Song arrangement cells (2026-11-27): double-click opens the pattern in the Piano roll (brings the Piano roll forward; an empty cell gets a new pattern), right-click or the ✕ on hover empties it
- [x] Knobs follow automation (Garnet's GKnob and the shared ParamKnob): they show the engine's value while it differs from the stored one, unless you are turning the knob
- [x] Garnet: Chords / Notes switch removed (the neck always shows notes), chord type buttons gone with it; round notes when the chord guide is off, labelled rectangles when it is on. The chords of the key stay as a row of buttons in the PLAY row (user's pick): click to strum, keys 1–7 (Shift: up), they light when they strum. `?e2e=garnet` updated (22 pass)
- [x] Recording keeps a length you set (2026-11-27): a take only grows a new, empty 1-bar pattern (up to 32 bars); a pattern with a length you chose, or with notes, keeps it and the take loops inside it, overdubbing. Browser check in `?e2e=opal`
- [x] Tab zooms the panels (2026-11-27): mouse over the panels, Tab = full size / all four, and back into the same panel. Shift+Tab and typing untouched
- [ ] Proposed, awaiting a yes: rings = Mica's voice only (real tape level, solid lines); grains shown on the memory wall (a flash per grain) and as sparks faded by the grains' real level; needs the engine to report each voice's real level instead of the envelope
- [ ] The user plays it (the sound by ear, the feel of the springs, dragging Mica on a touch screen)

#### Geode: suggestions for later (mine, 2026-11-26; not started, pick any)
Quality of life
- **Record the song**: an "arm with the song" option that starts recording on the next bar when Play starts, so a whole Opal phrase lands on the beat; and a count-in click.
- **Tape snapping**: when recording during Play, trim the start to the nearest beat so Classic loops stay in time.
- **Undo for a re-recording** already works (the old tape stays in the store); add a small "previous tapes" list in Mica's menu (the last 5 tapes of this browser) to swap back without undo.
- **Keyboard**: arrow keys move Mica when she has focus (accessibility for the pan drag); `R` in her menu = REC.
- **Pop-up memory**: remember which pop-up was last open per person (workspace).
- **Touch**: bigger hit area for Mica on small screens; long-press on the film strip to seek.
Sound
- **Shimmer** at FREEZING (an octave-up feed into the room's tail), in the plan but not built.
- **Per-voice filter envelope** for Classic mode (pluckier tapes), and a **loop crossfade** so a Classic loop never clicks at its seam (now it wraps hard).
- **Pitch-follow root**: detect the tape's pitch when recording and set the root note, so C plays the recorded note's pitch.
- **Grain reverse chance** and **freeze** (hold the grain head while a key is held), from the original plan.
- **Stereo width** knob on the back.
Sharing
- **Compression on the wire**: 16-bit PCM costs ~5.8 MB for 30 s of stereo at 48 kHz; mono detection already halves identical channels. Options: send at 24 kHz when the tape has little high end, or use the browser's Opus encoder (WebCodecs AudioEncoder) where it exists, keeping PCM as the fallback.
- **IndexedDB clean-up**: forget tapes no song has used for 30 days (the store keeps a `saved` time already).
- **Host hook**: the host may want to save tapes with the song (its server, its rules): `TapeStorage` already allows it.
Studio
- **Mixer strip** shows Mica's face on a Geode track; the Scope can watch a Geode like any slot already.
- **Republish** the device kit artifacts with the Geode skin when the user wants them.


### Song arrangement cells (user, 2026-11-25: "double-click to remove a pattern … drag and drop (copy to this track)")
- [x] Double-click a cell (or Delete) empties it; the pattern stays with its instrument; toast with Undo
- [x] Drag a cell onto another TRACK of the same instrument: the same pattern plays there (edits change both); hold Ctrl / Alt when dropping for a separate copy ("Groove 2"). `Project.placePattern` (one undo step). Pointer-based (Firefox can't drag buttons natively; works with touch), a label follows the pointer and says what will happen, Escape cancels, the panel scrolls at its edges
- [x] (user: "I should be able to drag into another track") onto another instrument: a copy there (same notes and length; automation stays behind unless it's the same kind of device); melodies only to melodic instruments, drum patterns only to drum machines (the label says why not). Onto "+ Add TRACK": a new TRACK that plays it. Tests: project test, browser `?e2e=arrange` (13)

### My look (user, 2026-11-25: "my friends … send them to their claude-agent to revamp the UI to their liking without impacting the UI of other users")
- [x] Each person keeps their own stylesheet (`model/look.ts`, `studio/LookPanel.tsx`, top bar **My look**): copy a brief for their AI agent (rules, every token, the main classes, their current look), paste or load the CSS, Try / Keep / Back to default. Kept in this browser (`fwm.look.<user>`) or by the host (`look` / `onLookChange` props); never in the Yjs doc. Nested under `.fwm-root`, `@import` and remote `url()` removed, @font-face / @keyframes lifted out; `?nolook` switches looks off. Docs `docs/LOOKS.md`, THEMING.md level 4. Tests `test/look.test.ts` (8, incl. "the brief names every token"), browser `?e2e=look` (12)

### Mixer and effects (pulled forward from Phases 6–7 at the user's request; mock-up `design/kit/mixer.html`, approved 2026-11-25)
- [x] Slice 1, mixer: engine strips per slot (level with a cubic fader curve, 0.8 = 0 dB; balance pan; mute; ~10 ms gain glide) and master, peak meters (`src/mixer.rs`, `fwm_mix / fwm_master / fwm_meters`, `engine.setMix / setMaster`, `tick.meters`); shared mixer settings in the song (`Project.mix / setMix / masterLevel`, flat `mix.*` keys on each track, saved in song files); **Mixer** panel (`views/MixerView.tsx`, skin `skins/mixer.css`): strips with M / S (M is the instrument's one Mute), Pan, large fader with L/R meters, dB, master. Solo is resolved by the studio. Tests: `tests/mixer.rs`, project tests, browser `?e2e=mixer`
- [x] Slice 2, Reverb (Dattorro plate: size = decay 0.4–6 s, measured; pre-delay; tone) + Delay (tempo divisions, ping-pong, feedback through low cut + tone + soft saturation, bounded at max) with Reverb / Delay send knobs per strip (post-fader), and the effects chain: each effect a stage in chain order (`src/fx/`), Reverb / Delay add their return where they sit; unused Reverb / Delay sleep at zero cost. Shared in the song (`fwm.fx`, `model/fx.ts`), saved in files. UI `views/FxRack.tsx`: shown when the Mixer panel is maximised (or the master's chain button), arrows, drag by title / ◀ ▶ / × / shelf, a picture per effect
- [x] Slice 3, Lo-fi (tape / vinyl in Rust: wow, flutter, saturation level-matched at a typical level, age, noise, crackle, mix; off = untouched, no delay; each style keeps its own settings) and the main Low-pass (resonant SVF, cutoff glides in pitch; fully open = exact bypass, the default). Effect memory: one static pool in WebAssembly (`fx/line.rs`). Tests: `tests/fx.rs` (10), project tests, browser `?e2e=fx` (17)
- [x] Song arrangement cells preview their pattern (mini roll / pad grid, bars and beats) with a playhead while playing (user request)
- [x] Slice 4, Scope panel (`views/ScopeView.tsx`): the master (after effects) or one instrument (after its fader) through an engine probe (`fwm_probe`, `engine.setProbe`, `tick.probe`, 4096 samples, only while a Scope is open); Wave with a rising-zero-crossing trigger, 5–40 ms, height following the level (peak dB readout); Spectrum (Hann + FFT in the browser, log frequency, smooth fall); Freeze. View settings are per person. One probe per engine: two Scope panels show the same source (the last one picked). Tests: `tests/mixer.rs` probe test, browser `?e2e=scope` (9)

### Phase 4 progress (mock-up `design/kit/together.html`, approved 2026-11-24)
- [x] Slice 1, shared transport (`packages/studio/src/collab/transport.ts`): clock difference per peer from ping / pong (lowest-delay quarter, median); Play starts everyone on the same sample after a short lead (worst recent delay + 30 ms, 60–400 ms, 0 when alone); TRACK clicks and Loop TRACK / SONG reach everyone; the driver (last to press Play / click a TRACK) says where the song is once a second and anyone > 4 ms off seeks (drift, tempo changes, song edits); newcomers ask ("hello") and drop in; **Play alone**. Engine: `playAt / seek / where`, page time ↔ audio time via `getOutputTimestamp`. Tests: `packages/studio/test/transport.test.ts` (simulated network), sequencer start / seek to the sample, browser `?e2e=ta` + `?e2e=tb` (two tabs measured 0.2–2.7 ms apart)
- [x] Slice 2, live keys and knob turns in time (`collab/liveTiming.ts`): keys and knob turns carry the moment they were heard by their player; **Even** plays them at that moment + a lag (p95 of recent arrivals + 3 ms, measured as arrival − sent so clock estimates can't move it; glides up 2 ms / down 0.5 ms per key), **Tight** on arrival; a release keeps its press's lag; per person (`ws.liveMode`, top bar "Live keys Even / Tight"). The worklet plays timed events to the sample (`{t:'at'}`, `noteOnAt / noteOffAt / setParamAt`). A knob someone turns live is held from the doc's updates until 250 ms after their last turn (`HeldParams`), then set to the doc's value. Play starts no sooner than everyone's sound cards can play it (pings carry each output delay)
- [x] Slice 3, people chips: "● in time · 45 ms" (network delay from the pings; red "far" above 150 ms), "joining…", "playing alone"; tooltip says the Even lag and the share of late keys

**Phase 0 complete.** Handoff notes for Phase 1: `docs/HANDOFF.md`.

## Verification
- Unit tests (Vitest; Rust tests for DSP): model ops, concurrent-edit merging across two Y.Docs, scheduler timing, DSP output checks (aliasing, clicks).
- Dev harness: two browser windows on one project → presence, edits, live jamming audible both sides; reload restores the project.
- Library build mounted in a plain React test page with a Yjs doc passed in.

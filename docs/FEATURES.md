# Feature map

What a person can do in the studio, where it shows on screen, and the one piece of code that does it.
Read this **before adding a control, view or row**: if the action is already here, link to it instead of
building a second one. Every change that adds, moves or removes a feature updates its line here.

Paths are under `packages/studio/src/` unless they start with `apps/`. ⚠ marks the same action in more
than one place (see [Duplicates](#duplicates)).

## How the pieces fit

- **The song** (shared by everyone in the session) lives in a Yjs doc. All reading and writing goes
  through `Project` in `model/project.ts`: `addTrack`, `setCell`, `undo`... A view never edits the doc itself.
- **My workspace** (private to each person: selected instrument and TRACK, snap, loop, Wait...) is `ws` /
  `setWs` from `useStudio()` (`studio/context.ts`). Panel layout is private too, saved in the browser
  (`studio/Workspace.tsx`).
- **Everything a view needs** comes from `useStudio()`: the project, play/stop, notes, toasts, tapes, look.
  It is built in `studio/Studio.tsx`.
- **Going to another view:** `openView(view, full)` in `studio/nav.ts` (the event `fwm:open-view`). The panel
  grid in `Workspace.tsx` brings that view forward; with `full` it comes up full size and remembers the way back
  (Esc or ← in its header).
- **Icons and tooltips:** icons are `studio/icons.tsx` (one set). Any element with `data-tip` (and
  `data-tip-more`, `data-tip-key`) gets a tooltip from `studio/Tips.tsx`, mounted once. Don't use `title` for new controls.
- **Instruments** are listed once in `devices/registry.ts` (name, component, keyboard layout). Each one is
  `devices/<id>/`, its sound is Rust in `packages/engine/`.
- **Words:** in code a *track* is an instrument; the song's rows (TRACK 1, TRACK 2... on screen) are *rows*.

## Screen

| Area | File |
|---|---|
| Top bar (one row: ☰, song, transport, tempo, swing, key, undo, people, sound) | `studio/TopBar.tsx` |
| Song menu (name, save, open, new) | `studio/SongMenu.tsx` |
| My look panel | `studio/LookPanel.tsx` |
| The 2×2 panels, their headers, view picker | `studio/Workspace.tsx` |
| Song arrangement | `studio/views/SeqView.tsx` |
| Piano roll (and Flint's step grid) | `studio/views/RollView.tsx`, `studio/views/DrumGrid.tsx` |
| Device | `studio/views/DeviceView.tsx` + `devices/<id>/<Id>.tsx` |
| Mixer, Effects | `studio/views/MixerView.tsx`, `studio/views/FxRack.tsx` |
| Scope | `studio/views/ScopeView.tsx` |
| Library (the manual) | `studio/views/LibraryView.tsx`, pages in `studio/manual.ts` |

## Playing

| Action | Where on screen | Code |
|---|---|---|
| Play / stop | Top bar ▶ icon; **Space** | `setPlaying` (Studio.tsx); Space in Studio.tsx keydown |
| Record (overdub / replace) | Top bar ● icon, right-click = replace; **Shift+Space** arms and waits | `setRec` (Studio.tsx) |
| Loop TRACK / Loop SONG | Top bar, one button that switches (shows TRACK or SONG) | `setLoop` (Studio.tsx), shared with the group |
| Wait (switch TRACK at its end or at once) | Top bar hourglass icon | `ws.cueWait` |
| Play a TRACK / jump to it | Song arrangement: click the TRACK name | `cueRow` (Studio.tsx) |
| Play alone | People pop-up: Together / Alone (a headphones badge on the people button when alone) | `setAlone` (Studio.tsx) |
| Others' live keys: Even / Tight | People pop-up | `ws.liveMode`; `collab/liveTiming.ts` |
| Tempo | Top bar number: click to type, ↑ ↓ or mouse wheel (Shift: 10) | `project.setBpm` (BpmField in TopBar.tsx) |
| Swing | Top bar "SW" readout beside the tempo, click for the slider | `project.setSwing` (SwingField in TopBar.tsx) |
| Song key and scale | Top bar "KEY" readout after Swing ("KEY C min", "KEY –" = none), click for the scale and the 12 roots (reuses Swing's pop-up; replaced the two dropdowns that were cut off, #22) | `project.setKey` (KeyField in TopBar.tsx) |
| Play notes from the computer keyboard | A W S E D... (pads: A S D F G H J K), **Z / X** octave; the keys are drawn in ☰ → **Keys ›** ([?] tile) | `hooks/useComputerKeys.ts`, wired in Studio.tsx; `playNote` |
| Play and turn knobs from a MIDI controller (phone app, keyboard); it gets the studio's current values when it asks | ☰ → **MIDI ›**: On / Off, In / Out per device, which instrument is on which channel (instrument n = channel n, kept in the song). Per person, off by default | `midi/bridge.ts` (messages), `midi/ci.ts` (MIDI-CI: the studio describes itself), `midi/useMidi.ts` (Web MIDI), `midi/MidiMenu.tsx`; `project.channels()`; the numbers: `docs/MIDI.md` (`node tools/midi/build.mjs`); the application: `apps/desktop/midi` (native MIDI 2.0) through `midi/driver.ts` |
| On-screen keys | Opal, Quartz, Garnet panels (not VA_BEER, Geode, SNAP or Vitriol: the picture is the whole face; play them from the computer keyboard or the Piano roll, Geode also by hand in its room, SNAP on its plants) | `devices/PanelKeys.tsx` → `playNote` |
| Sound on / off | Top bar speaker icon (right end) | TopBar.tsx → `engine/EngineProvider.tsx` |
| Undo / redo (your own changes) | Top bar ↶ ↷; **Ctrl+Z**, **Ctrl+Shift+Z** / **Ctrl+Y**; Undo in toasts | `project.undo` / `redo` |

## Instruments (tracks)

| Action | Where on screen | Code |
|---|---|---|
| Add an instrument | Song arrangement **+** after the last name: the list opens under it, the pick plays P1 in the selected TRACK; Library chapter: + icon ("Add X to the song") | `InstList`, `addInstrument` (studio/AddInstrument.tsx) → `project.addTrack` |
| Swap an instrument for another | Song arrangement: **⇄** under its name → the same list as Add, "Swap X for…". Keeps the track, its patterns and notes (velocity too), places in the song, mixer, mute and a chosen name; knob automation and a Geode tape go. If the sound was edited: "Save the sound?" (name, 💾 save then swap, ⇄ swap without saving, ✕ keep). Undo in the toast | `swapInstrument` (studio/AddInstrument.tsx) → `project.swapDevice`; "edited?" for every instrument: `devices/soundEdited.ts` (reuses the preset cache's save, like 💾) |
| Remove an instrument | Song arrangement: × under its name, Undo in the toast | `removeInstrument` (AddInstrument.tsx) |
| Choose which instrument Device, Piano roll and Effects show | Click its name in the Song arrangement (a Mixer strip's name does the same) | `setWs({ track })` |
| Rename an instrument | Song arrangement pencil icon or F2 on the name (the header tabs that also renamed are gone, 2026-11-28) | `TrackNameInput` (studio/views/TrackName.tsx) → `project.renameTrack` |
| Mute | Song arrangement instrument head (speaker icon); Mixer | `project.setSeq(id, { mute })`: the same mute in both |
| Solo, level, pan | Mixer | `project.setMix` |
| Sidechain: dip under another sound | Effects panel → + → **Sidechain** (instruments only): **From** (an instrument, or one pad of a drum machine), **To** (the instrument that dips: choosing another moves the effect there), Tempo Seconds / Sync, Threshold, Amount, Attack, Release. A muted source still pumps. Its picture: while something plays, live, bar by bar (the source's real level, the Threshold, how loud the instrument stays, the deepest dip in dB; `LivePic.tsx`, `engine.watchFx`); stopped, the forecast from the selected TRACK's pattern | FxRack.tsx → `project.addFx`, `fxSet`, `moveFx`; `model/fx.ts` `engineAdded` → engine `fx/insert.rs`. Replaces the Mixer strip's Duck knob (songs that used it show it as a Sidechain with the same settings) |
| How much Reverb / Delay: Master's shared ones, or the instrument's own when they are in its Effects (then it is their Mix) | The Mixer strip's Reverb and Delay knobs; SEND knobs on the instruments the designer picked (UI rule 3): Basalt under Output, Garnet in its top strip; Opal at the end of MOTION, Quartz at the end of PLAY, Flint in its header row (round 11, #19); Geode never (its door in the room is the sends); VA_BEER never (each drinker's stomach, heart and brain are its effects); SNAP never (its bucket and well are its own echo and reverb) | `devices/Sends.tsx` → `project.setMix` (via DeviceView `host.sends`); which instruments show them: registry `sendKnobs`, drawn by `devices/Shell.tsx` |
| Flint pad sound | Flint, right side "Pad n sound": Drum, Character, then two knob rows: Tune / Decay / Tone / Level and **EQ** (tilt: left darker, right brighter) / **Filter** (left low-pass, middle Off, right high-pass; reads LP / Off / HP) / **Crunch** / **Bit** (0 = off). Each pad has its own; a kit resets them. Digital no longer has a fixed 5-bit crush (only half rate): Bit adds grit | `devices/flint/Flint.tsx`; engine `devices/flint.rs` `Chain` (per pad, every block) |
| Sound settings (knobs) | Device panel | each `devices/<id>/`; stored per track by `model/deviceStore.ts`, synced by `engine/useDeviceSync.ts` |
| Presets (factory + my saved ones) | One preset icon on each instrument (its menu: ‹ name ›, 💾 Save, my presets); Geode, VA_BEER, SNAP and Vitriol: an icon in the dock | `devices/PresetBar.tsx`, `model/myPresets.ts`; the host keeps them (`PresetLibrary`) |
| Modulation (LFO → knob) | Basalt, Opal, Quartz | `devices/ModRow.tsx` |
| Modulation in VA_BEER (3 ENV + 3 LFO boxes) | VA_BEER: hold a box on the counter and drop it on anything you drag; the link's icon next to that thing's label (drag it = depth, double-click = remove); click a box = its settings on the board | the store's routes (same as ModRow: `store.addRoute` / `setRouteDepth` / `removeRoute`, 24 slots), drawn by `devices/vabeer/scene.ts`; engine sources e1–e3, l1–l3 (`devices/vabeer.rs`) |
| VA_BEER's bar (drinkers, glasses, sunglasses, organs, lamp, board, meters, merge) | VA_BEER panel: every object is a control (hover = tip, drag = its value, click = its tiles) | `devices/vabeer/scene.ts` (the mock-up's drawing), `VaBeer.tsx` (store, tiles, dock); tooltips through `showRegionTip` (studio/Tips.tsx) |
| Who drinks (Poly / Mono / Unison), Slide | VA_BEER dock | `VaBeer.tsx` → params `vmode`, `glide` |
| SNAP's greenhouse (moon, mushrooms, vines, lamp, moth, beer saucer, puffball, sundew, bucket, well, fog) | SNAP panel: every object is a control (hover = tip, drag = its value, click = its small settings); the whole table: `docs/SNAP.md` | `devices/snap/scene.ts` (drawing and drags), `Snap.tsx` (store, pop-ups, dock); tooltips through `showRegionTip` |
| Modulation in SNAP (2 ENV snails + 2 LFO crickets) | SNAP: pick a bug up and drop it on anything you drag; the round mark next to it (drag = depth, double-click = remove); click a bug = its settings | the store's routes, as in VA_BEER; `devices/snap/scene.ts` (`HOLDS`, `drawLinks`), engine sources e1, e2, l1, l2 (`devices/snap.rs` `modulate`) |
| Reverb in SNAP | SNAP: the stone well (its own, besides the Mixer's send) | params `well`, `wsize`, `wtone`, `wpre`; engine `fx/reverb.rs` |
| ⋯ on what a click opens | SNAP, VA_BEER, Vitriol: on the thing under the pointer; always on touch screens | `primitives/scene.ts` `moreDots` |
| Play SNAP by hand | SNAP: hold a plant on the shelf (higher = harder, Shift = accent) | `scene.ts` → `host.noteOn` |
| Chords from one key, voicing, smooth changes | SNAP: the seed jars and the two tags under them (Garnet has its own chord mode on the neck) | params `chord`, `voicing`, `lead`; engine `devices/snap.rs` `chord()` |
| Arpeggiator | SNAP: the firefly's lantern (on / off, rate), the signs (path), the dots (octaves), Hold in the dock | params `arp`, `mode`, `rate`, `oct`, `gate`, `hold`; engine `devices/snap.rs` |
| Which plant (Flytrap / Pitcher) | SNAP dock; also behind ⋯ at the end of the shelf, with the Pitcher's waves | param `plant`, `wave` |
| Write the open pattern in test tubes: note, accent, slide | Vitriol: the rack (the same notes as the Piano roll, not a second sequencer) | `host.pattern` (`views/DeviceView.tsx`, registry `showsPattern`); `devices/vitriol/line.ts` → `project.addNote / updateNote / deleteNote` |
| Shake: a new random line in the song's key | Vitriol: the flask `?` (new: nothing did this); one undo step | `line.ts` `shake` → `project.setNotes` |
| Vitriol's laboratory (toad, throat, spark coil, glass coil, scope, burner, pendulum, drain) | Vitriol panel: every object is a control, as in SNAP; the whole table: `docs/VITRIOL.md` | `devices/vitriol/scene.ts`, `Vitriol.tsx` (its small settings: `primitives/useBeside.ts`) |
| Modulation in Vitriol (2 LFO flies) | Vitriol: drop a fly on anything you drag, as SNAP's crickets | the store's routes; `devices/vitriol/scene.ts` |
| Echo and reverb in Vitriol | Vitriol: the pendulum and the drain (its own, besides the Mixer's sends) | params `echo`, `etime`, `efb`, `duct`, `dsize` |
| Draw waves: two wavetables of up to 8 layers each | Agate: the draw screens and their tools (pen, line, harmonics, shapes, smooth, duplicate, remove); layers: click = draw on it, drag = reorder, + = add (new: nothing did this) | `store.setWave / setLayers`; the waves are song data: `model/waves.ts`, `project.ts`; engine `dsp/wavetable.rs` |
| Agate's sound (scan, pitch, warp, voices, detune, drift, filters, ADSRs, a mixer for A and B, scopes A, B and C) | Agate panel: pictures you drag; the whole table: `docs/AGATE.md` | `devices/agate/scene.ts`, `Agate.tsx`; engine `devices/agate.rs` |
| Modulation in Agate (3 LFOs, MOD ENV, ADSR A, ADSR B) | Agate: drag a coloured name onto a thing; the small bar on it: drag = depth, double-click = remove | the store's routes, as in SNAP; `scene.ts` `zones`, `drawLinks` |
| Keys under Agate | Agate: the keys icon, top right (off at first; each person's own view) | `useViewSetting('agate.keys')`, `PanelKeys` |
| Geode: play by hand | Its room: hold Mica (she sings the tape's own pitch, a drag also moves her), or drag along the film strip (scrubs with sound; if notes are already held it only moves their place) | `devices/geode/Geode.tsx` `sing`, `onDown` |
| Geode: tape speed and wobble | Its room: the clock (an hour = a semitone, a turn = an octave, click = half speed and back) and its pendulum. Exact values: Mica's memory, Speed / Wobble | params `speed`, `wow`; `room.ts` `clockGeo`, `Geode.tsx` `grabPart` |
| Geode: freeze, grain size, shimmer, shape | The Grains pop-up (dock) | params `freeze`, `gsize`, `shim`, `gshape` |
| Geode: grain density, spread | Its room: the plant (up = density, sideways = spread). Also in the Grains pop-up | params `gdens`, `spread` |
| Geode: rug, door, mirror, lamp, window, back wall | Its room, drag (hover = tip) | `room.ts` `boxAt`, `Geode.tsx` `onDown` |
| Geode tapes (record, file, demo, clear) | Geode panel | `studio/useTapes.ts`, `model/sampleStore.ts`; host side via DeviceView `host.geode` |

## Song arrangement (rows, cells, patterns)

| Action | Where on screen | Code |
|---|---|---|
| Add a TRACK (row) | "+ TRACK" at the bottom of the TRACK column; drop a cell there | `project.addRow` |
| Duplicate a TRACK | ⧉ at the end of its row | `project.addRow(id, true)` |
| Delete a TRACK | ✕ at the end of its row (toast with Undo) | `project.removeRow` |
| Select a cell | Click it | `setWs({ row, track })` |
| Open a pattern in the Piano roll | **Double-click** a cell (empty cell: a new pattern first), or its ↗; full size, Esc / ← back | SeqView `open()` → `openView('roll', true)` |
| Open an instrument in the Device panel | **Double-click** its name in the Song arrangement, or its ↗; full size, Esc / ← back | SeqView `InstrumentHead` → `openView('device', true)` |
| Move / copy a pattern to another cell | Drag (Ctrl = a separate copy) | `project.placePattern` |
| Empty a cell | Right-click, or its ✕ | `project.setCell(row, track, null)` |
| Pick which pattern a cell plays | Piano roll pattern bar (— , P1, P2...) | `project.setCell` |
| New pattern / copy of this one | Piano roll pattern bar "+ New", "⧉ Copy" | `project.addPattern(track, copyOf?)` |
| ⚠ Help text (removed in #23) | was "?" under + Add instrument; its words are now in the tooltips of the cells, TRACKs and heads (UI rule 2) | SeqView tooltips |

## Inside a pattern (Piano roll, Flint grid)

| Action | Where on screen | Code |
|---|---|---|
| Draw, move, resize, delete notes | Piano roll grid, C0 to C9 on every instrument (scroll); arrows, Shift+arrows, Delete | RollView.tsx → `project.addNote` / `updateNote` / `deleteNote` |
| Select notes, move them together, copy / paste | Piano roll: Ctrl+drag a box, Ctrl+click adds one, Ctrl+A all; the **⬚** icon in the toolbar does the box without Ctrl (touch screens). Drag one picked note: they all move, stopping at the pattern's edges. Delete and the arrow keys work on the whole selection (Shift+← / →: length). Only notes you can see are selected, not those past the pattern's end or folded away. Ctrl+C / Ctrl+V (one clipboard for every pattern and instrument in the tab; same pattern: pasted right after the copied notes, again: after the last paste; a message when there is no room) | RollView.tsx (`picked`, `boxTool`, `copy` / `paste`) → `project.updateNote` / `addNote`, one undo step |
| Steps on drums | Piano roll's drum grid (every pad); tools Draw ✎ / Accent > / Roll ⦀ in the toolbar row (icons, 2026-12-13: the Name row, word buttons and help paragraph ⚠ removed). ⚠ Flint's own step pads (#17, `host.steps`, `PadSteps`) were removed 2026-12-06: the user wanted the room for sound knobs (see Flint pad sound) | DrumGrid.tsx `drawStep` |
| Velocity | Lane under the roll / grid, shown by ⚙ Lanes (drum grid: the selected pad row) | RollView.tsx, DrumGrid.tsx |
| Automation lanes | "Automate a knob" under the roll or the drum grid (every knob of the instrument, LFO target or not: Garnet and Flint's pad knobs too); knob moves while Rec + Play | `project.setAutomation`; list + header shared: `views/AutoLanes.tsx` (recording: DeviceView) |
| Snap, fold to key, zoom, which lanes show | Piano roll toolbar: ⚙ (drum grid: the same ⚙ with zoom = row size and lanes; no Snap / Fold) (a pop-up; the toolbar is one row: 🗑 + Pattern ▾ ⚙, #14). The "How the Piano roll works" text ⚠ removed (rule 2) | RollView.tsx `RollSettings`: `ws.snap`, `ws.fold`; zoom and lanes are per browser |
| Quantize when recording | Piano roll "Pattern ▾" | `ws.recQuant` |
| Rename, length, direction, rate | Piano roll "Pattern ▾", the same menu for the drum grid (Length: − / + one bar, the field takes any length in bars, e.g. 1.5; drums: sets every pad row, up to 4 bars) | `project.renamePattern`, `setPatternLen` (drums `setDrumLen`), `setSeq` |
| Duplicate (doubles the length) | Piano roll "Pattern ▾" (drums: each pad row doubles on its own) | `project.duplicatePattern`. Not the same as "⧉ Copy" (a new pattern): similar names |
| Quantize existing notes | Piano roll "Pattern ▾" | `project.quantize` |
| Clear | Piano roll "Pattern ▾" (drum grid too: its own Clear button ⚠ removed) | `project.clearPattern` |
| Per-pad row length, mute, solo | Flint grid | DrumGrid.tsx → `project.setRowLen` |

## Mixer, effects, scope

| Action | Where on screen | Code |
|---|---|---|
| Master level | Mixer | `project.setMasterLevel` |
| Clipper and limiter of the whole mix: on / off, Clip (how hard it is pushed, 0 to +12 dB), Ceiling (the loudest it can get, -24 to -1 dB) | Mixer, Master strip: where the other strips have M / S and the sends; two thin bars beside its fader show what each takes off (new: they were always on, with no control) | `project.setMasterEnd`; engine `master.rs`, `setMaster({ clip, drive, limit, ceiling })`, `MASTER_REDUCTION` |
| Effects: a chain on every instrument and on Master (up to 8) | Effects panel: **+** = add (a menu of tiles), drag a card by its title (or arrow keys on it) = move, onto an instrument's name in the Song arrangement = give it to that one, ⏻ = on / off, × (or Delete) = remove. Whose chain: the selected instrument's, or Master's (the panel's corner) | FxRack.tsx (`fxOwner`) → `project.chain / addFx / moveFx / removeFx / fxSet`; values in `model/fx.ts`; Studio.tsx `ChainSync` → `engine.addFx / setAdded / setInserts` |
| Compressor: Punch / Smooth / Glue, each with its own Threshold, Ratio, Attack, Release, Mix, Gain | Effects panel → + → **Compressor** (instruments and Master). The volume is matched by itself; Gain is on top of that. Its picture: live while something plays (as Sidechain's), else the curve of sound in against sound out. New: nothing did this | FxRack.tsx → `project.fxSet`; `model/fx.ts` `COMP_*`, `engineAdded` → engine `fx/comp.rs`; `LivePic.tsx` |
| Reverb: Room, Hall, Plate, Spring, Shimmer. Delay: Digital, Tape, Analog, Reverse; note lengths, Ping-pong. Each style keeps its own settings | Effects panel → + → **Reverb** / **Delay**, once each per instrument and on Master. Master's are for everybody, fed by the Mixer's Reverb / Delay knobs, with a Return. An instrument's own one has **Mix** (dry / wet) instead: the same value as its Mixer knob, and it no longer feeds Master's | FxRack.tsx → `project.fxSet`, Mix → `project.setMix`; `model/fx.ts` `WET`, `styleKey`, `Project.hasOwn`; engine `fx/verb.rs`, `fx/delay.rs` |
| Distortion: Warm, Fuzz, Hard, Fold; Drive, Tone, Mix. Each style keeps its own settings; the volume is matched by itself, so Drive makes it dirtier, not louder | Effects panel → + → **Distortion** (instruments and Master). New: nothing did this for every instrument (Garnet's pedal and Flint's Crunch are their own) | FxRack.tsx → `project.fxSet`; `model/fx.ts` `STYLED`, `engineAdded` → engine `fx/dist.rs` |
| Chorus: Vintage, Wide, Drift; Speed, Depth, Mix. Phaser: Soft, Deep, Lush; Speed, Depth, Feedback, Mix. Speed in Hz or as a note length (Tempo: Hz / Sync, UI rule 10) | Effects panel → + → **Chorus** / **Phaser**. New | FxRack.tsx → `project.fxSet`; `model/fx.ts` `STYLED`, `SWEEP_LENGTHS` → engine `fx/chorus.rs`, `fx/phaser.rs` |
| EQ: three points on the curve, Low, Mid, High: drag up / down = louder / softer (±15 dB), sideways = where; double-click or Delete = 0 dB; arrow keys, Shift = finer | Effects panel → + → **EQ**. New | `views/EqPic.tsx` → `project.fxSet`; `model/fx.ts` `eqGain` → engine `fx/eq.rs` |
| Lo-fi (tape / vinyl), Filter (low-pass / high-pass) | Effects panel | FxRack.tsx → `project.fxSet` |
| Choose whose effects show | Click an instrument's name in the Song arrangement; Effects panel's corner: that instrument / **Master** (also places to drop a card) | `FxWhose`, `fxOwner` (FxRack.tsx) |
| An instrument's own wave: only its sound, before its effects and fader | The little scope on Basalt, Opal, Quartz (Keys) and Garnet (String) | `devices/Scope.tsx` → `engine.watchOwn` |
| Scope: wave / spectrum, time, hold | Scope bar beside the badge: source, wave / spectrum icons, ❄ Freeze, ⚙ = time across the screen | ScopeView.tsx |

## Panels (private layout)

| Action | Where on screen | Code |
|---|---|---|
| Choose what the bottom right panel shows | Its 👁 → tiles: Library, Mixer, Effects, Scope. The other three never change: Song arrangement, Device, Piano roll (2026-12-30) | Workspace.tsx `FIXED`, `OTHER`, `ViewPicker` |
| Full size / back | **Tab** over the panels, or **double-click the panel's 👁** (every view, no keyboard needed; 2026-11-29) | Workspace.tsx `max`, `ViewPicker` `onFull` |
| Back after a double-click | ← icon in the full-size panel's badge (tooltip "Back to …"), or **Esc** | Workspace.tsx `trail` / `goBack` |
| Reset the panels | ☰ menu | event `fwm:reset-layout` → Workspace.tsx |
| The host's own items (harness: who you are, join address, example skins) | ☰ menu → **Session ›** sub-menu (the host names it) | `hostMenu` prop on `<Studio>` → TopBar.tsx |
| Full screen (application only) | **F11**, or ☰ → **Window ›** (`--fullscreen` starts that way); **Ctrl+Q** closes | `apps/desktop/app/main.mjs`; `hostMenu` in `apps/desktop/src/main.tsx` |
| Resize | Drag between panels | Workspace.tsx splits |
| Bring a view forward from elsewhere | `fwm:open-view` event | Workspace.tsx `openView` |

## Song, people, look

| Action | Where on screen | Code |
|---|---|---|
| Song name, save (also **Ctrl+S**), save as copy, open, delete, new | Top bar song menu (a dot = not saved) | SongMenu.tsx → `project.renameSong`, `toFile`, `loadFile`; storage is the host's `SongLibrary` |
| See who's here and what they touch | Top bar people button (up to 3 faces, then +N, always the same width); click for each person, their connection, Play alone, live keys; small avatars on instruments, TRACKs and tabs | TopBar.tsx; `collab/presence.ts` |
| Shared play, clocks | (no control) | `collab/transport.ts` |
| My look (your own stylesheet) | ☰ menu | LookPanel.tsx, `model/look.ts`; never in the shared song |
| Messages with Undo | Toasts | `toast()` from useStudio |
| Manual | Library panel, "How X works" | LibraryView.tsx, `studio/manual.ts` |

## Harness only (playing the host app, not the studio)

| Action | Code |
|---|---|
| Sync between tabs | `apps/harness/src/tabSync.ts` (BroadcastChannel) |
| Play across computers on the network | `apps/harness/lanRelay.ts` (relay), `tabSync.ts` (uses it when present), `npm run lan` |
| "Another computer joins at...", You are…, example skins | ☰ → Session (was a strip above the studio, removed 2026-11-28) | `apps/harness/src/main.tsx` `JoinHint`, `SkinButtons`, passed as `hostMenu` |
| Saved songs | `apps/harness/src/songStore.ts` |
| Browser tests | `apps/harness/src/e2e.ts` |

## Duplicates

The same action in more than one place. Fix by keeping one and linking the others to it (issue #7).

- ~~**Choose an instrument:** four places.~~ Fixed 2026-12-30: its name in the Song arrangement (and on its Mixer strip).
- ~~**Rename an instrument:** ✎ / F2 in the Song arrangement and the tabs.~~ Fixed: only the Song arrangement renames now.
- **"⧉ Copy" vs "Duplicate"** for patterns: different actions with similar names.

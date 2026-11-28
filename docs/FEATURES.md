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
- **Asking another panel to show something:** the event `fwm:open-view` (detail = a view id). The panel grid
  in `Workspace.tsx` brings that view forward (puts it in a panel if none shows it).
- **Instruments** are listed once in `devices/registry.ts` (name, component, keyboard layout). Each one is
  `devices/<id>/`, its sound is Rust in `packages/engine/`.
- **Words:** in code a *track* is an instrument; the song's rows (TRACK 1, TRACK 2... on screen) are *rows*.

## Screen

| Area | File |
|---|---|
| Top bar | `studio/TopBar.tsx` |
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
| Play / stop | Top bar ▶; **Space** | `setPlaying` (Studio.tsx); Space in Studio.tsx keydown |
| Record (overdub / replace) | Top bar ●, right-click = replace; **Shift+Space** arms and waits | `setRec` (Studio.tsx) |
| Loop TRACK / Loop SONG | Top bar, **two buttons** for one setting (issue #4) | `setLoop` (Studio.tsx), shared with the group |
| Wait (switch TRACK at its end or at once) | Top bar | `ws.cueWait` |
| Play a TRACK / jump to it | Song arrangement: click the TRACK name | `cueRow` (Studio.tsx) |
| Play alone | Top bar | `setAlone` (Studio.tsx) |
| Others' live keys: Even / Tight | Top bar | `ws.liveMode`; `collab/liveTiming.ts` |
| Tempo | Top bar: − / + , click the number to type | `project.setBpm` |
| Swing | Song arrangement header (away from the tempo) | `project.setSwing` |
| Song key and scale | Top bar | `project.setKey` |
| Play notes from the computer keyboard | A W S E D... (pads: A S D F G H J K), **Z / X** octave | `hooks/useComputerKeys.ts`, wired in Studio.tsx; `playNote` |
| On-screen keys | Opal, Quartz, Garnet panels | `devices/PanelKeys.tsx` → `playNote` |
| Sound on / off | Top bar "Sound: off" (right end) | TopBar.tsx → `engine/EngineProvider.tsx` |
| Undo / redo (your own changes) | Top bar ↶ ↷; **Ctrl+Z**, **Ctrl+Shift+Z** / **Ctrl+Y**; Undo in toasts | `project.undo` / `redo` |

## Instruments (tracks)

| Action | Where on screen | Code |
|---|---|---|
| Add an instrument | Device header "+ Add instrument" (the menu); Song arrangement "+ Add instrument" opens that same menu; Library "+ Add X to the song" | `addInstrument` / `askAddInstrument` (studio/AddInstrument.tsx) → `project.addTrack`. Linked: one menu, one function |
| Remove an instrument ⚠ | Song arrangement instrument head "Remove"; Device header "Remove" | both call `project.removeTrack`, but separately (SeqView.tsx and `RemoveInstrument` in AddInstrument.tsx) |
| Choose which instrument the panels show ⚠ | Song arrangement instrument head; Device and Piano roll header tabs; Mixer channel name | all set `ws.track` (`setWs({ track })`); tabs are `TrackTabs` in Workspace.tsx |
| Rename an instrument ⚠ | Song arrangement: double-click the name, or ✎; Device "Track name" field | `TrackNameInput` (studio/views/TrackName.tsx) → `project.renameTrack` |
| Mute | Song arrangement instrument head; Mixer | `project.setSeq(id, { mute })`: the same mute in both |
| Solo, level, pan | Mixer | `project.setMix` |
| Sends to Reverb / Delay | SEND knobs on every instrument | `devices/Sends.tsx` → `project.setMix` (via DeviceView `host.sends`) |
| Sound settings (knobs) | Device panel | each `devices/<id>/`; stored per track by `model/deviceStore.ts`, synced by `engine/useDeviceSync.ts` |
| Presets (factory + my saved ones) | Device panel preset bar | `devices/PresetBar.tsx`, `model/myPresets.ts`; the host keeps them (`PresetLibrary`) |
| Modulation (LFO → knob) | Basalt, Opal, Quartz | `devices/ModRow.tsx` |
| Geode tapes (record, file, demo, clear) | Geode panel | `studio/useTapes.ts`, `model/sampleStore.ts`; host side via DeviceView `host.geode` |

## Song arrangement (rows, cells, patterns)

| Action | Where on screen | Code |
|---|---|---|
| Add a TRACK (row) | "+ Add TRACK" at the bottom; drop a cell there | `project.addRow` |
| Duplicate a TRACK | ⧉ at the end of its row | `project.addRow(id, true)` |
| Delete a TRACK | ✕ at the end of its row (toast with Undo) | `project.removeRow` |
| Select a cell | Click it | `setWs({ row, track })` |
| Open a pattern in the Piano roll | **Double-click** a cell (empty cell: a new pattern first) | SeqView `open()` → event `fwm:open-view` 'roll' |
| Move / copy a pattern to another cell | Drag (Ctrl = a separate copy) | `project.placePattern` |
| Empty a cell | Right-click, or its ✕ | `project.setCell(row, track, null)` |
| Pick which pattern a cell plays | Piano roll pattern bar (— , P1, P2...) | `project.setCell` |
| New pattern / copy of this one | Piano roll pattern bar "+ New", "⧉ Copy" | `project.addPattern(track, copyOf?)` |
| Help text | "?" in the header | SeqView `help` state |

## Inside a pattern (Piano roll, Flint grid)

| Action | Where on screen | Code |
|---|---|---|
| Draw, move, resize, delete notes | Piano roll grid; arrows, Shift+arrows, Delete | RollView.tsx → `project.addNote` / `updateNote` / `deleteNote` |
| Steps on drums | Flint grid | DrumGrid.tsx |
| Velocity | Lane under the roll / grid | RollView.tsx, DrumGrid.tsx |
| Automation lanes | "Automate a knob" under the roll; knob moves while Rec + Play | `project.setAutomation` (recording: DeviceView) |
| Snap, quantize when recording, fold to key, zoom | Piano roll toolbar | `ws.snap`, `ws.recQuant`, `ws.fold`; zoom is local state |
| Rename, length, direction, rate | Piano roll "Pattern ▾" | `project.renamePattern`, `setPatternLen`, `setSeq` |
| Duplicate (doubles the length) | Piano roll "Pattern ▾" | `project.duplicatePattern`. Not the same as "⧉ Copy" (a new pattern): similar names |
| Quantize existing notes | Piano roll "Pattern ▾" | `project.quantize` |
| Clear | Piano roll "Pattern ▾"; Flint grid | `project.clearPattern` |
| Per-pad row length, mute, solo | Flint grid | DrumGrid.tsx → `project.setRowLen` |

## Mixer, effects, scope

| Action | Where on screen | Code |
|---|---|---|
| Master level | Mixer | `project.setMasterLevel` |
| Effects chain: order, on/off, take out, add back | Effects panel (drag, or ← →) | FxRack.tsx → `project.setFxChain`, `setFx`; values in `model/fx.ts` |
| Reverb, Delay (time, ping-pong), Lo-fi (tape / vinyl), Low-pass | Effects panel | FxRack.tsx → `project.setFx` |
| Open the effects from the Mixer | Mixer button (maximises the panel) | MixerView `onExpand` |
| Scope: wave / spectrum, time, hold | Scope panel | ScopeView.tsx |

## Panels (private layout)

| Action | Where on screen | Code |
|---|---|---|
| Choose what a panel shows | Panel header drop-down (Effects brings the Mixer beside it) | Workspace.tsx `onChange` |
| Full size / back | ⤢ in the header; **Tab** over the panels | Workspace.tsx `max` |
| Whole row | ⟷ in the header | Workspace.tsx `wide` |
| Resize | Drag between panels | Workspace.tsx splits |
| Bring a view forward from elsewhere | `fwm:open-view` event | Workspace.tsx `openView` |

## Song, people, look

| Action | Where on screen | Code |
|---|---|---|
| Song name, save, open, delete, new | Top bar song menu | SongMenu.tsx → `project.renameSong`, `toFile`, `loadFile`; storage is the host's `SongLibrary` |
| See who's here and what they touch | Top bar people chips (they widen the bar: issue #5); small avatars on instruments, TRACKs and tabs | TopBar.tsx; `collab/presence.ts` |
| Shared play, clocks | (no control) | `collab/transport.ts` |
| My look (your own stylesheet) | Top bar "My look" | LookPanel.tsx, `model/look.ts`; never in the shared song |
| Messages with Undo | Toasts | `toast()` from useStudio |
| Manual | Library panel, "How X works" | LibraryView.tsx, `studio/manual.ts` |

## Harness only (playing the host app, not the studio)

| Action | Code |
|---|---|
| Sync between tabs | `apps/harness/src/tabSync.ts` (BroadcastChannel) |
| Play across computers on the network | `apps/harness/lanRelay.ts` (relay), `tabSync.ts` (uses it when present), `npm run lan` |
| "Another computer joins at..." strip | `apps/harness/src/main.tsx` `JoinHint` |
| Saved songs | `apps/harness/src/songStore.ts` |
| Browser tests | `apps/harness/src/e2e.ts` |

## Duplicates

The same action in more than one place, each with its own code. Fix by keeping one and linking the others to it
(issue #7).

- **Remove an instrument:** Song arrangement head and Device header, two separate handlers. One shared
  function (with the same Undo toast) should serve both, or one of the buttons should go.
- **Rename an instrument:** three ways (double-click, ✎, Device field). They share `TrackNameInput`, so the
  code is one; the screen has three.
- **Choose an instrument:** four places. Same state (`ws.track`), so they stay in step; the screen has four.
- **Loop:** one setting, two buttons.
- **"⧉ Copy" vs "Duplicate"** for patterns: different actions with similar names.
- **Double-click on an instrument name** renames, but on a pattern it opens: issue #2 changes the name one
  to open the Device.

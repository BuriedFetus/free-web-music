# Instrument contract

What a new instrument provides, what the core guarantees in return, and what an instrument may not do. Read this
before writing an instrument, whether you are a person or an AI. It is the agreement behind roadmap step 1
(`docs/PLAN.md`, milestone "Core guarantees"); the why is in `docs/LESSONS.md`.

The idea: **an instrument only draws its face.** Everything that must be the same everywhere (frame, preset,
people, SEND, keys, size) and everything that must hold on screen (fits its panel, stays in its box, the pointer
lands where you clicked) is the core's job. Then an instrument can't break the UI, because the parts that could
break it aren't the instrument's.

Each clause has a code (`P1`, `G3`, `N2`…). The checker (#24) and the tests (#25) report failures by code, so a
failure says which promise broke. **Status** says whether the core keeps the promise today (✅), keeps it by hand
or with a stop-gap (🟡), or doesn't keep it yet (❌), and which issue builds it.

## The instrument provides

| Code | What | Today |
|---|---|---|
| **P1** | **A manifest** (`packages/engine/devices/<id>.json`): id, name, kind, its parameters (id, label, section, type, range, default, unit, `mod`). Every knob, switch and dial on the face is one parameter of it. | ✅ |
| **P2** | **A registry entry** (`packages/studio/src/devices/registry.ts`): name, one-line kind, category, piano-roll range, root note, `layout` (`piano` or `pads`), presets; optionally `presetKeep` (params a preset never changes, e.g. Geode's Mica: they don't make the sound "edited" when a swap asks to save it). | ✅ |
| **P3** | **Its sound** (Rust DSP in `packages/engine/src/`, with tests in `packages/engine/tests/`; rebuild with `packages/engine/build.sh`) and **factory presets** (a list of parameter values with a name). | ✅ |
| **P4** | **Its face**: the main playing area (the room, the neck, the oscillator rows, the pads). Drawn only with the building blocks (`G6`) and `--dev-*` tokens, inside one root element. | ✅ the face is the children of `<Shell>` (`devices/Shell.tsx`); the header, keys and standalone extras are the shell's |
| **P5** | **Its options zone** (optional): one place on the face for the instrument's own small settings, like Geode's dock. The preset icon goes there. Without one, the shell puts the preset icon in its standard place. | ✅ `presetInFace` + `<ShellPresetIcon/>` (Geode's dock); `sendsInFace` + `<ShellSends/>` (Basalt's Output) |
| **P6** | **Its preferred shape**: the width it is designed at and, optionally, the least height of its star part (the element marked `data-star`, like Geode's room, 380 px). Never a size in screen pixels: the core scales it (`G1`). | ✅ registry `shape: { width, starMin }` (default width `FACE_WIDTH` = 980); `DeviceView` hands them to `Fit` and the `--fwm-star-min` rule (2026-12-15, for #33) |
| **P7** | **What it shows when small** (optional): which parts of the face are hidden in a small panel (Garnet's neck is its keys). By default nothing is hidden: the whole face is scaled down. | ✅ the shell's `keys` slot is left out in a small panel (`host.small`); the face itself is scaled, never cut |
| **P8** | **A skin** (`packages/studio/src/skins/<id>.css`): only the `--dev-*` tokens that differ from `device-base.css`, inside `:where(...)`. | ✅ |
| **P9** | **Its MIDI map**: every parameter has a CC and an NRPN number, and works at MIDI 2.0's full 32 bits. The usual knobs keep the usual numbers (cutoff 74, resonance 71, attack 73, decay 75, sustain 79, release 72, glide 5, level 3): use the ids listed in `SHARED` (`tools/midi/build.mjs`) or add yours there. More than about 95 parameters: the least played ones may have only an NRPN. The factory presets load by Program Change. Numbers never change once given. | ✅ after the registry entry, run `node tools/midi/build.mjs`: it finds the instrument, gives the numbers and writes `docs/MIDI.md`. A test named **P9** fails for an instrument without a complete map. The MIDI code itself is the core's: an instrument writes none (maintainer, 2026-12-28) |
| **P10** | **What opens, shows it.** In a drawn face, a thing whose click opens more (settings, choices) shows ⋯ while the pointer is on it, and faintly all the time where nothing can point (touch). A thing that only drags shows none. | ✅ `moreDots`, `noHover` (`primitives/scene.ts`): SNAP, VA_BEER (`?e2e=snap`, `?e2e=vabeer`). Geode's settings are all icons in its dock |

## The core guarantees

| Code | Promise | Today |
|---|---|---|
| **G1** | **It fits.** The face is shown whole in any panel and on any screen, from a small panel to a big monitor: scaled, never reflowed (the layout you designed is the layout people see, just bigger or smaller), and it fills the panel as far as its shape allows. | ✅ `studio/Fit.tsx` (fill mode, binary search for the largest scale that fits, refits on resize) |
| **G2** | **The frame.** The panel, its corner badge (👁 view, instrument picker, people), the name and the track name come from the shell. The instrument draws no name plate and no avatars. Nothing a person reads or uses lies under the badge, whatever its width (the back chip, a long name). | ✅ `<Shell>`: no name plate or avatars when `host.framed` (the studio's panels); standalone pages and the manual still show them. The badge's corner: `Workspace.tsx` measures the badge (`--fwm-ph-w` width, `--fwm-ph-b` bottom) and every view keeps that corner free; the checker's **G2** looks under it in every instrument and view (2026-11-30) |
| **G3** | **Preset.** One preset icon with its menu (factory presets, my saved presets, save, edited marker), in the options zone or the standard place. | ✅ `<Shell preset={…}>` builds the one preset icon and its menu (`PresetBar`) |
| **G4** | **SEND.** Reverb / Delay send knobs when the designer turns them on for the instrument (UI rule 3), wired to the Mixer. | ✅ registry `sendKnobs` (Basalt, Garnet, Opal, Quartz, Flint) → `host.sendKnobs`; the shell draws SEND only then, in its header, or inside the face where the instrument puts `<ShellSends />` (with `<Shell sendsInFace>`: Opal, Quartz) (`noSendKnobs`: Geode, whose door is the sends) |
| **G5** | **Keys.** At full size the shell shows the on-screen keys (piano or pads, from `layout`) with the octave buttons, lit by computer keys and other people; in a small panel they are hidden. Computer keys play the focused instrument. | ✅ the shell's `keys` slot (`PanelKeys`, Basalt's keys strip, Garnet's neck): at full size, not in a small panel |
| **G6** | **Safe building blocks.** Knob, Fader, Button, Keys, pads, Screen (and the scope inside it) hold their own bounds by construction: a value can't draw outside its box, a wave can't leave its window, at any scale (checked at ×0.5, ×1, ×2). | 🟡 the wave: ✅ `primitives/trace.ts` (Scope view and small scopes; gain never above the fit, every point clamped; tested quiet → loud). Fader ✅ tested at ×0.5 / ×1 / ×2. Keys and pads use fractions of their box (safe). The Knob reads drag *distance* in screen pixels on purpose (same feel at any size). Left for the shell (#12): no free text slot on a face. |
| **G7** | **Pointer in the face's own pixels.** A drag or click is handed to the instrument already in the pixels it draws in, whatever the scale. The instrument never reads `clientX` itself. | ✅ `primitives/space.ts` `pointerSpace(el)`: own pixels (`x`, `y`) or fractions (`fx`, `fy`), tested at ×0.5 / ×1 / ×2 with borders. Used by Geode's room, the Fader, the Keys, Garnet's neck and whammy |
| **G8** | **Playing together.** Parameter changes, presence (who touches which control), other people's held keys and automation recording go through the store and the host. The instrument only calls `store.setParam` and `host.touch` / `host.paramChanged`. | ✅ `useDeviceSync`, `DeviceHost` |
| **G9** | **Looks.** Themes, skins and each person's look (`docs/THEMING.md`, `docs/LOOKS.md`) restyle the instrument through its tokens, without the instrument doing anything. | ✅ |
| **G10** | **The UI rules** (`docs/UI-RULES.md`) hold for every instrument, and the checker (#24) says so automatically: no dead space, no stray text, nothing cut off, at 1024×768, a big monitor and a small panel. | 🟡 `?e2e=check` (apps/harness/src/e2e.ts `runCheck`): G1, N1, N4 and G2 for every instrument of the registry (the list comes from `LIBRARY`, so a new instrument is checked without touching the checker, 2026-12-15) in a small panel and at full size, any screen size; FIT (Fit did not hit its 0.2 floor: at the floor the face fit at no scale and something was crushed, 2026-12-15); G2 (the badge's corner) also for every view (Song arrangement, Piano roll, Mixer, Effects, Scope, Library), small and full size with the back chip; proves itself on planted mistakes. All pass at 1024×768 and 1920×1080. Not yet: G1 / N1 / N4 for the views, contrast |
| **G11** | **It is smooth on a small computer.** A moving face is drawn by the core's loop, `createScene`: the processor draws, the graphics chip shows one finished picture, what stands still is kept (`still`), and the face gets at most about 45% of the page's time, so knobs and clicks never wait. | ✅ `primitives/scene.ts`, used by VA_BEER and Geode (2026-12-29). `npm run speed -w apps/desktop -- <id>` measures any instrument, small and full size, on the computer's own graphics chip |

## The instrument may not

| Code | Never | Why |
|---|---|---|
| **N1** | **Draw outside its box.** No negative margins, no `overflow: visible` tricks, no absolute positions outside the root, no canvas drawing past its size. | `G1` can only fit what stays inside. |
| **N2** | **Own sizes that ignore the scale.** No `vw` / `vh`, no reading `window.innerWidth`, no sizes from `getBoundingClientRect` used as drawing sizes (those are screen pixels, already scaled). Design at the preferred shape; the core does the rest. | A scaled face measured in screen pixels draws at the wrong size and misses the pointer (the Geode room drag, 2026-11-29). |
| **N3** | **Read the pointer in screen pixels.** Use the position the core hands over (`G7`). | Same bug. |
| **N4** | **Put sentences on screen.** Words only as control labels, values and tooltips (`data-tip`). No hints, footers, legends written out, or "how to use" text. | UI rule 2. |
| **N5** | **Draw its own frame parts**: name plate, people, preset menu, SEND, keys, its own "full size" button. | They come from the shell (`G2`–`G5`) so they are the same everywhere (UI rule 7). |
| **N6** | **Hard-code colours, fonts or shadows.** Only `--dev-*` / `--fwm-*` tokens and the dials `--fwm-depth`, `--fwm-glow`, `--fwm-round`. | `G9`. |
| **N7** | **Do networking or keep data itself.** No fetch or sockets. Song data (sounds, tapes) lives in the store or comes from the host (like Geode's tape, `host.geode`). A per-browser view setting (which neck view, a zoom) is kept by the core for it, not by the instrument calling `localStorage` itself. | The core never does networking; the host owns sync and storage; one place keeps view settings, so they can be reset and checked. |
| **N8** | **Smooth or animate past a limit.** Animation may ease *inside* a bound, never cross it (zoom out at once, ease only zooming in). | The Scope wave, 2026-11-29 (`docs/LESSONS.md`). |
| **N9** | **Copy someone else's instrument.** Our own names (minerals), art and layouts. | CLAUDE.md, "Our own designs only". |
| **N10** | **Run its own drawing loop.** No `requestAnimationFrame` or `setInterval` in an instrument: a moving face goes through `createScene` (`G11`), moves by the time that passed (never a step per picture) and puts what stands still in `still`. | VA_BEER ran at 5 to 12 pictures a second on the Raspberry Pi (`docs/LESSONS.md`, 2026-12-29; the maintainer's rule). A test named **N10** fails for a new instrument with its own loop. |

## Known breaks today

Found while writing this (2026-11-29). Each gets fixed by the step-1 work, not patched on its own:

- ~~Every instrument draws its own header~~ (`G2`–`G5`, `N5`): all six on `<Shell>` since #12; the CSS that hid the
  parts (`.fwm-devwrap .fwm-plate { display: none }`…) is gone.
- ~~Garnet keeps its neck view in `localStorage` itself~~ (`N7`): `devices/viewSetting.ts` `useViewSetting` since #12
  (reads the old key once).
- **The manual's pictures** are not framed: they still show the name plate, people and SEND on every instrument,
  because its pages explain them. Whether they should look like the studio's panels is the maintainer's call.
- ~~Garnet's neck and whammy read `clientX`~~ (`N3`): on `pointerSpace` since #31.
- ~~The Scope can draw outside its window after a loud onset~~ (`G6`, `N8`): `primitives/trace.ts` since #31.

Found while porting VA_BEER (2026-12-15, the first case of #33):

- ~~A face drawn on a canvas has no tooltips~~: the studio's one tooltip (`studio/Tips.tsx`) needed an element per
  control. `showRegionTip` lets a canvas face name the part under the pointer (its box on screen and its words);
  same look, same timing.
- ~~The checker's instrument list was written out by hand~~ (`G10`): VA_BEER was not checked until it was added.
  It comes from the registry now.
- ~~A face whose height follows its width can't be fitted~~ (`P6`, `G1`): VA_BEER's 16:9 bar at 1920×1080 kept Fit
  at its floor and crushed the keys into a strip, and every check passed. The bar is now its star (`data-star`, at
  least `shape.starMin`) and stays 16:9 inside it. The checker's new **FIT** clause fails at the floor.
- ~~A canvas face can't see the badge~~ (`G2`): G2 looks at elements, and VA_BEER's board was drawn under the badge.
  Its bar now asks where the badge is (`keepOut`, in its own pixels) and the board steps down. The checker still
  can't see a drawn control under the badge.
- **The checker's planted-mistake self-test depends on which instrument it runs on last**: with Geode last, the
  shrunken root does not shrink the face (its room keeps `starMin`), so the planted G1 is not caught. Today the list
  ends on Flint and it passes. The self-test should plant on an instrument of its own.

## Adding an instrument (once step 1 is done)

1. Manifest + DSP + presets (`P1`, `P3`), skin (`P8`).
2. The face component, built from the building blocks only (`P4`, `G6`), with its options zone and shape
   (`P5`–`P7`).
3. The registry entry (`P2`).
4. Its MIDI map (`P9`): `node tools/midi/build.mjs`, then look at its table in `docs/MIDI.md`: do the main knobs have the usual numbers?
5. Run the checker (`?e2e=check`, at 1024×768 and 1920×1080) and the tests (#25). They report by clause code. When they pass, the instrument keeps
   every promise above, with no review round needed for them; the review is for taste (does it sound and look
   good), not for "does it fit".
6. Measure it on the Raspberry Pi (`G11`): `npm run speed -w apps/desktop -- <id>`. It must say PASS at both sizes: the page at 50 or more
   pictures a second, the face at 24 or more, while it plays a six-note chord.

A face drawn on a canvas (Geode's room, VA_BEER's bar) is a `createScene` (`G11`, `N10`), draws in its own pixels at its preferred shape, reads the
pointer with `pointerSpace` (`G7`), takes every colour from its tokens (`N6`), keeps its pop-ups inside its box
(`N1`) and names the part under the pointer with `showRegionTip`. It draws no control where the badge is (VA_BEER asks for
that corner in its own pixels: `keepOut` in `devices/vabeer/VaBeer.tsx`). If its drawing has a fixed shape, it
marks the box that holds it `data-star` and keeps the shape inside it (`.fwm-vabeer__room`). VA_BEER is the example (`devices/vabeer/`).

**What adding an instrument touches today** (VA_BEER, 2026-12-15). This is the list #33 has to shrink or generate:
- engine: `src/devices/<id>.rs` and `devices/mod.rs`; `lib.rs` (`DeviceKind`, `from_index`, `Slot`, `device` /
  `device_ref`, its memory in `add_device` if it has effects); `device.rs` `ModSource` if it brings new sources
  (then every other instrument's `match` gets a `_` arm); `devices/<id>.json`; `web/<id>.json` (a link);
  `web/engine.js` (`KINDS`, `MOD_SOURCES`, the manifest lists); `web/engine.d.ts` (`DeviceId`, `ModSourceId`);
  `build.sh`.
- studio: `devices/<id>/`; `registry.ts`; `skins/<id>.css`, its tokens in `skins/device-base.css`, the import in
  `styles/studio.css`, their names in `model/look.ts` (a test makes sure); `index.ts` exports; `studio/manual.ts`
  (a chapter; the manual test shows every instrument).
- MIDI (`P9`): run `node tools/midi/build.mjs`; nothing to edit, unless its main knobs have ids that are not in `SHARED`.
- harness: `main.tsx` (`?<id>` alone), `e2e.ts` (its role).

Today (#12 and #31 done): the face goes inside `<Shell>` (`devices/Shell.tsx`; Opal is the simplest example), drawn
with the primitives, `pointerSpace` and `trace`. Until the checker (#24) exists, the "does it fit, no dead space, no
stray text" part is still checked by hand.

## Changing this contract

A clause changes only with the maintainer's yes. When the shell or a building block takes over a promise, update
its **Today** column in the same change. When a review finds a new kind of mistake, add a clause here and a check
for it (`docs/LESSONS.md`: notes become rules, rules become code).

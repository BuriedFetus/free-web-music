# free-web-music

A collaborative, device-based music studio for the browser. This repo is the **core**: a React component that a host web app (a friend's app) embeds. The host supplies collaboration (a Yjs doc, awareness and a low-latency message channel) and can restyle everything.

- Architecture, locked decisions, roadmap: `docs/PLAN.md`
- **Lessons learned: `docs/LESSONS.md`. Read it before planning.** The big one: whatever must hold on screen is guaranteed by the core (shell, building blocks, checker, tests), not caught in a review.
- UI rules (from the maintainer's reviews): `docs/UI-RULES.md`. Every UI change is checked against them everywhere, and shown as a before / after review round.
- **Instrument contract: `docs/INSTRUMENT-CONTRACT.md`.** What a new instrument provides, what the core guarantees, what it may not do (clause codes P/G/N). Read it before writing or changing an instrument.
- **Feature map:** `docs/FEATURES.md`: every action a person can do, where it is on screen and the code that does it. Read it before adding anything.
- Theming contract (tokens, skins, replaceable controls): `docs/THEMING.md`
- Each person's own look (a stylesheet only they see, written by their AI agent from the brief in **My look**): `docs/LOOKS.md`. Never put a look in the shared Yjs doc.
- **Status, next steps and open questions: `docs/HANDOFF.md`. Start there.** It says only what is true now: rewrite it, don't stack sections on top. Finished work and old session notes go to `docs/HISTORY.md` (an archive to search, not to read through).
- Words: in code a **track** is an instrument lane; the song's rows (TRACK 1, TRACK 2… in the UI) are **rows**.
- The arrangement panel is called **Song arrangement** in the UI (user, 2026-11-25: "Main sequencer" made people think of the Piano roll). In code it is still `seq` / `SeqView`.
- Prototypes (no build step): `design/kit/index.html` (device kit, has a Sound button), `design/kit/workspace.html` (workspace), `design/kit/arrange.html` (song arrangement mock-up), `design/kit/flint.html` (Flint drum machine mock-up, with rough WebAudio preview sounds), `design/kit/together.html` (Phase 4: playing together over a pretend network), `design/kit/mixer.html` (mixer, effects and scope, with preview sound), `design/kit/garnet.html` (Garnet string synth: strummable neck, chord and notes modes, real string sound; `?selftest` checks tuning and levels), `design/kit/geode-objects.html` (Geode's rug, door and mirror, with sound; `?selftest`), `design/kit/nav.html` (navigation + compact top bar mock-up: double-click a pattern or instrument goes to its view at full size, Esc goes back; icon top bar with tooltips; people as an avatar stack; ☰ menu; `?selftest`), `design/kit/vabeer.html` (VA_BEER mock-up with sound; its **Sound: mock-up / engine** button is the A/B against the studio's engine; `?selftest`), `design/kit/layout.html` (Layout Lab: drag the studio's pieces around a pretend screen of any size, e.g. 800×480 hardware, and see what gets cut off; layouts save in the browser and copy out as text; `?selftest`). Serve with `python3 spikes/serve.py`.

## Commands
Node comes from nvm: run `. ~/.nvm/nvm.sh` first in a fresh shell if `node` is missing.
- `npm run dev`: harness at https://localhost:5173, also on the local network (HTTPS with a self-signed certificate: accept it once per computer; the address for other computers is in the terminal and in ☰ → Session; if 5173 is busy Vite takes the next port). `npm run dev:local`: plain http://localhost only. The full studio, synced between tabs (open two tabs = two people). `?basalt` = Basalt alone, `?room=x` = a separate session, `?seednow` = demo track before first paint, `?ghost` = a hidden second person in the room
- `npm run lan` (build + preview) or `npm run dev:lan` (same as `dev`): served over HTTPS on the local network with a relay, so other computers join the session (open the address shown in the harness strip, accept the self-signed certificate once). `?tabs` = tabs only
- `npm test`: Rust engine tests + Vitest (studio model and components)
- `npm run typecheck`, `npm run build`
- `npm run ship <PR>`: merge a pull request into main, then delete its branch (GitHub and here) and update main here. It deletes nothing unless GitHub reports the PR merged AND every commit of the branch is in origin/main. `npm run ship -- <PR> --dry-run` shows what it would do. The maintainer runs it (the agent never merges); the agent proposes which branches are done, with a line of why.
- `packages/engine/build.sh`: rebuild `packages/engine/web/fwm_engine.wasm` after any Rust change (it is committed, the kit and the studio load it)

## Browser checks (headless Firefox, no automation tools needed)
Build (`npm run build -w apps/harness`), serve the repo root with COOP/COEP and a POST endpoint that appends the body to a log file, and use a fresh Firefox profile whose `user.js` sets `media.autoplay.default` to 0, and pass `--no-remote` (without it a run can hang). Screen size: `--width W --height H` (`--window-size` only sizes screenshots).
- Two people: open `dist/index.html?e2e=a&room=R` and `dist/index.html?e2e=b&room=R` in ONE `firefox --headless` command (two tabs share BroadcastChannel). Each tab POSTs PASS/FAIL lines to `./log`. Playing together (shared Play, live keys, chips): `?e2e=ta` + `?e2e=tb`. Single-tab roles: multi, swap, switch, roll, song, songs, flint, drums, mixer, fx, scope, garnet, opal, quartz, vabeer, look, arrange (add `&newuser`). Geode (two tabs, same room): `?e2e=ga` + `?e2e=gb`; `?e2e=gp` (one tab, reloads: the tape comes back from IndexedDB). Manual spots: `?e2e=manual`. **The instrument checker: `?e2e=check`** (every instrument, small panel and full size, at the window's size: G1 fills, N1 nothing sticks out, N4 no sentences; failures name the contract clause; it first proves it catches planted mistakes). Run it at 1024×768 and 1920×1080 after any change to an instrument, the shell or the layout; add `&info` at 800×480 (report only until roadmap step 4). Geode's rug, door and mirror drags: `?e2e=gobj`. Device queries in e2e should be scoped to `.fwm-devwrap` (the manual's pictures reuse the same classes).
- Basalt alone: `dist/index.html?basalt&selftest`. Opal / Quartz / Geode / VA_BEER alone: `dist/index.html?opal`, `?quartz`, `?geode`, `?vabeer` (`&vabeerback`: every param on a back page).
- Screenshots: `firefox --headless --screenshot out.png URL` (add `?seednow&room=<random>` for a populated studio).

## Rules
- **Our own designs only.** The visual reference is the *feel* of KORG Gadget, but device names, art and layouts are ours (devices are named after minerals: Basalt, Quartz, Cobalt…). Never copy KORG names, graphics or screens.
- **`design/refs/` holds copyrighted reference images.** It is git-ignored. Never commit, publish or upload anything from it.
- **No hard-coded colours, fonts or shadows** in device or app code. Use the tokens (`--fwm-*`, `--dev-*`) and the dials `--fwm-depth`, `--fwm-glow`, `--fwm-round`.
- **The core never does networking.** Sync, persistence and storage belong to the host.
- **Link, don't duplicate.** Before adding a control, view or row, look the action up in `docs/FEATURES.md`. If it exists, reuse or link to it (one function, one event such as `fwm:open-view`) instead of building a second one. If something new is needed, say what it replaces and remove the old one or mark it ⚠ in the map. Every change that adds, moves or removes a feature updates its line in the map. In the summary of a change, say for each new control "reuses X" or "new: nothing did this".
- **Decide where it goes on screen before building it.** For any new or moved control, first say where it will sit (an existing row, header or menu: no new row for one control) and what it looks like (icon + tooltip, not a sentence), and check with the user unless an approved mock-up already shows it. Explanations go in tooltips (`data-tip`), not on screen: people see patterns, they don't read paragraphs.
- **Sketches** from the user go in `design/sketches/` (git-ignored). Labels on a drawing use the names in the feature map.
- **The repo is public** (MIT). No secrets, no personal emails, no local paths in committed files.

## Layout
```
packages/engine/             Rust DSP (src/), device manifests (devices/*.json), tests (tests/)
packages/engine/web/         AudioWorklet host: worklet.js, engine.js (+ .d.ts), built fwm_engine.wasm, test.html
packages/studio/src/         React library: primitives/, devices/<id>/, engine/ (provider, sync hooks), model/, theme/, styles/studio.css
packages/studio/src/skins/   ALL skins: app.css (app tokens), device-base.css (every --dev-* token), <device>.css, host-examples.css
packages/studio/test/        Vitest tests
apps/harness/                Vite dev app playing the host: tabSync.ts (BroadcastChannel collab stand-in), e2e.ts (two-tab test)
design/kit/                  Phase 0 prototypes. skins/ and engine/ are symlinks into packages/
design/check-skin.sh         screenshot a skin in default / flat / brand
spikes/                      Phase 0 tech tests, RESULTS.md
docs/                        HANDOFF.md (now), PLAN.md (where to), HISTORY.md (archive), LESSONS, UI-RULES, contracts
```

## Reskin a device
1. Open `packages/studio/src/skins/<device>.css`. Each one is a single `:where(.<device>, [data-device="<device>"]) { ... }` block of `--dev-*` tokens. Only set what differs from `device-base.css`, which lists every token with a comment.
2. Keep the selector wrapped in `:where(...)` (zero specificity) so host apps can override it.
3. Check contrast: `--dev-silk` must read on `--dev-case`, `--dev-lcdink` on `--dev-lcd`, `--dev-btnink` on `--dev-btn`.
4. Run `design/check-skin.sh <device>`. It prints the path of a PNG showing the full instrument in the default, flat and brand styles. Look at it. All three must read well.

## New device skin
1. Copy `packages/studio/src/skins/quartz.css` to `packages/studio/src/skins/<name>.css`, rename the selector and change the colours.
2. Add `@import '../skins/<name>.css';` in `packages/studio/src/styles/studio.css`, and `<link rel="stylesheet" href="skins/<name>.css">` in `design/kit/index.html` and `design/kit/workspace.html`, next to the other skins.
3. Run `design/check-skin.sh <name>`.

## Publishing the design kit
Two private claude.ai artifacts, each published with its page as `index.html` plus `skins/*.css` (same relative paths): the **Device Kit Sheet** (`design/kit/index.html`) and the **Studio Workspace** (`design/kit/workspace.html`). When a skin changes, republish it to both.

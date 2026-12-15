# VA_BEER: where it stands, what to review, what comes next

Pick-up note for the next session. Branch `vabeer` (local, not pushed yet). Mock-up: `design/kit/vabeer.html`
(serve with `python3 spikes/serve.py`; `?selftest` = 44 sound checks).

## Where it stands (2026-12-14)
- **Step 1, the mock-up with sound: done.** The maintainer's verdict: "quite close to a perfect score".
  One note so far (the chalkboard dots did not drag), fixed the same day.
- The idea, in one line: two drinkers at a bar are the two oscillators. Every macro is an object in the scene you
  drag or click; LFOs, envelopes and routings work behind the scenes; the raw knobs are on the hidden back.
- Not started: step 0 (P6 widths into the registry), the engine, the studio face. They wait for the maintainer's yes.

## Maintainer's review notes (2026-12-14)
1. **Clipping noise is easy to get, even from one drinker with no effect.** Root cause in the mock-up's worklet:
   there is no headroom. Each voice is summed at full level (0.62 per drinker, ×1.4 for the loudest drink, a
   resonant filter that can boost about 20× near its peak, drive), and the only safety is a `tanh` on the output
   plus a compressor at −10 dB. The `tanh` *is* the noise you hear: it rounds the peaks off, audibly.
   Fix (a guarantee, not a tweak): fixed headroom per voice, filter gain compensated for resonance, the output
   stage a clean limiter that should never work hard, and a `?selftest` / engine test that renders the worst case
   (8 voices, loudest drink, max resonance, max drive, Cheers merge) and fails if it peaks above 0 dBFS before the
   limiter.
2. **No clear way to turn one drinker down.** There is only the overall Level on the back page. Each drinker needs
   its own level, as an object on the front (playful-macros rule). Where it sits waits for the new look (3).
3. **The art style does not carry over: too cartoonish.** Keep **Geode's** aesthetic for the studio face
   (and for the next mock-up round). The idea (two drinkers = two oscillators, macros as scene objects, the merge)
   stays; the drawing style, palette and characters get redone the Geode way, with skin tokens, no hard-coded
   colours.

### Done the same evening (round 2 of the mock-up)
- **Clipping:** fixed at the root. Each voice has headroom, drive keeps full scale at full scale, the filter's
  input comes down as the glint (resonance) goes up, the output soft clip is gone and a clean look-ahead limiter
  (gain only, no shaping) ends the chain in place of the pumping compressor. Measured before the limiter: one note
  at the harshest settings peaks about 0.65–0.73, every preset's chord under 0.6; only very big chords reach the
  limiter, which just turns them down. `?selftest` checks all of it.
- **One drinker's volume:** the neon LED scissors (the maintainer's idea, made in the artifact) now have one blade
  per drinker: drag a blade down = dimmer and quieter. Replaces the left ↔ right mix.
- **Geode's look:** neon line art on black, a wireframe bar in perspective, two crystal drinkers; the camera sits
  closer, so the drinkers fill the scene.
- **X-ray** (skeleton button in the dock): see inside both drinkers. Brain = reverb (shrinks), heart = sway (beats),
  the wave across the chest = their drink, belly = their beer (fills with each note), foam bubbles up the neck,
  the buzz runs up the veins. One-word labels.
- Also from the artifact: blush became the buzz (a red nose), each drinker has its own beer envelope.

### Round 3 (same night): the bodies do the work
- **X-ray always on** (the toggle is gone).
- **Each drinker has their own filter: sunglasses on their face.** Tint = wet/dry (slide them down over the
  eyes = full tint = wet; up the forehead = clear = dry). Tint colour = cutoff (drag sideways), lens shape =
  filter type, glint = resonance (click: tiles). Replaces the hanging beer goggles.
- **Each drinker has their own three effects, inside the body, in the order the sound flows: stomach → heart →
  brain** (a dotted line shows the flow). Click an organ = the list of effects; drag it up / down = how much.
  Each effect moves the organ its own way (reverb rings grow out, delay echoes trail, drift wanders, chorus
  doubles, lo-fi scanlines, rowdy shakes). Replaces the three taps on the wall.
- The stomach no longer shows the beer envelope (the glass does).
- Engine note for the studio: each drinker is a separate output with its own filter and effect chain.
- Effects show only on the drinker that has them, in that organ: the scene-wide pictures left from the taps are
  gone (the whole bar wobbling for Drift, the crowd for Chorus, scanlines over everything for Lo-fi, speech bubbles
  for Delay, shout lines for Rowdy). No word "tap" is left in tips or labels.

### Round 4: modulators (agreed with the maintainer before building)
- One set for the instrument: **3 ENV + 3 LFO, neon boxes on the counter** either side of the level meters
  (envelopes left, LFOs right; the volume is a neon level meter per drinker in the middle: drag its bar, the lights show what it plays). Each shows its shape and a live level, like the glass.
- **Hold a box and drop it on anything you drag** (not on buttons or menus): that thing moves with it. Two drags in
  one (sunglasses: tint / cutoff; the decay dot: decay / sustain) ask with a small menu. A box dropped on another box
  moves that box's settings (speed, level, ADSR).
- **The link icon** (the box's colour, filled as far as the amount): next to the text of what it moves, on that
  drinker's side (both sides for shared things like the buzz); things without text show it beside the box with a
  short name ("L CUTOFF"). Drag up / down = 0-100 %; **double-click = remove**.
- **Click a box = its settings on the board**, with two switches: Retrig / Free (ENV free = loops on its own; LFO
  free = runs on) and Hz / Sync (LFO 4 bars … 1/16, ENV times snap to beats). LFOs swing both ways, ENVs push up.
- Mock-up only: they run at screen rate. In the studio they belong in the engine (per voice if we want).
- `?links` shows a few example links (review aid).
- Sync choices (LFO speed and ENV times): 1/64, 1/32, 1/16, 1/8, 1/4, 1/2, 1/1 (a bar), 8, 16, 32, 64 beats. A synced ENV
  handle steps through all 11 whatever the tempo. Every envelope time (beer, foam, buzz, ENV 1-3) now reaches 16 s;
  the board's time axis is logarithmic so it fits. The value of each handle is written by it on the board.
  Review aid: `?board=e1&sync`.

## What I'd like the maintainer to review

### Now, in the mock-up (before the yes)
Play each one and say "keep" or what feels wrong. The last 10% of a perfect score is usually in these:
1. **Feel of each object.** Is the drag direction obvious without the tooltip? (glass sideways = fizz, foam up/down =
   head, drinker along the bar = closeness, head = tipsy, goggles up/down + sideways, tap pull + sideways, lamp swing,
   chalkboard dots.) Anything too sensitive or too slow?
2. **The merge.** Does dragging the drinkers together feel like the signature moment? Are the four merge modes
   (Share, Cheers, Arm in arm, Same round) different enough, and is the coaster the right place to pick them?
3. **The seven drinks.** Is any drink dull, too harsh or too similar to another? Is a sound missing (e.g. a pure
   sine / organ, a pluck)?
4. **Effects on the taps.** Which of Reverb, Delay, Drift, Chorus, Lo-fi, Rowdy are worth keeping? Is the brain
   shrinking for Reverb funny and readable?
5. **Presets.** Do the seven presets show the range? Which one should be the default?
6. **What you missed on the front.** Anything you went to the Back (debug) page for while playing means it should
   be an object in the bar.
7. **Too busy?** Is anything distracting while playing (bubbles, sway, crowd, scanlines)?

### Later, in the studio (step 4 review round)
- How the bar fits a **small panel** and 800×480 (the scene is wide; it will be scaled to fit, like Geode).
- Two people in the room: both hear and see the same thing when one drags a drinker.
- Notes from the Piano roll and the song play it like the other instruments; presets save and load.
- **A/B listening** against the mock-up (below).

## Will the sound be exactly the same in the studio?
**Very close, not bit-for-bit.** In the studio the sound comes from the Rust engine (as every other instrument),
not from the mock-up's JavaScript, because the engine is what everyone in the room hears in sync.
- **The same:** the oscillators (the seven drinks, same anti-aliased waveforms), the merge modes, the three
  envelopes, the LFOs, the filter with drive. I will port the mock-up's code line by line, so these should sound the
  same to the ear.
- **Different, by necessity:** the mock-up's effects use the browser's built-in nodes (the Reverb is a convolution
  reverb, the Chorus and Drift use delay nodes). The engine has its own Reverb, Delay and Lo-fi already (the ones in
  the Mixer); Drift, Chorus and Rowdy are new and will be written in Rust. The Reverb is the one most likely to sound
  different.
- **How I will check it:** render the same notes and settings in the mock-up and in the engine and compare loudness
  and brightness per drink, per merge mode and per effect, as a test that fails when they drift apart. Then the
  maintainer listens to both side by side and says where it's not the same.
- Things that may get **better**: the engine runs every voice through the same tested code as the other
  instruments, so no clicks on voice stealing, and the effects follow the song tempo.

## Open questions for the maintainer
1. Should the Reverb in the studio match the mock-up's (worth extra work), or is the Mixer's Reverb fine?
2. Is the name VA_BEER final? It breaks the minerals rule (contract N9) on purpose; I'll note it as an exception.
3. Small panel: show the whole bar scaled down, or zoom in on the two drinkers and hide the wall (chalkboard, taps)?
4. Keep the on-screen keys and computer keys of the mock-up, or use the studio's own (Opal / Quartz on-screen keys)?

## Next steps for the agent (after the yes)
0. Move each instrument's P6 width from `DeviceView` into its registry entry.
1. Engine: `packages/engine/src/devices/vabeer.rs` (new kind), `devices/vabeer.json`, tests incl. the mock-up
   comparison; rebuild the wasm.
2. Studio: `packages/studio/src/devices/vabeer/`, skin, registry entry (`noSendKnobs`), hidden back `?vabeerback`,
   Library chapter, `docs/FEATURES.md`.
3. Checks: `?e2e=check` at 1024×768 and 1920×1080, a new `?e2e=vabeer` role, review round, docs status.
   Full plan: the plan file from 2026-12-13 (in the agent's memory).

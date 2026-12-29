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
- **Click a box = its settings on the board**, with two switches: Trigger, each note / free run (ENV free = loops on its own; LFO
  free = runs on) and Hz / Sync (LFO 4 bars … 1/16, ENV times snap to beats). LFOs swing both ways, ENVs push up.
- Mock-up only: they run at screen rate. In the studio they belong in the engine (per voice if we want).
- `?links` shows a few example links (review aid).
- Sync choices (LFO speed and ENV times): 1/64, 1/32, 1/16, 1/8, 1/4, 1/2, 1/1 (a bar), 8, 16, 32, 64 beats. A synced ENV
  handle steps through all 11 whatever the tempo. Every envelope time (beer, foam, buzz, ENV 1-3) now reaches 16 s;
  the board's time axis is logarithmic so it fits. The value of each handle is written by it on the board.
  Review aid: `?board=e1&sync`.

## Sound check before the engine (2026-12-15)
The maintainer signed the mock-up off and asked to verify the sound and look for improvements before the port.
Measured on the mock-up's own code (raw oscillators and merge modes rendered offline, aliasing = energy off the
harmonic series, in dB below the signal, counting only what lands below 12 kHz where it is easy to hear):

| What | Mock-up (2-point PolyBLEP, 1×) | Engine's `dsp/osc.rs` (4-point BLEP) 1× | same, 2× + half-band |
|---|---|---|---|
| Saw, C6 | −51 dB | −74 dB | −90 dB |
| Thin pulse, C7 | −42 dB (and a DC offset of −0.63) | −72 dB, no DC | −89 dB |
| Folded triangle (Stout), C7 | −32 dB | −72 dB | −90 dB |

| Merge / stage, C6 (mock-up's code) | 1× | 2× | 4× |
|---|---|---|---|
| Same round (sync), naive phase reset | −18 dB | −24 dB | −30 dB |
| Arm in arm (FM: phase offset on a saw) | −21 dB | −26 dB | −33 dB |
| Cheers (ring: saw × saw) | −29 dB | −40 dB | −48 dB |
| Full drive (tanh) | −26 dB | −33 dB | −39 dB |
| IPA (sync inside the drink) | −34 dB | −41 dB | −47 dB |

What it means: the plain drinks are fine to the ear in the middle of the keyboard, but the merge modes, drive and
sync add audible grit from about C5 up, because a phase reset or a non-linear stage makes edges no correction
handles. Oversampling alone only buys ~6 dB per doubling there; the fix is to correct the edges themselves.

**Improvements for the port (proposed):**
1. **Build the drinks on the engine's oscillator** (`dsp/osc.rs`, 4-point BLEP/BLAMP), not a line-by-line copy
   of the mock-up's 2-point one: ~25 dB cleaner at no audible change of tone. The thin pulse loses its DC offset
   (more headroom, no thump at note start / end).
2. **Run the voice at 2× like Basalt** (oscillators → merge → drive), sum the voices at 2× and decimate once per
   drinker channel with `dsp/halfband.rs` (4 decimators in all, not one per voice): Cheers (ring) becomes clean
   because the product of two band-limited waves fits under the 2× Nyquist.
3. **Sync with edge correction**: when the left drinker starts a round (Same round) or IPA's master wraps, add a
   BLEP for the jump at the exact sub-sample moment. Expected: as clean as a normal saw edge (the test will say).
4. **Arm in arm as true FM on the rate** (the modulator changes the carrier's phase *step*), so the carrier's edges
   stay corrected; the mock-up offsets the phase, which jumps the edges. Same character, to be A/B'd.
5. **Drive with ADAA** (antiderivative anti-aliasing of tanh) inside the 2× section.
6. **The engine's filter** (TPT SVF whose band-pass state saturates): high glint sings instead of only ringing
   louder; slightly warmer resonance than the mock-up. To be A/B'd.
7. **No click on voice stealing**: the mock-up drops a stolen voice to 0 at once; the engine fades it over ~3 ms
   (as Flint does for pads), and parameters are smoothed (`dsp/smooth.rs`) so drags never zipper.
8. **Denormals**: every decaying state through `flush` (wasm has no flush-to-zero).

Kept as they are (checked, fine): Cider FM (−88 dB), Sour ring at low and middle notes, Seltzer, the envelopes,
the merge fades, the headroom plan and the limiter. Measured CPU of the engine oscillator on the Pi 5: 8 ns per
sample at 1×; with 2× and shared decimators the whole instrument should stay well under 10 % of a core (to measure).
Engine tests will hold each number above as a limit, so it can't slip back.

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
2. ~~Is the name VA_BEER final?~~ Yes (2026-12-15): it breaks the minerals rule on purpose (contract N9 exception).
3. Small panel: show the whole bar scaled down, or zoom in on the two drinkers and hide the wall (chalkboard, taps)?
4. Keep the on-screen keys and computer keys of the mock-up, or use the studio's own (Opal / Quartz on-screen keys)?

## The port: agreed plan (2026-12-15, "commit the plan and go")
Answers: name VA_BEER kept (exception to the minerals rule); small panel like Geode (the whole bar scaled);
24 link slots; VA_BEER is the first case of roadmap step 3 (#33, an instrument from the contract): the contract and
checker are updated as the port shows gaps. The eight improvements above are in. Reverb in the brain: the engine's
(Mixer) Reverb unless the A/B says otherwise. One branch (`vabeer`), one draft pull request.

0. **P6 into the registry:** each instrument's preferred width (and Geode's minimum screen height) moves from
   `DeviceView` / `shell.css` into its registry entry (contract P6 🟡 → ✅).
1. **Engine core** `packages/engine/src/devices/vabeer.rs`, kind 7, manifest `devices/vabeer.json`: 8 voices, two
   drinkers each on the engine oscillator at 2× (shared half-band decimators), the seven drinks, four merge modes
   with eased fades and smoothed closeness, BLEP-corrected sync, Arm in arm as FM on the rate, ADAA drive, per-drinker
   filter (engine SVF, tint = wet/dry), beer / foam / buzz envelopes (to 16 s), sway + lamp LFOs, per-drinker volume,
   the look-ahead limiter, 3 ENV + 3 LFO (Retrig / Free, Hz / Sync 1/64 … 64 beats on the song tempo) and 24 link
   slots on the engine's route system (sources extended, a box can modulate another box).
2. **Engine effects:** each drinker's stomach → heart → brain: Reverb, Delay, Lo-fi from `fx/`; Drift, Chorus,
   Rowdy new.
3. **Engine tests** (`packages/engine/tests/vabeer.rs`): every guarantee of the mock-up's `?selftest` that is about
   sound (levels per drink, merge modes differ and fade in, stereo / mono, own filters, fx stay with their drinker,
   volumes, headroom before the limiter, the limiter holds, sync choices, free / retrig), plus the aliasing limits
   above and no click on stealing. Rebuild the wasm.
4. **Studio face** `packages/studio/src/devices/vabeer/`: the bar scene on a canvas inside `<Shell>` (pointer
   through `pointerSpace`, colours from the skin's `--dev-*` tokens, own pixels at the preferred shape), links kept
   in the store as routes, the dock as the options zone (preset icon), skin `skins/vabeer.css`, registry entry
   (`noSendKnobs`: the organs are its sends), hidden back page `?vabeerback`.
5. **Docs and checks:** Library chapter, `docs/FEATURES.md`, contract updates; `?e2e=check` at 1024×768 and
   1920×1080, a `?e2e=vabeer` role (two tabs: a drag on one is heard and seen on the other); A/B listening page
   (mock-up vs engine, same notes); review round with the maintainer.

### Progress
- Step 0 done (727f19f).
- Steps 1–3 done (2026-12-15). `cargo test --release --test vabeer -- --nocapture` prints the numbers.
  - Aliasing below 12 kHz, mock-up → engine:

    | Sound | Mock-up | Engine |
    |---|---|---|
    | Lager saw, C6 | −51 dB | −85 dB |
    | Same round, C6 | −18 dB | −87 dB |
    | Cheers | −29 dB | −60 dB |
    | Arm in arm | −21 dB | −46 dB |
    | Full drive | −26 dB | −50 dB |
    | Thin pulse, C7 | | −89 dB |
    | Stout folded, C7 | | −81 dB |
    | IPA sync ×3.4 | | −87 dB |

  - Found on the way: IPA at a non-whole ratio and Cheers leave a DC offset. Each drinker now has a 5 Hz DC blocker.
  - A loaded preset no longer glides in from the defaults: values set before the first sound jump straight there.
  - Headroom: one note at the harshest settings peaks at 0.53 before the limiter. Eight loud notes through effects
    are held at 0.97.
  - Stealing a voice: the largest step stays as small as in a steady note (3 ms fade).
  - CPU on a Raspberry Pi 5, native, 8 voices: 24% of a core for a usual patch, 29% for the worst
    (Wheat, Share up close, six effects).
    - Fast sine and tanh in the voice loop; rate ratios cached; one tanh antiderivative per sample.
    - wasm is about 1.5–2.5× slower. That is the heaviest instrument, and it gets watched in the studio.

- Step 4 done (2026-12-15).
  - Files: `devices/vabeer/scene.ts` (the mock-up's drawing), `VaBeer.tsx`, `presets.ts`, `skins/vabeer.css`, the
    `--dev-vabeer-*` tokens, the registry entry, `?vabeer` in the harness, `?vabeerback`.
  - The wave pictures are each drinker's last 64 samples, as in the mock-up.
- Step 5 done except the review round.
  - Checks:
    - `?e2e=check` passes at all three sizes
    - `?e2e=vabeer` passes: drags, tiles, links and sound, in a panel and at full size
    - the Library chapter passes `?e2e=manual`
  - Docs: FEATURES.md, the contract ("What adding an instrument touches today").
  - A/B: the mock-up's **Sound: mock-up / engine** button sends the same notes, settings and links to the engine.
    Its self-test checks that the engine plays and the bar sees it.

- Review round 13 (2026-12-15), the maintainer: no on-screen keys ("remove the keys altogether"). The bar is the
  whole face and fills the panel's dark room, still 16:9. Play it from the computer keyboard or the Piano roll.

## Old next steps (superseded by the plan above)
0. Move each instrument's P6 width from `DeviceView` into its registry entry.
1. Engine: `packages/engine/src/devices/vabeer.rs` (new kind), `devices/vabeer.json`, tests incl. the mock-up
   comparison; rebuild the wasm.
2. Studio: `packages/studio/src/devices/vabeer/`, skin, registry entry (`noSendKnobs`), hidden back `?vabeerback`,
   Library chapter, `docs/FEATURES.md`.
3. Checks: `?e2e=check` at 1024×768 and 1920×1080, a new `?e2e=vabeer` role, review round, docs status.
   Full plan: the plan file from 2026-12-13 (in the agent's memory).

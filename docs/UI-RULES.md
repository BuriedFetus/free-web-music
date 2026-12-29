# UI rules

Learned from the user's reviews (2026-11-28, the "Geode Header Review" page). Every UI change is checked against
these, everywhere, not only where a note was pinned. The user is QA: propose, screenshot before / after, they pin.

1. **The instrument is the star.** What you play (the room, knobs, keys, tracks, notes) gets the space. The app
   around it is as small as possible. No dead bands, no frame inside a frame, no empty rows.
2. **Icons, not words.** If an icon says it, no text beside it. No sentences on screen: no footers, no
   "how it works" lines, no counts nobody acts on. Explanations go in tooltips (`data-tip`), and only if needed.
3. **No repeated information within one view.** On one screen, a fact shows once: the corner badge says which
   instrument; nothing else on that screen repeats its name (no name plates, no "Basalt · TRACK 1 plays").
   A readout of something the picture already shows goes too (Geode's TEMPERATURE / ROOM words: the thermometer
   and the room's size show them).
   A *control* may live in more than one view when that saves switching views (e.g. Reverb / Delay SEND on an
   instrument and in the Mixer: same values, both work).
   - **SEND knobs on an instrument are optional.** The designer (the user) decides per instrument whether there is
     room for them. Until decided they are hidden in the studio (the Mixer has them; Geode's door is its sends).
     Decided so far (round 4): Basalt (under Output) and Garnet (the top strip) show them.
4. **One pattern for choices and settings: an icon that opens tiles** (like the ☰ menu). Options and settings sit
   behind an icon (⚙, Pattern ▾, the preset icon), not open on screen. Lists of many things (patterns,
   instruments) live in a menu, never as a row of buttons.
5. **Everything fits.** Views shrink to their panel (all TRACKs, the whole instrument), and fill it: a full-size
   view uses the whole screen. Small panels drop what you can't play there (the keys). On a big screen an
   instrument grows (bigger, not wider), keeping its main area's share (Geode's room). An instrument is scaled,
   never reflowed. Checked at 1024×768 (the Pi), 1366×768, 1920×1080 (`SIZE=… design/review/instruments.mjs`);
   800×480 later (milestone "Hardware screen 800×480").
6. **Hands keep their room.** Never take space from playing controls to add something. A new control goes into
   an existing icon's menu or the options zone (Geode's dock), decided with the user first.
7. **The same everywhere.** Preset, save, people, settings and keys sit in the same place on every instrument
   (the shared shell); each instrument only draws its own face.

8. **Guarantees live in the core, not in a review.** Whatever must hold on screen (stays in its window, fits its
   panel, a drag lands on what it grabs) is made impossible to break in code: bounded where the value is
   computed, owned by the shell and the building blocks, asserted by a test and the automatic checker. A review
   round decides taste; it is not how bugs get caught. Why: `docs/LESSONS.md`.
9. **What opens, shows it.** A thing you can click for more says so: ⋯ on it when you point at it (always, faintly, on a
   touch screen). A tooltip that says "click" is not enough. And a setting sits where people look for it: how the plants
   sound is on the plants' shelf, not behind the moon.
10. **One set of words for what moves by itself.** Every envelope and LFO asks the same two questions, in this order:
   **Trigger**: Each note | Free run · **Tempo**: Hz (an envelope: Seconds) | Sync. Never Retrig, Runs on, In time or Clock.
   Faces use `devices/Choices.tsx`; a test reads every manifest.

Words: the **badge** is the floating corner of a panel (👁 view, instrument icon, people). The **options zone**
is an instrument's row of option icons (Geode's dock).

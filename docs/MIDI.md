# MIDI map: free-web-music and a phone controller

For whoever writes the controller app (person or AI). This is the agreement between the phone and the studio.
The same data for code: `midi-map.json` (in the repo a link to `packages/studio/src/midi/map.json`). Load that file in the app; don't retype the tables.

**Status: the studio side is built** (`packages/studio/src/midi/`). In a browser: ☰ → MIDI → On, and
allow MIDI (Chrome, Edge or Firefox; not Safari). The page must be on https or localhost. In the application MIDI is on by
itself, and on Linux it also speaks MIDI 2.0 (see "MIDI 2.0 messages").

Both files are generated (`node tools/midi/build.mjs`; the text comes from `tools/midi/MIDI.head.md`). Existing
numbers never change; new parameters get new ones.

## Channels
- Instrument 1 is on channel 1, instrument 2 on channel 2, up to 16. (Raw MIDI bytes count channels from 0.)
- An instrument keeps its channel when another is removed. The same instrument can be on several channels.
- **The same CC means different things on different instruments**, so the app must know which instrument is on each
  channel. The studio says so (see "Start-up"); let the user pick by hand too.

## Values
For a MIDI 1.0 controller all messages are normal MIDI 1.0 bytes. The parameters come in three types.

**`float`**: a position `v` from 0 to 1. 64 is exactly the middle, 127 exactly the top:
```js
toCC   = v => v <= 0.5 ? Math.round(v * 128) : 64 + Math.round((v - 0.5) * 126)
fromCC = n => n <= 64 ? n / 128 : 0.5 + (n - 64) / 126
```
To show the real value (`min`, `max`, `curve` in the JSON; unit in `unit`):

| curve | real value |
|---|---|
| `lin` | `min + v * (max - min)` |
| `exp` | `min * (max / min) ** v` |
| `exp0` | same as `exp`, but `v = 0` is Off |
| `sq` | `min + v * v * (max - min)` |
| `sq0` | same as `sq`, but `v = 0` is Off |

Two exceptions when showing values: a `%` parameter whose `max` is 1 or less is a fraction, so multiply by 100
(VA_BEER); and Garnet's Whammy (`wham`) really goes from 7 semitones down (0) through rest (64) to 2 up (127).

**`list`**: a choice. Send the number written before the option (`optionCC` in the JSON). When receiving any value,
`index = Math.floor(n * options.length / 128)`.

**`flags`** (only Geode's `mto`): several on/off switches added together. Send the sum itself, 0 to 127.

## Same on every instrument
| CC | What |
|---|---|
| 7 | Track volume in the Mixer (default 102 = 0 dB) |
| 10 | Track pan (64 = centre) |
| 91 | Reverb send |
| 94 | Delay send |
| 123 | All notes off |

Where an instrument has them, these also keep the same number: 74 cutoff, 71 resonance, 73 attack, 75 decay,
79 sustain, 72 release, 5 glide, 3 the instrument's own level.

Not used for now: 1, 11, 64, pitch bend and aftertouch. The app should not send them.

**Notes:** Note On / Note Off on the instrument's channel. Always send the Note Off, also when a finger slides off
the button or the app goes to the background.

**Presets:** Program Change `n` loads factory preset `n` (listed per instrument, counted from 0). The studio then
sends all the new values back.

## NRPN: finer steps, and the parameters without a CC
Every parameter also has an NRPN number (0 to 113), with 16,384 steps. Fifteen VA_BEER parameters have only that.
To set NRPN `p` to the 14-bit value `x`, send these four CCs in this order on the instrument's channel:
`99 = 0`, `98 = p`, `6 = x >> 7`, `38 = x & 127`.

`float`: `x = v <= 0.5 ? Math.round(v * 16384) : 8192 + Math.round((v - 0.5) * 16382)`.
`list`: `x = Math.floor((index + 0.5) * 16384 / options.length)`. `flags`: the sum itself.

The studio accepts either form. It sends a parameter's CC when it has one, and NRPN only when it does not.

## MIDI 2.0 messages (the application on Linux)
A controller that speaks MIDI 2.0 to the system (USB MIDI 2.0, or a program with a UMP port) gets and sends Universal MIDI
Packets, protocol MIDI 2.0. The numbers are the same as above; the values have 32 bits. The studio is the endpoint
`free-web-music`, group 1. A MIDI 1.0 controller notices nothing: it keeps its plain bytes.

| Message | Words | Meaning |
|---|---|---|
| Control Change | `40Bc nn00` `vvvvvvvv` | CC `nn` on channel `c` |
| Assignable Controller (NRPN) | `403c bbpp` `vvvvvvvv` | NRPN `p` = `bb` × 128 + `pp`: one message instead of four CCs |
| **Relative** Assignable Controller | `405c bbpp` `dddddddd` | Turn it **by** `d` (signed; the whole range is 2^32) from where it is now. Best for a gyro or an endless knob. `float` only |
| Note On / Off | `409c nn00` / `408c nn00` `vvvv0000` | 16-bit velocity |
| Program Change | `40Cc 0000` `pp000000` | Preset `pp` |

`float`: `x = v <= 0.5 ? Math.round(v * 2**32) : 2**31 + Math.round((v - 0.5) * (2**32 - 2))`.
`list`: `index = Math.floor(x * options.length / 2**32)`. `flags`: the sum in the top 7 bits.
SysEx (MIDI-CI and our own) goes in SysEx7 packets. To a MIDI 2.0 controller, `x-value` in MIDI-CI has 32 bits too, and `numSigBits` says 32.
Bluetooth MIDI carries only MIDI 1.0: a phone on Bluetooth gets finer steps with NRPN (14 bits).

## Start-up with MIDI-CI (MIDI 2.0's conversation, over normal SysEx)
The recommended way: the phone needs no map at all, the studio describes itself. MIDI-CI 1.2, all with Device ID `7F`,
MIDI 1.0 bytes. **`midi-ci-example.json` is a complete real exchange, request and reply, as hex**: use it to test the
app without the studio. (A test writes it from the studio's own code, so it is always right.)

| Step | Phone sends | Studio answers |
|---|---|---|
| 1 | Discovery (`70`), with the largest SysEx the phone can take | `71`: Property Exchange and Process Inquiry supported |
| 2 | Capabilities (`30`) | `31` |
| 3 | Get `ChannelList` | Per channel: the track's name, `programTitle`, `bankPC`, and links to its two lists |
| 4 | Get `ChCtrlList`, `resId` `ch1` to `ch16` | Every control: name, CC or NRPN number, range, **value now** |
| 5 | Get `ProgramList`, `resId` as in the link | The presets; load one with Program Change `bankPC[2]` (no Bank Select needed) |
| 6 | Subscribe (`38`, `start`) to `ChannelList` | From then on a `38` when a program or an instrument changes; answer it with `39` |

- The most useful controls come first (`priority` 1): put those on the first buttons.
- Fields starting with `x-` are ours: `x-value` is the value now, exactly as the CC would carry it (0 to 127; 0 to 16383
  for `nrpn`; `numSigBits` says how many bits); `x-min`, `x-max`, `x-unit`, `x-curve` give the real range (see "Values"); `x-options` names the choices of
  a list; `x-id` is the id in the tables below. `default` is on the standard's 32-bit scale.
- Long answers come in chunks no larger than the phone asked for: join the data of all chunks, then parse the JSON.
- The subscription says `full` (the new list is in the message) or `notify` (Get `ChannelList` again).
- After step 4 the studio also sends every later change as a plain CC, and a whole channel after a program change
  (Program Change number first, then its CCs), so the list is read once per instrument.
- Also answered: `ResourceList`, `DeviceInfo`, `CtrlMapList`, and the MIDI Message Report (`42`), which sends all current
  values as plain CCs. A Set (`36`) is refused: send the CC.
- The studio's MUID is new on every visit. On `7E` (Invalidate MUID) from the studio, forget it and start at step 1.

If the app has no MIDI-CI, the short way below gives the same values.

## Start-up without MIDI-CI
The app must be able to **receive** MIDI and send SysEx. SysEx here is our own small format:
`F0 7D 46 57 4D <type> ... F7` (7D = the non-commercial ID, 46 57 4D = "FWM").

| Type | Direction | Bytes after the type | Meaning |
|---|---|---|---|
| `01` | phone → studio | `ch` (0 to 15, or `7F` = all) | "Send me the current values." |
| `02` | studio → phone | `ch`, `instrument`, then the track's name in ASCII | Instrument number (the headings below) on this channel. `7F` = channel is empty |
| `03` | studio → phone | `ch` (or `7F`) | All values were sent |

**The studio sends nothing to a device until that device has asked once, this way or by MIDI-CI** (or the person turns on its **Out** in
☰ → MIDI), so a synth on the same desk is never changed by surprise. So step 1 is required.

1. When it connects, comes back to the foreground, or the user presses Refresh, the app sends `F0 7D 46 57 4D 01 7F F7`.
2. The studio answers per channel with a `02`, then the program number (Program Change), every parameter and the four mixer CCs, and at the end `03 7F`.
3. The app stores the values and moves its controls to them **without sending anything back**.
4. Once a phone has asked, the studio remembers it by its device name and does the same by itself when it sees it
   connect again; and for one channel (ending in `03 ch`) when a
   preset loads, an instrument is added, swapped or removed.
5. When someone moves a knob on screen, the studio sends that one value.

Until a channel's values have arrived, show its controls as "waiting" and don't let them send.

## Rules for the app
- **Never send INIT values.** `defaultCC` is only for a "reset this knob" gesture.
- **Gyro is relative.** When a knob is grabbed, remember its current value and the phone's angle. While held, value =
  start value + (angle change × sensitivity), clamped to 0..1. Never map the absolute angle to the value.
- Keep the value as a decimal number inside the app and round only when sending, or slow turns get stuck.
- While a control is held, ignore incoming values for that control. The studio does not echo the phone's own moves.
- Send a value only when the rounded number changed, at most about 60 times a second per control, and always send the
  last one when the finger lifts.
- Smooth the gyro lightly, with a small dead zone, so a hand held still sends nothing.
- `spring: true` (Garnet's Whammy): send 64 when it is let go.

## Instruments

### 0. Basalt (`basalt`)

22 parameters. 
Presets (Program Change): 0 Lava Bass · 1 Rubber Sub · 2 Acid Rock · 3 Pluck Stone · 4 Dusty Reese

| CC | NRPN | id | Name | Section | Values | Default CC |
|---|---|---|---|---|---|---|
| 2 | 0 | `wave` | Wave | osc | 16 = Saw, 48 = Square, 80 = Triangle, 112 = Sine | 16 |
| 4 | 1 | `tune` | Tune | osc | -12 to 12 st | 64 |
| 8 | 2 | `shape` | Shape | osc | 0 to 100 % | 38 |
| 9 | 3 | `sub` | Sub | osc | 0 to 100 % | 77 |
| 74 | 4 | `cut` | Cutoff | filter | 20 to 20480 Hz (exp) | 54 |
| 71 | 5 | `res` | Reso | filter | 0 to 100 % | 70 |
| 12 | 6 | `envamt` | Env amt | filter | 0 to 100 % | 89 |
| 13 | 7 | `drive` | Drive | filter | 0 to 100 % | 32 |
| 5 | 8 | `glide` | Glide | out | 3 to 3000 ms (exp0) | 26 |
| 3 | 9 | `lvl` | Level | out | 0 to 100 % | 102 |
| 73 | 10 | `amp.A` | Attack | amp | 0.5 to 5000 ms (exp) | 6 |
| 75 | 11 | `amp.D` | Decay | amp | 5 to 10000 ms (exp) | 45 |
| 79 | 12 | `amp.S` | Sustain | amp | 0 to 100 % | 70 |
| 72 | 13 | `amp.R` | Release | amp | 5 to 10000 ms (exp) | 38 |
| 14 | 14 | `filt.A` | Attack | filt | 0.5 to 5000 ms (exp) | 3 |
| 15 | 15 | `filt.D` | Decay | filt | 5 to 10000 ms (exp) | 38 |
| 16 | 16 | `filt.S` | Sustain | filt | 0 to 100 % | 26 |
| 17 | 17 | `filt.R` | Release | filt | 5 to 10000 ms (exp) | 32 |
| 18 | 18 | `lwave` | LFO wave | lfo | 16 = Sine, 48 = Triangle, 80 = Square, 112 = Sample and hold | 16 |
| 19 | 19 | `lmode` | LFO 1 trigger | lfo | 21 = Free run, 64 = Each note, 106 = Poly | 21 |
| 20 | 20 | `lrate` | Rate | lfo | 0.1 to 20 Hz (exp) | 58 |
| 21 | 21 | `lamt` | Amount | lfo | 0 to 100 % | 77 |

### 1. Garnet (`garnet`)

18 parameters. 
Presets (Program Change): 0 Clean Electric · 1 Warm Jazz · 2 Nylon · 3 Steel Acoustic · 4 Crunch · 5 Warm Fuzz · 6 Metal · 7 Funk Mute · 8 Lead Drive

| CC | NRPN | id | Name | Section | Values | Default CC |
|---|---|---|---|---|---|---|
| 2 | 0 | `pick` | Position | pick | 0 to 100 | 26 |
| 4 | 1 | `hard` | Pick | pick | 0 to 100 | 77 |
| 8 | 2 | `sustain` | Sustain | pick | 0.35 to 7.85 s (sq) | 70 |
| 9 | 3 | `bright` | Bright | pick | 0 to 100 % | 77 |
| 12 | 4 | `body` | Body | body | 16 = Nylon, 48 = Steel, 80 = Hollow, 112 = Electric | 112 |
| 13 | 5 | `reso` | Resonance | body | 0 to 100 % | 77 |
| 14 | 6 | `tone` | Tone | body | 0 to 100 % | 70 |
| 15 | 7 | `drive` | Drive | amp | 0 to 100 % | 15 |
| 16 | 8 | `cab` | Cab | amp | 21 = Direct, 64 = Combo, 106 = Stack | 64 |
| 17 | 9 | `pres` | Presence | amp | -8 to 8 dB | 70 |
| 3 | 10 | `lvl` | Level | amp | 0 to 100 % | 96 |
| 18 | 11 | `strum` | Strum | play | 6 to 66 ms (sq) | 45 |
| 19 | 12 | `vib` | Vibrato | play | 0 to 100 % | 0 |
| 20 | 13 | `slide` | Slide | play | 4 to 304 ms (sq0) | 0 |
| 21 | 14 | `mute` | Palm mute | play | 32 = Off, 96 = On | 32 |
| 22 | 15 | `ring` | Ring | play | 0 to 100 % | 64 |
| 23 | 16 | `dist` | Distortion | amp | 0 to 100 % | 0 |
| 24 | 17 | `wham` | Whammy | play | -1 to 1 st | 64 |

### 2. Quartz (`quartz`)

25 parameters. 
Presets (Program Change): 0 Tine Keys · 1 Soft Rhodes · 2 Bell Glass · 3 Marimba · 4 Digital Piano · 5 Organ Pipe · 6 Wurly Bark · 7 FM Bass

| CC | NRPN | id | Name | Section | Values | Default CC |
|---|---|---|---|---|---|---|
| 2 | 0 | `w1` | Wave | row1 | 16 = Sine, 48 = Warm, 80 = Hollow, 112 = Pulse | 16 |
| 4 | 1 | `pitch1` | Pitch | row1 | 10 = −1 oct, 32 = 0, 53 = +5th, 74 = +1 oct, 96 = +19, 117 = +2 oct | 32 |
| 8 | 2 | `harm1` | Harmonics | row1 | 7 = ½, 21 = 1, 35 = 2, 49 = 3, 64 = 4, 78 = 5, 92 = 7, 106 = 9, 120 = 14 | 21 |
| 9 | 3 | `depth1` | Depth | row1 | 0 to 8  (sq) | 45 |
| 12 | 4 | `env1` | Env | row1 | 0.02 to 4 s (sq) | 45 |
| 13 | 5 | `lvl1` | Level | row1 | 0 to 100 % | 108 |
| 14 | 6 | `w2` | Wave | row2 | 16 = Sine, 48 = Warm, 80 = Hollow, 112 = Pulse | 16 |
| 15 | 7 | `pitch2` | Pitch | row2 | 10 = −1 oct, 32 = 0, 53 = +5th, 74 = +1 oct, 96 = +19, 117 = +2 oct | 32 |
| 16 | 8 | `harm2` | Harmonics | row2 | 7 = ½, 21 = 1, 35 = 2, 49 = 3, 64 = 4, 78 = 5, 92 = 7, 106 = 9, 120 = 14 | 120 |
| 17 | 9 | `depth2` | Depth | row2 | 0 to 8  (sq) | 38 |
| 18 | 10 | `env2` | Env | row2 | 0.02 to 4 s (sq) | 19 |
| 19 | 11 | `lvl2` | Level | row2 | 0 to 100 % | 45 |
| 74 | 12 | `cut` | Cutoff | filter | 60 to 18000 Hz (exp) | 108 |
| 71 | 13 | `res` | Reso | filter | 0 to 100 % | 13 |
| 20 | 14 | `touch` | Touch | filter | 0 to 100 % | 77 |
| 73 | 15 | `atk` | Attack | amp | 0.001 to 4 s (sq) | 0 |
| 75 | 16 | `dec` | Decay | amp | 0.05 to 10 s (sq) | 70 |
| 79 | 17 | `sus` | Sustain | amp | 0 to 100 % | 26 |
| 72 | 18 | `rel` | Release | amp | 0.02 to 6 s (sq) | 38 |
| 21 | 19 | `trem` | Tremolo | play | 0 to 100 % | 38 |
| 22 | 20 | `trate` | Speed | play | 0.5 to 9 Hz (exp) | 51 |
| 23 | 21 | `drive` | Drive | play | 0 to 100 % | 19 |
| 3 | 22 | `lvl` | Level | play | 0 to 100 % | 89 |
| 24 | 23 | `lrate` | LFO rate | mod | 0.05 to 8 Hz (exp) | 38 |
| 25 | 24 | `lwave` | LFO wave | mod | 16 = Sine, 48 = Triangle, 80 = Square, 112 = Random | 16 |

### 3. Opal (`opal`)

24 parameters. 
Presets (Program Change): 0 Warm Pad · 1 Ensemble Strings · 2 Glass · 3 Dark Drone · 4 Choir Air · 5 Super Saw · 6 Dream Keys · 7 Slow Bloom

| CC | NRPN | id | Name | Section | Values | Default CC |
|---|---|---|---|---|---|---|
| 2 | 0 | `w1` | Wave | osc1 | 16 = Saw, 48 = Square, 80 = Triangle, 112 = Sine | 16 |
| 4 | 1 | `shape` | Shape | osc1 | 0 to 100 % | 38 |
| 8 | 2 | `stack` | Stack | osc1 | 16 = 1, 48 = 3, 80 = 5, 112 = 7 | 80 |
| 9 | 3 | `detune` | Detune | osc1 | 0 to 40 ct (sq) | 45 |
| 12 | 4 | `w2` | Wave | osc2 | 16 = Saw, 48 = Square, 80 = Triangle, 112 = Sine | 48 |
| 13 | 5 | `int2` | Interval | osc2 | 12 = −1 oct, 38 = Unison, 64 = +5th, 89 = +1 oct, 115 = +2 oct | 89 |
| 14 | 6 | `fine2` | Fine | osc2 | -50 to 50 ct | 70 |
| 15 | 7 | `mix2` | Osc 2 | osc2 | 0 to 100 % | 38 |
| 16 | 8 | `air` | Air | osc2 | 0 to 100 % | 6 |
| 74 | 9 | `cut` | Cutoff | filter | 40 to 16000 Hz (exp) | 58 |
| 71 | 10 | `res` | Reso | filter | 0 to 100 % | 26 |
| 17 | 11 | `fenv` | Env | filter | 0 to 100 % | 45 |
| 18 | 12 | `swell` | Swell | filter | 0.002 to 8 s (sq) | 58 |
| 73 | 13 | `atk` | Attack | amp | 0.002 to 8 s (sq) | 58 |
| 75 | 14 | `dec` | Decay | amp | 0.05 to 8 s (sq) | 77 |
| 79 | 15 | `sus` | Sustain | amp | 0 to 100 % | 102 |
| 72 | 16 | `rel` | Release | amp | 0.02 to 10 s (sq) | 70 |
| 19 | 17 | `drift` | Drift | motion | 0 to 100 % | 38 |
| 20 | 18 | `rate` | Rate | motion | 0.05 to 8 Hz (exp) | 38 |
| 21 | 19 | `move` | Movement | motion | 0 to 100 % | 32 |
| 22 | 20 | `chorus` | Chorus | motion | 16 = Off, 48 = I, 80 = II, 112 = I+II | 48 |
| 23 | 21 | `width` | Width | motion | 0 to 100 % | 89 |
| 3 | 22 | `lvl` | Level | motion | 0 to 100 % | 89 |
| 24 | 23 | `lwave` | LFO wave | motion | 16 = Sine, 48 = Triangle, 80 = Square, 112 = Random | 16 |

### 4. Geode (`geode`)

67 parameters. 
Presets (Program Change): 0 Cosy Room · 1 Frozen Lake · 2 Summer Street · 3 Plain Tape · 4 Chopped · 5 Backwards Dream · 6 Wobbly Walk · 7 Crunchy Toy · 8 Firefly Jar · 9 Stopped Clock · 10 Old Cassette · 11 Rain on Leaves

| CC | NRPN | id | Name | Section | Values | Default CC |
|---|---|---|---|---|---|---|
| 2 | 0 | `temp` | Temperature | front | 0 to 100 % | 79 |
| 4 | 1 | `air` | Air | front | 0 to 100 % | 19 |
| 8 | 2 | `room` | Room size | front | 0 to 100 % | 45 |
| 9 | 3 | `wet` | Room wet | front | 0 to 100 % | 45 |
| 12 | 4 | `div` | Echo time | front | 12 = 1/16, 38 = 1/8, 64 = 3/16, 89 = 1/4, 115 = 1/2 | 64 |
| 13 | 5 | `fb` | Bounces | front | 0 to 100 % | 58 |
| 14 | 6 | `ewet` | Echo wet | front | 0 to 100 % | 38 |
| 15 | 7 | `breath` | Breath | front | 0 to 100 % | 51 |
| 16 | 8 | `light` | Light | front | 0 to 100 % | 127 |
| 17 | 9 | `grains` | Grains | front | 0 to 100 % | 102 |
| 18 | 10 | `gsize` | Grain size | front | 0 to 100 % | 45 |
| 19 | 11 | `gdens` | Density | front | 4 to 60 /s | 64 |
| 20 | 12 | `crunch` | Crunch | front | 0 to 100 % | 0 |
| 21 | 13 | `mode` | Play | tape | 21 = Classic, 64 = Reverse, 106 = Slices | 21 |
| 22 | 14 | `speed` | Speed | tape | 0.25 to 2 × (exp) | 85 |
| 23 | 15 | `pos` | Position | tape | 0 to 100 % | 0 |
| 24 | 16 | `start` | Start | tape | 0 to 100 % | 0 |
| 25 | 17 | `end` | End | tape | 0 to 100 % | 127 |
| 3 | 18 | `lvl` | Level | tape | 0 to 100 % | 89 |
| 26 | 19 | `px` | Mica left / right | place | -100 to 100 % | 64 |
| 27 | 20 | `pz` | Mica near / far | place | 0 to 100 % | 20 |
| 28 | 21 | `walk` | Walk | place | 12 = Stay, 38 = Left ↔ right, 64 = Boomerang, 89 = Circle, 115 = Random | 12 |
| 29 | 22 | `wbars` | Walk speed | place | 16 = 1 bar, 48 = 2 bars, 80 = 4 bars, 112 = 8 bars | 48 |
| 30 | 23 | `mshape` | Motion shape | motion | 16 = Sine, 48 = Triangle, 80 = Square, 112 = Random | 16 |
| 31 | 24 | `mrate` | Motion speed | motion | 10 = 1/8, 32 = 1/4, 53 = 1/2, 74 = 1 bar, 96 = 2 bars, 117 = 4 bars | 74 |
| 33 | 25 | `mdepth` | Motion depth | motion | 0 to 100 % | 0 |
| 34 | 26 | `mto` | Motion moves | motion | flags: 1 = Window, 2 = Pitch, 4 = Pan, 8 = Grain position, 16 = Echo, 32 = Room, 64 = Crunch | 1 |
| 35 | 27 | `drive` | Drive | back | 0 to 100 % | 19 |
| 36 | 28 | `tone` | Tone | back | 0 to 100 % | 89 |
| 37 | 29 | `body` | Body | back | -6 to 6 dB | 64 |
| 39 | 30 | `thin` | Thin | back | 0 to 100 % | 6 |
| 40 | 31 | `gpitch` | Grain octaves | back | -100 to 100 % | 64 |
| 41 | 32 | `gspeed` | Grain speed | back | 0 to 2 × | 64 |
| 42 | 33 | `spread` | Grain spread | back | 0 to 100 % | 38 |
| 43 | 34 | `chorus` | Chorus | back | 0 to 100 % | 38 |
| 44 | 35 | `damp` | Tail colour | back | 0 to 100 % | 64 |
| 74 | 36 | `cut` | Window filter | back | 0 to 100 % | 45 |
| 71 | 37 | `res` | Whistle | back | 0 to 100 % | 19 |
| 45 | 38 | `sway` | Blind sway | back | 0 to 100 % | 0 |
| 46 | 39 | `airn` | Wind noise | back | 0 to 100 % | 0 |
| 73 | 40 | `atk` | Attack | back | 0.003 to 3 s (sq) | 19 |
| 75 | 41 | `dec` | Decay | back | 0.05 to 3 s (sq) | 51 |
| 79 | 42 | `sus` | Sustain | back | 0 to 100 % | 96 |
| 72 | 43 | `rel` | Release | back | 0.03 to 5 s (sq) | 51 |
| 47 | 44 | `decay` | Room decay | back | 0 to 100 % | 38 |
| 48 | 45 | `pre` | Pre-delay | back | 0 to 60 ms | 26 |
| 49 | 46 | `er` | Reflections | back | 0 to 100 % | 64 |
| 50 | 47 | `s_drive` | Drive pull | scales | 0 to 100 % | 127 |
| 51 | 48 | `s_tone` | Tone pull | scales | 0 to 100 % | 127 |
| 52 | 49 | `s_body` | Body pull | scales | 0 to 100 % | 127 |
| 53 | 50 | `s_thin` | Thin pull | scales | 0 to 100 % | 127 |
| 54 | 51 | `s_gpitch` | Grain octaves pull | scales | 0 to 100 % | 127 |
| 55 | 52 | `s_gspeed` | Grain speed pull | scales | 0 to 100 % | 89 |
| 56 | 53 | `s_spread` | Grain spread pull | scales | 0 to 100 % | 127 |
| 57 | 54 | `s_chorus` | Chorus pull | scales | 0 to 100 % | 127 |
| 58 | 55 | `s_damp` | Tail colour pull | scales | 0 to 100 % | 127 |
| 59 | 56 | `cth` | Threshold | dynamics | -40 to 0 dB | 64 |
| 60 | 57 | `cratio` | Ratio | dynamics | 1 to 20 :1 | 20 |
| 61 | 58 | `cmake` | Make-up | dynamics | 0 to 18 dB | 36 |
| 62 | 59 | `loop` | Loop | tape | 32 = Once, 96 = Loop | 32 |
| 63 | 60 | `lfade` | Fade in | tape | 5 to 250 ms | 23 |
| 65 | 61 | `rug` | Rug | front | 0 to 100 % | 0 |
| 66 | 62 | `width` | Width | front | 0 to 100 % | 64 |
| 67 | 63 | `freeze` | Freeze | front | 32 = Flowing, 96 = Frozen | 32 |
| 68 | 64 | `shim` | Shimmer | front | 0 to 100 % | 0 |
| 69 | 65 | `wow` | Wobble | front | 0 to 100 % | 19 |
| 70 | 66 | `gshape` | Grain shape | front | 0 to 100 % | 64 |

### 5. VA_BEER (`vabeer`)

114 parameters. 
Presets (Program Change): 0 Golden hour · 1 Stout bass · 2 IPA sync lead · 3 Wheat pad · 4 Cider bells · 5 Sour metal · 6 Fizzy hit

| CC | NRPN | id | Name | Section | Values | Default CC |
|---|---|---|---|---|---|---|
| 2 | 0 | `d1k` | Left: drink | left | 9 = Lager, 27 = Stout, 45 = IPA, 64 = Wheat, 82 = Cider, 100 = Sour, 118 = Seltzer | 9 |
| 4 | 1 | `d1h` | Left: head | left | 0 to 1 % | 45 |
| 8 | 2 | `d1z` | Left: fizz | left | 0 to 1 % | 38 |
| 9 | 3 | `d1g` | Left: glass | left | 16 = Taster, 48 = Pint, 80 = Stein, 112 = Pitcher | 48 |
| 12 | 4 | `d1t` | Left: tipsy | left | 0 to 1 % | 15 |
| 13 | 5 | `d1b` | Left: habit | left | 16 = Sway, 48 = Nod, 80 = Foot tap, 112 = Hiccups | 16 |
| 14 | 6 | `d2k` | Right: drink | right | 9 = Lager, 27 = Stout, 45 = IPA, 64 = Wheat, 82 = Cider, 100 = Sour, 118 = Seltzer | 64 |
| 15 | 7 | `d2h` | Right: head | right | 0 to 1 % | 64 |
| 16 | 8 | `d2z` | Right: fizz | right | 0 to 1 % | 51 |
| 17 | 9 | `d2g` | Right: glass | right | 16 = Taster, 48 = Pint, 80 = Stein, 112 = Pitcher | 48 |
| 18 | 10 | `d2t` | Right: tipsy | right | 0 to 1 % | 26 |
| 19 | 11 | `d2b` | Right: habit | right | 16 = Sway, 48 = Nod, 80 = Foot tap, 112 = Hiccups | 48 |
| 20 | 12 | `dist` | Closeness | bar | 0 to 1 % | 38 |
| 21 | 13 | `mm` | Merge | bar | 16 = Share, 48 = Cheers, 80 = Arm in arm, 112 = Same round | 48 |
| 22 | 14 | `v1` | Left: volume | bar | 0 to 1 % | 127 |
| 23 | 15 | `v2` | Right: volume | bar | 0 to 1 % | 127 |
| 24 | 16 | `lamp` | Lamp swing | bar | 0 to 1 % | 26 |
| 25 | 17 | `lampRate` | Lamp speed | bar | 12 = 4 bars, 38 = 2 bars, 64 = 1 bar, 89 = 1/2 bar, 115 = 1/4 bar | 38 |
| 74 | 18 | `cut1` | Left sunglasses: cutoff | glasses | 0 to 1 % | 79 |
| 71 | 19 | `res1` | Left sunglasses: glint | glasses | 0 to 0.95 % | 34 |
| 26 | 20 | `ft1` | Left sunglasses: lenses | glasses | 21 = Round (low-pass), 64 = Heart (band-pass), 106 = Star (high-pass) | 21 |
| 27 | 21 | `wet1` | Left sunglasses: tint | glasses | 0 to 1 % | 127 |
| 28 | 22 | `cut2` | Right sunglasses: cutoff | glasses | 0 to 1 % | 79 |
| 29 | 23 | `res2` | Right sunglasses: glint | glasses | 0 to 0.95 % | 34 |
| 30 | 24 | `ft2` | Right sunglasses: lenses | glasses | 21 = Round (low-pass), 64 = Heart (band-pass), 106 = Star (high-pass) | 21 |
| 31 | 25 | `wet2` | Right sunglasses: tint | glasses | 0 to 1 % | 127 |
| 33 | 26 | `foam` | Foam amount | bar | 0 to 1 % | 51 |
| 34 | 27 | `blush` | Buzz amount | bar | 0 to 1 % | 38 |
| 35 | 28 | `a0fx` | Left stomach: effect | organs | 9 = Empty, 27 = Reverb, 45 = Delay, 64 = Drift, 82 = Chorus, 100 = Lo-fi, 118 = Rowdy | 82 |
| 36 | 29 | `a0` | Left stomach: how much | organs | 0 to 1 % | 45 |
| 37 | 30 | `a1fx` | Left heart: effect | organs | 9 = Empty, 27 = Reverb, 45 = Delay, 64 = Drift, 82 = Chorus, 100 = Lo-fi, 118 = Rowdy | 45 |
| 39 | 31 | `a1` | Left heart: how much | organs | 0 to 1 % | 32 |
| 40 | 32 | `a2fx` | Left brain: effect | organs | 9 = Empty, 27 = Reverb, 45 = Delay, 64 = Drift, 82 = Chorus, 100 = Lo-fi, 118 = Rowdy | 27 |
| 41 | 33 | `a2` | Left brain: how much | organs | 0 to 1 % | 51 |
| 42 | 34 | `b0fx` | Right stomach: effect | organs | 9 = Empty, 27 = Reverb, 45 = Delay, 64 = Drift, 82 = Chorus, 100 = Lo-fi, 118 = Rowdy | 82 |
| 43 | 35 | `b0` | Right stomach: how much | organs | 0 to 1 % | 45 |
| 44 | 36 | `b1fx` | Right heart: effect | organs | 9 = Empty, 27 = Reverb, 45 = Delay, 64 = Drift, 82 = Chorus, 100 = Lo-fi, 118 = Rowdy | 45 |
| 45 | 37 | `b1` | Right heart: how much | organs | 0 to 1 % | 32 |
| 46 | 38 | `b2fx` | Right brain: effect | organs | 9 = Empty, 27 = Reverb, 45 = Delay, 64 = Drift, 82 = Chorus, 100 = Lo-fi, 118 = Rowdy | 27 |
| 47 | 39 | `b2` | Right brain: how much | organs | 0 to 1 % | 51 |
| 48 | 40 | `vmode` | Voices | voices | 21 = Poly, 64 = Mono, 106 = Unison | 21 |
| 5 | 41 | `glide` | Glide | voices | 0 to 1 % | 19 |
| 73 | 42 | `aA` | Left beer: attack | envs | 0.001 to 16 s (exp) | 30 |
| 75 | 43 | `aD` | Left beer: decay | envs | 0.01 to 16 s (exp) | 71 |
| 79 | 44 | `aS` | Left beer: sustain | envs | 0 to 1 % | 89 |
| 72 | 45 | `aR` | Left beer: release | envs | 0.01 to 16 s (exp) | 71 |
| 49 | 46 | `cA` | Right beer: attack | envs | 0.001 to 16 s (exp) | 30 |
| 50 | 47 | `cD` | Right beer: decay | envs | 0.01 to 16 s (exp) | 71 |
| 51 | 48 | `cS` | Right beer: sustain | envs | 0 to 1 % | 89 |
| 52 | 49 | `cR` | Right beer: release | envs | 0.01 to 16 s (exp) | 71 |
| 53 | 50 | `fA` | Foam: attack | envs | 0.001 to 16 s (exp) | 21 |
| 54 | 51 | `fD` | Foam: decay | envs | 0.01 to 16 s (exp) | 64 |
| 55 | 52 | `fS` | Foam: sustain | envs | 0 to 1 % | 38 |
| 56 | 53 | `fR` | Foam: release | envs | 0.01 to 16 s (exp) | 68 |
| 57 | 54 | `bA` | Buzz: attack | envs | 0.001 to 16 s (exp) | 88 |
| 58 | 55 | `bD` | Buzz: decay | envs | 0.01 to 16 s (exp) | 87 |
| 59 | 56 | `bS` | Buzz: sustain | envs | 0 to 1 % | 77 |
| 60 | 57 | `bR` | Buzz: release | envs | 0.01 to 16 s (exp) | 83 |
| 61 | 58 | `e1A` | ENV 1: attack | mods | 0.001 to 16 s (exp) | 52 |
| 62 | 59 | `e1D` | ENV 1: decay | mods | 0.01 to 16 s (exp) | 68 |
| 63 | 60 | `e1S` | ENV 1: sustain | mods | 0 to 1 % | 64 |
| 65 | 61 | `e1R` | ENV 1: release | mods | 0.01 to 16 s (exp) | 71 |
| 66 | 62 | `e1L` | ENV 1: level | mods | 0 to 1 % | 127 |
| 67 | 63 | `e1m` | ENV 1 trigger | mods | 32 = Each note, 96 = Free run | 32 |
| 68 | 64 | `e1y` | ENV 1 tempo | mods | 32 = Seconds, 96 = Sync | 32 |
| 69 | 65 | `e2A` | ENV 2: attack | mods | 0.001 to 16 s (exp) | 52 |
| 70 | 66 | `e2D` | ENV 2: decay | mods | 0.01 to 16 s (exp) | 68 |
| 76 | 67 | `e2S` | ENV 2: sustain | mods | 0 to 1 % | 64 |
| 77 | 68 | `e2R` | ENV 2: release | mods | 0.01 to 16 s (exp) | 71 |
| 78 | 69 | `e2L` | ENV 2: level | mods | 0 to 1 % | 127 |
| 80 | 70 | `e2m` | ENV 2 trigger | mods | 32 = Each note, 96 = Free run | 32 |
| 81 | 71 | `e2y` | ENV 2 tempo | mods | 32 = Seconds, 96 = Sync | 32 |
| 82 | 72 | `e3A` | ENV 3: attack | mods | 0.001 to 16 s (exp) | 52 |
| 83 | 73 | `e3D` | ENV 3: decay | mods | 0.01 to 16 s (exp) | 68 |
| 84 | 74 | `e3S` | ENV 3: sustain | mods | 0 to 1 % | 64 |
| 85 | 75 | `e3R` | ENV 3: release | mods | 0.01 to 16 s (exp) | 71 |
| 86 | 76 | `e3L` | ENV 3: level | mods | 0 to 1 % | 127 |
| 87 | 77 | `e3m` | ENV 3 trigger | mods | 32 = Each note, 96 = Free run | 32 |
| 88 | 78 | `e3y` | ENV 3 tempo | mods | 32 = Seconds, 96 = Sync | 32 |
| 89 | 79 | `l1r` | LFO 1: speed | mods | 0 to 1 % | 58 |
| 90 | 80 | `l1s` | LFO 1: shape | mods | 12 = Sine, 38 = Triangle, 64 = Square, 89 = Saw, 115 = Random | 12 |
| 92 | 81 | `l1L` | LFO 1: level | mods | 0 to 1 % | 127 |
| 93 | 82 | `l1m` | LFO 1 trigger | mods | 32 = Each note, 96 = Free run | 96 |
| 95 | 83 | `l1y` | LFO 1 tempo | mods | 32 = Hz, 96 = Sync | 32 |
| 102 | 84 | `l2r` | LFO 2: speed | mods | 0 to 1 % | 38 |
| 103 | 85 | `l2s` | LFO 2: shape | mods | 12 = Sine, 38 = Triangle, 64 = Square, 89 = Saw, 115 = Random | 38 |
| 104 | 86 | `l2L` | LFO 2: level | mods | 0 to 1 % | 127 |
| 105 | 87 | `l2m` | LFO 2 trigger | mods | 32 = Each note, 96 = Free run | 96 |
| 106 | 88 | `l2y` | LFO 2 tempo | mods | 32 = Hz, 96 = Sync | 32 |
| 107 | 89 | `l3r` | LFO 3: speed | mods | 0 to 1 % | 77 |
| 108 | 90 | `l3s` | LFO 3: shape | mods | 12 = Sine, 38 = Triangle, 64 = Square, 89 = Saw, 115 = Random | 64 |
| 109 | 91 | `l3L` | LFO 3: level | mods | 0 to 1 % | 127 |
| 110 | 92 | `l3m` | LFO 3 trigger | mods | 32 = Each note, 96 = Free run | 96 |
| 111 | 93 | `l3y` | LFO 3 tempo | mods | 32 = Hz, 96 = Sync | 32 |
| 112 | 94 | `swayHz` | Sway speed | back | 0.05 to 4 Hz (exp) | 72 |
| 113 | 95 | `drive` | Filter drive | back | 0 to 1 % | 19 |
| 114 | 96 | `keytrack` | Key tracking | back | 0 to 1 % | 64 |
| 115 | 97 | `uni` | Unison detune | back | 0 to 40 ct | 45 |
| 3 | 98 | `level` | Level | back | 0 to 1 % | 114 |
| – | 99 | `L_tipsyPitch` | Tipsy → pitch | links | 0 to 100 ct | – |
| – | 100 | `L_tipsyPan` | Tipsy → pan | links | 0 to 1 % | – |
| – | 101 | `L_tipsyHead` | Tipsy → head | links | 0 to 1 % | – |
| – | 102 | `L_tipsyRate` | Tipsy → sway speed | links | 0 to 3 x | – |
| – | 103 | `L_lampCut` | Lamp → cutoff | links | 0 to 4 oct | – |
| – | 104 | `L_lampDist` | Lamp → closeness | links | 0 to 0.5 % | – |
| – | 105 | `L_foamOct` | Foam → cutoff | links | 0 to 7 oct | – |
| – | 106 | `L_blushHead` | Buzz → right head | links | 0 to 1 % | – |
| – | 107 | `L_blushDist` | Buzz → closeness | links | 0 to 0.6 % | – |
| – | 108 | `L_revSize` | Reverb amount → length | links | 0.5 to 8 s | – |
| – | 109 | `L_dlyFb` | Delay amount → repeats | links | 0 to 0.9 % | – |
| – | 110 | `L_drift` | Drift amount → wobble | links | 0 to 8 ms | – |
| – | 111 | `L_cho` | Chorus amount → depth | links | 0 to 8 ms | – |
| – | 112 | `L_lofi` | Lo-fi amount → age | links | 0 to 5 oct | – |
| – | 113 | `L_rowdy` | Rowdy amount → drive | links | 0 to 60 x | – |

### 6. Flint (`flint`)

82 parameters. Notes 36–43 = pads 1–8; 48–55 = the same pads, accented.
Presets (Program Change): 0 Basement · 1 Chrome · 2 Static · 3 Dusty · 4 Four on the floor · 5 Steel · 6 Sandstorm · 7 Night Bus

| CC | NRPN | id | Name | Section | Values | Default CC |
|---|---|---|---|---|---|---|
| 2 | 0 | `p1.type` | Drum | pad1 | 8 = Kick, 24 = Snare, 40 = Clap, 56 = Closed hat, 72 = Open hat, 88 = Tom, 104 = Rim, 120 = Perc | 8 |
| 4 | 1 | `p1.model` | Character | pad1 | 16 = Analog, 48 = Digital, 80 = Noise, 112 = Vintage | 16 |
| 8 | 2 | `p1.tune` | Tune | pad1 | -12 to 12 st | 64 |
| 9 | 3 | `p1.decay` | Decay | pad1 | 0 to 100 % | 64 |
| 12 | 4 | `p1.tone` | Tone | pad1 | 0 to 100 % | 64 |
| 13 | 5 | `p1.level` | Level | pad1 | 0 to 100 % | 102 |
| 14 | 6 | `p1.tilt` | EQ | pad1 | -12 to 12 dB | 64 |
| 15 | 7 | `p1.filter` | Filter | pad1 | -100 to 100 (LP to HP, 0 = off) | 64 |
| 16 | 8 | `p1.crunch` | Crunch | pad1 | 0 to 100 % | 0 |
| 17 | 9 | `p1.bit` | Bit | pad1 | 0 to 100 % | 0 |
| 18 | 10 | `p2.type` | Drum | pad2 | 8 = Kick, 24 = Snare, 40 = Clap, 56 = Closed hat, 72 = Open hat, 88 = Tom, 104 = Rim, 120 = Perc | 24 |
| 19 | 11 | `p2.model` | Character | pad2 | 16 = Analog, 48 = Digital, 80 = Noise, 112 = Vintage | 16 |
| 20 | 12 | `p2.tune` | Tune | pad2 | -12 to 12 st | 64 |
| 21 | 13 | `p2.decay` | Decay | pad2 | 0 to 100 % | 64 |
| 22 | 14 | `p2.tone` | Tone | pad2 | 0 to 100 % | 64 |
| 23 | 15 | `p2.level` | Level | pad2 | 0 to 100 % | 102 |
| 24 | 16 | `p2.tilt` | EQ | pad2 | -12 to 12 dB | 64 |
| 25 | 17 | `p2.filter` | Filter | pad2 | -100 to 100 (LP to HP, 0 = off) | 64 |
| 26 | 18 | `p2.crunch` | Crunch | pad2 | 0 to 100 % | 0 |
| 27 | 19 | `p2.bit` | Bit | pad2 | 0 to 100 % | 0 |
| 28 | 20 | `p3.type` | Drum | pad3 | 8 = Kick, 24 = Snare, 40 = Clap, 56 = Closed hat, 72 = Open hat, 88 = Tom, 104 = Rim, 120 = Perc | 40 |
| 29 | 21 | `p3.model` | Character | pad3 | 16 = Analog, 48 = Digital, 80 = Noise, 112 = Vintage | 16 |
| 30 | 22 | `p3.tune` | Tune | pad3 | -12 to 12 st | 64 |
| 31 | 23 | `p3.decay` | Decay | pad3 | 0 to 100 % | 64 |
| 33 | 24 | `p3.tone` | Tone | pad3 | 0 to 100 % | 64 |
| 34 | 25 | `p3.level` | Level | pad3 | 0 to 100 % | 102 |
| 35 | 26 | `p3.tilt` | EQ | pad3 | -12 to 12 dB | 64 |
| 36 | 27 | `p3.filter` | Filter | pad3 | -100 to 100 (LP to HP, 0 = off) | 64 |
| 37 | 28 | `p3.crunch` | Crunch | pad3 | 0 to 100 % | 0 |
| 39 | 29 | `p3.bit` | Bit | pad3 | 0 to 100 % | 0 |
| 40 | 30 | `p4.type` | Drum | pad4 | 8 = Kick, 24 = Snare, 40 = Clap, 56 = Closed hat, 72 = Open hat, 88 = Tom, 104 = Rim, 120 = Perc | 56 |
| 41 | 31 | `p4.model` | Character | pad4 | 16 = Analog, 48 = Digital, 80 = Noise, 112 = Vintage | 16 |
| 42 | 32 | `p4.tune` | Tune | pad4 | -12 to 12 st | 64 |
| 43 | 33 | `p4.decay` | Decay | pad4 | 0 to 100 % | 38 |
| 44 | 34 | `p4.tone` | Tone | pad4 | 0 to 100 % | 64 |
| 45 | 35 | `p4.level` | Level | pad4 | 0 to 100 % | 102 |
| 46 | 36 | `p4.tilt` | EQ | pad4 | -12 to 12 dB | 64 |
| 47 | 37 | `p4.filter` | Filter | pad4 | -100 to 100 (LP to HP, 0 = off) | 64 |
| 48 | 38 | `p4.crunch` | Crunch | pad4 | 0 to 100 % | 0 |
| 49 | 39 | `p4.bit` | Bit | pad4 | 0 to 100 % | 0 |
| 50 | 40 | `p5.type` | Drum | pad5 | 8 = Kick, 24 = Snare, 40 = Clap, 56 = Closed hat, 72 = Open hat, 88 = Tom, 104 = Rim, 120 = Perc | 72 |
| 51 | 41 | `p5.model` | Character | pad5 | 16 = Analog, 48 = Digital, 80 = Noise, 112 = Vintage | 16 |
| 52 | 42 | `p5.tune` | Tune | pad5 | -12 to 12 st | 64 |
| 53 | 43 | `p5.decay` | Decay | pad5 | 0 to 100 % | 64 |
| 54 | 44 | `p5.tone` | Tone | pad5 | 0 to 100 % | 64 |
| 55 | 45 | `p5.level` | Level | pad5 | 0 to 100 % | 102 |
| 56 | 46 | `p5.tilt` | EQ | pad5 | -12 to 12 dB | 64 |
| 57 | 47 | `p5.filter` | Filter | pad5 | -100 to 100 (LP to HP, 0 = off) | 64 |
| 58 | 48 | `p5.crunch` | Crunch | pad5 | 0 to 100 % | 0 |
| 59 | 49 | `p5.bit` | Bit | pad5 | 0 to 100 % | 0 |
| 60 | 50 | `p6.type` | Drum | pad6 | 8 = Kick, 24 = Snare, 40 = Clap, 56 = Closed hat, 72 = Open hat, 88 = Tom, 104 = Rim, 120 = Perc | 88 |
| 61 | 51 | `p6.model` | Character | pad6 | 16 = Analog, 48 = Digital, 80 = Noise, 112 = Vintage | 16 |
| 62 | 52 | `p6.tune` | Tune | pad6 | -12 to 12 st | 58 |
| 63 | 53 | `p6.decay` | Decay | pad6 | 0 to 100 % | 64 |
| 65 | 54 | `p6.tone` | Tone | pad6 | 0 to 100 % | 64 |
| 66 | 55 | `p6.level` | Level | pad6 | 0 to 100 % | 102 |
| 67 | 56 | `p6.tilt` | EQ | pad6 | -12 to 12 dB | 64 |
| 68 | 57 | `p6.filter` | Filter | pad6 | -100 to 100 (LP to HP, 0 = off) | 64 |
| 69 | 58 | `p6.crunch` | Crunch | pad6 | 0 to 100 % | 0 |
| 70 | 59 | `p6.bit` | Bit | pad6 | 0 to 100 % | 0 |
| 76 | 60 | `p7.type` | Drum | pad7 | 8 = Kick, 24 = Snare, 40 = Clap, 56 = Closed hat, 72 = Open hat, 88 = Tom, 104 = Rim, 120 = Perc | 104 |
| 77 | 61 | `p7.model` | Character | pad7 | 16 = Analog, 48 = Digital, 80 = Noise, 112 = Vintage | 16 |
| 78 | 62 | `p7.tune` | Tune | pad7 | -12 to 12 st | 64 |
| 80 | 63 | `p7.decay` | Decay | pad7 | 0 to 100 % | 64 |
| 81 | 64 | `p7.tone` | Tone | pad7 | 0 to 100 % | 64 |
| 82 | 65 | `p7.level` | Level | pad7 | 0 to 100 % | 102 |
| 83 | 66 | `p7.tilt` | EQ | pad7 | -12 to 12 dB | 64 |
| 84 | 67 | `p7.filter` | Filter | pad7 | -100 to 100 (LP to HP, 0 = off) | 64 |
| 85 | 68 | `p7.crunch` | Crunch | pad7 | 0 to 100 % | 0 |
| 86 | 69 | `p7.bit` | Bit | pad7 | 0 to 100 % | 0 |
| 87 | 70 | `p8.type` | Drum | pad8 | 8 = Kick, 24 = Snare, 40 = Clap, 56 = Closed hat, 72 = Open hat, 88 = Tom, 104 = Rim, 120 = Perc | 120 |
| 88 | 71 | `p8.model` | Character | pad8 | 16 = Analog, 48 = Digital, 80 = Noise, 112 = Vintage | 16 |
| 89 | 72 | `p8.tune` | Tune | pad8 | -12 to 12 st | 64 |
| 90 | 73 | `p8.decay` | Decay | pad8 | 0 to 100 % | 64 |
| 92 | 74 | `p8.tone` | Tone | pad8 | 0 to 100 % | 64 |
| 93 | 75 | `p8.level` | Level | pad8 | 0 to 100 % | 102 |
| 95 | 76 | `p8.tilt` | EQ | pad8 | -12 to 12 dB | 64 |
| 102 | 77 | `p8.filter` | Filter | pad8 | -100 to 100 (LP to HP, 0 = off) | 64 |
| 103 | 78 | `p8.crunch` | Crunch | pad8 | 0 to 100 % | 0 |
| 104 | 79 | `p8.bit` | Bit | pad8 | 0 to 100 % | 0 |
| 105 | 80 | `accent` | Accent | out | 0 to 100 % | 77 |
| 3 | 81 | `lvl` | Level | out | 0 to 100 % | 102 |

### 7. SNAP (`snap`)

68 parameters. 
Presets (Program Change): 0 Midnight snap · 1 Slug trap keys · 2 Spore choir · 3 Moon moss · 4 Rotten stabs · 5 Firefly arp · 6 Glass pitcher · 7 Tine garden · 8 Midnight bells · 9 Carnivore · 10 Dew strings · 11 One finger, late · 12 Moth harp · 13 Rain on the roof · 14 Down the well · 15 Cricket choir · 16 Snail trail

| CC | NRPN | id | Name | Section | Values | Default CC |
|---|---|---|---|---|---|---|
| 2 | 0 | `plant` | Plant | plant | 32 = Flytrap, 96 = Pitcher | 32 |
| 4 | 1 | `wave` | Pitcher wave | plant | 8 = Saw, 24 = Square, 40 = Pulse, 56 = Double, 72 = Half, 88 = Reso saw, 104 = Reso tri, 120 = Reso trap | 8 |
| 8 | 2 | `tone` | Tone | plant | 0 to 100 % | 79 |
| 9 | 3 | `thick` | Thick | plant | 0 to 100 % | 45 |
| 12 | 4 | `sub` | Sub | plant | 0 to 100 % | 38 |
| 13 | 5 | `air` | Air | plant | 0 to 100 % | 0 |
| 14 | 6 | `bite` | Snap | plant | 0 to 100 % | 64 |
| 74 | 7 | `cut` | Cutoff | filter | 80 to 16000 Hz (exp) | 64 |
| 71 | 8 | `res` | Reso | filter | 0 to 100 % | 26 |
| 15 | 9 | `fenv` | Env | filter | 0 to 100 % | 70 |
| 16 | 10 | `fdec` | Env decay | filter | 20 to 4000 ms (exp) | 58 |
| 17 | 11 | `breath` | Breath | filter | 0 to 100 % | 13 |
| 18 | 12 | `brate` | Breath rate | filter | 0.05 to 8 Hz (exp) | 45 |
| 73 | 13 | `atk` | Attack | amp | 1 to 3000 ms (exp) | 17 |
| 75 | 14 | `dec` | Decay | amp | 20 to 5000 ms (exp) | 67 |
| 79 | 15 | `sus` | Sustain | amp | 0 to 100 % | 19 |
| 72 | 16 | `rel` | Release | amp | 20 to 6000 ms (exp) | 58 |
| 19 | 17 | `drift` | Drift | garden | 0 to 100 % | 38 |
| 20 | 18 | `vib` | Vibrato | garden | 0 to 100 % | 13 |
| 21 | 19 | `heat` | Drive | garden | 0 to 100 % | 32 |
| 22 | 20 | `chorus` | Chorus | garden | 16 = Off, 48 = I, 80 = II, 112 = I+II | 48 |
| 23 | 21 | `spores` | Spores | garden | 0 to 100 % | 58 |
| 24 | 22 | `width` | Width | garden | 0 to 100 % | 77 |
| 25 | 23 | `fog` | Tape age | garden | 0 to 100 % | 19 |
| 26 | 24 | `drip` | Echo | echo | 0 to 100 % | 26 |
| 27 | 25 | `dtime` | Echo time | echo | 9 = 1/16, 27 = 1/8 T, 45 = 1/8, 64 = 1/8 ., 82 = 1/4, 100 = 1/4 ., 118 = 1/2 | 64 |
| 28 | 26 | `dfb` | Repeats | echo | 0 to 100 % | 51 |
| 29 | 27 | `bloom` | Bloom | bloom | 0 to 100 % | 19 |
| 30 | 28 | `bring` | Ring | bloom | 300 to 8000 ms (exp) | 77 |
| 31 | 29 | `btune` | Bloom tuning | bloom | 21 = Chord, 64 = Fifths, 106 = Octaves | 21 |
| 33 | 30 | `chord` | Seed jar | chords | 9 = Single, 27 = Major, 45 = Minor, 64 = 7th, 82 = Sus 4, 100 = Add 9, 118 = Minor 7th | 9 |
| 34 | 31 | `voicing` | Voicing | chords | 21 = Close, 64 = Open, 106 = Wide | 21 |
| 35 | 32 | `lead` | Smooth changes | chords | 32 = Off, 96 = On | 96 |
| 36 | 33 | `strum` | Strum | chords | 0 to 100 % | 15 |
| 37 | 34 | `arp` | Arpeggiator | arp | 32 = Off, 96 = On | 32 |
| 39 | 35 | `mode` | Arp path | arp | 16 = Up, 48 = Down, 80 = Random, 112 = Order | 16 |
| 40 | 36 | `rate` | Arp rate | arp | 16 = 1/8, 48 = 1/16, 80 = 1/16 T, 112 = 1/32 | 48 |
| 41 | 37 | `oct` | Arp octaves | arp | 21 = 1, 64 = 2, 106 = 3 | 21 |
| 42 | 38 | `gate` | Arp gate | arp | 0 to 100 % | 64 |
| 43 | 39 | `hold` | Arp hold | arp | 32 = Off, 96 = On | 32 |
| 44 | 40 | `lowcut` | Low cut | out | 20 to 400 Hz (exp) | 73 |
| 3 | 41 | `lvl` | Level | out | 0 to 100 % | 89 |
| 45 | 42 | `well` | Well | well | 0 to 100 % | 0 |
| 46 | 43 | `wsize` | Size | well | 400 to 10000 ms (exp) | 70 |
| 47 | 44 | `wtone` | Brightness | well | 0 to 100 % | 51 |
| 48 | 45 | `wpre` | Depth | well | 2 to 100 ms (exp) | 45 |
| 49 | 46 | `l1w` | LFO 1 shape | lfo1 | 12 = Sine, 38 = Triangle, 64 = Saw, 89 = Square, 115 = Random | 12 |
| 50 | 47 | `l1r` | LFO 1 speed | lfo1 | 0.05 to 20 Hz (exp) | 58 |
| 51 | 48 | `l1y` | LFO 1 tempo | lfo1 | 32 = Hz, 96 = Sync | 32 |
| 52 | 49 | `l1d` | LFO 1 length | lfo1 | 8 = 4 bars, 24 = 2 bars, 40 = 1 bar, 56 = 1/2, 72 = 1/4, 88 = 1/8, 104 = 1/8 T, 120 = 1/16 | 40 |
| 53 | 50 | `l1m` | LFO 1 trigger | lfo1 | 32 = Free run, 96 = Each note | 32 |
| 54 | 51 | `l2w` | LFO 2 shape | lfo2 | 12 = Sine, 38 = Triangle, 64 = Saw, 89 = Square, 115 = Random | 12 |
| 55 | 52 | `l2r` | LFO 2 speed | lfo2 | 0.05 to 20 Hz (exp) | 38 |
| 56 | 53 | `l2y` | LFO 2 tempo | lfo2 | 32 = Hz, 96 = Sync | 32 |
| 57 | 54 | `l2d` | LFO 2 length | lfo2 | 8 = 4 bars, 24 = 2 bars, 40 = 1 bar, 56 = 1/2, 72 = 1/4, 88 = 1/8, 104 = 1/8 T, 120 = 1/16 | 72 |
| 58 | 55 | `l2m` | LFO 2 trigger | lfo2 | 32 = Free run, 96 = Each note | 32 |
| 59 | 56 | `e1A` | ENV 1 attack | env1 | 1 to 5000 ms (exp) | 13 |
| 60 | 57 | `e1D` | ENV 1 decay | env1 | 20 to 8000 ms (exp) | 70 |
| 61 | 58 | `e1S` | ENV 1 sustain | env1 | 0 to 100 % | 0 |
| 62 | 59 | `e1R` | ENV 1 release | env1 | 20 to 8000 ms (exp) | 58 |
| 63 | 60 | `e1m` | ENV 1 trigger | env1 | 32 = Each note, 96 = Free run | 32 |
| 65 | 61 | `e2A` | ENV 2 attack | env2 | 1 to 5000 ms (exp) | 89 |
| 66 | 62 | `e2D` | ENV 2 decay | env2 | 20 to 8000 ms (exp) | 70 |
| 67 | 63 | `e2S` | ENV 2 sustain | env2 | 0 to 100 % | 89 |
| 68 | 64 | `e2R` | ENV 2 release | env2 | 20 to 8000 ms (exp) | 58 |
| 69 | 65 | `e2m` | ENV 2 trigger | env2 | 32 = Each note, 96 = Free run | 32 |
| 70 | 66 | `e1y` | ENV 1 tempo | env1 | 32 = Seconds, 96 = Sync | 32 |
| 76 | 67 | `e2y` | ENV 2 tempo | env2 | 32 = Seconds, 96 = Sync | 32 |

### 8. Vitriol (`vitriol`)

30 parameters. 
Presets (Program Change): 0 Toad juice · 1 Midnight squelch · 2 Rubber belly · 3 Square swamp · 4 Burnt acid · 5 Warehouse, 4 am · 6 Slow tide · 7 Lullaby for a toad · 8 Folded glass · 9 Dry heave · 10 Deep drain · 11 Bubble bath

| CC | NRPN | id | Name | Section | Values | Default CC |
|---|---|---|---|---|---|---|
| 2 | 0 | `wave` | Saw → square | osc | 0 to 100 % | 0 |
| 4 | 1 | `tune` | Tune | osc | -12 to 12 st | 64 |
| 8 | 2 | `sub` | Sub | osc | 0 to 100 % | 0 |
| 74 | 3 | `cut` | Cutoff | filter | 80 to 5000 Hz (exp) | 45 |
| 71 | 4 | `res` | Reso | filter | 0 to 100 % | 89 |
| 9 | 5 | `env` | Env mod | filter | 0 to 100 % | 70 |
| 75 | 6 | `dec` | Decay | filter | 60 to 3000 ms (exp) | 51 |
| 12 | 7 | `track` | Key tracking | filter | 0 to 100 % | 0 |
| 13 | 8 | `acc` | Accent | line | 0 to 100 % | 77 |
| 14 | 9 | `slide` | Slide time | line | 10 to 500 ms (exp) | 59 |
| 15 | 10 | `adec` | Note fade | line | 150 to 8000 ms (exp) | 96 |
| 16 | 11 | `burn` | Drive | burner | 0 to 100 % | 26 |
| 17 | 12 | `kind` | Kind | burner | 21 = Warm, 64 = Fuzz, 106 = Fold | 21 |
| 18 | 13 | `btone` | Tone | burner | 0 to 100 % | 89 |
| 19 | 14 | `echo` | Echo | air | 0 to 100 % | 19 |
| 20 | 15 | `etime` | Echo time | air | 9 = 1/16, 27 = 1/8 T, 45 = 1/8, 64 = 1/8 ., 82 = 1/4, 100 = 1/4 ., 118 = 1/2 | 64 |
| 21 | 16 | `efb` | Repeats | air | 0 to 100 % | 51 |
| 22 | 17 | `duct` | Reverb | air | 0 to 100 % | 10 |
| 23 | 18 | `dsize` | Size | air | 300 to 8000 ms (exp) | 58 |
| 3 | 19 | `lvl` | Level | out | 0 to 100 % | 89 |
| 24 | 20 | `l1w` | LFO 1 shape | lfo1 | 12 = Sine, 38 = Triangle, 64 = Saw, 89 = Square, 115 = Random | 12 |
| 25 | 21 | `l1r` | LFO 1 speed | lfo1 | 0.05 to 20 Hz (exp) | 38 |
| 26 | 22 | `l1y` | LFO 1 tempo | lfo1 | 32 = Hz, 96 = Sync | 96 |
| 27 | 23 | `l1d` | LFO 1 length | lfo1 | 8 = 4 bars, 24 = 2 bars, 40 = 1 bar, 56 = 1/2, 72 = 1/4, 88 = 1/8, 104 = 1/8 T, 120 = 1/16 | 8 |
| 28 | 24 | `l1m` | LFO 1 trigger | lfo1 | 32 = Free run, 96 = Each note | 32 |
| 29 | 25 | `l2w` | LFO 2 shape | lfo2 | 12 = Sine, 38 = Triangle, 64 = Saw, 89 = Square, 115 = Random | 12 |
| 30 | 26 | `l2r` | LFO 2 speed | lfo2 | 0.05 to 20 Hz (exp) | 70 |
| 31 | 27 | `l2y` | LFO 2 tempo | lfo2 | 32 = Hz, 96 = Sync | 32 |
| 33 | 28 | `l2d` | LFO 2 length | lfo2 | 8 = 4 bars, 24 = 2 bars, 40 = 1 bar, 56 = 1/2, 72 = 1/4, 88 = 1/8, 104 = 1/8 T, 120 = 1/16 | 72 |
| 34 | 29 | `l2m` | LFO 2 trigger | lfo2 | 32 = Free run, 96 = Each note | 32 |

### 9. Agate (`agate`)

55 parameters. 
Presets (Program Change): 0 Dusk · 1 Choir · 2 Terminal · 3 Glass bells · 4 Growl · 5 Glacier · 6 Worn tape keys · 7 Sync lead · 8 Rust bass · 9 Radio dust · 10 Half-speed strings · 11 Pebble pluck · 12 Slow gate · 13 Blank page

| CC | NRPN | id | Name | Section | Values | Default CC |
|---|---|---|---|---|---|---|
| 2 | 0 | `on1` | A: on | a | 32 = Off, 96 = On | 96 |
| 4 | 1 | `scan1` | A: scan | a | 0 to 1 % | 58 |
| 8 | 2 | `pit1` | A: pitch | a | -24 to 24 st | 64 |
| 9 | 3 | `wk1` | A: warp kind | a | 16 = Bend, 48 = Fold, 80 = Hard sync, 112 = Crush | 16 |
| 12 | 4 | `wa1` | A: warp | a | 0 to 1 % | 0 |
| 13 | 5 | `vo1` | A: voices | a | 16 = 1, 48 = 3, 80 = 5, 112 = 7 | 48 |
| 14 | 6 | `det1` | A: detune | a | 0 to 1 % | 38 |
| 15 | 7 | `dr1` | A: drift | a | 0 to 1 % | 45 |
| 16 | 8 | `ft1` | A: filter kind | a | 21 = Low-pass, 64 = Band-pass, 106 = High-pass | 21 |
| 74 | 9 | `cut1` | A: cutoff | a | 40 to 20000 Hz (exp) | 77 |
| 71 | 10 | `res1` | A: resonance | a | 0 to 1 % | 13 |
| 17 | 11 | `lev1` | A: level | a | 0 to 1 % | 96 |
| 18 | 12 | `pan1` | A: pan | a | -1 to 1 % | 64 |
| 73 | 13 | `aA` | ADSR A: attack | a | 0.001 to 120 s (exp) | 77 |
| 75 | 14 | `aD` | ADSR A: decay | a | 0.001 to 120 s (exp) | 83 |
| 79 | 15 | `aS` | ADSR A: sustain | a | 0 to 1 % | 102 |
| 72 | 16 | `aR` | ADSR A: release | a | 0.001 to 120 s (exp) | 87 |
| 19 | 17 | `on2` | B: on | b | 32 = Off, 96 = On | 96 |
| 20 | 18 | `scan2` | B: scan | b | 0 to 1 % | 26 |
| 21 | 19 | `pit2` | B: pitch | b | -24 to 24 st | 96 |
| 22 | 20 | `wk2` | B: warp kind | b | 16 = Bend, 48 = Fold, 80 = Hard sync, 112 = Crush | 16 |
| 23 | 21 | `wa2` | B: warp | b | 0 to 1 % | 0 |
| 24 | 22 | `vo2` | B: voices | b | 16 = 1, 48 = 3, 80 = 5, 112 = 7 | 48 |
| 25 | 23 | `det2` | B: detune | b | 0 to 1 % | 38 |
| 26 | 24 | `dr2` | B: drift | b | 0 to 1 % | 45 |
| 27 | 25 | `ft2` | B: filter kind | b | 21 = Low-pass, 64 = Band-pass, 106 = High-pass | 21 |
| 28 | 26 | `cut2` | B: cutoff | b | 40 to 20000 Hz (exp) | 96 |
| 29 | 27 | `res2` | B: resonance | b | 0 to 1 % | 13 |
| 30 | 28 | `lev2` | B: level | b | 0 to 1 % | 64 |
| 31 | 29 | `pan2` | B: pan | b | -1 to 1 % | 64 |
| 33 | 30 | `bA` | ADSR B: attack | b | 0.001 to 120 s (exp) | 87 |
| 34 | 31 | `bD` | ADSR B: decay | b | 0.001 to 120 s (exp) | 90 |
| 35 | 32 | `bS` | ADSR B: sustain | b | 0 to 1 % | 89 |
| 36 | 33 | `bR` | ADSR B: release | b | 0.001 to 120 s (exp) | 93 |
| 37 | 34 | `l1w` | LFO 1 shape | lfo1 | 12 = Sine, 38 = Triangle, 64 = Saw, 89 = Square, 115 = Random | 12 |
| 39 | 35 | `l1r` | LFO 1 speed | lfo1 | 0.005 to 20 Hz (exp) | 31 |
| 40 | 36 | `l1m` | LFO 1 trigger | lfo1 | 32 = Each note, 96 = Free run | 96 |
| 41 | 37 | `l1y` | LFO 1 tempo | lfo1 | 32 = Hz, 96 = Sync | 32 |
| 42 | 38 | `l1d` | LFO 1 length | lfo1 | 8 = 4 bars, 24 = 2 bars, 40 = 1 bar, 56 = 1/2, 72 = 1/4, 88 = 1/8, 104 = 1/8 T, 120 = 1/16 | 40 |
| 43 | 39 | `l2w` | LFO 2 shape | lfo2 | 12 = Sine, 38 = Triangle, 64 = Saw, 89 = Square, 115 = Random | 38 |
| 44 | 40 | `l2r` | LFO 2 speed | lfo2 | 0.005 to 20 Hz (exp) | 22 |
| 45 | 41 | `l2m` | LFO 2 trigger | lfo2 | 32 = Each note, 96 = Free run | 96 |
| 46 | 42 | `l2y` | LFO 2 tempo | lfo2 | 32 = Hz, 96 = Sync | 32 |
| 47 | 43 | `l2d` | LFO 2 length | lfo2 | 8 = 4 bars, 24 = 2 bars, 40 = 1 bar, 56 = 1/2, 72 = 1/4, 88 = 1/8, 104 = 1/8 T, 120 = 1/16 | 40 |
| 48 | 44 | `l3w` | LFO 3 shape | lfo3 | 12 = Sine, 38 = Triangle, 64 = Saw, 89 = Square, 115 = Random | 12 |
| 49 | 45 | `l3r` | LFO 3 speed | lfo3 | 0.005 to 20 Hz (exp) | 38 |
| 50 | 46 | `l3m` | LFO 3 trigger | lfo3 | 32 = Each note, 96 = Free run | 96 |
| 51 | 47 | `l3y` | LFO 3 tempo | lfo3 | 32 = Hz, 96 = Sync | 32 |
| 52 | 48 | `l3d` | LFO 3 length | lfo3 | 8 = 4 bars, 24 = 2 bars, 40 = 1 bar, 56 = 1/2, 72 = 1/4, 88 = 1/8, 104 = 1/8 T, 120 = 1/16 | 40 |
| 53 | 49 | `mA` | MOD ENV: attack | modenv | 0.001 to 120 s (exp) | 68 |
| 54 | 50 | `mD` | MOD ENV: decay | modenv | 0.001 to 120 s (exp) | 83 |
| 55 | 51 | `mS` | MOD ENV: sustain | modenv | 0 to 1 % | 51 |
| 56 | 52 | `mR` | MOD ENV: release | modenv | 0.001 to 120 s (exp) | 75 |
| 57 | 53 | `mm` | MOD ENV trigger | modenv | 32 = Each note, 96 = Free run | 32 |
| 58 | 54 | `my` | MOD ENV tempo | modenv | 32 = Seconds, 96 = Sync | 32 |

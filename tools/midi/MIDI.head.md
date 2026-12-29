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

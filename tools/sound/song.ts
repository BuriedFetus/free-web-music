// The test song: every instrument, played the way a person would in the studio, in three sections so problems
// show up as instruments join. A major, I–vi–IV–V (A, F♯m, D, E), 100 BPM, 4/4, one chord a bar.
//   bars 1–8   Flint + VA_BEER (Stout bass) + Garnet (strummed): the trio that got muddy / clippy (2026-12-15)
//   bars 9–16  + Opal (pad) + Quartz (melody)
//   bars 17–24 + Basalt (arpeggio) + Geode (the demo tape, stabs)
export const BPM = 100;
export const BARS = 24;

export interface Note { bar: number; beat: number; len: number; note: number; vel: number }
export interface Part {
  /** The track's name in the report. */
  name: string;
  device: 'basalt' | 'flint' | 'garnet' | 'opal' | 'quartz' | 'geode' | 'vabeer' | 'snap' | 'vitriol' | 'agate';
  /** The factory preset, by name (Flint: the kit). */
  preset: string;
  notes: Note[];
}

const PROG = ['A', 'F#m', 'D', 'E'] as const;
const chordOf = (bar: number) => PROG[(bar - 1) % 4];

/** Strummed guitar voicings, low string to high (MIDI). */
const GUITAR: Record<string, number[]> = {
  A: [45, 52, 57, 61, 64],
  'F#m': [42, 49, 54, 57, 61, 66],
  D: [50, 57, 62, 66],
  E: [40, 47, 52, 56, 59, 64],
};
/** Bass roots (VA_BEER plays them; Stout's glass takes them an octave down). */
const ROOT: Record<string, number> = { A: 45, 'F#m': 42, D: 50, E: 40 };
const PAD: Record<string, number[]> = { A: [57, 61, 64], 'F#m': [57, 61, 66], D: [57, 62, 66], E: [56, 59, 64] };
const ARP: Record<string, number[]> = { A: [57, 61, 64, 69], 'F#m': [54, 57, 61, 66], D: [50, 54, 57, 62], E: [52, 56, 59, 64] };
/** Geode's demo tape is an A major chord at note 60: A, D and E bars transpose it (F♯m bars rest). */
const TAPE: Record<string, number | null> = { A: 60, 'F#m': null, D: 65, E: 67 };
/** Quartz's tune, one bar per line, four bars round (beat, length, note). */
const TUNE: [number, number, number][][] = [
  [[0, 1, 76], [1, 0.5, 73], [1.5, 0.5, 71], [2, 1.5, 69], [3.5, 0.5, 71]],
  [[0, 1, 73], [1, 1, 69], [2, 2, 66]],
  [[0, 1, 74], [1, 0.5, 73], [1.5, 0.5, 71], [2, 1.5, 69], [3.5, 0.5, 66]],
  [[0, 1, 68], [1, 1, 71], [2, 2, 76]],
];

function range(a: number, b: number) {
  return Array.from({ length: b - a + 1 }, (_, i) => a + i);
}

function drums(): Note[] {
  const out: Note[] = [];
  for (const bar of range(1, BARS)) {
    const fill = bar % 8 === 0;
    for (const b of [0, 2]) out.push({ bar, beat: b, len: 0.25, note: 36, vel: 0.9 }); // kick
    if (bar % 2 === 0) out.push({ bar, beat: 2.5, len: 0.25, note: 36, vel: 0.7 });
    for (const b of [1, 3]) out.push({ bar, beat: b, len: 0.25, note: 37, vel: 0.85 }); // snare
    for (let e = 0; e < 8; e++) if (!(e === 7 && !fill)) out.push({ bar, beat: e / 2, len: 0.25, note: 39, vel: e % 2 ? 0.5 : 0.7 }); // closed hat
    out.push(fill ? { bar, beat: 3.5, len: 0.25, note: 41, vel: 0.8 } : { bar, beat: 3.5, len: 0.5, note: 40, vel: 0.6 }); // open hat / tom
  }
  return out;
}

function bass(): Note[] {
  const out: Note[] = [];
  for (const bar of range(1, BARS)) {
    const r = ROOT[chordOf(bar)];
    for (const [b, l, d] of [[0, 0.75, 0], [1, 0.4, 0], [1.5, 0.4, 0], [2, 0.75, 0], [3, 0.4, 12], [3.5, 0.4, 0]] as const)
      out.push({ bar, beat: b, len: l, note: r + d, vel: 0.85 });
  }
  return out;
}

function guitar(): Note[] {
  const out: Note[] = [];
  for (const bar of range(1, BARS)) {
    const v = GUITAR[chordOf(bar)];
    for (const [b, up] of [[0, false], [1.5, true], [2, false], [3, false], [3.5, true]] as const) {
      const strings = up ? [...v].reverse().slice(0, 4) : v;
      strings.forEach((n, i) => out.push({ bar, beat: b + i * 0.02, len: up ? 0.45 : 0.9, note: n, vel: up ? 0.6 : 0.8 })); // 12 ms a string
    }
  }
  return out;
}

const parts: Part[] = [
  { name: 'Drums', device: 'flint', preset: 'Basement', notes: drums() },
  { name: 'Bass', device: 'vabeer', preset: 'Stout bass', notes: bass() },
  { name: 'Guitar', device: 'garnet', preset: 'Clean Electric', notes: guitar() },
  {
    name: 'Pad', device: 'opal', preset: 'Warm Pad',
    notes: range(9, BARS).flatMap((bar) => PAD[chordOf(bar)].map((note) => ({ bar, beat: 0, len: 3.9, note, vel: 0.7 }))),
  },
  {
    name: 'Keys', device: 'quartz', preset: 'Tine Keys',
    notes: range(9, BARS).flatMap((bar) => TUNE[(bar - 9) % 4].map(([beat, len, note]) => ({ bar, beat, len, note, vel: 0.75 }))),
  },
  {
    name: 'Arp', device: 'basalt', preset: 'Acid Rock',
    notes: range(17, BARS).flatMap((bar) => range(0, 15).map((s) => ({ bar, beat: s / 4, len: 0.2, note: ARP[chordOf(bar)][s % 4], vel: s % 4 === 0 ? 0.85 : 0.65 }))),
  },
  {
    name: 'Tape', device: 'geode', preset: 'Cosy Room',
    notes: range(17, BARS).flatMap((bar) => {
      const n = TAPE[chordOf(bar)];
      return n == null ? [] : [{ bar, beat: 0, len: 1.5, note: n, vel: 0.8 }, { bar, beat: 2.5, len: 1, note: n, vel: 0.65 }];
    }),
  },
];

export const SONG = parts;

/** The clips to render: the whole song, the trio alone (bars 1–8), and every part alone over the whole song. */
export const CLIPS: { id: string; title: string; parts: string[]; bars: [number, number] }[] = [
  { id: 'song', title: 'The whole song (all seven)', parts: parts.map((p) => p.name), bars: [1, BARS] },
  { id: 'trio', title: 'Trio: Garnet + Flint + VA_BEER Stout', parts: ['Drums', 'Bass', 'Guitar'], bars: [1, 8] },
  ...parts.map((p) => ({ id: 'solo-' + p.name.toLowerCase(), title: p.name + ' alone (' + p.device + ', ' + p.preset + ')', parts: [p.name], bars: [1, BARS] as [number, number] })),
];

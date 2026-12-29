// The acid line: a pattern's notes seen as test tubes, one per step, and what a click on a tube does to those notes.
// The notes are the pattern's own (Piano roll, Song arrangement); nothing is kept here.
import type { Note } from '../../model/project';
import { inKey, type SongKey } from '../../model/scales';
import type { PatternHost } from '../basalt/Basalt';

/** A plain note is let go halfway through its step; an accent is a velocity the engine takes as one (ACCENT_VEL). */
export const GATE = 0.5, PLAIN = 0.8, ACCENT = 1, ACCENT_FROM = 0.93;
/** How far a sliding note reaches into the next one. */
const REACH = 0.25;
export const LOW = 24, HIGH = 60;

export interface Tube {
  /** The note that starts here (the last one, if several do: the voice plays one). */
  id: string | null;
  /** The pitch that sounds here: this step's note, or one still held from before. */
  m: number | null;
  held: boolean;
  accent: boolean;
  /** Open to the next step: it slides into its note, or is held through an empty one. */
  pipe: boolean;
}
type Entry = [string, Note];
const end = (n: Note) => n.s + n.l;
const startAt = (notes: Entry[], i: number) => notes.filter(([, n]) => Math.floor(n.s) === i).sort((a, b) => b[1].s - a[1].s)[0];
/** The note heard at step i. */
function at(notes: Entry[], i: number): Entry | undefined {
  return startAt(notes, i) ?? notes.filter(([, n]) => n.s < i && end(n) > i + REACH + 0.02).sort((a, b) => b[1].s - a[1].s)[0];
}
/** The note heard at step i goes on into the next step: into its note, or far enough to be held there. */
const goesOn = (notes: Entry[], n: Note, i: number, len: number) => end(n) > i + 1.02 && (end(n) > i + 1 + REACH + 0.02 || !!startAt(notes, (i + 1) % len));
export function tubesOf(notes: Entry[], len: number): Tube[] {
  return Array.from({ length: len }, (_, i) => {
    const here = startAt(notes, i), n = here ?? at(notes, i);
    return { id: here?.[0] ?? null, m: n ? n[1].m : null, held: !here && !!n, accent: !!here && here[1].v >= ACCENT_FROM, pipe: !!n && goesOn(notes, n[1], i, len) };
  });
}

type P = Pick<PatternHost, 'notes' | 'add' | 'update' | 'remove'>;
/** Fill an empty tube. */
export const pour = (p: P, i: number, m: number) => p.add({ s: i, l: GATE, m, v: PLAIN });
/** Empty a tube; what slid into it stops where it would. */
export function empty(p: P, i: number) {
  for (const [id, n] of p.notes) if (Math.floor(n.s) === i) p.remove(id);
  for (const [id, n] of p.notes) if (n.s < i && end(n) > i && end(n) <= i + REACH + 0.02) p.update(id, { l: Math.max(GATE, i - n.s - (1 - GATE)) });
}
export function flipAccent(p: P, i: number) {
  const n = startAt(p.notes, i);
  if (n) p.update(n[0], { v: n[1].v >= ACCENT_FROM ? PLAIN : ACCENT });
}
/** Open or shut the pipe from step i to the next. */
export function flipPipe(p: P, i: number, len: number) {
  const n = at(p.notes, i);
  if (!n) return;
  const [id, { s }] = n;
  if (goesOn(p.notes, n[1], i, len)) p.update(id, { l: i + GATE - s });
  else p.update(id, { l: i + 1 + (startAt(p.notes, (i + 1) % len) ? REACH : 1) - s });
}

/** A new line in the song's key: mostly the root, jumps of an octave, a few scale notes, accents and slides. */
export function shake(len: number, key: SongKey, rnd: () => number = Math.random): Note[] {
  const root = 31 + ((((key.root - 31) % 12) + 12) % 12); // G1 to F♯2: where a bassline lives
  const k = key.scale === 'chromatic' ? { root: key.root, scale: 'minor' } : key; // no key set: it still picks notes that fit together
  const near = Array.from({ length: 13 }, (_, i) => root + i).filter((m) => inKey(m, k));
  // four or so pitches make a riff, not sixteen
  const few = [root, root, root, root + 12, ...Array.from({ length: 3 }, () => near[Math.floor(rnd() * near.length)])];
  const bar = Array.from({ length: 16 }, (_, i) => (i === 0 || rnd() < 0.78 ? { m: few[Math.floor(rnd() * few.length)] - (rnd() < 0.08 ? 12 : 0), accent: rnd() < 0.3, slide: rnd() < 0.28 } : null));
  bar[0]!.m = root;
  const out: Note[] = [];
  for (let s = 0; s < len; s++) {
    const n = bar[s % 16], next = bar[(s + 1) % 16];
    if (n) out.push({ s, l: n.slide && next ? 1 + REACH : GATE, m: Math.max(LOW, n.m), v: n.accent ? ACCENT : PLAIN });
  }
  return out;
}

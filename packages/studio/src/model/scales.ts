// Song key: a root (0 = C … 11 = B) and a scale. Used by the piano roll to highlight or fold rows.
export const NOTE_NAMES = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'] as const;

/** Semitone steps from the root. 'chromatic' means "no key": every row is in. */
export const SCALES: Record<string, { label: string; short: string; steps: number[] }> = {
  chromatic: { label: 'No key (chromatic)', short: '–', steps: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11] },
  major: { label: 'Major', short: 'maj', steps: [0, 2, 4, 5, 7, 9, 11] },
  minor: { label: 'Minor', short: 'min', steps: [0, 2, 3, 5, 7, 8, 10] },
  harmonic: { label: 'Harmonic minor', short: 'h.min', steps: [0, 2, 3, 5, 7, 8, 11] },
  melodic: { label: 'Melodic minor', short: 'm.min', steps: [0, 2, 3, 5, 7, 9, 11] },
  dorian: { label: 'Dorian', short: 'dor', steps: [0, 2, 3, 5, 7, 9, 10] },
  phrygian: { label: 'Phrygian', short: 'phr', steps: [0, 1, 3, 5, 7, 8, 10] },
  lydian: { label: 'Lydian', short: 'lyd', steps: [0, 2, 4, 6, 7, 9, 11] },
  mixolydian: { label: 'Mixolydian', short: 'mix', steps: [0, 2, 4, 5, 7, 9, 10] },
  majpent: { label: 'Major pentatonic', short: 'M.pent', steps: [0, 2, 4, 7, 9] },
  minpent: { label: 'Minor pentatonic', short: 'm.pent', steps: [0, 3, 5, 7, 10] },
  blues: { label: 'Blues', short: 'blues', steps: [0, 3, 5, 6, 7, 10] },
};

export interface SongKey {
  root: number;
  scale: string;
}
export const DEFAULT_KEY: SongKey = { root: 0, scale: 'chromatic' };

export function inKey(m: number, k: SongKey): boolean {
  const steps = (SCALES[k.scale] ?? SCALES.chromatic).steps;
  return steps.includes((((m - k.root) % 12) + 12) % 12);
}
export const isRoot = (m: number, k: SongKey) => k.scale !== 'chromatic' && (((m - k.root) % 12) + 12) % 12 === 0;
export const keyLabel = (k: SongKey) => (k.scale === 'chromatic' ? 'No key' : `${NOTE_NAMES[k.root]} ${SCALES[k.scale]?.label ?? k.scale}`);

/** Computer keys when the song has a key: the home row walks up the scale from the root (A = root), the
 *  row above plays the same notes an octave up. Every key is a note of the scale: no wrong notes. */
export const SCALE_ROW = ['a', 's', 'd', 'f', 'g', 'h', 'j', 'k', 'l', ';'];
export const SCALE_ROW_UP = ['q', 'w', 'e', 'r', 't', 'y', 'u', 'i', 'o', 'p'];

/** The note for scale step `d` (0 = the root at or just above `base`). */
export function scaleStep(base: number, d: number, k: SongKey): number {
  const steps = (SCALES[k.scale] ?? SCALES.major).steps;
  const r0 = base + ((((k.root - base) % 12) + 12) % 12);
  return r0 + steps[d % steps.length] + 12 * Math.floor(d / steps.length);
}

/** The nearest note of the key (a tie goes up). Without a key, the note itself. */
export function snapToKey(m: number, k: SongKey): number {
  if (k.scale === 'chromatic' || inKey(m, k)) return m;
  for (let d = 1; d < 12; d++) {
    if (inKey(m + d, k)) return m + d;
    if (inKey(m - d, k)) return m - d;
  }
  return m;
}

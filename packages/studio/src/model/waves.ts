// Drawn waves: the layers of a wavetable instrument (Agate) as the song keeps them. A layer is a short text: the name of
// a built-in wave ("Saw", "soft 3"), made here by formula, or `~` and a hand-drawn cycle (512 points, 16 bits, base64).
// So a song file stays small, and an instrument that nobody drew on costs nothing.

/** Points of one cycle, as the engine takes them (dsp/wavetable.rs). */
export const WAVE_N = 1024;
export const MAX_LAYERS = 8;
/** Points kept of a drawn cycle. */
const KEPT = 512;
const TAU = Math.PI * 2;
export type Wave = Float32Array;

const cycle = (f: (p: number) => number): Wave => Float32Array.from({ length: WAVE_N }, (_, i) => f(i / WAVE_N));
const level = (w: Wave): Wave => {
  const m = w.reduce((a, v) => Math.max(a, Math.abs(v)), 0) || 1;
  return w.map((v) => (v / m) * 0.9);
};
const sines = (amps: number[], ph = 0) => cycle((p) => amps.reduce((s, a, k) => (a ? s + a * Math.sin(TAU * (k + 1) * p + ph * k * k) : s), 0));
const harm = (n: number, f: (h: number) => number) => Array.from({ length: n }, (_, k) => f(k + 1));
/** A sung vowel: harmonics of a 130 Hz voice, loud near its formants [Hz, width, amount]. */
const vowel = (fs: [number, number, number][]) => level(sines(harm(40, (h) => (fs.reduce((s, [f, w, a]) => s + a * Math.exp(-(((h * 130 - f) / w) ** 2)), 0) + 0.02) / Math.sqrt(h)), 0.13));
const pulse = (d: number) => level(cycle((p) => (p < d ? 1 : -d / (1 - d))));
const fm = (ratio: number, index: number) => level(cycle((p) => Math.sin(TAU * p + index * Math.sin(ratio * TAU * p))));

const MADE: Record<string, () => Wave> = {
  Sine: () => sines([0.9]),
  Triangle: () => level(sines(harm(31, (h) => (h % 2 ? (h % 4 === 1 ? 1 : -1) / h ** 2 : 0)))),
  Saw: () => level(sines(harm(200, (h) => 1 / h))),
  Square: () => level(sines(harm(199, (h) => (h % 2 ? 1 / h : 0)))),
  Pulse: () => pulse(0.12),
  Organ: () => level(sines([1, 0.8, 0.5, 0.5, 0, 0.3, 0, 0.35])),
  Voice: () => vowel([[750, 160, 1], [1200, 160, 0.6], [2600, 260, 0.3]]),
  // the same for everyone: a little generator of its own, never Math.random
  Noise: () => {
    let s = 7, v = 0;
    return level(cycle((p) => {
      if ((p * 64) % 1 < 1 / 16) v = ((s = (s * 16807) % 2147483647) / 2147483647) * 2 - 1;
      return v;
    }));
  },
  'soft 1': () => MADE.Sine(),
  'soft 2': () => MADE.Triangle(),
  'soft 3': () => {
    const a = MADE.Triangle(), b = MADE.Saw();
    return level(a.map((v, i) => (v + b[i]) / 2));
  },
  'soft 4': () => level(sines(harm(24, (h) => 1 / h ** 1.3))),
  'soft 5': () => level(sines(harm(24, (h) => (h % 2 ? 1 : 0.15) / h))),
  'glass 1': () => MADE.Sine(),
  'glass 2': () => level(sines([1, 0, 0, 0.6])),
  'glass 3': () => level(sines([1, 0, 0.2, 0, 0, 0, 0.6])),
  'glass 4': () => level(sines([1, 0.3, 0, 0, 0, 0, 0, 0, 0, 0.5, 0, 0, 0.3])),
  'glass 5': () => level(sines([1, 0, 0.5, 0, 0.2, 0, 0, 0, 0.4, 0, 0, 0, 0, 0, 0, 0.35])),
  'growl 1': () => MADE.Saw(),
  'growl 2': () => fm(1, 3),
  'growl 3': () => fm(2, 5),
  'growl 4': () => level(cycle((p) => Math.sin(5 * Math.sin(TAU * p)))),
  'growl 5': () => MADE.Square(),
  'vowel a': () => vowel([[730, 130, 1], [1090, 140, 0.6], [2440, 240, 0.3]]),
  'vowel e': () => vowel([[530, 110, 1], [1840, 180, 0.5], [2480, 240, 0.3]]),
  'vowel i': () => vowel([[270, 90, 1], [2290, 220, 0.4], [3010, 260, 0.3]]),
  'vowel o': () => vowel([[570, 110, 1], [840, 120, 0.7], [2410, 240, 0.15]]),
  'vowel u': () => vowel([[300, 90, 1], [870, 120, 0.4], [2240, 240, 0.1]]),
};
[0.5, 0.38, 0.26, 0.16, 0.09, 0.05].forEach((d, i) => { MADE[`pulse ${i + 1}`] = () => pulse(d); });

/** The shapes a person can start a layer from. */
export const SHAPES = ['Sine', 'Triangle', 'Saw', 'Square', 'Pulse', 'Organ', 'Voice', 'Noise'] as const;

const cache = new Map<string, Wave>();
/** A layer's cycle, -1..1. Shared: never write into it (copy it to draw). An unknown or broken text is a sine. */
export function decodeWave(text: string): Wave {
  let w = cache.get(text);
  if (w) return w;
  w = text[0] === '~' ? unpack(text) : (MADE[text] ?? MADE.Sine)();
  if (cache.size > 400) cache.clear();
  cache.set(text, w);
  return w;
}
function unpack(text: string): Wave {
  try {
    const s = atob(text.slice(1));
    if (s.length !== KEPT * 2) return decodeWave('Sine');
    const at = (i: number) => {
      const v = s.charCodeAt((i % KEPT) * 2) | (s.charCodeAt((i % KEPT) * 2 + 1) << 8);
      return (v > 32767 ? v - 65536 : v) / 32767;
    };
    return cycle((p) => {
      const x = p * KEPT, i = Math.floor(x), t = x - i, a = at(i);
      return a + (at(i + 1) - a) * t;
    });
  } catch {
    return decodeWave('Sine');
  }
}
/** A drawn cycle as text. */
export function encodeWave(w: ArrayLike<number>): string {
  let s = '~';
  let bytes = '';
  for (let i = 0; i < KEPT; i++) {
    const v = Math.round(Math.max(-1, Math.min(1, w[Math.floor((i * w.length) / KEPT)] || 0)) * 32767) & 0xffff;
    bytes += String.fromCharCode(v & 255, v >> 8);
  }
  s += btoa(bytes);
  return s;
}

/** The waves of a sound: for each of its tables ('A', 'B'), its layers in order. */
export type Waves = Readonly<Record<string, readonly string[]>>;
const good = (t: unknown): t is string => typeof t === 'string' && t.length < 1500;
/** Only what this instrument has, with one to eight layers each; anything missing from `base` (the manifest's). */
export function cleanWaves(base: Waves | undefined, w: Waves | undefined | null): Waves | undefined {
  if (!base) return undefined;
  return Object.fromEntries(Object.keys(base).map((k) => {
    const l = Array.isArray(w?.[k]) ? w![k].filter(good).slice(0, MAX_LAYERS) : [];
    return [k, l.length ? l : base[k]];
  }));
}
export const sameWaves = (a: Waves | undefined, b: Waves | undefined) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

/** How the shared song holds them: flat keys ('A.n' how many, 'A.0'… each layer), so two people drawing on two layers never undo each other. */
export function wavesToFlat(w: Waves): [string, string | number][] {
  return Object.entries(w).flatMap(([k, l]) => [[k + '.n', l.length] as [string, number], ...l.map((t, i) => [`${k}.${i}`, t] as [string, string])]);
}
export function wavesFromFlat(base: Waves | undefined, get: (k: string) => unknown): Waves | undefined {
  if (!base) return undefined;
  return cleanWaves(base, Object.fromEntries(Object.keys(base).map((k) => {
    const n = Math.max(0, Math.min(MAX_LAYERS, Number(get(k + '.n')) || 0));
    return [k, Array.from({ length: n }, (_, i) => get(`${k}.${i}`)).map((t) => (good(t) ? t : 'Sine'))];
  })));
}

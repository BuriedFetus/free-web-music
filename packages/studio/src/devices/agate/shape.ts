// What Agate's face knows about its waves and curves, without a canvas: the same maths as the engine
// (packages/engine/src/devices/agate.rs), so a picture is what you hear.
import { WAVE_N as N, type Wave } from '../../model/waves';

export const TAU = Math.PI * 2;
export const clamp = (x: number, a = 0, b = 1) => Math.max(a, Math.min(b, x));
export const at = (w: Wave, p: number) => w[Math.min(N - 1, Math.floor(p * N))];
/** The wave at a place between the layers. */
export function morph(layers: readonly Wave[], scan: number): (p: number) => number {
  const x = clamp(scan) * (layers.length - 1), a = Math.floor(x), b = Math.min(layers.length - 1, a + 1), t = x - a, A = layers[a], B = layers[b];
  return (p) => at(A, p) + (at(B, p) - at(A, p)) * t;
}
/** kind 0 bend, 1 fold, 2 sync, 3 crush; `a` how much. */
export function warp(w: (p: number) => number, p: number, kind: number, a: number): number {
  if (a < 0.005) return w(p);
  if (kind === 0) {
    const q = 0.5 + 0.46 * a;
    p = p < q ? (0.5 * p) / q : 0.5 + (0.5 * (p - q)) / (1 - q);
  } else if (kind === 2) return w((p * (1 + 3 * a)) % 1) * (1 - a * Math.max(0, (p - 0.8) * 5));
  const v = w(p);
  if (kind === 1) return Math.sin(v * (1 + 5 * a) * 1.57);
  const steps = 2 ** (6 - 6.6 * a);
  return kind === 3 ? Math.round(v * steps) / steps : v;
}
/** An LFO's shape: 0 sine, 1 triangle, 2 saw, 3 square, 4 random. */
export function lfo(shape: number, p: number): number {
  const f = p - Math.floor(p);
  return shape === 1 ? 1 - 4 * Math.abs(f - 0.5) : shape === 2 ? 1 - 2 * f : shape === 3 ? (f < 0.5 ? 1 : -1) : shape === 4 ? Math.sin(Math.floor(p) * 78.233 + 1) : Math.sin(TAU * p);
}
/** A filter's curve in dB over 20 Hz … 20 kHz (0..1). kind 0 low-pass, 1 band-pass, 2 high-pass. */
export function curve(kind: number, cut: number, res: number): (x: number) => number {
  const fc = 40 * 500 ** cut, k = 1.9 - 1.78 * res;
  return (x) => {
    const r = (20 * 1000 ** x) / fc, d = Math.sqrt((1 - r * r) ** 2 + (k * r) ** 2);
    return 20 * Math.log10((kind === 0 ? 1 : kind === 1 ? k * r : r * r) / d + 1e-6);
  };
}

// ---- drawing on a wave ----
/** A straight line from one point to the next (x 0..1, y -1..1), written into `w`. */
export function lay(w: Wave, x0: number, y0: number, x1: number, y1: number) {
  let a = Math.round(clamp(x0) * (N - 1)), b = Math.round(clamp(x1) * (N - 1)), s = y0, t = y1;
  if (a > b) [a, b, s, t] = [b, a, t, s];
  for (let i = a; i <= b; i++) w[i] = clamp(b === a ? y1 : s + ((t - s) * (i - a)) / (b - a), -1, 1);
}
export function smooth(w: Wave): Wave {
  const k = 14;
  return w.map((_, i) => {
    let s = 0;
    for (let j = -k; j <= k; j++) s += w[(i + j + N) % N];
    return s / (2 * k + 1);
  });
}
/** The harmonics shown as bars. */
export const BARS = 32;
const part = (w: Wave, k: number): [number, number] => {
  let re = 0, im = 0;
  for (let i = 0; i < N; i++) {
    const t = (TAU * ((k * i) % N)) / N;
    re += w[i] * Math.cos(t);
    im += w[i] * Math.sin(t);
  }
  return [(re * 2) / N, (im * 2) / N];
};
/** Bar heights, 0..1 over 54 dB. */
export const barsOf = (w: Wave) => Array.from({ length: BARS }, (_, i) => clamp(1 + (20 * Math.log10(Math.hypot(...part(w, i + 1)) + 1e-9)) / 54));
/** One harmonic (1…) to a height of 0..1; its phase stays. */
export function setBar(w: Wave, k: number, height: number): Wave {
  const [re, im] = part(w, k), old = Math.hypot(re, im), to = height < 0.02 ? 0 : 10 ** (((height - 1) * 54) / 20);
  const [c, s] = old > 1e-4 ? [re / old, im / old] : [0, 1];
  const out = w.map((v, i) => {
    const t = (TAU * ((k * i) % N)) / N;
    return v + (to - old) * (c * Math.cos(t) + s * Math.sin(t));
  });
  const top = out.reduce((m, v) => Math.max(m, Math.abs(v)), 1);
  return top > 1 ? out.map((v) => v / top) : out;
}

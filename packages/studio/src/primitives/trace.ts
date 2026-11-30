// Safe building block: a wave drawn in a window can't leave it (docs/INSTRUMENT-CONTRACT.md, G6 / N8).
// Used by the Scope view and the instruments' small scopes. The bound holds twice over:
//  1. the gain never exceeds the gain that fits the loudest sample in view (zoom out at once, ease only zooming in);
//  2. every point is clamped to the window anyway, so no future caller can draw outside it.
// 2026-11-29 the Scope eased the gain both ways (`gain += (target - gain) * 0.15`), so after a loud onset the wave
// stayed too big for several frames and ran out of its window (docs/LESSONS.md).

/** Latest rising zero crossing that leaves `win` samples after it (searched up to `back` samples back), so the wave stands still. */
export function trigger(b: ArrayLike<number>, win: number, back: number): number {
  const n = b.length;
  const start = n - win - 1;
  for (let i = start; i > Math.max(1, start - back); i--) if (b[i - 1] <= 0 && b[i] > 0) return i;
  return Math.max(0, start);
}

/** Loudest |sample| in b[st, st + win). */
export function peak(b: ArrayLike<number>, st: number, win: number): number {
  let pk = 0;
  const end = Math.min(b.length, st + win);
  for (let i = Math.max(0, st); i < end; i++) {
    const a = Math.abs(b[i]);
    if (a > pk) pk = a;
  }
  return pk;
}

export interface TraceFit {
  /** Window height in px. */
  h: number;
  /** Empty px kept above and below the wave. */
  margin: number;
  /** Quietest peak still zoomed to fill the window (so silence isn't blown up into noise). */
  floor: number;
  /** 0 = jump to the fitting gain every frame; 0.15 = ease in by 15 % a frame. Only ever eases IN. */
  ease?: number;
}

/** The gain that fits `pk` in the window. */
export function fitGain(pk: number, f: TraceFit): number {
  return Math.max(0, f.h / 2 - f.margin) / (pk > f.floor ? pk : f.floor); // NaN / silence → the floor
}

/** Next frame's gain: never above the fitting gain (louder = smaller at once), eases up when it gets quieter. */
export function nextGain(prev: number | null, pk: number, f: TraceFit): number {
  const target = fitGain(pk, f);
  if (prev == null || !(prev > 0) || !f.ease) return target;
  return Math.min(target, prev + (target - prev) * f.ease);
}

/** A sample's y in the window, always inside [margin, h − margin]. */
export function traceY(v: number, gain: number, f: TraceFit): number {
  const top = Math.min(f.margin, f.h / 2), bottom = f.h - top;
  const y = f.h / 2 - v * gain;
  return y > bottom ? bottom : y >= top ? y : top; // NaN → top: still inside
}

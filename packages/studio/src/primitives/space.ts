// Safe building block: the pointer in an element's own pixels (docs/INSTRUMENT-CONTRACT.md, G7 / N3).
// The studio scales instruments to fit their panel (studio/Fit.tsx), so a box can be drawn at 980 px wide and shown
// at 490 or 1960. clientX / getBoundingClientRect are SCREEN pixels; canvases, hit tests and geometry are in the
// element's OWN pixels. Mixing the two made drags miss at any scale but ×1 (Geode's room, the Fader, 2026-11-29).
// Every face reads the pointer through here, never clientX itself.

export interface PointerXY {
  clientX: number;
  clientY: number;
}

export interface Space {
  /** Pointer x / y in the element's own pixels (0 = its inner left / top edge). Not clamped: a drag may leave the box. */
  x(e: PointerXY): number;
  y(e: PointerXY): number;
  /** Pointer as a fraction of the inner box, clamped to 0…1. */
  fx(e: PointerXY): number;
  fy(e: PointerXY): number;
  /** The inner box in own pixels. */
  w: number;
  h: number;
  /** On-screen scale (screen px per own px): 1 unscaled, 0.5 in a small panel, 2 on a big monitor. */
  k: number;
}

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);

/** Measure once at the start of a gesture (the box doesn't move under a drag) and map every event of it. */
export function pointerSpace(el: HTMLElement): Space {
  const r = el.getBoundingClientRect();
  // offsetWidth = the border box in own pixels; r.width = the same box on screen. Their ratio is the scale.
  const kx = el.offsetWidth ? r.width / el.offsetWidth : 1;
  const ky = el.offsetHeight ? r.height / el.offsetHeight : kx;
  const w = el.clientWidth || el.offsetWidth || r.width / (kx || 1);
  const h = el.clientHeight || el.offsetHeight || r.height / (ky || 1);
  const x = (e: PointerXY) => (e.clientX - r.left) / (kx || 1) - el.clientLeft;
  const y = (e: PointerXY) => (e.clientY - r.top) / (ky || 1) - el.clientTop;
  return { x, y, fx: (e) => clamp01(w ? x(e) / w : 0), fy: (e) => clamp01(h ? y(e) / h : 0), w, h, k: kx };
}

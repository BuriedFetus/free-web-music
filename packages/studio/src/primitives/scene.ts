// A moving picture on a canvas (an instrument's face), smooth on a small computer: contract G11 / N10, docs/LESSONS.md.
// It owns the drawing loop, so an instrument only says how one picture looks:
// - the processor draws on a hidden sheet and the graphics chip shows it as one picture. A Raspberry Pi's chip is slow at
//   many small lines and at every shadowBlur, and fast at showing a picture (2026-12-29: VA_BEER 12 → 30 a second);
// - `still`: what does not move is kept as a picture until its values change;
// - the scene gets at most about 45% of the page's time. Past that it shows fewer pictures, so knobs and clicks never wait.

import { createTube, toFace, toGlass } from './tube';

export interface SceneOptions {
  /** The scene's own width; its pixels are the canvas's at any size (contract G1). A function when it follows the panel. */
  width: number | (() => number);
  /** Draw one picture. Move things by the time that passed (`now`, ms), never by a step per picture: the rate changes. */
  draw(g: CanvasRenderingContext2D, now: number): void;
  /** True for a picture on show only (the manual): twice a second is enough. */
  calm?(): boolean;
  /** Show it on a cathode ray tube (./tube.ts), with this much glow. The pointer then goes through `toFace`. */
  tube?(): number;
}
export interface Scene {
  /** Screen pixels per scene pixel, now. */
  scale(): number;
  /**
   * Something that rarely moves. Drawn as always while its `key` changes, then kept as a picture until it changes again.
   * `key` holds every value `paint` uses, colours included. `x, y, w, h`: all it can touch, without its glow.
   * With `alpha` it is always kept, and shown that strongly.
   */
  still(name: string, key: string, x: number, y: number, w: number, h: number, paint: (g: CanvasRenderingContext2D) => void, alpha?: number): void;
  /** A place on screen (0..1 of the canvas) ↔ the same place in the picture: the same, unless it is on a curved tube. */
  toFace(u: number, v: number): [number, number];
  toGlass(u: number, v: number): [number, number];
  destroy(): void;
}

/** Room for a glow around a kept picture. Glows are in screen pixels, whatever the scale. */
const GLOW = 18;
const SHARE = 0.45;
/** Show every how many-th screen frame, when one picture costs `cost` ms? `now`: what it is (it changes back late, so it does not flicker). */
export function paceOf(cost: number, now: number): number {
  const need = cost / SHARE / 16.7;
  return need > now || need < now - 1.1 ? Math.max(1, Math.min(4, Math.ceil(need))) : now;
}

export function createScene(cv: HTMLCanvasElement, o: SceneOptions): Scene {
  const tube = o.tube ? createTube(cv) : null;
  const out = tube ? null : cv.getContext('2d');
  const sheet = document.createElement('canvas');
  const main = (tube || out) && sheet.getContext('2d', { willReadFrequently: true }); // null in jsdom: nothing is drawn
  const kept = new Map<string, { key: string; pic: HTMLCanvasElement | null; ok: boolean }>();
  let wide = typeof o.width === 'number' ? o.width : 1;
  const scale = () => sheet.width / wide;
  let shown = false, raf = 0, last = -Infinity, cost = 0, every = 1, turn = 0, count = 0;

  /** The canvas's own resolution follows its size on screen (drawing only: the layout stays in scene pixels). */
  const size = () => {
    const r = cv.getBoundingClientRect(), d = devicePixelRatio || 1;
    if (!(shown = r.width > 0 && r.height > 0)) return; // hidden (its panel is at full size elsewhere): keep its size, draw nothing
    if (typeof o.width === 'function') wide = o.width();
    const w = Math.max(1, Math.round(r.width * d)), h = Math.max(1, Math.round(r.height * d));
    if (cv.width !== w || cv.height !== h) {
      cv.width = sheet.width = w;
      cv.height = sheet.height = h;
    }
  };
  const loop = (now: number) => {
    raf = requestAnimationFrame(loop);
    const calm = !!o.calm?.();
    if (calm ? now - last < 500 : ++turn % every) return;
    last = now;
    if (!main) return;
    const t = performance.now();
    if (calm || count++ % 8 === 0) size(); // (reads the page's layout)
    if (!shown) return;
    main.setTransform(scale(), 0, 0, scale(), 0, 0);
    o.draw(main, now);
    if (tube) tube.show(sheet, o.tube!());
    else out!.drawImage(sheet, 0, 0);
    cost += (Math.min(performance.now() - t, 60) - cost) * 0.1;
    every = paceOf(cost, every);
  };
  raf = requestAnimationFrame(loop);

  const flat = (u: number, v: number): [number, number] => [u, v];
  return {
    scale,
    toFace: tube ? toFace : flat,
    toGlass: tube ? toGlass : flat,
    still(name, key, x, y, w, h, paint, alpha = 1) {
      if (!main) return;
      const k = scale(), id = `${key}|${sheet.width}`;
      let p = kept.get(name);
      if (!p) kept.set(name, (p = { key: '', pic: null, ok: false }));
      if (p.key !== id) {
        p.key = id;
        p.ok = false;
        if (alpha === 1) return paint(main); // it may be moving: keep it only when the next picture has it unchanged
      }
      const dx = Math.max(0, Math.floor(x * k - GLOW)), dy = Math.max(0, Math.floor(y * k - GLOW));
      const pic = (p.pic ??= document.createElement('canvas'));
      if (!p.ok) {
        pic.width = Math.max(1, Math.min(sheet.width, Math.ceil((x + w) * k + GLOW)) - dx);
        pic.height = Math.max(1, Math.min(sheet.height, Math.ceil((y + h) * k + GLOW)) - dy);
        const g = pic.getContext('2d', { willReadFrequently: true })!;
        g.setTransform(k, 0, 0, k, -dx, -dy);
        paint(g);
        p.ok = true;
      }
      main.save();
      main.setTransform(1, 0, 0, 1, 0, 0);
      main.shadowBlur = 0;
      main.globalAlpha = alpha;
      main.drawImage(pic, dx, dy);
      main.restore();
    },
    destroy: () => cancelAnimationFrame(raf),
  };
}

/** Fingers can't point without touching: what a click opens is then marked all the time (contract P10). */
export const noHover = () => typeof matchMedia === 'function' && matchMedia('(hover: none)').matches;

/**
 * The mark of a thing in a drawn face that opens more when clicked: ⋯ in a pill (contract P10, UI rule 9). Show it on the
 * thing under the pointer, and faintly on all of them when `noHover()`. Keep it inside the thing's own hit area.
 * `scale`: the scene's, so it is still readable in a small panel. Colours are CSS colours from the face's tokens.
 */
export function moreDots(g: CanvasRenderingContext2D, x: number, y: number, scale: number, ink: string, paper: string, alpha = 1): void {
  const k = Math.max(1, Math.min(1.8, 0.75 / (scale || 1)));
  g.save();
  g.globalAlpha = alpha;
  g.shadowBlur = 0;
  g.beginPath();
  g.roundRect(x - 18 * k, y - 10 * k, 36 * k, 20 * k, 10 * k);
  g.fillStyle = paper;
  g.fill();
  g.strokeStyle = ink;
  g.lineWidth = 1.5 * k;
  g.stroke();
  g.beginPath();
  for (const d of [-9, 0, 9]) { g.moveTo(x + (d + 2.4) * k, y); g.arc(x + d * k, y, 2.4 * k, 0, 7); }
  g.fillStyle = ink;
  g.fill();
  g.restore();
}

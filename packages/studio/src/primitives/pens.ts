// The pens of a neon-line face (SNAP's greenhouse, Vitriol's laboratory): colours from the face's tokens, lines that glow
// by a wide faint stroke under the thin one (no shadowBlur: contract N10), soft pools of light, words, kept pictures.
import type { Scene } from './scene';

export type RGB = [number, number, number];
export interface Box { x: number; y: number; w: number; h: number }
export const TAU = Math.PI * 2;
export const clamp = (x: number, a = 0, b = 1) => Math.max(a, Math.min(b, x));

// A font that arrives late: the kept words are painted again (document.fonts.check says yes before it knows the font at all).
let arrived = 0;
if (typeof document !== 'undefined') document.fonts?.addEventListener?.('loadingdone', () => arrived++);
let ruler: CanvasRenderingContext2D | null | undefined;

export interface PensOptions<T extends string> {
  /** The element whose tokens are read (a skin or a look can change them at any time). */
  root(): HTMLElement;
  /** Tokens are `<prefix><name>`, e.g. `--dev-snap-` + `moon`. */
  prefix: string;
  tokens: readonly T[];
  scene(): Scene;
  /** The token of the words' font (default: --fwm-font-ui). */
  font?: string;
  /** How wide that font's letters are (parts of their size). A wider one in its place is drawn smaller, so words still fit. */
  letter?: number;
  /** The picture being drawn changed (a kept picture has its own): draw on this one from now on. */
  pen(g: CanvasRenderingContext2D): void;
}
export function createPens<T extends string>(o: PensOptions<T>) {
  const C = {} as Record<T, RGB>;
  let font = 'sans-serif', glowDial = 1, look = '', narrow = 1, readAt = -Infinity, seen = -1;
  let g = null as unknown as CanvasRenderingContext2D;
  const on = (to: CanvasRenderingContext2D) => { g = to; o.pen(to); };
  const css = (c: RGB, a = 1) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;
  const pens = {
    C, css, on,
    glow: () => glowDial,
    font: () => font,
    /** Before every picture: reads the look again once a second, and at once when a font has arrived (a resting face draws only twice a second, so don't count pictures). */
    freshPal() {
      const now = performance.now();
      if (now - readAt < 1000 && seen === arrived) return;
      readAt = now;
      seen = arrived;
      pens.readPal();
    },
    /** Read the colours again (now and then: a look may have changed). */
    readPal() {
      const el = o.root(), probe = document.createElement('span');
      probe.style.display = 'none';
      el.appendChild(probe);
      for (const k of o.tokens) {
        probe.style.color = '';
        probe.style.color = `var(${o.prefix}${k})`;
        const m = getComputedStyle(probe).color.match(/[\d.]+/g);
        C[k] = m && m.length >= 3 ? [+m[0], +m[1], +m[2]] : [128, 128, 128];
      }
      probe.remove();
      const cs = getComputedStyle(el), dial = parseFloat(cs.getPropertyValue('--fwm-glow'));
      font = cs.getPropertyValue(o.font ?? '--fwm-font-ui').trim() || 'sans-serif';
      glowDial = Number.isFinite(dial) ? Math.min(1.5, dial) : 1;
      look = JSON.stringify(C) + font + glowDial + arrived;
      if (o.letter && (ruler ??= document.createElement('canvas').getContext('2d'))) {
        ruler.font = `500 100px ${font}`;
        narrow = Math.min(1, (o.letter * 1000) / (ruler.measureText('Free run 0').width || 1));
      }
    },
    /** Stroke what `path` traces: a wide faint line under a thin one. */
    neon(c: RGB, thin: number, glow: number, a: number, path: () => void) {
      const w = thin * Math.max(1.15, Math.min(2, 0.85 / (o.scene().scale() || 1))); // about a screen pixel in a small panel too
      g.beginPath();
      path();
      if (glow * glowDial > 0.5) {
        g.strokeStyle = css(c, a * 0.22);
        g.lineWidth = w + glow * 0.75 * glowDial;
        g.stroke();
      }
      g.strokeStyle = css(c, a);
      g.lineWidth = w;
      g.stroke();
    },
    fill(c: RGB, a: number, path: () => void) {
      g.beginPath();
      path();
      g.fillStyle = css(c, a);
      g.fill();
    },
    poly: (...pts: [number, number][]) => pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))),
    oval(x: number, y: number, rx: number, ry = rx, rot = 0, a0 = 0, a1 = TAU) {
      g.moveTo(x + rx * Math.cos(a0) * Math.cos(rot) - ry * Math.sin(a0) * Math.sin(rot), y + rx * Math.cos(a0) * Math.sin(rot) + ry * Math.sin(a0) * Math.cos(rot));
      g.ellipse(x, y, rx, ry, rot, a0, a1);
    },
    /** A soft pool of light. */
    pool(c: RGB, a: number, x: number, y: number, r: number) {
      if (a * glowDial < 0.01) return;
      const gr = g.createRadialGradient(x, y, 0, x, y, r);
      gr.addColorStop(0, css(c, a * Math.min(1, glowDial)));
      gr.addColorStop(1, css(c, 0));
      g.fillStyle = gr;
      g.fillRect(x - r, y - r, 2 * r, 2 * r);
    },
    word(t: string, x: number, y: number, c: RGB, size = 15, align: CanvasTextAlign = 'center') {
      g.fillStyle = css(c);
      g.font = `500 ${size * narrow}px ${font}`;
      g.textAlign = align;
      g.fillText(t, x, y);
    },
    /** Kept as a picture while `key` is the same. With `alpha`: painted once and shown that strongly (soft light, whose gradients are dear to repaint). */
    still: (name: string, key: (string | number)[], b: Box, paint: () => void, alpha?: number) =>
      o.scene().still(name, [look, ...key].map((v) => (typeof v === 'number' ? v.toFixed(3) : v)).join('|'), b.x, b.y, b.w, b.h, (pic) => {
        const was = g;
        on(pic);
        try { paint(); } finally { on(was); }
      }, alpha == null ? undefined : Math.min(0.999, alpha)),
  };
  return pens;
}

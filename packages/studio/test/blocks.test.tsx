// Safe building blocks (docs/INSTRUMENT-CONTRACT.md G6, G7; issue #31). Each test is the guarantee itself,
// not a picture of today's markup: "no point of the wave outside its window", "the pointer lands where it is drawn,
// at ×0.5, ×1 and ×2".
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { Engine } from '@fwm/engine';
import { Fader, Scope, fitGain, nextGain, peak, pointerSpace, traceY, trigger, type TraceFit } from '../src';

afterEach(cleanup);
const SCALES = [0.5, 1, 2];

describe('trace: a wave stays inside its window (G6, N8)', () => {
  const N = 4096;
  const sine = (amp: number, period = 97) => Float32Array.from({ length: N }, (_, i) => amp * Math.sin((2 * Math.PI * i) / period));

  for (const h of [40, 120, 400]) {
    it(`quiet → loud → quiet, h = ${h}: every point inside [margin, h − margin], without the clamp`, () => {
      const fit: TraceFit = { h, margin: 8, floor: 0.02, ease: 0.15 };
      const frames = [...Array(30).fill(0.01), ...Array(5).fill(1), ...Array(30).fill(0.05), 0.9, ...Array(20).fill(0.001)];
      let gain: number | null = null;
      for (const amp of frames) {
        const b = sine(amp);
        const win = 960;
        const st = trigger(b, win, 1200);
        gain = nextGain(gain, peak(b, st, win), fit);
        for (let i = st; i < st + win; i++) {
          const raw = h / 2 - b[i] * gain; // the unclamped position: the gain alone must keep it inside
          expect(raw).toBeGreaterThanOrEqual(fit.margin - 1e-9);
          expect(raw).toBeLessThanOrEqual(h - fit.margin + 1e-9);
          const y = traceY(b[i], gain, fit);
          expect(y).toBeGreaterThanOrEqual(fit.margin);
          expect(y).toBeLessThanOrEqual(h - fit.margin);
        }
      }
    });
  }

  it('the old rule (ease both ways) did leave the window: the test above would catch it', () => {
    const fit: TraceFit = { h: 120, margin: 8, floor: 0.02 };
    let gain = fitGain(0.01, fit);
    gain += (fitGain(1, fit) - gain) * 0.15; // one frame after a loud onset
    expect(60 - 1 * gain).toBeLessThan(fit.margin);
  });

  it('gets bigger again slowly when it gets quieter, never above the fitting gain', () => {
    const fit: TraceFit = { h: 120, margin: 8, floor: 0.02, ease: 0.15 };
    const loud = nextGain(null, 1, fit);
    const next = nextGain(loud, 0.1, fit);
    expect(next).toBeGreaterThan(loud);
    expect(next).toBeLessThan(fitGain(0.1, fit));
  });

  it('traceY clamps anything, even a wild gain', () => {
    const fit: TraceFit = { h: 50, margin: 5, floor: 0.3 };
    expect(traceY(1, 1e9, fit)).toBe(5);
    expect(traceY(-1, 1e9, fit)).toBe(45);
    expect(traceY(Number.NaN, 1, fit)).toBe(5);
    expect(Number.isFinite(nextGain(null, Number.NaN, fit))).toBe(true);
  });

  it('trigger leaves a full window after it', () => {
    const b = sine(1);
    for (const win of [200, 960, 1200]) expect(trigger(b, win, 1200) + win).toBeLessThanOrEqual(N);
  });
});

/** Make `el` look like a box of w × h own pixels (with a border) drawn at scale k, its top-left at (left, top) on screen. */
function scaled(el: HTMLElement, w: number, h: number, k: number, left = 30, top = 70, border = 2) {
  const def = (p: string, v: number) => Object.defineProperty(el, p, { configurable: true, get: () => v });
  def('offsetWidth', w + 2 * border);
  def('offsetHeight', h + 2 * border);
  def('clientWidth', w);
  def('clientHeight', h);
  def('clientLeft', border);
  def('clientTop', border);
  el.getBoundingClientRect = () => {
    const W = (w + 2 * border) * k, H = (h + 2 * border) * k;
    return { left: left, top: top, width: W, height: H, right: left + W, bottom: top + H, x: left, y: top, toJSON: () => ({}) } as DOMRect;
  };
  return { at: (x: number, y: number) => ({ clientX: left + (x + border) * k, clientY: top + (y + border) * k }) };
}

describe('pointerSpace: the pointer in own pixels at any scale (G7, N3)', () => {
  for (const k of SCALES) {
    it(`×${k}: screen → own pixels and fractions`, () => {
      const el = document.createElement('div');
      const box = scaled(el, 400, 200, k);
      const sp = pointerSpace(el);
      expect(sp.k).toBeCloseTo(k);
      expect(sp.w).toBe(400);
      for (const [x, y] of [[0, 0], [123, 45], [400, 200], [-20, 250]]) {
        const e = box.at(x, y);
        expect(sp.x(e)).toBeCloseTo(x);
        expect(sp.y(e)).toBeCloseTo(y);
      }
      expect(sp.fx(box.at(100, 0))).toBeCloseTo(0.25);
      expect(sp.fx(box.at(-50, 0))).toBe(0); // fractions are clamped
      expect(sp.fy(box.at(0, 999))).toBe(1);
    });
  }
});

describe('Fader: lands where you click, at any scale (G6, G7)', () => {
  for (const k of SCALES) {
    it(`×${k}`, () => {
      let got = -1;
      render(<Fader value={0.5} onChange={(v) => (got = v)} label="Vol" />);
      const track = screen.getByRole('slider', { name: 'Vol' });
      // the default fader: a 110 px track, a 20 px cap with 4 px margins (Fader.tsx)
      const box = scaled(track, 24, 110, k, 10, 10, 0);
      track.setPointerCapture = () => {};
      for (const v of [0, 0.25, 0.5, 0.9, 1]) {
        const y = 4 + (1 - v) * (110 - 20 - 8) + 10; // where the cap's centre is drawn for v
        fireEvent.pointerDown(track, { pointerId: 1, ...box.at(12, y) });
        expect(got).toBeCloseTo(v, 5);
      }
    });
  }
});

describe("an instrument's little scope shows its own sound, not the master", () => {
  it('watches its slot, draws only that slot, and stops watching when it closes', () => {
    const ys: number[] = [];
    const ctx = new Proxy({} as Record<string, unknown>, {
      get: (t, k) => (k === 'lineTo' ? (_: number, y: number) => ys.push(y) : k in t ? t[k as string] : () => {}),
      set: (t, k, v) => ((t[k as string] = v), true),
    });
    const frames: FrameRequestCallback[] = [];
    const spies = [
      vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(ctx as never),
      vi.spyOn(HTMLCanvasElement.prototype, 'clientWidth', 'get').mockReturnValue(200),
      vi.spyOn(HTMLCanvasElement.prototype, 'clientHeight', 'get').mockReturnValue(60),
      vi.spyOn(window, 'requestAnimationFrame').mockImplementation((f) => frames.push(f)),
    ];
    const sine = Float32Array.from({ length: 2048 }, (_, i) => 0.8 * Math.sin(i / 20));
    const stop = vi.fn();
    const watchOwn = vi.fn(() => stop);
    const engine = { context: { sampleRate: 48000 }, last: { scope: sine, own: { slot: 3, wave: new Float32Array(2048) } }, watchOwn };
    const swing = () => { ys.length = 0; frames.pop()!(0); return ys.length ? Math.max(...ys) - Math.min(...ys) : 0; };
    try {
      const { unmount } = render(<Scope engine={engine as unknown as Engine} slot={3} note={null} />);
      expect(watchOwn).toHaveBeenCalledWith(3);
      expect(swing()).toBe(0); // the master is loud, this instrument is silent
      engine.last.own = { slot: 1, wave: sine };
      expect(swing()).toBe(0); // someone else's
      engine.last.own = { slot: 3, wave: sine };
      expect(swing()).toBeGreaterThan(20);
      unmount();
      expect(stop).toHaveBeenCalledTimes(1);
    } finally {
      spies.forEach((x) => x.mockRestore());
    }
  });
});

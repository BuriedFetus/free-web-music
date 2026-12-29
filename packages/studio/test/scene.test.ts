import { afterEach, describe, expect, it, vi } from 'vitest';
import { createScene, LIBRARY, paceOf, type Scene } from '../src';

/** Every instrument's code: { '../src/devices/opal/Opal.tsx': '…' }. */
const CODE = (import.meta as unknown as { glob(p: string, o: object): Record<string, string> }).glob('../src/devices/*/**/*.{ts,tsx}', { query: '?raw', import: 'default', eager: true });
/** Not moved to createScene yet. Take a name out when it is; never add one. */
const OLD: string[] = [];
const ownLoop = (code: string) => /\b(requestAnimationFrame|setInterval)\s*\(/.test(code.replace(/\/\/.*|\/\*[\s\S]*?\*\//g, ''));

describe('contract N10: an instrument has no drawing loop of its own (docs/INSTRUMENT-CONTRACT.md)', () => {
  const ids = [...new Set(Object.keys(CODE).map((f) => f.split('/')[3]))];
  it('looks at every instrument', () => expect(ids).toEqual(expect.arrayContaining(LIBRARY.filter((d) => d.available).map((d) => d.id))));
  it.each(ids)('N10 %s', (id) => {
    const loops = Object.keys(CODE).filter((f) => f.split('/')[3] === id && ownLoop(CODE[f]));
    if (OLD.includes(id)) expect(loops.length, `${id} is clean now: take it out of OLD`).toBeGreaterThan(0);
    else expect(loops, 'use createScene (primitives/scene.ts)').toEqual([]);
  });
  it('catches a planted loop, not a comment about one', () => {
    expect(ownLoop('const go = () => { requestAnimationFrame(go); }')).toBe(true);
    expect(ownLoop('// requestAnimationFrame( is the core\'s\nx();')).toBe(false);
  });
});

describe('createScene (G11)', () => {
  afterEach(() => vi.unstubAllGlobals());
  /** A canvas without a real picture: it writes down what is drawn on it. */
  function rig(ms = 0) {
    let tick: (t: number) => void = () => {};
    let clock = 0;
    vi.stubGlobal('requestAnimationFrame', (f: (t: number) => void) => ((tick = f), 1));
    vi.stubGlobal('cancelAnimationFrame', () => (tick = () => {}));
    vi.spyOn(performance, 'now').mockImplementation(() => clock);
    const shown = { n: 0 };
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function (this: HTMLCanvasElement) {
      return { canvas: this, setTransform() {}, save() {}, restore() {}, drawImage: () => void (this === cv && shown.n++) } as never;
    });
    const cv = document.createElement('canvas');
    cv.getBoundingClientRect = () => ({ width: 800, height: 450 }) as DOMRect;
    const run = (draw: () => void, frames: number, calm = false) => {
      const s = createScene(cv, { width: 1600, calm: () => calm, draw: () => { draw(); clock += ms; } });
      for (let i = 0; i < frames; i++) tick(i * 16.7);
      return s;
    };
    return { cv, shown, run, go: (frames: number) => { for (let i = 0; i < frames; i++) tick(i * 16.7); } };
  }
  afterEach(() => vi.restoreAllMocks());

  it('what stands still is painted twice (once to see that it rests, once to keep it), then again only when it changes', () => {
    const r = rig();
    let key = 'a', painted = 0, n = 0;
    const s: Scene = r.run(() => {
      if (++n === 30) key = 'b';
      s.still('room', key, 0, 0, 100, 100, () => void painted++);
    }, 0);
    r.go(60);
    expect([r.cv.width, s.scale()]).toEqual([800, 0.5]);
    expect(painted).toBe(4);
    s.destroy();
  });
  it('a cheap picture is shown on every frame, a dear one less often, one on show twice a second', () => {
    const count = (ms: number, calm = false) => {
      const r = rig(ms);
      r.run(() => {}, 240, calm).destroy();
      vi.restoreAllMocks();
      return r.shown.n;
    };
    expect(count(2)).toBe(240);
    expect(count(12)).toBeLessThan(150);
    expect(count(40)).toBeLessThan(90);
    expect(count(2, true)).toBeLessThanOrEqual(9);
  });
  it('the pace never flickers between two rates, and never stops', () => {
    expect(paceOf(12, 1)).toBe(2);
    expect(paceOf(7, 2)).toBe(2); // could be 1, but only just: it stays
    expect(paceOf(3, 2)).toBe(1);
    expect(paceOf(500, 1)).toBe(4);
  });
});

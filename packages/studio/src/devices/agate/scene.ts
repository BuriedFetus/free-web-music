// Agate's face: one drawn screen (docs/AGATE.md). Wavetable A on the left, B on the right, the mixer between them, what
// moves by itself along the bottom. Everything on it is a picture you drag; a click on a ⋯ opens the few choices.
// The numbers that move come from the engine (values, meters, envelopes, scopes); the pictures use its maths (./shape.ts).
import { createPens, type Box } from '../../primitives/pens';
import { createScene, moreDots, noHover, type Scene } from '../../primitives/scene';
import { pointerSpace } from '../../primitives/space';
import { decodeWave, encodeWave, MAX_LAYERS, WAVE_N, type Wave } from '../../model/waves';
import { BARS, barsOf, clamp, curve, lay, lfo, morph, setBar, smooth, TAU, warp } from './shape';

export const W = 1200;
export const H = 675;
export type Src = 'e1' | 'e2' | 'e3' | 'l1' | 'l2' | 'l3';
export const SOURCES: Record<Src, string> = { e1: 'ADSR A', e2: 'ADSR B', e3: 'MOD ENV', l1: 'LFO 1', l2: 'LFO 2', l3: 'LFO 3' };
export type Menu = { what: 'warp' | 'filter' | 'shapes'; o: 0 | 1 };
/** `viz` (devices/agate.rs): 4 peaks, 3 envelopes, their stages, 3 LFO phases, then the scopes A, B and C. */
const VZ = { peak: 0, env: 4, stage: 7, lfo: 10, scope: 13 }, PIC = 160;

export interface FaceIO {
  root(): HTMLElement;
  base(id: string): number;
  live(id: string): number;
  text(id: string): string;
  set(id: string, v: number): void;
  touch(id: string | null): void;
  /** The last option of a choice (how many lengths an LFO has). */
  last(id: string): number;
  initial(id: string): number;
  layers(o: 0 | 1): readonly string[];
  setWave(o: 0 | 1, layer: number, wave: string): void;
  setLayers(o: 0 | 1, waves: readonly string[]): void;
  /** Heard while it is being drawn; the song gets the finished line. */
  hearWave(o: 0 | 1, layer: number, w: Wave): void;
  links(): { src: Src; id: string; depth: number }[];
  canLink(src: Src, id: string): boolean;
  link(src: Src, id: string): void;
  setDepth(i: number, d: number): void;
  unlink(i: number): void;
  name(id: string): string;
  open(m: Menu | null, at: { x: number; y: number }): void;
  viz(): Float32Array | number[] | null;
  wake(): void;
  calm(): boolean;
  tip(t: { title: string; more: string; box: Box } | null): void;
}
export interface Face {
  spots: Record<string, { x: number; y: number }>;
  hint(): string | null;
  /** Where a place of the face is on the curved glass (both in face pixels). */
  onGlass(x: number, y: number): { x: number; y: number };
  /** The layer being drawn on, and a new wave for it (the shapes menu). */
  selected(o: 0 | 1): number;
  destroy(): void;
}

const INKS = ['case', 'bg', 'edge', 'ink', 'a', 'a2', 'b', 'b2', 'live', 'lfo1', 'lfo2', 'lfo3', 'env3', 'btn', 'btnink'] as const;
type Ink = (typeof INKS)[number];
const SRC_INK: Record<Src, Ink> = { e1: 'a', e2: 'b', e3: 'env3', l1: 'lfo1', l2: 'lfo2', l3: 'lfo3' };
type Tool = 'pen' | 'line' | 'harm' | 'shapes' | 'smooth' | 'copy' | 'del';
const TOOLS: [Tool, string][] = [['pen', 'Draw freely'], ['line', 'Draw a straight line'], ['harm', 'Its harmonics: drag the bars'], ['shapes', 'Start from a shape'], ['smooth', 'Smooth it'], ['copy', 'Duplicate this layer'], ['del', 'Remove this layer']];
const PICS: [k: string, name: string][] = [['pit', 'Pitch'], ['wa', 'Warp'], ['vo', 'Voices'], ['det', 'Detune'], ['dr', 'Drift']];

interface Hit extends Box {
  id: string;
  /** Which wavetable, and which one of many (a layer, a tool, a link, an LFO). */
  o?: 0 | 1;
  v?: number;
  title: string;
  more: string;
  cursor?: string;
  /** What a dropped source moves here. */
  to?: string;
  opens?: boolean;
}

// ---- where things are ----
/** The band along the top that the studio's badge may cover: only A | B (in the middle) and the options (right) are in it. */
export const STRIP = 50;
const M = 10, GAP = 6, TOP = STRIP, MAIN = 464, SIDE = 505, MIDX = M + SIDE + GAP + 4, MIDW = W - 2 * MIDX;
const ROW = { land: [0, 150], draw: [156, 118], pics: [280, 60], low: [346, 118] } as const;
const sideX = (o: 0 | 1) => (o ? W - M - SIDE : M);
const row = (o: 0 | 1, r: keyof typeof ROW, x: number, w: number): Box => ({ x: sideX(o) + x, y: TOP + ROW[r][0], w, h: ROW[r][1] });
const NARROW = 58, TOOLW = 72;
const layerBox = (o: 0 | 1) => row(o, 'land', o ? SIDE - NARROW : 0, NARROW);
const landBox = (o: 0 | 1) => row(o, 'land', o ? 0 : NARROW + GAP, SIDE - NARROW - GAP);
const toolBox = (o: 0 | 1) => row(o, 'draw', o ? SIDE - TOOLW : 0, TOOLW);
const drawBox = (o: 0 | 1) => row(o, 'draw', o ? 0 : TOOLW + GAP, SIDE - TOOLW - GAP);
const picBox = (o: 0 | 1, i: number) => { const w = (SIDE - 4 * GAP) / 5; return row(o, 'pics', i * (w + GAP), w); };
const filterBox = (o: 0 | 1) => row(o, 'low', 0, 164);
const envBox = (o: 0 | 1) => row(o, 'low', 170, 195);
const scopeBox = (o: 0 | 1) => row(o, 'low', 371, SIDE - 371);
const MIX: Box = { x: MIDX, y: TOP, w: MIDW, h: ROW.low[0] - GAP };
const SCOPEC: Box = { x: MIDX, y: TOP + ROW.low[0], w: MIDW, h: ROW.low[1] };
const abBox = (o: 0 | 1): Box => ({ x: MIDX + o * (MIDW / 2 + 3), y: 9, w: MIDW / 2 - 3, h: 34 });
const MODY = TOP + MAIN + 9, MODW = (W - 2 * M - 24) / 4, modX = (i: number) => M + i * (MODW + 8), MODH = H - MODY - M;
const modPic = (i: number): Box => ({ x: modX(i), y: MODY + 32, w: MODW, h: MODH - 64 });
const inside = (b: Box, p: { x: number; y: number }) => p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h;

/** An envelope's points: each part as wide as its time on the 1 ms … 2 min scale. */
const EX = { A: 0.3, D: 0.27, hold: 0.11, R: 0.28 };
type Part = 'A' | 'D' | 'R';
const points = (b: Box, a: number, d: number, s: number, r: number) => {
  const x0 = b.x + b.w * 0.03, top = b.y + b.h * 0.2, bot = b.y + b.h * 0.9, xa = x0 + a * EX.A * b.w, xd = xa + 6 + d * EX.D * b.w, xs = xd + EX.hold * b.w, xr = xs + 6 + r * EX.R * b.w;
  return { x0, top, bot, xa, xd, xs, xr, ys: bot - s * (bot - top) };
};
// the mixer: a lane each; the fader stands in its live meter, the pan under it
const PANH = 40, lane = (o: number) => MIX.x + (o + 0.5) * (MIX.w / 2), FTOP = MIX.y + 34, FBOT = MIX.y + MIX.h - PANH - 14, faderY = (v: number) => FBOT - v * (FBOT - FTOP), PANY = MIX.y + MIX.h - 20, PANW = MIX.w * 0.18;
const geo = (b: Box, t: number) => ({ x: b.x + b.w * (0.04 + 0.16 * t), w: b.w * (0.8 - 0.1 * t), y: b.y + b.h * (0.83 - 0.64 * t), a: b.h * (0.13 - 0.03 * t) });
const wander = (x: number) => Math.sin(x * 5.1 + 1.4) * 0.5 + Math.sin(x * 11.7 + 3.2) * 0.32 + Math.sin(x * 23 + 1.4) * 0.18;

export function createFace(cv: HTMLCanvasElement, io: FaceIO): Face {
  let g = null as unknown as CanvasRenderingContext2D;
  const pens = createPens<Ink>({ root: () => io.root(), prefix: '--dev-agate-', tokens: INKS, font: '--fwm-font-screen', letter: 0.41, scene: () => scene, pen: (to) => { g = to; } });
  const { C, css, neon, fill, still } = pens;
  // the terminal's letters are small for their size
  const word = (t: string, x: number, y: number, c: Parameters<typeof pens.word>[3], size = 15) => pens.word(t, x, y + size * 0.05, c, size * 1.36);
  /** A key on the tube: lit = filled with light, else its outline. */
  const keyBox = (b: Box, lit: boolean, ink: readonly number[], r = 6) => {
    fill(ink as never, lit ? 0.86 : 0.1, () => g.roundRect(b.x + 0.75, b.y + 0.75, b.w - 1.5, b.h - 1.5, r));
    if (!lit) { g.strokeStyle = css(ink as never, 0.5); g.lineWidth = 1.2; g.stroke(); }
  };
  const spots: Face['spots'] = {};
  let hits: Hit[] = [], ptr: { x: number; y: number } | null = null, hinted: string | null = null, said: { x: number; y: number; t: string } | null = null;
  const sel: [number, number] = [0, 0];
  let tool: 'pen' | 'line' = 'pen';
  const bars: [boolean, boolean] = [false, false];
  /** The layer being drawn, before the song has it. */
  let draft: { o: 0 | 1; i: number; w: Wave; sent: number } | null = null;
  let line: { x0: number; y0: number; x: number; y: number } | null = null;
  const pk = [0, 0, 0, 0], size = [0.1, 0.1, 0.1];
  let viz: Float32Array | number[] | null = null, ticks = 0;

  const id = (k: string, o: 0 | 1) => k + (o + 1);
  const eid = (i: number, k: 'A' | 'D' | 'S' | 'R') => 'abm'[i] + k;
  const mix2 = (o: 0 | 1, t: number) => { const a = C[o ? 'b' : 'a'], b = C[o ? 'b2' : 'a2']; return a.map((v, i) => Math.round(v + (b[i] - v) * t)) as [number, number, number]; };
  // the layers, decoded once per change (their texts are long: compared only when the store says something changed)
  const seenWaves = [0, 1].map(() => ({ from: null as readonly string[] | null, text: '', n: 0, w: [] as Wave[] }));
  const known = (o: 0 | 1) => {
    const l = io.layers(o), k = seenWaves[o];
    if (k.from !== l) {
      const text = l.join('~');
      if (text !== k.text) { k.text = text; k.n++; k.w = l.map(decodeWave); }
      k.from = l;
    }
    return k;
  };
  const waves = (o: 0 | 1): Wave[] => (draft?.o === o ? known(o).w.map((w, i) => (i === draft!.i ? draft!.w : w)) : known(o).w);
  const waveKey = (o: 0 | 1) => known(o).n + (draft?.o === o ? '#' + draft.sent : '');
  const pick = (o: 0 | 1) => (sel[o] = clamp(sel[o], 0, io.layers(o).length - 1));
  const inkOf = (o: 0 | 1, i: number) => mix2(o, i / Math.max(1, io.layers(o).length - 1));
  const on = (o: 0 | 1) => io.base(id('on', o)) > 0.5;
  const sync = (i: number) => io.base(i === 3 ? 'my' : `l${i + 1}y`) > 0.5;
  const each = (i: number) => io.base(i === 3 ? 'mm' : `l${i + 1}m`) < 0.5;

  const hit = (h: Hit) => { hits.push(h); spots[h.id + (h.o ?? '') + (h.v ?? '')] = { x: h.x + h.w / 2, y: h.y + h.h / 2 }; };
  const plot = (b: Box, n: number, f: (t: number) => number) => { for (let i = 0; i <= n; i++) { const x = b.x + (b.w * i) / n, y = f(i / n); if (i) g.lineTo(x, y); else g.moveTo(x, y); } };
  const screen = (b: Box, r = 8) => { fill(C.bg, 1, () => g.roundRect(b.x, b.y, b.w, b.h, r)); g.strokeStyle = css(C.edge); g.lineWidth = 1; g.stroke(); };
  const dot = (x: number, y: number, r: number, c = C.live) => fill(c, 1, () => g.arc(x, y, r, 0, TAU));
  const clip = (b: Box, paint: () => void) => { g.save(); g.beginPath(); g.roundRect(b.x, b.y, b.w, b.h, 8); g.clip(); paint(); g.restore(); };
  const pill = (t: string, x: number, y: number, w: number, h: number, back: readonly number[], ink: readonly number[], size = 13) => { fill(back as never, 1, () => g.roundRect(x, y, w, h, h / 2)); word(t, x + w / 2, y + h / 2 + size * 0.36, ink as never, size); };
  const icon = (paths: () => void, x: number, y: number, c: readonly number[], a = 1) => { g.save(); g.translate(x, y); g.beginPath(); paths(); g.strokeStyle = css(c as never, a); g.lineWidth = 1.8; g.lineCap = g.lineJoin = 'round'; g.stroke(); g.restore(); };

  // ---- a side ----
  function drawLayers(o: 0 | 1) {
    const b = layerBox(o), ls = waves(o), n = ls.length, h = Math.min(27, (b.h - (Math.min(MAX_LAYERS, n + 1) - 1) * 3) / Math.min(MAX_LAYERS, n + 1)), s = pick(o);
    const boxOf = (i: number): Box => ({ x: b.x, y: b.y + b.h - (i + 1) * h - i * 3, w: b.w, h });
    still('lay' + o, [waveKey(o), s, h], b, () => {
      ls.forEach((w, i) => {
        const q = boxOf(i), c = inkOf(o, i);
        fill(C.bg, 1, () => g.roundRect(q.x, q.y, q.w, q.h, 5));
        if (i === s) fill(c, 0.18, () => g.roundRect(q.x, q.y, q.w, q.h, 5));
        g.strokeStyle = css(i === s ? c : C.edge); g.lineWidth = i === s ? 2 : 1; g.stroke();
        neon(c, 1.6, 0, 1, () => plot({ ...q, x: q.x + 4, w: q.w - 8 }, 60, (t) => q.y + q.h / 2 - w[Math.min(WAVE_N - 1, Math.floor(t * WAVE_N))] * q.h * 0.36));
      });
      if (n < MAX_LAYERS) {
        const q = boxOf(n);
        g.setLineDash([4, 4]); g.strokeStyle = css(C.edge); g.lineWidth = 1; g.beginPath(); g.roundRect(q.x, q.y, q.w, q.h, 5); g.stroke(); g.setLineDash([]);
        icon(() => { g.moveTo(-5, 0); g.lineTo(5, 0); g.moveTo(0, -5); g.lineTo(0, 5); }, q.x + q.w / 2, q.y + q.h / 2, C.ink);
      }
    });
    ls.forEach((_, i) => hit({ id: 'layer', o, v: i, ...boxOf(i), title: `Layer ${i + 1}`, more: 'Click: draw on it · drag: reorder', cursor: 'grab' }));
    if (n < MAX_LAYERS) hit({ id: 'plus', o, ...boxOf(n), title: 'Add a layer', more: '', cursor: 'pointer' });
    if (drag?.hit.id === 'layer' && drag.hit.o === o && drag.moved && ptr) { // where it would go
      const to = layerAt(o, ptr.y), q = boxOf(to);
      neon(C.live, 2, 0, 1, () => g.roundRect(q.x, q.y, q.w, q.h, 5));
    }
  }
  const layerAt = (o: 0 | 1, y: number) => { const l = hits.filter((h) => h.id === 'layer' && h.o === o); return l.reduce((m, h) => (Math.abs(h.y + h.h / 2 - y) < Math.abs(l[m].y + l[m].h / 2 - y) ? h.v! : m), 0); };

  function drawLand(o: 0 | 1) {
    const b = landBox(o), ls = waves(o), n = ls.length, kind = io.base(id('wk', o)), wa = io.base(id('wa', o)), s0 = io.base(id('scan', o)), s = io.live(id('scan', o));
    const trace = (t: number, a: number) => { const q = geo(b, t), f = morph(ls, t); plot({ x: q.x, y: 0, w: q.w, h: 0 }, 96, (u) => q.y - warp(f, u * 0.9999, kind, a) * q.a); return q; };
    still('land' + o, [waveKey(o), kind, wa], b, () => {
      screen(b);
      const steps = n > 1 ? (n - 1) * Math.max(3, Math.round(21 / (n - 1))) : 0;
      for (let i = steps; i >= 0; i--) { // far to near, each hiding what is behind it
        const t = steps ? i / steps : 0, q = geo(b, t), own = !steps || i % (steps / (n - 1)) === 0;
        fill(C.bg, 0.72, () => { trace(t, wa); g.lineTo(q.x + q.w, q.y + q.a * 1.3); g.lineTo(q.x, q.y + q.a * 1.3); });
        if (own) neon(mix2(o, t), 1.6, 6, 1, () => trace(t, wa));
        else { g.beginPath(); trace(t, wa); g.strokeStyle = css(mix2(o, t), 0.3); g.lineWidth = 1; g.stroke(); }
      }
    });
    const rx = (t: number) => { const q = geo(b, t); return q.x + q.w + 13; };
    const rail = (from: number, to: number, c: readonly number[], w: number, a: number) => { g.beginPath(); g.moveTo(rx(from), geo(b, from).y); g.lineTo(rx(to), geo(b, to).y); g.strokeStyle = css(c as never, a); g.lineWidth = w; g.lineCap = 'round'; g.stroke(); };
    rail(0, 1, C.ink, 2, 0.3);
    for (const l of io.links()) if (l.id === id('scan', o)) rail(clamp(l.src[0] === 'l' ? s0 - Math.abs(l.depth) : s0), clamp(s0 + l.depth), C[SRC_INK[l.src]], 6, 0.5);
    dot(rx(s0), geo(b, s0).y, 7, mix2(o, s0));
    // the wave you hear
    const a = io.live(id('wa', o));
    g.beginPath(); trace(s, a); g.strokeStyle = css(C.bg, 0.6); g.lineWidth = 7; g.stroke();
    neon(C.live, 2.2, 6, 1, () => trace(s, a));
    dot(rx(s), geo(b, s).y, 4);
    hit({ id: 'land', o, ...b, title: 'Scan', more: 'Drag: through the layers', cursor: 'ns-resize', to: id('scan', o) });
  }

  const TOOLPIC: Record<Tool, () => void> = {
    pen: () => { g.moveTo(-8, 8); g.lineTo(-7, 3); g.lineTo(4, -8); g.lineTo(8, -4); g.lineTo(-3, 7); g.closePath(); },
    line: () => { g.moveTo(-7, 7); g.lineTo(7, -7); g.moveTo(-5.5, 7); g.arc(-7, 7, 1.5, 0, TAU); g.moveTo(8.5, -7); g.arc(7, -7, 1.5, 0, TAU); },
    harm: () => { for (const [x, y] of [[-7, -7], [-2, -2], [3, 1], [8, 4]]) { g.moveTo(x, 8); g.lineTo(x, y); } },
    shapes: () => { g.moveTo(-10, 0); g.bezierCurveTo(-8, -8, -5, -8, -3, 0); g.moveTo(-1, 4); g.lineTo(-1, -4); g.lineTo(4, -4); g.lineTo(4, 4); g.moveTo(6, 4); g.lineTo(10, -4); g.lineTo(10, 4); },
    smooth: () => { g.moveTo(-10, 2); g.bezierCurveTo(-6, -10, -3, -10, 0, 0); g.bezierCurveTo(2, 6, 8, 8, 10, -2); },
    copy: () => { g.roundRect(-3, -3, 11, 11, 2); g.moveTo(-7, 4); g.lineTo(-7, -5); g.quadraticCurveTo(-7, -7, -5, -7); g.lineTo(4, -7); },
    del: () => { g.moveTo(-7, -5); g.lineTo(7, -5); g.moveTo(-2, -5); g.lineTo(-2, -8); g.lineTo(2, -8); g.lineTo(2, -5); g.moveTo(-5, -5); g.lineTo(-4, 8); g.lineTo(4, 8); g.lineTo(5, -5); },
  };
  const active = (o: 0 | 1, t: Tool) => (t === 'harm' ? bars[o] : (t === 'pen' || t === 'line') && !bars[o] && tool === t);
  const dead = (o: 0 | 1, t: Tool) => (t === 'copy' ? io.layers(o).length >= MAX_LAYERS : t === 'del' ? io.layers(o).length < 2 : false);
  function drawTools(o: 0 | 1) {
    const b = toolBox(o), w = (b.w - 4) / 2, h = (b.h - 12) / 4, boxOf = (i: number): Box => ({ x: b.x + (i % 2) * (w + 4), y: b.y + Math.floor(i / 2) * (h + 4), w: i === 6 ? b.w : w, h });
    still('tools' + o, TOOLS.map(([t]) => +active(o, t) + 2 * +dead(o, t)), b, () => TOOLS.forEach(([t], i) => {
      const q = boxOf(i), hot = active(o, t);
      keyBox(q, hot, C[o ? 'b' : 'a']);
      icon(TOOLPIC[t], q.x + q.w / 2, q.y + q.h / 2, hot ? C.bg : C.btnink, dead(o, t) ? 0.3 : 1);
    }));
    TOOLS.forEach(([t, title], i) => hit({ id: t, o, ...boxOf(i), title, more: '', cursor: 'pointer' }));
  }
  function drawEdit(o: 0 | 1) {
    const b = drawBox(o), i = pick(o), w = waves(o)[i], c = inkOf(o, i), y = (v: number) => b.y + b.h / 2 - v * (b.h / 2 - 8);
    still('edit' + o, [waveKey(o), i, +bars[o]], b, () => {
      screen(b);
      if (bars[o]) {
        const bw = b.w / BARS;
        barsOf(w).forEach((v, k) => { const h = Math.max(2, v * (b.h - 10)); fill(c, 0.13, () => g.rect(b.x + k * bw + 1, b.y + 5, bw - 2, b.h - 10)); fill(c, 0.9, () => g.rect(b.x + k * bw + 1, b.y + b.h - 5 - h, bw - 2, h)); });
        return;
      }
      g.beginPath();
      for (let k = 1; k < 8; k++) { g.moveTo(b.x + (b.w * k) / 8, b.y); g.lineTo(b.x + (b.w * k) / 8, b.y + b.h); }
      for (let k = 1; k < 4; k++) { g.moveTo(b.x, b.y + (b.h * k) / 4); g.lineTo(b.x + b.w, b.y + (b.h * k) / 4); }
      g.strokeStyle = css(C.ink, 0.12); g.lineWidth = 1; g.stroke();
      const tr = () => plot(b, b.w, (t) => y(w[Math.min(WAVE_N - 1, Math.floor(t * WAVE_N))]));
      fill(c, 0.1, () => { tr(); g.lineTo(b.x + b.w, y(0)); g.lineTo(b.x, y(0)); });
      neon(c, 2, 7, 1, tr);
    });
    if (line && drag?.hit.id === 'draw' && drag.hit.o === o) {
      g.setLineDash([5, 5]);
      neon(C.live, 1.6, 0, 1, () => { g.moveTo(b.x + line!.x0 * b.w, y(line!.y0)); g.lineTo(b.x + line!.x * b.w, y(line!.y)); });
      g.setLineDash([]);
    }
    hit({ id: 'draw', o, ...b, title: bars[o] ? 'Harmonics' : 'Draw', more: bars[o] ? 'Drag the bars: louder, quieter' : `Layer ${i + 1}: draw its wave`, cursor: 'crosshair' });
  }

  // pictures that change
  const KIND = ['Bend', 'Fold', 'Hard sync', 'Crush'];
  function picture(k: string, v: number, kind: number, b: Box, c: readonly number[]) {
    const s = Math.min(b.w / 64, b.h / 40), x = b.x + b.w / 2 - 32 * s, y = b.y + b.h / 2, P = (f: (t: number) => number, n: number, a = 1) => { g.beginPath(); plot({ x: x + 6 * s, y: 0, w: 52 * s, h: 0 }, n, (t) => y + f(t) * s); g.strokeStyle = css(c as never, a); g.lineWidth = 2.2; g.lineCap = g.lineJoin = 'round'; g.stroke(); };
    if (k === 'pit') P((t) => -11 * Math.sin(TAU * t * 2 ** ((v - 0.5) * 4) * 1.5), 90); // more waves in the same room = higher
    else if (k === 'wa') P((t) => -13 * warp((p) => Math.sin(TAU * p), Math.min(t, 0.9999), kind, v), 80);
    else if (k === 'vo') { const n = 1 + 2 * Math.round(v); for (let i = 0; i < n; i++) { const d = i - (n - 1) / 2; dot(x + (32 + d * 7.4) * s, y + (5 - Math.cos((d / 3.5) * 1.3) * 6) * s, (n === 1 ? 5 : 2.9) * s, c as never); } }
    else if (k === 'det') { P((t) => -10 * Math.sin(TAU * t * 2 * (1 + v * 0.35)), 60, 0.35); P((t) => -10 * Math.sin(TAU * t * 2), 60); } // two waves sliding apart
    else P((t) => -v * 15 * wander(t), 60); // a straight line that starts to wander
  }
  function drawPics(o: 0 | 1) {
    PICS.forEach(([k, name], i) => {
      const b = picBox(o, i), p = id(k, o), v = io.live(p), kind = io.base(id('wk', o));
      still(p, [Math.round(v * 250), k === 'wa' ? kind : 0], b, () => { screen(b); clip(b, () => picture(k, v, kind, b, C[o ? 'b' : 'a'])); });
      const m = k === 'wa' ? `${KIND[kind]} · drag: how much · click: another kind` : k === 'dr' ? 'Slow wandering, like old tape · drag' : 'Drag';
      hit({ id: 'pic', o, v: i, ...b, title: name, more: m, cursor: 'ns-resize', to: ['pit', 'wa', 'det'].includes(k) ? p : undefined, opens: k === 'wa' });
    });
  }
  const FPIC = [() => { g.moveTo(-9, -4); g.lineTo(0, -4); g.bezierCurveTo(4, -4, 4, 0, 6, 3); g.lineTo(9, 7); }, () => { g.moveTo(-9, 6); g.bezierCurveTo(-3, 6, -4, -6, 0, -6); g.bezierCurveTo(4, -6, 3, 6, 9, 6); }, () => { g.moveTo(9, -4); g.lineTo(0, -4); g.bezierCurveTo(-4, -4, -4, 0, -6, 3); g.lineTo(-9, 7); }];
  const FNAME = ['Low-pass', 'Band-pass', 'High-pass'];
  function drawFilter(o: 0 | 1) {
    const b = filterBox(o), kind = io.base(id('ft', o)), cut = io.base(id('cut', o)), res = io.base(id('res', o)), c = C[o ? 'b' : 'a'], q: Box = { x: b.x + b.w - 34, y: b.y + 5, w: 29, h: 22 };
    const y = (d: number) => clamp(b.y + b.h * 0.47 - (d * b.h * 0.5) / 36, b.y + 4, b.y + b.h + 9), tr = (f: (x: number) => number) => plot(b, 80, (t) => y(f(t)));
    still('filter' + o, [kind, cut, res], b, () => {
      screen(b);
      const f = curve(kind, cut, res), fx = clamp(Math.log((40 * 500 ** cut) / 20) / Math.log(1000));
      clip(b, () => {
        fill(c, 0.13, () => { tr(f); g.lineTo(b.x + b.w, b.y + b.h); g.lineTo(b.x, b.y + b.h); });
        neon(c, 1.9, 6, 1, () => tr(f));
      });
      dot(b.x + clamp(fx, 0.03, 0.97) * b.w, clamp(y(f(fx)), b.y + 8, b.y + b.h - 8), 5.5, c);
      g.beginPath(); g.roundRect(b.x + 5, b.y + 6, 64, 20, 10); g.strokeStyle = css(c); g.lineWidth = 1.5; g.stroke();
      word('FILTER ' + 'AB'[o], b.x + 37, b.y + 20.5, c, 12);
      keyBox(q, false, c, 5);
      icon(FPIC[kind], q.x + q.w / 2, q.y + q.h / 2, C.btnink);
    });
    const lc = io.live(id('cut', o)), lr = io.live(id('res', o));
    if (Math.abs(lc - cut) + Math.abs(lr - res) > 0.004) clip(b, () => neon(C.live, 1.6, 0, 0.9, () => tr(curve(kind, lc, lr))));
    hit({ id: 'filter', o, ...b, title: 'Filter ' + 'AB'[o], more: 'Sideways: cutoff · up: resonance', cursor: 'grab' });
    hit({ id: 'ftype', o, ...q, title: FNAME[kind], more: 'Click: another kind', cursor: 'pointer', opens: true });
  }
  /** Envelope `i`: 0 ADSR A, 1 ADSR B, 2 MOD ENV. */
  function drawEnv(i: 0 | 1 | 2, b: Box) {
    const v = (['A', 'D', 'S', 'R'] as const).map((k) => io.base(eid(i, k))), q = points(b, v[0], v[1], v[2], v[3]), ink = C[(['a', 'b', 'env3'] as const)[i]];
    const tr = () => {
      g.moveTo(q.x0, q.bot); g.lineTo(q.xa, q.top);
      for (let k = 1; k <= 14; k++) g.lineTo(q.xa + ((q.xd - q.xa) * k) / 14, q.ys + (q.top - q.ys) * Math.exp((-5 * k) / 14));
      g.lineTo(q.xs, q.ys);
      for (let k = 1; k <= 14; k++) g.lineTo(q.xs + ((q.xr - q.xs) * k) / 14, q.bot + (q.ys - q.bot) * Math.exp((-5 * k) / 14));
    };
    still('env' + i, v, b, () => {
      screen(b);
      fill(ink, 0.13, () => { tr(); g.lineTo(q.xr, q.bot); });
      neon(ink, 1.9, 6, 1, tr);
      for (const [x, y] of [[q.xa, q.top], [q.xd, q.ys], [q.xr, q.bot]]) dot(x, y, 5, ink);
    });
    const t = viz?.[VZ.env + i] ?? 0, st = viz?.[VZ.stage + i] ?? -1, s = v[2];
    if (t > 0.002 && st >= 0) {
      const x = st === 0 ? q.x0 + (q.xa - q.x0) * t : st === 3 ? q.xs + (q.xr - q.xs) * clamp(-Math.log(t / Math.max(s, 0.01) + 1e-4) / 6.9) : t - s > 0.01 ? q.xa + (q.xd - q.xa) * clamp(-Math.log((t - s) / (1 - s + 1e-6)) / 6.9) : (q.xd + q.xs) / 2;
      dot(x, q.bot - t * (q.bot - q.top), 4);
    }
    hit({ id: 'env', v: i, ...b, title: ['ADSR A', 'ADSR B', 'MOD ENV'][i], more: 'Drag the points: attack, decay and sustain, release', cursor: 'grab' });
  }
  function drawScope(s: 0 | 1 | 2, b: Box) {
    const ink = s < 2 ? C[s ? 'b' : 'a'] : C.live;
    still('grid' + s, [], b, () => {
      screen(b);
      g.beginPath();
      for (let i = 1; i < 4; i++) { g.moveTo(b.x + (b.w * i) / 4, b.y); g.lineTo(b.x + (b.w * i) / 4, b.y + b.h); }
      g.moveTo(b.x, b.y + b.h / 2); g.lineTo(b.x + b.w, b.y + b.h / 2);
      g.strokeStyle = css(C.ink, 0.12); g.lineWidth = 1; g.stroke();
      if (s === 2) { g.beginPath(); g.roundRect(b.x + 5, b.y + 6, 22, 20, 10); g.strokeStyle = css(ink); g.lineWidth = 1.5; g.stroke(); word('C', b.x + 16, b.y + 20.5, ink, 12); }
    });
    const o = VZ.scope + s * PIC, y = b.y + b.h / 2;
    let top = 0;
    if (viz) for (let i = 0; i < PIC; i++) top = Math.max(top, Math.abs(viz[o + i]));
    if (top < 1e-4) neon(ink, 1.8, 0, 0.6, () => { g.moveTo(b.x, y); g.lineTo(b.x + b.w, y); }); // at rest: flat
    else {
      size[s] = top > size[s] ? top : Math.max(top, size[s] * 0.96);
      const k = (b.h / 2 - 8) / Math.max(size[s], 0.004);
      neon(ink, 1.8, 5, 1, () => plot(b, PIC - 1, (t) => y - viz![o + Math.round(t * (PIC - 1))] * k));
    }
    hit({ id: 'scope', v: s, ...b, title: ['A alone', 'B alone', 'C = A + B'][s], more: s < 2 ? 'After its filter, ADSR and fader' : 'What you hear', cursor: 'default' });
  }

  // ---- the mixer ----
  function drawMix() {
    still('mix', [io.base('on1'), io.base('on2')], MIX, () => {
      screen(MIX);
      g.beginPath(); g.moveTo(W / 2, MIX.y + 12); g.lineTo(W / 2, MIX.y + MIX.h - 8); g.strokeStyle = css(C.ink, 0.25); g.lineWidth = 1; g.stroke();
      for (const o of [0, 1] as const) {
        const cx = lane(o), a = on(o) ? 1 : 0.3, c = C[o ? 'b' : 'a'];
        g.beginPath();
        for (const d of [0, -6, -12, -24, -40]) { const y = faderY(0.75 * 10 ** (d / 40)); g.moveTo(cx - 22, y); g.lineTo(cx - 16, y); g.moveTo(cx + 16, y); g.lineTo(cx + 22, y); }
        g.strokeStyle = css(C.ink, 0.35 * a); g.stroke();
        for (const x of [cx - 12, cx + 1]) fill(c, 0.14 * a, () => g.roundRect(x, FTOP, 11, FBOT - FTOP, 3));
      }
    });
    for (const o of [0, 1] as const) {
      const cx = lane(o), a = on(o) ? 1 : 0.3, c = C[o ? 'b' : 'a'], y = faderY(io.base(id('lev', o))), px = (v: number) => cx + (v - 0.5) * 2 * PANW, pan = io.base(id('pan', o));
      for (const k of [0, 1]) { // the meter, on the fader's own scale
        const v = clamp(0.75 * Math.sqrt(pk[o * 2 + k] / 0.3));
        if (v > 0.02) fill(c, 0.85 * a, () => g.roundRect(cx + (k ? 1 : -12), faderY(v), 11, FBOT - faderY(v), 3));
      }
      fill(C.live, a, () => g.roundRect(cx - 26, y - 8, 52, 16, 5));
      fill(C.bg, 1, () => g.rect(cx - 18, y - 1, 36, 2));
      g.lineCap = 'round';
      const seg = (x0: number, x1: number, al: number, w: number) => { g.beginPath(); g.moveTo(x0, PANY); g.lineTo(x1, PANY); g.strokeStyle = css(c, al); g.lineWidth = w; g.stroke(); };
      seg(cx - PANW, cx + PANW, 0.25 * a, 3); seg(cx, px(pan), a, 3);
      g.beginPath(); g.moveTo(cx, PANY - 6); g.lineTo(cx, PANY + 6); g.lineWidth = 1.5; g.stroke();
      dot(px(pan), PANY, 7, c);
      const lp = io.live(id('pan', o)), ll = io.live(id('lev', o));
      if (Math.abs(lp - pan) > 0.004) dot(px(lp), PANY, 3.5);
      if (Math.abs(ll - io.base(id('lev', o))) > 0.004) dot(cx + 29, faderY(ll), 3.5);
      const x = MIX.x + o * (MIX.w / 2);
      hit({ id: 'fader', o, x, y: MIX.y, w: MIX.w / 2, h: MIX.h - PANH, title: `Level ${'AB'[o]}`, more: 'Drag · double-click: back to 0 dB', cursor: 'ns-resize', to: id('lev', o) });
      hit({ id: 'pan', o, x, y: MIX.y + MIX.h - PANH, w: MIX.w / 2, h: PANH, title: `Pan ${'AB'[o]}`, more: 'Drag · double-click: the middle', cursor: 'ew-resize', to: id('pan', o) });
      const b = abBox(o);
      still('ab' + o, [+on(o)], b, () => { keyBox(b, on(o), c, 8); word('AB'[o], b.x + b.w / 2, b.y + 24, on(o) ? C.bg : C.btnink, 20); });
      hit({ id: 'ab', o, ...b, title: `Wavetable ${'AB'[o]}`, more: 'On / off', cursor: 'pointer' });
    }
  }

  // ---- what moves by itself ----
  const LSHAPE = ['Sine', 'Triangle', 'Saw', 'Square', 'Random'];
  const chip = (src: Src, x: number, y: number, w: number, h: number, size = 13) => { pill(SOURCES[src], x, y, w, h, C[SRC_INK[src]], C.bg, size); };
  const chipHit = (src: Src, x: number, y: number, w: number, h: number) => hit({ id: 'chip_' + src, x, y, w, h, title: SOURCES[src], more: 'Drag it onto anything to make it move', cursor: 'grab' });
  /** Two choices side by side; the lit one is what it does now. */
  const pair = (key: string, n: number, x: number, y: number, w: number, on2: boolean, names: [string, string], ink: readonly number[], tip: string) => {
    names.forEach((t, i) => {
      const b: Box = { x: x + i * (w / 2 + 1), y, w: w / 2 - 1, h: 25 }, lit = on2 === (i === 1);
      keyBox(b, lit, ink);
      word(t, b.x + b.w / 2, b.y + 17, (lit ? C.bg : C.btnink) as never, 13);
      hitsLater.push({ id: key + i, v: n, ...b, title: `${tip}: ${t}`, more: '', cursor: 'pointer' });
    });
  };
  let hitsLater: Hit[] = [];
  function drawMods() {
    for (let i = 0; i < 4; i++) {
      const x = modX(i), src = (['l1', 'l2', 'l3', 'e3'] as const)[i], ink = C[SRC_INK[src]], b = modPic(i), shape = i < 3 ? io.base(`l${i + 1}w`) : 0, fy = b.y + b.h + 6;
      const room: Box = { x, y: MODY, w: MODW, h: MODH };
      hitsLater = [];
      // the hit boxes come with the picture, so they are worked out every time, painted or not
      const paint = () => {
        const cw = i === 3 ? 86 : 66;
        chip(src, x, MODY, cw, 26);
        if (i < 3) for (let k = 0; k < 5; k++) {
          const q: Box = { x: x + MODW - (5 - k) * 35 + 3, y: MODY, w: 32, h: 26 }, lit = shape === k;
          keyBox(q, lit, ink);
          icon(() => { for (let j = 0; j <= 24; j++) { const px = -10 + (20 * j) / 24, py = -5.5 * (k === 4 ? [0.3, -0.7, 0.9, -0.2, 0.5][Math.min(4, Math.floor(j / 5))] : lfo(k, 0.0001 + (j / 24) * 0.9998)); if (j) g.lineTo(px, py); else g.moveTo(px, py); } }, q.x + q.w / 2, q.y + q.h / 2, lit ? C.bg : C.btnink);
          hitsLater.push({ id: 'shape', v: i * 10 + k, ...q, title: LSHAPE[k], more: '', cursor: 'pointer' });
        }
        pair('trig', i, x, fy, 158, !each(i), ['Each note', 'Free run'], ink, 'Trigger');
        pair('tempo', i, x + MODW - 122, fy, 122, sync(i), [i === 3 ? 'Seconds' : 'Hz', 'Sync'], ink, 'Tempo');
      };
      const key = [shape, +each(i), +sync(i)];
      let painted = false;
      still('mod' + i, key, room, () => { hitsLater = []; paint(); painted = true; });
      if (painted) boxes[i] = hitsLater;
      if (i === 3) drawEnv(2, b);
      else drawLfo(i, b, shape, ink);
      chipHit(src, x, MODY, i === 3 ? 86 : 66, 26);
      for (const h of boxes[i] ?? []) hit(h);
    }
  }
  const boxes: Hit[][] = [];
  const speed = (i: number) => (sync(i) ? io.base(`l${i + 1}d`) / io.last(`l${i + 1}d`) : io.base(`l${i + 1}r`));
  function drawLfo(i: number, b: Box, shape: number, ink: readonly number[]) { // faster = more waves in the window
    const n = 0.6 + speed(i) ** 1.6 * 11, y = (v: number) => b.y + b.h / 2 - v * (b.h / 2 - 9), ph = viz?.[VZ.lfo + i] ?? 0;
    still('lfo' + i, [shape, n], b, () => { screen(b); neon(ink as never, 1.9, 6, 1, () => plot(b, MODW, (t) => y(lfo(shape, t * n)))); });
    if (viz) dot(b.x + (Math.min(ph, n) / n) * b.w, y(lfo(shape, ph)), 4.5);
    hit({ id: 'lfo', v: i, ...b, title: `LFO ${i + 1}`, more: 'Drag sideways: slower, faster', cursor: 'ew-resize' });
  }

  // ---- links: a small bar in the source's colour on what it moves, as tall as it moves it ----
  function drawLinks() {
    const seen: Record<string, number> = {};
    io.links().forEach((l, i) => {
      const o = (l.id.endsWith('2') ? 1 : 0) as 0 | 1, k = l.id.slice(0, -1), n = PICS.findIndex(([q]) => q === k);
      const place = k === 'cut' || k === 'res' ? 'filter' + o : k === 'lev' || k === 'pan' ? 'mix' + o : l.id, at = (seen[place] = (seen[place] ?? -1) + 1);
      const b = n >= 0 ? picBox(o, n) : k === 'scan' ? landBox(o) : filterBox(o);
      const x = place.startsWith('mix') ? MIX.x + o * (MIX.w / 2) + 4 + at * 17 : b.x + 5 + at * 17, y = place.startsWith('mix') ? MIX.y + 5 : k === 'scan' ? b.y + 5 : b.y + b.h - 29, c = C[SRC_INK[l.src]];
      fill(C.bg, 1, () => g.roundRect(x, y, 13, 24, 4));
      fill(c, 0.25, () => g.roundRect(x, y, 13, 24, 4));
      fill(c, 1, () => g.rect(x, l.depth > 0 ? y + 12 - l.depth * 12 : y + 12, 13, Math.abs(l.depth) * 12));
      g.beginPath(); g.roundRect(x, y, 13, 24, 4); g.strokeStyle = css(c); g.lineWidth = 1.2; g.stroke();
      hit({ id: 'link', v: i, x: x - 2, y: y - 2, w: 17, h: 28, title: `${SOURCES[l.src]} ➜ ${io.name(l.id)}`, more: 'Drag: how far · double-click: remove', cursor: 'ns-resize' });
    });
  }
  /** Where a carried source can be dropped. */
  const zones = (): { id: string; name: string; b: Box }[] => ([0, 1] as const).flatMap((o) => {
    const f = filterBox(o), half = (i: number): Box => ({ x: f.x + (i * f.w) / 2 + 2, y: f.y + 3, w: f.w / 2 - 4, h: f.h - 6 }), mx = MIX.x + o * (MIX.w / 2);
    return [
      { id: id('scan', o), name: 'Scan', b: landBox(o) }, { id: id('pit', o), name: 'Pitch', b: picBox(o, 0) }, { id: id('wa', o), name: 'Warp', b: picBox(o, 1) }, { id: id('det', o), name: 'Detune', b: picBox(o, 3) },
      { id: id('cut', o), name: 'Cutoff', b: half(0) }, { id: id('res', o), name: 'Reso', b: half(1) },
      { id: id('lev', o), name: 'Level', b: { x: mx + 3, y: MIX.y + 3, w: MIX.w / 2 - 6, h: MIX.h - PANH - 6 } }, { id: id('pan', o), name: 'Pan', b: { x: mx + 3, y: MIX.y + MIX.h - PANH, w: MIX.w / 2 - 6, h: PANH - 3 } },
    ];
  });
  const carried = () => (drag?.moved && drag.hit.id.startsWith('chip_') ? (drag.hit.id.slice(5) as Src) : null);
  function drawPointer() {
    const seen = ptr && under(ptr), src = carried();
    hinted = null;
    if (src && ptr) {
      for (const z of zones()) {
        if (!io.canLink(src, z.id)) continue;
        const hot = inside(z.b, ptr);
        fill(C.bg, 0.72, () => g.roundRect(z.b.x, z.b.y, z.b.w, z.b.h, 7));
        if (hot) fill(C[SRC_INK[src]], 0.45, () => g.roundRect(z.b.x, z.b.y, z.b.w, z.b.h, 7));
        g.setLineDash([6, 5]); g.beginPath(); g.roundRect(z.b.x + 1, z.b.y + 1, z.b.w - 2, z.b.h - 2, 7); g.strokeStyle = css(C.live); g.lineWidth = 1.5; g.stroke(); g.setLineDash([]);
        word(z.name, z.b.x + z.b.w / 2, z.b.y + z.b.h / 2 + 5, C.live, 15);
      }
      chip(src, ptr.x - 44, ptr.y - 14, 88, 28, 14);
      return;
    }
    if (io.calm()) return;
    const dots = (h: Hit, a: number) => moreDots(g, h.id === 'ftype' ? h.x - 18 : h.x + h.w - 18, h.y + 12, scene.scale(), css(C.ink), css(C.bg), a);
    if (noHover()) for (const h of hits) if (h.opens) dots(h, 0.4);
    if (seen && !drag && seen.cursor !== 'default') {
      if (seen.opens) { hinted = seen.id + (seen.o ?? '') + (seen.v ?? ''); dots(seen, 1); }
      g.beginPath(); g.roundRect(seen.x, seen.y, seen.w, seen.h, 7); g.strokeStyle = css(C.ink, 0.45); g.lineWidth = 1.2; g.stroke();
    }
    if (said) {
      g.font = `500 27px ${pens.font()}`;
      const w = g.measureText(said.t).width + 24, x = clamp(said.x + 16, 6, W - w - 6), y = clamp(said.y - 46, 6, H - 40);
      fill(C.live, 1, () => g.roundRect(x, y, w, 32, 7));
      word(said.t, x + w / 2, y + 23, C.bg, 20);
    }
  }

  function draw() {
    ticks++;
    pens.freshPal();
    viz = io.viz();
    if (viz && viz.length < VZ.scope + 3 * PIC) viz = null;
    for (let i = 0; i < 4; i++) pk[i] = Math.max(viz?.[i] ?? 0, pk[i] * 0.86);
    g.globalAlpha = 1;
    g.fillStyle = css(C.case);
    g.fillRect(0, 0, W, H);
    hits = [];
    for (const k of Object.keys(spots)) if (/^(layer|link|plus)/.test(k)) delete spots[k];
    for (const o of [0, 1] as const) {
      g.globalAlpha = 1;
      drawLayers(o); drawLand(o); drawTools(o); drawEdit(o); drawPics(o); drawFilter(o); drawEnv(o, envBox(o)); drawScope(o, scopeBox(o));
      const b = envBox(o), src = (['e1', 'e2'] as const)[o];
      chip(src, b.x + b.w - 69, b.y + 6, 64, 20, 12);
      chipHit(src, b.x + b.w - 69, b.y + 6, 64, 20);
      if (!on(o)) fill(C.case, 0.65, () => g.rect(sideX(o) - 2, TOP - 2, SIDE + 4, MAIN + 4));
    }
    drawMix();
    drawScope(2, SCOPEC);
    drawMods();
    drawLinks();
    drawPointer();
  }

  // ---- the pointer ----
  interface Drag { hit: Hit; x: number; y: number; moved: boolean; from: Record<string, number>; part?: Part; ids: string[] }
  let drag: Drag | null = null;
  const toLocal = (e: PointerEvent) => { const s = pointerSpace(cv), [u, v] = scene.toFace(s.fx(e), s.fy(e)); return { x: clamp(u) * W, y: clamp(v) * H }; };
  const onGlass = (x: number, y: number) => { const [u, v] = scene.toGlass(x / W, y / H); return { x: u * W, y: v * H }; };
  const under = (p: { x: number; y: number }) => { for (let i = hits.length - 1; i >= 0; i--) if (inside(hits[i], p)) return hits[i]; return null; };
  let tipped = '';
  const tip = (h: Hit | null) => {
    const k = h ? h.id + h.title + h.more + (h.o ?? '') : '';
    if (k === tipped) return;
    tipped = k;
    if (!h) return io.tip(null);
    const p = onGlass(h.x, h.y), q = onGlass(h.x + h.w, h.y + h.h);
    io.tip({ title: h.title, more: h.more, box: { x: p.x, y: p.y, w: q.x - p.x, h: q.y - p.y } });
  };
  const inDraw = (o: 0 | 1, p: { x: number; y: number }) => { const b = drawBox(o); return { x: clamp((p.x - b.x) / b.w), y: clamp((b.y + b.h / 2 - p.y) / (b.h / 2 - 8), -1, 1), h: clamp((b.y + b.h - 5 - p.y) / (b.h - 10)) }; };
  /** The line so far: shown, and heard at most every 60 ms. */
  const sketch = (w: Wave) => {
    draft!.w = w;
    draft!.sent++;
    if (performance.now() - heard > 60) { heard = performance.now(); io.hearWave(draft!.o, draft!.i, w); }
  };
  let heard = 0;
  const finish = () => {
    if (!draft) return;
    const { o, i, w } = draft;
    draft = null;
    io.setWave(o, i, encodeWave(w));
  };
  const change = (o: 0 | 1, f: (w: Wave) => Wave) => io.setWave(o, pick(o), encodeWave(f(waves(o)[pick(o)])));
  const insert = (o: 0 | 1, at: number, text: string) => { const l = [...io.layers(o)]; if (l.length >= MAX_LAYERS) return; l.splice(at, 0, text); io.setLayers(o, l); sel[o] = at; };
  const say = (p: { x: number; y: number }, ...ids: string[]) => { said = { ...p, t: ids.map((i) => io.text(i)).join(' · ') }; };

  const idsOf = (h: Hit): string[] => {
    const o = h.o ?? 0;
    switch (h.id) {
      case 'land': return [id('scan', o)];
      case 'pic': return [id(PICS[h.v!][0], o)];
      case 'filter': return [id('cut', o), id('res', o)];
      case 'fader': return [id('lev', o)];
      case 'pan': return [id('pan', o)];
      case 'lfo': return [sync(h.v!) ? `l${h.v! + 1}d` : `l${h.v! + 1}r`];
      default: return [];
    }
  };
  const down = (e: PointerEvent) => {
    if (e.button || drag) return;
    const p = toLocal(e), h = under(p);
    ptr = p;
    tip(null);
    io.open(null, p);
    if (!h) return;
    io.wake();
    try { cv.setPointerCapture(e.pointerId); } catch { /* a pretend pointer in a test */ }
    let ids = idsOf(h), part: Part | undefined;
    if (h.id === 'env') {
      const i = h.v!, b = i === 2 ? modPic(3) : envBox(i as 0 | 1), q = points(b, io.base(eid(i, 'A')), io.base(eid(i, 'D')), io.base(eid(i, 'S')), io.base(eid(i, 'R')));
      const far = ([k, x, y]: [Part, number, number]) => [Math.hypot(x - p.x, (y - p.y) * 0.6), k] as const;
      part = ([['A', q.xa, q.top], ['D', q.xd, q.ys], ['R', q.xr, q.bot]] as [Part, number, number][]).map(far).sort((a, c) => a[0] - c[0])[0][1];
      ids = part === 'D' ? [eid(i, 'D'), eid(i, 'S')] : [eid(i, part)];
    }
    drag = { hit: h, x: p.x, y: p.y, moved: false, part, ids, from: Object.fromEntries(ids.map((k) => [k, io.base(k)])) };
    if (ids.length) io.touch(ids[0]);
    if (h.id === 'link') drag.from.depth = io.links()[h.v!]?.depth ?? 0;
    if (h.id === 'draw') {
      const o = h.o!, q = inDraw(o, p);
      draft = { o, i: pick(o), w: waves(o)[pick(o)].slice(), sent: 0 };
      line = { x0: q.x, y0: q.y, x: q.x, y: q.y };
      if (bars[o]) sketch(setBar(draft.w, Math.min(BARS, Math.floor(q.x * BARS) + 1), q.h));
      else if (tool === 'pen') { lay(draft.w, q.x, q.y, q.x, q.y); sketch(draft.w); }
    }
    if (h.id === 'land') scanTo(p);
  };
  const scanTo = (p: { x: number; y: number }) => { const o = drag!.hit.o!, b = landBox(o); io.set(id('scan', o), clamp((0.83 - (p.y - b.y) / b.h) / 0.64)); say(p, id('scan', o)); };
  const move = (e: PointerEvent) => {
    const p = (ptr = toLocal(e));
    if (!drag) {
      const h = under(p);
      cv.style.cursor = h?.cursor ?? '';
      return tip(h);
    }
    const h = drag.hit, o = h.o ?? 0, dx = p.x - drag.x, dy = drag.y - p.y, f = drag.from, [a, b] = drag.ids;
    if (h.id === 'draw') {
      for (const ev of e.getCoalescedEvents?.().length ? e.getCoalescedEvents() : [e]) {
        const q = inDraw(o, toLocal(ev));
        if (bars[o]) sketch(setBar(draft!.w, Math.min(BARS, Math.floor(q.x * BARS) + 1), q.h));
        else if (tool === 'pen') { lay(draft!.w, line!.x, line!.y, q.x, q.y); sketch(draft!.w); }
        line!.x = q.x;
        line!.y = q.y;
      }
      drag.moved = true;
      return;
    }
    if (h.id === 'land') { drag.moved = true; return scanTo(p); }
    if (!drag.moved && Math.hypot(dx, dy) < 5) return;
    drag.moved = true;
    if (h.id === 'link') {
      io.setDepth(h.v!, clamp(f.depth + dy / 90, -1, 1));
      const l = io.links()[h.v!];
      if (l) said = { ...p, t: `${SOURCES[l.src]} ${l.depth > 0 ? '+' : ''}${Math.round(l.depth * 100)}%` };
    } else if (h.id === 'pic') {
      const last = io.last(a);
      io.set(a, last ? Math.round(clamp(f[a] / last + (dx + dy) / 170) * last) : clamp(f[a] + (dx + dy) / 170));
      say(p, a);
    } else if (h.id === 'filter') {
      io.set(a, clamp(f[a] + (dx / h.w) * (Math.log(1000) / Math.log(500))));
      io.set(b, clamp(f[b] + (dy / h.h) * 1.2));
      say(p, a, b);
    } else if (h.id === 'env') {
      const q = h.v === 2 ? modPic(3) : envBox(h.v as 0 | 1);
      io.set(a, clamp(f[a] + dx / (EX[drag.part!] * q.w)));
      if (b) io.set(b, clamp(f[b] + dy / (q.h * 0.7)));
      say(p, ...drag.ids);
    } else if (h.id === 'fader') {
      io.set(a, clamp(f[a] + dy / (FBOT - FTOP)));
      const db = 40 * Math.log10(io.base(a) / 0.75);
      said = { ...p, t: db < -60 ? 'off' : `${db > 0 ? '+' : ''}${db.toFixed(1)} dB` };
    } else if (h.id === 'pan') {
      let z = clamp(f[a] + dx / (2 * PANW));
      if (Math.abs(z - 0.5) < 0.04) z = 0.5;
      io.set(a, z);
      const n = Math.round((z - 0.5) * 200);
      said = { ...p, t: n ? Math.abs(n) + (n < 0 ? ' L' : ' R') : 'centre' };
    } else if (h.id === 'lfo') {
      const last = io.last(a);
      io.set(a, last ? Math.round(clamp(f[a] / last + dx / 260) * last) : clamp(f[a] + dx / 260));
      say(p, a);
    }
  };
  const up = (e: PointerEvent) => {
    if (!drag) return;
    const { hit: h, moved } = drag, p = toLocal(e), sure = !moved && e.type !== 'pointercancel', src = carried(), o = h.o ?? 0;
    if (h.id === 'draw') {
      if (tool === 'line' && !bars[o] && line) lay(draft!.w, line.x0, line.y0, line.x, line.y);
      finish();
      line = null;
    } else if (h.id === 'layer') {
      const to = moved ? layerAt(o, p.y) : h.v!;
      if (to !== h.v) { const l = [...io.layers(o)]; l.splice(to, 0, l.splice(h.v!, 1)[0]); io.setLayers(o, l); }
      sel[o] = to;
    } else if (src && e.type !== 'pointercancel') {
      const z = zones().find((q) => inside(q.b, p) && io.canLink(src, q.id));
      if (z && !io.links().some((l) => l.src === src && l.id === z.id)) io.link(src, z.id);
    }
    drag = null;
    said = null;
    if (e.pointerType === 'touch') ptr = null; // the finger is gone
    io.touch(null);
    if (!sure) return;
    const at = onGlass(h.x + h.w / 2, h.y);
    switch (h.id) {
      case 'ab': return io.set(id('on', o), on(o) ? 0 : 1);
      case 'plus': return insert(o, io.layers(o).length, io.layers(o)[io.layers(o).length - 1]);
      case 'pic': return h.opens ? io.open({ what: 'warp', o }, at) : undefined;
      case 'ftype': return io.open({ what: 'filter', o }, at);
      case 'shape': return io.set(`l${Math.floor(h.v! / 10) + 1}w`, h.v! % 10);
      case 'trig0': case 'trig1': return io.set(h.v === 3 ? 'mm' : `l${h.v! + 1}m`, +h.id[4]);
      case 'tempo0': case 'tempo1': return io.set(h.v === 3 ? 'my' : `l${h.v! + 1}y`, +h.id[5]);
      case 'pen': case 'line': tool = h.id; bars[o] = false; return;
      case 'harm': bars[o] = !bars[o]; return;
      case 'shapes': return io.open({ what: 'shapes', o }, at);
      case 'smooth': return change(o, smooth);
      case 'copy': return insert(o, pick(o) + 1, io.layers(o)[pick(o)]);
      case 'del': { const l = io.layers(o); if (l.length > 1) io.setLayers(o, l.filter((_, i) => i !== pick(o))); }
    }
  };
  const leave = () => { if (!drag) { ptr = null; tip(null); } };
  const dbl = (e: MouseEvent) => {
    const h = under(toLocal(e as PointerEvent));
    if (h?.id === 'link') { tip(null); io.unlink(h.v!); }
    else if (h && !h.opens && ['pic', 'fader', 'pan'].includes(h.id)) for (const k of idsOf(h)) io.set(k, h.id === 'fader' ? 0.75 : h.id === 'pan' ? 0.5 : io.initial(k));
  };
  const on3 = [['pointerdown', down], ['pointermove', move], ['pointerup', up], ['pointercancel', up], ['pointerleave', leave], ['dblclick', dbl]] as [string, EventListener][];
  for (const [t, f] of on3) cv.addEventListener(t, f);

  const scene: Scene = createScene(cv, { width: W, calm: () => io.calm(), tube: () => pens.glow(), draw: (pic) => { pens.on(pic); draw(); } });
  return {
    spots,
    hint: () => hinted,
    onGlass,
    selected: pick,
    destroy() {
      scene.destroy();
      finish(); // the panel goes away under a drawing hand: keep the line
      for (const [t, f] of on3) cv.removeEventListener(t, f);
    },
  };
}

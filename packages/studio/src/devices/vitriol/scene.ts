// Vitriol's laboratory (docs/VITRIOL.md). 1600 × 900 scene pixels, thin neon lines on black, like SNAP's greenhouse.
// The rack of sixteen tubes is the open pattern (host.pattern, the Piano roll's own notes; ./line.ts says what a click
// does to them). Everything else is a control: a drag is the big move, a click opens its small settings, ⋯ says so.
// The two flies are the LFOs: dropped on a thing they move it (the store's routes).
import { clamp, createPens, TAU, type Box, type RGB } from '../../primitives/pens';
import { createScene, moreDots, noHover, type Scene } from '../../primitives/scene';
import { pointerSpace } from '../../primitives/space';
import { NOTE_NAMES, snapToKey, type SongKey } from '../../model/scales';
import type { PatternHost } from '../basalt/Basalt';
import { empty, flipAccent, flipPipe, HIGH, LOW, pour, shake, tubesOf, type Tube } from './line';

export const W = 1600, H = 900;
export type Fly = 'l1' | 'l2';
export const FLIES: Fly[] = ['l1', 'l2'];
export type Detail = Fly | 'scope' | 'burner' | 'toad' | 'coil' | 'clock' | 'drain';
export interface LabIO {
  root(): HTMLElement;
  /** What you hear now (the engine's eased values), stored 0..1; choices are their index. */
  live(id: string): number;
  /** What you set. */
  base(id: string): number;
  text(id: string): string;
  set(id: string, v: number): void;
  touch(id: string | null): void;
  open(what: Detail | null, at: { x: number; y: number }): void;
  canLink(src: Fly, id: string): boolean;
  drop(src: Fly, ids: string[], at: { x: number; y: number }): void;
  links(): { src: Fly; id: string; depth: number }[];
  setDepth(i: number, depth: number): void;
  unlink(i: number): void;
  name(id: string): string;
  /** The notes in the tubes. */
  pattern(): PatternHost;
  songKey(): SongKey;
  /** The engine's pictures of the sound (devices/vitriol.rs `viz`), or null while it is off. */
  viz(): Float32Array | null;
  wake(): void;
  calm(): boolean;
  tip(t: { title: string; more: string; box: Box } | null): void;
}
export interface Lab {
  /** Where things are (tests and the manual grab them). */
  spots: Record<string, { x: number; y: number }>;
  /** The thing that shows its ⋯ now. */
  hint(): string | null;
  destroy(): void;
}

const TOKENS = ['bg', 'line', 'ink', 'mute', 'glass', 'acid', 'accent', 'slide', 'toad', 'mouth', 'eye', 'flame', 'spark', 'scope', 'clock', 'duct', 'fly'] as const;
interface Hit { id: string; v?: number; x: number; y: number; w: number; h: number; title: string; more: string; cursor?: string }

/** The rack: tube i's middle, and the heights that matter. It starts right of the studio's badge in a small panel. */
const TUBE = { x0: 396, step: 72, half: 22, top: 70, bottom: 292, accent: 330, pipe: 372 };
const tubeX = (i: number) => TUBE.x0 + i * TUBE.step;
/** The acid's surface for a note. */
const levelY = (m: number) => TUBE.bottom - 26 - (clamp((m - LOW) / (HIGH - LOW)) * (TUBE.bottom - TUBE.top - 60));
const BENCH = 768;
const DRAG: Record<string, { param?: string; side?: string; detail?: Detail }> = {
  scope: { side: 'wave', detail: 'scope' }, burner: { param: 'burn', detail: 'burner' }, toad: { param: 'cut', side: 'res', detail: 'toad' }, sac: { param: 'env', side: 'dec', detail: 'toad' },
  spark: { param: 'acc' }, coil: { side: 'slide', detail: 'coil' }, clock: { param: 'echo', side: 'efb', detail: 'clock' }, drain: { param: 'duct', side: 'dsize', detail: 'drain' },
};
/** What a fly dropped on a thing can move there. */
const HOLDS: Record<string, string[]> = {
  scope: ['wave', 'tune', 'sub'], burner: ['burn', 'btone', 'lvl'], toad: ['cut', 'res', 'track'], sac: ['env', 'dec'], spark: ['acc'], coil: ['slide', 'adec'], clock: ['echo', 'efb'], drain: ['duct', 'dsize'], l1: ['l1r'], l2: ['l2r'],
};
const HOME = Object.fromEntries(Object.entries(HOLDS).flatMap(([k, ids]) => ids.map((id) => [id, k])));
/** Where each thing's links sit; more of them line up to the right. */
const LINKS_AT: Record<string, [number, number]> = {
  scope: [96, 452], burner: [330, 560], toad: [600, 510], sac: [905, 735], spark: [1062, 545], coil: [1212, 562], clock: [124, 366], drain: [1390, 588], l1: [1106, 880], l2: [1306, 880],
};
const FLY_X = [1080, 1280], FLY_Y = 838;
const LFO_WAVE = [(p: number) => Math.sin(p * TAU), (p: number) => 1 - 4 * Math.abs(((p + 0.75) % 1) - 0.5), (p: number) => 1 - 2 * p, (p: number) => (p < 0.5 ? 1 : -1), (p: number) => [0.5, -0.7, 0.9, -0.2][Math.floor(p * 4) % 4]];
const noteName = (m: number) => NOTE_NAMES[((m % 12) + 12) % 12] + (Math.floor(m / 12) - 1);

export function createLab(cv: HTMLCanvasElement, io: LabIO): Lab {
  let g = null as unknown as CanvasRenderingContext2D; // the picture being drawn
  const pens = createPens({ root: () => io.root(), prefix: '--dev-vitriol-', tokens: TOKENS, scene: () => scene, pen: (to) => { g = to; } });
  const { C, css, readPal, neon, fill, poly, oval, pool, word, still } = pens;

  // ---- what moves ----
  const spots: Lab['spots'] = {};
  let hits: Hit[] = [], last = 0, frames = 0, t = 0, page = 0, wobble = 0, swing = 0, chosen = false, wasOn = false;
  let ptr: { x: number; y: number } | null = null, hinted: string | null = null, brush = 36;
  let drag: null | { hit: Hit; x: number; y: number; from: Record<string, number>; depth?: number; moved: boolean; note?: number; heard?: number } = null;
  const hit = (h: Hit) => {
    hits.push(h);
    spots[h.v == null ? h.id : h.id + h.v] = { x: h.x + h.w / 2, y: h.y + h.h / 2 };
  };
  const pages = () => Math.max(1, Math.ceil(io.pattern().len / 16));

  function draw(now: number) {
    if (frames++ % 90 === 0) readPal();
    const dt = clamp((now - last) / 1000, 0, 0.1);
    last = now;
    t += dt;
    hits = [];
    const v = io.viz();
    g.lineCap = 'round';
    g.lineJoin = 'round';
    drawRoom();
    drawRack();
    drawScope(v);
    drawFlask(dt);
    drawBurner(v);
    drawToad(v);
    drawSpark(v);
    drawCoil(v);
    drawClock(v, dt);
    drawDrain(v);
    drawFlies(v);
    drawLinks();
    drawPointer();
  }

  function drawRoom() {
    still('room', [], { x: 0, y: 0, w: W, h: H }, () => {
      g.fillStyle = css(C.bg);
      g.fillRect(-40, -40, W + 80, H + 80);
      pool(C.toad, 0.13, 800, 640, 420);
      // tiles on the wall, a few of them broken
      neon(C.glass, 1, 0, 0.16, () => { for (let y = 440; y < BENCH; y += 82) { poly([40, y], [1560, y]); for (let x = 40 + ((y / 82) % 2 < 1 ? 60 : 0); x < 1560; x += 120) poly([x, y], [x, Math.min(BENCH, y + 82)]); } });
      neon(C.glass, 2.2, 8, 0.9, () => { poly([40, BENCH], [1560, BENCH]); poly([90, BENCH], [90, H - 6]); poly([1510, BENCH], [1510, H - 6]); });
      // the rack: two rails and its feet
      neon(C.glass, 2, 6, 0.85, () => { poly([348, 118], [1504, 118]); poly([348, 262], [1504, 262]); poly([348, 104], [348, 312], [328, 312]); poly([1504, 104], [1504, 312], [1524, 312]); });
    });
  }

  function drawRack() {
    const p = io.pattern(), n = pages(), step = p.playing(), on = step >= 0;
    if (on && !wasOn) chosen = false; // it follows the song again
    wasOn = on;
    if (page >= n) page = n - 1;
    if (on && !chosen && !drag) page = Math.floor(step / 16);
    const all = tubesOf(p.notes, p.len), o = page * 16;
    const key = all.slice(o, o + 16).map((q) => `${q.id ? 'n' : ''}${q.m}${+q.held}${+q.accent}${+q.pipe}`).join();
    still('rack', [key, all.length - o, page], { x: 340, y: 30, w: 1200, h: 370 }, () => {
      const row = Array.from({ length: 16 }, (_, i) => all[o + i] as Tube | undefined);
      for (const later of [false, true]) neon(C.glass, later ? 1 : 1.7, later ? 0 : 4, later ? 0.25 : 0.95, () => row.forEach((q, i) => {
        if (!q !== later) return;
        const x = tubeX(i), h = TUBE.half;
        poly([x - h - 5, TUBE.top], [x - h, TUBE.top + 8], [x - h, TUBE.bottom - h]);
        g.arc(x, TUBE.bottom - h, h, Math.PI, 0, true);
        g.lineTo(x + h, TUBE.top + 8);
        g.lineTo(x + h + 5, TUBE.top);
      }));
      const acid = (i: number, m: number) => {
        const x = tubeX(i), h = TUBE.half - 5, y = levelY(m);
        g.moveTo(x - h, y);
        g.lineTo(x - h, TUBE.bottom - h - 5);
        g.arc(x, TUBE.bottom - h - 5, h, Math.PI, 0, true);
        g.lineTo(x + h, y);
        g.closePath();
      };
      for (const [c, a, f] of [[C.acid, 0.6, (q: Tube) => q.id && !q.accent], [C.accent, 0.7, (q: Tube) => q.id && q.accent], [C.acid, 0.18, (q: Tube) => q.held]] as [RGB, number, (q: Tube) => unknown][])
        fill(c, a, () => row.forEach((q, i) => q && q.m != null && f(q) && acid(i, q.m)));
      row.forEach((q, i) => {
        const x = tubeX(i);
        if (q && q.m != null) {
          const c = q.accent ? C.accent : C.acid;
          neon(c, 2.4, q.held ? 0 : 9, q.held ? 0.5 : 1, () => poly([x - TUBE.half + 5, levelY(q.m!)], [x + TUBE.half - 5, levelY(q.m!)]));
          if (!q.held) word(noteName(q.m), x, 56, c, 22);
        } else if (q) word(String(o + i + 1), x, 56, i % 4 ? C.glass : C.mute, 19);
        if (!q) return;
        // the accent under it: a small flame
        if (q.id) (q.accent ? fill : (c: RGB, a: number, path: () => void) => neon(c, 1.3, 0, a, path))(q.accent ? C.accent : C.glass, q.accent ? 0.95 : 0.8, () => flame(x, TUBE.accent + 14, q.accent ? 13 : 10));
        // the pipe to the next tube
        const open = q.pipe, c = open ? C.slide : C.glass;
        if (q.m != null) neon(c, open ? 3.4 : 1.2, open ? 9 : 0, open ? 1 : 0.55, () => { g.moveTo(x + 6, TUBE.pipe - 10); g.quadraticCurveTo(x + 8, TUBE.pipe + 8, x + 26, TUBE.pipe + 8); g.lineTo(x + TUBE.step - 26, TUBE.pipe + 8); g.quadraticCurveTo(x + TUBE.step - 8, TUBE.pipe + 8, x + TUBE.step - 6, TUBE.pipe - 10); });
      });
    });
    // bubbles in the accented tubes, all in one path
    fill(C.ink, 0.75, () => { for (let i = 0; i < 16; i++) { const q = all[o + i]; if (q?.id && q.accent) for (let k = 0; k < 3; k++) { const y0 = levelY(q.m!) + 6, u = (t * 0.7 + k / 3 + i * 0.37) % 1; oval(tubeX(i) + Math.sin(k * 2.4 + i) * 9, TUBE.bottom - 12 - u * (TUBE.bottom - 18 - y0), 2.6); } } });
    if (on && Math.floor(step / 16) === page) {
      const i = step % 16, q = all[step], x = tubeX(i);
      neon(q?.m != null ? (q.accent ? C.accent : C.acid) : C.mute, 2.4, 14, 0.95, () => g.roundRect(x - 32, TUBE.top - 6, 64, TUBE.bottom - TUBE.top + 14, 16));
    }
    if (n > 1) {
      word(`${page + 1} / ${n}`, 1558, 176, C.ink, 22);
      neon(C.line, 2.4, 5, 0.95, () => { poly([1546, 214], [1570, 226], [1546, 238]); });
      hit({ id: 'page', x: 1526, y: 146, w: 68, h: 104, title: `Steps ${o + 1}–${Math.min(p.len, o + 16)} of ${p.len}`, more: 'Click: the next sixteen', cursor: 'pointer' });
    }
    for (let i = 0; i < 16; i++) {
      const q = all[o + i], x = tubeX(i), s = o + i + 1, half = TUBE.step / 2 - 2;
      if (!q) continue;
      hit({ id: 'tube', v: i, x: x - half, y: 36, w: 2 * half, h: 272, title: q.id ? `Step ${s}: ${noteName(q.m!)}` : `Step ${s}: ${q.held ? 'held' : 'empty'}`, more: q.id ? 'Drag up / down: the note. Click: empty it' : 'Click: pour a note in. Drag up / down: pour it and choose which' });
      if (q.id) hit({ id: 'accent', v: i, x: x - half, y: 310, w: 2 * half, h: 42, title: `Accent: ${q.accent ? 'on' : 'off'}`, more: 'Click: this note bites. A few in a row climb higher and higher', cursor: 'pointer' });
      if (q.m != null) hit({ id: 'pipe', v: i, x: x + 4, y: 354, w: TUBE.step - 8, h: 40, title: `Slide: ${q.pipe ? 'on' : 'off'}`, more: 'Click: a pipe to the next tube. The note slides into the next one, or is held through an empty one', cursor: 'pointer' });
    }
  }
  function flame(x: number, y: number, r: number) {
    g.moveTo(x, y);
    g.bezierCurveTo(x - r * 1.1, y - r * 0.2, x - r * 0.7, y - r * 1.1, x, y - r * 2);
    g.bezierCurveTo(x + r * 0.7, y - r * 1.1, x + r * 1.1, y - r * 0.2, x, y);
  }

  // ---- the scope on the wall: saw → square ----
  function drawScope(v: Float32Array | null) {
    const w = io.live('wave'), b = { x: 84, y: 436, w: 220, h: 140 };
    still('scope', [w], b, () => {
      neon(C.glass, 2, 5, 0.95, () => { g.roundRect(b.x + 6, b.y + 6, 208, 122, 14); poly([b.x + 40, b.y + 128], [b.x + 32, b.y + 138]); poly([b.x + 180, b.y + 128], [b.x + 188, b.y + 138]); });
      neon(C.scope, 1, 0, 0.22, () => { poly([b.x + 16, b.y + 67], [b.x + 204, b.y + 67]); poly([b.x + 110, b.y + 16], [b.x + 110, b.y + 118]); });
      neon(C.scope, 2.4, 10, 1, () => {
        for (let k = 0; k <= 96; k++) {
          const u = ((k / 96) * 2.5) % 1, y = (1 - w) * (2 * u - 1) + w * (u < 0.5 ? 0.8 : -0.8), pt: [number, number] = [b.x + 18 + (k / 96) * 184, b.y + 67 - 36 * y];
          if (k) g.lineTo(...pt); else g.moveTo(...pt);
        }
      });
    });
    const x = b.x + 18 + ((t * 0.5) % 1) * 184;
    fill(C.scope, 0.3 + clamp((v?.[7] ?? 0) * 3) * 0.6, () => oval(x, b.y + 118, 3.5));
    hit({ id: 'scope', x: b.x, y: b.y, w: b.w, h: b.h, title: `Scope: ${io.text('wave')} square`, more: 'Drag left / right: a buzzing saw → a hollow square. Click: tune and sub', cursor: 'ew-resize' });
  }

  // ---- the flask: a new line ----
  function drawFlask(dt: number) {
    wobble *= Math.exp(-dt * 3.2);
    const blank = !io.pattern().notes.length, a = Math.sin(t * 34) * 0.16 * wobble + (blank ? Math.sin(t * 3) * 0.035 : 0), x = 212, y = BENCH - 2;
    g.save();
    g.translate(x, y);
    g.rotate(a);
    fill(C.accent, 0.3 + 0.4 * wobble, () => poly([-44, -38], [44, -38], [62, -6], [-62, -6]));
    neon(C.accent, 1.8, 5 + 10 * wobble, 0.95, () => { poly([-44, -38], [-15, -38 + Math.sin(t * 2) * 3], [15, -38 - Math.sin(t * 2) * 3], [44, -38]); });
    neon(C.glass, 2, blank ? 10 : 5, 1, () => { poly([-15, -138], [-15, -92], [-68, -8], [-60, 0], [60, 0], [68, -8], [15, -92], [15, -138]); poly([-22, -138], [22, -138]); });
    word('?', 0, -50, C.ink, 34);
    fill(C.accent, 0.9, () => { for (let k = 0; k < 4; k++) { const u = (t * (0.25 + wobble) + k * 0.27) % 1; oval(Math.sin(k * 5 + t) * 7 * (1 - u * 0.5), -40 - u * 120, 3 + k % 2); } });
    g.restore();
    hit({ id: 'flask', x: x - 74, y: y - 150, w: 148, h: 150, title: 'Shake it: a new line', more: 'Click: fills the tubes with a new acid line in the song’s key. Undo brings the old one back', cursor: 'pointer' });
  }

  // ---- the burner: dirt ----
  function drawBurner(v: Float32Array | null) {
    const b = io.live('burn'), x = 420, kind = Math.round(io.base('kind')), loud = clamp((v?.[7] ?? 0) * 4);
    still('burner', [], { x: 340, y: 620, w: 160, h: 150 }, () => neon(C.glass, 2, 5, 0.95, () => {
      poly([x - 52, BENCH - 2], [x - 44, BENCH - 16], [x + 44, BENCH - 16], [x + 52, BENCH - 2]);
      poly([x - 11, BENCH - 16], [x - 11, 650], [x + 11, 650], [x + 11, BENCH - 16]);
      g.roundRect(x - 17, 690, 34, 22, 5);
      g.moveTo(x - 44, BENCH - 9); g.quadraticCurveTo(x - 74, BENCH - 40, x - 62, BENCH - 4);
    }));
    const h = 14 + 62 * b + 10 * b * loud, w = (k: number) => Math.sin(t * (9 + k * 3) + k) * (2 + 7 * b);
    if (b > 0.02) still('heat', [], { x: 290, y: 460, w: 260, h: 260 }, () => pool(C.flame, 0.4, x, 600, 125), b);
    const tongue = (k: number, r: number, hh: number) => { g.moveTo(x - r, 648); g.bezierCurveTo(x - r * 1.7 + w(k), 648 - hh * 0.5, x - r * 0.3 + w(k + 1), 648 - hh * 0.8, x + w(k + 2), 648 - hh * 2); g.bezierCurveTo(x + r * 0.5 + w(k + 1), 648 - hh * 0.9, x + r * 1.7 + w(k), 648 - hh * 0.5, x + r, 648); };
    fill(C.flame, 0.22 + 0.2 * b, () => tongue(0, 13 + 6 * b, h));
    neon(C.flame, 2, 6 + 8 * b, 0.95, () => { tongue(0, 13 + 6 * b, h); if (kind === 1) for (const q of [-1, 1]) poly([x + q * 26, 640 - h * 0.4], [x + q * 34, 632 - h * 0.7], [x + q * 25, 628 - h * 0.8], [x + q * 34, 618 - h * 1.1]); if (kind === 2) for (const q of [16, 24]) oval(x, 640 - h, q + 10 * b, 5); });
    neon(C.eye, 1.4, 0, 0.8, () => tongue(3, 6 + 2 * b, h * 0.5));
    hit({ id: 'burner', x: 344, y: 556, w: 152, h: 210, title: `Burner: drive ${io.text('burn')}`, more: 'Drag up / down: clean → on fire. Click: warm, fuzz or fold, its tone, and the level' });
  }

  // ---- the toad: the filter ----
  function drawToad(v: Float32Array | null) {
    const x = 800, set = io.live('cut'), res = io.live('res'), env = io.live('env'), open = clamp(v?.[3] ?? 0), push = clamp(v?.[2] ?? 0) * clamp((v?.[7] ?? 0) * 9), charge = clamp(v?.[4] ?? 0);
    still('toad', [], { x: 560, y: 440, w: 480, h: 335 }, () => {
      fill(C.toad, 0.09, () => { g.moveTo(578, BENCH - 4); g.bezierCurveTo(564, 700, 586, 650, 636, 606); g.bezierCurveTo(630, 560, 660, 528, 676, 520); g.quadraticCurveTo(800, 496, 924, 520); g.bezierCurveTo(940, 528, 970, 560, 964, 606); g.bezierCurveTo(1014, 650, 1036, 700, 1022, BENCH - 4); });
      neon(C.toad, 2.6, 10, 1, () => {
        // the back of its head, its sides, its hind legs
        g.moveTo(636, 606); g.bezierCurveTo(630, 560, 660, 528, 676, 520);
        g.moveTo(740, 512); g.quadraticCurveTo(800, 500, 860, 512);
        g.moveTo(924, 520); g.bezierCurveTo(940, 528, 970, 560, 964, 606);
        for (const q of [-1, 1]) {
          g.moveTo(x + q * 164, 610); g.bezierCurveTo(x + q * 214, 650, x + q * 236, 700, x + q * 222, BENCH - 4);
          g.moveTo(x + q * 150, 706); g.bezierCurveTo(x + q * 190, 690, x + q * 236, 716, x + q * 190, BENCH - 4);
          for (const d of [-26, -8, 12]) poly([x + q * 150, BENCH - 22], [x + q * (150 + d), BENCH - 3]);
          g.moveTo(x + q * 128, 690); g.quadraticCurveTo(x + q * 160, 726, x + q * 150, BENCH - 22);
          for (const d of [6, 22, 38]) poly([x + q * 200, BENCH - 16], [x + q * (200 + d), BENCH - 3]);
        }
        oval(x - 20, 536, 5, 3); oval(x + 20, 536, 5, 3);
      });
      neon(C.toad, 1.3, 0, 0.55, () => { for (const [a, b, r] of [[-120, 560, 7], [-98, 578, 4], [118, 558, 6], [92, 574, 4], [-186, 668, 8], [190, 664, 7], [-198, 700, 5], [202, 706, 5], [-172, 640, 4], [60, 530, 4], [-58, 528, 5]]) oval(x + a, b, r); });
    });
    // its throat: how far the envelope pushes; it swells with each note
    const r = 20 + 22 * env + 26 * env * push, sy = 722;
    fill(C.toad, 0.1 + 0.25 * push, () => oval(x, sy, r * 2.1, r * 0.95));
    neon(C.toad, 2, 5 + 8 * push, 0.95, () => { oval(x, sy, r * 2.1, r * 0.95); if (r > 30) oval(x, sy, r * 1.4, r * 0.62); });
    // its mouth: the filter. A thin line keeps the place you set
    const gape = (o: number) => 14 + 150 * o, lips = (o: number) => { g.moveTo(636, 606); g.quadraticCurveTo(x, 592 - 30 * o, 964, 606); g.quadraticCurveTo(x, 606 + gape(o), 636, 606); };
    fill(C.bg, 1, () => lips(open));
    fill(C.mouth, 0.16 + 0.5 * open, () => lips(open));
    if (open > 0.12) { // the tongue, and rings of resonance around it
      g.save();
      g.beginPath();
      lips(open);
      g.clip();
      fill(C.mouth, 0.75, () => oval(x, 616 + gape(open) * 0.52, 62, 9 + 26 * open));
      neon(C.ink, 1.3, 0, 0.75 * res, () => { for (let k = 0; k < 4; k++) oval(x, 612 + gape(open) * 0.2, 36 + k * 42 + ((t * 90) % 42), (12 + k * 16) * (0.4 + open)); });
      g.restore();
    }
    neon(C.mouth, 2.6, 8 + 10 * open, 1, () => lips(open));
    if (Math.abs(open - set) > 0.03) neon(C.mouth, 1.4, 0, 0.55, () => { g.moveTo(660, 610); g.quadraticCurveTo(x, 606 + gape(set * 0.86), 940, 610); });
    // its eyes watch the tube that plays, or your hand; resonance widens them, accents light them
    const p = io.pattern(), step = p.playing(), look = step >= 0 ? tubeX(step % 16) : (ptr?.x ?? 800), up = step >= 0 ? -1 : clamp(((ptr?.y ?? 500) - 500) / 300, -1, 1);
    for (const q of [-1, 1]) {
      const ex = x + q * 92, ey = 498, er = 34 + 5 * res + 4 * charge;
      if (charge > 0.05) pool(C.accent, 0.5 * charge, ex, ey, 74);
      fill(C.bg, 1, () => oval(ex, ey, er));
      fill(charge > 0.3 ? C.accent : C.eye, 0.2 + 0.4 * charge, () => oval(ex, ey, er - 5));
      neon(C.toad, 2.6, 8, 1, () => oval(ex, ey, er));
      const blink = (t + 0.06 * q) % 5.3 < 0.12;
      if (blink) neon(C.toad, 2.4, 0, 1, () => poly([ex - er + 4, ey], [ex + er - 4, ey]));
      else fill(charge > 0.3 ? C.accent : C.eye, 1, () => oval(ex + clamp((look - ex) / 500, -1, 1) * 11, ey + up * 9, 17, 6 + 5 * res));
    }
    hit({ id: 'toad', x: 610, y: 456, w: 380, h: 224, title: `Toad: cutoff ${io.text('cut')}, reso ${io.text('res')}`, more: 'Drag up / down: how wide it opens its mouth (the filter) · left / right: how much it squeals. Click: all five filter settings' });
    hit({ id: 'sac', x: 700, y: 682, w: 200, h: 82, title: `Throat: env mod ${io.text('env')}, decay ${io.text('dec')}`, more: 'Drag up / down: how far each note pushes the filter open · left / right: how long that lasts' });
  }

  // ---- the spark coil: accents ----
  function drawSpark(v: Float32Array | null) {
    const x = 1130, a = io.live('acc'), charge = clamp(v?.[4] ?? 0), on = (v?.[11] ?? 0) > 0;
    still('spark', [], { x: 1070, y: 580, w: 120, h: 190 }, () => {
      neon(C.glass, 2, 5, 0.95, () => { poly([x - 46, BENCH - 2], [x - 38, BENCH - 22], [x + 38, BENCH - 22], [x + 46, BENCH - 2]); oval(x, 612, 38, 14); });
      neon(C.spark, 1.6, 3, 0.9, () => { for (let k = 0; k < 11; k++) oval(x, 636 + k * 10.5, 19, 5, 0.08); });
    });
    if (charge > 0.03) pool(C.accent, 0.6 * charge, x, 606, 90);
    const n = 2 + Math.round(a * 5), beat = Math.floor(t * 14);
    neon(on || charge > 0.1 ? C.accent : C.spark, 1.6 + 1.6 * charge, 5 + 10 * charge, 0.45 + 0.5 * Math.max(charge, 0.4 * a), () => {
      for (let k = 0; k < n; k++) {
        const dir = -Math.PI * (0.12 + (0.76 * (k + 0.5)) / n), len = (18 + 62 * a) * (0.75 + 0.5 * charge);
        g.moveTo(x + Math.cos(dir) * 36, 610 + Math.sin(dir) * 13);
        for (let s = 1; s <= 4; s++) { const j = Math.sin(beat * 12.9 + k * 78.2 + s * 37.7) * 9, d = 30 + (len * s) / 4; g.lineTo(x + Math.cos(dir) * d - Math.sin(dir) * j, 610 + Math.sin(dir) * d + Math.cos(dir) * j); }
      }
    });
    hit({ id: 'spark', x: 1068, y: 524, w: 124, h: 240, title: `Spark coil: accent ${io.text('acc')}`, more: 'Drag up / down: how hard the flaming tubes bite: louder, sharper, and climbing when they follow each other' });
  }

  // ---- the glass spiral: slide time ----
  function drawCoil(v: Float32Array | null) {
    const x = 1270, s = io.live('slide'), turns = 3 + Math.round(s * 5), y0 = 610, y1 = 726;
    still('coil', [turns], { x: 1215, y: 570, w: 110, h: 200 }, () => {
      neon(C.glass, 1.8, 4, 0.9, () => { g.roundRect(x - 34, y0 - 14, 68, y1 - y0 + 28, 16); poly([x, y1 + 14], [x, BENCH - 2]); poly([x - 30, BENCH - 2], [x + 30, BENCH - 2]); });
      neon(C.slide, 2.2, 6, 0.95, () => { g.moveTo(x, y0 - 36); g.lineTo(x, y0 - 10); for (let k = 0; k <= turns * 12; k++) { const u = k / (turns * 12); g.lineTo(x + Math.sin(u * turns * TAU) * 24, y0 - 4 + u * (y1 - y0 + 8)); } g.lineTo(x, y1 + 26); });
    });
    const far = Math.abs(v?.[10] ?? 0), u = far > 0.05 ? 1 - clamp(far / 12) : (t * 0.22) % 1, px = x + Math.sin(u * turns * TAU) * 24, py = y0 - 4 + u * (y1 - y0 + 8);
    if (far > 0.05) pool(C.slide, 0.7, px, py, 34);
    fill(C.ink, 0.95, () => oval(px, py, far > 0.05 ? 6 : 3.6));
    hit({ id: 'coil', x: 1206, y: 572, w: 128, h: 192, title: `Glass coil: slide ${io.text('slide')}`, more: 'Drag left / right: how long a slide takes. Click: how fast a held note fades too', cursor: 'ew-resize' });
  }

  // ---- the pendulum: echo ----
  function drawClock(v: Float32Array | null, dt: number) {
    const x = 200, y = 214, e = io.live('echo'), fb = io.live('efb'), beats = [0.25, 1 / 3, 0.5, 0.75, 1, 1.5, 2][Math.round(io.base('etime'))] ?? 0.75;
    swing += (dt * Math.PI) / Math.max(0.12, beats * 0.5);
    const a = Math.sin(swing) * (0.12 + 0.5 * e), len = 104, heard = clamp((v?.[5] ?? 0) * 6);
    const end = (b: number): [number, number] => [x + Math.sin(b) * len, y + Math.cos(b) * len];
    neon(C.clock, 1.2, 0, 0.14 + 0.4 * e, () => { for (let k = 1; k <= 1 + Math.round(fb * 4); k++) { const b = Math.sin(swing - k * 0.42) * (0.12 + 0.5 * e); oval(...end(b), 13 - k); } });
    neon(C.glass, 2, 5, 0.95, () => { poly([x - 40, y - 4], [x + 40, y - 4]); poly([x, y - 4], end(a)); });
    fill(C.clock, 0.25 + 0.6 * Math.max(e * 0.4, heard), () => oval(...end(a), 14));
    neon(C.clock, 2, 6 + 8 * heard, 1, () => oval(...end(a), 14));
    hit({ id: 'clock', x: 110, y: 200, w: 180, h: 142, title: `Pendulum: echo ${io.text('echo')}, repeats ${io.text('efb')}`, more: 'Drag up / down: how loud the echo is · left / right: how often it comes back. Click: its time, in step with the song' });
  }

  // ---- the drain in the wall: reverb ----
  function drawDrain(v: Float32Array | null) {
    const x = 1450, y = 640, w = io.live('duct'), size = io.live('dsize'), heard = clamp((v?.[6] ?? 0) * 8), r = 72;
    still('drain', [size], { x: 1366, y: 556, w: 168, h: 168 }, () => {
      neon(C.duct, 2.4, 6, 0.95, () => { oval(x, y, r); oval(x, y, r - 10); });
      neon(C.duct, 1.2, 0, 0.5, () => { for (let k = 1; k <= 2 + Math.round(size * 4); k++) oval(x + k * 2, y + k * 2, (r - 12) * (1 - k / (3.4 + size * 4))); });
      neon(C.duct, 2, 0, 0.8, () => { for (const d of [-36, -12, 12, 36]) { const h = Math.sqrt((r - 10) ** 2 - d * d); poly([x + d, y - h], [x + d, y + h]); } });
    });
    if (w > 0.01) neon(C.duct, 1.8, 6, 0.25 + 0.7 * Math.max(heard, w * 0.4), () => { for (let k = 0; k < 3; k++) { const u = (t * 0.35 + k / 3) % 1; oval(x, y, r + 4 + u * 26 * (0.4 + w), undefined, 0, -2.5, -0.65); } });
    // someone lives there
    const seen = (t % 9) > 5.6 && (t % 9) < 8.4;
    if (seen) fill(C.eye, 0.9, () => { oval(x - 2 - 9, y + 14, 3.6, 2.4); oval(x - 2 + 9, y + 14, 3.6, 2.4); });
    hit({ id: 'drain', x: 1366, y: 556, w: 168, h: 168, title: `Drain: reverb ${io.text('duct')}, ${io.text('dsize')}`, more: 'Drag up / down: how much of the sound goes down the drain and comes back · left / right: how big it is down there' });
  }

  // ---- the flies: LFOs ----
  function drawFly(x: number, y: number) {
    const f = Math.sin(t * 60) * 0.5;
    neon(C.fly, 1.6, 5, 0.95, () => { oval(x, y, 11, 6.5, -0.15); oval(x + 13, y - 3, 5); oval(x - 5, y - 11, 13, 4.5, 0.75 + f); oval(x + 3, y - 12, 13, 4.5, -0.95 - f); poly([x - 5, y + 6], [x - 8, y + 12]); poly([x + 3, y + 6], [x + 4, y + 12]); });
    fill(C.accent, 0.95, () => oval(x + 14, y - 4, 2.4));
  }
  function drawFlies(v: Float32Array | null) {
    FLIES.forEach((f, i) => {
      const x = FLY_X[i], wave = LFO_WAVE[Math.round(io.base(f + 'w'))], out = v?.[8 + i] ?? 0;
      still('path' + i, [io.base(f + 'w')], { x: x - 62, y: 800, w: 124, h: 80 }, () => {
        neon(C.fly, 1.3, 0, 0.5, () => { for (let k = 0; k <= 48; k++) { const q: [number, number] = [x - 58 + (k / 48) * 116, FLY_Y - 6 - 13 * wave(((k / 48) * 2) % 1)]; if (k) g.lineTo(...q); else g.moveTo(...q); } });
        word('LFO ' + (i + 1), x - 26, FLY_Y + 34, C.fly, 18);
      });
      if (!(drag?.moved && drag.hit.id === 'fly' && drag.hit.v === i)) drawFly(x, FLY_Y - 14 - 13 * out);
      hit({ id: 'fly', v: i, x: x - 68, y: 794, w: 136, h: 84, title: `Fly: LFO ${i + 1}`, more: 'Pick it up and drop it on anything you can drag: it moves that thing up and down, at its own speed or in time. Click: its settings', cursor: 'grab' });
    });
  }
  /** Each link: a small round mark next to what it moves, filled as far as the amount. */
  function drawLinks() {
    const used: Record<string, number> = {};
    io.links().forEach((l, i) => {
      const home = HOME[l.id], [x0, y] = LINKS_AT[home] ?? [40, 40], x = x0 + 32 * (used[home] = (used[home] ?? -1) + 1), n = FLIES.indexOf(l.src) + 1;
      fill(C.bg, 0.9, () => oval(x, y, 13));
      neon(C.fly, 1.2, 0, 0.5, () => oval(x, y, 12));
      neon(C.fly, 3, 4, 1, () => { const a = Math.max(0.04, Math.abs(l.depth)) * TAU; g.arc(x, y, 12, -Math.PI / 2, -Math.PI / 2 + (l.depth < 0 ? -a : a), l.depth < 0); });
      word(String(n), x, y + 6, C.fly, 17);
      hit({ id: 'link', v: i, x: x - 16, y: y - 16, w: 32, h: 32, title: `LFO ${n} → ${io.name(l.id)}: ${Math.round(l.depth * 100)}%`, more: 'Drag up / down: how much (below 0 = the other way). Double-click: remove it' });
      if (drag?.hit.id === 'link' && drag.hit.v === i && drag.moved) word(`${io.name(l.id)} ${Math.round(l.depth * 100)}%`, clamp(x, 110, W - 110), y - 24, C.ink, 22);
    });
  }

  const targets = (src: Fly, h: Hit) => (HOLDS[h.id === 'fly' ? FLIES[h.v!] : h.id] ?? []).filter((id) => io.canLink(src, id));
  const opens = (h: Hit) => h.id === 'fly' || !!DRAG[h.id]?.detail;
  /** What is under the pointer lights up; ⋯ = a click opens more (contract P10); a drag shows its value. */
  function drawPointer() {
    const seen = ptr && under(ptr), carry = drag?.moved && drag.hit.id === 'fly' ? FLIES[drag.hit.v!] : null;
    const dots = (h: Hit, a: number) => moreDots(g, h.x + h.w - 18, h.y + 14, scene.scale(), css(C.ink), css(C.bg), a);
    hinted = null;
    if (!carry && !io.calm()) {
      if (noHover()) for (const h of hits) if (opens(h) && h.id !== 'sac') dots(h, 0.4);
      if (seen && !drag) {
        if (opens(seen)) hinted = seen.id;
        if (!['tube', 'link'].includes(seen.id)) neon(C.ink, 1.2, 5, 0.35, () => g.roundRect(seen.x, seen.y, seen.w, seen.h, 14));
        else if (seen.id === 'tube') neon(C.ink, 1.2, 0, 0.35, () => g.roundRect(seen.x + 4, TUBE.top - 6, seen.w - 8, TUBE.bottom - TUBE.top + 14, 16));
        if (opens(seen)) dots(seen, 1);
      }
    }
    if (carry && ptr) {
      const ids = seen ? targets(carry, seen) : [];
      if (ids.length) {
        neon(C.ink, 2, 12, 0.9, () => g.roundRect(seen!.x - 4, seen!.y - 4, seen!.w + 8, seen!.h + 8, 14));
        word(ids.map(io.name).join(' · '), clamp(ptr.x, 200, W - 200), Math.max(30, ptr.y - 40), C.ink, 22);
      }
      drawFly(ptr.x, ptr.y);
    }
    if (drag?.moved && DRAG[drag.hit.id]) {
      const d = DRAG[drag.hit.id], b = hits.find((h) => h.id === drag!.hit.id)!;
      word([d.param, d.side].filter((x) => x && (x === d.param || Math.abs(io.base(x) - drag!.from[x]) > 0.005)).map((x) => io.text(x!)).join(' · '), b.x + b.w / 2, Math.max(24, b.y - 10), C.ink, 24);
    }
    if (drag?.note != null && drag.hit.id === 'tube') word(noteName(drag.note), tubeX(drag.hit.v!), 28, C.ink, 26);
  }

  // ---- the pointer ----
  const toLocal = (e: PointerEvent) => { const s = pointerSpace(cv); return { x: s.fx(e) * W, y: s.fy(e) * H }; };
  const under = (p: { x: number; y: number }) => { for (let i = hits.length - 1; i >= 0; i--) { const h = hits[i]; if (p.x >= h.x && p.x <= h.x + h.w && p.y >= h.y && p.y <= h.y + h.h) return h; } return null; };
  let tipped = '';
  const tip = (h: Hit | null) => {
    const k = h ? h.title + h.more : '';
    if (k === tipped) return;
    tipped = k;
    io.tip(h && { title: h.title, more: h.more, box: h });
  };
  const linkAt = (h: Hit | null) => (h?.id === 'link' ? io.links()[h.v!] : undefined);
  /** While the song plays it already sounds; stopped, you hear the note you pour. */
  const hear = (m: number | null) => {
    if (!drag && m != null) return;
    const p = io.pattern();
    if (drag?.heard != null) p.audition(drag.heard, false);
    if (drag) drag.heard = undefined;
    if (m != null && drag && p.playing() < 0) { p.audition(m, true); drag.heard = m; }
  };
  const stepOf = (h: Hit) => page * 16 + h.v!;
  const tubeAt = (i: number) => tubesOf(io.pattern().notes, io.pattern().len)[i];
  const down = (e: PointerEvent) => {
    if (e.button || drag) return;
    const p = toLocal(e), h = under(p);
    tip(null);
    io.open(null, p);
    if (!h) return;
    io.wake();
    try { cv.setPointerCapture(e.pointerId); } catch { /* a pretend pointer in a test */ }
    const d = DRAG[h.id];
    drag = { hit: h, x: p.x, y: p.y, moved: false, from: Object.fromEntries([d?.param, d?.side].filter(Boolean).map((id) => [id, io.base(id!)])) };
    if (h.id === 'link') drag.depth = linkAt(h)?.depth ?? 0;
    else if (h.id === 'tube') {
      const q = tubeAt(stepOf(h));
      if (q?.id) { drag.note = drag.from.note = q.m!; hear(q.m); }
    } else if (d) io.touch(d.param ?? d.side ?? null);
  };
  const move = (e: PointerEvent) => {
    const p = (ptr = toLocal(e));
    if (!drag) {
      const h = under(p);
      cv.style.cursor = h ? (h.cursor ?? 'ns-resize') : '';
      return tip(h);
    }
    const dx = p.x - drag.x, dy = drag.y - p.y, h = drag.hit, d = DRAG[h.id];
    if (!drag.moved && Math.hypot(dx, dy) < 9) return;
    drag.moved = true;
    if (h.id === 'fly') cv.style.cursor = 'grabbing';
    else if (h.id === 'link') io.setDepth(h.v!, clamp(drag.depth! + dy / 150, -1, 1));
    else if (h.id === 'tube') {
      const pat = io.pattern(), i = stepOf(h);
      drag.from.note ??= snapToKey(brush, io.songKey());
      const m = snapToKey(Math.round(clamp(drag.from.note + dy / 9, LOW, HIGH)), io.songKey());
      if (m === drag.note) return;
      const id = tubeAt(i)?.id;
      if (id) pat.update(id, { m }); else if (drag.note == null) pour(pat, i, m);
      brush = drag.note = m;
      hear(m);
    } else if (d) {
      if (d.param) io.set(d.param, clamp(drag.from[d.param] + dy / 300));
      if (d.side) io.set(d.side, clamp(drag.from[d.side] + (Math.sign(dx) * Math.max(0, Math.abs(dx) - (d.param ? 40 : 0))) / 400)); // sideways only when meant
    }
  };
  const up = (e: PointerEvent) => {
    if (!drag) return;
    const { hit: h, moved } = drag, p = toLocal(e), sure = !moved && e.type !== 'pointercancel', pat = io.pattern();
    if (sure && h.id === 'tube' && !tubeAt(stepOf(h))?.id) {
      const m = snapToKey(brush, io.songKey());
      pour(pat, stepOf(h), m);
      hear(m);
      const held = drag.heard;
      if (held != null) setTimeout(() => pat.audition(held, false), 160);
      drag.heard = undefined;
    } else if (sure && h.id === 'tube') {
      brush = drag.note ?? brush;
      empty(pat, stepOf(h));
    }
    hear(null);
    drag = null;
    if (e.pointerType === 'touch') ptr = null; // the finger is gone
    io.touch(null);
    if (h.id === 'fly' && moved && e.type !== 'pointercancel') {
      const src = FLIES[h.v!], to = under(p), ids = to ? targets(src, to) : [];
      if (ids.length) io.drop(src, ids, p);
      return;
    }
    if (!sure) return;
    if (h.id === 'accent') flipAccent(pat, stepOf(h));
    else if (h.id === 'pipe') flipPipe(pat, stepOf(h), pat.len);
    else if (h.id === 'page') { page = (page + 1) % pages(); chosen = true; }
    else if (h.id === 'flask') { wobble = 1; pat.replace(shake(pat.len, io.songKey())); }
    else if (h.id === 'fly') io.open(FLIES[h.v!], { x: h.x + h.w / 2, y: h.y });
    else if (DRAG[h.id]?.detail) io.open(DRAG[h.id].detail!, { x: h.x + h.w / 2, y: h.y });
  };
  const leave = () => { if (!drag) { ptr = null; tip(null); } };
  const dbl = (e: MouseEvent) => { const h = under(toLocal(e as PointerEvent)); if (linkAt(h)) { tip(null); io.unlink(h!.v!); } };
  cv.addEventListener('dblclick', dbl);
  cv.addEventListener('pointerdown', down);
  cv.addEventListener('pointermove', move);
  cv.addEventListener('pointerup', up);
  cv.addEventListener('pointercancel', up);
  cv.addEventListener('pointerleave', leave);

  const scene: Scene = createScene(cv, { width: W, calm: () => io.calm(), draw: (pic, now) => { pens.on(pic); draw(now); } });
  return {
    spots,
    hint: () => hinted,
    destroy() {
      if (drag?.heard != null) io.pattern().audition(drag.heard, false); // the panel goes away under a held hand
      scene.destroy();
      cv.removeEventListener('pointerdown', down);
      cv.removeEventListener('pointermove', move);
      cv.removeEventListener('pointerup', up);
      cv.removeEventListener('pointercancel', up);
      cv.removeEventListener('pointerleave', leave);
      cv.removeEventListener('dblclick', dbl);
    },
  };
}

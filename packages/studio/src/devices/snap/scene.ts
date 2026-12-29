// SNAP's greenhouse (mock-up design/kit/snap.html on branch `snap`, approved; the bucket and the sundew are new).
// 1600 × 900 scene pixels, thin neon lines on black. Everything in it is a control: a drag is the big move, a click
// opens its small settings (Snap.tsx; the thing under the pointer shows ⋯), the plants play. The four bugs at the bottom
// are the envelopes (snails) and LFOs (crickets): dropped on a thing they move it, as VA_BEER's boxes do (the store's routes). The core draws the loop (`createScene`, contract G11): what
// stands still is kept as a picture, and lines glow by a wide faint stroke under the thin one (no shadowBlur).
import { createScene, moreDots, noHover } from '../../primitives/scene';
import { pointerSpace } from '../../primitives/space';
import { vines, vinesOf } from './presets';

export const W = 1600, H = 900;
export interface Box { x: number; y: number; w: number; h: number }
export type Bug = 'e1' | 'e2' | 'l1' | 'l2';
export const BUGS: Bug[] = ['e1', 'e2', 'l1', 'l2'];
export type Detail = Bug | 'plants' | 'well' | 'glow' | 'vines' | 'heat' | 'spores' | 'beer' | 'drip' | 'bloom' | 'arp';
export interface GardenIO {
  root(): HTMLElement;
  /** What you hear now (the engine's eased values), stored 0..1; choices are their index. */
  live(id: string): number;
  /** What you set. */
  base(id: string): number;
  text(id: string): string;
  set(id: string, v: number): void;
  touch(id: string | null): void;
  open(what: Detail | null, at: { x: number; y: number }): void;
  /** Links: which knobs a bug can move, dropping it (one knob: at once; more: the face asks), what is linked. */
  canLink(src: Bug, id: string): boolean;
  drop(src: Bug, ids: string[], at: { x: number; y: number }): void;
  links(): { src: Bug; id: string; depth: number }[];
  setDepth(i: number, depth: number): void;
  unlink(i: number): void;
  name(id: string): string;
  play(note: number, vel: number): void;
  stop(note: number): void;
  /** The C the first plant plays. */
  low(): number;
  /** The engine's pictures of the sound (devices/snap.rs `viz`), or null while it is off. */
  viz(): Float32Array | null;
  wake(): void;
  calm(): boolean;
  tip(t: { title: string; more: string; box: Box } | null): void;
}
export interface Garden {
  /** Where things are (tests and the manual grab them). */
  spots: Record<string, { x: number; y: number }>;
  /** The thing that shows its ⋯ now. */
  hint(): string | null;
  destroy(): void;
}

type RGB = [number, number, number];
const TOKENS = ['bg', 'line', 'ink', 'mute', 'glass', 'crack', 'trap', 'jaw', 'tooth', 'pitcher', 'moon', 'mush', 'spore', 'vine', 'leaf', 'fog', 'fly', 'lamp', 'beer', 'slug', 'jar', 'moth', 'water', 'dew', 'stone', 'snail', 'cricket'] as const;
type Token = (typeof TOKENS)[number];
const NOTE = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'];
const JARS = [['1', 'one note'], ['Maj', 'major'], ['min', 'minor'], ['7', 'seventh'], ['sus', 'suspended fourth'], ['add9', 'add nine'], ['m7', 'minor seventh']];
const VOICING = ['Close', 'Open', 'Wide'];
const PATHS = [['↑', 'up'], ['↓', 'down'], ['?', 'random'], ['123', 'in the order you played']];
const RATE = ['1/8', '1/16', '1/16 T', '1/32'];
const SHELF = { x0: 330, x1: 1270, y: 590 };
const FLOOR = 760;
const VINE_X = [505, 715, 885, 1015, 1185];
const clamp = (x: number, a = 0, b = 1) => Math.max(a, Math.min(b, x));
const TAU = Math.PI * 2;
const trapX = (pc: number) => SHELF.x0 + 40 + (pc * (SHELF.x1 - SHELF.x0 - 80)) / 11;

interface Hit { id: string; v?: number; x: number; y: number; w: number; h: number; title: string; more: string; cursor?: string }
/** A plant on the shelf: its head, its foot, how far it leans, how hard it snaps (0..1). */
interface Plant { hx: number; hy: number; x: number; y0: number; a: number; s: number }
/** A drag: `param` up / down, `side` sideways. */
const DRAG: Record<string, { param?: string; side?: string; detail?: Detail }> = {
  moon: { param: 'tone' }, plants: { detail: 'plants' }, well: { param: 'well', side: 'wsize', detail: 'well' }, glow: { param: 'cut', side: 'res', detail: 'glow' }, vines: { detail: 'vines' }, heat: { param: 'heat', detail: 'heat' }, moth: { side: 'strum' },
  spores: { param: 'spores', side: 'width', detail: 'spores' }, beer: { param: 'drift', detail: 'beer' }, fog: { param: 'fog' }, drip: { param: 'drip', side: 'dfb', detail: 'drip' }, bloom: { param: 'bloom', detail: 'bloom' },
};

/** What a bug dropped on a thing can move there (its choices are left out: `canLink`). */
const HOLDS: Record<string, string[]> = {
  moon: ['tone'], plants: ['thick', 'sub', 'air', 'bite'], glow: ['cut', 'res', 'fenv', 'fdec', 'breath', 'brate'], vines: ['atk', 'dec', 'sus', 'rel'], heat: ['heat', 'lowcut', 'lvl'], moth: ['strum'],
  spores: ['spores', 'width'], beer: ['drift', 'vib'], fog: ['fog'], drip: ['drip', 'dfb'], bloom: ['bloom', 'bring'], well: ['well', 'wsize', 'wtone', 'wpre'], lantern: ['gate'],
  e1: ['e1A', 'e1D', 'e1S', 'e1R'], e2: ['e2A', 'e2D', 'e2S', 'e2R'], l1: ['l1r'], l2: ['l2r'],
};
const SAME: Record<string, string> = { trap: 'plants', rate: 'lantern' };
const HOME = Object.fromEntries(Object.entries(HOLDS).flatMap(([k, ids]) => ids.map((id) => [id, k])));
/** Where each thing's links sit; more of them line up to the right. */
const LINKS_AT: Record<string, [number, number]> = {
  moon: [1196, 118], plants: [1292, 626], glow: [150, 783], vines: [752, 285], heat: [1356, 300], moth: [1356, 386], spores: [1040, 783], beer: [760, 783], fog: [34, 783], drip: [1376, 783], bloom: [462, 783], well: [606, 783],
  lantern: [646, 283], e1: [444, 880], e2: [604, 880], l1: [1084, 880], l2: [1244, 880],
};
const BUG_X = [400, 560, 1040, 1200], BUG_Y = 838;
const LFO_WAVE = [(p: number) => Math.sin(p * TAU), (p: number) => 1 - 4 * Math.abs(((p + 0.75) % 1) - 0.5), (p: number) => 1 - 2 * p, (p: number) => (p < 0.5 ? 1 : -1), (p: number) => [0.5, -0.7, 0.9, -0.2][Math.floor(p * 4) % 4]];

export function createGarden(cv: HTMLCanvasElement, io: GardenIO): Garden {
  const C = {} as Record<Token, RGB>;
  let font = 'sans-serif', glowDial = 1, look = '';
  const readPal = () => {
    const el = io.root(), probe = document.createElement('span');
    probe.style.display = 'none';
    el.appendChild(probe);
    for (const k of TOKENS) {
      probe.style.color = '';
      probe.style.color = `var(--dev-snap-${k})`;
      const m = getComputedStyle(probe).color.match(/[\d.]+/g);
      C[k] = m && m.length >= 3 ? [+m[0], +m[1], +m[2]] : [128, 128, 128];
    }
    probe.remove();
    const cs = getComputedStyle(el), g = parseFloat(cs.getPropertyValue('--fwm-glow'));
    font = cs.getPropertyValue('--fwm-font-ui').trim() || 'sans-serif';
    glowDial = Number.isFinite(g) ? Math.min(1.5, g) : 1;
    look = JSON.stringify(C) + font + glowDial;
  };

  // ---- pens: `g` is the picture being drawn ----
  let g = null as unknown as CanvasRenderingContext2D;
  const css = (c: RGB, a = 1) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;
  /** Stroke what `path` traces: a wide faint line under a thin one. */
  const neon = (c: RGB, thin: number, glow: number, a: number, path: () => void) => {
    const w = thin * Math.max(1.15, Math.min(2, 0.85 / (scene.scale() || 1))); // about a screen pixel in a small panel too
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
  };
  const fill = (c: RGB, a: number, path: () => void) => {
    g.beginPath();
    path();
    g.fillStyle = css(c, a);
    g.fill();
  };
  const poly = (...pts: [number, number][]) => pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
  const oval = (x: number, y: number, rx: number, ry = rx, rot = 0, a0 = 0, a1 = TAU) => {
    g.moveTo(x + rx * Math.cos(a0) * Math.cos(rot) - ry * Math.sin(a0) * Math.sin(rot), y + rx * Math.cos(a0) * Math.sin(rot) + ry * Math.sin(a0) * Math.cos(rot));
    g.ellipse(x, y, rx, ry, rot, a0, a1);
  };
  /** A soft pool of light. */
  const pool = (c: RGB, a: number, x: number, y: number, r: number) => {
    if (a * glowDial < 0.01) return;
    const gr = g.createRadialGradient(x, y, 0, x, y, r);
    gr.addColorStop(0, css(c, a * Math.min(1, glowDial)));
    gr.addColorStop(1, css(c, 0));
    g.fillStyle = gr;
    g.fillRect(x - r, y - r, 2 * r, 2 * r);
  };
  const word = (t: string, x: number, y: number, c: RGB, size = 15, align: CanvasTextAlign = 'center') => {
    g.fillStyle = css(c);
    g.font = `500 ${size}px ${font}`;
    g.textAlign = align;
    g.fillText(t, x, y);
  };
  /** With `alpha`: painted once and shown that strongly. For soft light, whose gradients are dear to repaint when a bug moves them. */
  const still = (name: string, key: (string | number)[], b: Box, paint: () => void, alpha?: number) =>
    scene.still(name, [look, ...key].map((v) => (typeof v === 'number' ? v.toFixed(3) : v)).join('|'), b.x, b.y, b.w, b.h, (pic) => {
      const was = g;
      g = pic;
      try { paint(); } finally { g = was; }
    }, alpha == null ? undefined : Math.min(0.999, alpha));

  // ---- what moves ----
  const snap = new Array<number>(12).fill(0);
  const mine = new Map<number, number>(); // pitch class → note, played by hand on the plants
  const fly = { x: 600, y: 312 };
  const drops: { y: number; v: number }[] = [];
  let splash = 0, dripWas = 0;
  const rnd = (i: number) => { const x = Math.sin(i * 12.9898) * 43758.5453; return x - Math.floor(x); };
  const spore = Array.from({ length: 46 }, (_, i) => ({ a: rnd(i) * TAU, r: 40 + rnd(i + 99) * 170, s: 0.3 + rnd(i + 200), y: rnd(i + 300) }));
  const spots: Garden['spots'] = {};
  let hits: Hit[] = [], last = 0, frames = 0, t = 0;
  /** The pointer over the greenhouse. */
  let ptr: { x: number; y: number } | null = null, hinted: string | null = null;
  const heard = [0, 0], rising = [false, false];
  let drag: null | { depth?: number; hit: Hit; x: number; y: number; from: Record<string, number>; vine: number; moved: boolean; note?: number } = null;
  const hit = (h: Hit) => {
    hits.push(h);
    spots[h.v == null ? h.id : h.id + h.v] = { x: h.x + h.w / 2, y: h.y + h.h / 2 };
  };
  const round = (id: string, x: number, y: number, r: number, title: string, more: string, cursor?: string) => hit({ id, x: x - r, y: y - r, w: 2 * r, h: 2 * r, title, more, cursor });

  function draw(now: number) {
    if (frames++ % 90 === 0) readPal();
    const dt = clamp((now - last) / 1000, 0, 0.1);
    last = now;
    t += dt;
    hits = [];
    const v = io.viz(), L = io.live;
    const drunk = L('drift'), arp = io.base('arp') > 0.5, pitcher = io.base('plant') > 0.5;
    for (let i = 0; i < 12; i++) {
      const to = Math.max(v?.[i] ?? 0, mine.has(i) ? 1 : 0);
      snap[i] += (to - snap[i]) * (1 - Math.exp(-dt * (to > snap[i] ? 55 : 12)));
    }
    const sway = (k: number) => Math.sin(t * (0.9 + drunk * 0.6) + k) * (1.5 + 9 * drunk);
    g.lineCap = 'round';
    g.lineJoin = 'round';

    // ---- the empty greenhouse ----
    still('house', [], { x: 0, y: 0, w: W, h: H }, () => {
      g.fillStyle = css(C.bg);
      g.fillRect(-40, -40, W + 80, H + 80);
      neon(C.glass, 2, 9, 0.85, () => {
        poly([120, FLOOR], [120, 260], [800, 60], [1480, 260], [1480, FLOOR]);
        poly([120, 260], [1480, 260]);
        poly([40, FLOOR], [1560, FLOOR]);
      });
      neon(C.glass, 1.4, 0, 0.5, () => {
        poly([120, 510], [1480, 510]);
        for (let k = 1; k < 8; k++) {
          const x = 120 + k * 170;
          poly([x, FLOOR], [x, 260], [x, 260 - (x < 800 ? x - 120 : 1480 - x) * (200 / 680)]);
        }
      });
      neon(C.crack, 1.2, 5, 0.65, () => {
        poly([420, 172], [455, 205], [440, 230], [480, 255]);
        poly([455, 205], [500, 195]);
        poly([1300, 400], [1340, 440], [1320, 470], [1365, 500]);
        poly([1385, 232], [1412, 248], [1400, 262]); // where the rain comes in
        poly([1412, 248], [1440, 246]);
      });
      // the shelf and its pots: they never move, so they are part of this one picture
      neon(C.glass, 2.5, 6, 0.9, () => { poly([SHELF.x0, SHELF.y], [SHELF.x1, SHELF.y]); poly([SHELF.x0 + 20, SHELF.y], [SHELF.x0 + 20, FLOOR]); poly([SHELF.x1 - 20, SHELF.y], [SHELF.x1 - 20, FLOOR]); });
      neon(C.glass, 1.4, 0, 0.9, () => { for (let i = 0; i < 12; i++) { const x = trapX(i); poly([x - 16, SHELF.y], [x - 22, SHELF.y - 30], [x + 22, SHELF.y - 30], [x + 16, SHELF.y]); } });
      NOTE.forEach((n, i) => word(n, trapX(i), SHELF.y + 26, C.mute, 21));
    });

    // ---- the moon: tone ----
    const tone = L('tone');
    still('moon', [tone], { x: 1030, y: 70, w: 160, h: 160 }, () => {
      const x = 1110, y = 150, r = 50;
      pool(C.moon, 0.16 + 0.2 * tone, x, y, 80);
      g.save();
      g.beginPath();
      g.arc(x, y, r, 0, TAU);
      g.clip();
      fill(C.moon, 0.85, () => oval(x, y, r));
      fill(C.bg, 1, () => oval(x - r * 2.1 * (1 - Math.min(1, tone / 0.85)) - (tone >= 0.85 ? 200 : 0), y - 6, r * 1.02));
      g.restore();
      neon(C.moon, 2, 12, 0.95, () => oval(x, y, r));
      if (tone > 0.85) neon(C.moon, 1.5, 6, (tone - 0.85) / 0.15, () => {
        for (let k = 0; k < 12; k++) { const a = (k / 12) * TAU; poly([x + Math.cos(a) * 57, y + Math.sin(a) * 57], [x + Math.cos(a) * 74, y + Math.sin(a) * 74]); }
      });
    });
    round('moon', 1110, 150, 74, `Moon: tone ${io.text('tone')}`, 'Drag up / down: a thin crescent (hollow) → full (rich) → a glassy shine');

    // ---- the vines: note length ----
    const len = vinesOf(L('dec'));
    const hanging: [number, number][][] = [];
    VINE_X.forEach((x0, k) => {
      const y0 = 262, l = (50 + len * 285) * (0.75 + 0.28 * rnd(k + 7)), pts: [number, number][] = [];
      for (let s = 0; s <= 10; s++) { const u = s / 10; pts.push([x0 + Math.sin(u * 4 + k + t * 0.8) * 10 * u + sway(k) * u * 1.4, y0 + u * l]); }
      hanging.push(pts);
      hit({ id: 'vines', x: x0 - 22, y: y0, w: 44, h: l + 10, title: 'Vines: note length', more: 'Drag up / down: cut back = short plucks · grown = keys · overgrown = pads that swell in. Click: attack, decay, sustain, release' });
    });

    neon(C.vine, 2, 7, 0.85, () => hanging.forEach((pts) => poly(...pts)));
    neon(C.leaf, 1.4, 0, 0.8, () => { for (const pts of hanging) for (let s = 2; s <= 10; s += 2) { const side = s % 4 ? 1 : -1; oval(pts[s][0] + side * 9, pts[s][1], 9, 4, side * 0.6); } });

    // ---- the heat lamp: drive, and the moth around it: strum ----
    const heat = L('heat'), lx = 1300 + sway(3) * 0.8, ly = 330;
    if (heat > 0.01) still('warmth', [], { x: 1090, y: 130, w: 420, h: 420 }, () => pool(C.lamp, 0.3, 1300, 340, 210), heat);
    neon(C.lamp, 2, 6, 0.95, () => { poly([1300, 262], [lx, ly - 30]); poly([lx - 34, ly], [lx - 16, ly - 30], [lx + 16, ly - 30], [lx + 34, ly], [lx - 34, ly]); });
    fill(C.lamp, 0.25 + 0.75 * heat, () => oval(lx, ly + 8, 10 + 6 * heat));
    round('heat', lx, ly - 6, 40, `Heat lamp: drive ${io.text('heat')}`, 'Drag up / down: cool → hot. The hotter, the warmer and dirtier. Click: low cut and level too');
    const strum = L('strum'), /* below the lamp, so it never takes the lamp's click */ ma = t * (2.2 - strum), mr = 46 + 80 * strum, mx = lx + Math.cos(ma) * mr, my = ly + 72 + Math.sin(ma * 1.3) * mr * 0.25, wing = 5 + Math.sin(t * 22) * 2.8;
    neon(C.moth, 1.5, 6, 0.9, () => { oval(mx - 7, my, 8, wing, -0.5); oval(mx + 7, my, 8, wing, 0.5); });
    round('moth', mx, my, 28, `Moth: strum ${io.text('strum')}`, 'Drag left / right: the notes of a chord snap one after another, as it flies past', 'ew-resize');

    // ---- the seed jars: chords from one key ----
    const chord = Math.round(io.base('chord')), voicing = Math.round(io.base('voicing')), lead = io.base('lead') > 0.5;
    still('jars', [chord, voicing, String(lead)], { x: 140, y: 350, w: 340, h: 135 }, () => {
      neon(C.glass, 2, 5, 0.9, () => poly([150, 420], [470, 420]));
      JARS.forEach(([name], i) => {
        const x = 175 + i * 45, on = chord === i, c = on ? C.jar : C.glass;
        neon(c, on ? 2.2 : 1.4, on ? 12 : 0, on ? 1 : 0.8, () => { g.roundRect(x - 16, 374, 32, 46, 6); poly([x - 12, 370], [x + 12, 370]); });
        if (on) fill(C.jar, 0.6, () => { for (let s = 0; s < 5; s++) oval(x - 8 + (s % 2) * 14, 410 - Math.floor(s / 2) * 12, 3); });
        word(name, x, 440, on ? C.jar : C.mute, 18);
      });
      [[VOICING[voicing], voicing > 0], ['Smooth', lead]].forEach(([name, on], i) => {
        const x = 192 + i * 88, c = chord && on ? C.jar : C.glass;
        neon(c, chord && on ? 1.8 : 1.2, chord && on ? 8 : 0, chord ? 1 : 0.5, () => g.roundRect(x - 40, 451, 80, 27, 6));
        word(name as string, x, 471, chord && on ? C.jar : C.mute, 18);
      });
    });
    JARS.forEach(([, name], i) => hit({ id: 'jar', v: i, x: 153 + i * 45, y: 364, w: 44, h: 80, title: 'Seed jar: ' + name, more: i ? `Click: one key plays a whole ${name} chord` : 'Click: every key plays one note', cursor: 'pointer' }));
    hit({ id: 'voicing', x: 150, y: 449, w: 84, h: 31, title: 'Voicing: ' + VOICING[voicing], more: 'Click: how far the jar’s chord is spread: close, open, or wide over two octaves', cursor: 'pointer' });
    hit({ id: 'lead', x: 238, y: 449, w: 84, h: 31, title: `Smooth changes: ${lead ? 'on' : 'off'}`, more: 'Click: each jar chord takes the shape nearest to the last one, as hands on a keyboard would', cursor: 'pointer' });

    // ---- the firefly's lantern: the arpeggiator ----
    const nx = 600 + sway(5) * 0.6, ny = 322, mode = Math.round(io.base('mode')), rate = Math.round(io.base('rate')), oct = Math.round(io.base('oct')) + 1;
    neon(C.fly, 1.6, 5, arp ? 0.95 : 0.6, () => {
      poly([600, 262], [nx, ny - 44]);
      g.roundRect(nx - 24, ny - 44, 48, 70, 8);
      poly([nx - 30, ny - 44], [nx + 30, ny - 44]);
      poly([nx - 30, ny + 26], [nx + 30, ny + 26]);
    });
    word(RATE[rate], nx + 36, ny - 4, arp ? C.fly : C.mute, 18, 'left');
    neon(C.glass, 1, 0, 0.6, () => PATHS.forEach((_, i) => poly([nx, ny + 26], [nx - 66 + i * 44, ny + 46])));
    PATHS.forEach(([sign, name], i) => {
      const x = nx - 66 + i * 44, y = ny + 60, on = mode === i;
      neon(on && arp ? C.fly : C.glass, on ? 2 : 1.2, on && arp ? 8 : 0, on ? 1 : 0.8, () => g.roundRect(x - 19, y - 14, 38, 26, 5));
      word(sign, x, y + 5, on ? (arp ? C.fly : C.ink) : C.mute, 18);
      hit({ id: 'mode', v: i, x: x - 21, y: y - 16, w: 42, h: 30, title: 'Firefly’s path: ' + name, more: 'Click: the order in which it visits the notes you hold', cursor: 'pointer' });
    });
    for (let o = 0; o < 3; o++) (o < oct ? fill : (c: RGB, a: number, p: () => void) => neon(c, 1, 0, a, p))(o < oct ? (arp ? C.fly : C.mute) : C.glass, 0.9, () => oval(nx - 18 + o * 18, ny + 92, 5));
    hit({ id: 'oct', x: nx - 32, y: ny + 78, w: 64, h: 26, title: `Octaves: ${oct}`, more: 'Click: how far up the firefly roams', cursor: 'pointer' });
    hit({ id: 'lantern', x: nx - 30, y: ny - 52, w: 60, h: 80, title: `Firefly: arpeggiator ${arp ? 'on' : 'off'}`, more: 'Click: let it out, and it plays the notes you hold one by one. Drag up / down: faster or slower' });
    hit({ id: 'rate', x: nx + 31, y: ny - 24, w: 62, h: 30, title: 'Arpeggio: ' + RATE[rate], more: 'Drag up / down: faster or slower. Click: gate, octaves, hold' });

    // ---- the twelve plants ----
    hit({ id: 'plants', x: 1274, y: 578, w: 44, h: 24, title: 'The plants: how they sound', more: 'Click: Flytrap (warm, analog) or Pitcher (glassy, digital) and its waves, a second voice, sub, air, and the snap of each note', cursor: 'pointer' });
    const row: Plant[] = [];
    for (let pc = 0; pc < 12; pc++) {
      const x = trapX(pc), y0 = SHELF.y - 30, s = clamp(snap[pc]), a = (sway(pc * 0.7) * Math.PI) / 180, hx = x + Math.sin(a) * 70, hy = y0 - 78 * Math.cos(a);
      if (s > 0.05) { pool(C.jaw, 0.35 * s, hx, hy - 20, 68); word(NOTE[pc], x, SHELF.y + 26, C.jaw, 21); }
      row.push({ hx, hy, x, y0, a, s });
      hit({ id: 'trap', v: pc, x: x - 36, y: hy - 56, w: 72, h: SHELF.y - hy + 56, title: (pitcher ? 'Pitcher ' : 'Flytrap ') + NOTE[pc], more: 'Hold it to play. Higher up on the plant = a harder snap; Shift = an accent', cursor: 'pointer' });
    }

    drawPlants(row, pitcher);

    // ---- the firefly: from its lantern to the plant it plays ----
    const note = arp ? (v?.[12] ?? -1) : -1;
    const to = note >= 0 ? [trapX(note % 12), SHELF.y - 172 - clamp(Math.floor(note / 12) - 4, -1, 3) * 16] : arp ? [nx + Math.cos(t * 3) * 44, ny + 8 + Math.sin(t * 4) * 24] : [nx, ny - 6];
    const ease = 1 - Math.exp(-dt * 20);
    fly.x += (to[0] - fly.x) * ease;
    fly.y += (to[1] - fly.y) * ease;
    pool(C.fly, 0.5, fly.x, fly.y, 26);
    fill(C.fly, 0.95, () => oval(fly.x, fly.y, 4.5 + Math.sin(t * 12) * 1.2));

    // ---- the mushrooms: filter ----
    const cut = L('cut'), res = L('res');
    if (cut > 0.01) still('mushlight', [], { x: 0, y: 480, w: 480, h: 420 }, () => pool(C.mush, 0.32, 240, 720, 215), cut);
    still('glow', [cut, res], { x: 130, y: 650, w: 220, h: 112 }, () => {
      for (const [x, y, r] of [[180, 757, 46], [252, 758, 32], [306, 757, 40], [222, 722, 24]]) {
        const tall = r * (0.55 + 0.4 * res);
        neon(C.mush, 2, 0, 0.7, () => { poly([x - 4, y], [x - 3, y - r * 0.95]); poly([x + 4, y], [x + 3, y - r * 0.95]); });
        const cap = () => { g.ellipse(x, y - r, r, tall, 0, Math.PI, 0); g.closePath(); };
        fill(C.bg, 1, cap);
        fill(C.mush, 0.12 + 0.5 * cut, cap);
        neon(C.mush, 2, 6 + 12 * cut, 0.55 + 0.45 * cut, cap);
      }
    });
    hit({ id: 'glow', x: 134, y: 672, w: 214, h: 92, title: `Mushrooms: filter ${io.text('cut')}`, more: 'Drag up / down: dark → bright. Drag sideways: how much it sings (resonance). Click: its envelope and its breath' });

    // ---- the sundew: strings that ring along ----
    const bloom = L('bloom'), ring = clamp((v?.[16] ?? 0) * 6);
    const sx = 520, sy = 640;
    neon(C.leaf, 2, 5, 0.85, () => { g.moveTo(sx, FLOOR); g.quadraticCurveTo(sx - 10, 700, sx + sway(8) * 0.4, sy + 18); });
    const dew: [number, number][] = [];
    neon(C.dew, 1.4, 0, 0.45 + 0.5 * bloom, () => {
      for (let k = 0; k < 11; k++) {
        const a = Math.PI * (1.02 + 0.96 * (k / 10)) + Math.sin(t * 1.3 + k) * 0.05, l = (22 + 34 * bloom) * (0.86 + 0.14 * (k % 2)), x = sx + sway(8) * 0.4, y = sy + 18;
        g.moveTo(x, y);
        g.quadraticCurveTo(x + Math.cos(a) * l * 0.7, y + Math.sin(a) * l * 0.5, x + Math.cos(a) * l, y + Math.sin(a) * l);
        dew.push([x + Math.cos(a) * l, y + Math.sin(a) * l]);
      }
    });
    if (ring > 0.03) pool(C.dew, 0.5 * ring, sx, sy, 80);
    fill(C.dew, 0.4 + 0.6 * Math.max(bloom * 0.6, ring), () => dew.forEach(([x, y], k) => oval(x, y, 2.4 + 2.4 * ring * (0.6 + 0.4 * Math.sin(t * 9 + k)))));
    hit({ id: 'bloom', x: sx - 62, y: sy - 46, w: 124, h: FLOOR - sy + 46, title: `Sundew: bloom ${io.text('bloom')}`, more: 'Drag up / down: hidden strings that ring after your notes, tuned to your chord. Click: how long they ring, and their tuning' });

    // ---- the stone well: reverb ----
    const wl = L('well'), wz = L('wsize'), back = clamp((v?.[25] ?? 0) * 6), wx = 642, wy = 706;
    still('well', [wl], { x: 584, y: 640, w: 116, h: 124 }, () => {
      fill(C.stone, 0.08 + 0.1 * wl, () => { poly([wx - 44, wy], [wx - 40, FLOOR - 2], [wx + 40, FLOOR - 2], [wx + 44, wy]); g.closePath(); });
      neon(C.stone, 2, 5, 0.9, () => {
        oval(wx, wy, 44, 10);
        poly([wx - 44, wy], [wx - 40, FLOOR - 2], [wx + 40, FLOOR - 2], [wx + 44, wy]);
        poly([wx - 36, wy - 6], [wx - 36, 668]);
        poly([wx + 36, wy - 6], [wx + 36, 668]);
        poly([wx - 50, 670], [wx, 646], [wx + 50, 670], [wx - 50, 670]);
      });
      neon(C.stone, 1.1, 0, 0.5, () => { for (const [y, o] of [[727, 0], [744, 14]]) { poly([wx - 42, y], [wx + 42, y]); for (let k = -28; k <= 28; k += 28) if (Math.abs(k + o) < 40) poly([wx + k + o, y], [wx + k + o, y + 15]); } });
    });
    fill(C.water, 0.1 + 0.5 * wl, () => oval(wx, wy + 1, 38, 7.5));
    if (wl > 0.01) neon(C.water, 1.4, 5 * back, 0.25 + 0.75 * back, () => { for (let k = 0; k < 3; k++) { const u = (t * (0.9 - 0.6 * wz) + k / 3) % 1; oval(wx, wy + 1, 5 + 33 * u * (0.5 + 0.5 * wz), 1 + 6.5 * u * (0.5 + 0.5 * wz)); } });
    if (back > 0.03) pool(C.water, 0.4 * back, wx, wy - 14, 60);
    hit({ id: 'well', x: 590, y: 642, w: 104, h: FLOOR - 642, title: `Stone well: reverb ${io.text('well')}`, more: 'Your notes fall in and come back. Drag up / down: how much. Drag sideways: how big it is. Click: size, brightness and depth' });

    // ---- the beer saucer: drift ----
    const bx = 800, by = 728;
    neon(C.beer, 2, 6, 0.95, () => oval(bx, by, 70, 16));
    fill(C.beer, 0.25 + 0.55 * drunk, () => oval(bx, by - 1, 60 * (0.3 + 0.7 * drunk), 11 * (0.3 + 0.7 * drunk)));
    const slugs = Math.round(drunk * 4);
    if (slugs) neon(C.slug, 1.6, 4, 0.9, () => {
      for (let k = 0; k < slugs; k++) { const a = (k / 4) * TAU + 0.4, x = bx + Math.cos(a) * 92 + Math.sin(t * 0.4 + k) * 4, y = by + Math.sin(a) * 22 + 2; oval(x, y, 14, 6, Math.cos(a) * 0.3); poly([x + 10, y - 4], [x + 15, y - 11]); }
    });
    hit({ id: 'beer', x: bx - 100, y: by - 34, w: 200, h: 62, title: `Beer saucer: drift ${io.text('drift')}`, more: 'Drag up / down: pour more and the whole garden gets tipsy, each note its own way. Click: vibrato too' });

    // ---- the puffball: chorus ----
    const cloud = L('spores'), wide = L('width'), px = 1080, py = 730, pr = 32 + 9 * cloud, puff = 1 + 0.05 * Math.sin(t * 2);
    neon(C.spore, 2, 6 + 10 * cloud, 0.9, () => { oval(px, py, pr * puff, pr * 0.8); poly([px - 10, py - pr * 0.68], [px, py - pr * 0.9], [px + 9, py - pr * 0.68]); });
    const n = io.base('chorus') < 0.5 ? 0 : Math.round(spore.length * cloud);
    if (n) for (const [half, a] of [[0, 0.35], [1, 0.7]]) fill(C.spore, a * (0.5 + 0.5 * cloud), () => {
      for (let k = half; k < n; k += 2) { const o = spore[k]; o.a += dt * o.s * (0.4 + cloud); oval(px + (o.y - 0.5) * 460 * (0.3 + 0.7 * wide) + Math.cos(o.a) * o.r * 0.4, py - 60 - o.y * 300 + Math.sin(o.a * 1.3) * 40, 1.5 + o.s); }
    });
    hit({ id: 'spores', x: px - 54, y: py - 48, w: 108, h: 80, title: `Puffball: chorus ${io.text('spores')}`, more: 'Drag up / down: a few spores → a swirling cloud, lush and moving. Drag sideways: how wide. Click: the kind of chorus' });

    // ---- the rain through the roof and the bucket: echo ----
    const wet = L('drip'), qx = 1412, qy = 700, at = v?.[17] ?? (t * 1.6) % 1, full = L('dfb');
    if (at < dripWas - 0.4 && wet > 0.01) drops.push({ y: 262, v: 0 });
    dripWas = at;
    for (const d of drops) { d.v += dt * 1500; d.y += d.v * dt; if (d.y > qy) splash = 1; }
    while (drops.length && drops[0].y > qy) drops.shift();
    splash *= Math.exp(-dt * 5);
    const heard = clamp((v?.[15] ?? 0) * 3), lvl = qy + 50 - 36 * full;
    neon(C.water, 2, 5, 0.9, () => { poly([qx - 38, qy], [qx - 28, FLOOR - 2], [qx + 28, FLOOR - 2], [qx + 38, qy]); oval(qx, qy, 38, 9); oval(qx, qy - 2, 36, 34, 0, Math.PI * 1.08, Math.PI * 1.92); });
    fill(C.water, 0.12 + 0.3 * wet + 0.3 * heard, () => poly([qx - 38 + (lvl - qy) * 0.17, lvl], [qx + 38 - (lvl - qy) * 0.17, lvl], [qx + 28, FLOOR - 4], [qx - 28, FLOOR - 4]));
    if (wet > 0.01) {
      fill(C.water, 0.4 + 0.6 * wet, () => { oval(1412, 264 + 5 * at, 2 + 3 * at, 2 + 4 * at); for (const d of drops) oval(1412, d.y, 3, 7); });
      if (splash > 0.05) neon(C.water, 1.5, 6, splash * (0.3 + 0.7 * wet), () => { oval(qx, qy, 38 * (1 - splash) + 6, 9 * (1 - splash) + 2); poly([qx - 12, qy - 8], [qx - 20, qy - 8 - 16 * splash]); poly([qx + 12, qy - 8], [qx + 20, qy - 8 - 16 * splash]); });
    }
    hit({ id: 'drip', x: qx - 46, y: qy - 42, w: 92, h: 104, title: `Bucket: echo ${io.text('drip')}`, more: 'The rain drips in time with the song. Drag up / down: how much echo. Drag sideways: how many repeats. Click: the drip’s time' });

    // ---- the fog: tape age ----
    const fog = L('fog');
    if (fog > 0.01) {
      const top = FLOOR - 230 * fog;
      if (fog > 0.2) still('fog', [], { x: 0, y: FLOOR - 230, w: W, h: H - FLOOR + 230 }, () => {
        const y0 = FLOOR - 230, gr = g.createLinearGradient(0, y0, 0, H);
        gr.addColorStop(0, css(C.fog, 0));
        gr.addColorStop(1, css(C.fog, 0.32));
        g.fillStyle = gr;
        g.fillRect(0, y0, W, H - y0);
        g.globalCompositeOperation = 'destination-out'; // it thins out before the picture ends
        for (const [x0, x1] of [[0, 170], [W, W - 170]]) {
          const e = g.createLinearGradient(x0, 0, x1, 0);
          e.addColorStop(0, css(C.bg, 1));
          e.addColorStop(1, css(C.bg, 0));
          g.fillStyle = e;
          g.fillRect(Math.min(x0, x1), y0, 170, H - y0);
        }
      }, (fog - 0.2) * 1.25); // thinner than that nobody sees it, and it costs a picture as wide as the room
      neon(C.fog, 1.2, 4, 0.35 * fog, () => { for (let k = 0; k < 8; k++) { const x = ((k * 225 + t * (8 + 14 * rnd(k))) % (W + 240)) - 20, y = top + 40 + 26 * rnd(k + 40); g.moveTo(x - 160, y); g.quadraticCurveTo(x - 110, y - 16, x - 60, y); g.quadraticCurveTo(x - 20, y + 10, x + 20, y - 4); } });
    }
    for (const x of [0, 1290]) hit({ id: 'fog', v: x ? 1 : 0, x, y: 796, w: 310, h: 104, title: `Fog: tape age ${io.text('fog')}`, more: 'Drag up / down: clear → thick: a worn tape that wavers, dulls and crackles under your notes' });
    drawBugs(v);
    drawLinks();
    // the thing under the pointer, or under a carried bug, lights up; ⋯ = a click opens more
    const seen = ptr && under(ptr), carry = drag?.moved && drag.hit.id === 'bug' ? BUGS[drag.hit.v!] : null;
    const dots = (h: Hit, a: number) => moreDots(g, h.id === 'plants' ? h.x + h.w / 2 : h.x + h.w - 14, h.id === 'plants' ? h.y + h.h / 2 : h.y + 12, scene.scale(), css(C.ink), css(C.bg), a);
    const opens = (h: Hit) => h.id === 'lantern' || h.id === 'rate' || h.id === 'bug' || !!DRAG[h.id]?.detail;
    hinted = null;
    const door = hits.find((h) => h.id === 'plants')!, lamp = hits.find((h) => h.id === 'lantern')!;
    if (!carry && !io.calm()) {
      dots(door, seen?.id === 'plants' ? 1 : 0.6); // always there: a plant itself plays
      if (noHover()) for (const h of hits.filter((h, i) => opens(h) && h.id !== 'plants' && h.id !== 'rate' && hits.findIndex((q) => q.id === h.id && q.v === h.v) === i)) dots(h, 0.4);
      if (seen && opens(seen) && !drag) {
        hinted = seen.id;
        if (seen.id !== 'plants' && seen.id !== 'rate') {
          neon(C.ink, 1.2, 5, 0.35, () => g.roundRect(seen.x, seen.y, seen.w, seen.h, 14));
          dots(seen, 1);
        }
      }
      hit({ id: 'arpmore', x: lamp.x + lamp.w - 34, y: lamp.y, w: 40, h: 24, title: 'Arpeggiator settings', more: 'Click: rate, octaves, gate and hold', cursor: 'pointer' });
    }
    if (carry && ptr) {
      const ids = seen ? targets(carry, seen) : [];
      if (ids.length) {
        neon(C.ink, 2, 12, 0.9, () => g.roundRect(seen!.x - 4, seen!.y - 4, seen!.w + 8, seen!.h + 8, 14));
        word(ids.map(io.name).join(' · '), clamp(ptr.x, 200, W - 200), Math.max(30, ptr.y - 40), C.ink, 22);
      }
      drawBug(BUGS.indexOf(carry), ptr.x, ptr.y, 0);
    }
    if (drag?.moved && DRAG[drag.hit.id]) {
      const d = DRAG[drag.hit.id], b = hits.find((h) => h.id === drag!.hit.id && h.v === drag!.hit.v);
      if (d && b) word([d.param, d.side].filter((x) => x && (x === d.param || Math.abs(io.base(x) - drag!.from[x]) > 0.005)).map((x) => io.text(x!)).join(' · '), b.x + b.w / 2, Math.max(24, b.y - 10), C.ink, 24);
    }
  }

  const targets = (src: Bug, h: Hit) => (HOLDS[h.id === 'bug' ? BUGS[h.v!] : (SAME[h.id] ?? h.id)] ?? []).filter((id) => io.canLink(src, id));
  /** A snail (envelope) or a cricket (LFO), its feet at x, y. `chirp` 0..1: how loud it sings. */
  function drawBug(i: number, x: number, y: number, chirp: number) {
    if (i < 2) {
      neon(C.snail, 2, 5, 0.95, () => {
        g.moveTo(x - 20, y);
        g.quadraticCurveTo(x + 8, y + 1, x + 15, y - 4);
        g.quadraticCurveTo(x + 24, y - 8, x + 21, y - 15);
        poly([x + 21, y - 15], [x + 18, y - 23]);
        poly([x + 22, y - 15], [x + 26, y - 23]);
        oval(x - 2, y - 12, 12);
        for (let k = 0; k <= 14; k++) { const a = k * 0.62, r = 10 - k * 0.68, p: [number, number] = [x - 2 + Math.cos(a) * r, y - 12 + Math.sin(a) * r]; if (k) g.lineTo(...p); else g.moveTo(...p); }
      });
    } else {
      neon(C.cricket, 2, 5 + 8 * chirp, 0.95, () => {
        oval(x, y - 10, 16, 5.5, -0.12);
        oval(x + 19, y - 13, 4.5);
        poly([x - 4, y - 11], [x - 15, y - 25], [x - 21, y]);
        poly([x + 4, y - 5], [x + 7, y]);
        poly([x + 12, y - 6], [x + 16, y]);
        g.moveTo(x + 21, y - 17);
        g.quadraticCurveTo(x + 27, y - 32, x + 38, y - 30);
      });
      if (chirp > 0.05) neon(C.cricket, 1.4, 0, chirp, () => { for (const r of [12, 19]) oval(x - 12, y - 28, r * (0.8 + 0.3 * chirp), undefined, 0, -2.4, -0.8); });
    }
  }
  /** The bugs, each on the line it follows: the envelope's shape, the LFO's wave. */
  function drawBugs(v: Float32Array | null) {
    BUGS.forEach((b, i) => {
      const x0 = BUG_X[i] - 58, out = v?.[21 + i] ?? 0, L = io.live;
      if (i < 2) {
        const [A, D, S, R] = 'ADSR'.split('').map((k) => L(b + k)), wa = 6 + 28 * A, wd = 6 + 28 * D, ws = 14, wr = 6 + 28 * R, top = BUG_Y - 32, sy = BUG_Y - 32 * S;
        neon(C.snail, 1.3, 0, 0.5, () => poly([x0, BUG_Y], [x0 + wa, top], [x0 + wa + wd, sy], [x0 + wa + wd + ws, sy], [x0 + wa + wd + ws + wr, BUG_Y]));
        if (out > heard[i] + 1e-4) rising[i] = true;
        else if (out < heard[i] - 1e-4) rising[i] = false;
        heard[i] = out;
        const held = (v?.[20] ?? 0) > 0, x = out < 0.002 ? 0 : rising[i] ? wa * out : held ? wa + (S < 0.99 ? wd * clamp((1 - out) / (1 - S)) : wd) : wa + wd + ws + wr * (1 - clamp(out / Math.max(S, out)));
        drawBug(i, x0 + 14 + x * 0.85, BUG_Y - 32 * out, 0);
      } else {
        const wave = LFO_WAVE[Math.round(io.base(b + 'w'))];
        neon(C.cricket, 1.3, 0, 0.5, () => { for (let k = 0; k <= 48; k++) { const p: [number, number] = [x0 + (k / 48) * 116, BUG_Y - 14 - 13 * wave(((k / 48) * 2) % 1)]; if (k) g.lineTo(...p); else g.moveTo(...p); } });
        drawBug(i, x0 + 58, BUG_Y - 8 - 13 * out, clamp(out * 3 - 2));
      }
      const name = (i < 2 ? 'ENV ' : 'LFO ') + ((i % 2) + 1);
      word(name, BUG_X[i] - 20, BUG_Y + 34, i < 2 ? C.snail : C.cricket, 18);
      hit({ id: 'bug', v: i, x: BUG_X[i] - 68, y: 794, w: 136, h: 84, title: i < 2 ? `Snail: ${name}` : `Cricket: ${name}`, more: 'Pick it up and drop it on anything you can drag: it moves that thing ' + (i < 2 ? 'along its curve, on every note' : 'up and down, at its own speed') + '. Click: its settings', cursor: 'grab' });
    });
  }
  /** Each link: a small round mark in its bug's colour next to what it moves, filled as far as the amount. */
  function drawLinks() {
    const used: Record<string, number> = {};
    io.links().forEach((l, i) => {
      const home = HOME[l.id], [x0, y] = LINKS_AT[home] ?? [40, 40], x = x0 + 32 * (used[home] = (used[home] ?? -1) + 1), n = BUGS.indexOf(l.src), c = n < 2 ? C.snail : C.cricket;
      fill(C.bg, 0.9, () => oval(x, y, 13));
      neon(c, 1.2, 0, 0.5, () => oval(x, y, 12));
      neon(c, 3, 4, 1, () => { const a = Math.max(0.04, Math.abs(l.depth)) * TAU; g.arc(x, y, 12, -Math.PI / 2, -Math.PI / 2 + (l.depth < 0 ? -a : a), l.depth < 0); });
      word(String((n % 2) + 1), x, y + 6, c, 17);
      hit({ id: 'link', v: i, x: x - 16, y: y - 16, w: 32, h: 32, title: `${n < 2 ? 'ENV' : 'LFO'} ${(n % 2) + 1} → ${io.name(l.id)}: ${Math.round(l.depth * 100)}%`, more: 'Drag up / down: how much (below 0 = the other way). Double-click: remove it' });
      if (drag?.hit.id === 'link' && drag.hit.v === i && drag.moved) word(`${io.name(l.id)} ${Math.round(l.depth * 100)}%`, clamp(x, 110, W - 110), y - 24, C.ink, 22);
    });
  }

  /** The shelf's plants. The quiet ones are one line together (a Raspberry Pi draws 5 lines much faster than 60). */
  function drawPlants(row: Plant[], pitcher: boolean) {
    const body = pitcher ? jug : jaws, quiet = row.filter((p) => p.s <= 0.05), loud = row.filter((p) => p.s > 0.05);
    neon(C.trap, 2, 5, 0.9, () => { for (const p of row) { g.moveTo(p.x, p.y0); if (pitcher) g.quadraticCurveTo(p.x + 16, (p.y0 + p.hy) / 2 + 20, ...turned(p, 0, 26)); else g.quadraticCurveTo(p.x - 12, (p.y0 + p.hy) / 2, p.hx, p.hy); } });
    fill(pitcher ? C.pitcher : C.jaw, pitcher ? 0.14 : 0.18, () => quiet.forEach(body));
    neon(pitcher ? C.pitcher : C.trap, 2, 5, 0.95, () => quiet.forEach(body));
    for (const p of loud) {
      fill(C.jaw, 0.18 + 0.5 * p.s, () => body(p));
      neon(C.jaw, 2, 5 + 12 * p.s, 0.95, () => body(p));
    }
    if (pitcher) {
      neon(C.pitcher, 1.8, 3, 0.95, () => quiet.forEach(lid));
      if (loud.length) neon(C.jaw, 1.8, 3, 0.95, () => loud.forEach(lid));
      neon(C.tooth, 1, 0, 0.55, () => { for (const p of row) { poly(turned(p, -6, -8), turned(p, -8, 14)); poly(turned(p, 4, -8), turned(p, 5, 18)); } });
    } else neon(C.tooth, 1.1, 0, 0.8, () => { for (const p of row) for (const q of [-1, 1]) for (let k = 1; k <= 6; k++) poly(lobe(p, q, 0, (-40 * k) / 7), lobe(p, q, -q * 9, (-40 * k) / 7 - 5)); });
  }
  const turned = (p: Plant, x: number, y: number, a = p.a): [number, number] => [p.hx + x * Math.cos(a) - y * Math.sin(a), p.hy + x * Math.sin(a) + y * Math.cos(a)];
  /** A point on one half of a trap, as far open as it is. */
  const lobe = (p: Plant, side: number, x: number, y: number) => turned(p, x, y, p.a + side * ((1 - p.s) * 0.55 + 0.03));
  function jaws(p: Plant) {
    for (const q of [-1, 1]) { g.moveTo(p.hx, p.hy); g.bezierCurveTo(...lobe(p, q, q * 28.8, -4.8), ...lobe(p, q, q * 28.8, -36.8), ...lobe(p, q, 0, -40)); g.closePath(); }
  }
  function jug(p: Plant) {
    const at = (x: number, y: number) => turned(p, x, y);
    g.moveTo(...at(-15, -20));
    g.bezierCurveTo(...at(-12, -4), ...at(-24, 24), ...at(0, 27));
    g.bezierCurveTo(...at(24, 24), ...at(12, -4), ...at(15, -20));
    g.quadraticCurveTo(...at(0, -13), ...at(-15, -20));
  }
  /** Its lid lifts as far as the sound opens. */
  function lid(p: Plant) {
    const open = -0.15 - 1.05 * p.s, e = (l: number, k: number) => turned(p, -15 + l * Math.cos(open + k), -20 + l * Math.sin(open + k));
    g.moveTo(...turned(p, -15, -20));
    g.quadraticCurveTo(...e(20, -0.45), ...e(33, 0));
    g.quadraticCurveTo(...e(18, 0.1), ...turned(p, -15, -20));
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
  const flip = (id: string, n: number) => io.set(id, (Math.round(io.base(id)) + 1) % n);
  const down = (e: PointerEvent) => {
    if (e.button || drag) return;
    const p = toLocal(e), h = under(p);
    tip(null);
    io.open(null, p);
    if (!h) return;
    io.wake();
    try { cv.setPointerCapture(e.pointerId); } catch { /* a pretend pointer in a test */ }
    const d = DRAG[h.id];
    drag = { hit: h, x: p.x, y: p.y, moved: false, vine: vinesOf(io.base('dec')), from: Object.fromEntries([d?.param, d?.side, 'rate'].filter(Boolean).map((id) => [id, io.base(id!)])) };
    if (h.id === 'link') drag.depth = linkAt(h)?.depth ?? 0;
    else if (h.id === 'bug' || h.id === 'arpmore' || h.id === 'plants') { /* waits for a move or a click */ }
    else if (h.id === 'trap') {
      const n = io.low() + h.v!;
      drag.note = n;
      mine.set(h.v!, n);
      io.play(n, e.shiftKey ? 1 : 0.5 + 0.45 * clamp((h.y + h.h - p.y) / h.h));
    } else if (h.id === 'jar') io.set('chord', h.v!);
    else if (h.id === 'mode') io.set('mode', h.v!);
    else if (h.id === 'oct') flip('oct', 3);
    else if (h.id === 'voicing') flip('voicing', 3);
    else if (h.id === 'lead') flip('lead', 2);
    else io.touch(h.id === 'vines' ? 'dec' : (d?.param ?? d?.side ?? 'rate'));
  };
  const move = (e: PointerEvent) => {
    const p = (ptr = toLocal(e));
    if (!drag) {
      const h = under(p);
      cv.style.cursor = h ? (h.cursor ?? 'ns-resize') : '';
      return tip(h);
    }
    const dx = p.x - drag.x, dy = drag.y - p.y, d = DRAG[drag.hit.id];
    if (!drag.moved && Math.hypot(dx, dy) < 9) return;
    drag.moved = true;
    if (drag.hit.id === 'bug') cv.style.cursor = 'grabbing';
    else if (drag.hit.id === 'link') io.setDepth(drag.hit.v!, clamp(drag.depth! + dy / 150, -1, 1));
    else if (drag.hit.id === 'lantern' || drag.hit.id === 'rate') {
      const r = clamp(Math.round(drag.from.rate + dy / 70), 0, 3);
      if (r !== Math.round(io.base('rate'))) io.set('rate', r);
    } else if (drag.hit.id === 'vines') {
      for (const [id, v] of Object.entries(vines(clamp(drag.vine - dy / 300)))) io.set(id, v); // they hang: down = longer
    } else if (d) {
      if (d.param) io.set(d.param, clamp(drag.from[d.param] + dy / 300));
      if (d.side) io.set(d.side, clamp(drag.from[d.side] + (Math.sign(dx) * Math.max(0, Math.abs(dx) - (d.param ? 40 : 0))) / 400)); // sideways only when meant
    }
  };
  const up = (e: PointerEvent) => {
    if (!drag) return;
    const { hit: h, moved, note } = drag, p = toLocal(e);
    drag = null;
    if (e.pointerType === 'touch') ptr = null; // the finger is gone
    if (note != null) {
      mine.delete(h.v!);
      return io.stop(note);
    }
    io.touch(null);
    if (h.id === 'bug' && moved && e.type !== 'pointercancel') {
      const src = BUGS[h.v!], to = under(p), ids = to ? targets(src, to) : [];
      if (ids.length) io.drop(src, ids, p);
      return;
    }
    if (moved || e.type === 'pointercancel') return;
    if (h.id === 'bug') io.open(BUGS[h.v!], { x: h.x + h.w / 2, y: h.y });
    else if (h.id === 'arpmore') io.open('arp', { x: h.x, y: h.y + 40 });
    else if (h.id === 'lantern') flip('arp', 2);
    else if (h.id === 'rate') io.open('arp', { x: h.x + h.w / 2, y: h.y + h.h });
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

  const scene = createScene(cv, { width: W, calm: () => io.calm(), draw: (pic, now) => { g = pic; draw(now); } });
  return {
    spots,
    hint: () => hinted,
    destroy() {
      if (drag?.note != null) io.stop(drag.note); // the panel goes away under a held hand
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

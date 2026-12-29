// SNAP's greenhouse (mock-up design/kit/snap.html on branch `snap`, approved; the bucket and the sundew are new).
// 1600 × 900 scene pixels, thin neon lines on black. Everything in it is a control: a drag is the big move, a click
// opens its small settings (Snap.tsx), the plants play. The core draws the loop (`createScene`, contract G11): what
// stands still is kept as a picture, and lines glow by a wide faint stroke under the thin one (no shadowBlur).
import { createScene } from '../../primitives/scene';
import { pointerSpace } from '../../primitives/space';
import { vines, vinesOf } from './presets';

export const W = 1600, H = 900;
export interface Box { x: number; y: number; w: number; h: number }
export type Detail = 'moon' | 'glow' | 'vines' | 'heat' | 'spores' | 'beer' | 'drip' | 'bloom' | 'arp';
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
  destroy(): void;
}

type RGB = [number, number, number];
const TOKENS = ['bg', 'line', 'ink', 'mute', 'glass', 'crack', 'trap', 'jaw', 'tooth', 'pitcher', 'moon', 'mush', 'spore', 'vine', 'leaf', 'fog', 'fly', 'lamp', 'beer', 'slug', 'jar', 'moth', 'water', 'dew'] as const;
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
/** A drag: `param` up / down, `side` sideways. */
const DRAG: Record<string, { param?: string; side?: string; detail?: Detail }> = {
  moon: { param: 'tone', detail: 'moon' }, glow: { param: 'cut', side: 'res', detail: 'glow' }, vines: { detail: 'vines' }, heat: { param: 'heat', detail: 'heat' }, moth: { side: 'strum' },
  spores: { param: 'spores', side: 'width', detail: 'spores' }, beer: { param: 'drift', detail: 'beer' }, fog: { param: 'fog' }, drip: { param: 'drip', side: 'dfb', detail: 'drip' }, bloom: { param: 'bloom', detail: 'bloom' },
};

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
  const still = (name: string, key: (string | number)[], b: Box, paint: () => void) =>
    scene.still(name, [look, ...key].map((v) => (typeof v === 'number' ? v.toFixed(3) : v)).join('|'), b.x, b.y, b.w, b.h, (pic) => {
      const was = g;
      g = pic;
      try { paint(); } finally { g = was; }
    });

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
  let drag: null | { hit: Hit; x: number; y: number; from: Record<string, number>; vine: number; moved: boolean; note?: number } = null;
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
    round('moon', 1110, 150, 74, `Moon: tone ${io.text('tone')}`, 'Drag up / down: a thin crescent (hollow) → full (rich) → a glassy shine. Click: the plant, its layers and the snap of each note');

    // ---- the vines: note length ----
    const len = vinesOf(io.base('dec'));
    VINE_X.forEach((x0, k) => {
      const y0 = 262, l = (50 + len * 285) * (0.75 + 0.28 * rnd(k + 7)), pts: [number, number][] = [];
      for (let s = 0; s <= 10; s++) { const u = s / 10; pts.push([x0 + Math.sin(u * 4 + k + t * 0.8) * 10 * u + sway(k) * u * 1.4, y0 + u * l]); }
      neon(C.vine, 2, 7, 0.85, () => poly(...pts));
      neon(C.leaf, 1.4, 0, 0.8, () => { for (let s = 2; s <= 10; s += 2) { const side = s % 4 ? 1 : -1; oval(pts[s][0] + side * 9, pts[s][1], 9, 4, side * 0.6); } });
      hit({ id: 'vines', x: x0 - 22, y: y0, w: 44, h: l + 10, title: 'Vines: note length', more: 'Drag up / down: cut back = short plucks · grown = keys · overgrown = pads that swell in. Click: attack, decay, sustain, release' });
    });

    // ---- the heat lamp: drive, and the moth around it: strum ----
    const heat = L('heat'), lx = 1300 + sway(3) * 0.8, ly = 330;
    still('warmth', [heat], { x: 1090, y: 130, w: 420, h: 420 }, () => pool(C.lamp, 0.3 * heat, 1300, 340, 210));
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

    // ---- the shelf and the twelve plants ----
    still('shelf', [], { x: 320, y: 540, w: 960, h: 225 }, () => {
      neon(C.glass, 2.5, 6, 0.9, () => { poly([SHELF.x0, SHELF.y], [SHELF.x1, SHELF.y]); poly([SHELF.x0 + 20, SHELF.y], [SHELF.x0 + 20, FLOOR]); poly([SHELF.x1 - 20, SHELF.y], [SHELF.x1 - 20, FLOOR]); });
      neon(C.glass, 1.4, 0, 0.9, () => { for (let i = 0; i < 12; i++) { const x = trapX(i); poly([x - 16, SHELF.y], [x - 22, SHELF.y - 30], [x + 22, SHELF.y - 30], [x + 16, SHELF.y]); } });
      NOTE.forEach((n, i) => word(n, trapX(i), SHELF.y + 26, C.mute, 21));
    });
    for (let pc = 0; pc < 12; pc++) {
      const x = trapX(pc), y0 = SHELF.y - 30, s = clamp(snap[pc]), a = (sway(pc * 0.7) * Math.PI) / 180, hx = x + Math.sin(a) * 70, hy = y0 - 78 * Math.cos(a);
      if (s > 0.05) { pool(C.jaw, 0.35 * s, hx, hy - 20, 68); word(NOTE[pc], x, SHELF.y + 26, C.jaw, 21); }
      if (pitcher) drawPitcher(hx, hy, x, y0, a, s);
      else drawTrap(hx, hy, x, y0, a, s);
      hit({ id: 'trap', v: pc, x: x - 36, y: hy - 56, w: 72, h: SHELF.y - hy + 56, title: (pitcher ? 'Pitcher ' : 'Flytrap ') + NOTE[pc], more: 'Hold it to play. Higher up on the plant = a harder snap; Shift = an accent', cursor: 'pointer' });
    }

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
    still('glow', [cut, res], { x: 0, y: 480, w: 520, h: 420 }, () => {
      pool(C.mush, 0.32 * cut, 240, 720, 100 + 160 * cut);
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
      still('fog', [fog], { x: 0, y: top, w: W, h: H - top }, () => {
        const gr = g.createLinearGradient(0, top, 0, H);
        gr.addColorStop(0, css(C.fog, 0));
        gr.addColorStop(1, css(C.fog, 0.32 * fog));
        g.fillStyle = gr;
        g.fillRect(-40, top, W + 80, H - top + 40);
        for (const [x0, x1] of [[0, 170], [W, W - 170]]) { // it thins out before the picture ends
          const e = g.createLinearGradient(x0, 0, x1, 0);
          e.addColorStop(0, css(C.bg, 1));
          e.addColorStop(1, css(C.bg, 0));
          g.fillStyle = e;
          g.fillRect(Math.min(x0, x1), top, 170, H - top + 40);
        }
      });
      neon(C.fog, 1.2, 4, 0.35 * fog, () => { for (let k = 0; k < 8; k++) { const x = ((k * 225 + t * (8 + 14 * rnd(k))) % (W + 240)) - 20, y = top + 40 + 26 * rnd(k + 40); g.moveTo(x - 160, y); g.quadraticCurveTo(x - 110, y - 16, x - 60, y); g.quadraticCurveTo(x - 20, y + 10, x + 20, y - 4); } });
    }
    for (const x of [0, 1010]) hit({ id: 'fog', v: x ? 1 : 0, x, y: 790, w: 590, h: 110, title: `Fog: tape age ${io.text('fog')}`, more: 'Drag up / down: clear → thick: a worn tape that wavers, dulls and crackles under your notes' });
    if (drag?.moved && drag.hit.id !== 'vines') {
      const d = DRAG[drag.hit.id], b = hits.find((h) => h.id === drag!.hit.id && h.v === drag!.hit.v);
      if (d && b) word([d.param, d.side].filter((x) => x && (x === d.param || Math.abs(io.base(x) - drag!.from[x]) > 0.005)).map((x) => io.text(x!)).join(' · '), b.x + b.w / 2, Math.max(24, b.y - 10), C.ink, 24);
    }
  }

  function drawTrap(hx: number, hy: number, x: number, y0: number, a: number, s: number) {
    neon(C.trap, 2, 5, 0.9, () => { g.moveTo(x, y0); g.quadraticCurveTo(x - 12, (y0 + hy) / 2, hx, hy); });
    const open = (1 - s) * 0.55 + 0.03, L = 40, c = s > 0.05 ? C.jaw : C.trap;
    // both lobes in one path, turned by hand: two strokes for a plant, not ten
    const at = (side: number, px: number, py: number): [number, number] => { const r = a + side * open; return [hx + px * Math.cos(r) - py * Math.sin(r), hy + px * Math.sin(r) + py * Math.cos(r)]; };
    const jaws = () => { for (const q of [-1, 1]) { const [, b1, b2, e] = [at(q, 0, 0), at(q, q * L * 0.72, -L * 0.12), at(q, q * L * 0.72, -L * 0.92), at(q, 0, -L)]; g.moveTo(hx, hy); g.bezierCurveTo(...b1, ...b2, ...e); g.closePath(); } };
    fill(C.jaw, 0.18 + 0.5 * s, jaws);
    neon(c, 2, 5 + 12 * s, 0.95, jaws);
    neon(C.tooth, 1.1, 0, 0.8, () => { for (const q of [-1, 1]) for (let k = 1; k <= 6; k++) poly(at(q, 0, (-L * k) / 7), at(q, -q * 9, (-L * k) / 7 - 5)); });
  }
  /** A pitcher: a jug whose lid lifts as far as the sound opens. */
  function drawPitcher(hx: number, hy: number, x: number, y0: number, a: number, s: number) {
    const at = (px: number, py: number): [number, number] => [hx + px * Math.cos(a) - py * Math.sin(a), hy + px * Math.sin(a) + py * Math.cos(a)];
    const c = s > 0.05 ? C.jaw : C.pitcher, lid = -0.15 - 1.05 * s;
    neon(C.trap, 2, 4, 0.9, () => { g.moveTo(x, y0); g.quadraticCurveTo(x + 16, (y0 + hy) / 2 + 20, ...at(0, 26)); });
    const jug = () => { g.moveTo(...at(-15, -20)); g.bezierCurveTo(...at(-12, -4), ...at(-24, 24), ...at(0, 27)); g.bezierCurveTo(...at(24, 24), ...at(12, -4), ...at(15, -20)); g.quadraticCurveTo(...at(0, -13), ...at(-15, -20)); };
    fill(c, 0.14 + 0.5 * s, jug);
    neon(c, 2, 5 + 12 * s, 0.95, jug);
    neon(c, 1.8, 3, 0.95, () => { const e = (l: number, k: number) => at(-15 + l * Math.cos(lid + k), -20 + l * Math.sin(lid + k)); g.moveTo(...at(-15, -20)); g.quadraticCurveTo(...e(20, -0.45), ...e(33, 0)); g.quadraticCurveTo(...e(18, 0.1), ...at(-15, -20)); });
    neon(C.tooth, 1, 0, 0.55, () => { poly(at(-6, -8), at(-8, 14)); poly(at(4, -8), at(5, 18)); });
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
    if (h.id === 'trap') {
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
    const p = toLocal(e);
    if (!drag) {
      const h = under(p);
      cv.style.cursor = h ? (h.cursor ?? 'ns-resize') : '';
      return tip(h);
    }
    const dx = p.x - drag.x, dy = drag.y - p.y, d = DRAG[drag.hit.id];
    if (!drag.moved && Math.hypot(dx, dy) < 9) return;
    drag.moved = true;
    if (drag.hit.id === 'lantern' || drag.hit.id === 'rate') {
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
    const { hit: h, moved, note } = drag;
    drag = null;
    if (note != null) {
      mine.delete(h.v!);
      return io.stop(note);
    }
    io.touch(null);
    if (moved || e.type === 'pointercancel') return;
    if (h.id === 'lantern') flip('arp', 2);
    else if (h.id === 'rate') io.open('arp', { x: h.x + h.w / 2, y: h.y + h.h });
    else if (DRAG[h.id]?.detail) io.open(DRAG[h.id].detail!, { x: h.x + h.w / 2, y: h.y });
  };
  const leave = () => { if (!drag) tip(null); };
  cv.addEventListener('pointerdown', down);
  cv.addEventListener('pointermove', move);
  cv.addEventListener('pointerup', up);
  cv.addEventListener('pointercancel', up);
  cv.addEventListener('pointerleave', leave);

  const scene = createScene(cv, { width: W, calm: () => io.calm(), draw: (pic, now) => { g = pic; draw(now); } });
  return {
    spots,
    destroy() {
      if (drag?.note != null) io.stop(drag.note); // the panel goes away under a held hand
      scene.destroy();
      cv.removeEventListener('pointerdown', down);
      cv.removeEventListener('pointermove', move);
      cv.removeEventListener('pointerup', up);
      cv.removeEventListener('pointercancel', up);
      cv.removeEventListener('pointerleave', leave);
    },
  };
}

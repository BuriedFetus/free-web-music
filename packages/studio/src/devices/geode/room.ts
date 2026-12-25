// Mica's room: the picture on Geode's front. A wireframe room in perspective with Mica (our crystal
// buddy) inside; everything in it is a control or shows the sound:
//   the thermometer dresses Mica (winter suit, sweater, tank top, sweat) and colours the neon,
//   the window opens with Air and its blinds sway with the filter's LFO, the room stretches into the
//   distance as Room grows, waves leave Mica for every voice (spiky with drive, stepped with crunch,
//   dotted with grains), echoes bounce off the back wall once per repeat, grains crack out of her edge,
//   the tape hangs on the right wall as a film strip, the lamp dims the whole room,
//   the grandfather clock is the tape's speed (an hour is a semitone, a full turn an octave) and its pendulum the
//   tape's wobble, the hourglass freezes the grains (its sand is their size), the plant grows with their density and
//   leans with their spread, and the jar of fireflies adds grains an octave up.
// Colours come from --dev-geode-* tokens (read from the page, so a skin or a look can change them).
// Plain canvas drawing, no React: the panel calls `frame` from requestAnimationFrame.

export type RGB = [number, number, number];
export interface Palette {
  bg: RGB;
  neon: [RGB, RGB, RGB, RGB]; // the room's lines: FREEZING, CHILL, WARM, HOT
  temp: [RGB, RGB, RGB, RGB]; // temperature colours (clothes): FREEZING, CHILL, WARM, HOT
  night: RGB;
  frost: RGB;
  accent: RGB;
  lamp: RGB;
  mica: RGB;
  micaFill: RGB;
  ink: RGB;
  mute: RGB;
  rec: RGB;
  pitchSat: number;
  pitchLight: number;
  glow: number;
  font: string;
}

export interface RoomInput {
  /** Eased by the engine (true) or straight from the knobs (false: the painter eases them). */
  eased: boolean;
  temp: number;
  air: number;
  room: number;
  light: number;
  grains: number;
  gsize: number;
  spread: number;
  crunch: number;
  drive: number;
  sway: number;
  decay: number;
  wet: number;
  echoWet: number;
  fb: number;
  /** Echo time, seconds. */
  echoSec: number;
  start: number;
  end: number;
  pos: number;
  /** Motion's value now (-1..1, depth included), and whether it moves anything. */
  motion: number;
  moving: boolean;
  /** Mica's place: x -0.85..0.85, z 0.25..2.2. */
  x: number;
  z: number;
  voices: [number, number][];
  /** Tape playing on its own (Mica's ▶): 0..1 through the trimmed part, or -1. */
  aud: number;
  /** Grain events since the last frame: [position 0..1 in the trimmed part, note]. */
  events: [number, number][];
  tape: { peaks: Float32Array; name: string; secs: number } | null;
  rec: { phase: 'armed' | 'rec' | 'saving'; secs: number } | null;
  /** Zoomed into Mica's head (her menu). */
  zoom: boolean;
  reduceMotion: boolean;
  /** The rug's size (0..1): it soaks up the room. */
  rug: number;
  /** How far the door is open (0..1): the SEND knobs. */
  door: number;
  /** The mirror's turn (0..1): stereo width. */
  width: number;
  /** The tape plays backwards (the mirror flipped it). */
  rev: boolean;
  /** The tape's speed, 0..1 (three octaves; 1× at 2/3): the clock. */
  speed: number;
  /** Tape wobble: the pendulum. */
  wow: number;
  /** The hourglass is on its side: the grains stand still. */
  freeze: boolean;
  /** Grains per second (0..1): the plant. */
  gdens: number;
  /** Shimmer: the jar of fireflies. */
  shim: number;
  /** A value to show beside the object being dragged. */
  tag: { part: RoomPart; text: string } | null;
}

const clamp = (x: number, a = 0, b = 1) => Math.max(a, Math.min(b, x));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const sstep = (a: number, b: number, x: number) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const rgba = (c: RGB, a = 1) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;
const mix = (a: RGB, b: RGB, t: number): RGB => [Math.round(lerp(a[0], b[0], t)), Math.round(lerp(a[1], b[1], t)), Math.round(lerp(a[2], b[2], t))];
const along = (cs: RGB[], t: number, smooth = true): RGB => {
  const x = clamp(t) * (cs.length - 1);
  const i = Math.min(cs.length - 2, Math.floor(x));
  return mix(cs[i], cs[i + 1], smooth ? sstep(0, 1, x - i) : x - i);
};
const GLOW = [1.5, 5, 11, 15]; // neon blur by temperature: sharp when cold, soft when warm

/** Read the room's colours from the page (tokens on `el` or its ancestors). */
export function readPalette(el: HTMLElement): Palette {
  const probe = document.createElement('span');
  probe.style.display = 'none';
  el.appendChild(probe);
  const col = (v: string): RGB => {
    probe.style.color = '';
    probe.style.color = `var(${v})`;
    const m = getComputedStyle(probe).color.match(/[\d.]+/g);
    return m && m.length >= 3 ? [+m[0], +m[1], +m[2]] : [128, 128, 128];
  };
  const cs = getComputedStyle(el);
  const num = (v: string, d: number) => {
    const x = parseFloat(cs.getPropertyValue(v));
    return Number.isFinite(x) ? x : d;
  };
  const p: Palette = {
    bg: col('--dev-geode-bg'),
    neon: [col('--dev-geode-neon-freeze'), col('--dev-geode-neon-chill'), col('--dev-geode-neon-warm'), col('--dev-geode-neon-hot')],
    temp: [col('--dev-geode-freeze'), col('--dev-geode-chill'), col('--dev-geode-warm'), col('--dev-geode-hot')],
    night: col('--dev-geode-night'),
    frost: col('--dev-geode-frost'),
    accent: col('--dev-geode-accent'),
    lamp: col('--dev-geode-lamp'),
    mica: col('--dev-geode-mica'),
    micaFill: col('--dev-geode-mica-fill'),
    ink: col('--dev-geode-ink'),
    mute: col('--dev-geode-mute'),
    rec: col('--dev-geode-rec'),
    pitchSat: num('--dev-geode-pitch-sat', 90),
    pitchLight: num('--dev-geode-pitch-light', 66),
    glow: num('--fwm-glow', 1),
    font: cs.getPropertyValue('--fwm-font-ui').trim() || 'sans-serif',
  };
  probe.remove();
  return p;
}

/** The things on the floor and ceiling you can grab (the older ones have their own hit tests). */
export type RoomPart = 'clock' | 'pendulum' | 'hourglass' | 'plant' | 'jar';
export interface Box { x: number; y: number; w: number; h: number }
/** The clock: an hour is a semitone, a full turn an octave, twelve o'clock the tape's own speed (or an octave of it). */
export const speedToSemis = (v: number) => v * 36 - 24;
export const semisToSpeed = (st: number) => clamp((st + 24) / 36);

const MICA_SHAPE: [number, number][] = [[0, -1.25], [0.42, -1.05], [0.48, -0.45], [0.3, -0.18], [-0.3, -0.18], [-0.48, -0.45], [-0.42, -1.05]];

interface Ring { n: number; a: number; r: number; t: number; x: number; z: number }
interface Echo { n: number; born: number; z: number }
interface Spark { segs: [number, number, number, number, number][]; t: number; m: number }

export class RoomPainter {
  private W = 0;
  private H = 0;
  private dpr = 1;
  private G = { vx: 0, vy: 0, hw: 1, top: 1, bot: 1, L: 2, D: 1.5, zoom: 1 };
  private S = { temp: 0.6, tv: 0, air: 0, av: 0, room: 0.35, z: 0, zv: 0, x: 0, z0: 0.55, rug: 0, door: 0, width: 0.5, hand: 0, tip: 0, gdens: 0.5, lean: 0.3, shim: 0, wow: 0, sand: 0.35 };
  private tick = { hand: 0, swing: 0, sand: 0 };
  private vis = {
    rings: [] as Ring[], echoes: [] as Echo[], sparks: [] as Spark[], grains: [] as { x: number; t: number }[],
    drops: [] as { x: number; y: number; v: number }[],
    fog: [] as { x: number; y: number; r: number; t: number }[], blink: 0, ringT: 0, step: 0, speed: 0, dir: 1,
    prev: [] as [number, number][],
  };
  /** Where things are on screen, for the pointer (CSS pixels). */
  mica: { x: number; y: number; u: number } | null = null;
  wall: { z0: number; z1: number; poly: [number, number][] } | null = null;
  private primed = false;
  constructor(private cv: HTMLCanvasElement, public pal: Palette) {}

  size() {
    // hidden (a panel at full size elsewhere): keep the last size. Shrinking the canvas to 1×1 changed its layout
    // inside the ResizeObserver that called this ("ResizeObserver loop" errors on every zoom).
    if (this.W && (!this.cv.clientWidth || !this.cv.clientHeight)) return;
    // as many pixels as it takes on screen: the studio scales the instrument (Fit), and a room drawn small and then
    // enlarged is soft on a big monitor. At most 2 per room pixel.
    const shown = this.cv.getBoundingClientRect?.().width || this.cv.clientWidth;
    const dpr = Math.min(2, Math.max(1, (devicePixelRatio || 1) * (shown / (this.cv.clientWidth || 1))));
    if (this.W === this.cv.clientWidth && this.H === this.cv.clientHeight && Math.abs(dpr - this.dpr) < 0.02) return;
    this.dpr = dpr;
    this.W = this.cv.clientWidth;
    this.H = this.cv.clientHeight;
    this.cv.width = Math.max(1, Math.round(this.W * this.dpr));
    this.cv.height = Math.max(1, Math.round(this.H * this.dpr));
  }

  // ---- geometry: x -1..1 across, y -1 ceiling … 1 floor, Z = depth in room units (0 = the front) ----
  private geom() {
    const { W, H, S } = this;
    const zoom = lerp(1, 0.86, S.room);
    const mx = W * 0.05, top = H * 0.05, bot = H - Math.max(84, H * 0.16);
    const fw = (W - 2 * mx) * zoom, vx = W / 2, vy = top + (bot - top) * 0.44;
    this.G = { vx, vy, hw: fw / 2, top: (top - vy) * zoom, bot: (bot - vy) * zoom, L: lerp(1.3, 9, S.room ** 1.4), D: 1.5, zoom };
  }
  private sc(Z: number) {
    return this.G.D / (this.G.D + Z);
  }
  private P(x: number, y: number, Z: number): [number, number] {
    const s = this.sc(Z), G = this.G;
    return [G.vx + x * G.hw * s, G.vy + (y < 0 ? -y * G.top : y * G.bot) * s];
  }
  /** The floor point under the pointer (for dragging Mica), or null above the horizon. */
  floorAt(px: number, py: number): { x: number; z: number } | null {
    const G = this.G;
    const s2 = (py - G.vy) / G.bot;
    if (s2 <= 0.05) return null;
    const Z = G.D / s2 - G.D;
    return { x: clamp((px - G.vx) / (G.hw * s2), -0.85, 0.85), z: clamp(Z, 0.25, Math.max(0.3, Math.min(G.L - 0.35, 2.2))) };
  }
  /** The back wall (drag it to make the room bigger or smaller). */
  hitBackWall(px: number, py: number) {
    if (!this.W) return false;
    const a = this.P(-1, -1, this.G.L), b = this.P(1, 1, this.G.L);
    return px > a[0] - 8 && px < b[0] + 8 && py > a[1] - 8 && py < b[1] + 8;
  }
  /** The ceiling lamp (drag it up / down: the Light). */
  hitLamp(px: number, py: number) {
    if (!this.W) return false;
    const a = this.P(-0.2, -1, 0.75), b = this.P(0.2, -0.86, 0.75);
    return px > a[0] - 10 && px < b[0] + 10 && py > a[1] - 6 && py < b[1] + 14;
  }
  /** The window on the left wall (drag up to open it: the Air). */
  hitWindow(px: number, py: number) {
    if (!this.W) return false;
    const z1 = Math.min(0.75, this.G.L - 0.1);
    const pts = [this.P(-1, -0.62, 0.12), this.P(-1, -0.62, z1), this.P(-1, 0.02, z1), this.P(-1, 0.02, 0.12)];
    const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
    return px > Math.min(...xs) - 8 && px < Math.max(...xs) + 8 && py > Math.min(...ys) - 8 && py < Math.max(...ys) + 8;
  }
  /** How far the window's sash travels on screen (px) from closed to fully open, so a drag moves it under the finger. */
  windowPx() {
    const zm = (0.12 + Math.min(0.75, this.G.L - 0.1)) / 2; // the middle of the window
    const shut = this.P(-1, 0.02, zm), open = this.P(-1, lerp(0.02, -0.62 + 0.08, 0.85), zm);
    return Math.max(20, shut[1] - open[1]);
  }
  // ---- the rug, the door and the mirror ----
  rugBox() {
    const L = this.G.L;
    return { cx: 0, cz: Math.min(0.75, L * 0.35), w: lerp(0.36, 0.82, this.S.rug), d: lerp(0.2, Math.min(0.6, L * 0.25), this.S.rug) };
  }
  /** The rug's corner handle (drag it across the floor to size the rug). */
  hitRug(px: number, py: number) {
    if (!this.W) return false;
    const r = this.rugBox(), h = this.P(r.cx + r.w, 1, r.cz - r.d);
    return Math.hypot(px - h[0], py - h[1]) < 18;
  }
  /** Rug size (0..1) for a point on the floor. */
  rugAt(px: number, py: number): number | null {
    const f = this.floorAt(px, py);
    return f ? clamp((Math.abs(f.x) - 0.36) / 0.46) : null;
  }
  private doorPts() {
    const L = this.G.L, a = this.S.door * 1.45, x0 = 0.3, w = 0.4, y0 = -0.12;
    const fx = x0 + w * Math.cos(a), fz = L - Math.sin(a) * Math.min(1.4, L * 0.32); // it swings into the room
    const P = this.P.bind(this);
    return { frame: [P(x0, y0, L), P(x0 + w, y0, L), P(x0 + w, 1, L), P(x0, 1, L)], panel: [P(x0, y0, L), P(fx, y0, fz), P(fx, 1, fz), P(x0, 1, L)] };
  }
  private bbox(pts: [number, number][], px: number, py: number, pad = 8) {
    const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
    return px > Math.min(...xs) - pad && px < Math.max(...xs) + pad && py > Math.min(...ys) - pad && py < Math.max(...ys) + pad;
  }
  hitDoor(px: number, py: number) {
    if (!this.W || this.S.room > 0.85) return false; // the back wall is out of sight
    const d = this.doorPts();
    return this.bbox([...d.frame, ...d.panel], px, py);
  }
  /** The door's width on screen: a drag that long opens it fully. */
  doorPx() {
    const f = this.doorPts().frame;
    return Math.max(30, f[1][0] - f[0][0]);
  }
  private mirrorPts() {
    const z = Math.min(0.78, this.G.L * 0.4), turn = lerp(0.55, 1.25, this.S.width), pts: [number, number][] = [];
    for (let i = 0; i < 40; i++) {
      const th = (i / 40) * Math.PI * 2;
      pts.push(this.P(1, 0.28 + Math.sin(th) * 0.3, z + Math.cos(th) * 0.2 * turn));
    }
    return pts;
  }
  hitMirror(px: number, py: number) {
    return !!this.W && this.bbox(this.mirrorPts(), px, py, 6);
  }
  // ---- the clock, the hourglass, the plant and the jar: flat pictures standing at a depth in the room ----
  /** A thing standing at (x, Z): its foot on screen and the size of one room unit there (px across and down). */
  private stand(x: number, y: number, Z: number) {
    const p = this.P(x, y, Z), s = this.sc(Z);
    return { x: p[0], y: p[1], u: Math.min(this.G.hw * 0.62, this.G.bot) * s };
  }
  private clockGeo() {
    const a = this.stand(-0.7, 1, Math.min(1.05, this.G.L - 0.25)), h = a.u * 1.62, r = a.u * 0.235;
    return { ...a, h, r, cy: a.y - h + r * 1.25, w: r * 2.5 };
  }
  private glassGeo() {
    const a = this.stand(0.79, 1, 0.3), h = a.u * 0.42;
    return { ...a, h, w: h * 0.62 };
  }
  private plantGeo() {
    const a = this.stand(-0.8, 1, 0.3), pot = a.u * 0.2;
    return { ...a, pot, h: pot + a.u * lerp(0.14, 0.62, this.S.gdens) };
  }
  private jarGeo() {
    const a = this.stand(0.46, -1, 0.55), r = Math.max(15, a.u * 0.15), cord = Math.abs(this.G.top) * this.sc(0.55) * 0.3;
    return { x: a.x, top: a.y, y: a.y + cord, w: r * 1.7, h: r * 2.2 };
  }
  /** Where each of them is, in room pixels: hit tests, tooltips and tests all read this. */
  boxes(): Record<RoomPart, Box> {
    const c = this.clockGeo(), g = this.glassGeo(), p = this.plantGeo(), j = this.jarGeo();
    const ph = Math.max(p.h, p.pot + 40);
    return {
      clock: { x: c.x - c.w / 2, y: c.cy - c.r * 1.25, w: c.w, h: c.r * 2.5 },
      pendulum: { x: c.x - c.w / 2, y: c.cy + c.r * 1.25, w: c.w, h: c.y - c.cy - c.r * 1.25 },
      hourglass: { x: g.x - g.w / 2 - 6, y: g.y - g.h - 4, w: g.w + 12, h: g.h + 8 },
      plant: { x: p.x - p.pot * 1.1, y: p.y - ph, w: p.pot * 2.2, h: ph },
      jar: { x: j.x - j.w / 2 - 6, y: j.y - 10, w: j.w + 12, h: j.h + 16 },
    };
  }
  /** Which of them is under the pointer. */
  partAt(px: number, py: number): RoomPart | null {
    if (!this.W) return null;
    const b = this.boxes();
    for (const k of ['hourglass', 'plant', 'jar', 'clock', 'pendulum'] as const) {
      const r = b[k];
      if (px >= r.x && px <= r.x + r.w && py >= r.y && py <= r.y + r.h) return k;
    }
    return null;
  }
  /** The angle of the pointer around the clock's face (radians, clockwise), for turning its hand. */
  clockAngle(px: number, py: number) {
    const c = this.clockGeo();
    return Math.atan2(px - c.x, c.cy - py);
  }
  /** Where the older things are, for their tooltips. */
  boxAt(px: number, py: number): { part: string; box: Box } | null {
    const of = (part: string, pts: [number, number][]) => {
      const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]), x = Math.min(...xs), y = Math.min(...ys);
      return { part, box: { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y } };
    };
    const L = this.G.L, P = this.P.bind(this);
    if (this.hitMica(px, py)) return { part: 'mica', box: { x: this.mica!.x - this.mica!.u * 0.5, y: this.mica!.y - this.mica!.u * 1.3, w: this.mica!.u, h: this.mica!.u * 1.3 } };
    if (this.wallU(px, py) != null) return of('film', this.wall!.poly);
    if (this.hitRug(px, py)) { const h = this.spots().rug; return { part: 'rug', box: { x: h[0] - 8, y: h[1] - 8, w: 16, h: 16 } }; }
    const k = this.partAt(px, py);
    if (k) return { part: k, box: this.boxes()[k] };
    if (this.hitMirror(px, py)) return of('mirror', this.mirrorPts());
    if (this.hitDoor(px, py)) return of('door', this.doorPts().frame);
    if (this.hitLamp(px, py)) return of('lamp', [P(-0.2, -1, 0.75), P(0.2, -0.86, 0.75)]);
    if (this.hitWindow(px, py)) return of('window', [P(-1, -0.62, 0.12), P(-1, 0.02, Math.min(0.75, L - 0.1))]);
    if (this.hitBackWall(px, py)) return of('wall', [P(-1, -1, L), P(1, 1, L)]);
    return null;
  }
  /** Where the rug's corner, the door's edge and the mirror are on screen (CSS px), for tests and the manual. */
  spots() {
    const r = this.rugBox(), d = this.doorPts(), m = this.mirrorPts();
    const mx = m.reduce((a, p) => a + p[0], 0) / m.length, my = m.reduce((a, p) => a + p[1], 0) / m.length;
    return {
      rug: this.P(r.cx + r.w, 1, r.cz - r.d),
      door: [lerp(d.panel[0][0], d.panel[1][0], 0.8), lerp(d.panel[1][1], d.panel[2][1], 0.5)] as [number, number],
      mirror: [mx, my] as [number, number],
    };
  }
  hitMica(px: number, py: number) {
    const m = this.mica;
    return !!m && Math.abs(px - m.x) < m.u * 0.65 && py > m.y - m.u * 1.4 && py < m.y + m.u * 0.15;
  }
  /** Position 0..1 along the film strip under the pointer, or null. */
  wallU(px: number, py: number): number | null {
    const w = this.wall;
    if (!w) return null;
    const xs = w.poly.map((p) => p[0]), ys = w.poly.map((p) => p[1]);
    if (px < Math.min(...xs) - 8 || px > Math.max(...xs) + 8 || py < Math.min(...ys) - 14 || py > Math.max(...ys) + 14) return null;
    const s2 = (px - this.G.vx) / this.G.hw;
    if (s2 <= 0.01) return null;
    return clamp((this.G.D / s2 - this.G.D - w.z0) / (w.z1 - w.z0));
  }
  private hue(m: number) {
    return `hsl(${((((m % 12) + 12) % 12) * 30 + 190) % 360} ${this.pal.pitchSat}% ${this.pal.pitchLight}%)`;
  }
  private line(c: CanvasRenderingContext2D, pts: [number, number][], close = false) {
    c.beginPath();
    pts.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
    if (close) c.closePath();
    c.stroke();
  }

  frame(I: RoomInput, t: number, dt: number) {
    if (!this.W || !this.H) return;
    const S = this.S;
    const spring = (k: 'temp' | 'air' | 'z', v: 'tv' | 'av' | 'zv', target: number, w: number) => {
      const a = w * w * (target - S[k]) - 2 * w * S[v];
      S[v] += a * dt;
      S[k] += S[v] * dt;
    };
    // the objects follow their values quickly (a drag feels direct, another person's change still glides)
    const q = !this.primed || I.reduceMotion ? 1 : Math.min(1, dt * 18);
    S.rug += (I.rug - S.rug) * q;
    S.door += (I.door - S.door) * q;
    S.width += (I.width - S.width) * q;
    S.hand += (speedToSemis(I.speed) - S.hand) * q;
    S.gdens += (I.gdens - S.gdens) * q;
    S.lean += (I.spread - S.lean) * q;
    S.shim += (I.shim - S.shim) * q;
    S.wow += (I.wow - S.wow) * q;
    S.sand += (I.gsize - S.sand) * q;
    S.tip += ((I.freeze ? 1 : 0) - S.tip) * (q === 1 ? 1 : Math.min(1, dt * 9));
    // the second hand and the sand run at the tape's speed, the pendulum at its own beat
    const run = 2 ** (S.hand / 12);
    if (!I.reduceMotion) {
      this.tick.hand += dt * run;
      this.tick.swing += dt * Math.PI * 2 * 0.47;
      this.tick.sand += dt * run * (1 - S.tip);
    }
    if (!this.primed || I.reduceMotion) {
      S.temp = I.temp;
      S.air = I.air;
      S.room = I.room;
      S.z = I.zoom ? 1 : 0;
      this.primed = true;
    } else {
      if (I.eased) {
        S.temp += (I.temp - S.temp) * Math.min(1, dt * 20);
        S.air += (I.air - S.air) * Math.min(1, dt * 20);
        S.room += (I.room - S.room) * Math.min(1, dt * 20);
      } else {
        spring('temp', 'tv', I.temp, 4.2);
        spring('air', 'av', I.air, 5);
        S.room += (I.room - S.room) * Math.min(1, dt * 4);
      }
      spring('z', 'zv', I.zoom ? 1 : 0, 6);
    }
    // Mica's step: how fast she moves
    const ox = S.x, oz = S.z0;
    S.x += (I.x - S.x) * Math.min(1, dt * 12);
    S.z0 += (I.z - S.z0) * Math.min(1, dt * 12);
    const sp = Math.hypot(S.x - ox, S.z0 - oz) / Math.max(dt, 1e-3);
    this.vis.step += sp * dt * 14;
    this.vis.speed = sp;
    this.vis.dir = Math.sign(S.x - ox) || this.vis.dir;
    // new notes send an echo wave
    const v = this.vis;
    I.voices.forEach(([n, e], k) => {
      const [pn, pe] = v.prev[k] ?? [-1, 0];
      // a note starts (a new note in this voice, or a key pressed again): a ring at once, and its echo.
      // Only when the sound RISES: a fading tail also passes "was nearly silent, still above 0", and with a
      // long release (Breath towards Swell) that fired a full ring every frame and carpeted the floor.
      const rising = e > pe;
      if (n >= 0 && rising && (pn !== n ? e > 0 : (pe < 0.01 && e >= 0.02) || e - pe > 0.15)) {
        v.rings.push({ n, a: Math.max(0.7, Math.min(1, e)), r: 0.05, t: 0, x: S.x, z: S.z0 });
        v.ringT = 0;
        if (I.echoWet > 0.02) v.echoes.push({ n, born: t, z: S.z0 });
      }
    });
    v.prev = I.voices.map((x) => [x[0], x[1]]);
    for (const [x, m] of I.events) this.spawnGrain(x, m, I);
    this.draw(I, t, dt);
  }

  private spawnGrain(x: number, m: number, I: RoomInput) {
    const v = this.vis;
    if (v.grains.length < 24) v.grains.push({ x, t: 0 });
    if (v.sparks.length > 60) return;
    const i = Math.floor(Math.random() * MICA_SHAPE.length), a = MICA_SHAPE[i], b = MICA_SHAPE[(i + 1) % MICA_SHAPE.length], f = Math.random();
    const px = lerp(a[0], b[0], f), py = lerp(a[1], b[1], f);
    const ang = Math.atan2(py + 0.7, px) + (Math.random() - 0.5) * lerp(0.2, 1.4, I.spread), len = lerp(0.12, 0.5, I.gsize);
    const segs: Spark['segs'] = [];
    const grow = (x0: number, y0: number, an: number, l: number, d: number) => {
      const x1 = x0 + Math.cos(an) * l, y1 = y0 + Math.sin(an) * l;
      segs.push([x0, y0, x1, y1, d]);
      if (d < 2) {
        grow(x1, y1, an + 0.4 + Math.random() * 0.3, l * 0.62, d + 1);
        grow(x1, y1, an - 0.4 - Math.random() * 0.3, l * 0.62, d + 1);
      }
    };
    grow(px, py, ang, len, 0);
    v.sparks.push({ segs, t: 0, m });
  }

  private draw(I: RoomInput, t: number, dt: number) {
    const c = this.cv.getContext('2d');
    if (!c) return;
    const { W, H, S, pal } = this;
    c.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    c.fillStyle = rgba(pal.bg);
    c.fillRect(0, 0, W, H);
    this.geom();
    const G = this.G;
    const P = this.P.bind(this);
    const line = (pts: [number, number][], close = false) => this.line(c, pts, close);
    // the camera flies into Mica's head (her menu)
    const mh = P(S.x, 1, S.z0), msz = Math.min(W, H) * 0.2 * this.sc(S.z0) * G.zoom, head: [number, number] = [mh[0], mh[1] - msz * 1.05];
    const z = sstep(0, 1, S.z), zs = lerp(1, 5.2, z);
    c.save();
    c.translate(W / 2, H / 2);
    c.scale(zs, zs);
    c.translate(-lerp(W / 2, head[0], z), -lerp(H / 2, head[1], z));
    const lit = 1; // the Light dims only the lamp, never the room
    const nc = along(pal.neon, S.temp);
    const x = clamp(S.temp) * 3, gi = Math.min(2, Math.floor(x));
    const nb = lerp(GLOW[gi], GLOW[gi + 1], sstep(0, 1, x - gi)) * pal.glow;
    // plain lines (no blur: it was costly and filled the room with haze); a neon look only on the room's edges,
    // from a wide faint stroke under the thin one
    const lw = (1 / zs + 0.4) * lerp(0.85, 1.35, S.temp);
    c.lineWidth = lw;
    c.shadowBlur = 0;
    const L = G.L, fade = 1 - sstep(0.72, 1, S.room);
    const corners = (Z: number) => [P(-1, -1, Z), P(1, -1, Z), P(1, 1, Z), P(-1, 1, Z)];
    const glow = Math.min(0.22, nb / 70) * pal.glow * lit; // soft and wide when warm, sharp when cold
    const edges = (alpha: number, width: number) => {
      c.lineWidth = width;
      c.strokeStyle = rgba(nc, alpha);
      line(corners(0), true);
      for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) line([P(a, b, 0), P(a, b, L * (0.55 + 0.45 * fade))]);
      c.globalAlpha = fade;
      line(corners(L), true);
      c.globalAlpha = 1;
    };
    if (glow > 0.01) edges(glow, lw * 5);
    edges(0.85 * lit, lw);
    // floor and ceiling: a quiet grid that fades into the dark
    c.lineWidth = lw * 0.8;
    for (let i = 1; i < 40; i++) {
      const Z = i * 0.35;
      if (Z >= L) break;
      c.strokeStyle = rgba(nc, 0.16 * lit * (1 - Z / (L + 0.5)));
      line([P(-1, 1, Z), P(1, 1, Z)]);
      line([P(-1, -1, Z), P(1, -1, Z)]);
    }
    c.strokeStyle = rgba(nc, 0.12 * lit);
    for (let i = -4; i <= 4; i++) line([P(i / 5, 1, 0), P(i / 5, 1, L * (0.55 + 0.45 * fade))]);
    c.lineWidth = lw;
    this.drawWindow(c, I, t, lit, nc);
    this.drawMemoryWall(c, I, lit, nc, dt);
    this.drawLamp(c, I, nc);
    this.drawDoor(c, I, t, nc, fade);
    this.drawMirror(c, I, t, nc);
    this.drawRug(c, nc);
    this.drawClock(c, nc);
    this.drawJar(c, I, t, nc);
    this.drawPlant(c, I, t, nc);
    this.drawHourglass(c, nc);
    c.save();
    {
      const f = corners(0);
      c.beginPath();
      f.forEach(([px, py], i) => (i ? c.lineTo(px, py) : c.moveTo(px, py)));
      c.closePath();
      c.clip();
    }
    this.drawWaves(c, I, t, dt, lit);
    c.restore();
    this.drawMica(c, I, t, dt, msz, mh, lit);
    this.drawSparks(c, dt, lit);
    if (I.tag && !I.zoom) {
      const b = this.boxes()[I.tag.part];
      c.font = `500 15px ${pal.font}`;
      c.textAlign = 'center';
      c.fillStyle = rgba(pal.accent);
      c.fillText(I.tag.text, b.x + b.w / 2, b.y - (I.tag.part === 'clock' ? b.h * 0.18 + 8 : 8)); // above the clock's roof
    }
    c.restore();
    if (z > 0.02) this.drawBrain(c, I, z, t);
  }

  private drawWindow(c: CanvasRenderingContext2D, I: RoomInput, t: number, lit: number, nc: RGB) {
    const P = this.P.bind(this), pal = this.pal, S = this.S;
    const line = (pts: [number, number][], close = false) => this.line(c, pts, close);
    const z0 = 0.12, z1 = Math.min(0.75, this.G.L - 0.1), y0 = -0.62, y1 = 0.02, open = S.air;
    const q = (y: number, Z: number) => P(-1, y, Z);
    c.strokeStyle = rgba(nc, 0.9 * lit);
    line([q(y0, z0), q(y0, z1), q(y1, z1), q(y1, z0)], true);
    const ym = lerp(y0, y1, 0.5), so = lerp(y1, y0 + 0.08, open * 0.85);
    c.strokeStyle = rgba(nc, 0.55 * lit);
    line([q(ym, z0), q(ym, z1)]);
    line([q(so, z0), q(so, z1)]);
    c.fillStyle = rgba(pal.night, 0.25 * open);
    c.beginPath();
    [q(so, z0), q(so, z1), q(y1, z1), q(y1, z0)].forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
    c.fill();
    // blinds: their sway is the filter's LFO
    const n = 9, sway = I.sway * 0.9 * Math.sin(t * Math.PI * 2 * lerp(0.15, 0.9, S.air));
    for (let i = 0; i < n; i++) {
      const y = lerp(y0 + 0.03, y1 - 0.03, (i + 0.5) / n), ph = Math.sin(t * 2.3 + i * 0.7) * 0.25 * S.air + sway, tilt = 0.04 * (1 + ph);
      c.strokeStyle = rgba(pal.frost, 0.5 * lit);
      const a = P(-1 + 0.02 + Math.abs(ph) * 0.06, y - tilt, z0 + 0.02), b = P(-1 + 0.02 + Math.abs(ph) * 0.06, y + tilt * 0.3, z1 - 0.02);
      line([a, b]);
    }
  }

  private drawMemoryWall(c: CanvasRenderingContext2D, I: RoomInput, lit: number, nc: RGB, dt: number) {
    // the tape hangs on the right wall as a film strip; lit windows show where grains are read
    const P = this.P.bind(this), pal = this.pal;
    const line = (pts: [number, number][], close = false) => this.line(c, pts, close);
    if (!I.tape || I.zoom) {
      this.wall = null;
      if (!I.tape) return;
    }
    const z0 = 0.2, z1 = Math.min(this.G.L - 0.1, 2.4), y0 = -0.5, y1 = -0.2;
    const q = (u: number, y: number) => P(1, y, lerp(z0, z1, u));
    if (!I.zoom) this.wall = { z0, z1, poly: [q(0, y0), q(1, y0), q(1, y1), q(0, y1)] };
    c.strokeStyle = rgba(nc, 0.6 * lit);
    line([q(0, y0), q(1, y0), q(1, y1), q(0, y1)], true);
    c.strokeStyle = rgba(nc, 0.45 * lit);
    c.beginPath();
    const pk = I.tape!.peaks, n = pk.length;
    for (let i = 0; i <= 80; i++) {
      const u = i / 80;
      const p = pk[Math.min(n - 1, Math.floor(u * n))] ?? 0;
      const [x, ya] = q(u, lerp(y0, y1, 0.5 - p * 0.45)), [, yb] = q(u, lerp(y0, y1, 0.5 + p * 0.45));
      c.moveTo(x, ya);
      c.lineTo(x, yb);
    }
    c.stroke();
    c.fillStyle = rgba(pal.bg, 0.6);
    for (const [a, b] of [[0, I.start], [I.end, 1]]) {
      if (b - a < 0.002) continue;
      c.beginPath();
      [q(a, y0), q(b, y0), q(b, y1), q(a, y1)].forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
      c.fill();
    }
    const span = Math.max(0.02, I.end - I.start);
    if (I.aud >= 0) {
      const u = I.start + I.aud * span;
      c.strokeStyle = rgba(nc, lit);
      c.lineWidth = 2.5;
      line([q(u, y0 - 0.1), q(u, y1 + 0.1)]);
      c.lineWidth = 1.3;
    }
    const u = I.start + I.pos * span;
    c.strokeStyle = rgba(pal.accent, lit);
    c.lineWidth = 2;
    line([q(u, y0 - 0.06), q(u, y1 + 0.06)]);
    c.lineWidth = 1.3;
    this.vis.grains = this.vis.grains.filter((g) => {
      g.t += dt;
      const gu = I.start + g.x * span, w = 0.008;
      c.strokeStyle = rgba(pal.accent, (1 - g.t / 0.3) * 0.8 * lit);
      line([q(gu - w, y0 - 0.01), q(gu + w, y0 - 0.01), q(gu + w, y1 + 0.01), q(gu - w, y1 + 0.01)], true);
      return g.t < 0.3;
    });
  }

  private drawRug(c: CanvasRenderingContext2D, nc: RGB) {
    // a flat rug on the floor, our own pattern; its corner is the handle
    const pal = this.pal, r = this.rugBox(), wc = pal.temp[2];
    const q = (u: number, v: number) => this.P(r.cx + u * r.w, 1, r.cz + v * r.d);
    const poly = (pts: [number, number][]) => {
      c.beginPath();
      pts.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
      c.closePath();
    };
    c.fillStyle = rgba(wc, 0.06 + 0.05 * this.S.rug);
    poly([q(-1, -1), q(1, -1), q(1, 1), q(-1, 1)]);
    c.fill();
    c.lineWidth = 1.3;
    c.strokeStyle = rgba(wc, 0.7);
    this.line(c, [q(-1, -1), q(1, -1), q(1, 1), q(-1, 1)], true);
    c.lineWidth = 1;
    c.strokeStyle = rgba(wc, 0.4);
    this.line(c, [q(-0.82, -0.78), q(0.82, -0.78), q(0.82, 0.78), q(-0.82, 0.78)], true);
    c.strokeStyle = rgba(pal.accent, 0.3);
    this.line(c, [q(0, -0.55), q(0.5, 0), q(0, 0.55), q(-0.5, 0)], true);
    c.strokeStyle = rgba(wc, 0.35);
    for (let i = 0; i <= 14; i++) {
      const u = lerp(-0.95, 0.95, i / 14);
      this.line(c, [q(u, -1), q(u, -1.12)]);
      this.line(c, [q(u, 1), q(u, 1.1)]);
    }
    const h = q(1, -1);
    c.strokeStyle = rgba(nc, 0.75);
    c.lineWidth = 1.4;
    c.beginPath();
    c.arc(h[0], h[1], 6, 0, Math.PI * 2);
    c.stroke();
    c.lineWidth = 1.3;
  }

  private path(c: CanvasRenderingContext2D, pts: [number, number][]) {
    c.beginPath();
    pts.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
    c.closePath();
  }

  private drawClock(c: CanvasRenderingContext2D, nc: RGB) {
    // a grandfather clock: long hand = semitones away from the tape's own speed, short hand = which octave,
    // the thin one runs at the tape's speed. The pendulum swings as far as the tape wobbles.
    const pal = this.pal, S = this.S, g = this.clockGeo(), { x, cy, r } = g, w = g.w / 2, top = cy - r * 1.25;
    c.fillStyle = rgba(pal.bg, 0.9);
    c.strokeStyle = rgba(nc, 0.8);
    c.lineWidth = 1.5;
    this.path(c, [[x - w, top], [x, top - r * 0.45], [x + w, top], [x + w, cy + r * 1.25], [x + w * 0.78, cy + r * 1.4], [x + w * 0.78, g.y - r * 0.4], [x + w, g.y - r * 0.3], [x + w, g.y], [x - w, g.y], [x - w, g.y - r * 0.3], [x - w * 0.78, g.y - r * 0.4], [x - w * 0.78, cy + r * 1.4], [x - w, cy + r * 1.25]]);
    c.fill();
    c.stroke();
    c.beginPath();
    c.arc(x, cy, r, 0, Math.PI * 2);
    c.fillStyle = rgba(pal.night, 0.4);
    c.fill();
    c.stroke();
    const at = (a: number, d: number): [number, number] => [x + Math.sin(a) * r * d, cy - Math.cos(a) * r * d];
    for (let i = 0; i < 12; i++) {
      c.strokeStyle = rgba(i ? nc : pal.accent, i % 3 ? 0.4 : 0.9);
      const a = (i / 12) * Math.PI * 2;
      this.line(c, [at(a, i % 3 ? 0.86 : 0.78), at(a, 0.94)]);
    }
    const turn = (S.hand / 12) * Math.PI * 2;
    c.lineCap = 'round';
    c.strokeStyle = rgba(pal.ink, 0.35);
    c.lineWidth = 1;
    this.line(c, [at(0, 0), at(this.tick.hand * Math.PI * 2 / 8, 0.84)]);
    c.strokeStyle = rgba(pal.ink, 0.9);
    c.lineWidth = Math.max(2, r * 0.09);
    this.line(c, [at(0, 0), at(turn / 12, 0.45)]);
    c.strokeStyle = rgba(pal.accent);
    c.lineWidth = Math.max(1.6, r * 0.06);
    this.line(c, [at(0, 0), at(turn, 0.76)]);
    c.lineCap = 'butt';
    // the pendulum behind its little window
    const y0 = cy + r * 1.5, y1 = g.y - r * 0.6, len = (y1 - y0) * 0.86;
    const sw = (0.05 + S.wow * 0.3) * Math.sin(this.tick.swing), bx = x + Math.sin(sw) * len, by = y0 + Math.cos(sw) * len;
    c.strokeStyle = rgba(nc, 0.45);
    c.lineWidth = 1;
    this.line(c, [[x - w * 0.6, y0], [x + w * 0.6, y0], [x + w * 0.6, y1 + r * 0.1], [x - w * 0.6, y1 + r * 0.1]], true);
    c.strokeStyle = rgba(pal.lamp, 0.85);
    c.lineWidth = 1.4;
    this.line(c, [[x, y0], [bx, by]]);
    c.beginPath();
    c.arc(bx, by, r * 0.2, 0, Math.PI * 2);
    c.fillStyle = rgba(pal.lamp, 0.25 + 0.6 * S.wow);
    c.fill();
    c.stroke();
    c.lineWidth = 1.3;
  }

  private drawHourglass(c: CanvasRenderingContext2D, nc: RGB) {
    // upright, the sand runs with the tape; on its side it is frozen. Coarse sand = long grains.
    const pal = this.pal, S = this.S, g = this.glassGeo(), h = g.h / 2, w = g.w / 2, f = S.tip;
    const ice = pal.temp[0], col = mix(nc, ice, f);
    c.save();
    c.translate(g.x, g.y - lerp(h, w, f));
    c.rotate((f * Math.PI) / 2);
    if (f > 0.02) {
      c.fillStyle = rgba(ice, 0.12 * f);
      c.beginPath();
      c.arc(0, 0, h * 1.15, 0, Math.PI * 2);
      c.fill();
    }
    const bulb: [number, number][] = [[-w * 0.8, -h * 0.86], [w * 0.8, -h * 0.86], [w * 0.62, -h * 0.36], [w * 0.08, 0], [w * 0.62, h * 0.36], [w * 0.8, h * 0.86], [-w * 0.8, h * 0.86], [-w * 0.62, h * 0.36], [-w * 0.08, 0], [-w * 0.62, -h * 0.36]];
    c.fillStyle = rgba(pal.bg, 0.85);
    this.path(c, bulb);
    c.fill();
    c.save();
    c.clip();
    const lvl = 0.5 - 0.36 * Math.cos(((this.tick.sand / 9) % 1) * Math.PI); // the top empties, then it starts over
    const size = lerp(1.1, 3.6, S.sand), n = Math.round(lerp(150, 34, S.sand));
    c.fillStyle = rgba(mix(pal.accent, ice, f * 0.7), 0.9);
    for (let i = 0; i < n; i++) {
      const ra = Math.sin(i * 12.9898) * 43758.5453, rb = Math.sin(i * 78.233) * 24634.6345, a = ra - Math.floor(ra), b = rb - Math.floor(rb), inTop = i / n > lvl;
      const y = inTop ? lerp(-0.62 + 0.5 * lvl, -0.06, b) * h : lerp(0.84 - 0.62 * lvl, 0.84, b) * h;
      c.fillRect((a - 0.5) * w * 1.7 - size / 2, y - size / 2, size, size);
    }
    if (f < 0.5) for (let i = 0; i < 5; i++) c.fillRect(-size / 2, (((this.tick.sand * 1.6 + i / 5) % 1) * 0.8) * h, size, size);
    c.restore();
    c.strokeStyle = rgba(col, 0.85);
    c.lineWidth = 1.5;
    this.path(c, bulb);
    c.stroke();
    c.lineWidth = 3;
    this.line(c, [[-w, -h * 0.93], [w, -h * 0.93]]);
    this.line(c, [[-w, h * 0.93], [w, h * 0.93]]);
    c.restore();
    c.lineWidth = 1.3;
  }

  private drawPlant(c: CanvasRenderingContext2D, I: RoomInput, t: number, nc: RGB) {
    // more grains a second = taller and leafier; more spread = it sprawls; its leaves light up as grains sound
    const pal = this.pal, S = this.S, g = this.plantGeo(), p = g.pot, y0 = g.y - p, tall = g.h - p;
    const busy = Math.min(1, this.vis.sparks.length / 14), n = Math.round(lerp(3, 15, S.gdens)), green = mix(pal.temp[1], pal.accent, 0.35);
    c.lineWidth = 1.3;
    for (let k = 0; k < 3; k++) {
      const side = k - 1, sway = I.reduceMotion ? 0 : Math.sin(t * 1.1 + k * 2) * 0.05 * (1 + S.air * 3);
      const lean = (side * lerp(0.12, 0.95, S.lean) + sway) * tall, h = tall * (side ? 0.82 : 1);
      const at = (f: number): [number, number] => [g.x + lean * f * f, y0 - h * f];
      c.strokeStyle = rgba(green, 0.6);
      this.line(c, [0, 0.25, 0.5, 0.75, 1].map(at));
      const m = Math.ceil(n / 3);
      for (let i = 0; i < m; i++) {
        const f = (i + 1) / m, [x, y] = at(f), d = (i + k) % 2 ? 1 : -1, l = p * lerp(0.62, 0.4, f);
        const lit = busy * (0.5 + 0.5 * Math.sin(t * 13 + i * 2.4 + k * 4));
        c.beginPath();
        c.moveTo(x, y);
        c.quadraticCurveTo(x + d * l * 0.45, y - l * 0.75, x + d * l, y - l * 0.35);
        c.quadraticCurveTo(x + d * l * 0.5, y + l * 0.12, x, y);
        c.fillStyle = rgba(mix(green, pal.accent, lit), 0.18 + 0.6 * lit);
        c.fill();
        c.strokeStyle = rgba(green, 0.85);
        c.stroke();
      }
    }
    c.fillStyle = rgba(pal.bg, 0.95);
    c.strokeStyle = rgba(nc, 0.85);
    this.path(c, [[g.x - p * 0.55, y0], [g.x + p * 0.55, y0], [g.x + p * 0.38, g.y], [g.x - p * 0.38, g.y]]);
    c.fill();
    c.stroke();
    this.line(c, [[g.x - p * 0.5, y0 + p * 0.24], [g.x + p * 0.5, y0 + p * 0.24]]);
  }

  private drawJar(c: CanvasRenderingContext2D, I: RoomInput, t: number, nc: RGB) {
    // fireflies = grains an octave up; they flare while Mica sings
    const pal = this.pal, S = this.S, g = this.jarGeo(), w = g.w / 2, lvl = Math.min(1, I.voices.reduce((m, [n, e]) => (n >= 0 ? Math.max(m, e) : m), 0));
    c.strokeStyle = rgba(nc, 0.5);
    c.lineWidth = 1;
    this.line(c, [[g.x, g.top], [g.x, g.y - 6]]);
    if (S.shim > 0.01) {
      const r = g.h * 1.1, cy = g.y + g.h * 0.55, gr = c.createRadialGradient(g.x, cy, 0, g.x, cy, r);
      gr.addColorStop(0, rgba(pal.lamp, S.shim * (0.16 + 0.24 * lvl) * Math.min(1, pal.glow)));
      gr.addColorStop(1, rgba(pal.lamp, 0));
      c.fillStyle = gr;
      c.fillRect(g.x - r, cy - r, r * 2, r * 2);
    }
    const body: [number, number][] = [[g.x - w * 0.62, g.y], [g.x + w * 0.62, g.y], [g.x + w, g.y + g.h * 0.2], [g.x + w, g.y + g.h * 0.92], [g.x + w * 0.8, g.y + g.h], [g.x - w * 0.8, g.y + g.h], [g.x - w, g.y + g.h * 0.92], [g.x - w, g.y + g.h * 0.2]];
    c.fillStyle = rgba(pal.night, 0.22);
    this.path(c, body);
    c.fill();
    c.strokeStyle = rgba(pal.frost, 0.75);
    c.lineWidth = 1.4;
    c.stroke();
    c.strokeStyle = rgba(nc, 0.9);
    c.lineWidth = 4;
    this.line(c, [[g.x - w * 0.66, g.y - 3], [g.x + w * 0.66, g.y - 3]]);
    const n = Math.ceil(S.shim * 14), tt = I.reduceMotion ? 0 : t;
    for (let i = 0; i < n; i++) {
      const x = g.x + Math.sin(tt * (0.5 + (i % 4) * 0.17) + i * 2.1) * w * 0.74, y = g.y + g.h * (0.58 + 0.32 * Math.sin(tt * (0.4 + (i % 3) * 0.2) + i * 3.7));
      const b = 0.35 + 0.65 * Math.max(lvl, 0.5 + 0.5 * Math.sin(tt * 2.2 + i * 1.7));
      c.fillStyle = rgba(pal.lamp, b * 0.25);
      c.beginPath();
      c.arc(x, y, 4.5, 0, Math.PI * 2);
      c.fill();
      c.fillStyle = rgba(pal.lamp, b);
      c.beginPath();
      c.arc(x, y, 1.6, 0, Math.PI * 2);
      c.fill();
    }
    c.lineWidth = 1.3;
  }

  private drawDoor(c: CanvasRenderingContext2D, I: RoomInput, t: number, nc: RGB, fade: number) {
    // a door in the back wall: open, it lets Geode out to the rest of the song (the SEND knobs)
    if (fade < 0.05) return;
    const pal = this.pal, d = this.doorPts(), o = this.S.door;
    const poly = (pts: [number, number][]) => {
      c.beginPath();
      pts.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
      c.closePath();
    };
    c.globalAlpha = fade;
    c.fillStyle = rgba(pal.night, 0.15 + 0.55 * sstep(0, 0.6, o));
    poly(d.frame);
    c.fill();
    c.fillStyle = rgba(pal.accent, 0.12 * sstep(0, 0.6, o) * (0.75 + 0.25 * Math.sin(t * 2)));
    c.fill();
    // waves leaking out while Mica sings
    const singing = I.voices.some(([n, e]) => n >= 0 && e > 0.02);
    if (singing && o > 0.05) {
      const cx = (d.frame[0][0] + d.frame[1][0]) / 2, cy = (d.frame[0][1] + d.frame[2][1]) / 2, dw = d.frame[1][0] - d.frame[0][0];
      c.save();
      poly(d.frame);
      c.clip();
      for (let k = 0; k < 3; k++) {
        const f = (t * 0.7 + k / 3) % 1;
        c.strokeStyle = rgba(pal.accent, (1 - f) * 0.6 * sstep(0, 0.5, o));
        c.beginPath();
        c.ellipse(cx, cy, dw * 0.25 * (1 + f * 1.5), dw * 0.6 * (1 + f), 0, 0, Math.PI * 2);
        c.stroke();
      }
      c.restore();
    }
    c.strokeStyle = rgba(nc, 0.8);
    c.lineWidth = 1.4;
    this.line(c, d.frame, true);
    c.fillStyle = rgba(pal.bg, 0.92);
    poly(d.panel);
    c.fill();
    c.strokeStyle = rgba(nc, 0.85);
    c.lineWidth = 1.6;
    this.line(c, d.panel, true);
    const k = [lerp(d.panel[1][0], d.panel[0][0], 0.14), lerp(d.panel[1][1], d.panel[2][1], 0.45)];
    c.fillStyle = rgba(pal.accent, 0.9);
    c.beginPath();
    c.arc(k[0], k[1], 2.5 + 2 * this.sc(this.G.L), 0, Math.PI * 2);
    c.fill();
    c.globalAlpha = 1;
    c.lineWidth = 1.3;
  }

  private drawMirror(c: CanvasRenderingContext2D, I: RoomInput, t: number, nc: RGB) {
    // an oval mirror on the right wall: turned toward the room = wider; Mica's reflection shows her back when the tape plays backwards
    const pal = this.pal, pts = this.mirrorPts();
    const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
    const cx = (Math.min(...xs) + Math.max(...xs)) / 2, cy = (Math.min(...ys) + Math.max(...ys)) / 2, h = Math.max(...ys) - Math.min(...ys);
    c.beginPath();
    pts.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
    c.closePath();
    c.fillStyle = rgba(pal.night, 0.35);
    c.fill();
    c.save();
    c.clip();
    const u = h * 0.42;
    c.translate(cx, cy + u * 0.75);
    c.scale(-lerp(0.6, 1, this.S.width), 1);
    const B = MICA_SHAPE.map(([a, b]) => [a * u, b * u] as [number, number]);
    c.fillStyle = rgba(pal.micaFill, 0.9);
    c.strokeStyle = rgba(pal.mica, 0.6);
    c.lineWidth = 1.2;
    c.beginPath();
    B.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
    c.closePath();
    c.fill();
    c.stroke();
    if (I.rev) {
      this.line(c, [[0, -1.2 * u], [0, -0.25 * u]]); // her back: a crystal seam, no face
    } else {
      c.fillStyle = rgba(pal.ink, 0.6);
      const blink = t % 4 < 0.12 ? 0.15 : 1;
      for (const sx of [-1, 1]) {
        c.beginPath();
        c.ellipse(sx * 0.15 * u, -0.78 * u, 0.045 * u, 0.06 * u * blink, 0, 0, Math.PI * 2);
        c.fill();
      }
    }
    c.restore();
    c.strokeStyle = rgba(pal.frost, 0.25);
    this.line(c, [[lerp(Math.min(...xs), cx, 0.35), lerp(Math.min(...ys), cy, 0.5)], [lerp(Math.min(...xs), cx, 0.75), lerp(Math.min(...ys), cy, 0.15)]]);
    c.strokeStyle = I.rev ? rgba(pal.accent, 0.95) : rgba(nc, 0.85);
    c.lineWidth = 1.7;
    this.line(c, pts, true);
    if (I.rev) {
      c.fillStyle = rgba(pal.accent, 0.95);
      c.font = `600 ${Math.max(10, Math.round(u * 0.35))}px ${pal.font}`;
      c.textAlign = 'center';
      c.fillText('◀◀', cx, Math.min(...ys) - 6);
    }
    c.lineWidth = 1.3;
  }

  private drawLamp(c: CanvasRenderingContext2D, I: RoomInput, nc: RGB) {
    // a neon tube on the ceiling that dims with the Light (no light cone)
    const P = this.P.bind(this), pal = this.pal;
    const line = (pts: [number, number][]) => this.line(c, pts);
    const on = I.light;
    const a = P(-0.18, -0.88, 0.75), b = P(0.18, -0.88, 0.75);
    c.strokeStyle = rgba(nc, 0.5);
    c.lineWidth = 1;
    line([P(-0.13, -1, 0.75), P(-0.13, -0.88, 0.75)]);
    line([P(0.13, -1, 0.75), P(0.13, -0.88, 0.75)]);
    const w = this.sc(0.75) * this.G.hw * 0.022;
    c.lineCap = 'round';
    c.lineWidth = w * 2.6;
    c.strokeStyle = rgba(pal.lamp, 0.12 * on * pal.glow);
    line([a, b]);
    c.lineWidth = w;
    c.strokeStyle = rgba(pal.lamp, 0.12 + 0.88 * on);
    line([a, b]);
    c.lineCap = 'butt';
    c.lineWidth = 1.3;
  }

  private wobble(I: RoomInput, u: number, amp: number, t: number) {
    // the line's shape tells the sound: smooth, spiky with drive, stepped with crunch
    let uu = u;
    if (I.crunch > 0.02) {
      const st = Math.round(lerp(80, 7, I.crunch));
      uu = Math.round(u * st) / st;
    }
    let s = Math.sin(uu * Math.PI * 2 * 9 + t * 6);
    const dr = I.drive;
    if (dr > 0.05) s = Math.sign(s) * Math.pow(Math.abs(s), lerp(1, 0.12, dr)) + (((uu * 37) % 1) < 0.12 ? dr * 0.8 : 0);
    if (I.crunch > 0.02) {
      const q = lerp(8, 2, I.crunch);
      s = Math.round(s * q) / q;
    }
    return s * amp;
  }

  private drawWaves(c: CanvasRenderingContext2D, I: RoomInput, t: number, dt: number, lit: number) {
    // each voice sends rings from Mica (their size follows the envelope); echoes travel to the back wall and back, once per repeat
    const P = this.P.bind(this), v = this.vis, S = this.S;
    v.ringT += dt;
    if (v.ringT > 0.16) {
      v.ringT = 0;
      for (const [n, e] of I.voices) if (n >= 0 && e > 0.02) v.rings.push({ n, a: Math.min(1, e), r: 0.05, t: 0, x: S.x, z: S.z0 });
    }
    const life = lerp(0.6, 3.2, I.decay) * (0.5 + I.wet);
    c.setLineDash(I.grains > 0.08 ? [2.4, lerp(2, 6, I.grains)] : []);
    c.lineCap = 'round';
    c.lineWidth = 2;
    v.rings = v.rings.filter((g) => {
      g.t += dt;
      g.r += dt * lerp(0.6, 1.4, S.room);
      const a = g.a * (1 - g.t / life) * (1 - sstep(0.7, 1.1, g.r)) * lerp(1, 0.55, this.S.rug); // the rug soaks them up
      if (a <= 0) return false;
      c.strokeStyle = this.hue(g.n);
      c.globalAlpha = a * lit;
      c.beginPath();
      for (let i = 0; i <= 64; i++) {
        const th = (i / 64) * Math.PI * 2, rr = g.r * (1 + this.wobble(I, i / 64, 0.06 * g.a, t));
        const [x, y] = P(g.x + Math.cos(th) * rr, 1, g.z + Math.sin(th) * rr * 0.9);
        if (i) c.lineTo(x, y);
        else c.moveTo(x, y);
      }
      c.stroke();
      c.globalAlpha = 1;
      return true;
    });
    const T2 = Math.max(0.05, I.echoSec), back = this.G.L - 0.05, fb = I.fb * 0.92;
    v.echoes = v.echoes.filter((e) => {
      const trip = (t - e.born) / T2, k = Math.floor(trip), f = trip - k, amp = Math.pow(fb, k) * I.echoWet * 1.6;
      if (amp < 0.03 || k > 40) return false;
      const Z = f < 0.5 ? lerp(e.z, back, f * 2) : lerp(back, e.z, (f - 0.5) * 2);
      c.strokeStyle = this.hue(e.n);
      c.globalAlpha = Math.min(1, amp) * lit;
      c.beginPath();
      for (let i = 0; i <= 60; i++) {
        const u = i / 60, [px, py] = P(lerp(-0.92, 0.92, u), 1 - 0.05 - Math.abs(this.wobble(I, u, 0.25 * amp * Math.pow(lerp(1, 0.35, this.S.rug), k), t)), Z); // duller each bounce on a rug
        if (i) c.lineTo(px, py);
        else c.moveTo(px, py);
      }
      c.stroke();
      c.globalAlpha = 1;
      return true;
    });
    c.setLineDash([]);
  }

  private drawSparks(c: CanvasRenderingContext2D, dt: number, lit: number) {
    // each grain cracks out of Mica's edge and splits: length = grain size, how many = density, scatter = spread, colour = pitch
    const mg = this.mica;
    if (!mg) return;
    c.lineWidth = 1.2;
    this.vis.sparks = this.vis.sparks.filter((s) => {
      s.t += dt;
      const life = 0.55;
      c.strokeStyle = this.hue(s.m);
      for (const [x0, y0, x1, y1, d] of s.segs) {
        const show = clamp((s.t - d * 0.05) / 0.05);
        if (show <= 0) continue;
        c.globalAlpha = clamp(1 - s.t / life) * lit * (1 - d * 0.2);
        c.beginPath();
        c.moveTo(mg.x + x0 * mg.u, mg.y + y0 * mg.u);
        c.lineTo(mg.x + lerp(x0, x1, show) * mg.u, mg.y + lerp(y0, y1, show) * mg.u);
        c.stroke();
      }
      c.globalAlpha = 1;
      return s.t < life;
    });
  }

  private drawMica(c: CanvasRenderingContext2D, I: RoomInput, t: number, dt: number, u: number, foot: [number, number], lit: number) {
    // Mica: a small faceted crystal with stubby legs. Clothes are layers she takes off as it warms up.
    const pal = this.pal, v = this.vis, S = this.S;
    const line = (pts: [number, number][], close = false) => this.line(c, pts, close);
    const tt = S.temp, lvl = Math.min(1, I.voices.reduce((m, [n, e]) => (n >= 0 ? Math.max(m, e) : m), 0));
    const still = I.reduceMotion ? 0 : 1;
    const shiver = (1 - sstep(0, 0.2, tt)) * Math.sin(t * 40) * u * 0.012 * still;
    const bob = (Math.sin(t * 2) * u * 0.01 + lvl * u * 0.03 * Math.sin(t * 9)) * still;
    const sway = I.moving ? I.motion * u * 0.14 : 0;
    const x = foot[0] + shiver + sway, y = foot[1] - bob;
    this.mica = I.zoom ? null : { x, y, u };
    const col = rgba(pal.mica, lit);
    c.save();
    c.translate(x, y);
    c.rotate((I.moving ? I.motion * 0.12 : 0) + v.dir * Math.min(1, v.speed * 2.5) * 0.08);
    c.lineWidth = 1.6;
    c.strokeStyle = col;
    c.shadowColor = rgba(pal.mica);
    c.shadowBlur = 0;
    const wk = Math.min(1, v.speed * 2.5), lg = Math.sin(v.step) * wk * u * 0.1, lift = (q: number) => Math.max(0, q) * 0.8;
    line([[-u * 0.18, -u * 0.2], [-u * 0.2 + lg, -lift(lg)], [-u * 0.32 + lg, -lift(lg)]]);
    line([[u * 0.18, -u * 0.2], [u * 0.2 - lg, -lift(-lg)], [u * 0.32 - lg, -lift(-lg)]]);
    const B = MICA_SHAPE.map(([a, b]) => [a * u, b * u] as [number, number]);
    c.fillStyle = rgba(pal.micaFill, 0.9);
    c.beginPath();
    B.forEach(([a, b], i) => (i ? c.lineTo(a, b) : c.moveTo(a, b)));
    c.closePath();
    c.fill();
    c.stroke();
    c.globalAlpha = 0.45;
    line([[0, -u * 1.25], [-u * 0.12, -u * 0.7], [-u * 0.3, -u * 0.18]]);
    line([[-u * 0.12, -u * 0.7], [u * 0.48, -u * 0.45]]);
    c.globalAlpha = 1;
    const ar = lvl * 0.6;
    line([[-u * 0.46, -u * 0.6], [-u * 0.72, -u * (0.42 + ar * 0.5)]]);
    line([[u * 0.46, -u * 0.6], [u * 0.72, -u * (0.42 + ar * 0.5)]]);
    // clothes (inside out): tank top below HOT, sweater below WARM, winter suit when FREEZING
    const layer = (th: number) => 1 - sstep(th - 0.07, th + 0.07, tt);
    const tank = layer(0.84), sweat = layer(0.5), suit = layer(0.18);
    const [cFreeze, cChill, cWarm, cHot] = pal.temp;
    const wear = (p: number, fill: string, stroke: string, draw: () => void) => {
      if (p < 0.01) return;
      c.save();
      c.globalAlpha = Math.pow(p, 0.7);
      c.translate(0, -(1 - p) * u * 1.6);
      c.fillStyle = fill;
      c.strokeStyle = stroke;
      draw();
      c.restore();
    };
    const torso = (top: number, bot: number, w: number) => {
      c.beginPath();
      c.moveTo(-u * w, -u * top);
      c.lineTo(u * w, -u * top);
      c.lineTo(u * (w - 0.12), -u * bot);
      c.lineTo(-u * (w - 0.12), -u * bot);
      c.closePath();
      c.fill();
      c.stroke();
    };
    wear(tank, rgba(cWarm, 0.35), rgba(cWarm), () => {
      torso(0.6, 0.2, 0.47);
      line([[-u * 0.3, -u * 0.62], [-u * 0.22, -u * 0.8]]);
      line([[u * 0.3, -u * 0.62], [u * 0.22, -u * 0.8]]);
    });
    wear(sweat, rgba(cChill, 0.45), rgba(cChill), () => {
      torso(0.72, 0.16, 0.5);
      for (let i = 0; i < 4; i++) line([[-u * 0.36 + i * u * 0.24, -u * 0.22], [-u * 0.36 + i * u * 0.24, -u * 0.16]]);
      line([[-u * 0.47, -u * 0.62], [-u * 0.74, -u * (0.4 + ar * 0.5)]]);
      line([[u * 0.47, -u * 0.62], [u * 0.74, -u * (0.4 + ar * 0.5)]]);
      c.beginPath();
      c.ellipse(0, -u * 0.73, u * 0.3, u * 0.05, 0, 0, 7);
      c.stroke();
    });
    wear(suit, rgba(cFreeze, 0.55), rgba(cFreeze), () => {
      torso(0.76, 0.1, 0.56);
      for (let i = 1; i < 3; i++) line([[-u * 0.5, -u * (0.1 + i * 0.22)], [u * 0.5, -u * (0.1 + i * 0.22)]]);
      c.save();
      c.globalAlpha *= 0.9;
      c.lineWidth = 4;
      c.beginPath();
      c.moveTo(-u * 0.5, -u * 0.78);
      c.lineTo(-u * 0.46, -u * 1.1);
      c.lineTo(0, -u * 1.36);
      c.lineTo(u * 0.46, -u * 1.1);
      c.lineTo(u * 0.5, -u * 0.78);
      c.stroke();
      c.restore();
      for (const sx of [-1, 1]) {
        c.beginPath();
        c.arc(sx * u * 0.76, -u * (0.4 + ar * 0.5), u * 0.08, 0, 7);
        c.fill();
        c.stroke();
      }
      c.strokeStyle = rgba(cHot);
      c.lineWidth = 3;
      line([[-u * 0.34, -u * 0.76], [u * 0.34, -u * 0.76], [u * 0.38, -u * 0.52]]);
    });
    // face: eyes blink, the mouth opens with the envelope (a slow attack opens it slowly)
    v.blink -= dt;
    if (v.blink < -3.2) v.blink = 0.12;
    const eh = v.blink > 0 ? 0.2 : 1;
    c.fillStyle = col;
    for (const ex of [-0.14, 0.14]) {
      c.beginPath();
      c.ellipse(u * ex, -u * 0.98, u * 0.045, u * 0.06 * eh, 0, 0, 7);
      c.fill();
    }
    c.beginPath();
    if (lvl > 0.03) c.ellipse(0, -u * 0.84, u * 0.07 + lvl * u * 0.03, u * 0.015 + lvl * u * 0.09, 0, 0, 7);
    else {
      c.moveTo(-u * 0.07, -u * 0.86);
      c.quadraticCurveTo(0, -u * 0.8, u * 0.07, -u * 0.86);
    }
    c.stroke();
    // HOT: sweat and flushed cheeks; FREEZING: breath fog
    const hot = sstep(0.84, 1, tt);
    if (hot > 0.02) {
      c.fillStyle = rgba(cHot, 0.35 * hot);
      for (const ex of [-0.24, 0.24]) {
        c.beginPath();
        c.ellipse(u * ex, -u * 0.88, u * 0.06, u * 0.03, 0, 0, 7);
        c.fill();
      }
      if (still && Math.random() < hot * 0.08) v.drops.push({ x: (Math.random() - 0.5) * u * 0.7, y: -u * 1.1, v: 0 });
    }
    c.strokeStyle = rgba(cChill, 0.9);
    v.drops = v.drops.filter((d) => {
      d.v += (60 * dt * u) / 80;
      d.y += d.v;
      c.beginPath();
      c.moveTo(d.x, d.y - u * 0.05);
      c.quadraticCurveTo(d.x + u * 0.03, d.y + u * 0.02, d.x, d.y + u * 0.03);
      c.quadraticCurveTo(d.x - u * 0.03, d.y + u * 0.02, d.x, d.y - u * 0.05);
      c.stroke();
      return d.y < 0;
    });
    const cold = 1 - sstep(0, 0.2, tt);
    if (still && cold > 0.02 && Math.random() < cold * (0.04 + lvl * 0.2)) v.fog.push({ x: u * 0.1, y: -u * 0.84, r: u * 0.04, t: 0 });
    v.fog = v.fog.filter((f) => {
      f.t += dt;
      f.x += u * 0.3 * dt;
      f.y -= u * 0.12 * dt;
      f.r += u * 0.1 * dt;
      c.strokeStyle = rgba(cFreeze, 0.5 * (1 - f.t / 1.6) * cold);
      c.beginPath();
      c.arc(f.x, f.y, f.r, 0, 7);
      c.stroke();
      return f.t < 1.6;
    });
    c.restore();
  }

  private drawBrain(c: CanvasRenderingContext2D, I: RoomInput, z: number, t: number) {
    // inside Mica's head: a little tape machine recording into her memory
    const { W, H, pal } = this;
    const line = (pts: [number, number][]) => this.line(c, pts);
    c.save();
    c.globalAlpha = sstep(0.4, 1, z);
    c.fillStyle = rgba(pal.bg, 0.82);
    c.fillRect(0, 0, W, H);
    const rec = I.rec?.phase;
    const cx = W / 2, cy = H * 0.15, r = Math.min(W, H) * 0.058, spin = rec === 'rec' || I.aud >= 0 ? t * 3 : rec === 'armed' ? t * 0.4 : 0;
    c.strokeStyle = rgba(pal.ink);
    c.lineWidth = 1.5;
    c.shadowColor = rgba(pal.neon[1]);
    c.shadowBlur = 0;
    for (const dx of [-1.6, 1.6]) {
      c.beginPath();
      c.arc(cx + dx * r, cy, r, 0, 7);
      c.stroke();
      c.beginPath();
      c.arc(cx + dx * r, cy, r * 0.2, 0, 7);
      c.stroke();
      for (let k = 0; k < 3; k++) {
        const a = spin + k * 2.09;
        line([[cx + dx * r + Math.cos(a) * r * 0.28, cy + Math.sin(a) * r * 0.28], [cx + dx * r + Math.cos(a) * r * 0.8, cy + Math.sin(a) * r * 0.8]]);
      }
    }
    line([[cx - 1.6 * r, cy + r], [cx - 0.3 * r, cy + r * 1.25], [cx + 0.3 * r, cy + r * 1.25], [cx + 1.6 * r, cy + r]]);
    c.font = `300 ${Math.round(r * 0.45)}px ${pal.font}`;
    c.fillStyle = rgba(rec === 'rec' ? pal.rec : pal.ink);
    c.textAlign = 'center';
    const tapeLen = I.tape ? I.tape.secs * (I.end - I.start) : 0;
    const s = I.aud >= 0 ? I.aud * tapeLen : I.rec ? I.rec.secs : tapeLen;
    c.fillText(`00:${String(Math.floor(s)).padStart(2, '0')}.${Math.floor((s % 1) * 10)}`, cx, cy - r * 1.25);
    c.font = `300 ${Math.round(r * 0.22)}px ${pal.font}`;
    c.fillStyle = rgba(pal.mute);
    c.fillText(rec === 'armed' ? 'WAITING FOR SOUND' : rec === 'rec' ? 'RECORDING INTO MEMORY' : rec === 'saving' ? 'SAVING' : (I.tape?.name || 'EMPTY').toUpperCase(), cx, cy + r * 1.6);
    c.restore();
  }
}

/** A tape's outline for the film strip: the peak of each of `n` pieces, 0..1. */
export function tapePeaks(pcm: Int16Array, frames: number, n = 160): Float32Array {
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const a = Math.floor((i / n) * frames), b = Math.max(a + 1, Math.floor(((i + 1) / n) * frames));
    let pk = 0;
    for (let j = a; j < b; j += 8) pk = Math.max(pk, Math.abs(pcm[j]));
    out[i] = pk / 32767;
  }
  return out;
}

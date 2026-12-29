// @ts-nocheck: the bar's drawing code, taken over from the approved mock-up (design/kit/vabeer.html, "THE BAR"),
// with its sound replaced by the engine's: what is drawn moving comes from the engine's viz (the beers, foam, buzz,
// sway, lamp, the boxes, each drinker's level and wave), what you set comes from the store, and every drag writes
// through `io.set` (store.setParam). The boundary is typed (`BarIO`, `Bar` in ./bar-types); inside, the mock-up's
// code is kept as it is so the two stay comparable line for line.
//
// The scene draws in its own 1600 × 900 pixels; the core scales the face (contract G1) and the pointer is read in
// those pixels (G7). Colours are the --dev-vabeer-* tokens (skins/vabeer.css), the font is --fwm-font-ui (N6).
import { pointerSpace } from '../../primitives/space';
import type { Bar, BarIO } from './bar-types';

export const W = 1600, H = 900;
const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));

export function createBar(cv: HTMLCanvasElement, io: BarIO): Bar {
const out = cv.getContext('2d');
// The lines are drawn by the processor into a picture of their own, and the graphics chip only shows it: on a
// Raspberry Pi the chip needs 80 ms for the scene's few hundred glowing lines (measured 2026-12-29).
const sheet = document.createElement('canvas');
let ctx = out && sheet.getContext('2d', { willReadFrequently: true });
let FONT = 'sans-serif';
const PAL = {};
/** The skin's colours, read from the tokens (a look or skin may change them: read again every 120 frames). */
function readPal() {
  const cs = getComputedStyle(io.root());
  for (const k of TOKENS) PAL[k] = cs.getPropertyValue('--dev-vabeer-' + k).trim() || PAL[k] || 'gray';
  FONT = cs.getPropertyValue('--fwm-font-ui').trim() || 'sans-serif';
  look = TOKENS.map((k) => PAL[k]).join() + FONT;
}
let look = '';
const C = new Proxy(PAL, { get: (o, k) => o[k] ?? 'gray' });
const TOKENS = ['bg', 'line', 'ink', 'mute', 'acc', 'lamp-glow', 'm1', 'm2', 'm3', 'm4', 'm5', 'm6', 'tint-lo', 'tint-hi', 'left', 'right', 'xray', 'buzz', 'glass', 'foam-line', 'foam', 'foam-stout',
  'lager', 'stout', 'ipa', 'wheat', 'cider', 'sour', 'seltzer', 'ui-hi'];
// the mock-up's names for them
for (const [a, b] of [['lampGlow', 'lamp-glow'], ['tintLo', 'tint-lo'], ['tintHi', 'tint-hi'], ['foamLine', 'foam-line'], ['foamStout', 'foam-stout'], ['uiHi', 'ui-hi']]) Object.defineProperty(PAL, a, { get: () => PAL[b] });
let frames = 0;
let beat = 1; // this frame's length, in 60ths of a second: the movements below are the same at any frame rate
const META = io.meta;
/** What you set, in the mock-up's units; writing to it sets the param (store.setParam, presence, automation). */
const BASEP = new Proxy({}, { get: (_, k) => io.base()[k], set: (_, k, v) => { io.set(k, v); return true; } });
let S = BASEP, BASE = BASEP;
const BPM_ = () => io.bpm();
const viz = { amp: 0, amp2: 0, foam: 0, blush: 0, cnt: 0, lamp: 0, sw: [0, 0], m: 0, peak: [0, 0], wa: new Float32Array(64), wb: new Float32Array(64) };
const anim = { amp: 0, amp2: 0, foam: 0, blush: 0, lamp: 0, sw: [0, 0], t: 0 };
/** The engine's pictures of the sound (devices/vabeer.rs `viz`); when it is off, they settle. */
function readViz() {
  const v = io.viz();
  if (!v || v.length < 146) { const f = 0.9 ** beat; viz.amp *= f; viz.amp2 *= f; viz.foam *= f; viz.blush *= f; viz.cnt = 0; viz.peak = [0, 0]; for (const m of MODS) modOut[m.id] *= f; return; }
  viz.amp = v[0]; viz.amp2 = v[1]; viz.foam = v[2]; viz.blush = v[3]; viz.cnt = v[4]; viz.lamp = v[5]; viz.sw = [v[6], v[7]]; viz.m = v[8]; viz.peak = [v[9], v[10]];
  MODS.forEach((m, j) => (modOut[m.id] = v[12 + j]));
  viz.wa = v.subarray(18, 82); viz.wb = v.subarray(82, 146);
}
let hits = [];
const bubbles = [[], []];
const DRINKS = ['Lager', 'Stout', 'IPA', 'Wheat', 'Cider', 'Sour', 'Seltzer'];
const DRINK_TIP = ['Classic: saw to square to thin pulse', 'Dark: a folded triangle with a sub', 'Bitter: hard sync', 'Cloudy: five spread saws', 'Sweet bells: FM', 'Metal: ring modulation', 'Bubbles: pitched noise'];
const HEAD_TIP = ['shape (saw → square → pulse)', 'fold', 'sync ratio', 'cloudy sides', 'FM index', 'ring ratio', 'how pitched'];
const FIZZ_TIP = ['detuned twins', 'sub octave', 'sub sine', 'spread', 'FM ratio', 'harder ring', 'crackle'];
const GLASSES = [['Taster', 12], ['Pint', 0], ['Stein', -12], ['Pitcher', -24]];
const HABITS = ['Sway', 'Nod', 'Foot tap', 'Hiccups'];
const MERGES = [['Share', 'Sharing drinks: each tastes of the other, one mixed tone up close'], ['Cheers', 'Clinking glasses: ring modulation'], ['Arm in arm', 'Right leans on left: FM'], ['Same round', 'Left starts every round: sync, sweeping up as they get closer']];
const LAMP_RATES = [['4 bars', 1 / 16], ['2 bars', 1 / 8], ['1 bar', 1 / 4], ['½ bar', 1 / 2], ['¼ bar', 1]];
const FILTERS = ['Round lenses (low-pass)', 'Heart lenses (band-pass)', 'Star lenses (high-pass)'];
const FX = ['Empty', 'Reverb', 'Delay', 'Drift', 'Chorus', 'Lo-fi', 'Rowdy'];
const FX_TIP = ['No effect here', 'A bigger room around them', 'They tell the same story again', 'Tipsy wobble: pitch drift', 'A crowd of voices: thicker', 'An old jukebox', 'Shouting: drive'];
const VOICES = ['Poly', 'Mono', 'Unison'];

// where things are, from the macros. The camera sits close: the two drinkers fill the scene.
const HEAD_R = 88;
const geo = () => {
  const gap = 140 + (1 - S.dist) * 320;
  const x1 = 800 - gap, x2 = 800 + gap;
  return { x1, x2, g1: x1 + 120, g2: x2 - 120, headY: 300, bodyY: 404, counterY: 625, backY: 600, frontY: 652 };
};
const VP = { x: 800, y: 330 }; // the vanishing point of the room
const GLASS_H = [110, 168, 198, 228], GLASS_W = [54, 78, 94, 110];
const drinkCol = (k) => C[['lager', 'stout', 'ipa', 'wheat', 'cider', 'sour', 'seltzer'][k]];
/** Two token colours (#rrggbb) mixed: t = 0 → a, 1 → b. */
const mixCol = (a, b, t) => { const h = (c, i) => parseInt(c.slice(1 + i * 2, 3 + i * 2), 16); return '#' + [0, 1, 2].map((i) => Math.round(h(a, i) + (h(b, i) - h(a, i)) * t).toString(16).padStart(2, '0')).join(''); };
/** How far they have merged (0 in the neutral zone … 1 shoulder to shoulder), eased as in the engine. */
const merged = () => { const x = clamp(2 * S.dist - 1); return x * x * (3 - 2 * x); };
const sideCol = (i) => C[i ? 'right' : 'left'];

/** Something that rarely moves: drawn as always while its `key` changes, then kept as a picture until it changes again.
    `x, y, w, h`: all it can touch, without its glow. `key` holds every value `paint` uses (colours and size are added). */
const kept = {};
function still(name, key, x, y, w, h, paint, alpha = 1) {
  const sc = sheet.width / W, o = (kept[name] ||= { key: '', pic: null, ok: false }), id = `${key}|${sheet.width}|${look}`;
  if (o.key !== id) { o.key = id; o.ok = false; if (alpha === 1) { paint(); return; } }
  const m = 18, dx = Math.max(0, Math.floor(x * sc - m)), dy = Math.max(0, Math.floor(y * sc - m)); // the glow is in screen pixels
  if (!o.ok) {
    o.pic ||= document.createElement('canvas');
    o.pic.width = Math.max(1, Math.min(sheet.width, Math.ceil((x + w) * sc + m)) - dx); o.pic.height = Math.max(1, Math.min(sheet.height, Math.ceil((y + h) * sc + m)) - dy);
    const main = ctx;
    ctx = o.pic.getContext('2d', { willReadFrequently: true });
    try { ctx.setTransform(sc, 0, 0, sc, -dx, -dy); paint(); } finally { ctx = main; }
    o.ok = true;
  }
  ctx.save(); plain(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = alpha; ctx.drawImage(o.pic, dx, dy); ctx.restore();
}
function rr(x, y, w, h, r) { ctx.beginPath(); ctx.roundRect(x, y, w, h, r); }
function circle(x, y, r) { ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); }
function poly(pts, close = true) { ctx.beginPath(); pts.forEach(([x, y], j) => (j ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); if (close) ctx.closePath(); }
function line(pts) { poly(pts, false); ctx.stroke(); }
/** neon: thin glowing line in a colour (Geode's look: line art on black). */
function neon(col, w = 2, glow = 10, a = 1) { ctx.strokeStyle = col; ctx.fillStyle = col; ctx.lineWidth = w; ctx.shadowColor = col; ctx.shadowBlur = glow; ctx.globalAlpha = a; }
function plain() { ctx.shadowBlur = 0; ctx.globalAlpha = 1; ctx.setLineDash([]); }
const vol = (i) => S[i ? 'v2' : 'v1']; // the meter's cap: 0..1
const meterLv = [0, 0];
/** What drinker i plays right now, 0..1 on a 48 dB scale (after its effects, from the engine); falls back gently. */
function meterLevel(i) {
  const pk = viz.peak[i];
  const db = pk > 1e-5 ? 20 * Math.log10(pk) : -96, t = clamp(1 + db / 48);
  return (meterLv[i] = t > meterLv[i] ? t : meterLv[i] * 0.92 ** beat);
}
const heard = (i) => vol(i) ** 2;       // how much of drinker i you hear
function label(text, x, y, col = C.mute, align = 'center') { ctx.save(); plain(); ctx.fillStyle = col; ctx.font = `500 13px ${FONT}`; ctx.textAlign = align; const t = spaced(text); if (x > -9000) ctx.fillText(t, x, y); const w = widthOf(t); ctx.restore(); return w; }
const spacedOf = new Map(), widths = new Map();
const spaced = (text) => { let t = spacedOf.get(text); if (t == null) { if (spacedOf.size > 500) spacedOf.clear(); spacedOf.set(text, (t = text.toUpperCase().split('').join(String.fromCharCode(8202)))); } return t; };
/** Measured again every 2 seconds: the font may still have been loading. */
function widthOf(t) { let w = widths.get(t); if (w == null) widths.set(t, (w = ctx.measureText(t).width)); return w; }

function draw(now) {
  const dt = Math.min(0.05, (now - (anim.last || now)) / 1000); anim.last = now; anim.t += dt;
  if (++frames % 120 === 1) { readPal(); widths.clear(); }
  beat = dt * 60;
  readViz();
  const k = 1 - Math.exp(-dt * 18);
  for (const key of ['amp', 'amp2', 'foam', 'blush', 'lamp']) anim[key] += (viz[key] - anim[key]) * k;
  anim.sw[0] += (viz.sw[0] - anim.sw[0]) * k; anim.sw[1] += (viz.sw[1] - anim.sw[1]) * k;
  const sc = sheet.width / W; ctx.setTransform(sc, 0, 0, sc, 0, 0);
  ctx.fillStyle = C.bg; ctx.fillRect(0, 0, W, H);
  hits = []; anchors = {}; labelRects = [];
  if (frames % 8 === 1 || drag) placeBoard(); // (reads the page's layout)
  BASE = io.base(); S = io.view(); // everything is drawn where it is now (moved by the boxes); labels say what you set
  try {
    const G = geo();
    ctx.save();
    drawRoom(G); drawBoard(); drawLamp(G);
    drawDrinker(G, 0); drawDrinker(G, 1);
    drawCounter(G); drawGlass(G, 0); drawGlass(G, 1); drawMerge(G); drawMods(); drawRouteIcons();
    ctx.restore();
  } finally { S = BASEP; }
  if (drag && drag.hit.preview) drag.hit.preview();
}

const MODS = [
  { id: 'e1', kind: 'env', name: 'ENV 1', col: 'm1' }, { id: 'e2', kind: 'env', name: 'ENV 2', col: 'm2' }, { id: 'e3', kind: 'env', name: 'ENV 3', col: 'm3' },
  { id: 'l1', kind: 'lfo', name: 'LFO 1', col: 'm4' }, { id: 'l2', kind: 'lfo', name: 'LFO 2', col: 'm5' }, { id: 'l3', kind: 'lfo', name: 'LFO 3', col: 'm6' },
];
const MOD = Object.fromEntries(MODS.map((m) => [m.id, m]));
const MOD_SIDES = [['e3', 'e2', 'e1'], ['l1', 'l2', 'l3']]; // nearest the meters first: reads ENV 1, ENV 2, ENV 3 | LFO 1, LFO 2, LFO 3
const LFO_SHAPES = ['Sine', 'Triangle', 'Square', 'Saw', 'Random'];
// the sync choices, short to long: [name, beats]. 1/1 = a bar of 4 beats
const SYNC_DIV = [['1/64', 1 / 16], ['1/32', 1 / 8], ['1/16', 1 / 4], ['1/8', 1 / 2], ['1/4', 1], ['1/2', 2], ['1/1', 4], ['8 beats', 8], ['16 beats', 16], ['32 beats', 32], ['64 beats', 64]];
const ND = SYNC_DIV.length;
/** A value written on the board, on a dark tag so it reads over the lines. */
function valTag(text, x, y, col) {
  ctx.save(); ctx.font = `600 12px ${FONT}`; const w = ctx.measureText(text).width + 12;
  ctx.fillStyle = C.bg; rr(x - w / 2, y - 13, w, 18, 5); ctx.fill(); neon(col, 1, 0, 0.6); ctx.stroke(); plain();
  ctx.fillStyle = col; ctx.textAlign = 'center'; ctx.fillText(text, x, y); ctx.restore();
}
const lfoDiv = (r) => SYNC_DIV[ND - 1 - Math.round(clamp(r) * (ND - 1))]; // speed up = shorter
/** An LFO's speed in Hz: free (0.05 … 12.8 Hz) or synced to the song (4 bars … 1/16). */
const lfoHz = (id, V = S) => (V[id + 'y'] ? BPM_() / 60 / lfoDiv(V[id + 'r'])[1] : 0.05 * Math.pow(2, V[id + 'r'] * 8));
/** An envelope time in seconds; synced = snapped to the nearest beat division. */
// synced envelope times: the handle's whole travel covers the 11 choices, whatever the tempo
const envNorm = (key, sec) => { const m = META[key]; return clamp(Math.log(sec / m.min) / Math.log(m.max / m.min)); };
const envIdx = (key, sec) => Math.round(envNorm(key, sec) * (ND - 1));
/** Where a synced time's handle sits (it steps between the 11 choices). */
const envSnapRaw = (key, sec) => { const m = META[key]; return m.min * Math.pow(m.max / m.min, envIdx(key, sec) / (ND - 1)); };
/** A time in seconds: as set, or (Sync on) the chosen note length at the song's tempo. k = 'A' | 'D' | 'R'. */
const envSec = (id, sec, V = S, k = 'A') => (V[id + 'y'] ? SYNC_DIV[envIdx(id + k, sec)][1] * 60 / BPM_() : sec);
const envName = (id, k, V = S) => (V[id + 'y'] ? SYNC_DIV[envIdx(id + k, V[id + k])][0] : secName(V[id + k]));
const secName = (t) => (t < 1 ? Math.round(t * 1000) + ' ms' : (t < 10 ? t.toFixed(1) : Math.round(t)) + ' s');
/** What the boxes put out right now (from the engine). */
const modOut = Object.fromEntries(MODS.map((m) => [m.id, 0]));
/** A box dropped on something: a link at half depth (or, if there is one, at least half). */
function addRoute(src, key) {
  if (key.startsWith(src) || !io.canLink(src, key)) return; // a box does not move itself
  io.addRoute(src, key);
}

/** A short name for what a link moves: L / R for the drinker it belongs to. */
function shortName(k) {
  const sd = (n) => (n === '1' || n === 'a' ? 'L ' : 'R '), ADSR = { A: 'attack', D: 'decay', S: 'sustain', R: 'release' };
  let m;
  if ((m = /^(cut|wet|res)([12])$/.exec(k))) return sd(m[2]) + { cut: 'cutoff', wet: 'tint', res: 'glint' }[m[1]];
  if ((m = /^d([12])([thz])$/.exec(k))) return sd(m[1]) + { t: 'tipsy', h: 'head', z: 'fizz' }[m[2]];
  if ((m = /^v([12])$/.exec(k))) return sd(m[1]) + 'volume';
  if ((m = /^([ab])([012])$/.exec(k))) return sd(m[1]) + ORGANS[+m[2]];
  if ((m = /^([acfb])([ADSR])$/.exec(k))) return { a: 'L beer', c: 'R beer', f: 'foam', b: 'buzz' }[m[1]] + ' ' + ADSR[m[2]];
  if ((m = /^([el][123])([ADSRLr])$/.exec(k))) return MOD[m[1]].name + ' ' + (ADSR[m[2]] || { L: 'level', r: 'speed' }[m[2]]);
  return { foam: 'foam amount', blush: 'buzz amount', dist: 'closeness', lamp: 'lamp swing', glide: 'slide' }[k] || META[k].label;
}

/* where each link's icon goes: next to the text of the thing it moves, on that drinker's side */
let anchors = {};
function anch(keys, x, y, dx = 1, dy = 0) { for (const k of keys) (anchors[k] ||= []).push({ x, y, dx, dy }); }
/** A label on the outer side of a drinker; the icons of links to its keys go beyond the end of the text. */
let labelRects = []; // where the drinkers' labels went this frame (the self-test checks none sits on the board)
function labelA(text, ox, y, i, keys, col = C.xray) {
  const w = label(text.replace(/\d+%/, '100%'), -9999, -9999, col, 'left');
  const x0 = i ? ox : ox - w, B = BOARD;
  if (x0 < B.x + B.w + 8 && x0 + w > B.x - 8 && y - 12 < B.y + B.h + 8) y = B.y + B.h + 20; // never on the board: it steps below it
  label(text, ox, y, col, i ? 'left' : 'right'); labelRects.push({ x: x0, y: y - 12, w, h: 16, text }); // icon spot as if the number were 100%: it never shifts
  anch(keys, i ? ox + w + 16 : ox - w - 16, y - 5, i ? 1 : -1, 0);
}

/* ---------- the boxes, on the counter either side of the level meters: envelopes left, LFOs right ---------- */
const BOX = { w: 150, h: 64, y: 674, gap: 18, inner: 120 }; // inner = distance from the middle to the nearest box
function boxRect(id) {
  const side = MOD_SIDES[0].includes(id) ? 0 : 1, j = MOD_SIDES[side].indexOf(id); // j = 0 nearest the middle
  const off = BOX.inner + j * (BOX.w + BOX.gap);
  return { x: side ? 800 + off : 800 - off - BOX.w, y: BOX.y, w: BOX.w, h: BOX.h, side };
}
function shapeY(m, t) { // the box's shape at t (0..1 across the box), 0..1 up
  if (m.kind === 'lfo') { const x = (t * 2) % 1, sh = S[m.id + 's'] | 0; return 0.5 + 0.5 * [Math.sin(x * Math.PI * 2), 1 - 4 * Math.abs(x - 0.5), x < 0.5 ? 1 : -1, 2 * x - 1, [0.3, -0.8, 0.9, -0.2][Math.floor(t * 4)] || 0][sh]; }
  const A = Math.sqrt(S[m.id + 'A']), D = Math.sqrt(S[m.id + 'D']), R = Math.sqrt(S[m.id + 'R']), H = S[m.id + 'm'] ? 0 : 0.5, tot = A + D + H + R, Su = S[m.id + 'S'];
  const u = t * tot; if (u < A) return u / A; if (u < A + D) return 1 - (1 - Su) * (u - A) / D; if (u < A + D + H) return Su; return Su * (1 - (u - A - D - H) / R);
}
const modTargets = (m) => (m.kind === 'lfo' ? [m.id + 'r', m.id + 'L'] : [m.id + 'A', m.id + 'D', m.id + 'S', m.id + 'R', m.id + 'L']);
function drawMods() {
  for (const m of MODS) {
    const b = boxRect(m.id), col = C[m.col], out = modOut[m.id], sel = boardTab === m.id, lvl = m.kind === 'lfo' ? 0.5 + 0.5 * out : out;
    ctx.fillStyle = C.bg; rr(b.x, b.y, b.w, b.h, 6); ctx.fill();
    // the level inside, like the beer in the glass
    ctx.save(); rr(b.x, b.y, b.w, b.h, 6); ctx.clip();
    const ly = b.y + b.h - lvl * (b.h - 6) - 3; ctx.fillStyle = col; ctx.globalAlpha = 0.16; ctx.fillRect(b.x, ly, b.w, b.y + b.h - ly);
    neon(col, 1.6, 8, 0.8); line([[b.x, ly], [b.x + b.w, ly]]); ctx.restore(); plain();
    still('box' + m.id, [sel, ...['A', 'D', 'S', 'R', 's', 'm', 'y'].map((k) => S[m.id + k])], b.x, b.y, b.w, b.h, () => {
    const pts = []; for (let q = 0; q <= 40; q++) { const t = q / 40; pts.push([b.x + 8 + t * (b.w - 16), b.y + b.h - 8 - shapeY(m, t) * (b.h - 28)]); }
    neon(col, 1.4, 6, 0.75); line(pts); plain();
    neon(col, sel ? 2.6 : 1.8, sel ? 16 : 10, 1); rr(b.x, b.y, b.w, b.h, 6); ctx.stroke(); plain();
    label(m.name, b.x + 8, b.y + 16, col, 'left');
    ctx.save(); ctx.font = `500 10px ${FONT}`; ctx.textAlign = 'right'; ctx.fillStyle = C.mute; ctx.fillText(((S[m.id + 'm'] ? 'free' : 'retrig') + (S[m.id + 'y'] ? ' · sync' : '')).toUpperCase(), b.x + b.w - 8, b.y + 15); ctx.restore(); });
    spots['box' + m.id] = { x: b.x + b.w / 2, y: b.y + b.h / 2 };
    hits.push({ x: b.x, y: b.y, w: b.w, h: b.h, cursor: 'grab', modSrc: m.id, targets: modTargets(m),
      tip: `${m.name}|Hold and drop it on anything you drag in the bar: that thing moves with it · click: its settings on the board`,
      click: () => { boardTab = m.id; },
      drag: (d, st) => { st.p = d; },
      preview: () => { const p = drag.st.p; if (!p) return; const c = C[m.col];
        const t = hitAt(p); if (t && t.targets && t.modSrc !== m.id && t.targets.some((k) => io.canLink(m.id, k))) { neon(c, 2, 14, 0.9); if (t.r != null) circle(t.cx, t.cy, t.r + 4); else rr(t.x - 4, t.y - 4, t.w + 8, t.h + 8, 8); ctx.stroke(); plain();
          label(t.targets.filter((k) => io.canLink(m.id, k)).map(shortName).join(' · '), p.x + 18, p.y + 32, c, 'left'); }
        neon(c, 2, 12, 0.8); ctx.setLineDash([3, 7]); line([[b.x + b.w / 2, b.y], [p.x, p.y]]); plain();
        modIcon(m, p.x, p.y, 0.5); },
      end: (d) => { const t = hitAt(d); if (!t || !t.targets || t.modSrc === m.id) return;
        const ok = t.targets.filter((k) => io.canLink(m.id, k)); if (!ok.length) return;
        if (ok.length === 1) addRoute(m.id, ok[0]);
        else openTiles(d, ok.map((k) => ({ label: shortName(k), tip: META[k].label, pick: () => addRoute(m.id, k), icon: 'mod' + m.id }))); } });
  }
}
/** A link's icon: a small square in its box's colour, filled as far as the amount. */
function modIcon(m, x, y, amt) {
  const col = C[m.col];
  ctx.fillStyle = C.bg; rr(x - 9, y - 9, 18, 18, 4); ctx.fill();
  ctx.save(); rr(x - 9, y - 9, 18, 18, 4); ctx.clip(); ctx.fillStyle = col; ctx.globalAlpha = 0.55; ctx.fillRect(x - 9, y + 9 - 18 * amt, 18, 18 * amt); ctx.restore();
  neon(col, 1.6, 8, 1); rr(x - 9, y - 9, 18, 18, 4); ctx.stroke();
  ctx.beginPath(); if (m.kind === 'lfo') { for (let q = 0; q <= 10; q++) { const px = x - 6 + q * 1.2, py = y - Math.sin(q / 10 * Math.PI * 2) * 4; q ? ctx.lineTo(px, py) : ctx.moveTo(px, py); } } else { ctx.moveTo(x - 6, y + 5); ctx.lineTo(x - 3, y - 5); ctx.lineTo(x + 1, y); ctx.lineTo(x + 4, y); ctx.lineTo(x + 6, y + 5); }
  ctx.lineWidth = 1.3; ctx.stroke(); plain();
}
function iconHit(r, x, y, spotKey) {
  const m = MOD[r.src];
  spots[spotKey] = { x, y };
  hits.push({ cx: x, cy: y, r: 12, cursor: 'ns-resize',
    tip: `${m.name} → ${shortName(r.key)}|Drag up / down: how much (${Math.round(r.amt * 100)}%) · double-click: remove the link`,
    start: () => ({ a: r.amt }), drag: (d, st) => { io.setRouteAmt(r.i, clamp(st.a - (d.y - st.y0) / 120)); },
    dbl: () => io.removeRoute(r.i) });
}
function drawRouteIcons() {
  const used = {}; // icons at the same spot line up one after another
  for (const r of io.routes()) {
    const list = anchors[r.key];
    if (list) list.forEach((a, ai) => {
      const sk = Math.round(a.x) + ',' + Math.round(a.y), n = used[sk] = (used[sk] ?? -1) + 1;
      const x = a.x + a.dx * n * 22, y = a.y + a.dy * n * 22;
      modIcon(MOD[r.src], x, y, r.amt); iconHit(r, x, y, 'icon' + r.src + r.key + ai);
    });
    else { // no text for it: beside its box on the counter, with a short name
      const b = boxRect(r.src), n = used[r.src] = (used[r.src] ?? -1) + 1, x = b.x + 12, y = b.y + b.h + 18 + n * 24;
      modIcon(MOD[r.src], x, y, r.amt); label(shortName(r.key), x + 16, y + 5, C[MOD[r.src].col], 'left'); iconHit(r, x, y, 'icon' + r.src + r.key + 'box');
    }
  }
}
/** The board for a box: the shape, its handles, and the two switches (Retrig / Free, Hz / Sync). */
function drawModSwitches(m) {
  const B = BOARD, col = C[m.col];
  const sw = (y, key, a, b, tipA, tipB) => {
    const x = B.x + B.w - 132, w = 120, h = 22, on = S[key] ? 1 : 0;
    for (const k of [0, 1]) {
      const bx = x + k * w / 2; rr(bx, y, w / 2, h, 6); ctx.fillStyle = on === k ? C.uiHi : C.bg; ctx.fill(); neon(on === k ? col : C.mute, 1.4, on === k ? 8 : 0, on === k ? 1 : 0.6); ctx.stroke(); plain();
      label(k ? b : a, bx + w / 4, y + 15, on === k ? col : C.mute);
      hits.push({ x: bx, y, w: w / 2, h, cursor: 'pointer', tip: `${m.name}: ${k ? b : a}|${k ? tipB : tipA}`, click: () => { S[key] = k; } });
    }
  };
  sw(B.y + 12, m.id + 'm', 'retrig', 'free', m.kind === 'env' ? 'Starts again on every note, lets go when all keys are up' : 'The wave starts again on every note', m.kind === 'env' ? 'Loops on its own: attack, decay, release, again' : 'The wave runs on, whatever you play');
  sw(B.y + 40, m.id + 'y', m.kind === 'env' ? 'sec' : 'hz', 'sync', m.kind === 'env' ? 'Times in seconds' : 'Speed in Hz', m.kind === 'env' ? 'Times snap to the song’s beats' : 'Speed follows the song: 4 bars … 1/16');
}
function drawLfoBoard(m) {
  const B = BOARD, col = C[m.col], ix = B.x + 30, wv = B.w - 60, half = (B.h - 92) / 2, base = B.y + B.h - 30 - half, amp = half * S[m.id + 'L'];
  const hz = lfoHz(m.id, S), cyc = clamp(hz * 2, 0.25, 12), sh = S[m.id + 's'] | 0; // the board shows 2 seconds
  const f = (x) => [Math.sin(x * Math.PI * 2), 1 - 4 * Math.abs(x - 0.5), x < 0.5 ? 1 : -1, 2 * x - 1, [0.3, -0.8, 0.9, -0.2][Math.floor(x) % 4]][sh];
  const pts = []; for (let q = 0; q <= 160; q++) { const t = q / 160, x = t * cyc; pts.push([ix + t * wv, base - f(sh === 4 ? x : x % 1) * amp]); }
  neon(col, 2.6, 10, 1); line(pts); plain();
  neon(C.line, 1, 0, 0.25); line([[ix, base], [ix + wv, base]]); plain();
  hits.push({ x: ix, y: base - half - 6, w: wv, h: half * 2 + 12, cursor: 'pointer', tip: `${m.name}: ${LFO_SHAPES[sh]}|click: another shape`,
    click: (pt) => openTiles(pt, LFO_SHAPES.map((n, j) => ({ label: n, on: sh === j, pick: () => (S[m.id + 's'] = j), icon: 'shape' + j }))) });
  const hx = ix + Math.min(1, 1 / cyc) * wv, px = ix + Math.min(1, 0.25 / cyc) * wv;
  const speed = S[m.id + 'y'] ? lfoDiv(S[m.id + 'r'])[0] : (hz < 1 ? hz.toFixed(2) : hz.toFixed(1)) + ' Hz';
  const handle = (x, y, tip, onDrag, targets, spot) => { circle(x, y, 8); ctx.fillStyle = C.bg; ctx.fill(); neon(col, 2.2, 10); ctx.stroke(); plain(); hits.push({ cx: x, cy: y, r: 20, tip, cursor: 'grab', drag: onDrag, targets }); spots[spot] = { x, y }; };
  handle(hx, base, `${m.name}: speed|Drag sideways · ${speed}`, (d, st) => { S[m.id + 'r'] = clamp(st.r - (d.x - st.x0) / 300); }, [m.id + 'r'], 'lfoRate');
  hits[hits.length - 1].start = () => ({ r: S[m.id + 'r'] });
  valTag(speed, clamp(hx, B.x + 40, B.x + B.w - 40), base - 16, col); // the speed, always in sight by its handle
  handle(px, base - amp, `${m.name}: level|Drag up / down · ${Math.round(S[m.id + 'L'] * 100)}%`, (d) => { S[m.id + 'L'] = clamp((base - d.y) / half); }, [m.id + 'L'], 'lfoLevel');
  label(`${m.name} · ${speed} · ${LFO_SHAPES[sh]}`, ix, B.y + B.h - 8, col, 'left');
  drawModSwitches(m);
}

/* ---------- the room: a wireframe bar in perspective, like Geode's room ---------- */
function drawRoom(G) { still('room', '', 0, 0, W, G.backY + 140, () => paintRoom(G), (0.55 + 0.25 * anim.lamp) / 0.8); } // the lamp's light: how strongly it shows
function paintRoom(G) {
  const lit = 0.8;
  const bw = { l: 250, r: 1350, t: 60, b: G.backY }; // the back wall
  neon(C.line, 1.4, 8, 0.5 * lit);
  poly([[bw.l, bw.t], [bw.r, bw.t], [bw.r, bw.b], [bw.l, bw.b]]); ctx.stroke();
  for (const [x, y, X, Y] of [[bw.l, bw.t, -60, -200], [bw.r, bw.t, W + 60, -200], [bw.l, bw.b, -60, H * 0.82], [bw.r, bw.b, W + 60, H * 0.82]]) line([[x, y], [X, Y]]);
  // ceiling beams, fading into the dark
  for (let i = 1; i <= 3; i++) { const t = i / 4; ctx.globalAlpha = 0.22 * lit; line([[bw.l - t * 310, bw.t - t * 260], [bw.r + t * 310, bw.t - t * 260]]); }
  // the back bar: two shelves of bottles, faint
  ctx.globalAlpha = 0.28 * lit;
  for (const sy of [235, 395]) {
    line([[bw.l + 20, sy], [bw.r - 20, sy]]);
    for (let x = bw.l + 50, n = 0; x < bw.r - 40; x += 46 + (n * 37) % 23, n++) {
      const h = 52 + (n * 53) % 40, w = 16 + (n % 3) * 4;
      line([[x - w / 2, sy], [x - w / 2, sy - h * 0.62], [x - 4, sy - h * 0.8], [x - 4, sy - h], [x + 4, sy - h], [x + 4, sy - h * 0.8], [x + w / 2, sy - h * 0.62], [x + w / 2, sy]]);
    }
  }
  // the floor grid in front of the bar is hidden by the counter; the wall has a few vertical lines
  ctx.globalAlpha = 0.14 * lit;
  for (let i = 1; i < 8; i++) { const x = bw.l + i * (bw.r - bw.l) / 8; line([[x, bw.t], [x, 120]]); }
  plain();
}

/* ---------- the chalkboard: the envelopes, drawn as the pour (a neon menu board) ---------- */
const BOARD = { x: 36, y: 36, w: 390, h: 200 };
/** The board steps down (and gets shorter) to keep out of the studio's corner: the panel's badge (contract G2). */
function placeBoard() {
  const ko = io.keepOut(), top = 36, bottom = 236;
  BOARD.y = ko && ko.x < BOARD.x + BOARD.w && ko.x + ko.w > BOARD.x && ko.y < bottom ? Math.min(bottom - 110, Math.max(top, ko.y + ko.h + 10)) : top;
  BOARD.h = bottom - BOARD.y;
}
let boardTab = 0; // 0 left beer (left amp), 1 right beer (right amp), 2 foam (filter env), 3 buzz (mod env)
const ENVS = [['a', 'left', 'The left beer (left drinker\'s volume over a note)', 'fill · first sips · what is left · finishing it'], ['c', 'right', 'The right beer (right drinker\'s volume over a note)', 'fill · first sips · what is left · finishing it'], ['f', 'foamLine', 'The foam (filter envelope)', 'at the start of each note the goggles clear (brighter), then settle back (duller); drag the peak up / down = how much'], ['b', 'buzz', 'The buzz (a slow change during each note)', 'while you hold a note, the right drinker\'s tone slowly changes and the two sound closer together; the peak = how strong, the dots = how fast it comes and goes'],
  ...[1, 2, 3].map((i) => ['e' + i, 'm' + i, 'ENV ' + i, 'attack · decay and sustain · release; the peak = its level; drop its box on anything to move it'])]; // 4-6: the ENV boxes
// the board's time axis: logarithmic, so 1 ms … 16 s fits; each stage up to 96 px
const TW = 96, TL = Math.log(1 + 16 / 0.02);
const tw = (sec) => TW * Math.log(1 + sec / 0.02) / TL;
const twInv = (px) => 0.02 * (Math.exp(clamp(px / TW) * TL) - 1);
function envPts(i) {
  const p = ENVS[i][0], ix = BOARD.x + 30, base = BOARD.y + BOARD.h - 24, top = BOARD.y + 58, hgt = base - top;
  const amt = i < 2 ? 1 : i === 2 ? S.foam : i === 3 ? S.blush : S[p + 'L'];
  const T = (k) => (i >= 4 && S[p + 'y'] ? envSnapRaw(p + k, S[p + k]) : S[p + k]); // synced: the handle steps between the choices
  const xa = ix + tw(T('A')), xd = xa + tw(T('D')), xs = xd + 40, xr = xs + tw(T('R'));
  return { ix, base, hgt, amt, pts: [[ix, base], [xa, base - hgt * amt], [xd, base - hgt * amt * S[p + 'S']], [xs, base - hgt * amt * S[p + 'S']], [xr, base]] };
}
function drawBoard() {
  const B = BOARD, mod = typeof boardTab === 'string' ? MOD[boardTab] : null;
  const bt = mod && mod.kind === 'env' ? 3 + Number(boardTab[1]) : boardTab; // ENV 1-3 use the envelope board (ENVS 4-6)
  hits.push({ x: B.x, y: B.y, w: B.w, h: B.h, tip: mod ? `${mod.name}|Its settings. Drop its box on anything you drag to move it.` : 'The board|' + ENVS[bt][2] + ': ' + ENVS[bt][3] + '. Drag the dots.' });
  ctx.fillStyle = C.bg; rr(B.x, B.y, B.w, B.h, 8); ctx.fill();
  neon(mod ? C[mod.col] : C.line, 1.4, 8, 0.7); rr(B.x, B.y, B.w, B.h, 8); ctx.stroke(); plain();
  // tabs: left glass, right glass, foam, the buzz (a nose); a box's settings show when you click the box
  for (let i = 0; i < 4; i++) {
    const x = B.x + 28 + i * 52, y = B.y + 26, on = boardTab === i, col = C[ENVS[i][1]];
    neon(col, on ? 2.4 : 1.4, on ? 10 : 0, on ? 1 : 0.5);
    if (i < 2) { line([[x - 9, y - 12], [x - 7, y + 12], [x + 7, y + 12], [x + 9, y - 12]]); ctx.shadowBlur = 0; ctx.font = `500 12px ${FONT}`; ctx.textAlign = 'center'; ctx.fillText(i ? 'R' : 'L', x, y + 6); }
    else if (i === 2) { ctx.beginPath(); ctx.arc(x - 6, y + 2, 7, Math.PI, 0); ctx.arc(x + 6, y + 2, 7, Math.PI, 0); ctx.lineTo(x + 13, y + 8); ctx.lineTo(x - 13, y + 8); ctx.closePath(); ctx.stroke(); }
    else { circle(x, y, 11); ctx.stroke(); circle(x, y + 2, 4); ctx.fill(); }
    if (on) line([[x - 14, y + 20], [x + 14, y + 20]]);
    plain();
    hits.push({ x: x - 22, y: y - 20, w: 44, h: 44, tip: ENVS[i][2] + '|' + ENVS[i][3] + ' · click: edit it on the board', click: () => { boardTab = i; } });
  }
  if (mod && mod.kind === 'lfo') { drawLfoBoard(mod); return; }
  for (const i of (bt >= 4 ? [bt] : [0, 1, 2, 3].filter((j) => j !== bt).concat(bt))) {
    const { pts } = envPts(i), on = i === bt;
    neon(C[ENVS[i][1]], on ? 2.6 : 1.4, on ? 10 : 0, on ? 1 : 0.3); ctx.setLineDash(on ? [] : [5, 6]);
    line(pts); plain();
  }
  const E = envPts(bt), p = ENVS[bt][0], col = C[ENVS[bt][1]], amtKey = bt === 2 ? 'foam' : bt === 3 ? 'blush' : bt >= 4 ? p + 'L' : null;
  const tsec = (k) => (bt >= 4 ? envName(p, k.slice(-1)) : secName(S[k]));
  const handle = (x, y, tip, onDrag, targets, spot) => {
    circle(x, y, 8); ctx.fillStyle = C.bg; ctx.fill(); neon(col, 2.2, 10); ctx.stroke(); plain();
    hits.push({ cx: x, cy: y, r: 20, tip, cursor: 'grab', drag: onDrag, targets }); spots[spot] = { x, y };
  };
  const [p0, pa, pd, ps, pr] = E.pts;
  handle(pa[0], pa[1], ENVS[bt][2] + `|Attack: drag sideways${amtKey ? ', up / down = how much' : ''} · ${tsec(p + 'A')}`, (d) => {
    S[p + 'A'] = clamp(twInv(d.x - p0[0]), 0.001, 16); if (amtKey) S[amtKey] = clamp((E.base - d.y) / E.hgt); }, amtKey ? [p + 'A', amtKey] : [p + 'A'], 'dotA');
  handle(pd[0], pd[1], ENVS[bt][2] + `|Decay and sustain: drag sideways = how long, up / down = how much is left · ${tsec(p + 'D')}, ${Math.round(S[p + 'S'] * 100)}%`, (d) => {
    S[p + 'D'] = clamp(twInv(d.x - pa[0]), 0.01, 16); S[p + 'S'] = clamp((E.base - d.y) / Math.max(1, E.hgt * E.amt)); }, [p + 'D', p + 'S'], 'dotD');
  handle(pr[0], pr[1], ENVS[bt][2] + `|Release: drag sideways · ${tsec(p + 'R')}`, (d) => { S[p + 'R'] = clamp(twInv(d.x - ps[0]), 0.01, 16); }, [p + 'R'], 'dotR');
  if (bt >= 4) { // a box's envelope: each time written by its dot, so a synced length is always in sight
    const tl = (x, y, k) => valTag(tsec(p + k), clamp(x, B.x + 34, B.x + B.w - 34), clamp(y, B.y + 70, B.y + B.h - 30), col);
    tl(pa[0], pa[1] - 16, 'A'); tl(pd[0] + 4, pd[1] - 16, 'D'); tl(pr[0], pr[1] - 18, 'R'); }
  if (mod) { label(mod.name + (S[p + 'm'] ? ' · loops' : ' · every note'), B.x + 30, B.y + B.h - 8, col, 'left'); drawModSwitches(mod); }
}

/* ---------- the lamp: LFO 1 (global) ---------- */
function drawLamp(G) {
  const sw = S.lamp, ang = io.live() ? anim.lamp * 0.5 : Math.sin(anim.t * 1.3 * LAMP_RATES[S.lampRate][1] * 2) * sw * 0.5;
  const px = 800, py = 0, len = 140, lx = px + Math.sin(ang) * len, ly = py + Math.cos(ang) * len;
  // light: a soft cone and two faint edges
  const g = ctx.createRadialGradient(lx, ly + 20, 10, lx, ly + 260, 460); g.addColorStop(0, C.lampGlow); g.addColorStop(1, 'transparent');
  const fx = Math.sin(ang) * 260;
  ctx.fillStyle = g; poly([[lx - 34, ly + 16], [lx + 34, ly + 16], [lx + 320 + fx, G.backY], [lx - 320 + fx, G.backY]]); ctx.fill();
  neon(C.acc, 1, 0, 0.18); line([[lx - 34, ly + 16], [lx - 320 + fx, G.backY]]); line([[lx + 34, ly + 16], [lx + 320 + fx, G.backY]]); plain();
  neon(C.acc, 1.4, 6, 0.8); line([[px, py], [lx, ly]]);
  ctx.save(); ctx.translate(lx, ly); ctx.rotate(-ang);
  neon(C.acc, 2, 10); poly([[-12, -4], [12, -4], [42, 18], [-42, 18]]); ctx.fillStyle = C.bg; ctx.fill(); ctx.stroke();
  circle(0, 22, 7); ctx.fillStyle = C.acc; ctx.shadowBlur = 24; ctx.fill(); ctx.restore(); plain();
  hits.push({ cx: lx, cy: ly + 8, r: 50, cursor: 'ew-resize', targets: ['lamp'],
    tip: `The lamp|Push it sideways: how far it swings (it sweeps the goggles and the closeness) · click: how fast (${LAMP_RATES[S.lampRate][0]}) · ${Math.round(S.lamp * 100)}%`,
    drag: (d) => { S.lamp = clamp(Math.abs(d.x - 800) / 230); }, click: (pt) => openTiles(pt, LAMP_RATES.map(([n], i) => ({ label: n, on: S.lampRate === i, pick: () => (S.lampRate = i), icon: 'lamp' + i }))) });
}

function drawFxIcon(fx, x, y, r, g = ctx) {
  g.save(); g.strokeStyle = C.ink; g.fillStyle = C.ink; g.lineWidth = 2; g.lineCap = 'round';
  g.beginPath();
  if (fx === 0) { g.moveTo(x - r * 0.5, y); g.lineTo(x + r * 0.5, y); }
  else if (fx === 1) { g.arc(x, y, r * 0.35, 0, 7); g.moveTo(x + r * 0.8, y); g.arc(x, y, r * 0.8, 0, 7); }
  else if (fx === 2) { for (let i = 0; i < 3; i++) { g.moveTo(x - r + i * r * 0.7 + r * 0.3, y - r * 0.5); g.arc(x - r + i * r * 0.7, y, r * 0.3, 0, 7); } }
  else if (fx === 3) { g.moveTo(x - r, y); for (let i = 0; i <= 20; i++) g.lineTo(x - r + i * r / 10, y + Math.sin(i / 20 * 6.3) * r * 0.45); }
  else if (fx === 4) { for (const dx of [-0.6, 0, 0.6]) { g.moveTo(x + dx * r + r * 0.28, y - r * 0.2); g.arc(x + dx * r, y - r * 0.2, r * 0.28, 0, 7); g.moveTo(x + dx * r - r * 0.35, y + r * 0.6); g.lineTo(x + dx * r + r * 0.35, y + r * 0.6); } }
  else if (fx === 5) { g.rect(x - r * 0.8, y - r * 0.6, r * 1.6, r * 1.2); g.moveTo(x - r * 0.4 + r * 0.25, y); g.arc(x - r * 0.4, y, r * 0.25, 0, 7); g.moveTo(x + r * 0.4 + r * 0.25, y); g.arc(x + r * 0.4, y, r * 0.25, 0, 7); }
  else if (fx === 6) { for (let i = -1; i <= 1; i++) { g.moveTo(x - r * 0.2, y + i * r * 0.5); g.lineTo(x + r * 0.8, y + i * r * 0.7); } g.moveTo(x - r * 0.35, y); g.arc(x - r * 0.6, y, r * 0.25, 0, 7); }
  g.stroke(); g.restore();
}
/* ---------- the drinkers: the oscillators. Two crystal figures, always seen by X-ray: inside each one are their
   own sunglasses (their filter) and their own three effects, in the order the sound flows: stomach → heart → brain ---------- */
const ORGANS = ['stomach', 'heart', 'brain'];
const spots = {}; // where the clickable parts were drawn last frame (the self-test drags them)
function headShape(i, R) { // left: a flat-topped crystal; right: a pointed one with a spiky crown
  const pts = [];
  if (i) { for (let k = 0; k < 6; k++) { const a = -Math.PI / 2 + k * Math.PI / 3; pts.push([Math.cos(a) * R, Math.sin(a) * R * 1.02]); } pts[0] = [0, -R * 1.18]; }
  else { for (let k = 0; k < 6; k++) { const a = -Math.PI / 2 + Math.PI / 6 + k * Math.PI / 3; pts.push([Math.cos(a) * R, Math.sin(a) * R]); } }
  return pts;
}
/** One organ's outline as a path, centred on (cx, cy), size u. */
function organPath(kind, cx, cy, u, wob = 0) {
  ctx.beginPath();
  if (kind === 0) ctx.ellipse(cx, cy, u * 1.9, u, 0, 0, Math.PI * 2); // stomach
  else if (kind === 1) { const h = u; ctx.moveTo(cx, cy + h); ctx.bezierCurveTo(cx - h * 1.6, cy, cx - h * 0.8, cy - h * 1.2, cx, cy - h * 0.4); ctx.bezierCurveTo(cx + h * 0.8, cy - h * 1.2, cx + h * 1.6, cy, cx, cy + h); } // heart
  else { for (let a = 0; a <= 28; a++) { const t = a / 28 * Math.PI * 2, r = u * (0.86 + 0.14 * Math.sin(t * 7 + wob)); a ? ctx.lineTo(cx + Math.cos(t) * r * 1.2, cy + Math.sin(t) * r * 0.82) : ctx.moveTo(cx + Math.cos(t) * r * 1.2, cy + Math.sin(t) * r * 0.82); } ctx.closePath(); } // brain
}
/** An organ holding an effect: its glow is how much, its motion is which effect. */
function drawOrgan(kind, cx, cy, u, fx, amt, side) {
  const t = anim.t, on = fx > 0, a = on ? 0.35 + 0.65 * amt : 0.3, col = on ? C.xray : C.mute, s = side ? 1 : -1;
  ctx.save();
  ctx.fillStyle = C.bg; organPath(kind, cx, cy, u); ctx.globalAlpha = 0.7; ctx.fill(); ctx.globalAlpha = 1;
  if (on && amt > 0.01) {
    if (fx === 1) { for (let r = 0; r < 3; r++) { const k = (t * 0.5 + r / 3) % 1; neon(col, 1.2, 8, a * (1 - k)); organPath(kind, cx, cy, u * (1 + k * (0.3 + amt * 0.9))); ctx.stroke(); } } // reverb: the room grows out of it
    else if (fx === 2) { const n = 1 + Math.round(amt * 4); for (let r = n; r >= 1; r--) { neon(col, 1.2, 6, a * Math.pow(0.6, r)); organPath(kind, cx - s * r * u * 0.45, cy - r * 3, u); ctx.stroke(); } } // delay: echoes trail behind
    else if (fx === 3) { ctx.translate(Math.sin(t * 1.7) * u * 0.25 * amt, Math.cos(t * 1.3) * u * 0.12 * amt); } // drift: it wanders
    else if (fx === 4) { for (const d of [-1, 1]) { neon(col, 1.2, 6, a * 0.6); organPath(kind, cx + d * u * 0.22 * amt * (1 + 0.4 * Math.sin(t * 2.4 + d)), cy, u); ctx.stroke(); } } // chorus: friends alongside
    else if (fx === 6) { ctx.translate((Math.random() - 0.5) * u * 0.12 * amt, (Math.random() - 0.5) * u * 0.12 * amt); } // rowdy: it shakes
  }
  neon(col, on ? 2 : 1.4, on ? 6 + 14 * amt : 0, a); if (!on) ctx.setLineDash([4, 6]);
  organPath(kind, cx, cy, u, t * 0.6); ctx.stroke(); plain();
  if (on && fx === 5 && amt > 0.01) { ctx.save(); organPath(kind, cx, cy, u); ctx.clip(); neon(col, 1, 0, a * 0.5); for (let y = cy - u * 1.2; y < cy + u * 1.2; y += 5) line([[cx - u * 2, y], [cx + u * 2, y]]); ctx.restore(); plain(); } // lo-fi: scanlines
  if (on && fx === 6 && amt > 0.01) { neon(C.acc, 1.4, 8, a); for (let q = 0; q < 5; q++) { const an = q / 5 * Math.PI * 2 + t * 3, r0 = u * 1.25, r1 = r0 + u * 0.5 * amt * Math.random(); line([[cx + Math.cos(an) * r0, cy + Math.sin(an) * r0 * 0.8], [cx + Math.cos(an) * r1, cy + Math.sin(an) * r1 * 0.8]]); } plain(); }
  drawFxIcon(fx, cx, cy, Math.min(12, u * 0.6));
  ctx.restore();
}
function organHit(i, j, x, y, r) {
  const key = 'ab'[i] + j, fx = S[key + 'fx'], amt = S[key], side = i ? 'Right' : 'Left';
  spots['organ' + i + j] = { x, y };
  hits.push({ cx: x, cy: y, r, cursor: 'ns-resize', targets: [key],
    tip: `${side} ${ORGANS[j]}: ${FX[fx]}${fx ? ' ' + Math.round(amt * 100) + '%' : ''}|Effect ${j + 1} of 3 (the sound flows stomach → heart → brain) · drag up / down: how much · click: pick the effect`,
    start: () => ({ a: S[key] }), drag: (d, st) => { S[key] = clamp(st.a - (d.y - st.y0) / 140); },
    click: (pt) => openTiles(pt, FX.map((n, k) => ({ label: n, tip: FX_TIP[k], on: fx === k, pick: () => { S[key + 'fx'] = k; if (k && S[key] < 0.05) S[key] = 0.4; }, icon: 'fx' + k }))) });
}
const fxLabel = (i, j) => { const key = 'ab'[i] + j, fx = BASE[key + 'fx']; return fx ? `${FX[fx]} ${Math.round(BASE[key] * 100)}%` : 'empty'; }; // the value you set: a moving number is distracting
const TINT_GLINT = [['None', 0], ['A little', 0.3], ['Lots', 0.6], ['Mirror', 0.85]];

function drawDrinker(G, i) {
  const x = i ? G.x2 : G.x1, s = i ? -1 : 1, tipsy = S[i ? 'd2t' : 'd1t'], hab = S[i ? 'd2b' : 'd1b'], sw = anim.sw[i];
  const col = sideCol(i), R = HEAD_R, n = i + 1;
  const idle = Math.sin(anim.t * (0.8 + i * 0.2)) * tipsy;
  let tilt = (io.live() ? sw * 0.5 : idle * 0.4) + s * S.dist * 0.08, bob = 0;
  if (hab === 1) { tilt *= 0.3; bob = (io.live() ? sw : idle) * 10; }
  if (hab === 2) bob = Math.abs(io.live() ? sw : idle) * -8;
  if (hab === 3) bob = (io.live() ? sw : idle) * -14;
  const bodyY = G.bodyY + (hab === 2 ? bob : 0), neckY = bodyY - 6, headY = G.headY + bob;
  const lit = 0.45 + 0.55 * heard(i); // a quieter drinker glows less
  const amp = i ? anim.amp2 : anim.amp;
  const pivot = [x, headY + R * 0.7], toWorld = (px, py) => [pivot[0] + Math.cos(tilt) * px - Math.sin(tilt) * (py - R * 0.7), pivot[1] + Math.sin(tilt) * px + Math.cos(tilt) * (py - R * 0.7)];
  const gx = i ? G.g2 : G.g1, gs = S[i ? 'd2g' : 'd1g'], hy = G.counterY - GLASS_H[gs] * 0.45, hx = gx - s * (GLASS_W[gs] / 2 + 6);
  const bx = Math.min(x - 126, hx - 10), br = Math.max(x + 126, hx + 10);
  still('body' + i, [x, bodyY, headY, lit, hx, hy], bx, headY, br - bx, G.backY + 60 - headY, () => {
  // torso: a see-through crystal, its bottom hidden behind the counter
  const T = [[-112, bodyY + 18], [-78, bodyY - 6], [78, bodyY - 6], [112, bodyY + 18], [126, G.backY + 20], [-126, G.backY + 20]].map(([a, b]) => [x + a, b]);
  poly(T); ctx.fillStyle = C.bg; ctx.globalAlpha = 0.45; ctx.fill(); plain();
  neon(C.xray, 2, 10 * lit, lit); poly(T); ctx.stroke(); plain();
  // arm towards the glass
  neon(C.xray, 2, 8 * lit, lit); line([[x + s * 100, bodyY + 30], [x + s * 128, bodyY + 120], [hx, hy]]); circle(hx, hy, 9); ctx.stroke(); plain();
  // neck
  neon(C.xray, 2, 6 * lit, lit); line([[x - 18, neckY], [x - 14, headY + R * 0.7]]); line([[x + 18, neckY], [x + 14, headY + R * 0.7]]); plain();
  });
  // the head (drawn under the organs that sit in it)
  ctx.save(); ctx.translate(pivot[0], pivot[1]); ctx.rotate(tilt); ctx.translate(0, -R * 0.7);
  const hp = headShape(i, R);
  poly(hp); ctx.fillStyle = C.bg; ctx.globalAlpha = 0.4; ctx.fill(); plain();
  neon(C.xray, 2.2, 12 * lit, lit); poly(hp); ctx.stroke(); plain();
  if (i) { neon(col, 1.6, 8 * lit, lit * 0.5); line([[-R * 0.5, -R * 0.86], [-R * 0.36, -R * 1.22], [-R * 0.2, -R * 0.98], [0, -R * 1.38], [R * 0.2, -R * 0.98], [R * 0.36, -R * 1.22], [R * 0.5, -R * 0.86]]); plain(); }
  ctx.restore();
  // inside: skeleton, the drink's wave, foam and buzz, and the flow of the effects
  const st = { x: x - s * 28, y: G.backY - 46 }, ht = { x: x - s * 40, y: bodyY + 50 };
  const brainL = [0, -R * 0.5], brainW = toWorld(brainL[0], brainL[1]);
  drawInside(G, i, x, bodyY, headY, tilt, lit);
  // the flow: stomach → heart → brain, a dotted line with the sound moving up it
  neon(col, 3, 12, 0.85 * lit); ctx.setLineDash([2, 9]); ctx.lineCap = 'round'; ctx.lineDashOffset = -anim.t * 40;
  ctx.beginPath(); ctx.moveTo(st.x, st.y - 26); ctx.quadraticCurveTo(st.x - s * 40, (st.y + ht.y) / 2, ht.x, ht.y + 24); ctx.moveTo(ht.x, ht.y - 12); ctx.quadraticCurveTo(x - s * 4, neckY, brainW[0], brainW[1] + R * 0.3); ctx.stroke();
  ctx.lineDashOffset = 0; ctx.lineCap = 'butt'; plain();
  drawOrgan(0, st.x, st.y, 26, S['ab'[i] + '0fx'], S['ab'[i] + '0'], i);
  drawOrgan(1, ht.x, ht.y, 25, S['ab'[i] + '1fx'], S['ab'[i] + '1'], i);
  // head contents: brain, face, sunglasses
  ctx.save(); ctx.translate(pivot[0], pivot[1]); ctx.rotate(tilt); ctx.translate(0, -R * 0.7);
  drawOrgan(2, brainL[0], brainL[1], R * 0.27, S['ab'[i] + '2fx'], S['ab'[i] + '2'], i);
  // eyes (seen through the sunglasses when they are clear), nose = the buzz, mouth sings with the beer
  const singing = io.held() && amp * heard(i) > 0.05;
  neon(col, 2, 6 * lit, lit);
  for (const ex of [-R * 0.3, R * 0.3]) { ctx.beginPath(); ctx.ellipse(ex, R * 0.08, 4.5, 6, 0, 0, 7); ctx.fill(); }
  if (singing) { ctx.beginPath(); ctx.ellipse(0, R * 0.6, 8 + amp * 3, 3 + amp * 9, 0, 0, 7); ctx.stroke(); } else { ctx.beginPath(); ctx.moveTo(-11, R * 0.56); ctx.quadraticCurveTo(0, R * 0.64, 11, R * 0.56); ctx.stroke(); }
  plain();
  const bl = clamp(0.06 + anim.blush * S.blush * 1.3);
  circle(0, R * 0.36, 6); neon(C.buzz, 1.6, 18 * bl, 0.25 + bl * 0.75); ctx.globalAlpha = bl; ctx.fill(); ctx.globalAlpha = 0.25 + bl * 0.75; ctx.stroke(); plain();
  // sunglasses = their filter. Tint = how much (wet: full tint over the eyes; dry: clear, pushed up the forehead).
  // Colour of the tint = cutoff (warm = duller, cool = brighter). Lens shape = the filter type. Glint = resonance.
  const wet = S['wet' + n], cut = S['cut' + n], res = S['res' + n], ft = S['ft' + n];
  const gy = R * 0.08 - (1 - wet) * R * 0.3, lr = R * 0.22;
  const lens = (cx) => { ctx.beginPath();
    if (ft === 0) ctx.arc(cx, gy, lr, 0, Math.PI * 2);
    else if (ft === 1) { ctx.moveTo(cx, gy + lr * 0.95); ctx.bezierCurveTo(cx - lr * 1.55, gy - lr * 0.1, cx - lr * 0.7, gy - lr * 1.3, cx, gy - lr * 0.5); ctx.bezierCurveTo(cx + lr * 0.7, gy - lr * 1.3, cx + lr * 1.55, gy - lr * 0.1, cx, gy + lr * 0.95); }
    else { for (let q = 0; q < 10; q++) { const an = -Math.PI / 2 + q * Math.PI / 5, r = q % 2 ? lr * 0.45 : lr * 1.12; ctx.lineTo(cx + Math.cos(an) * r, gy + Math.sin(an) * r); } ctx.closePath(); } };
  for (const cx of [-R * 0.3, R * 0.3]) {
    lens(cx); ctx.fillStyle = C.bg; ctx.globalAlpha = wet * 0.75; ctx.fill();
    ctx.fillStyle = C.tintLo; ctx.globalAlpha = wet * (1 - cut) * 0.55; ctx.fill(); ctx.fillStyle = C.tintHi; ctx.globalAlpha = wet * cut * 0.4; ctx.fill(); plain();
    neon(col, 2, 10 * lit, lit); lens(cx); ctx.stroke(); plain();
  }
  neon(col, 2, 6 * lit, lit); ctx.beginPath(); ctx.moveTo(-R * 0.3 + lr * 0.8, gy - 2); ctx.quadraticCurveTo(0, gy - 9, R * 0.3 - lr * 0.8, gy - 2); ctx.stroke();
  line([[-R * 0.3 - lr, gy - 3], [-R * 0.82, gy - 8]]); line([[R * 0.3 + lr, gy - 3], [R * 0.82, gy - 8]]); plain();
  if (res > 0.02) { neon(C.acc, 1.5, 10, 0.4 + 0.6 * wet); for (const cx of [-R * 0.3 - lr * 0.45, R * 0.3 - lr * 0.45]) { const r = 3 + res * 11; line([[cx - r, gy - lr * 0.4], [cx + r, gy - lr * 0.4]]); line([[cx, gy - lr * 0.4 - r], [cx, gy - lr * 0.4 + r]]); } plain(); }
  ctx.restore();
  // labels for the brain (above it, inside the head) and the other organs (on the outer side)
  const ox = x + (i ? 132 : -132), oal = i ? 'left' : 'right';
  labelA(fxLabel(i, 2), x + (i ? R + 22 : -R - 22), brainW[1] + 5, i, ['ab'[i] + '2']);
  labelA(fxLabel(i, 1), ox, ht.y + 5, i, ['ab'[i] + '1']);
  labelA(fxLabel(i, 0), ox, st.y + 5, i, ['ab'[i] + '0']);
  const headX = x + Math.sin(tilt) * R * 0.7;
  // hits: head (tipsy) and body (closeness) first, the organs and sunglasses on top of them
  const side = i ? 'Right' : 'Left', key = i ? 'd2' : 'd1';
  hits.push({ cx: headX, cy: headY, r: R, cursor: 'ew-resize', targets: [key + 't'],
    tip: `${side} drinker's head|Drag sideways: how tipsy (they sway: pitch wobble, pan, a little tone) · click: their habit (${HABITS[hab]}) · ${Math.round(tipsy * 100)}%`,
    start: () => ({ t: S[key + 't'] }), drag: (d, st0) => { S[key + 't'] = clamp(st0.t + s * (d.x - st0.x0) / 200); },
    click: (pt) => openTiles(pt, HABITS.map((nm, j) => ({ label: nm, on: hab === j, pick: () => (S[key + 'b'] = j), icon: 'hab' + j }))) });
  hits.push({ x: x - 112, y: bodyY, w: 224, h: G.backY - bodyY, cursor: 'ew-resize', targets: ['dist'],
    tip: `${side} drinker|Drag along the bar: apart = side by side in stereo, close = they merge (${MERGES[S.mm][0]})`,
    start: () => ({ d: S.dist }), drag: (d, st0) => { S.dist = clamp(st0.d + s * (d.x - st0.x0) / 440); } });
  organHit(i, 0, st.x, st.y, 44); organHit(i, 1, ht.x, ht.y, 34); organHit(i, 2, brainW[0], brainW[1], R * 0.34);
  const gw = toWorld(0, gy); spots['glasses' + i] = { x: gw[0], y: gw[1] };
  hits.push({ x: gw[0] - R * 0.58, y: gw[1] - lr - 4, w: R * 1.16, h: lr * 2 + 8, cursor: 'move', targets: ['wet' + n, 'cut' + n],
    tip: `${side} sunglasses (their own filter)|Slide down over the eyes: more filter (wet, full tint) · up the forehead: none (dry, clear) · sideways: duller ↔ brighter (cutoff) · click: lenses and glint · tint ${Math.round(wet * 100)}%`,
    start: () => ({ w: S['wet' + n], c: S['cut' + n] }), drag: (d, st0) => { S['wet' + n] = clamp(st0.w + (d.y - st0.y0) / 90); S['cut' + n] = clamp(st0.c + (d.x - st0.x0) / 300); },
    click: (pt) => openTiles(pt, [
      ...FILTERS.map((nm, j) => ({ label: nm.split(' (')[1].replace(')', ''), tip: nm, on: ft === j, pick: () => (S['ft' + n] = j), icon: 'lens' + j })),
      { sep: true },
      ...TINT_GLINT.map(([nm, v]) => ({ label: nm, tip: 'Glint (resonance)', on: Math.abs(res - v) < 0.08, pick: () => (S['res' + n] = v), icon: 'glint' + Math.round(v * 10) }))]) });
}
/** Inside the body: the spine leans when tipsy, the drink's wave runs across the chest, foam bubbles up the neck
    (the filter envelope), the buzz runs up the veins (the mod envelope). */
function drawInside(G, i, x, bodyY, headY, tilt, lit) {
  const a = 0.55 + 0.45 * lit, k = S[i ? 'd2k' : 'd1k'], amp = i ? anim.amp2 : anim.amp;
  const ox = x + (i ? 132 : -132), oal = i ? 'left' : 'right';
  neon(C.xray, 1.4, 6, a * 0.6);
  for (let v = 0; v < 7; v++) { const t = v / 6, vy = bodyY + 8 + t * (G.backY - bodyY - 4), vx = x + Math.sin(tilt) * (1 - t) * 26; rr(vx - 7, vy - 4, 14, 8, 3); ctx.stroke(); }
  plain();
  still('ribs' + i, [x, bodyY, a], x - 90, bodyY + 10, 180, 90, () => { neon(C.xray, 1.4, 6, a * 0.3); for (let r = 0; r < 3; r++) { const ry = bodyY + 26 + r * 22; for (const d of [-1, 1]) { ctx.beginPath(); ctx.moveTo(x + d * 8, ry); ctx.quadraticCurveTo(x + d * 70, ry - 6, x + d * 84, ry + 18); ctx.stroke(); } } plain(); });
  const wav = i ? viz.wb : viz.wa, wy = bodyY + 98, ww = 150;
  neon(drinkCol(k), 2, 12, a); ctx.beginPath();
  for (let j = 0; j <= 48; j++) { const v = io.held() || amp > 0.01 ? (wav[(j + 8) % 64] || 0) : Math.sin(j / 48 * Math.PI * 4) * 0.3; const px = x - ww / 2 + j / 48 * ww; j ? ctx.lineTo(px, wy - v * 18) : ctx.moveTo(px, wy - v * 18); }
  ctx.stroke(); plain();
  labelA(DRINKS[k].toLowerCase(), ox, wy + 5, i, ['d' + (i + 1) + 'h', 'd' + (i + 1) + 'z'], C.mute);
  const fo = anim.foam * S.foam;
  if (fo > 0.02) { neon(C.foamLine, 1.4, 8, a * clamp(fo * 2)); for (let b = 0; b < 5; b++) { const t = (anim.t * 1.4 + b / 5) % 1; circle(x + Math.sin(b * 2.1 + anim.t * 3) * 6, bodyY - t * (bodyY - headY - HEAD_R * 0.7), 3 + fo * 3); ctx.stroke(); } plain(); }
  const bz = clamp(anim.blush * S.blush * 1.4);
  still('veins' + i, [x, bodyY, headY, a, bz.toFixed(2)], x - 100, headY, 200, G.backY - headY, () => {
  neon(C.buzz, 1.4, 10 * bz, a * (0.1 + 0.8 * bz)); ctx.setLineDash([3, 6]);
  for (const d of [-1, 1]) { ctx.beginPath(); ctx.moveTo(x + d * 60, G.backY - 10); ctx.bezierCurveTo(x + d * 95, bodyY + 120, x + d * 50, bodyY + 10, x + d * 10, headY + HEAD_R * 0.6); ctx.stroke(); }
  plain(); });
  labelA('buzz', ox, bodyY + 22, i, ['blush', 'bA', 'bD', 'bS', 'bR'], C.mute);
}

function drawCounter(G) { still('counter', '', 0, G.backY, W, H - G.backY, () => paintCounter(G)); }
function paintCounter(G) {
  // the counter: its top in perspective, its front a dark panel with a few lines
  const top = [[-20, G.frontY], [W + 20, G.frontY], [W - 60, G.backY], [60, G.backY]];
  ctx.fillStyle = C.bg; poly(top); ctx.fill(); ctx.fillRect(0, G.frontY, W, H - G.frontY);
  neon(C.line, 1.8, 10, 0.85); line([[0, G.frontY], [W, G.frontY]]); ctx.globalAlpha = 0.6; line([[60, G.backY], [W - 60, G.backY]]);
  ctx.globalAlpha = 0.18; for (let j = 1; j < 10; j++) { const x = j * W / 10; line([[x, G.frontY + 8], [VP.x + (x - VP.x) * 1.4, H]]); }
  ctx.globalAlpha = 0.18; line([[0, G.frontY + 14], [W, G.frontY + 14]]);
  plain();
}

/* ---------- the glasses: drink = algorithm, foam = Head, bubbles = Fizz, size = octave; the beer level = the amp envelope ---------- */
function drawGlass(G, i) {
  const key = i ? 'd2' : 'd1', k = S[key + 'k'], gs = S[key + 'g'], head = S[key + 'h'], fizz = S[key + 'z'];
  const gx = i ? G.g2 : G.g1, gh = GLASS_H[gs], gw = GLASS_W[gs], top = G.counterY - gh, bot = G.counterY;
  const contrib = S.mm === 2 && i === 1 ? 1 - viz.m : 1;
  const other = S[(i ? 'd1' : 'd2') + 'k'], liq = S.mm === 0 ? mixCol(drinkCol(k), drinkCol(other), 0.5 * merged()) : drinkCol(k); // Share: the drinks mix
  const level = clamp(0.1 + (i ? anim.amp2 : anim.amp) * 0.85 * contrib, 0.1, 0.95);
  const lt = bot - (gh - 8) * level, lit = 0.35 + 0.65 * heard(i);
  const wl = (y) => gw * (0.86 + 0.14 * (bot - y) / gh);
  const wav = i ? viz.wb : viz.wa, amp = (i ? anim.amp2 : anim.amp) * 7;
  // the liquid, with the drink's wave on its surface
  ctx.save(); ctx.beginPath(); ctx.moveTo(gx - wl(bot) / 2 + 4, bot - 4);
  const surf = [];
  for (let j = 0; j <= 32; j++) { const x = gx - wl(lt) / 2 + 4 + j / 32 * (wl(lt) - 8), y = lt + (wav[(j * 2) % 64] || 0) * amp; surf.push([x, y]); ctx.lineTo(x, y); }
  ctx.lineTo(gx + wl(bot) / 2 - 4, bot - 4); ctx.closePath(); ctx.fillStyle = liq; ctx.globalAlpha = 0.28 * lit; ctx.fill();
  ctx.clip();
  const B = bubbles[i];
  if (Math.random() < (fizz * 0.9 + anim.amp * 0.2) * beat) B.push({ x: gx + (Math.random() - 0.5) * (gw - 16), y: bot - 6, r: 1.5 + Math.random() * 2.5 });
  for (const b of B) b.y -= (0.6 + fizz * 3.2) * beat;
  bubbles[i] = B.filter((b) => b.y > lt - 4).slice(-80);
  neon(liq, 1.2, 4, 0.8 * lit); for (const b of bubbles[i]) { circle(b.x, b.y, b.r); ctx.stroke(); }
  ctx.restore(); plain();
  neon(liq, 2.2, 12, lit); line(surf); plain();
  // foam = Head (+ the foam envelope)
  const fh = 4 + head * 36 + anim.foam * S.foam * 26;
  const fp = []; for (let j = 0; j <= 8; j++) { const x = gx - wl(lt) / 2 + 3 + j / 8 * (wl(lt) - 6); fp.push([x, lt - fh - Math.sin(j * 1.7 + anim.t * 2) * 3 - (j % 2) * 4]); }
  ctx.fillStyle = C.bg; poly([[gx - wl(lt) / 2 + 3, lt - 2], ...fp, [gx + wl(lt) / 2 - 3, lt - 2]]); ctx.fill();
  neon(C.foamLine, 1.8, 10, 0.9 * lit); line(fp); ctx.globalAlpha = 0.4 * lit; line([[gx - wl(lt) / 2 + 3, lt - 3], [gx + wl(lt) / 2 - 3, lt - 3]]); plain();
  // the glass itself
  neon(C.glass, 2, 10, 0.9);
  line([[gx - wl(top) / 2, top], [gx - wl(bot) / 2, bot], [gx + wl(bot) / 2, bot], [gx + wl(top) / 2, top]]);
  if (gs === 2 || gs === 3) { ctx.beginPath(); ctx.ellipse(gx + (i ? -1 : 1) * (wl(top) / 2 + 16), top + gh * 0.45, 18, gh * 0.25, 0, -Math.PI / 2, Math.PI / 2, i === 1); ctx.stroke(); }
  plain();
  const side = i ? 'Right' : 'Left';
  hits.push({ x: gx - gw / 2 - 10, y: top - 10, w: gw + 20, h: gh + 10, cursor: 'ew-resize', targets: [key + 'z'],
    tip: `${side} glass: ${DRINKS[k]} in a ${GLASSES[gs][0].toLowerCase()}|${DRINK_TIP[k]} · drag sideways: fizz (${FIZZ_TIP[k]}) ${Math.round(fizz * 100)}% · click: another drink or glass`,
    start: () => ({ z: S[key + 'z'] }), drag: (d, st) => { S[key + 'z'] = clamp(st.z + (d.x - st.x0) / 160); },
    click: (pt) => openTiles(pt, [
      ...DRINKS.map((n, j) => ({ label: n, tip: DRINK_TIP[j], on: k === j, pick: () => (S[key + 'k'] = j), icon: 'drink' + j })),
      { sep: true },
      ...GLASSES.map(([n, st], j) => ({ label: n, tip: st ? `${st > 0 ? '+' : ''}${st / 12} octave` : 'as played', on: gs === j, pick: () => (S[key + 'g'] = j), icon: 'glass' + j }))]) });
  hits.push({ x: gx - gw / 2 - 10, y: lt - fh - 14, w: gw + 20, h: fh + 22, cursor: 'ns-resize', targets: [key + 'h'],
    tip: `${side} foam (Head)|Drag up / down: ${HEAD_TIP[k]} · ${Math.round(head * 100)}%`,
    start: () => ({ h: S[key + 'h'] }), drag: (d, st) => { S[key + 'h'] = clamp(st.h - (d.y - st.y0) / 160); } });
}

/* ---------- separation <-> merge, and a level meter per drinker (its bar = its volume) ---------- */
function drawMerge(G) {
  const m = clamp(2 * S.dist - 1), sep = clamp(1 - 2 * S.dist);
  if (sep > 0.02) { // apart: their sound goes out to each side
    neon(C.line, 1.6, 8, sep * 0.5);
    for (const [gx, dir] of [[G.x1 - HEAD_R - 30, -1], [G.x2 + HEAD_R + 30, 1]]) for (let r = 0; r < 3; r++) { ctx.beginPath(); ctx.arc(gx, G.headY, 18 + r * 16, dir > 0 ? -0.6 : Math.PI - 0.6, dir > 0 ? 0.6 : Math.PI + 0.6); ctx.stroke(); }
    plain();
  }
  if (m > 0.02) { // close: they merge
    const flash = 0.6 + 0.4 * Math.sin(anim.t * 9) * (io.held() ? 1 : 0.3), gy = G.counterY - 150;
    neon(C.acc, 2, 14, m * flash);
    if (S.mm === 1) for (let r = 0; r < 3; r++) { circle(800, gy, 10 + r * 14 * m); ctx.stroke(); }
    else if (S.mm === 2) { neon(C.left, 3, 14, m); ctx.beginPath(); ctx.moveTo(G.x1 + 90, G.bodyY + 60); ctx.quadraticCurveTo(800, G.bodyY + 10 - m * 30, G.x2 - 90, G.bodyY + 60); ctx.stroke(); }
    else if (S.mm === 3) { for (const gx of [G.g1, G.g2]) { circle(gx, gy - 40, 8 + m * 10 * flash); ctx.stroke(); } }
    else { for (let q = 0; q < 8; q++) { const a = q / 8 * Math.PI * 2; line([[800 + Math.cos(a) * 8, gy + Math.sin(a) * 8], [800 + Math.cos(a) * (14 + m * 20), gy + Math.sin(a) * (14 + m * 20)]]); } }
    plain();
  }
  // a level meter per drinker on the front of the bar, either side of the merge picker: a ladder of neon
  // segments that light with what that drinker plays right now; the cap (a bar across) = its volume, drag it up / down.
  const x = 800, sy = G.frontY + 78, MH = 128, top = sy - MH / 2, SEG = 14;
  for (const i of [0, 1]) {
    const s = i ? 1 : -1, v = vol(i), col = sideCol(i), mx = x + s * 58, mw = 26, capY = top + (1 - v) * MH;
    const lv = meterLevel(i); // 0..1 of full scale (log, about 48 dB)
    for (let q = 0; q < SEG; q++) {
      const y0 = top + MH - (q + 1) * MH / SEG + 2, h = MH / SEG - 4, at = (q + 0.5) / SEG, on = at <= lv, hot = q >= SEG - 2;
      rr(mx - mw / 2, y0, mw, h, 2);
      if (on) { ctx.fillStyle = hot ? C.buzz : col; ctx.globalAlpha = 0.75; ctx.fill(); ctx.globalAlpha = 1; }
      neon(hot ? C.buzz : col, 1, on ? 8 : 0, on ? 1 : at > v ? 0.12 : 0.35); ctx.stroke(); plain();
    }
    neon(col, 3, 14, 1); line([[mx - mw / 2 - 8, capY], [mx + mw / 2 + 8, capY]]); plain(); // the cap
    circle(mx + s * (mw / 2 + 8), capY, 4); ctx.fillStyle = col; ctx.fill();
    spots['meter' + i] = { x: mx, y: capY };
    hits.push({ x: mx - mw / 2 - 14, y: top - 14, w: mw + 28, h: MH + 28, cursor: 'ns-resize', side: i, targets: [i ? 'v2' : 'v1'],
      tip: `${i ? 'Right' : 'Left'} drinker's volume|Drag the bar down: quieter · up: louder · the lights show what it plays · ${Math.round(v * 100)}%`,
      start: () => ({ v: vol(i) }), drag: (d, st) => { S[i ? 'v2' : 'v1'] = clamp(st.v - (d.y - st.y0) / MH); } });
  }
  circle(x, sy, 26); ctx.fillStyle = C.bg; ctx.fill(); neon(m > 0.02 ? C.acc : C.line, 2, 12, 1); ctx.stroke(); plain();
  drawMergeIcon(S.mm, x, sy, 16);
  hits.push({ cx: x, cy: sy, r: 30, cursor: 'pointer',
    tip: `How they merge: ${MERGES[S.mm][0]}|${MERGES[S.mm][1]}; they merge when they sit close · click: pick another`,
    click: (pt) => openTiles(pt, MERGES.map(([n, t], j) => ({ label: n, tip: t, on: S.mm === j, pick: () => (S.mm = j), icon: 'merge' + j }))) });
}
function drawMergeIcon(mm, x, y, r, g = ctx) {
  g.save(); g.strokeStyle = C.ink; g.lineWidth = 2; g.lineCap = 'round'; g.beginPath();
  const glass = (cx, a) => { g.save(); g.translate(cx, y); g.rotate(a); g.moveTo(-r * 0.3, -r * 0.6); g.lineTo(-r * 0.25, r * 0.6); g.lineTo(r * 0.25, r * 0.6); g.lineTo(r * 0.3, -r * 0.6); g.restore(); };
  if (mm === 0) { glass(x - r * 0.45, 0); glass(x + r * 0.45, 0); }
  else if (mm === 1) { glass(x - r * 0.35, 0.35); glass(x + r * 0.35, -0.35); g.moveTo(x, y - r * 0.9); g.lineTo(x, y - r * 1.2); }
  else if (mm === 2) { g.arc(x - r * 0.35, y, r * 0.4, 0, 7); g.moveTo(x + r * 0.75, y); g.arc(x + r * 0.35, y, r * 0.4, 0, 7); }
  else { g.arc(x, y, r * 0.75, -Math.PI / 2, Math.PI * 1.2); g.moveTo(x, y - r * 0.75); g.lineTo(x + r * 0.3, y - r * 1.05); }
  g.stroke(); g.restore();
}

/* ======================================================================================================
   POINTER: hover = tooltip, drag = the object's macro, click = its tiles.
   ====================================================================================================== */
let drag = null;
const hitAt = (p) => { for (let i = hits.length - 1; i >= 0; i--) { const h = hits[i]; if (h.r != null ? (p.x - h.cx) ** 2 + (p.y - h.cy) ** 2 <= h.r * h.r : p.x >= h.x && p.x <= h.x + h.w && p.y >= h.y && p.y <= h.y + h.h) return h; } return null; };
/** The pointer in the bar's own 1600 × 900 pixels, at any scale (contract G7: primitives/space.ts). */
const toLocal = (e) => { const s = pointerSpace(cv); return { x: s.fx(e) * W, y: s.fy(e) * H }; };
/** A hit region's box in the bar's pixels (for the tooltip's place). */
const boxOf = (h) => (h.r != null ? { x: h.cx - h.r, y: h.cy - h.r, w: h.r * 2, h: h.r * 2 } : { x: h.x, y: h.y, w: h.w, h: h.h });
let tipped = null;
function showTip(h) {
  if (tipped === h.tip) return;
  tipped = h.tip;
  const [title, more] = h.tip.split('|');
  io.tip({ title, more: more || '', box: boxOf(h) });
}
function hideTip() { if (tipped != null) { tipped = null; io.tip(null); } }
const onDown = (e) => {
  io.wake();
  const p = toLocal(e), h = hitAt(p); closeTiles(); hideTip();
  if (!h) return;
  try { cv.setPointerCapture(e.pointerId); } catch { /* */ }
  drag = { hit: h, x0: p.x, y0: p.y, moved: false, st: { x0: p.x, y0: p.y, ...(h.start ? h.start() : {}) } };
  if (h.targets && h.drag) io.touch(h.targets[0]);
};
const onMove = (e) => {
  const p = toLocal(e);
  if (drag) {
    if (!drag.moved && Math.hypot(p.x - drag.x0, p.y - drag.y0) > 5) drag.moved = true;
    if (drag.moved && drag.hit.drag) drag.hit.drag(p, drag.st);
    return;
  }
  const h = hitAt(p); cv.style.cursor = h ? h.cursor || 'pointer' : 'default';
  if (h && h.tip) showTip(h); else hideTip();
};
const onUp = (e) => {
  if (!drag) return; const p = toLocal(e), d = drag; drag = null;
  io.touch(null);
  if (d.moved && d.hit.end) d.hit.end(p, d.st);
  else if (!d.moved && d.hit.click) d.hit.click(p);
};
const onLeave = () => hideTip();
const onDbl = (e) => { const h = hitAt(toLocal(e)); if (h && h.dbl) { h.dbl(); hideTip(); } };
cv.addEventListener('pointerdown', onDown);
cv.addEventListener('pointermove', onMove);
cv.addEventListener('pointerup', onUp);
cv.addEventListener('pointercancel', onUp);
cv.addEventListener('pointerleave', onLeave);
cv.addEventListener('dblclick', onDbl);

/* tiles: the one pattern for choices (UI rule 4); the face draws them (DOM buttons), the bar says what is in them */
function openTiles(pt, items) { io.openTiles(pt, items); }
function closeTiles() { io.closeTiles(); }
function tileIcon(c, id) {
  const g = c.getContext('2d');
  g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, 80, 80);
  const m = /^([a-z]+)(\d+)$/.exec(id || '') || [];
  const kind = m[1], n = Number(m[2]);
  g.lineWidth = 4; g.lineCap = 'round'; g.strokeStyle = C.ink; g.fillStyle = C.ink;
  if (kind === 'drink' || kind === 'glass') {
    const gh = kind === 'glass' ? [34, 46, 54, 62][n] : 50, gw = kind === 'glass' ? [16, 24, 30, 36][n] : 26, bot = 70;
    g.fillStyle = drinkCol(kind === 'drink' ? n : S.d1k); g.fillRect(40 - gw / 2 + 2, bot - gh * 0.75, gw - 4, gh * 0.75);
    g.fillStyle = n === 1 && kind === 'drink' ? C.foamStout : C.foam; g.fillRect(40 - gw / 2 + 2, bot - gh * 0.75 - 7, gw - 4, 7);
    g.strokeStyle = C.glass; g.strokeRect(40 - gw / 2, bot - gh, gw, gh);
  } else { // draw with the scene's icon functions
    {
      if (kind === 'fx') drawFxIcon(n, 40, 40, 24, g);
      else if (kind === 'merge') drawMergeIcon(n, 40, 40, 26, g);
      else if (kind === 'hab') { g.beginPath(); if (n === 0) { for (let i = 0; i <= 20; i++) g.lineTo(12 + i * 2.8, 40 + Math.sin(i / 20 * 6.3) * 14); } else if (n === 1) { g.moveTo(14, 30); g.lineTo(40, 54); g.lineTo(66, 30); } else if (n === 2) { g.moveTo(12, 56); g.lineTo(12, 30); g.lineTo(30, 30); g.lineTo(30, 56); g.lineTo(48, 56); g.lineTo(48, 30); g.lineTo(66, 30); } else { [20, 34, 50, 62].forEach((x, i) => { g.moveTo(x, 60); g.lineTo(x, 60 - [24, 10, 30, 16][i]); }); } g.stroke(); }
      else if (kind === 'lens') { g.beginPath(); if (n === 0) g.arc(40, 40, 20, 0, 7); else if (n === 1) { g.moveTo(40, 60); g.bezierCurveTo(10, 40, 26, 14, 40, 30); g.bezierCurveTo(54, 14, 70, 40, 40, 60); } else { for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, r = i % 2 ? 9 : 22; g.lineTo(40 + Math.cos(a) * r, 40 + Math.sin(a) * r); } g.closePath(); } g.stroke(); }
      else if (kind === 'shape') { g.strokeStyle = C.ink; g.beginPath(); for (let q = 0; q <= 40; q++) { const x = q / 40, y = [Math.sin(x * Math.PI * 2), 1 - 4 * Math.abs(x - 0.5), x < 0.5 ? 1 : -1, 2 * x - 1, [0.3, -0.8, 0.9, -0.2][Math.floor(x * 4)] || 0][n]; q ? g.lineTo(12 + x * 56, 40 - y * 18) : g.moveTo(12 + x * 56, 40 - y * 18); } g.stroke(); }
      else if (kind === 'glint') { const r = 4 + n * 2.4; g.strokeStyle = C.acc; g.beginPath(); g.moveTo(40 - r, 40); g.lineTo(40 + r, 40); g.moveTo(40, 40 - r); g.lineTo(40, 40 + r); g.stroke(); g.beginPath(); g.arc(40, 40, 22, 0, 7); g.strokeStyle = C.ink; g.stroke(); }
      else if (kind === 'lamp') { const sw = [8, 14, 20, 26, 32][n]; g.beginPath(); g.moveTo(40, 6); g.lineTo(40, 40); g.moveTo(40 - sw, 54); g.quadraticCurveTo(40, 66, 40 + sw, 54); g.stroke(); g.beginPath(); g.arc(40, 46, 9, 0, 7); g.fill(); }
    }
  }
}
const spotsOut = spots;
let raf = 0, alive = true;
/** The bar's share of the page's time stays under about 45%, on any computer: when a frame costs more, it draws every
    2nd (3rd, 4th) one, so the knobs, the other panels and the pointer never wait for the picture. */
let cost = 0, every = 1, turn = 0;
function pace(ms) {
  cost += (Math.min(ms, 60) - cost) * 0.1;
  const need = cost / 0.45 / 16.7;
  if (need > every || need < every - 1.25) every = Math.max(1, Math.min(4, Math.ceil(need)));
}
const loop = (now) => {
  if (!alive) return;
  raf = requestAnimationFrame(loop);
  if (io.still() ? now - (anim.lastDraw || 0) < 500 : ++turn % every) return;
  anim.lastDraw = now;
  if (!ctx) return; // no 2D canvas (jsdom, a lost context): nothing to draw on
  const t = performance.now();
  if (io.still() || frames % 8 === 0) size();
  draw(now);
  out.drawImage(sheet, 0, 0);
  pace(performance.now() - t);
};
/** The canvas's own resolution follows its size on screen (drawing only: the layout stays in bar pixels). */
function size() { const r = cv.getBoundingClientRect(), d = devicePixelRatio || 1, w = Math.max(1, Math.round(r.width * d)), h = Math.max(1, Math.round(r.height * d)); if (cv.width !== w || cv.height !== h) { cv.width = sheet.width = w; cv.height = sheet.height = h; } }
readPal();
raf = requestAnimationFrame(loop);
return {
  spots: spotsOut,
  labels: () => labelRects,
  board: BOARD,
  geo: () => { const s = S; S = io.base(); try { return geo(); } finally { S = s; } },
  setBoard: (t) => { boardTab = t; },
  tileIcon,
  hitAt: (x, y) => { const h = hitAt({ x, y }); return h ? { tip: h.tip, targets: h.targets } : null; },
  destroy() {
    alive = false; cancelAnimationFrame(raf);
    cv.removeEventListener('pointerdown', onDown); cv.removeEventListener('pointermove', onMove); cv.removeEventListener('pointerup', onUp);
    cv.removeEventListener('pointercancel', onUp); cv.removeEventListener('pointerleave', onLeave); cv.removeEventListener('dblclick', onDbl);
  },
};
}

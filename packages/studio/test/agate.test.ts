import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import { AGATE_PRESETS, LIBRARY } from '../src';
import { canRoute, createDeviceStore } from '../src/model/deviceStore';
import { Project } from '../src/model/project';
import { formatParam } from '../src/model/params';
import { decodeWave, encodeWave, MAX_LAYERS, SHAPES, WAVE_N } from '../src/model/waves';
import { barsOf, lay, setBar, smooth } from '../src/devices/agate/shape';
import { placeFace } from '../src/primitives/useClearOfBadge';
import { toFace, toGlass } from '../src/primitives/tube';
import { soundEdited } from '../src/devices/soundEdited';

const entry = LIBRARY.find((d) => d.id === 'agate')!;
const m = entry.manifest!;
/** Two people in one song. */
function pair() {
  const a = new Y.Doc(), b = new Y.Doc();
  const pa = new Project(a), id = pa.addTrack(m, AGATE_PRESETS[0]);
  const both = () => { Y.applyUpdate(b, Y.encodeStateAsUpdate(a, Y.encodeStateVector(b))); Y.applyUpdate(a, Y.encodeStateAsUpdate(b, Y.encodeStateVector(a))); };
  both();
  const pb = new Project(b);
  return { pa, pb, id, both, sa: pa.deviceStore(id, m)!, sb: pb.deviceStore(id, m)! };
}

describe('drawn waves', () => {
  it('a drawn cycle is a short text and comes back as it was', () => {
    const w = Float32Array.from({ length: WAVE_N }, (_, i) => 0.8 * Math.sin((i / WAVE_N) * Math.PI * 2));
    const t = encodeWave(w), back = decodeWave(t);
    expect(t.length).toBeLessThan(1500);
    expect(back.length).toBe(WAVE_N);
    expect(Math.max(...w.map((v, i) => Math.abs(v - back[i])))).toBeLessThan(0.002);
  });
  it('every named wave is there, in range; a broken text is a sine', () => {
    const names = new Set([...SHAPES, ...Object.values(m.waves!).flat(), ...AGATE_PRESETS.flatMap((p) => Object.values(p.waves!).flat())]);
    const sine = decodeWave('Sine').join();
    for (const n of names) {
      const w = decodeWave(n);
      expect(w.length === WAVE_N && w.every((v) => Math.abs(v) <= 1), n).toBe(true);
      if (!['Sine', 'soft 1', 'glass 1'].includes(n)) expect(w.join() !== sine, n).toBe(true);
    }
    for (const bad of ['~', '~!!', '~AAAA', 'no such wave']) expect(decodeWave(bad).join()).toBe(sine);
  });
  it('tools: a line, smooth, one harmonic', () => {
    const w = decodeWave('Saw').slice();
    lay(w, 0.25, 0.5, 0.75, 0.5);
    expect(w[WAVE_N / 2]).toBe(0.5);
    expect(Math.abs(smooth(decodeWave('Square'))[0])).toBeLessThan(0.1);
    const h = barsOf(setBar(decodeWave('Sine'), 5, 0.8));
    expect(h[4]).toBeCloseTo(0.8, 1);
    expect(h[2]).toBe(0);
  });
});

describe('Agate', () => {
  it('every sound names real params, in range, links the engine takes, and its own waves', () => {
    expect(new Set(AGATE_PRESETS.map((p) => p.name)).size).toBe(AGATE_PRESETS.length);
    for (const p of AGATE_PRESETS) {
      expect(Object.keys(p.params).sort()).toEqual(m.params.map((q) => q.id).sort());
      for (const [id, v] of Object.entries(p.params)) {
        const s = m.params.find((q) => q.id === id)!, top = s.type === 'enum' ? s.options!.length - 1 : 1;
        expect(v >= 0 && v <= top && (s.type !== 'enum' || Number.isInteger(v)), `${p.name}: ${id} ${v}`).toBe(true);
      }
      for (const r of p.routes) expect(canRoute(m, r.src, r.target), `${p.name}: ${r.src} → ${r.target}`).toBe(true);
      for (const l of Object.values(p.waves!)) expect(l.length >= 1 && l.length <= MAX_LAYERS).toBe(true);
    }
  });
  it('two people draw on two layers: both stay, and undo takes back only your own', async () => {
    const { pa, both, sa, sb } = pair();
    const line = encodeWave(decodeWave('Square'));
    await new Promise((r) => setTimeout(r, 450));
    sa.setWave('A', 0, line);
    sb.setWave('A', 3, 'Organ');
    both();
    for (const s of [sa, sb]) expect(s.getState().waves!.A).toEqual([line, 'soft 2', 'soft 3', 'Organ', 'soft 5']);
    pa.undoManager.undo();
    both();
    for (const s of [sa, sb]) expect(s.getState().waves!.A).toEqual(['soft 1', 'soft 2', 'soft 3', 'Organ', 'soft 5']);
  });
  it('layers: add, reorder, remove; never none, never more than eight', () => {
    const { both, sa, sb } = pair();
    sa.setLayers('B', ['Saw', 'Sine']);
    both();
    expect(sb.getState().waves!.B).toEqual(['Saw', 'Sine']);
    sa.setLayers('B', []);
    sa.setLayers('B', Array(9).fill('Saw'));
    expect(sa.getState().waves!.B).toEqual(['Saw', 'Sine']);
    sa.setWave('B', 5, 'Saw');
    expect(sa.getState().waves!.B).toEqual(['Saw', 'Sine']);
  });
  it('a song file keeps the waves, and an old file without them gets the first ones', () => {
    const { pa, id } = pair();
    pa.deviceStore(id, m)!.setLayers('A', ['Voice', 'Organ']);
    const file = JSON.parse(JSON.stringify(pa.toFile()));
    const p = new Project(new Y.Doc());
    p.loadFile(file, { agate: m }, null);
    expect(p.deviceStore(p.trackIds()[0], m)!.getState().waves!.A).toEqual(['Voice', 'Organ']);
    for (const t of Object.values(file.tracks) as { waves?: unknown }[]) delete t.waves;
    const q = new Project(new Y.Doc());
    q.loadFile(file, { agate: m }, null);
    expect(q.deviceStore(q.trackIds()[0], m)!.getState().waves).toEqual(m.waves);
  });
  it('drawing makes a sound edited; other instruments have no waves', () => {
    const s = createDeviceStore(m, AGATE_PRESETS[0]);
    expect(soundEdited(s, 'agate')).toBe(false);
    s.setWave('A', 1, 'Noise');
    expect(soundEdited(s, 'agate')).toBe(true);
    expect(createDeviceStore(LIBRARY[0].manifest!).getState().waves).toBeUndefined();
  });
  it('times read as people say them', () => {
    const t = m.params.find((q) => q.id === 'aA')!;
    expect([0, 0.5, 1].map((v) => formatParam(t, v))).toEqual(['1.0 ms', '0.3 s', '2 min 0 s']);
  });
  it('its face stays clear of the badge in a panel of any shape, and fills what is left', () => {
    const strip = 50 / 1200, ratio = 16 / 9;
    for (let w = 300; w < 2000; w += 130) for (let h = 220; h < 1100; h += 90) {
      const badge = { r: 160, b: 46 }, { width, end } = placeFace({ w, h }, badge, ratio, strip), part = end ? 1 : 0.5;
      const x = (w - width) * part, y = (h - width / ratio) * part;
      expect(x >= -0.01 && y >= -0.01 && (x >= badge.r - 0.01 || y + strip * width >= badge.b - 0.01), `${w}×${h}`).toBe(true);
      expect(width / Math.min(w, h * ratio)).toBeGreaterThan(h > 300 ? 0.87 : 0.8);
    }
  });
  it('the curved glass shows all of the face, and a click lands on what is under it', () => {
    for (let u = 0; u <= 1; u += 0.1) for (let v = 0; v <= 1; v += 0.1) {
      const [x, y] = toGlass(u, v), [a, b] = toFace(x, y);
      expect(x >= -1e-9 && x <= 1 + 1e-9 && y >= -1e-9 && y <= 1 + 1e-9).toBe(true);
      expect(Math.abs(a - u) + Math.abs(b - v)).toBeLessThan(1e-4);
    }
  });
});

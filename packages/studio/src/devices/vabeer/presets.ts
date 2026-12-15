// VA_BEER's starting points, as written in the mock-up (design/kit/vabeer.html, PRESETS): physical values
// (seconds, %, the option index), turned into the stored 0..1 values here. A preset that sets only the left beer
// envelope gives the right drinker the same one; one filter (cut, res, ftype) or one effect chain (t0fx…) is
// given to both drinkers.
import type { DeviceManifest } from '@fwm/engine';
import manifestJson from '@fwm/engine/devices/vabeer.json';
import type { Preset } from '../basalt/presets';
import { toNormal } from '../../model/params';

const RAW: [string, Record<string, number>][] = [
  ['Golden hour', {}],
  ['Stout bass', { d1k: 1, d1h: 0.25, d1z: 0.6, d1g: 2, d2k: 0, d2h: 0.1, d2z: 0.15, d2g: 2, dist: 0.62, mm: 0, cut: 0.42, res: 0.35, foam: 0.55, aA: 0.003, aD: 0.35, aS: 0.5, aR: 0.15, fD: 0.25, fS: 0.1, vmode: 1, glide: 0.1, t0fx: 6, t0: 0.25, t1fx: 0, t1: 0, t2fx: 0, t2: 0, lamp: 0 }],
  ['IPA sync lead', { d1k: 2, d1h: 0.2, d1z: 0.2, d2k: 2, d2h: 0.55, d2z: 0.1, dist: 0.8, mm: 3, cut: 0.7, res: 0.3, foam: 0.3, vmode: 1, glide: 0.25, d1t: 0.25, t0fx: 2, t0: 0.35, t1fx: 3, t1: 0.25, t2fx: 1, t2: 0.3, lamp: 0.35 }],
  ['Wheat pad', { d1k: 3, d1h: 0.7, d1z: 0.55, d2k: 3, d2h: 0.4, d2z: 0.75, d2g: 2, dist: 0.05, mm: 0, cut: 0.55, res: 0.15, foam: 0.25, aA: 1.2, aD: 1.5, aS: 0.8, aR: 2.5, fA: 1.5, fD: 2, fS: 0.5, t0fx: 4, t0: 0.5, t1fx: 3, t1: 0.2, t2fx: 1, t2: 0.7, lamp: 0.4, lampRate: 0 }],
  ['Cider bells', { v1: 0.8, v2: 0.8, d1k: 4, d1h: 0.45, d1z: 0.23, d1g: 0, d2k: 4, d2h: 0.3, d2z: 0.54, dist: 0.25, mm: 2, cut: 0.85, res: 0.1, foam: 0.1, aA: 0.002, aD: 1.2, aS: 0.0, aR: 1.4, blush: 0.6, t0fx: 2, t0: 0.4, t1fx: 0, t1: 0, t2fx: 1, t2: 0.55 }],
  ['Sour metal', { d1k: 5, d1h: 0.6, d1z: 0.4, d2k: 1, d2h: 0.5, d2z: 0.2, dist: 0.85, mm: 1, cut: 0.7, res: 0.5, ftype: 1, foam: 0.5, aD: 0.4, aS: 0.3, t0fx: 6, t0: 0.4, t1fx: 2, t1: 0.3, t2fx: 0, t2: 0 }],
  ['Fizzy hit', { d1k: 6, d1h: 0.8, d1z: 0.7, d2k: 6, d2h: 0.3, d2z: 0.9, d2g: 0, dist: 0.0, mm: 0, cut: 0.75, res: 0.2, ftype: 2, foam: 0.6, aA: 0.001, aD: 0.25, aS: 0, aR: 0.3, t0fx: 5, t0: 0.5, t1fx: 2, t1: 0.35, t2fx: 1, t2: 0.3 }],
];

/** The mock-up's shorthand spread out: both beers, both sunglasses, both effect chains. */
export function spread(raw: Record<string, number>): Record<string, number> {
  const p: Record<string, number> = { ...raw };
  for (const x of 'ADSR') if (p['a' + x] != null && p['c' + x] == null) p['c' + x] = p['a' + x];
  for (const [from, to] of [['cut', 'cut'], ['res', 'res'], ['ftype', 'ft']]) {
    if (p[from] == null) continue;
    p[to + '1'] ??= p[from];
    p[to + '2'] ??= p[from];
    delete p[from];
  }
  for (let j = 0; j < 3; j++) {
    for (const x of ['fx', '']) {
      const k = 't' + j + x;
      if (p[k] == null) continue;
      p['a' + j + x] ??= p[k];
      p['b' + j + x] ??= p[k];
      delete p[k];
    }
  }
  return p;
}

const manifest = manifestJson as unknown as DeviceManifest;
const SPEC = Object.fromEntries(manifest.params.map((s) => [s.id, s]));

export const VABEER_PRESETS: Preset[] = RAW.map(([name, raw]) => ({
  name,
  params: Object.fromEntries(Object.entries(spread(raw)).filter(([k]) => SPEC[k]).map(([k, v]) => [k, toNormal(SPEC[k], v)])),
  routes: [],
}));

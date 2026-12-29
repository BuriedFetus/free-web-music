// SNAP's starting points, in physical values (%, ms, the option index), turned into the stored 0..1 values here.
// `vines` sets the whole note shape at once, as dragging the vines does.
import type { DeviceManifest } from '@fwm/engine';
import manifestJson from '@fwm/engine/devices/snap.json';
import type { Preset } from '../basalt/presets';
import { toNormal, toPhysical } from '../../model/params';

const manifest = manifestJson as unknown as DeviceManifest;
const SPEC = Object.fromEntries(manifest.params.map((s) => [s.id, s]));

/** Cut back (plucks) → grown (keys) → overgrown (pads that swell in). */
const VINES: Record<string, [number, number, number]> = {
  atk: [2, 6, 700], dec: [160, 700, 1800], sus: [0, 35, 85], rel: [120, 450, 1900], fdec: [120, 500, 1400], fenv: [70, 45, 20], gate: [30, 55, 95],
};
/** The params the vines set, for a length 0..1 (stored values). */
export function vines(x: number): Record<string, number> {
  const at = ([a, b, c]: [number, number, number]) => (x < 0.5 ? a + (b - a) * x * 2 : b + (c - b) * (x * 2 - 1));
  return Object.fromEntries(Object.entries(VINES).map(([id, v]) => [id, toNormal(SPEC[id], at(v))]));
}
/** How long the vines hang for a sound: read back from its decay. */
export function vinesOf(dec: number): number {
  const ms = toPhysical(SPEC.dec, dec), [a, b, c] = VINES.dec;
  return Math.max(0, Math.min(1, ms < b ? (0.5 * (ms - a)) / (b - a) : 0.5 + (0.5 * (ms - b)) / (c - b)));
}

type Raw = Record<string, number>;
type Link = [src: 'e1' | 'e2' | 'l1' | 'l2', target: string, depth: number];
const RAW: [string, number, Raw, Link[]?][] = [
  ['Midnight snap', 0.18, {}],
  ['Slug trap keys', 0.45, { drift: 70, tone: 40, cut: 950, spores: 35, fog: 35, heat: 15, strum: 5, breath: 5, bite: 30, drip: 10 }],
  ['Spore choir', 0.85, { tone: 80, thick: 60, cut: 1100, breath: 30, brate: 0.18, drift: 35, vib: 25, chorus: 3, spores: 95, width: 95, fog: 20, heat: 10, strum: 30, bite: 0, air: 12, bloom: 35 }],
  ['Moon moss', 0.95, { tone: 30, cut: 520, breath: 45, brate: 0.12, drift: 50, spores: 60, width: 80, fog: 50, heat: 5, strum: 40, bite: 0, air: 20, bloom: 45, btune: 1 }],
  ['Rotten stabs', 0.3, { chord: 2, voicing: 0, tone: 75, cut: 1800, res: 35, heat: 75, spores: 30, strum: 0, bite: 70, drip: 45, dtime: 3, dfb: 45, fog: 25 }],
  ['Firefly arp', 0.12, { arp: 1, rate: 1, oct: 1, tone: 88, cut: 1500, spores: 50, strum: 0, drip: 45, dtime: 3, dfb: 50, bite: 65 }],
  ['Glass pitcher', 0.42, { plant: 1, wave: 3, tone: 45, thick: 25, sub: 0, cut: 6500, res: 5, bite: 25, spores: 40, bloom: 20, heat: 5, drift: 20 }],
  ['Tine garden', 0.36, { plant: 1, wave: 0, tone: 38, thick: 18, sub: 12, cut: 4200, bite: 55, spores: 55, chorus: 2, fog: 25, vib: 0, heat: 20 }],
  ['Midnight bells', 0.4, { plant: 1, wave: 5, tone: 62, thick: 20, sub: 0, cut: 9000, bite: 20, spores: 25, bloom: 60, bring: 5000, drip: 35, dtime: 5, dfb: 45, heat: 0 }],
  ['Carnivore', 0.6, { plant: 1, wave: 7, tone: 70, thick: 50, sub: 35, cut: 3200, res: 30, breath: 55, brate: 0.35, heat: 55, spores: 60, bite: 40, width: 80 }],
  ['Dew strings', 0.15, { tone: 20, cut: 1400, bloom: 90, bring: 6000, spores: 35, fog: 30, strum: 20, bite: 60, sub: 0 }],
  ['One finger, late', 0.5, { chord: 6, voicing: 1, tone: 48, cut: 900, drift: 45, spores: 55, fog: 40, strum: 18, bite: 30, drip: 20 }],
  ['Moth harp', 0.28, { chord: 5, voicing: 2, strum: 85, plant: 1, wave: 3, tone: 40, sub: 0, cut: 5000, bite: 45, bloom: 50, spores: 45, drip: 35, dtime: 4 }],
  ['Rain on the roof', 0.1, { arp: 1, mode: 2, rate: 1, oct: 2, plant: 1, wave: 2, tone: 50, sub: 0, cut: 3800, bite: 40, bloom: 55, bring: 3500, drip: 60, dtime: 3, dfb: 60, spores: 45, fog: 25 }],
  ['Down the well', 0.2, { plant: 1, wave: 3, tone: 42, sub: 0, cut: 4500, bite: 50, spores: 35, bloom: 25, well: 62, wsize: 4500, wtone: 35, wpre: 45, drip: 10 }],
  ['Cricket choir', 0.55, { tone: 60, thick: 45, cut: 900, res: 30, spores: 55, well: 35, l1w: 4, l1y: 1, l1d: 7, l2w: 1, l2r: 0.18 }, [['l1', 'cut', 0.35], ['l2', 'tone', 0.5]]],
  ['Snail trail', 0.8, { tone: 55, thick: 50, cut: 350, bite: 10, spores: 60, width: 85, well: 50, wsize: 6000, e2A: 1400, e2D: 3000, e2S: 55, e2R: 2500 }, [['e2', 'cut', 0.5], ['e2', 'bloom', 0.5], ['l2', 'width', -0.3]]],
];
/** Level (%) that brings each sound level with the others: measured on an A chord, plucks by their peak. */
const LEVEL: Record<string, number> = {
  'Midnight snap': 72, 'Slug trap keys': 71, 'Spore choir': 56, 'Moon moss': 54, 'Rotten stabs': 67, 'Firefly arp': 91, 'Glass pitcher': 76, 'Tine garden': 78, 'Midnight bells': 71, 'Carnivore': 62, 'Dew strings': 75, 'One finger, late': 64, 'Moth harp': 70, 'Down the well': 77, 'Snail trail': 54, 'Rain on the roof': 92,
};

export const SNAP_PRESETS: Preset[] = RAW.map(([name, len, raw, links = []]) => ({
  name,
  params: { ...vines(len), ...Object.fromEntries(Object.entries({ lvl: LEVEL[name] ?? 70, ...raw }).map(([k, v]) => [k, toNormal(SPEC[k], v)])) },
  routes: links.map(([src, target, depth]) => ({ src, target, depth })),
}));

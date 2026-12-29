// Vitriol's starting points, in physical values (%, Hz, ms, the option index), turned into the stored 0..1 values here.
import type { DeviceManifest } from '@fwm/engine';
import manifestJson from '@fwm/engine/devices/vitriol.json';
import type { Preset } from '../basalt/presets';
import { toNormal } from '../../model/params';

const manifest = manifestJson as unknown as DeviceManifest;
const SPEC = Object.fromEntries(manifest.params.map((s) => [s.id, s]));
type Raw = Record<string, number>;
type Link = [src: 'l1' | 'l2', target: string, depth: number];
/** kind 0 Warm 1 Fuzz 2 Fold; etime 0 1/16, 1 1/8 T, 2 1/8, 3 1/8 ., 4 1/4 */
const RAW: [string, Raw, Link[]?][] = [
  ['Toad juice', {}],
  ['Midnight squelch', { cut: 260, res: 88, env: 72, dec: 380, acc: 75, burn: 28, echo: 28 }],
  ['Rubber belly', { cut: 420, res: 45, env: 40, dec: 260, acc: 45, burn: 10, sub: 35, echo: 0, duct: 4 }],
  ['Square swamp', { wave: 100, cut: 300, res: 78, env: 60, dec: 520, acc: 60, burn: 20, slide: 90 }],
  ['Burnt acid', { cut: 380, res: 80, env: 65, dec: 300, acc: 85, burn: 85, kind: 1, btone: 62, echo: 22, etime: 3 }],
  ['Warehouse, 4 am', { cut: 300, res: 84, env: 78, dec: 700, acc: 90, burn: 55, kind: 0, btone: 75, echo: 38, efb: 52, duct: 38, dsize: 3200 }],
  ['Slow tide', { cut: 330, res: 82, env: 45, dec: 480, l1y: 1, l1d: 0, echo: 30, efb: 50, duct: 22 }, [['l1', 'cut', 0.45]]],
  ['Lullaby for a toad', { wave: 85, cut: 520, res: 35, env: 28, dec: 900, acc: 30, burn: 12, slide: 140, echo: 42, efb: 58, etime: 3, duct: 42, dsize: 3800, l2r: 0.35, adec: 3500 }, [['l2', 'tune', 0.02]]],
  ['Folded glass', { cut: 700, res: 60, env: 55, dec: 220, burn: 60, kind: 2, btone: 80, echo: 35, etime: 1, efb: 55 }],
  ['Dry heave', { cut: 180, res: 95, env: 88, dec: 160, acc: 100, burn: 42, kind: 1, btone: 70, echo: 0, duct: 0 }],
  ['Deep drain', { wave: 40, sub: 70, cut: 210, res: 40, env: 35, dec: 340, acc: 40, burn: 22, echo: 8, duct: 12 }],
  ['Bubble bath', { cut: 620, res: 90, env: 50, dec: 140, acc: 55, burn: 12, echo: 45, etime: 3, efb: 60, duct: 30, l2y: 0, l2r: 5.5, wave: 60 }, [['l2', 'cut', 0.16]]],
];
/** Level (%) that brings each sound level with the others, measured on one line with accents and slides. */
const LEVEL: Record<string, number> = {
  'Toad juice': 76, 'Midnight squelch': 76, 'Rubber belly': 77, 'Square swamp': 69, 'Burnt acid': 73, 'Warehouse, 4 am': 80, 'Slow tide': 75, 'Lullaby for a toad': 79, 'Folded glass': 66, 'Dry heave': 77, 'Deep drain': 80, 'Bubble bath': 96,
};
export const VITRIOL_PRESETS: Preset[] = RAW.map(([name, raw, links = []]) => ({
  name,
  params: {
    ...Object.fromEntries(Object.entries(raw).map(([id, v]) => [id, SPEC[id].type === 'enum' ? v : toNormal(SPEC[id], v)])),
    lvl: (LEVEL[name] ?? 70) / 100,
  },
  routes: links.map(([src, target, depth]) => ({ src, target, depth })),
}));

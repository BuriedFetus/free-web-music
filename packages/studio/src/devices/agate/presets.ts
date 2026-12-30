// Agate's starting points, in physical values (seconds, semitones, Hz), turned into the stored 0..1 values here.
import type { DeviceManifest } from '@fwm/engine';
import manifestJson from '@fwm/engine/devices/agate.json';
import type { Preset } from '../basalt/presets';
import { toNormal } from '../../model/params';

const manifest = manifestJson as unknown as DeviceManifest;
const SPEC = Object.fromEntries(manifest.params.map((s) => [s.id, s]));
type Raw = Record<string, number>;
type Src = 'e1' | 'e2' | 'e3' | 'l1' | 'l2' | 'l3';
type Env = [a: number, d: number, s: number, r: number];
/** One wavetable: its layers, its ADSR (seconds; sustain 0..1), and its settings (0..1; `pit` in semitones, choices by number). */
type Side = [waves: string[], env: Env, set?: Raw];
/** An LFO: shape 0 sine 1 triangle 2 saw 3 square 4 random; `hz`, or `len` 0 4 bars … (synced); each note = `note`. */
interface Lfo { w?: number; hz?: number; len?: number; note?: boolean }
interface Sound { a: Side; b: Side; lfo?: Lfo[]; mod?: Env; links?: [Src, string, number][] }

const fam = (n: string, k = 5) => Array.from({ length: k }, (_, i) => `${n} ${i + 1}`);
const vowels = (s: string) => [...s].map((v) => 'vowel ' + v);
const LEN = Object.fromEntries((SPEC.l1d.options ?? []).map((o, i) => [o, i]));

const RAW: [string, Sound][] = [
  ['Dusk', { a: [fam('soft'), [1.2, 2, 0.8, 3], { scan: 0.45, cut: 0.6, vo: 1 }], b: [fam('glass'), [3, 4, 0.7, 5], { scan: 0.2, pit: 12, lev: 0.5, cut: 0.75, vo: 1 }], lfo: [{ hz: 0.0366 }, { w: 1, hz: 0.0205 }], links: [['l1', 'scan1', 0.4], ['l2', 'scan2', 0.35], ['l2', 'cut1', 0.08]] }],
  ['Choir', { a: [vowels('aeiou'), [0.6, 1, 0.9, 1.5], { scan: 0.5, vo: 2 }], b: [vowels('uoa'), [1, 1, 0.9, 2], { pit: -12, scan: 0.4, lev: 0.65, vo: 1 }], lfo: [{ hz: 0.05 }, { hz: 0.026 }], links: [['l1', 'scan1', 0.45], ['l2', 'scan2', 0.4]] }],
  ['Terminal', { a: [fam('pulse', 6), [0.002, 0.3, 0.5, 0.3], { scan: 0.4, vo: 0 }], b: [['Square', 'Saw'], [0.002, 0.5, 0.3, 0.3], { pit: -12, cut: 0.55, res: 0.3, vo: 0, lev: 0.6 }], lfo: [{ w: 4, len: LEN['1/8'] }], mod: [0.002, 0.3, 0, 0.2], links: [['l1', 'scan1', 0.45], ['e3', 'cut2', 0.3]] }],
  ['Glass bells', { a: [fam('glass'), [0.002, 3, 0.15, 3], { scan: 0.35, vo: 0 }], b: [['Sine', 'Organ'], [0.4, 2, 0.4, 3], { pit: 12, lev: 0.45, scan: 0.2, vo: 1 }], lfo: [{ hz: 0.077 }, { hz: 0.32 }], mod: [0.002, 1.5, 0, 1], links: [['e3', 'scan1', 0.5], ['l1', 'scan2', 0.3], ['l2', 'pan2', 0.3]] }],
  ['Growl', { a: [fam('growl'), [0.005, 0.5, 0.8, 0.25], { scan: 0.5, wk: 1, wa: 0.15, cut: 0.62, res: 0.35, vo: 1 }], b: [['Sine', 'Square'], [0.005, 0.5, 0.9, 0.25], { pit: -12, scan: 0.2, vo: 0, lev: 0.7 }], lfo: [{ w: 1, len: LEN['1/4'] }], links: [['l1', 'scan1', 0.5], ['l1', 'cut1', 0.15]] }],
  ['Glacier', { a: [fam('soft').reverse(), [12, 20, 0.8, 15], { scan: 0, cut: 0.5, vo: 2 }], b: [vowels('oae'), [25, 20, 0.7, 20], { scan: 0, lev: 0.6, vo: 1 }], lfo: [{ hz: 0.0076 }, { hz: 0.0115 }], mod: [45, 60, 0.5, 20], links: [['e3', 'scan1', 0.9], ['e3', 'scan2', 0.9], ['l2', 'cut1', 0.15]] }],
  ['Worn tape keys', { a: [['Sine', 'soft 2', 'Organ'], [0.006, 1.6, 0.25, 0.7], { scan: 0.35, cut: 0.62, dr: 0.9, vo: 1, det: 0.25 }], b: [['Triangle', 'glass 2'], [0.004, 0.5, 0, 0.4], { pit: 12, lev: 0.42, scan: 0.6, vo: 0, dr: 0.8 }], lfo: [{ hz: 0.7 }, { hz: 4.6 }], links: [['l1', 'pit1', 0.12], ['l2', 'lev1', 0.05], ['e2', 'scan1', 0.25]] }],
  ['Sync lead', { a: [['Saw', 'growl 3'], [0.004, 0.6, 0.8, 0.3], { wk: 2, wa: 0.25, cut: 0.8, res: 0.2, vo: 1, det: 0.2 }], b: [['Square'], [0.004, 0.4, 0.7, 0.3], { pit: -12, lev: 0.5, cut: 0.6, vo: 0 }], lfo: [{ hz: 5.2 }, { hz: 0.2 }], mod: [0.01, 0.9, 0.2, 0.3], links: [['e3', 'wa1', 0.55], ['l1', 'pit1', 0.15], ['l2', 'pan1', 0.15]] }],
  ['Rust bass', { a: [['Sine', 'soft 4', 'Saw'], [0.002, 0.45, 0.35, 0.12], { scan: 0.55, pit: -12, cut: 0.42, res: 0.35, vo: 0 }], b: [['Sine'], [0.002, 0.6, 0.7, 0.12], { pit: -12, lev: 0.62, vo: 0 }], mod: [0.002, 0.22, 0, 0.1], links: [['e3', 'cut1', 0.38], ['e3', 'scan1', 0.3]] }],
  ['Radio dust', { a: [['Noise', 'pulse 6', 'Voice'], [0.8, 2, 0.6, 2], { scan: 0.55, ft: 1, cut: 0.62, res: 0.35, wk: 3, wa: 0.35, vo: 1, dr: 1 }], b: [['Sine', 'soft 3'], [1.5, 2, 0.8, 3], { pit: -12, cut: 0.45, lev: 0.7, vo: 1, dr: 0.8 }], lfo: [{ w: 4, hz: 0.6 }, { hz: 0.07 }], links: [['l1', 'cut1', 0.16], ['l2', 'scan1', 0.35], ['l2', 'scan2', 0.4]] }],
  ['Half-speed strings', { a: [['Saw', 'soft 4', 'Triangle'], [0.5, 1.5, 0.8, 1.2], { scan: 0.35, cut: 0.56, vo: 3, det: 0.55, dr: 0.7 }], b: [['soft 3', 'Saw'], [0.8, 1.5, 0.8, 1.6], { pit: -12, scan: 0.4, cut: 0.5, vo: 2, det: 0.4, lev: 0.6, dr: 0.7 }], lfo: [{ hz: 0.09 }, { hz: 4.8 }], links: [['l1', 'cut1', 0.1], ['l1', 'scan2', 0.25], ['l2', 'pit1', 0.1]] }],
  ['Pebble pluck', { a: [['glass 3', 'glass 1', 'Sine'], [0.002, 0.35, 0, 0.35], { scan: 0.1, cut: 0.7, vo: 1, det: 0.15 }], b: [['pulse 2', 'pulse 5'], [0.002, 0.18, 0, 0.2], { pit: 12, lev: 0.4, scan: 0.3, vo: 0, cut: 0.7 }], lfo: [{ hz: 0.15 }], links: [['e1', 'scan1', -0.1], ['l1', 'scan2', 0.4], ['l1', 'pan2', 0.35]] }],
  ['Slow gate', { a: [fam('soft'), [0.3, 1, 1, 1], { scan: 0.7, cut: 0.62, vo: 2, det: 0.4 }], b: [vowels('ou'), [0.8, 1, 1, 1.5], { lev: 0.5, vo: 1 }], lfo: [{ w: 2, len: LEN['1/8'] }, { len: LEN['2 bars'] }], links: [['l1', 'lev1', 0.4], ['l2', 'scan1', 0.35], ['l2', 'cut1', 0.12]] }],
  ['Blank page', { a: [['Sine'], [0.02, 0.4, 0.8, 0.6], { vo: 0 }], b: [['Sine'], [0.02, 0.4, 0.8, 0.6], { on: 0, vo: 0 }] }],
];
/** What brings each sound level with the others (dB on both mixer levels), measured on one phrase of chords (bass and lead: single notes). */
const TRIM: Record<string, number> = { Dusk: -1.5, Choir: -4, Terminal: 1.5, 'Glass bells': 1.5, Growl: -5, Glacier: 1, 'Worn tape keys': 3, 'Sync lead': 2.5, 'Rust bass': 5, 'Radio dust': -1, 'Half-speed strings': -3, 'Pebble pluck': 4.5, 'Slow gate': -6.5, 'Blank page': -1.5 };

const norm = (id: string, v: number) => toNormal(SPEC[id], v);
function side(k: 1 | 2, [, env, set = {}]: Side, trim: number): Raw {
  const e = k === 1 ? 'a' : 'b';
  // the same start for every sound: nothing left over from the first one
  const all: Raw = { on: 1, scan: 0, pit: 0, wk: 0, wa: 0, vo: 1, det: 0.3, dr: 0.35, ft: 0, cut: 0.85, res: 0.1, lev: 0.75, pan: 0.5, ...set };
  all.lev = Math.min(1, all.lev * 10 ** (trim / 40)); // a level is squared: 40 dB a decade
  return {
    ...Object.fromEntries(Object.entries(all).map(([p, v]) => [p + k, p === 'pit' ? norm('pit' + k, v) : v])),
    [e + 'A']: norm(e + 'A', env[0]), [e + 'D']: norm(e + 'D', env[1]), [e + 'S']: env[2], [e + 'R']: norm(e + 'R', env[3]),
  };
}
export const AGATE_PRESETS: Preset[] = RAW.map(([name, s]) => {
  const mod = s.mod ?? [0.5, 2, 0.4, 1];
  return {
    name,
    params: {
      ...side(1, s.a, TRIM[name] ?? 0),
      ...side(2, s.b, TRIM[name] ?? 0),
      ...Object.fromEntries([1, 2, 3].flatMap((n) => {
        const l = s.lfo?.[n - 1] ?? {}, p = 'l' + n;
        return [[p + 'w', l.w ?? 0], [p + 'r', norm(p + 'r', l.hz ?? 0.06)], [p + 'm', l.note ? 0 : 1], [p + 'y', l.len == null ? 0 : 1], [p + 'd', l.len ?? 2]];
      })),
      mA: norm('mA', mod[0]), mD: norm('mD', mod[1]), mS: mod[2], mR: norm('mR', mod[3]), mm: 0, my: 0,
    },
    routes: (s.links ?? []).map(([src, target, depth]) => ({ src, target, depth })),
    waves: { A: s.a[0], B: s.b[0] },
  };
});

// Effects, as stored in the shared song. Every instrument has a chain (in its track's map, keys 'fx.…') and so has
// Master (top-level Y.Map `fwm.fx`). Both use the same flat keys: 'chain' lists the effects the sound goes through, in
// order, and '<effect>.<setting>' holds a setting. An effect in a chain is its kind, or its kind and a few letters
// ('lofi~k3x9') so the same kind can be there twice; Master's first four are plain ('reverb', 'delay', 'lofi', 'lowpass').
// Reverb and Delay are Master's only: one room for everybody, fed by the strips' sends. Sidechain is an instrument's.
// Lo-fi keeps separate settings per style (Tape, Vinyl), and Compressor per character, so switching never loses a tweak.

export type FxKind = 'reverb' | 'delay' | 'lofi' | 'lowpass' | 'sidechain' | 'compressor';
/** An effect in a chain: its kind, or `kind~letters`. */
export type FxId = string;
/** Whose chain: an instrument (its track id) or Master. */
export const MASTER = 'master';
/** Longest chain (the engine's cells, fx/insert.rs). */
export const MAX_FX = 8;
/** Master's own four, always there in the engine; anything else in a chain is an added cell. */
export const FX_ALL: FxKind[] = ['reverb', 'delay', 'lofi', 'lowpass'];
/** What can be added to an instrument, and to Master. */
export const FX_FOR_TRACK: FxKind[] = ['sidechain', 'compressor', 'lowpass', 'lofi'];
export const FX_FOR_MASTER: FxKind[] = ['compressor', 'reverb', 'delay', 'lowpass', 'lofi'];
export const FX_NAMES: Record<FxKind, string> = { reverb: 'Reverb', delay: 'Delay', lofi: 'Lo-fi', lowpass: 'Filter', sidechain: 'Sidechain', compressor: 'Compressor' };
export const fxKind = (id: FxId) => id.split('~')[0] as FxKind;
export type LofiStyle = 'tape' | 'vinyl';
export const LOFI_KEYS = ['wow', 'flutter', 'saturation', 'age', 'noise', 'crackle', 'mix'] as const;
export type LofiKey = (typeof LOFI_KEYS)[number];
/** Delay time choices, in beats (quarter notes). */
export const DELAY_DIVS: [label: string, beats: number][] = [['1/16', 0.25], ['1/8', 0.5], ['1/8.', 0.75], ['1/4', 1], ['1/4.', 1.5]];

const LOFI_STYLES: Record<LofiStyle, Record<LofiKey, number>> = {
  tape: { wow: 0.35, flutter: 0.3, saturation: 0.5, age: 0.35, noise: 0, crackle: 0, mix: 1 },
  vinyl: { wow: 0.15, flutter: 0.05, saturation: 0.2, age: 0.55, noise: 0, crackle: 0, mix: 1 },
};

/** A synced Sidechain release: note lengths, in beats. */
export const RELEASE_LENGTHS: [string, number][] = [['1/16', 0.25], ['1/8', 0.5], ['1/8.', 0.75], ['1/4', 1], ['1/4.', 1.5], ['1/2', 2], ['1 bar', 4]];
// Sidechain settings as real values (the engine takes these).
export const scThresholdDb = (v: number) => -60 + 60 * v;
export const scAmountDb = (v: number) => 24 * v;
export const scAttackS = (v: number) => 0.0005 * Math.pow(200, v); // 0.5 … 100 ms
export const scReleaseS = (v: number) => 0.03 * Math.pow(50, v); // 30 ms … 1.5 s

/** Compressor: three characters (fx/comp.rs), each with its own settings. */
export const COMP_CHARACTERS = ['punch', 'smooth', 'glue'] as const;
export type CompCharacter = (typeof COMP_CHARACTERS)[number];
export const compCharacter = (v: unknown): CompCharacter => COMP_CHARACTERS.find((c) => c === v) ?? 'punch';
export const cpRatio = (v: number) => Math.pow(20, v); // 1:1 … 20:1
export const cpAttackS = (v: number) => 0.0001 * Math.pow(1000, v); // 0.1 … 100 ms
export const cpGainDb = (v: number) => -12 + 24 * v;
/** The bend around Threshold (dB): the engine's, for the picture. */
export const CP_KNEE: Record<CompCharacter, number> = { punch: 4, smooth: 12, glue: 8 };
const cpStart = (threshold: number, ratio: number, attack: number, release: number) => ({
  threshold: (threshold + 60) / 60, ratio: Math.log(ratio) / Math.log(20), attack: Math.log(attack / 0.0001) / Math.log(1000), release: Math.log(release / 0.03) / Math.log(50), mix: 1, gain: 0.5,
});
/** Where each starts: about 2–10 dB on the loudest moments of our instruments (measured on seven of them, 2026-12-30). */
const COMP_STARTS: Record<CompCharacter, Record<string, number>> = {
  punch: cpStart(-18, 4, 0.005, 0.1),
  smooth: cpStart(-20, 2.5, 0.01, 0.3),
  glue: cpStart(-16, 2, 0.01, 0.25),
};
export const fmtTime = (s: number) => (s < 0.01 ? `${(s * 1000).toFixed(1)} ms` : s < 1 ? `${Math.round(s * 1000)} ms` : `${s.toFixed(2)} s`);
/** What a Sidechain listens to: an instrument, or one pad of a drum machine (`track/pad`, pad 0-7). */
export function parseFrom(from: unknown): { track: string; pad: number | null } {
  const [track, pad] = String(from ?? '').split('/');
  const n = Number(pad);
  return { track, pad: pad !== undefined && Number.isInteger(n) && n >= 0 && n < 8 ? n : null };
}

/** Every key with its default. Numbers are 0..1 unless noted. */
export const FX_DEFAULTS = {
  chain: 'reverb,delay,lofi,lowpass',
  'reverb.on': true,
  'reverb.size': 0.45, // decay 0.4 … 6 s
  'reverb.predelay': 0.2, // 0 … 100 ms
  'reverb.tone': 0.6,
  'reverb.return': 0.7,
  'delay.on': true,
  'delay.div': 2, // index in DELAY_DIVS
  'delay.feedback': 0.45,
  'delay.tone': 0.55,
  'delay.pingpong': true,
  'delay.return': 0.6,
  'lofi.on': false,
  'lofi.style': 'tape',
  ...Object.fromEntries(Object.entries(LOFI_STYLES).flatMap(([st, vals]) => Object.entries(vals).map(([k, v]) => [`lofi.${st}.${k}`, v]))),
  'lowpass.on': true,
  'lowpass.cutoff': 1, // 60 Hz … 20 kHz; fully open = untouched
  'lowpass.resonance': 0.2,
  'lowpass.high': false, // high-pass instead of low-pass
  // Sidechain: its defaults are the Mixer's old Duck knob, so songs that used it sound the same
  'sidechain.on': true,
  'sidechain.from': '', // see parseFrom
  'sidechain.threshold': 0.5, // -60 … 0 dB
  'sidechain.amount': 0.5, // 0 … 24 dB
  'sidechain.attack': 0,
  'sidechain.release': Math.log(0.373 / 0.03) / Math.log(50),
  'sidechain.sync': false, // Release in seconds, or as a note length
  'sidechain.length': 3, // index in RELEASE_LENGTHS
  'compressor.on': true,
  'compressor.character': 'punch',
  ...Object.fromEntries(Object.entries(COMP_STARTS).flatMap(([c, vals]) => Object.entries(vals).map(([k, v]) => [`compressor.${c}.${k}`, v]))),
} as Record<string, number | boolean | string>;

const VALID_ID = /^(reverb|delay|lofi|lowpass|sidechain|compressor)(~[a-z0-9]+)?$/;
/** The setting a key is about, whichever effect it belongs to: 'lofi~k3x9.age' → 'lofi.age'. */
const baseKey = (key: string) => key.replace(/~[a-z0-9]+/, '');
export const fxDefault = (key: string) => FX_DEFAULTS[baseKey(key)];
/** A stored value, made safe (type, range); unknown keys give undefined. */
export function clampFx(key: string, v: unknown): number | boolean | string | undefined {
  const base = baseKey(key);
  const d = FX_DEFAULTS[base];
  if (d === undefined) return undefined;
  if (typeof d === 'boolean') return !!v;
  if (key === 'chain') return String(v ?? '').split(',').filter((x, i, a) => VALID_ID.test(x) && a.indexOf(x) === i).slice(0, MAX_FX).join(',');
  if (base === 'lofi.style') return v === 'vinyl' ? 'vinyl' : 'tape';
  if (base === 'compressor.character') return compCharacter(v);
  if (base === 'sidechain.from') return typeof v === 'string' ? v : '';
  const n = Number(v);
  if (!Number.isFinite(n)) return d;
  const list = base === 'delay.div' ? DELAY_DIVS : base === 'sidechain.length' ? RELEASE_LENGTHS : null;
  if (list) return Math.max(0, Math.min(list.length - 1, Math.round(n)));
  return Math.max(0, Math.min(1, n));
}
/** A list to choose from, not a knob: each choice is its own undo step. */
export const isFxChoice = (key: string) => key === 'chain' || /\.(div|from|style|character)$/.test(key) || typeof fxDefault(key) === 'boolean';

/** An added effect as the engine takes it (fx/insert.rs): `get` reads its settings ('age', 'on'…).
 *  `source`: the engine's number for what a Sidechain listens to (-1 none). */
export function engineAdded(kind: FxKind, get: (setting: string) => unknown, bpm: number, source: (from: string) => number): Record<string, number> {
  const n = (k: string) => Number(get(k));
  const on = get('on') ? 1 : 0;
  if (kind === 'sidechain') {
    const beats = RELEASE_LENGTHS[n('length')]?.[1] ?? 1;
    return {
      on, src: source(String(get('from'))), threshold: scThresholdDb(n('threshold')), amount: scAmountDb(n('amount')), attack: scAttackS(n('attack')),
      release: get('sync') ? beats * (60 / Math.max(40, bpm)) : scReleaseS(n('release')),
    };
  }
  if (kind === 'compressor') {
    const c = compCharacter(get('character'));
    const v = (k: string) => n(`${c}.${k}`);
    return {
      on, character: COMP_CHARACTERS.indexOf(c), threshold: scThresholdDb(v('threshold')), ratio: cpRatio(v('ratio')), attack: cpAttackS(v('attack')),
      release: scReleaseS(v('release')), mix: v('mix'), gain: cpGainDb(v('gain')),
    };
  }
  if (kind === 'lofi') {
    const style = get('style') === 'vinyl' ? 'vinyl' : 'tape';
    return { on, vinyl: style === 'vinyl' ? 1 : 0, ...Object.fromEntries(LOFI_KEYS.map((k) => [k, n(`${style}.${k}`)])) };
  }
  return { on, cutoff: n('cutoff'), resonance: n('resonance'), high: get('high') ? 1 : 0 };
}

/** Everything the engine needs, from the stored values and the tempo. */
export function engineFx(get: (key: string) => unknown, bpm: number): Record<string, number> {
  const n = (k: string) => Number(get(k));
  const b = (k: string) => (get(k) ? 1 : 0);
  const style = get('lofi.style') === 'vinyl' ? 'vinyl' : 'tape';
  const out: Record<string, number> = {
    'reverb.on': b('reverb.on'),
    'reverb.size': n('reverb.size'),
    'reverb.predelay': n('reverb.predelay') * 0.1,
    'reverb.tone': n('reverb.tone'),
    'reverb.return': n('reverb.return'),
    'delay.on': b('delay.on'),
    'delay.time': Math.min(2, (DELAY_DIVS[n('delay.div')]?.[1] ?? 0.75) * (60 / Math.max(40, bpm))),
    'delay.feedback': n('delay.feedback'),
    'delay.tone': n('delay.tone'),
    'delay.pingpong': b('delay.pingpong'),
    'delay.return': n('delay.return'),
    'lofi.on': b('lofi.on'),
    'lofi.vinyl': style === 'vinyl' ? 1 : 0,
    'lowpass.on': b('lowpass.on'),
    'lowpass.cutoff': n('lowpass.cutoff'),
    'lowpass.resonance': n('lowpass.resonance'),
    'lowpass.high': b('lowpass.high'),
  };
  for (const k of LOFI_KEYS) out['lofi.' + k] = n(`lofi.${style}.${k}`);
  return out;
}

// Display helpers (the engine uses the same curves).
export const reverbSeconds = (v: number) => 0.4 + v * 5.6;
export const reverbToneHz = (v: number) => 800 * Math.pow(20, v);
export const delayToneHz = (v: number) => 500 * Math.pow(28, v);
export const lofiAgeHz = (v: number) => 18000 * Math.pow(3000 / 18000, v);
export const lowpassHz = (v: number) => 60 * Math.pow(20000 / 60, v);
export const lowpassQ = (v: number) => 0.7 + v * 14;
export const fmtHz = (f: number) => (f >= 1000 ? (f / 1000).toFixed(f >= 10000 ? 0 : 1) + 'k' : Math.round(f) + '') + ' Hz';

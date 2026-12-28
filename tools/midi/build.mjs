// node tools/midi/build.mjs: writes packages/studio/src/midi/map.json (docs/midi-map.json links to it) and docs/MIDI.md from the instruments' manifests.
// Numbers already in midi-map.json are kept for good; a new parameter gets the next free one.
import { rolldown } from 'rolldown';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, join, resolve } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '../..');
const bundle = await rolldown({
  input: join(here, 'presets.ts'), platform: 'node', logLevel: 'silent',
});
const tmp = mkdtempSync(join(tmpdir(), 'fwm-midi-'));
await bundle.write({ file: join(tmp, 'presets.mjs'), format: 'esm', codeSplitting: false });
const { presets, available } = await import(pathToFileURL(join(tmp, 'presets.mjs')).href);
rmSync(tmp, { recursive: true, force: true });

const mapFile = join(root, 'packages/studio/src/midi/map.json');
const old = existsSync(mapFile) ? JSON.parse(readFileSync(mapFile, 'utf8')) : null;

// Order = the instrument's number in the "who is on this channel" message. It never changes: the instruments already
// in the map keep their place, a new one in the studio's registry is added at the end by itself.
const known = old?.instruments.map((d) => d.id) ?? [];
for (const id of known) if (!available.includes(id)) throw Error(`${id} is in the map but not in the registry: its number must not move`);
const DEVICES = [...known, ...available.filter((id) => !known.includes(id))];
// The usual synth numbers mean the same thing on every instrument.
const SHARED = {
  cut: 74, cut1: 74, res: 71, res1: 71, lvl: 3, level: 3, glide: 5,
  'amp.A': 73, 'amp.D': 75, 'amp.S': 79, 'amp.R': 72,
  atk: 73, dec: 75, sus: 79, rel: 72, aA: 73, aD: 75, aS: 79, aR: 72,
};
// Never given to a parameter: bank/data entry (0 6 32 38), mod wheel 1, volume 7, pan 10, expression 11, sustain 64,
// sends 91 94, (N)RPN 96-101, channel mode 120-127.
const RESERVED = new Set([0, 1, 6, 7, 10, 11, 32, 38, 64, 91, 94, 96, 97, 98, 99, 100, 101]);
const sharedNumbers = new Set(Object.values(SHARED));
const POOL = [...Array(120).keys()].filter((n) => !RESERVED.has(n) && !sharedNumbers.has(n));
const nrpnOnly = (dev, p) => dev === 'vabeer' && p.section === 'links';

// ---- value maths (also written out in MIDI.md) ----
export const encode = (v, bits) => {
  const mid = 2 ** (bits - 1);
  return v <= 0.5 ? Math.round(v * 2 * mid) : mid + Math.round((v - 0.5) * 2 * (mid - 1));
};
export const decode = (n, bits) => {
  const mid = 2 ** (bits - 1);
  return n <= mid ? n / (2 * mid) : 0.5 + (n - mid) / (2 * (mid - 1));
};
export const encodeStep = (i, count, bits) => Math.floor(((i + 0.5) * 2 ** bits) / count);
export const decodeStep = (n, count, bits) => Math.floor((n * count) / 2 ** bits);

for (const bits of [7, 14]) {
  for (let n = 0; n < 2 ** bits; n++) if (encode(decode(n, bits), bits) !== n) throw Error(`value ${n} (${bits} bit) does not survive`);
  if (decode(2 ** (bits - 1), bits) !== 0.5 || decode(2 ** bits - 1, bits) !== 1) throw Error('centre or top is off');
}

const map = {
  format: 1,
  channels: 'instrument 1 = channel 1 ... instrument 16 = channel 16',
  mixer: [
    { id: 'mix.level', label: 'Track volume', cc: 7, type: 'float', default: 0.8, defaultCC: encode(0.8, 7) },
    { id: 'mix.pan', label: 'Track pan', cc: 10, type: 'float', default: 0.5, defaultCC: 64 },
    { id: 'mix.rev', label: 'Reverb send', cc: 91, type: 'float', default: 0, defaultCC: 0 },
    { id: 'mix.dly', label: 'Delay send', cc: 94, type: 'float', default: 0, defaultCC: 0 },
  ],
  instruments: DEVICES.map((id, number) => {
    const m = JSON.parse(readFileSync(join(root, `packages/engine/devices/${id}.json`), 'utf8'));
    const was = new Map((old?.instruments.find((d) => d.id === id)?.params ?? []).map((p) => [p.id, p]));
    const live = new Set(m.params.map((p) => p.id));
    for (const k of was.keys()) if (!live.has(k)) console.warn(`${id}: "${k}" is gone; its numbers will be free again, check before publishing`);
    const usedCC = new Set([...was.values()].map((p) => p.cc));
    const usedN = new Set([...was.values()].map((p) => p.nrpn));
    const params = m.params.map((p) => {
      const prev = was.get(p.id);
      let cc = prev ? prev.cc : null;
      let nrpn = prev?.nrpn;
      if (!prev) {
        if (!nrpnOnly(id, p)) {
          const s = SHARED[p.id];
          cc = s != null && !usedCC.has(s) ? s : (POOL.find((n) => !usedCC.has(n)) ?? null);
          if (cc != null) usedCC.add(cc);
        }
        nrpn = 0;
        while (usedN.has(nrpn)) nrpn++;
        usedN.add(nrpn);
      }
      const type = p.bits ? 'flags' : p.type === 'enum' ? 'list' : 'float';
      const enc = (bits) => (type === 'flags' ? p.default : type === 'list' ? encodeStep(p.default, p.options.length, bits) : encode(p.default, bits));
      if (type === 'list') for (const b of [7, 14]) p.options.forEach((_, i) => {
        if (decodeStep(encodeStep(i, p.options.length, b), p.options.length, b) !== i) throw Error(`${id}.${p.id} option ${i}`);
      });
      return {
        id: p.id, label: p.label, section: p.section, cc, nrpn, type,
        ...(p.options ? { options: p.options } : { min: p.min, max: p.max, unit: p.unit ?? '', curve: p.map ?? 'lin' }),
        ...(type === 'list' ? { optionCC: p.options.map((_, i) => encodeStep(i, p.options.length, 7)) } : {}),
        default: p.default, defaultCC: enc(7),
        ...(id === 'garnet' && p.id === 'wham' ? { spring: true } : {}),
      };
    });
    const ccs = params.map((p) => p.cc).filter((n) => n != null);
    if (new Set(ccs).size !== ccs.length || new Set(params.map((p) => p.nrpn)).size !== params.length) throw Error(id + ': a number is used twice');
    if (ccs.some((n) => RESERVED.has(n) || n > 119)) throw Error(id + ': reserved CC used');
    return { number, id, name: m.name, notes: id === 'flint' ? 'pads' : 'keys', presets: presets[id], params };
  }),
};
writeFileSync(mapFile, JSON.stringify(map, null, 1) + '\n');

const curves = { lin: '', exp: 'exp', exp0: 'exp0', sq: 'sq', sq0: 'sq0' };
const cell = (s) => String(s).replaceAll('|', '\\|');
const range = (p) => p.options
  ? (p.type === 'flags' ? 'flags: ' + p.options.map((o, i) => `${2 ** i} = ${o}`).join(', ') : p.options.map((o, i) => `${p.optionCC[i]} = ${o}`).join(', '))
  : `${p.min} to ${p.max} ${p.unit === 'lphp' ? '(LP to HP, 0 = off)' : p.unit}${curves[p.curve] ? ` (${curves[p.curve]})` : ''}`.trim();
const tables = map.instruments.map((d) => `### ${d.number}. ${d.name} (\`${d.id}\`)

${d.params.length} parameters. ${d.notes === 'pads' ? 'Notes 36–43 = pads 1–8; 48–55 = the same pads, accented.' : ''}
Presets (Program Change): ${d.presets.map((n, i) => `${i} ${n}`).join(' · ')}

| CC | NRPN | id | Name | Section | Values | Default CC |
|---|---|---|---|---|---|---|
${d.params.map((p) => `| ${p.cc ?? '–'} | ${p.nrpn} | \`${p.id}\` | ${cell(p.label)} | ${p.section} | ${cell(range(p))} | ${p.cc == null ? '–' : p.defaultCC} |`).join('\n')}
`).join('\n');
writeFileSync(join(root, 'docs/MIDI.md'), readFileSync(join(here, 'MIDI.head.md'), 'utf8').trimEnd() + '\n\n' + tables);
for (const d of map.instruments) console.log(d.name, d.params.length, 'params,', d.params.filter((p) => p.cc == null).length, 'without CC,', d.presets.length, 'presets');

// Render the test song's clips offline with the studio's own presets, mix defaults and master effects, write them
// as FLAC (24-bit: past ±1 is clipped, as a browser would), measure them, and write report.json + report.txt.
// Run: npm run sound   (tools/sound/run.mjs bundles this file and runs it; output in tools/sound/out/)
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { MOD_SOURCES } from '../../packages/engine/web/engine.js';
import basalt from '../../packages/engine/devices/basalt.json';
import flint from '../../packages/engine/devices/flint.json';
import garnet from '../../packages/engine/devices/garnet.json';
import geode from '../../packages/engine/devices/geode.json';
import opal from '../../packages/engine/devices/opal.json';
import quartz from '../../packages/engine/devices/quartz.json';
import snap from '../../packages/engine/devices/snap.json';
import vabeer from '../../packages/engine/devices/vabeer.json';
import { BASALT_PRESETS, type Preset } from '../../packages/studio/src/devices/basalt/presets';
import { FLINT_KITS } from '../../packages/studio/src/devices/flint/kits';
import { GARNET_PRESETS } from '../../packages/studio/src/devices/garnet/presets';
import { GEODE_PRESETS } from '../../packages/studio/src/devices/geode/presets';
import { OPAL_PRESETS } from '../../packages/studio/src/devices/opal/presets';
import { QUARTZ_PRESETS } from '../../packages/studio/src/devices/quartz/presets';
import { SNAP_PRESETS } from '../../packages/studio/src/devices/snap/presets';
import vitriol from '@fwm/engine/devices/vitriol.json';
import agate from '@fwm/engine/devices/agate.json';
import { VITRIOL_PRESETS } from '../../packages/studio/src/devices/vitriol/presets';
import { AGATE_PRESETS } from '../../packages/studio/src/devices/agate/presets';
import { VABEER_PRESETS } from '../../packages/studio/src/devices/vabeer/presets';
import { engineFx, FX_DEFAULTS } from '../../packages/studio/src/model/fx';
import { demoTape, fromPcm } from '../../packages/studio/src/model/sampleStore';
import { selfTest, bandFrames, clipping, dBFS, loudness, lowSide, overlap, regions, REGIONS, spectrum, BANDS, SR } from './measure';
import { Offline } from './offline';
import { BARS, BPM, CLIPS, SONG, type Part } from './song';

type Manifest = { id: string; params: { id: string; default: number }[] };
const DEV: Record<Part['device'], { m: Manifest; presets: Preset[] }> = {
  basalt: { m: basalt as Manifest, presets: BASALT_PRESETS },
  flint: { m: flint as Manifest, presets: FLINT_KITS },
  garnet: { m: garnet as Manifest, presets: GARNET_PRESETS },
  geode: { m: geode as Manifest, presets: GEODE_PRESETS },
  opal: { m: opal as Manifest, presets: OPAL_PRESETS },
  quartz: { m: quartz as Manifest, presets: QUARTZ_PRESETS },
  vabeer: { m: vabeer as Manifest, presets: VABEER_PRESETS },
  snap: { m: snap as Manifest, presets: SNAP_PRESETS },
  vitriol: { m: vitriol as unknown as Manifest, presets: VITRIOL_PRESETS },
  agate: { m: agate as unknown as Manifest, presets: AGATE_PRESETS },
};

const root = process.argv[2] ?? '.';
const out = join(root, 'tools/sound/out');
mkdirSync(out, { recursive: true });
const wasm = join(root, 'packages/engine/web/fwm_engine.wasm');
// the engine as it is on main, for "before" renders of a fix inside an instrument
const mainWasm = join(out, '.main.wasm');
writeFileSync(mainWasm, execFileSync('git', ['-C', root, 'show', 'origin/main:packages/engine/web/fwm_engine.wasm']));
const frameOf = (bar: number, beat: number) => Math.round((((bar - 1) * 4 + beat) * 60) / BPM * SR);
const TAIL = 3 * SR;

function setUp(e: Offline, slot: number, part: Part) {
  const { m, presets } = DEV[part.device];
  const p = presets.find((x) => x.name === part.preset);
  if (!p) throw new Error(`${part.device}: no preset ${part.preset}`);
  e.add(slot, part.device);
  const vals: Record<string, number> = { ...Object.fromEntries(m.params.map((q) => [q.id, q.default])), ...p.params };
  m.params.forEach((q, i) => e.param(slot, i, vals[q.id]));
  p.routes.forEach((r, i) => e.route(slot, i, MOD_SOURCES[r.src as keyof typeof MOD_SOURCES], m.params.findIndex((q) => q.id === r.target), r.depth));
  e.mix(slot, { level: 0.8, pan: 0, mute: 0, sendA: 0, sendB: 0 }); // the studio's DEFAULT_MIX
  e.waves(slot, p.waves);
  if (part.device === 'geode') {
    const { l, r } = fromPcm(demoTape(SR));
    e.sample(slot, l, r);
  }
}

/** What a "before" render turns off, to A/B a fix against the sound without it. */
interface Opts { glue?: boolean; lowend?: boolean; engine?: 'main' }
function renderClip(parts: Part[], bars: [number, number], o: Opts = {}) {
  const o2 = o;
  const e = new Offline(o.engine === 'main' ? mainWasm : wasm, SR);
  if (o.engine !== 'main') {
    e.master(1, o.glue === false ? 0 : 1);
    e.master(2, o.lowend === false ? 0 : 1);
  }
  e.fx(engineFx((k) => (FX_DEFAULTS as Record<string, unknown>)[k], BPM));
  e.chain(String(FX_DEFAULTS.chain).split(',').map((n) => ({ reverb: 0, delay: 1, lofi: 2, lowpass: 3 })[n] ?? 255));
  parts.forEach((p, slot) => setUp(e, slot, p));
  const start = frameOf(bars[0], 0);
  parts.forEach((p, slot) =>
    p.notes.filter((n) => n.bar >= bars[0] && n.bar <= bars[1]).forEach((n) => {
      const at = frameOf(n.bar, n.beat) - start;
      e.push({ at, slot, kind: 'on', a: n.note, b: n.vel });
      e.push({ at: at + Math.max(1, Math.round((n.len * 60 * SR) / BPM)), slot, kind: 'off', a: n.note, b: 0 });
    }),
  );
  const slotPeak = parts.map(() => 0);
  const owned = parts.map(() => 0);
  const { L, R } = e.render(frameOf(bars[1] + 1, 0) - start + TAIL, BPM, (_l, _r, m) => {
    parts.forEach((_, s) => (slotPeak[s] = Math.max(slotPeak[s], m[s * 2], m[s * 2 + 1])));
    const o = o2.engine === 'main' ? -1 : e.lowendOwner();
    if (o >= 0) owned[o]++;
  });
  const blocks = owned.reduce((a, b) => a + b, 0) || 1;
  return { L, R, slotPeak, lowendOwner: Object.fromEntries(parts.map((p, s) => [p.name, Math.round((100 * owned[s]) / Math.max(blocks, L.length / 128))]).filter(([, v]) => (v as number) > 0)) };
}

function writeFlac(id: string, L: Float32Array, R: Float32Array) {
  const n = L.length, data = Buffer.alloc(n * 8);
  for (let i = 0; i < n; i++) {
    data.writeFloatLE(L[i], i * 8);
    data.writeFloatLE(R[i], i * 8 + 4);
  }
  const raw = join(out, id + '.f32');
  writeFileSync(raw, data);
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'f32le', '-ar', String(SR), '-ac', '2', '-i', raw, '-c:a', 'flac', '-sample_fmt', 's32', '-bits_per_raw_sample', '24', join(out, id + '.flac')]);
  execFileSync('rm', [raw]);
  // the review page's copy (claude.ai serves no FLAC): 320 kbps from the clipped FLAC
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', join(out, id + '.flac'), '-c:a', 'libmp3lame', '-b:a', '320k', join(out, id + '.mp3')]);
}

for (const l of selfTest()) console.log(l);
if (process.argv.includes('--selftest')) process.exit(0);
const report: Record<string, unknown> = { bpm: BPM, bars: BARS, sampleRate: SR, clips: {} as Record<string, unknown> };
const stems: Record<string, Float64Array[]> = {};
const lines: string[] = [];
const f1 = (x: number) => (Number.isFinite(x) ? x.toFixed(1) : '–');

// The fixes under review, each A/B'd on the mixes it is for: the clip as it is now, against a "before" render.
const AB: { fix: string; title: string; clips: string[]; before: Opts }[] = [
  { fix: 'glue', title: 'Master clipper + true-peak limiter', clips: ['song', 'trio'], before: { glue: false } },
  { fix: 'lowend', title: 'Low end as a band: the kick ducks the bass, the bass owns the lows, mono under 120 Hz', clips: ['song', 'trio'], before: { lowend: false } },
  { fix: 'sub', title: 'Stout\'s sub: an octave up under 40 Hz, rounder', clips: ['solo-bass'], before: { engine: 'main' } },
];
const RUNS = [
  ...CLIPS.map((c) => ({ ...c, opts: {} as Opts, ab: undefined as undefined | { fix: string; side: 'after' | 'before'; pair: string } })),
  ...AB.flatMap((f) => f.clips.map((id) => {
    const c = CLIPS.find((x) => x.id === id)!;
    return { ...c, id: `${id}-before-${f.fix}`, title: `${c.title}, without: ${f.title.toLowerCase()}`, opts: f.before, ab: { fix: f.fix, side: 'before' as const, pair: id } };
  })),
];
for (const f of AB) for (const id of f.clips) RUNS.find((r) => r.id === id)!.ab = { fix: f.fix, side: 'after', pair: `${id}-before-${f.fix}` };
report.fixes = AB.map(({ fix, title, clips }) => ({ fix, title, clips }));

for (const c of RUNS) {
  const parts = SONG.filter((p) => c.parts.includes(p.name));
  const t0 = performance.now();
  const { L, R, slotPeak, lowendOwner } = renderClip(parts, c.bars, c.opts);
  const ms = performance.now() - t0;
  writeFlac(c.id, L, R);
  const lu = loudness(L, R), cl = clipping(L, R), frames = bandFrames(L, R), sp = spectrum(frames), rg = regions(frames);
  if (c.id.startsWith('solo-')) stems[parts[0].name] = frames;
  const info = {
    title: c.title, ab: c.ab, file: c.id + '.mp3', lossless: c.id + '.flac', seconds: L.length / SR, renderSeconds: ms / 1000,
    lufs: lu.integrated, lufsShortMax: lu.shortMax, samplePeakDb: dBFS(cl.samplePeak), truePeakDb: dBFS(cl.truePeak),
    clippedSamples: cl.over, clippedPct: cl.overPct, longestClipRun: cl.longestOver, lowSideDb: lowSide(L, R),
    slopeDbPerOct: sp.slope, regionsPct: Object.fromEntries(REGIONS.map(([n], i) => [n, rg[i]])),
    thirdOctaves: Object.fromEntries(BANDS.map((f, i) => [Math.round(f), sp.bands[i]])),
    slotPeakDb: Object.fromEntries(parts.map((p, s) => [p.name, dBFS(slotPeak[s])])),
    lowendOwnerPct: lowendOwner,
  };
  (report.clips as Record<string, unknown>)[c.id] = info;
  lines.push(
    `${c.id.padEnd(20)} ${f1(lu.integrated).padStart(6)} LUFS  short max ${f1(lu.shortMax).padStart(6)}  true peak ${f1(dBFS(cl.truePeak)).padStart(6)} dBTP  ` +
      `clipped ${String(cl.over).padStart(7)} samples (${cl.overPct.toFixed(2)} %)  low side ${f1(info.lowSideDb)} dB  slope ${f1(sp.slope)} dB/oct  ` +
      `mud ${f1(rg[2])} % boxy ${f1(rg[3])} %  [${(ms / 1000).toFixed(1)} s]`,
  );
  console.log(lines.at(-1));
}

// who fights whom: the whole song, and the trio's bars (1–8)
const framesPerBar = (4 * 60 / BPM * SR) / 4096;
const songOverlap = overlap(stems).filter((o) => o.pct >= 10);
const trioStems = Object.fromEntries(['Drums', 'Bass', 'Guitar'].map((n) => [n, stems[n]]));
const trioOverlap = overlap(trioStems, 0, Math.floor(8 * framesPerBar)).filter((o) => o.pct >= 10);
report.overlap = { song: songOverlap, trio: trioOverlap };
lines.push('', 'Overlap, trio (bars 1–8), ≥ 10 % of the time:', ...trioOverlap.slice(0, 15).map((o) => `  ${o.a} × ${o.b}  ${o.region.padEnd(24)} ${o.pct.toFixed(0)} %`));
lines.push('', 'Overlap, whole song, ≥ 10 % of the time:', ...songOverlap.slice(0, 25).map((o) => `  ${o.a} × ${o.b}  ${o.region.padEnd(24)} ${o.pct.toFixed(0)} %`));
const song = (report.clips as Record<string, { slotPeakDb: Record<string, number> }>).song;
lines.push('', 'Peak per instrument in the song (after its fader, before the master):', ...Object.entries(song.slotPeakDb).map(([n, v]) => `  ${n.padEnd(8)} ${f1(v)} dBFS`));
writeFileSync(join(out, 'report.json'), JSON.stringify(report, null, 1));
writeFileSync(join(out, 'report.txt'), lines.join('\n') + '\n');
console.log(lines.slice(RUNS.length).join('\n'));

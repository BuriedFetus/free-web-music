// free-web-music engine: main-thread host. Plain ES module (no build step), used by the design
// kit directly and by @fwm/studio through a bundler.
//
//   const engine = await createEngine();
//   engine.add(0, 'basalt');
//   engine.noteOn(0, 48, 0.9); engine.setParam(0, 'cut', 0.6);
//   const stop = engine.subscribe(({ scope, devices }) => { ... });  // ~60×/s for the UI
//
// Parameters are addressed by id; ids, order and ranges come from devices/<id>.json.
// The worklet and WASM files are found next to this module (`new URL(..., import.meta.url)`,
// which Vite, webpack 5 and Rollup all understand), or under `base` if given.

export const KINDS = { basalt: 1, flint: 2, garnet: 3, opal: 4, quartz: 5, geode: 6, vabeer: 7, snap: 8, vitriol: 9, agate: 10 };
export const MOD_SOURCES = { lfo: 0, amp: 1, filt: 2, e1: 3, e2: 4, e3: 5, l1: 6, l2: 7, l3: 8 };
/** Mixer strip settings. level: 0..1 (0.8 = 0 dB), pan: -1..1, mute: 0/1, sendA / sendB: 0..1. */
export const MIX = { level: 0, pan: 1, mute: 2, sendA: 3, sendB: 4 };
/** Master effects: ids for the chain, and settings (values 0..1 unless noted). */
export const FX_IDS = { reverb: 0, delay: 1, lofi: 2, lowpass: 3 };
export const FX_PARAMS = {
  'reverb.on': 0, 'reverb.size': 1, 'reverb.predelay': 2 /* seconds 0..0.1 */, 'reverb.tone': 3, 'reverb.return': 4, 'reverb.style': 5 /* REVERB_STYLES */, 'reverb.shimmer': 6,
  'delay.on': 10, 'delay.time': 11 /* seconds 0.01..2 */, 'delay.feedback': 12, 'delay.tone': 13, 'delay.pingpong': 14, 'delay.return': 15, 'delay.style': 16 /* DELAY_STYLES */, 'delay.wobble': 17,
  'lofi.on': 20, 'lofi.wow': 21, 'lofi.flutter': 22, 'lofi.saturation': 23, 'lofi.age': 24, 'lofi.noise': 25, 'lofi.crackle': 26, 'lofi.mix': 27, 'lofi.vinyl': 28,
  'lowpass.on': 30, 'lowpass.cutoff': 31, 'lowpass.resonance': 32, 'lowpass.high': 33,
};
/** Effects added to an instrument's chain or to Master (fx/insert.rs): kinds, and each kind's settings. A chain has 8 cells. */
export const ADDED_KINDS = { sidechain: 1, lowpass: 2, lofi: 3, compressor: 4, reverb: 5, delay: 6, eq: 7, distortion: 8, chorus: 9, phaser: 10 };
export const ADDED_PARAMS = {
  // src: a slot, or slot + 16 × (pad + 1) for one drum pad, -1 none; threshold, amount in dB; attack, release in seconds
  sidechain: { on: 0, src: 1, threshold: 2, amount: 3, attack: 4, release: 5 },
  lowpass: { on: 0, cutoff: 1, resonance: 2, high: 3 },
  lofi: { on: 0, wow: 1, flutter: 2, saturation: 3, age: 4, noise: 5, crackle: 6, mix: 7, vinyl: 8 },
  // character: 0 Punch, 1 Smooth, 2 Glue; threshold, gain in dB; ratio 4 = 4:1; attack, release in seconds
  compressor: { on: 0, character: 1, threshold: 2, ratio: 3, attack: 4, release: 5, mix: 6, gain: 7 },
  // at most one of each in a chain; mix = dry/wet; predelay, time in seconds; style: its place in the list below
  reverb: { on: 0, size: 1, predelay: 2, tone: 3, mix: 4, style: 5, shimmer: 6 },
  delay: { on: 0, time: 1, feedback: 2, tone: 3, pingpong: 4, mix: 5, style: 6, wobble: 7 },
  // Hz, then dB, of its three points
  eq: { on: 0, lowHz: 1, midHz: 2, highHz: 3, low: 4, mid: 5, high: 6 },
  // style: its place in the lists below; rate in Hz
  distortion: { on: 0, style: 1, drive: 2, tone: 3, mix: 4 },
  chorus: { on: 0, style: 1, rate: 2, depth: 3, mix: 4 },
  phaser: { on: 0, style: 1, rate: 2, depth: 3, mix: 4, feedback: 5 },
};
/** The engine's numbers for the styles (fx/verb.rs, delay.rs, dist.rs, chorus.rs, phaser.rs). */
export const REVERB_STYLES = ['plate', 'room', 'hall', 'spring', 'shimmer'];
export const DELAY_STYLES = ['analog', 'digital', 'tape', 'reverse'];
export const DISTORTION_STYLES = ['warm', 'fuzz', 'hard', 'fold'];
export const CHORUS_STYLES = ['vintage', 'wide', 'drift'];
export const PHASER_STYLES = ['soft', 'deep', 'lush'];
/** Master's number where a slot is asked for (watchFx, tick.fx). */
export const MASTER_SLOT = 16;
/** Peak meter index of the master in `tick.meters` (L; R is the next one). */
export const MASTER_METER = 32;
/** Where `tick.meters` says what the clipper left of the loudest peak (1 = it did nothing); the limiter's is the next one. */
export const MASTER_REDUCTION = MASTER_METER + 2;

const DEFAULT_URLS = () => ({
  wasm: new URL('./fwm_engine.wasm', import.meta.url).href,
  worklet: new URL('./worklet.js', import.meta.url).href,
  basalt: new URL('./basalt.json', import.meta.url).href,
  flint: new URL('./flint.json', import.meta.url).href,
  garnet: new URL('./garnet.json', import.meta.url).href,
  opal: new URL('./opal.json', import.meta.url).href,
  quartz: new URL('./quartz.json', import.meta.url).href,
  geode: new URL('./geode.json', import.meta.url).href,
  vabeer: new URL('./vabeer.json', import.meta.url).href,
  snap: new URL('./snap.json', import.meta.url).href,
  vitriol: new URL('./vitriol.json', import.meta.url).href,
  agate: new URL('./agate.json', import.meta.url).href,
});

export async function createEngine({ base, context, manifests } = {}) {
  const ctx = context || new AudioContext({ latencyHint: 'interactive' });
  const urls = base
    ? Object.fromEntries(
        Object.entries({ wasm: 'fwm_engine.wasm', worklet: 'worklet.js', basalt: 'basalt.json', flint: 'flint.json', garnet: 'garnet.json', opal: 'opal.json', quartz: 'quartz.json', geode: 'geode.json', vabeer: 'vabeer.json', snap: 'snap.json', vitriol: 'vitriol.json', agate: 'agate.json' }).map(([k, f]) => [
          k,
          new URL(f, new URL(base, location.href)).href,
        ]),
      )
    : DEFAULT_URLS();
  const loadManifest = async (m) => (typeof m === 'object' ? m : (await fetch(m)).json());
  const [wasm, basalt, flint, garnet, opal, quartz, geode, vabeer, snap, vitriol, agate] = await Promise.all([
    fetch(urls.wasm).then((r) => {
      if (!r.ok) throw new Error('engine wasm: HTTP ' + r.status);
      return r.arrayBuffer();
    }),
    loadManifest(manifests?.basalt ?? urls.basalt),
    loadManifest(manifests?.flint ?? urls.flint),
    loadManifest(manifests?.garnet ?? urls.garnet),
    loadManifest(manifests?.opal ?? urls.opal),
    loadManifest(manifests?.quartz ?? urls.quartz),
    loadManifest(manifests?.geode ?? urls.geode),
    loadManifest(manifests?.vabeer ?? urls.vabeer),
    loadManifest(manifests?.snap ?? urls.snap),
    loadManifest(manifests?.vitriol ?? urls.vitriol),
    loadManifest(manifests?.agate ?? urls.agate),
  ]);
  const manifest = { basalt, flint, garnet, opal, quartz, geode, vabeer, snap, vitriol, agate };
  await ctx.audioWorklet.addModule(urls.worklet);
  const node = new AudioWorkletNode(ctx, 'fwm-engine', {
    numberOfInputs: 0,
    outputChannelCount: [2],
    processorOptions: { wasm },
  });
  node.connect(ctx.destination);

  const slots = new Map(); // slot → device id
  const listeners = new Set();
  // Page time (performance.now(), ms) ↔ audio time (context seconds), for the moment a sample is
  // HEARD: getOutputTimestamp includes the output latency, so two computers that start "at the same
  // page time" sound together. Median of recent readings, so one odd reading can't move it.
  const ks = [];
  let k = null;
  const sampleClock = () => {
    const ts = ctx.getOutputTimestamp?.();
    const v = ts && ts.performanceTime > 0 && ts.contextTime > 0
      ? ts.contextTime - ts.performanceTime / 1000
      : ctx.currentTime - performance.now() / 1000 - (ctx.baseLatency || 0) - (ctx.outputLatency || 0);
    ks.push(v);
    if (ks.length > 31) ks.shift();
    k = [...ks].sort((a, b) => a - b)[ks.length >> 1];
  };
  const ctxAt = (ms) => {
    if (k == null) sampleClock();
    return k + ms / 1000;
  };
  const ready = new Promise((res) => {
    node.port.onmessage = (e) => {
      const m = e.data;
      if (m.t === 'ready') res();
      else if (m.t === 'tick') {
        sampleClock();
        engine.last = m;
        engine.onTick?.(m);
        for (const fn of listeners) fn(m);
      } else if (m.t === 'cap') {
        capFn?.(m.l, m.r, !!m.end);
      } else if (m.t === 'sampleSet') {
        const w = sampleWait.get(m.slot);
        sampleWait.delete(m.slot);
        w?.(m.ok);
      } else if (m.t === 'routeRejected') console.warn('engine: route rejected', m);
    };
  });
  let fxWatch = null; // who asked last (watchFx)
  const ownWatch = []; // who is asking, the latest last (watchOwn)
  const send = (m) => node.port.postMessage(m);
  let capFn = null;
  const sampleWait = new Map();
  const index = (slot, id) => {
    const params = manifest[slots.get(slot)]?.params || [];
    const i = params.findIndex((p) => p.id === id);
    if (i < 0) throw new Error(`unknown param ${id}`);
    return i;
  };

  const engine = {
    context: ctx,
    node,
    manifest,
    last: null,
    onTick: null,
    subscribe(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    add(slot, deviceId) {
      slots.set(slot, deviceId);
      send({ t: 'add', slot, kind: KINDS[deviceId] });
    },
    remove(slot) {
      slots.delete(slot);
      send({ t: 'remove', slot });
    },
    noteOn(slot, note, vel = 0.8) {
      send({ t: 'on', slot, note, vel });
    },
    noteOff(slot, note) {
      send({ t: 'off', slot, note });
    },
    /** Other people's live keys and knob turns: at page time `at` (performance.now() ms), to the sample. */
    noteOnAt(slot, note, vel, at) {
      send({ t: 'at', at: ctxAt(at), m: { t: 'on', slot, note, vel } });
    },
    noteOffAt(slot, note, at) {
      send({ t: 'at', at: ctxAt(at), m: { t: 'off', slot, note } });
    },
    setParamAt(slot, id, value, at) {
      send({ t: 'at', at: ctxAt(at), m: { t: 'param', slot, i: index(slot, id), v: value } });
    },
    allOff(slot) {
      send({ t: 'allOff', slot });
    },
    /** value is normalised 0..1 (enums: the option index) */
    setParam(slot, id, value) {
      send({ t: 'param', slot, i: index(slot, id), v: value });
    },
    paramIndex: index,
    setRoute(slot, r, src, target, depth) {
      send({ t: 'route', slot, r, src: MOD_SOURCES[src], target: index(slot, target), depth });
    },
    clearRoute(slot, r) {
      send({ t: 'unroute', slot, r });
    },
    /** Main sequencer: play/stop (restarts from bar 1, from song row `row`), tempo, swing (0..0.6). */
    setTransport({ playing, bpm, swing, row }) {
      send({ t: 'transport', playing, bpm, swing, row });
    },
    /**
     * Shared transport: start so that song row `row` is `pos` steps in at page time `at`
     * (performance.now() ms; in the future = start exactly then, in the past = join mid-row).
     */
    playAt(row, pos, at) {
      send({ t: 'transport', playing: true, row, pos, at: ctxAt(at) });
    },
    /** While playing: move so that row `row` is `pos` steps in at page time `at` (drift correction). */
    seek(row, pos, at) {
      send({ t: 'seek', row, pos, at: ctxAt(at) });
    },
    /** Audio time (context seconds) heard at page time `ms`. */
    contextTime: ctxAt,
    /** Song row (id), position in it (steps) and the queued row, heard at page time `at`; null when stopped. */
    where(at) {
      const tr = engine.last?.transport;
      if (!tr || !tr.playing || tr.row == null) return null;
      const spm = (tr.bpm / 60) * 4 / 1000;
      return { row: tr.row, pos: tr.rowPos + (ctxAt(at) - tr.time) * 1000 * spm, next: tr.next ?? null, stepsPerMs: spm };
    },
    /** Mixer strip of a slot: e.g. setMix(0, { level: 0.8, pan: 0, mute: false }). Gains glide, no clicks. */
    setMix(slot, settings) {
      for (const k in settings) if (k in MIX) send({ t: 'mix', slot, p: MIX[k], v: Number(settings[k]) });
    },
    /** Master: setMaster({ level, glue, lowend }). glue: the clipper + true-peak limiter; lowend: the band's low end
     *  (kick ducks the rest, one bass owns the lows, mono under 120 Hz). Both on unless set false.
     *  Inside glue: clip / limit switch the two apart, drive = dB pushed into the clipper (0..12), ceiling = the loudest
     *  true peak the limiter lets out (-24..-1 dB). */
    setMaster(settings) {
      if (settings.level != null) send({ t: 'master', p: 0, v: settings.level });
      if (settings.glue != null) send({ t: 'master', p: 1, v: settings.glue ? 1 : 0 });
      if (settings.lowend != null) send({ t: 'master', p: 2, v: settings.lowend ? 1 : 0 });
      if (settings.clip != null) send({ t: 'master', p: 3, v: settings.clip ? 1 : 0 });
      if (settings.drive != null) send({ t: 'master', p: 4, v: settings.drive });
      if (settings.limit != null) send({ t: 'master', p: 5, v: settings.limit ? 1 : 0 });
      if (settings.ceiling != null) send({ t: 'master', p: 6, v: settings.ceiling });
    },
    /** Master effects settings, e.g. setFx({ 'reverb.size': 0.5, 'lofi.on': true }). Unknown keys are ignored. */
    setFx(settings) {
      for (const k in settings) if (k in FX_PARAMS) send({ t: 'fx', p: FX_PARAMS[k], v: Number(settings[k]) });
    },
    /** Master's chain, in order, e.g. setChain(['reverb', 'delay', 'lofi', 'lowpass']); left out = not in the chain.
     *  A number is an added effect: its cell (see addFx). */
    setChain(names) {
      send({ t: 'chain', ids: names.map((n) => (typeof n === 'number' ? 16 + n : FX_IDS[n])).filter((i) => i != null) });
    },
    /** Put an effect in a cell (0-7) of a slot's chain, or 'master'. It is off until set on, and heard once it is in the order. */
    addFx(slot, cell, kind) {
      send({ t: 'ins', slot: slot === 'master' ? MASTER_SLOT : slot, cell, kind: ADDED_KINDS[kind] ?? 0 });
    },
    setAdded(slot, cell, kind, settings) {
      const P = ADDED_PARAMS[kind] ?? {};
      for (const k in settings) if (k in P) send({ t: 'insp', slot: slot === 'master' ? MASTER_SLOT : slot, cell, p: P[k], v: Number(settings[k]) });
    },
    /** The order of a slot's chain: cells. */
    setInserts(slot, cells) {
      send({ t: 'insorder', slot, ids: cells });
    },
    /** The Effects panel's live pictures: ticks carry `fx` for this slot until the returned function is called (the latest caller wins). */
    watchFx(slot) {
      const me = (fxWatch = {});
      send({ t: 'watchfx', slot });
      return () => { if (fxWatch === me) send({ t: 'watchfx', slot: -1 }); };
    },
    /** An instrument's own sound, before its effects and fader, for the scope on its panel: ticks carry `own` for this slot
     *  until the returned function is called. The latest caller wins; when it stops, the one before it is back. */
    watchOwn(slot) {
      const me = { slot };
      const tell = () => send({ t: 'own', slot: ownWatch.at(-1)?.slot ?? -1 });
      ownWatch.push(me);
      tell();
      return () => {
        const i = ownWatch.indexOf(me);
        if (i < 0) return;
        ownWatch.splice(i, 1);
        tell();
      };
    },
    /** What the Scope panel watches: 'master', a slot number (after its fader), or null (off). Ticks then carry `probe`. */
    setProbe(src) {
      send({ t: 'probe', src: src === 'master' ? -1 : src == null ? -2 : src });
    },
    /** Song mode: one of a slot's patterns, {len, notes, auto: {paramId: (value|null)[]}}. */
    setPat(slot, id, { len, notes, auto = {}, lens }) {
      const byIndex = {};
      for (const k in auto) byIndex[index(slot, k)] = auto[k];
      send({ t: 'pat', slot, id, len, notes, auto: byIndex, lens });
    },
    deletePat(slot, id) {
      send({ t: 'patdel', slot, id });
    },
    /** Song mode: rows [{id, len, cells: {slot: patternId}}] and loop 'track' | 'song' (null = no song). */
    setSong(song) {
      send({ t: 'song', song });
    },
    /** Jump to song row `row` now (keeps the place in the bar while playing), or with `wait` when the playing row ends. */
    cue(row, wait = false) {
      send({ t: 'cue', row, wait });
    },
    /** Per-track sequencer settings: len 1..16, dir fwd|rev|pp|rnd, rate 0.5|1|2, own, mute. */
    setTrack(slot, settings) {
      send({ t: 'track', slot, ...settings });
    },
    /** Notes [{s,l,m,v}] (s, l in steps, may be fractional) and automation {paramId: (value|null)[16]}. */
    setPattern(slot, notes, auto = {}) {
      const byIndex = {};
      for (const id in auto) byIndex[index(slot, id)] = auto[id];
      send({ t: 'pattern', slot, notes, auto: byIndex });
    },
    /** Estimated transport position in steps right now (between ticks), or null when stopped. */
    position() {
      const tr = engine.last?.transport;
      if (!tr || !tr.playing) return null;
      return tr.pos + (ctx.currentTime - tr.time) * (tr.bpm / 60) * 4;
    },
    /** Song row playing now and the estimated position inside it (steps), or null when stopped. */
    rowPosition() {
      const tr = engine.last?.transport;
      if (!tr || !tr.playing || tr.row == null) return null;
      return { row: tr.row, pos: tr.rowPos + (ctx.currentTime - tr.time) * (tr.bpm / 60) * 4 };
    },
    /** Geode: load a tape (Float32Arrays at this context's sample rate; `r` optional). Resolves false if it didn't fit. */
    setSample(slot, l, r) {
      return new Promise((res) => {
        sampleWait.get(slot)?.(false);
        sampleWait.set(slot, res);
        send({ t: 'sample', slot, l, r });
      });
    },
    /** Agate: one cycle (a Float32Array of 1024 points, -1..1) for a layer of wavetable `table` (0 A, 1 B). Fades in, no click. */
    setWave(slot, table, layer, wave) {
      send({ t: 'wave', slot, table, layer, w: wave });
    },
    /** Agate: how many layers a wavetable has. */
    setLayers(slot, table, n) {
      send({ t: 'layers', slot, table, n });
    },
    /** A device action that is not a param (Geode: 1 play the tape (value 1) / stop (0), 2 seek, 3 clear the tape). */
    command(slot, cmd, value = 0) {
      send({ t: 'cmd', slot, c: cmd, v: value });
    },
    /**
     * Recording tap: stream a slot's sound (after its fader) to `fn(l, r, end)` in pieces of ~2048 frames.
     * One at a time; returns stop(), after which the last piece arrives with end = true.
     */
    capture(slot, fn) {
      capFn = fn;
      send({ t: 'capture', slot });
      return () => send({ t: 'capture', slot: -1 });
    },
    resume() {
      return ctx.resume();
    },
    suspend() {
      return ctx.suspend();
    },
    latency() {
      return { base: ctx.baseLatency || 0, output: ctx.outputLatency || 0 };
    },
  };
  // An OfflineAudioContext only starts the worklet when rendering starts, so don't wait there.
  if (typeof OfflineAudioContext === 'undefined' || !(ctx instanceof OfflineAudioContext)) await ready;
  return engine;
}

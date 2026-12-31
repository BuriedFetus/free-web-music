export type DeviceId = 'basalt' | 'flint' | 'garnet' | 'opal' | 'quartz' | 'geode' | 'vabeer' | 'snap' | 'vitriol' | 'agate';
/** lfo / amp / filt: the classic three; e1–e3 / l1–l3: VA_BEER's boxes (three envelopes, three LFOs). */
export type ModSourceId = 'lfo' | 'amp' | 'filt' | 'e1' | 'e2' | 'e3' | 'l1' | 'l2' | 'l3';

export interface ParamSpec {
  id: string;
  label: string;
  section: string;
  type: 'float' | 'enum';
  default: number;
  options?: string[];
  unit?: string;
  map?: 'lin' | 'exp' | 'exp0' | 'sq' | 'sq0';
  min?: number;
  max?: number;
  mod?: boolean;
}

export interface ModSourceSpec {
  id: ModSourceId;
  label: string;
  bipolar: boolean;
  noTargets: string[];
}

export interface DeviceManifest {
  id: DeviceId;
  name: string;
  kind: 'instrument' | 'sequencer' | 'effect' | 'recorder';
  version: number;
  voices: string;
  description: string;
  params: ParamSpec[];
  modSources: ModSourceSpec[];
  /** Instruments with drawn waves (Agate): each wavetable's layers, as @fwm/studio's model/waves.ts writes them. */
  waves?: Record<string, string[]>;
}

export interface EngineTick {
  t: 'tick';
  /** Last 2048 output samples (the master, everything together), oldest first. */
  scope: Float32Array;
  /** Per slot: modulated param values (manifest order) and mod source values [lfo, amp, filt]. */
  /** viz: a device's numbers for its panel's pictures (Geode: see devices/geode.json notes.viz). */
  devices: Record<number, { eff: Float32Array; mods: [number, number, number]; step: number; viz?: Float32Array }>;
  /** row: id of the song row playing (song mode), rowPos: steps since that row started. */
  /** Peak |sample| since the last tick: [slot0 L, slot0 R, slot1 L, …, master L (index 32), master R, clipper, limiter (MASTER_REDUCTION)]. */
  meters: Float32Array;
  /** Per step of a slot's chain since the last tick: [the level its sidechain or compressor heard, its lowest gain]; only while watched (watchFx). */
  fx?: { slot: number; seen: Float32Array };
  /** One instrument's own sound (see watchOwn), 2048 samples, oldest first; only while watched. */
  own?: { slot: number; wave: Float32Array };
  /** The Scope panel's source (see setProbe), oldest → newest, 4096 samples; only while a probe is set. */
  probe?: Float32Array;
  transport: { playing: boolean; pos: number; bpm: number; time: number; row: string | null; rowPos: number; next?: string | null };
}

export type Direction = 'fwd' | 'rev' | 'pp' | 'rnd';
export interface TrackSettings {
  len: number;
  dir: Direction;
  rate: number;
  own: boolean;
  mute: boolean;
  /** Drum machines: muted / soloed pads as bit masks (bit i = pad i = note 36 + i). */
  pmute: number;
  psolo: number;
}
export interface SeqNote {
  s: number;
  l: number;
  m: number;
  v: number;
  /** Accent: the hit is sent as note + 12 (Flint plays it louder). */
  a?: number;
  /** Roll: 2–4 quick hits spread over the note's length. */
  r?: number;
}

/** The song as the engine plays it: rows of {slot: patternId}; a row lasts `len` steps. */
export interface SongPlan {
  rows: { id: string; len: number; cells: Record<number, string> }[];
  loop: 'track' | 'song';
}

export interface Engine {
  context: BaseAudioContext;
  node: AudioWorkletNode;
  manifest: Record<DeviceId, DeviceManifest>;
  last: EngineTick | null;
  onTick: ((m: EngineTick) => void) | null;
  subscribe(fn: (m: EngineTick) => void): () => void;
  add(slot: number, device: DeviceId): void;
  remove(slot: number): void;
  noteOn(slot: number, note: number, velocity?: number): void;
  noteOff(slot: number, note: number): void;
  /** At page time `at` (performance.now() ms), to the sample: other people's live keys and knob turns. */
  noteOnAt(slot: number, note: number, velocity: number, at: number): void;
  noteOffAt(slot: number, note: number, at: number): void;
  setParamAt(slot: number, id: string, value: number, at: number): void;
  allOff(slot: number): void;
  /** Mixer strip: level 0..1 (0.8 = 0 dB), pan -1..1, mute, sendA / sendB 0..1. Gains glide. */
  setMix(slot: number, settings: Partial<{ level: number; pan: number; mute: boolean | number; sendA: number; sendB: number }>): void;
  setMaster(settings: { level?: number; glue?: boolean; lowend?: boolean; clip?: boolean; drive?: number; limit?: boolean; ceiling?: number }): void;
  /** Master effects settings ('reverb.size', 'delay.time' in seconds, 'lofi.on'…, see FX_PARAMS). */
  setFx(settings: Partial<Record<FxParam, number | boolean>>): void;
  /** Chain order; effects left out are not in the chain. */
  setChain(names: (FxId | number)[]): void;
  /** Effects added to a slot's chain or Master: a kind in one of 8 cells, its settings (real units, see ADDED_PARAMS), the order. */
  addFx(slot: number | 'master', cell: number, kind: AddedKind): void;
  setAdded(slot: number | 'master', cell: number, kind: AddedKind, settings: Record<string, number>): void;
  setInserts(slot: number, cells: number[]): void;
  watchFx(slot: number): () => void;
  /** An instrument's own sound, before its effects and fader: ticks carry `own` until the returned function is called. */
  watchOwn(slot: number): () => void;
  /** Scope panel source: 'master', a slot (after its fader), or null = off. */
  setProbe(src: 'master' | number | null): void;
  setParam(slot: number, id: string, value: number): void;
  paramIndex(slot: number, id: string): number;
  setRoute(slot: number, route: number, src: ModSourceId, target: string, depth: number): void;
  clearRoute(slot: number, route: number): void;
  setTransport(t: { playing?: boolean; bpm?: number; swing?: number; row?: number }): void;
  /** `lens`: drum patterns, one length per pad row (pad i = note 36 + i); rows loop on their own. */
  setPat(slot: number, id: string, pattern: { len: number; notes: SeqNote[]; auto?: Record<string, (number | null)[]>; lens?: number[] }): void;
  deletePat(slot: number, id: string): void;
  setSong(song: SongPlan | null): void;
  cue(row: number, wait?: boolean): void;
  rowPosition(): { row: string; pos: number } | null;
  /** Shared transport: start so that song row `row` (index) is `pos` steps in at page time `at` (performance.now() ms). */
  playAt(row: number, pos: number, at: number): void;
  /** While playing: move so that row `row` (index) is `pos` steps in at page time `at`. */
  seek(row: number, pos: number, at: number): void;
  /** Audio time (context seconds) heard at page time `ms`. */
  contextTime(ms: number): number;
  /** Row (id), position in it (steps) and queued row, heard at page time `at`; null when stopped. */
  where(at: number): { row: string; pos: number; next: string | null; stepsPerMs: number } | null;
  setTrack(slot: number, settings: Partial<TrackSettings>): void;
  setPattern(slot: number, notes: SeqNote[], auto?: Record<string, (number | null)[]>): void;
  position(): number | null;
  /** Geode: load a tape (at this context's sample rate; `r` optional). Resolves false if it did not fit. */
  setSample(slot: number, l: Float32Array, r?: Float32Array | null): Promise<boolean>;
  /** Agate: one cycle (1024 points, -1..1) for a layer of wavetable `table` (0 A, 1 B); it fades in. And how many layers there are. */
  setWave(slot: number, table: number, layer: number, wave: Float32Array): void;
  setLayers(slot: number, table: number, n: number): void;
  /** A device action that is not a param (Geode: 1 play the tape (value 1) / stop, 2 seek, 3 clear the tape). */
  command(slot: number, cmd: number, value?: number): void;
  /** Recording tap: a slot's sound after its fader, in pieces; returns stop() (the last piece has end = true). */
  capture(slot: number, fn: (l: Float32Array, r: Float32Array, end: boolean) => void): () => void;
  resume(): Promise<void>;
  suspend(): Promise<void>;
  latency(): { base: number; output: number };
}

export const KINDS: Record<DeviceId, number>;
export const MOD_SOURCES: Record<ModSourceId, number>;
export type FxId = 'reverb' | 'delay' | 'lofi' | 'lowpass';
export type FxParam =
  | 'reverb.on' | 'reverb.size' | 'reverb.predelay' | 'reverb.tone' | 'reverb.return' | 'reverb.style' | 'reverb.shimmer'
  | 'delay.on' | 'delay.time' | 'delay.feedback' | 'delay.tone' | 'delay.pingpong' | 'delay.return' | 'delay.style' | 'delay.wobble'
  | 'lofi.on' | 'lofi.wow' | 'lofi.flutter' | 'lofi.saturation' | 'lofi.age' | 'lofi.noise' | 'lofi.crackle' | 'lofi.mix' | 'lofi.vinyl'
  | 'lowpass.on' | 'lowpass.cutoff' | 'lowpass.resonance' | 'lowpass.high';
export type AddedKind = 'sidechain' | 'lowpass' | 'lofi' | 'compressor' | 'reverb' | 'delay' | 'eq' | 'distortion' | 'chorus' | 'phaser';
export const ADDED_KINDS: Record<AddedKind, number>;
export const ADDED_PARAMS: Record<AddedKind, Record<string, number>>;
export const REVERB_STYLES: ('plate' | 'room' | 'hall' | 'spring' | 'shimmer')[];
export const DELAY_STYLES: ('analog' | 'digital' | 'tape' | 'reverse')[];
export const DISTORTION_STYLES: ('warm' | 'fuzz' | 'hard' | 'fold')[];
export const CHORUS_STYLES: ('vintage' | 'wide' | 'drift')[];
export const PHASER_STYLES: ('soft' | 'deep' | 'lush')[];
export const FX_IDS: Record<FxId, number>;
export const FX_PARAMS: Record<FxParam, number>;
export const MIX: Record<'level' | 'pan' | 'mute' | 'sendA' | 'sendB', number>;
export const MASTER_METER: number;
/** `tick.meters`: what the clipper left of the loudest peak (1 = nothing done); the limiter's is the next one. */
export const MASTER_REDUCTION: number;
export const MASTER_SLOT: number;

export function createEngine(options?: {
  /** Folder holding fwm_engine.wasm, worklet.js, basalt.json, flint.json, garnet.json, opal.json, quartz.json, geode.json. Default: next to this module. */
  base?: string;
  context?: BaseAudioContext;
  /** Manifests as objects or URLs. */
  manifests?: Partial<Record<DeviceId, DeviceManifest | string>>;
}): Promise<Engine>;

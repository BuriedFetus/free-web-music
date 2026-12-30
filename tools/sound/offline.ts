// The engine offline: the same wasm the studio's AudioWorklet runs, driven the same way (events to the sample
// inside 128-frame blocks, fwm_tempo every block), but as fast as the computer can go and with nothing lost.
import { readFileSync } from 'node:fs';
import { decodeWave, type Waves } from '../../packages/studio/src/model/waves';
import { FX_PARAMS, KINDS, MIX } from '../../packages/engine/web/engine.js';

export const BLOCK = 128;

type X = Record<string, (...a: number[]) => number> & { memory: WebAssembly.Memory };

export interface Ev {
  /** Frame of the whole render. */
  at: number;
  slot: number;
  kind: 'on' | 'off' | 'param';
  a: number;
  b: number;
}

export class Offline {
  readonly x: X;
  readonly sr: number;
  private evs: Ev[] = [];
  constructor(wasmPath: string, sr = 48000) {
    this.sr = sr;
    this.x = new WebAssembly.Instance(new WebAssembly.Module(readFileSync(wasmPath)), {}).exports as unknown as X;
    this.x.fwm_init(sr);
  }
  add(slot: number, device: keyof typeof KINDS) {
    if (this.x.fwm_add_device(slot, KINDS[device]) !== 1) throw new Error(`add ${device} at ${slot} failed`);
  }
  /** A param by its index in the manifest, value as the studio stores it (0..1, choices as their index). */
  param(slot: number, index: number, v: number) {
    this.x.fwm_param(slot, 0, index, v);
  }
  route(slot: number, i: number, src: number, target: number, depth: number) {
    this.x.fwm_set_route(slot, i, src, target, depth);
  }
  mix(slot: number, s: Partial<Record<keyof typeof MIX, number>>) {
    for (const [k, v] of Object.entries(s)) this.x.fwm_mix(slot, MIX[k as keyof typeof MIX], v as number);
  }
  /** Which slot owns the low end now (-1: none). */
  lowendOwner(): number {
    return this.x.fwm_lowend_owner();
  }
  /** A master setting: 0 level (0.8 = 0 dB), 1 the clipper + limiter (1 on, the default; 0 off). */
  master(param: number, v: number) {
    this.x.fwm_master(param, v);
  }
  fx(settings: Record<string, number>) {
    for (const [k, v] of Object.entries(settings)) if (k in FX_PARAMS) this.x.fwm_fx(FX_PARAMS[k as keyof typeof FX_PARAMS], v);
  }
  chain(ids: number[]) {
    // two 32-bit words, one byte per effect (255 = none), as the worklet's packed()
    const v = new DataView(Uint8Array.from({ length: 8 }, (_, i) => ids[i] ?? 255).buffer);
    this.x.fwm_fx_chain(v.getUint32(0, true), v.getUint32(4, true));
  }
  /** Agate: its drawn waves, as the worklet's `wave` and `layers` do it. */
  waves(slot: number, w?: Waves) {
    Object.values(w ?? {}).forEach((layers, table) => {
      layers.forEach((text, i) => {
        new Float32Array(this.x.memory.buffer, this.x.fwm_wave_ptr(), this.x.fwm_wave_len()).set(decodeWave(text));
        this.x.fwm_wave_set(slot, table, i);
      });
      this.x.fwm_wave_layers(slot, table, layers.length);
    });
  }
  /** Geode: a tape, as the worklet's `sample` does it. */
  sample(slot: number, l: Float32Array, r?: Float32Array) {
    const chans = r && r.length === l.length ? 2 : 1;
    const ptr = this.x.fwm_sample_alloc(slot, l.length, chans);
    if (!ptr) throw new Error('tape did not fit');
    const mem = new Float32Array(this.x.memory.buffer, ptr, l.length * chans);
    mem.set(l, 0);
    if (chans === 2) mem.set(r!, l.length);
    this.x.fwm_sample_set(slot, l.length, chans);
  }
  push(e: Ev) {
    this.evs.push(e);
  }
  /**
   * Render `frames` frames. `bpm` drives fwm_tempo (the song position in 16th steps, as the worklet's clock).
   * `onBlock` sees each block's output and the slot meters (peak per slot after its fader, then the master).
   */
  render(frames: number, bpm: number, onBlock?: (l: Float32Array, r: Float32Array, meters: Float32Array) => void) {
    const L = new Float32Array(frames), R = new Float32Array(frames);
    const evs = [...this.evs].sort((p, q) => p.at - q.at);
    let k = 0;
    const stepsPerFrame = bpm / 60 / this.sr * 4;
    for (let pos = 0; pos < frames; pos += BLOCK) {
      const n = Math.min(BLOCK, frames - pos);
      while (k < evs.length && evs[k].at < pos + n) {
        const e = evs[k++];
        const f = Math.max(0, e.at - pos);
        if (e.kind === 'on') this.x.fwm_note_on(e.slot, f, e.a, e.b);
        else if (e.kind === 'off') this.x.fwm_note_off(e.slot, f, e.a);
        else this.x.fwm_param(e.slot, f, e.a, e.b);
      }
      this.x.fwm_tempo(bpm, pos * stepsPerFrame, 1);
      this.x.fwm_render(n);
      const ol = new Float32Array(this.x.memory.buffer, this.x.fwm_out_l(), n);
      const or = new Float32Array(this.x.memory.buffer, this.x.fwm_out_r(), n);
      L.set(ol, pos);
      R.set(or, pos);
      if (onBlock) onBlock(ol, or, new Float32Array(this.x.memory.buffer, this.x.fwm_meters(), this.x.fwm_meters_len()));
    }
    return { L, R };
  }
}

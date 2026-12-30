// Normalised (0..1) parameter values ↔ physical values and display text, driven by the manifest.
// Must match the Rust mappings in packages/engine/src/devices/*.rs (see "map" in the manifest).
import type { ParamSpec } from '@fwm/engine';

export function toPhysical(spec: ParamSpec, v: number): number {
  const lo = spec.min ?? 0;
  const hi = spec.max ?? 1;
  switch (spec.map) {
    case 'exp':
      return lo * Math.pow(hi / lo, v);
    case 'exp0':
      return v <= 0 ? 0 : lo * Math.pow(hi / lo, v);
    case 'sq':
      return lo + v * v * (hi - lo);
    case 'sq0':
      return v <= 0 ? 0 : lo + v * v * (hi - lo);
    default:
      return lo + v * (hi - lo);
  }
}

/** The inverse of `toPhysical`: a physical value (seconds, Hz, the option index) → the stored 0..1 value. */
export function toNormal(spec: ParamSpec, x: number): number {
  if (spec.type === 'enum') return Math.max(0, Math.min((spec.options?.length ?? 1) - 1, Math.round(x)));
  const lo = spec.min ?? 0;
  const hi = spec.max ?? 1;
  const c = (v: number) => (Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : 0);
  switch (spec.map) {
    case 'exp':
      return c(Math.log(x / lo) / Math.log(hi / lo));
    case 'exp0':
      return x <= 0 ? 0 : c(Math.log(x / lo) / Math.log(hi / lo));
    case 'sq':
    case 'sq0':
      return x <= lo && spec.map === 'sq0' ? 0 : c(Math.sqrt(Math.max(0, (x - lo) / (hi - lo))));
    default:
      return c((x - lo) / (hi - lo));
  }
}

export function formatParam(spec: ParamSpec, v: number): string {
  if (spec.type === 'enum') return spec.options?.[Math.round(v)] ?? String(v);
  const x = toPhysical(spec, v);
  switch (spec.unit) {
    case 'st': {
      const s = Math.round(x);
      return (s > 0 ? '+' : '') + s;
    }
    case 'ct': {
      const c = Math.round(x);
      return (c > 0 ? '+' : '') + c + ' ct';
    }
    case '%':
      return Math.round(x) + '%';
    case 'Hz':
      if (x < 10) return x.toFixed(2) + 'Hz';
      return x < 1000 ? Math.round(x) + 'Hz' : (x / 1000).toFixed(1) + 'k';
    case 's':
      if (x < 0.0995) return (x * 1000).toFixed(x < 0.00995 ? 1 : 0) + ' ms';
      return x < 60 ? x.toFixed(1) + ' s' : `${Math.floor(Math.round(x) / 60)} min ${Math.round(x) % 60} s`;
    case 'lphp': // one knob, two filters: left low-pass, middle off (as the engine's dead zone), right high-pass
      if (Math.abs(v - 0.5) < 0.02) return 'Off';
      return (x < 0 ? 'LP ' : 'HP ') + Math.round(Math.abs(x));
    case 'dB':
      return (x > 0 ? '+' : '') + x.toFixed(0) + ' dB';
    case 'ms':
      if ((spec.map === 'exp0' || spec.map === 'sq0') && v <= 0) return 'Off';
      if (x < 10) return x.toFixed(1) + 'ms';
      return x < 1000 ? Math.round(x) + 'ms' : (x / 1000).toFixed(1) + 's';
    default:
      return spec.max === 100 ? Math.round(x) + '%' : x.toFixed(2);
  }
}

/** Note lengths of a synced time, short to long: [name, beats] (the engine's SYNC_BEATS, dsp/song_lfo.rs). */
export const SYNC_LENGTHS: [string, number][] = [['1/64', 1 / 16], ['1/32', 1 / 8], ['1/16', 1 / 4], ['1/8', 1 / 2], ['1/4', 1], ['1/2', 2], ['1 bar', 4], ['2 bars', 8], ['4 bars', 16], ['8 bars', 32], ['16 bars', 64]];
/** The note length a synced time's stored value (0..1) means. */
export const syncName = (v: number) => SYNC_LENGTHS[Math.round(Math.max(0, Math.min(1, v)) * (SYNC_LENGTHS.length - 1))][0];

// Has this instrument's sound changed since its preset was loaded? One answer for every instrument, so the core
// can ask it (the swap asks "save it first?") without knowing how each instrument draws its "edited" mark.
import type { DeviceStore } from '../model/deviceStore';
import { defaults } from '../model/deviceStore';
import { cleanWaves, sameWaves, type Waves } from '../model/waves';
import type { PresetCache } from '../model/myPresets';
import { deviceEntry } from './registry';

/** The saved preset ("mine") each store loaded last: PresetBar records it, a factory preset clears it. */
interface Base {
  name: string;
  params: Record<string, number>;
  waves?: Waves;
}
const mine = new WeakMap<DeviceStore, Base>();
export function noteMineLoaded(store: DeviceStore, p: Base | null) {
  if (p) mine.set(store, p);
  else mine.delete(store);
}

/** The preset the sound started from (name and params), or null when it has none. */
function baseOf(store: DeviceStore, device: string): Base | null {
  const m = mine.get(store);
  if (m) return m;
  const p = deviceEntry(device)?.presets?.[store.getState().preset];
  return p ? { name: p.name, params: { ...defaults(store.manifest), ...p.params }, waves: cleanWaves(store.manifest.waves, p.waves) } : null;
}

/** The loaded preset's name (for "save it as…"), or null. */
export function presetName(store: DeviceStore, device: string): string | null {
  return baseOf(store, device)?.name ?? null;
}

/** True when a knob differs from the preset it was loaded from. Params the presets never change (Geode's
 *  Mica, the tape trim: the registry's `presetKeep`) don't count. */
export function soundEdited(store: DeviceStore, device: string): boolean {
  const base = baseOf(store, device);
  if (!base) return false;
  const keep = new Set(deviceEntry(device)?.presetKeep ?? []);
  const now = store.getState().params;
  if (base.waves && !sameWaves(base.waves, store.getState().waves)) return true;
  return Object.entries(base.params).some(([id, v]) => !keep.has(id) && Math.abs((now[id] ?? 0) - v) > 1e-6);
}

/** Keep the sound as one of this person's presets (what PresetBar's 💾 does), without the `presetKeep` params. */
export async function saveSound(cache: PresetCache, store: DeviceStore, device: string, name: string) {
  const keep = new Set(deviceEntry(device)?.presetKeep ?? []);
  const s = store.getState();
  const params = Object.fromEntries(Object.entries(s.params).filter(([k]) => !keep.has(k)));
  return cache.save(device, { name: name.trim().slice(0, 32) || 'My sound', params, routes: [...s.routes], ...(s.waves ? { waves: s.waves } : {}) });
}

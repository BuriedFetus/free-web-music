// The studio's instruments and the names of their factory presets, in Program Change order (bundled by build.mjs).
import { LIBRARY } from '../../packages/studio/src/devices/registry';
const all = LIBRARY.filter((d) => d.available);
export const available = all.map((d) => d.id);
export const presets: Record<string, string[]> = Object.fromEntries(all.map((d) => [d.id, (d.presets ?? []).map((p) => p.name)]));

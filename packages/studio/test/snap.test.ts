import { describe, expect, it } from 'vitest';
import { canRoute } from '../src/model/deviceStore';
import { LIBRARY, SNAP_PRESETS } from '../src';
import { vines, vinesOf } from '../src/devices/snap/presets';

describe('SNAP', () => {
  const params = LIBRARY.find((d) => d.id === 'snap')!.manifest!.params;
  it('every preset names real params, in range', () => {
    expect(new Set(SNAP_PRESETS.map((p) => p.name)).size).toBe(SNAP_PRESETS.length);
    for (const p of SNAP_PRESETS)
      for (const [id, v] of Object.entries(p.params)) {
        const s = params.find((q) => q.id === id);
        expect(s, `${p.name}: ${id}`).toBeTruthy();
        const top = s!.type === 'enum' ? s!.options!.length - 1 : 1;
        expect(v >= 0 && v <= top && (s!.type !== 'enum' || Number.isInteger(v)), `${p.name}: ${id} ${v}`).toBe(true);
      }
  });
  it('every preset link is one the engine takes', () => {
    const m = LIBRARY.find((d) => d.id === 'snap')!.manifest!;
    const links = SNAP_PRESETS.flatMap((p) => p.routes);
    expect(links.length).toBeGreaterThan(3);
    for (const r of links) expect(canRoute(m, r.src, r.target), `${r.src} → ${r.target}`).toBe(true);
  });
  it('the vines read back the length they set', () => {
    for (let x = 0; x <= 1; x += 0.05) expect(vinesOf(vines(x).dec)).toBeCloseTo(x, 3);
  });
});

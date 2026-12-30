// Agate: two wavetables you draw (docs/AGATE.md). The face is one drawn screen (./scene.ts); this component gives it the
// values, the waves and the links, takes its drags, and draws the DOM parts: the tiles a ⋯ opens and the options (contract
// P5): sounds and keys. The waves are song data (model/waves.ts), so a line someone draws reaches everyone and Undo has it.
import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { Shell, ShellPresetIcon } from '../Shell';
import { PanelKeys } from '../PanelKeys';
import { useEngine } from '../../engine/EngineProvider';
import { useDeviceState, useDeviceSync } from '../../engine/useDeviceSync';
import { useDeviceTokens } from '../../theme/Theme';
import type { DeviceProps } from '../basalt/Basalt';
import { defaultsOf } from '../garnet/Garnet';
import { useViewSetting } from '../viewSetting';
import { canRoute } from '../../model/deviceStore';
import { formatParam, syncName } from '../../model/params';
import { cleanWaves, decodeWave, sameWaves, SHAPES } from '../../model/waves';
import { useClearOfBadge } from '../../primitives/useClearOfBadge';
import { useBeside } from '../../primitives/useBeside';
import { showRegionTip } from '../../studio/Tips';
import { createFace, H, STRIP, W, type Face, type FaceIO, type Menu, type Src } from './scene';
import { at, clamp, curve, TAU, warp } from './shape';
import { AGATE_PRESETS } from './presets';

const TABLE = ['A', 'B'] as const;
/** A choice as a small picture: a line of `f` over 0..1 (-1..1). */
const Pic = ({ f }: { f(p: number): number }) => (
  <svg viewBox="0 0 48 24" aria-hidden="true"><path d={Array.from({ length: 73 }, (_, i) => `${i ? 'L' : 'M'}${((i / 72) * 48).toFixed(1)} ${(12 - clamp(f((i / 72) * 0.9999), -1.1, 1.1) * 10).toFixed(1)}`).join('')} /></svg>
);

export function Agate({ store, host, slot, user = { name: 'You', color: 'var(--fwm-me)' } }: DeviceProps) {
  const { engine, status, start } = useEngine();
  const tokens = useDeviceTokens('agate');
  const state = useDeviceState(store);
  useDeviceSync(host ? null : engine, store, slot, 'agate');
  const live = status === 'on' && !host?.preview ? engine : null;
  const m = store.manifest;

  const presetIx = state.preset % AGATE_PRESETS.length;
  const links = (rs: readonly { src: string; target: string; depth: number }[]) => rs.map((r) => r.src + r.target + r.depth.toFixed(3)).sort().join();
  const factory = AGATE_PRESETS[presetIx];
  const edited = links(state.routes) !== links(factory.routes) || !sameWaves(state.waves, cleanWaves(m.waves, factory.waves))
    || Object.entries({ ...defaultsOf(store), ...factory.params }).some(([id, v]) => Math.abs((state.params[id] ?? 0) - v) > 1e-6);
  const loadPreset = (i: number) => {
    const n = (i + AGATE_PRESETS.length) % AGATE_PRESETS.length;
    store.load(AGATE_PRESETS[n], n);
  };
  const set = (id: string, v: number) => {
    store.setParam(id, v);
    host?.paramChanged?.(id, v);
  };

  const wrap = useRef<HTMLDivElement>(null);
  const cv = useRef<HTMLCanvasElement>(null);
  const face = useRef<Face | null>(null);
  const [pop, setPop] = useState<{ menu: Menu; at: { x: number; y: number } } | null>(null);
  const [keys, setKeys] = useViewSetting('agate.keys', (v) => v === true);
  const now = useRef({ live, slot, host, status, set, start });
  now.current = { live, slot, host, status, set, start };
  useEffect(() => {
    const el = cv.current;
    if (!el) return;
    const spec = Object.fromEntries(m.params.map((p, i) => [p.id, { p, i }]));
    const base = (id: string) => store.getState().params[id] ?? spec[id].p.default;
    const dev = () => now.current.live?.last?.devices[now.current.slot];
    const io: FaceIO = {
      root: () => wrap.current ?? el,
      base,
      live: (id) => {
        const e = dev()?.eff;
        return e && e.length === m.params.length ? e[spec[id].i] : base(id);
      },
      text: (id) => {
        const v = base(id);
        if (/^m[ADR]$/.test(id) && base('my') > 0.5) return syncName(v);
        if (/^l\dr$/.test(id)) { const hz = 0.005 * 4000 ** v; return hz < 0.1 ? `${Math.round(1 / hz)} s` : `${hz.toFixed(hz < 1 ? 2 : 1)} Hz`; }
        return formatParam(spec[id].p, v);
      },
      set: (id, v) => now.current.set(id, v),
      touch: (id) => now.current.host?.touch(id),
      last: (id) => (spec[id].p.options?.length ?? 1) - 1,
      initial: (id) => AGATE_PRESETS[store.getState().preset % AGATE_PRESETS.length].params[id] ?? spec[id].p.default,
      layers: (o) => store.getState().waves?.[TABLE[o]] ?? ['Sine'],
      setWave: (o, i, w) => store.setWave(TABLE[o], i, w),
      setLayers: (o, w) => store.setLayers(TABLE[o], w),
      hearWave: (o, i, w) => now.current.live?.setWave(now.current.slot, o, i, w),
      links: () => store.getState().routes.map((r) => ({ src: r.src as Src, id: r.target, depth: r.depth })),
      canLink: (src, id) => canRoute(m, src, id),
      link: (src, target) => store.addRoute({ src, target, depth: 0.35 }),
      setDepth: (i, d) => store.setRouteDepth(i, d),
      unlink: (i) => store.removeRoute(i),
      name: (id) => spec[id].p.label,
      open: (menu, p) => setPop(menu && { menu, at: p }),
      viz: () => dev()?.viz ?? null,
      wake: () => {
        const s = now.current.status;
        if (s !== 'on' && s !== 'loading') void now.current.start();
      },
      calm: () => !!now.current.host?.preview,
      tip: (t) => {
        if (!t) return showRegionTip(null);
        const r = el.getBoundingClientRect(), k = r.width / W; // where on screen, for the tooltip only
        showRegionTip({ title: t.title, more: t.more, rect: { left: r.left + t.box.x * k, top: r.top + t.box.y * k, width: t.box.w * k, height: t.box.h * k } });
      },
    };
    const f = (face.current = createFace(el, io));
    (el as HTMLCanvasElement & { fwmFace?: Face }).fwmFace = f; // tests find the things through it
    return () => {
      f.destroy();
      showRegionTip(null);
    };
  }, [m, store]);

  const room = useRef<HTMLDivElement>(null);
  const clear = useClearOfBadge(room, W / H, STRIP / W);
  const beside = useBeside({ at: pop?.at ?? null, scene: wrap, canvas: cv, width: W, close: () => setPop(null), sized: pop?.menu.what });
  const o = pop?.menu.o ?? 0, n = o + 1;
  const val = (id: string) => state.params[id] ?? m.params.find((p) => p.id === id)!.default;
  const options = (id: string) => m.params.find((p) => p.id === id)!.options ?? [];
  const tiles: { name: string; on?: boolean; f(p: number): number; pick(): void }[] = !pop ? []
    : pop.menu.what === 'warp' ? options('wk' + n).map((name, i) => ({ name, on: val('wk' + n) === i, f: (p) => warp((x) => Math.sin(TAU * x), p, i, 0.6), pick: () => { set('wk' + n, i); if (val('wa' + n) < 0.02) set('wa' + n, 0.4); } }))
    : pop.menu.what === 'filter' ? options('ft' + n).map((name, i) => ({ name, on: val('ft' + n) === i, f: (p) => clamp(0.5 + curve(i, 0.55, 0.5)(p) / 26, -1, 0.95), pick: () => set('ft' + n, i) }))
    : SHAPES.map((name) => ({ name, f: (p) => at(decodeWave(name), p), pick: () => store.setWave(TABLE[o], face.current?.selected(o) ?? 0, name) }));
  const title = { warp: 'Warp', filter: 'Filter', shapes: 'Shapes' };
  return (
    <Shell device="agate" className="fwm-agate" tokens={tokens as CSSProperties} store={store} host={host} user={user}
      plate={{ name: <>Agat<i>e</i></>, kind: 'Wavetable synth', alone: 'Draw your waves' }}
      preset={{ factory: AGATE_PRESETS, ix: presetIx, edited, load: loadPreset, noun: 'sound' }} presetInFace
      keys={keys ? <PanelKeys host={host} slot={slot} /> : undefined}>
      <div ref={room} className="fwm-agate__room" data-star style={clear.room}>
        <div ref={wrap} className="fwm-agate__scene" style={clear.face}>
          <canvas ref={cv} aria-label="Two wavetables: draw their layers, drag anything" />
          {pop && (
            <div ref={beside.ref} className="fwm-agate__pop" role="dialog" aria-label={`${title[pop.menu.what]} ${TABLE[o]}`} style={beside.style}>
              {tiles.map((t) => (
                <button key={t.name} aria-pressed={t.on} onClick={() => { t.pick(); setPop(null); }}>
                  <Pic f={t.f} />
                  {t.name}
                </button>
              ))}
            </div>
          )}
          <div className="fwm-agate__dock" role="toolbar" aria-label="Options">
            {!host?.small && (
              <button aria-label="Keys" aria-pressed={keys} data-tip="Keys" onClick={() => setKeys((k) => !k)}>
                <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="2" y="5" width="20" height="14" rx="2" /><path d="M7 5v8M12 5v8M17 5v8" /></svg>
              </button>
            )}
            <ShellPresetIcon />
          </div>
        </div>
      </div>
    </Shell>
  );
}

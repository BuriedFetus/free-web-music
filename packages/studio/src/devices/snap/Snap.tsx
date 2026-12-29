// SNAP: chords, keys and plucks in a night greenhouse (docs/SNAP.md). The face is the greenhouse, drawn by ./scene.ts;
// this component gives it the values and takes its drags, and draws the DOM parts inside it: the small settings a
// click on a thing opens (knobs, the core's) and the dock, the options zone (contract P5): preset, plant, hold.
// The plants are its keys, so it shows no others. Frame, people and preset menu are the shell's.
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import { Shell, ShellPresetIcon } from '../Shell';
import { useEngine } from '../../engine/EngineProvider';
import { useDeviceState, useDeviceSync } from '../../engine/useDeviceSync';
import { useDeviceTokens, usePrimitives } from '../../theme/Theme';
import { ParamKnob, type DeviceProps, type ParamCtx } from '../basalt/Basalt';
import { defaultsOf } from '../garnet/Garnet';
import { canRoute } from '../../model/deviceStore';
import { formatParam } from '../../model/params';
import { showRegionTip } from '../../studio/Tips';
import { createGarden, W, type Bug, type Detail, type Garden, type GardenIO } from './scene';
import { SNAP_PRESETS } from './presets';

/** What a click on each thing opens. */
const DETAIL: Record<Detail, { name: string; ids: string[] }> = {
  plants: { name: 'The plants', ids: ['plant', 'wave', 'thick', 'sub', 'air', 'bite'] },
  well: { name: 'Reverb', ids: ['well', 'wsize', 'wtone', 'wpre'] },
  e1: { name: 'ENV 1', ids: ['e1m', 'e1A', 'e1D', 'e1S', 'e1R'] },
  e2: { name: 'ENV 2', ids: ['e2m', 'e2A', 'e2D', 'e2S', 'e2R'] },
  l1: { name: 'LFO 1', ids: ['l1w', 'l1m', 'l1y', 'l1d', 'l1r'] },
  l2: { name: 'LFO 2', ids: ['l2w', 'l2m', 'l2y', 'l2d', 'l2r'] },
  glow: { name: 'Filter', ids: ['cut', 'res', 'fenv', 'fdec', 'breath', 'brate'] },
  vines: { name: 'Note length', ids: ['atk', 'dec', 'sus', 'rel'] },
  heat: { name: 'Drive and level', ids: ['heat', 'lowcut', 'lvl'] },
  spores: { name: 'Chorus', ids: ['chorus', 'spores', 'width'] },
  beer: { name: 'Drift', ids: ['drift', 'vib'] },
  drip: { name: 'Echo', ids: ['dtime', 'drip', 'dfb'] },
  bloom: { name: 'Bloom', ids: ['btune', 'bloom', 'bring'] },
  arp: { name: 'Arpeggiator', ids: ['rate', 'oct', 'gate', 'hold'] },
};
const PLANTS = ['Flytrap', 'Pitcher'];
const PLANT_ICON = ['M12 21v-7M12 14C5 13 5 6 8 3c1 4 3 6 4 11zM12 14c7-1 7-8 4-11-1 4-3 6-4 11z', 'M8 8c1 4-3 12 4 13 7-1 3-9 4-13zM8 8C9 3 14 2 18 4c-2 3-6 4-10 4z'];

export function Snap({ store, host, slot, user = { name: 'You', color: 'var(--fwm-me)' } }: DeviceProps) {
  const { Button } = usePrimitives();
  const { engine, status, start } = useEngine();
  const tokens = useDeviceTokens('snap');
  const state = useDeviceState(store);
  useDeviceSync(host ? null : engine, store, slot, 'snap');
  const live = status === 'on' && !host?.preview ? engine : null;
  const m = store.manifest;

  const presetIx = state.preset % SNAP_PRESETS.length;
  const links = (rs: readonly { src: string; target: string; depth: number }[]) => rs.map((r) => r.src + r.target + r.depth.toFixed(3)).sort().join();
  const edited = links(state.routes) !== links(SNAP_PRESETS[presetIx].routes) || Object.entries({ ...defaultsOf(store), ...SNAP_PRESETS[presetIx].params }).some(([id, v]) => Math.abs((state.params[id] ?? 0) - v) > 1e-6);
  const loadPreset = (i: number) => {
    const n = (i + SNAP_PRESETS.length) % SNAP_PRESETS.length;
    store.load(SNAP_PRESETS[n], n);
  };
  const set = (id: string, v: number) => {
    store.setParam(id, v);
    host?.paramChanged?.(id, v);
  };
  const ctx: ParamCtx = { store, slot, assign: null, setAssign: () => {}, host };

  const wrap = useRef<HTMLDivElement>(null);
  const cv = useRef<HTMLCanvasElement>(null);
  /** A bug dropped on a knob: a link of a third of its range (already linked: it stays as it is). */
  const link = (src: Bug, target: string) => store.addRoute({ src, target, depth: 0.35 });
  // a thing's settings, or which of a thing's knobs a dropped bug moves
  const [pop, setPop] = useState<{ what: Detail; at: { x: number; y: number }; pick?: string[] } | null>(null);
  const now = useRef({ live, slot, host, status, set, start });
  now.current = { live, slot, host, status, set, start };
  useEffect(() => {
    const el = cv.current;
    if (!el) return;
    const spec = Object.fromEntries(m.params.map((p, i) => [p.id, { p, i }]));
    const base = (id: string) => store.getState().params[id] ?? spec[id].p.default;
    const dev = () => now.current.live?.last?.devices[now.current.slot];
    const io: GardenIO = {
      root: () => wrap.current ?? el,
      base,
      live: (id) => {
        const e = dev()?.eff;
        return e && e.length === m.params.length ? e[spec[id].i] : base(id);
      },
      text: (id) => formatParam(spec[id].p, base(id)),
      set: (id, v) => now.current.set(id, v),
      touch: (id) => now.current.host?.touch(id),
      open: (what, at) => setPop(what && { what, at }),
      canLink: (src, id) => canRoute(m, src, id),
      drop: (src, ids, at) => (ids.length === 1 ? link(src, ids[0]) : setPop({ what: src, at, pick: ids })),
      links: () => store.getState().routes.map((r) => ({ src: r.src as Bug, id: r.target, depth: r.depth })),
      setDepth: (i, d) => store.setRouteDepth(i, d),
      unlink: (i) => store.removeRoute(i),
      name: (id) => spec[id].p.label,
      play: (n, v) => (now.current.host ? now.current.host.noteOn(n, v) : now.current.live?.noteOn(now.current.slot, n, v)),
      stop: (n) => (now.current.host ? now.current.host.noteOff(n) : now.current.live?.noteOff(now.current.slot, n)),
      low: () => now.current.host?.octave?.low ?? 60,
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
    const garden = createGarden(el, io);
    (el as HTMLCanvasElement & { fwmGarden?: Garden }).fwmGarden = garden; // tests find the things through it
    return () => {
      garden.destroy();
      showRegionTip(null);
    };
  }, [m, store]);

  // ---- the small settings: beside what was clicked, always inside the greenhouse; a click elsewhere or Esc closes them ----
  const popEl = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<CSSProperties>({ visibility: 'hidden' });
  const plant = Math.round(state.params.plant ?? 0);
  useLayoutEffect(() => {
    const p = popEl.current, w = wrap.current;
    if (!pop || !p || !w) return;
    const sw = w.offsetWidth, sh = w.offsetHeight, k = sw / W; // layout pixels (contract N1, N2)
    const above = pop.at.y * k - p.offsetHeight - 10;
    setPos({ left: Math.max(6, Math.min(sw - p.offsetWidth - 6, pop.at.x * k - p.offsetWidth / 2)), top: Math.max(6, Math.min(sh - p.offsetHeight - 66, above < 6 ? pop.at.y * k + 90 : above)) });
  }, [pop, plant, state.params.l1y, state.params.l2y]);
  useEffect(() => {
    if (!pop) return setPos({ visibility: 'hidden' });
    const down = (e: PointerEvent) => {
      if (!popEl.current?.contains(e.target as Node) && e.target !== cv.current) setPop(null);
    };
    const esc = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      setPop(null);
    };
    addEventListener('pointerdown', down, true);
    addEventListener('keydown', esc, true);
    return () => {
      removeEventListener('pointerdown', down, true);
      removeEventListener('keydown', esc, true);
    };
  }, [pop]);

  const hold = (state.params.hold ?? 0) > 0.5;
  const spec = (id: string) => m.params.find((p) => p.id === id)!;
  const isChoice = (id: string) => spec(id).type === 'enum';
  const choices = (id: string) => (
    <div key={id} className="fwm-seg fwm-seg--wrap" role="group" aria-label={spec(id).label}>
      {spec(id).options!.map((o, i) => (
        <Button key={o} variant="seg" pressed={Math.round(state.params[id] ?? spec(id).default) === i} label={`${spec(id).label}: ${o}`} onPress={() => set(id, i)}>{o}</Button>
      ))}
    </div>
  );
  const inTime = (l: string) => (state.params[l + 'y'] ?? 0) > 0.5;
  const hide = (id: string) => (id === 'wave' ? plant === 0 : /^l\dd$/.test(id) ? !inTime(id.slice(0, 2)) : /^l\dr$/.test(id) ? inTime(id.slice(0, 2)) : false);
  const shown = pop ? DETAIL[pop.what].ids.filter((id) => !hide(id)) : [];
  return (
    <Shell device="snap" className="fwm-snap" tokens={tokens as CSSProperties} store={store} host={host} user={user}
      plate={{ name: <>SNA<i>P</i></>, kind: 'Night greenhouse', alone: 'Chords, keys and plucks' }}
      preset={{ factory: SNAP_PRESETS, ix: presetIx, edited, load: loadPreset, noun: 'sound' }} presetInFace noSendKnobs>
      <div className="fwm-snap__room" data-star>
        <div ref={wrap} className="fwm-snap__scene">
          <canvas ref={cv} aria-label="The greenhouse: drag, click or play anything" />
          {pop && (
            <div ref={popEl} className="fwm-snap__pop" role="dialog" aria-label={DETAIL[pop.what].name} style={pos}>
              {pop.pick ? (
                <div className="fwm-seg fwm-seg--wrap" role="group" aria-label={`What ${DETAIL[pop.what].name} moves`}>
                  {pop.pick.map((id) => <Button key={id} variant="seg" label={spec(id).label} onPress={() => { link(pop.what as Bug, id); setPop(null); }}>{spec(id).label}</Button>)}
                </div>
              ) : <>
              {shown.filter(isChoice).map(choices)}
              <div className="fwm-snap__knobs">{shown.filter((id) => !isChoice(id)).map((id) => <ParamKnob key={id} ctx={ctx} id={id} />)}</div>
              </>}
            </div>
          )}
          <div className="fwm-snap__dock" role="toolbar" aria-label="Options">
            <ShellPresetIcon />
            <button type="button" aria-label={'Plant: ' + PLANTS[plant]} data-tip={'Plant: ' + PLANTS[plant]} data-tip-more="Flytrap: a warm analog synth · Pitcher: a glassy digital one" onClick={() => set('plant', 1 - plant)}>
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d={PLANT_ICON[plant]} /></svg>
            </button>
            <button type="button" aria-label="Hold" aria-pressed={hold} data-tip={'Hold: ' + (hold ? 'on' : 'off')} data-tip-more="The firefly keeps playing your last chord after you let go" onClick={() => set('hold', hold ? 0 : 1)}>
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 11V8a5 5 0 0 1 10 0v3M5 11h14v9H5zM12 15v2" /></svg>
            </button>
          </div>
        </div>
      </div>
    </Shell>
  );
}

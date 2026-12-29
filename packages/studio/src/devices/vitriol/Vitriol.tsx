// Vitriol: acid lines from a night laboratory (docs/VITRIOL.md). The face is the laboratory, drawn by ./scene.ts; this
// component gives it the values and the open pattern, takes its drags, and draws the DOM parts inside it: the small
// settings a click on a thing opens and the dock (contract P5). Frame, people and preset menu are the shell's.
import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { Shell, ShellPresetIcon } from '../Shell';
import { useEngine } from '../../engine/EngineProvider';
import { useDeviceState, useDeviceSync } from '../../engine/useDeviceSync';
import { useDeviceTokens, usePrimitives } from '../../theme/Theme';
import { ParamKnob, type DeviceProps, type ParamCtx, type PatternHost } from '../basalt/Basalt';
import { defaultsOf } from '../garnet/Garnet';
import { canRoute } from '../../model/deviceStore';
import { formatParam } from '../../model/params';
import { BAR, type Note } from '../../model/project';
import { DEFAULT_KEY } from '../../model/scales';
import { useBeside } from '../../primitives/useBeside';
import { showRegionTip } from '../../studio/Tips';
import { createLab, W, type Detail, type Fly, type Lab, type LabIO } from './scene';
import { VITRIOL_PRESETS } from './presets';

/** What a click on each thing opens. */
const DETAIL: Record<Detail, { name: string; ids: string[] }> = {
  toad: { name: 'Filter', ids: ['cut', 'res', 'env', 'dec', 'track'] },
  scope: { name: 'Oscillator', ids: ['wave', 'tune', 'sub'] },
  burner: { name: 'Drive and level', ids: ['kind', 'burn', 'btone', 'lvl'] },
  coil: { name: 'Slide and fade', ids: ['slide', 'adec'] },
  clock: { name: 'Echo', ids: ['etime', 'echo', 'efb'] },
  drain: { name: 'Reverb', ids: ['duct', 'dsize'] },
  l1: { name: 'LFO 1', ids: ['l1w', 'l1m', 'l1y', 'l1d', 'l1r'] },
  l2: { name: 'LFO 2', ids: ['l2w', 'l2m', 'l2y', 'l2d', 'l2r'] },
};
/** The line in the tubes when no studio gives one (the manual's picture, the instrument alone). */
const DEMO: Note[] = ([[0, 36, 1, 0], [2, 36, 0, 0], [3, 48, 0, 1], [4, 39, 1, 0], [6, 36, 0, 0], [7, 36, 0, 0], [8, 43, 1, 1], [9, 46, 0, 0], [11, 36, 0, 0], [12, 48, 0, 0], [14, 34, 1, 1], [15, 36, 0, 0]] as const).map(([s, m, a, slide]) => ({ s, m, v: a ? 1 : 0.8, l: slide ? 1.25 : 0.5 }));

export function Vitriol({ store, host, slot, user = { name: 'You', color: 'var(--fwm-me)' } }: DeviceProps) {
  const { Button } = usePrimitives();
  const { engine, status, start } = useEngine();
  const tokens = useDeviceTokens('vitriol');
  const state = useDeviceState(store);
  useDeviceSync(host ? null : engine, store, slot, 'vitriol');
  const live = status === 'on' && !host?.preview ? engine : null;
  const m = store.manifest;

  const presetIx = state.preset % VITRIOL_PRESETS.length;
  const links = (rs: readonly { src: string; target: string; depth: number }[]) => rs.map((r) => r.src + r.target + r.depth.toFixed(3)).sort().join();
  const edited = links(state.routes) !== links(VITRIOL_PRESETS[presetIx].routes) || Object.entries({ ...defaultsOf(store), ...VITRIOL_PRESETS[presetIx].params }).some(([id, v]) => Math.abs((state.params[id] ?? 0) - v) > 1e-6);
  const loadPreset = (i: number) => {
    const n = (i + VITRIOL_PRESETS.length) % VITRIOL_PRESETS.length;
    store.load(VITRIOL_PRESETS[n], n);
  };
  const set = (id: string, v: number) => {
    store.setParam(id, v);
    host?.paramChanged?.(id, v);
  };
  const ctx: ParamCtx = { store, slot, assign: null, setAssign: () => {}, host };

  const wrap = useRef<HTMLDivElement>(null);
  const cv = useRef<HTMLCanvasElement>(null);
  /** A fly dropped on a thing: a link of a third of its range (already linked: it stays as it is). */
  const link = (src: Fly, target: string) => store.addRoute({ src, target, depth: 0.35 });
  // a thing's settings, or which of a thing's knobs a dropped fly moves
  const [pop, setPop] = useState<{ what: Detail; at: { x: number; y: number }; pick?: string[] } | null>(null);
  const alone = useRef<[string, Note][]>(DEMO.map((n, i) => ['d' + i, n]));
  const now = useRef({ live, slot, host, status, set, start });
  now.current = { live, slot, host, status, set, start };
  useEffect(() => {
    const el = cv.current;
    if (!el) return;
    const spec = Object.fromEntries(m.params.map((p, i) => [p.id, { p, i }]));
    const base = (id: string) => store.getState().params[id] ?? spec[id].p.default;
    const dev = () => now.current.live?.last?.devices[now.current.slot];
    let made = DEMO.length;
    const own: PatternHost = {
      len: BAR,
      get notes() { return alone.current; },
      playing: () => -1,
      add: (n) => { alone.current = [...alone.current, ['d' + made++, n]]; },
      update: (id, patch) => { alone.current = alone.current.map(([k, n]) => [k, k === id ? { ...n, ...patch } : n]); },
      remove: (id) => { alone.current = alone.current.filter(([k]) => k !== id); },
      replace: (notes) => { alone.current = notes.map((n) => ['d' + made++, n]); },
      audition: (n, on) => { const l = now.current.live; if (on) l?.noteOn(now.current.slot, n, 0.8); else l?.noteOff(now.current.slot, n); },
    };
    const io: LabIO = {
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
      links: () => store.getState().routes.map((r) => ({ src: r.src as Fly, id: r.target, depth: r.depth })),
      setDepth: (i, d) => store.setRouteDepth(i, d),
      unlink: (i) => store.removeRoute(i),
      name: (id) => spec[id].p.label,
      pattern: () => now.current.host?.pattern ?? own,
      songKey: () => now.current.host?.songKey ?? DEFAULT_KEY,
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
    const lab = createLab(el, io);
    (el as HTMLCanvasElement & { fwmLab?: Lab }).fwmLab = lab; // tests find the things through it
    return () => {
      lab.destroy();
      showRegionTip(null);
    };
  }, [m, store]);

  const beside = useBeside({ at: pop?.at ?? null, scene: wrap, canvas: cv, width: W, close: () => setPop(null), sized: `${pop?.what}${state.params.l1y}${state.params.l2y}` });
  const spec = (id: string) => m.params.find((p) => p.id === id)!;
  const isChoice = (id: string) => spec(id).type === 'enum';
  const choices = (id: string) => (
    <div key={id} className="fwm-seg fwm-seg--wrap" role="group" aria-label={spec(id).label}>
      {spec(id).options!.map((o, i) => (
        <Button key={o} variant="seg" pressed={Math.round(state.params[id] ?? spec(id).default) === i} label={`${spec(id).label}: ${o}`} onPress={() => set(id, i)}>{o}</Button>
      ))}
    </div>
  );
  const inTime = (l: string) => (state.params[l + 'y'] ?? spec(l + 'y').default) > 0.5;
  const hide = (id: string) => (/^l\dd$/.test(id) ? !inTime(id.slice(0, 2)) : /^l\dr$/.test(id) ? inTime(id.slice(0, 2)) : false);
  const shown = pop ? DETAIL[pop.what].ids.filter((id) => !hide(id)) : [];
  return (
    <Shell device="vitriol" className="fwm-vitriol" tokens={tokens as CSSProperties} store={store} host={host} user={user}
      plate={{ name: <>Vitrio<i>l</i></>, kind: 'Night laboratory', alone: 'Acid lines' }}
      preset={{ factory: VITRIOL_PRESETS, ix: presetIx, edited, load: loadPreset, noun: 'sound' }} presetInFace noSendKnobs>
      <div className="fwm-vitriol__room" data-star>
        <div ref={wrap} className="fwm-vitriol__scene">
          <canvas ref={cv} aria-label="The laboratory: click the tubes to write a line, drag anything" />
          {pop && (
            <div ref={beside.ref} className="fwm-vitriol__pop" role="dialog" aria-label={DETAIL[pop.what].name} style={beside.style}>
              {pop.pick ? (
                <div className="fwm-seg fwm-seg--wrap" role="group" aria-label={`What ${DETAIL[pop.what].name} moves`}>
                  {pop.pick.map((id) => <Button key={id} variant="seg" label={spec(id).label} onPress={() => { link(pop.what as Fly, id); setPop(null); }}>{spec(id).label}</Button>)}
                </div>
              ) : <>
                {shown.filter(isChoice).map(choices)}
                <div className="fwm-vitriol__knobs">{shown.filter((id) => !isChoice(id)).map((id) => <ParamKnob key={id} ctx={ctx} id={id} />)}</div>
              </>}
            </div>
          )}
          <div className="fwm-vitriol__dock" role="toolbar" aria-label="Options">
            <ShellPresetIcon />
          </div>
        </div>
      </div>
    </Shell>
  );
}

// VA_BEER: two drinkers at a bar are the two oscillators (mock-up design/kit/vabeer.html, plan docs/VABEER.md).
// The face is the bar, drawn on a canvas by ./scene.ts in its own 1600 × 900 pixels; this component gives it the
// values (the store, the engine's), takes its drags (store.setParam, presence) and links (the store's routes),
// and draws the DOM parts: the tile pop-ups (UI rule 4) and the dock, the options zone (contract P5) with the
// preset icon, Voices and Slide. Everything else is the shell's (keys, frame, people).
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent as RPointerEvent } from 'react';
import type { ModSourceId } from '@fwm/engine';
import { Shell, ShellPresetIcon } from '../Shell';
import { useEngine } from '../../engine/EngineProvider';
import { useDeviceState, useDeviceSync } from '../../engine/useDeviceSync';
import { useDeviceTokens } from '../../theme/Theme';
import type { DeviceProps } from '../basalt/Basalt';
import { defaultsOf } from '../garnet/Garnet';
import { PanelKeys } from '../PanelKeys';
import { canRoute } from '../../model/deviceStore';
import { toNormal, toPhysical } from '../../model/params';
import { pointerSpace } from '../../primitives/space';
import { showRegionTip } from '../../studio/Tips';
import { createBar, H, W } from './scene';
import type { Bar, BarIO, Pt, Tile } from './bar-types';
import { VABEER_PRESETS } from './presets';

const VOICES = ['Poly', 'Mono', 'Unison'];
const VOICE_TIP = 'Poly: a round for everyone (8 voices) · Mono: one drinker at a time, glides · Unison: the whole bar sings one note';
const VOICE_ICON = ['M5 6l1 14h4l1-14zM13 6l1 14h4l1-14z', 'M9 4l1 16h4l1-16z', 'M3 7l1 12h3l1-12zM10 5l1 15h2l1-15zM16 7l1 12h3l1-12z'];

export function VaBeer({ store, host, slot, user = { name: 'You', color: 'var(--fwm-me)' } }: DeviceProps) {
  const { engine, status, start } = useEngine();
  const tokens = useDeviceTokens('vabeer');
  const state = useDeviceState(store);
  useDeviceSync(host ? null : engine, store, slot, 'vabeer');
  const live = status === 'on' && !host?.preview ? engine : null;
  const m = store.manifest;
  const SPEC = useMemo(() => Object.fromEntries(m.params.map((p, i) => [p.id, { p, i }])), [m]);
  const meta = useMemo(() => Object.fromEntries(m.params.map((p) => [p.id, { label: p.label, min: p.min ?? 0, max: p.max ?? (p.options ? p.options.length - 1 : 1) }])), [m]);

  const presetIx = state.preset % VABEER_PRESETS.length;
  const edited = Object.entries({ ...defaultsOf(store), ...VABEER_PRESETS[presetIx].params }).some(([id, v]) => Math.abs((state.params[id] ?? 0) - v) > 1e-6);
  const loadPreset = (i: number) => {
    const n = (i + VABEER_PRESETS.length) % VABEER_PRESETS.length;
    store.load(VABEER_PRESETS[n], n);
  };
  const setNorm = (id: string, v: number) => {
    store.setParam(id, v);
    host?.paramChanged?.(id, v);
  };

  // ---- what the bar reads and writes (always the latest, without redrawing React) ----
  const wrap = useRef<HTMLDivElement>(null);
  const cv = useRef<HTMLCanvasElement>(null);
  const bar = useRef<Bar | null>(null);
  const [tiles, setTiles] = useState<{ at: Pt; items: Tile[] } | null>(null);
  const L = useRef({ state, live, slot, host, status });
  L.current = { state, live, slot, host, status };
  const phys = useRef({ of: null as unknown, base: {} as Record<string, number> });
  useEffect(() => {
    const el = cv.current;
    if (!el) return;
    const physOf = (norm: (id: string, d: number) => number) => {
      const o: Record<string, number> = {};
      for (const { p } of Object.values(SPEC)) o[p.id] = p.type === 'enum' ? Math.round(norm(p.id, p.default)) : toPhysical(p, norm(p.id, p.default));
      return o;
    };
    const base = () => {
      const st = L.current.state;
      if (phys.current.of !== st) phys.current = { of: st, base: physOf((id, d) => st.params[id] ?? d) };
      return phys.current.base;
    };
    const dev = () => L.current.live?.last?.devices[L.current.slot];
    const io: BarIO = {
      root: () => wrap.current ?? el,
      meta,
      base,
      view: () => {
        const e = dev()?.eff;
        if (!e || e.length !== m.params.length) return base();
        const b = base();
        const o: Record<string, number> = {};
        for (const { p, i } of Object.values(SPEC)) o[p.id] = p.type === 'enum' ? b[p.id] : toPhysical(p, e[i]); // choices are never moved: what you set
        return o;
      },
      set: (id, x) => {
        const s = SPEC[id];
        if (s) setNorm(id, toNormal(s.p, x));
      },
      touch: (id) => L.current.host?.touch(id),
      canLink: (src, id) => canRoute(m, src as ModSourceId, id),
      addRoute: (src, id) => {
        const rs = store.getState().routes;
        const i = rs.findIndex((r) => r.src === src && r.target === id);
        if (i >= 0) store.setRouteDepth(i, Math.max(rs[i].depth, 0.5));
        else store.addRoute({ src: src as ModSourceId, target: id, depth: 0.5 });
      },
      setRouteAmt: (i, amt) => store.setRouteDepth(i, amt),
      removeRoute: (i) => store.removeRoute(i),
      routes: () => L.current.state.routes.map((r, i) => ({ src: r.src, key: r.target, amt: Math.abs(r.depth), i })),
      viz: () => dev()?.viz ?? null,
      live: () => !!dev()?.viz,
      held: () => (dev()?.viz?.[4] ?? 0) > 0,
      bpm: () => L.current.live?.last?.transport.bpm ?? 120,
      wake: () => {
        const s = L.current.status;
        if (s !== 'on' && s !== 'loading') void start();
      },
      still: () => !!L.current.host?.preview,
      tip: (t) => {
        if (!t) return showRegionTip(null);
        const r = el.getBoundingClientRect(); // where on screen, for the tooltip only (drawing stays in bar pixels)
        const k = r.width / W;
        showRegionTip({ title: t.title, more: t.more, rect: { left: r.left + t.box.x * k, top: r.top + t.box.y * k, width: t.box.w * k, height: t.box.h * k } });
      },
      keepOut: () => {
        const ph = el.closest('.fwm-pane')?.querySelector(':scope > .fwm-ph');
        if (!ph) return null;
        const r = el.getBoundingClientRect(), b = ph.getBoundingClientRect();
        if (!r.width) return null;
        const k = W / r.width, box = { x: (b.left - r.left) * k, y: (b.top - r.top) * k, w: b.width * k, h: b.height * k };
        return box.x < W && box.y < H && box.x + box.w > 0 && box.y + box.h > 0 ? box : null;
      },
      openTiles: (at, items) => setTiles({ at, items }),
      closeTiles: () => setTiles(null),
    };
    const b = createBar(el, io);
    bar.current = b;
    (el as HTMLCanvasElement & { fwmBar?: Bar }).fwmBar = b; // tests find the spots through it
    return () => {
      b.destroy();
      bar.current = null;
      showRegionTip(null);
    };
  }, [m, SPEC, meta, store]); // eslint-disable-line react-hooks/exhaustive-deps

  // ---- the tiles: inside the face, clamped to the bar; a click outside or Esc closes them ----
  const tilesEl = useRef<HTMLDivElement>(null);
  const [tilePos, setTilePos] = useState<CSSProperties>({ visibility: 'hidden' });
  useLayoutEffect(() => {
    const t = tilesEl.current, w = wrap.current;
    if (!tiles || !t || !w) return;
    // layout pixels (offset sizes ignore the panel's scale): the tiles stay inside the bar (contract N1)
    const sw = w.offsetWidth, sh = w.offsetHeight, k = sw / W;
    const left = Math.max(6, Math.min(sw - t.offsetWidth - 6, tiles.at.x * k - t.offsetWidth / 2));
    const top = Math.max(6, Math.min(sh - t.offsetHeight - 6, tiles.at.y * k - t.offsetHeight - 20));
    setTilePos({ left, top });
    t.querySelector<HTMLButtonElement>('[aria-pressed=true]')?.focus();
  }, [tiles]);
  useEffect(() => {
    if (!tiles) return setTilePos({ visibility: 'hidden' });
    const down = (e: PointerEvent) => {
      if (!tilesEl.current?.contains(e.target as Node) && e.target !== cv.current) setTiles(null);
    };
    const esc = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      setTiles(null);
    };
    addEventListener('pointerdown', down, true);
    addEventListener('keydown', esc, true);
    return () => {
      removeEventListener('pointerdown', down, true);
      removeEventListener('keydown', esc, true);
    };
  }, [tiles]);

  // ---- the dock ----
  const vmode = Math.round(state.params.vmode ?? 0);
  const glide = state.params.glide ?? SPEC.glide.p.default;
  const glideDrag = useRef<{ y: number; v: number } | null>(null);
  const onGlideDown = (e: RPointerEvent<HTMLButtonElement>) => {
    const s = pointerSpace(e.currentTarget);
    glideDrag.current = { y: s.y(e), v: glide };
    e.currentTarget.setPointerCapture(e.pointerId);
    host?.touch('glide');
  };
  const onGlideMove = (e: RPointerEvent<HTMLButtonElement>) => {
    const g = glideDrag.current;
    if (!g) return;
    const y = pointerSpace(e.currentTarget).y(e);
    setNorm('glide', Math.max(0, Math.min(1, g.v - (y - g.y) / 120)));
  };
  const onGlideUp = () => {
    glideDrag.current = null;
    host?.touch(null);
  };

  const back = typeof location !== 'undefined' && /[?&]vabeerback(=|&|$)/.test(location.search);
  return (
    <Shell device="vabeer" className="fwm-vabeer" tokens={tokens as CSSProperties} store={store} host={host} user={user}
      plate={{ name: <>VA_BEE<i>R</i></>, kind: 'Two drinkers', alone: 'Two drinkers, two oscillators' }}
      preset={{ factory: VABEER_PRESETS, ix: presetIx, edited, load: loadPreset, noun: 'round' }} presetInFace noSendKnobs
      keys={<PanelKeys host={host} slot={slot} />}>
      <div className="fwm-vabeer__room" data-star>
      <div ref={wrap} className="fwm-vabeer__bar">
        <canvas ref={cv} aria-label="The bar: drag or click anything" />
        {tiles && (
          <div ref={tilesEl} className="fwm-vabeer__tiles" role="dialog" style={tilePos}>
            {tiles.items.map((it, j) =>
              it.sep ? (
                <div key={j} className="fwm-vabeer__sep" />
              ) : (
                <button key={j} type="button" aria-pressed={!!it.on} data-tip={it.label} data-tip-more={it.tip && it.tip !== it.label ? it.tip : undefined}
                  onClick={() => {
                    it.pick();
                    setTiles(null);
                  }}>
                  <TileIcon bar={bar.current} id={it.icon} />
                  <span>{it.label}</span>
                </button>
              ),
            )}
          </div>
        )}
        <div className="fwm-vabeer__dock" role="toolbar" aria-label="Options">
          <ShellPresetIcon />
          <button type="button" aria-label={'Voices: ' + VOICES[vmode]} data-tip={'Who drinks: ' + VOICES[vmode]} data-tip-more={VOICE_TIP}
            onClick={() => setNorm('vmode', (vmode + 1) % 3)}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d={VOICE_ICON[vmode]} /></svg>
          </button>
          <button type="button" aria-label="Slide" data-tip={`Slide ${Math.round(glide * 100)}%`} data-tip-more="Drag up / down: how far the glass slides from one note to the next (Mono and Unison)"
            onPointerDown={onGlideDown} onPointerMove={onGlideMove} onPointerUp={onGlideUp} onPointerCancel={onGlideUp}>
            <span className="fwm-vabeer__fill" style={{ height: `${Math.round(glide * 100)}%` }} />
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 18h18M6 18l3-9h6l3 9" /><path d="M14 5l4-2" /></svg>
          </button>
        </div>
        {back && <BackPage store={store} set={setNorm} />}
      </div>
      </div>
    </Shell>
  );
}

/** A tile's picture, drawn by the bar with the same strokes as the scene. */
function TileIcon({ bar, id }: { bar: Bar | null; id?: string }) {
  const c = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (c.current && bar) bar.tileIcon(c.current, id);
  }, [bar, id]);
  return <canvas ref={c} width={80} height={80} aria-hidden="true" />;
}

/** `?vabeerback`: every param as a plain slider, over the bar (a debugging aid, like Geode's back). */
function BackPage({ store, set }: { store: DeviceProps['store']; set: (id: string, v: number) => void }) {
  const st = useDeviceState(store);
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className="fwm-vabeer__backbtn" aria-label="The back" data-tip="The back (debug)" onClick={() => setOpen(!open)}>⚙</button>
      {open && (
        <div className="fwm-vabeer__back" role="dialog" aria-label="The back of VA_BEER">
          {store.manifest.params.map((p) => (
            <label key={p.id}>
              <span>{p.label}</span>
              <input type="range" min={0} max={p.type === 'enum' ? (p.options?.length ?? 1) - 1 : 1} step={p.type === 'enum' ? 1 : 0.001}
                value={st.params[p.id] ?? p.default} onChange={(e) => set(p.id, Number(e.target.value))} />
            </label>
          ))}
        </div>
      )}
    </>
  );
}

// The EQ's picture, and its only control: the curve with three points. Drag one up or down (louder, softer) and sideways
// (where); double-click puts it back to 0 dB. Keyboard: arrows on a point, Delete = 0 dB. Shift: finer.
import { useRef, type KeyboardEvent, type PointerEvent } from 'react';
import { EQ_BANDS, eqDb, eqGain, eqHz, fmtHz, type EqBand } from '../../model/fx';
import { PIC_H as H, PIC_W as W } from './LivePic';

const LABEL: Record<EqBand, string> = { low: 'Low', mid: 'Mid', high: 'High' };
const ROOM = H / 2 - 9; // ±15 dB
const yOf = (db: number) => H / 2 - (Math.max(-16.5, Math.min(16.5, db)) / 15) * ROOM;
const xOf = (hz: number) => (Math.log(hz / 20) / Math.log(1000)) * W;
const fmtDb = (db: number) => `${db > 0.05 ? '+' : ''}${Math.abs(db) < 0.05 ? '0' : db.toFixed(1)} dB`;
/** How far the place setting (0..1) goes for one unit of the picture's width. */
const perX = (b: EqBand) => 1 / (xOf(eqHz(b, 1)) - xOf(eqHz(b, 0)));

export function EqPic({ get, set, begin, end, who }: {
  get(k: string): number;
  /** A point's place and gain, both 0..1. */
  set(b: EqBand, place: number, gain: number): void;
  begin(b: EqBand): void;
  end(): void;
  /** The colour of whoever else is holding this point. */
  who(b: EqBand): string | undefined;
}) {
  const svg = useRef<SVGSVGElement>(null);
  const held = useRef<{ b: EqBand; x: number; y: number; place: number; gain: number } | null>(null);
  const pts = EQ_BANDS.map((b) => ({ b, hz: eqHz(b, get(b + 'Hz')), db: eqDb(get(b)) }));
  let d = '';
  for (let x = 0; x <= W; x += 3) {
    const hz = 20 * Math.pow(1000, x / W);
    d += `${x ? 'L' : 'M'}${x} ${yOf(pts.reduce((s, p) => s + eqGain(p.b, p.hz, p.db, hz), 0)).toFixed(1)}`;
  }
  const clamp = (v: number) => Math.max(0, Math.min(1, v));
  const spot = (e: { clientX: number; clientY: number }) => {
    const r = svg.current!.getBoundingClientRect();
    return { x: ((e.clientX - r.left) / r.width) * W, y: ((e.clientY - r.top) / r.height) * H };
  };
  const nearest = (e: { clientX: number; clientY: number }) => {
    const { x, y } = spot(e);
    const far = (p: (typeof pts)[number]) => Math.hypot(x - xOf(p.hz), y - yOf(p.db));
    return pts.reduce((a, p) => (far(p) < far(a) ? p : a)).b;
  };
  const down = (e: PointerEvent<SVGSVGElement>) => {
    if (e.button) return;
    const b = nearest(e); // anywhere on the picture takes the nearest point, and it moves from where it is
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* synthetic pointer (tests) */ }
    svg.current!.querySelector<SVGElement>(`[data-band=${b}]`)?.focus({ preventScroll: true });
    held.current = { b, ...spot(e), place: get(b + 'Hz'), gain: get(b) };
    begin(b);
    e.preventDefault();
  };
  const move = (e: PointerEvent<SVGSVGElement>) => {
    const h = held.current;
    if (!h) return;
    const { x, y } = spot(e), fine = e.shiftKey ? 0.2 : 1;
    h.place += (x - h.x) * perX(h.b) * fine;
    h.gain -= ((y - h.y) / (2 * ROOM)) * fine;
    (h.x = x), (h.y = y);
    const g = clamp(h.gain);
    set(h.b, clamp(h.place), Math.abs(eqDb(g)) < 0.4 && !e.shiftKey ? 0.5 : g); // 0 dB holds on a little
  };
  const up = () => {
    if (!held.current) return;
    held.current = null;
    end();
  };
  const flat = (b: EqBand) => { begin(b); set(b, get(b + 'Hz'), 0.5); end(); };
  const key = (b: EqBand) => (e: KeyboardEvent) => {
    const s = e.shiftKey ? 0.2 : 1;
    const dx = e.key === 'ArrowRight' ? 0.02 : e.key === 'ArrowLeft' ? -0.02 : 0, dy = e.key === 'ArrowUp' ? 1 / 60 : e.key === 'ArrowDown' ? -1 / 60 : 0;
    if (!dx && !dy && e.key !== 'Delete') return;
    e.preventDefault();
    e.stopPropagation();
    if (e.key === 'Delete') flat(b);
    else set(b, clamp(get(b + 'Hz') + dx * s), clamp(get(b) + dy * s));
  };
  return (
    <>
      <div className="fwm-fxpic fwm-eqpic" style={{ aspectRatio: `${W} / ${H}` }}>
        <svg ref={svg} viewBox={`0 0 ${W} ${H}`} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onDoubleClick={(e) => flat(nearest(e))}>
          <path className="fwm-fxpic__dash" d={`M0 ${H / 2}H${W}`} />
          <path className="fwm-fxpic__fill" d={`${d}L${W} ${H / 2}H0Z`} />
          <path className="fwm-fxpic__line" d={d} />
          {pts.map((p) => (
            <circle key={p.b} className="fwm-eqpic__pt" data-band={p.b} cx={xOf(p.hz)} cy={yOf(p.db)} r={7} tabIndex={0} role="slider" onKeyDown={key(p.b)}
              aria-label={LABEL[p.b]} aria-valuemin={-15} aria-valuemax={15} aria-valuenow={Math.round(p.db * 10) / 10} aria-valuetext={`${fmtDb(p.db)} at ${fmtHz(p.hz)}`}
              style={who(p.b) ? { stroke: who(p.b) } : undefined}>
              <title>{`${LABEL[p.b]}: drag it. Double-click: 0 dB`}</title>
            </circle>
          ))}
        </svg>
      </div>
      <div className="fwm-eqread" aria-hidden="true">
        {pts.map((p) => <span key={p.b}><b>{LABEL[p.b]}</b><i>{fmtDb(p.db)}</i><i>{fmtHz(p.hz)}</i></span>)}
      </div>
    </>
  );
}

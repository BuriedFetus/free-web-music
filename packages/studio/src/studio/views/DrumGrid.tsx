// Drum grid: the Piano roll panel's editor for drum machines (Flint). One row per pad, each with its own
// length; tools Draw / Accent / Roll; pad mute / solo (shared, on the instrument); a playhead per row while the
// pattern plays. Hits are ordinary notes (pad i = note 36 + i). Everything else is the Piano roll's own, passed
// in by RollView so there is one of each: the toolbar's 🗑 + Pattern ▾, ⚙ (zoom, lanes) and the Pattern menu.
// Lanes (⚙): velocity of the selected row, or automation, drawn in the same columns as the steps.
import { useState, useSyncExternalStore, type PointerEvent, type ReactNode } from 'react';
import { stepOf } from '@fwm/engine/worklet';
import { DRUM_TYPES } from '../../devices/flint/kits';
import { deviceEntry } from '../../devices/registry';
import { useEngine } from '../../engine/EngineProvider';
import { useDeviceState } from '../../engine/useDeviceSync';
import { MAX_ROW, PAD_NOTE, PADS, type Note, type TrackInfo } from '../../model/project';
import { useStudio } from '../context';
import { Icon } from '../icons';
import { formatParam } from '../../model/params';
import { AutoHead, autoName, type AutoInfo } from './AutoLanes';

type Tool = 'draw' | 'accent' | 'roll';

/** Draw: switch one pad's step on (and hear it) or off. One function for the drum grid and Flint's own steps
 *  (host.steps, full size): the same pattern, edited from either. */
export function drawStep(st: Pick<ReturnType<typeof useStudio>, 'project' | 'audition'>, track: string, pat: string, pad: number, step: number) {
  const { project } = st;
  const m = PAD_NOTE + pad;
  const hit = project.notes(track, pat).find(([, n]) => n.m === m && Math.floor(n.s) === step);
  project.undoManager.stopCapturing();
  if (hit) project.deleteNote(track, pat, hit[0]);
  else {
    project.addNote(track, pat, { s: step, l: 1, m, v: 0.8 });
    st.audition(track, m, true);
  }
  project.undoManager.stopCapturing();
}
const TOOLS: [Tool, 'edit' | 'accent' | 'roll', string, string][] = [
  ['draw', 'edit', 'Draw', 'Click a step to switch it on or off'],
  ['accent', 'accent', 'Accent', 'Click a step to make it louder (Flint’s Accent knob); again to undo'],
  ['roll', 'roll', 'Roll', 'Quick repeated hits in one step: click for ×2, again ×3, ×4, then back to one'],
];

/** Each row's playing step (or -1), when this pattern is the one playing. */
function useRowSteps(track: TrackInfo, pat: string, lens: number[]): number[] {
  const { engine, status } = useEngine();
  const { project, slotOf } = useStudio();
  const slot = slotOf(track.id) ?? 0;
  const key = useSyncExternalStore(
    (fn) => (engine && status === 'on' ? engine.subscribe(fn) : () => {}),
    () => {
      const tr = status === 'on' ? engine?.last?.transport : null;
      if (!tr?.playing || !tr.row || project.cell(tr.row, track.id) !== pat) return '';
      const n = Math.floor(tr.rowPos * (track.seq.rate || 1));
      return lens.map((L) => stepOf(n, L, track.seq.dir, slot + 1)).join(',');
    },
    () => '',
  );
  return key ? key.split(',').map(Number) : lens.map(() => -1);
}

export function DrumGrid({ track: t, pat, head, settings, menu, lanes, auto, setAdding }: {
  track: TrackInfo; pat: string;
  /** The Piano roll's 🗑 + Pattern ▾, its ⚙ and its open Pattern menu (or nothing). */
  head: ReactNode; settings: ReactNode; menu: ReactNode;
  lanes: 'none' | 'vel' | 'auto'; auto: AutoInfo; setAdding(id: string | null): void;
}) {
  const st = useStudio();
  const { project } = st;
  const [tool, setTool] = useState<Tool>('draw');
  const [sel, setSel] = useState(0);
  const store = project.deviceStore(t.id, deviceEntry(t.device)!.manifest!)!;
  const dev = useDeviceState(store);
  const lens = project.rowLens(t.id, pat);
  const cols = Math.max(16, ...lens);
  const steps = useRowSteps(t, pat, lens);
  const notes = project.notes(t.id, pat);
  const at = (pad: number, step: number) => notes.find(([, n]) => n.m === PAD_NOTE + pad && Math.floor(n.s) === step);
  const padName = (i: number) => DRUM_TYPES[dev.params[`p${i + 1}.type`] ?? i] ?? `Pad ${i + 1}`;
  const { pmute, psolo } = t.seq;
  const bit = (mask: number, i: number) => ((mask >> i) & 1) === 1;
  const hear = (pad: number, n?: Note) => st.audition(t.id, PAD_NOTE + pad + (n?.a ? 12 : 0), true);

  const click = (pad: number, step: number) => {
    project.undoManager.stopCapturing();
    const hit = at(pad, step);
    const m = PAD_NOTE + pad;
    if (tool === 'draw') return drawStep(st, t.id, pat, pad, step);
    if (tool === 'accent') {
      if (hit) project.updateNote(t.id, pat, hit[0], { a: hit[1].a ? 0 : 1 });
      else project.addNote(t.id, pat, { s: step, l: 1, m, v: 0.8, a: 1 });
      hear(pad, { s: 0, l: 1, m, v: 1, a: hit?.[1].a ? 0 : 1 });
    } else {
      const r = hit ? ((hit[1].r ?? 1) % 4) + 1 : 2;
      if (hit) project.updateNote(t.id, pat, hit[0], { r });
      else project.addNote(t.id, pat, { s: step, l: 1, m, v: 0.8, r });
    }
    project.undoManager.stopCapturing();
  };

  // Velocity lane for the selected row: drag across to draw.
  const vel = (e: PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const j = Math.max(0, Math.min(cols - 1, Math.floor(((e.clientX - r.left - 3) / (r.width - 6)) * cols)));
    const v = Math.max(0.05, Math.min(1, 1 - (e.clientY - r.top - 3) / (r.height - 6)));
    const hit = j < lens[sel] ? at(sel, j) : undefined;
    if (hit) project.updateNote(t.id, pat, hit[0], { v });
  };
  // Automation lane: drag across to draw (Alt or right button: erase), one point per step of the pattern.
  const L = Math.max(...lens);
  const autoSet = (id: string) => (e: PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const j = Math.max(0, Math.min(cols - 1, Math.floor(((e.clientX - r.left - 3) / (r.width - 6)) * cols)));
    const v = Math.max(0, Math.min(1, 1 - (e.clientY - r.top - 3) / (r.height - 6)));
    if (j < L) project.setAutomation(t.id, pat, id, j, e.altKey || e.buttons === 2 ? null : v);
  };
  const drawLane = (set: (e: PointerEvent<HTMLDivElement>) => void) => ({
    onPointerDown: (e: PointerEvent<HTMLDivElement>) => {
      try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* synthetic pointer (tests) */ }
      project.undoManager.stopCapturing();
      set(e);
    },
    onPointerMove: (e: PointerEvent<HTMLDivElement>) => e.buttons && set(e),
    onContextMenu: (e: React.MouseEvent) => e.preventDefault(),
  });
  const grid = { '--cols': cols, '--w': `${cols * 21}px` } as React.CSSProperties;
  const anySolo = psolo !== 0;

  return (
    <div className="fwm-dg">
      <div className="fwm-rtb">
        {head}
        <span className="fwm-grp" role="group" aria-label="Step tool">
          {TOOLS.map(([k, icon, label, hint]) => (
            <button key={k} type="button" className="fwm-tb fwm-tb--xs fwm-tb--icon" aria-pressed={tool === k} aria-label={label}
              data-tip={label} data-tip-more={hint} onClick={() => setTool(k)}><Icon id={icon} /></button>
          ))}
        </span>
        {settings}
      </div>
      {menu}
      <div className="fwm-rsc fwm-dg__sc">
        <div className="fwm-dg__rows">
          {Array.from({ length: PADS }, (_, i) => {
            const RL = lens[i];
            const off = bit(pmute, i) || (anySolo && !bit(psolo, i));
            return (
              <div key={i} className={'fwm-dg__row' + (off ? ' is-off' : '')} style={grid}>
                <button type="button" className={'fwm-dg__name' + (i === sel ? ' is-sel' : '')} data-tip={`Pad ${i + 1}`} data-tip-more="Hear it; its velocity shows in the Velocity lane (⚙ Lanes)" 
                  onClick={() => { setSel(i); hear(i); }}>
                  {i + 1} · {padName(i)}
                </button>
                <span className="fwm-dg__ms">
                  <button type="button" className="is-m" aria-pressed={bit(pmute, i)} aria-label={`Mute pad ${i + 1}`} data-tip="Mute" data-tip-more="For everyone"
                    onClick={() => project.setSeq(t.id, { pmute: pmute ^ (1 << i) })}>M</button>
                  <button type="button" className="is-s" aria-pressed={bit(psolo, i)} aria-label={`Solo pad ${i + 1}`} data-tip="Solo" data-tip-more="For everyone"
                    onClick={() => project.setSeq(t.id, { psolo: psolo ^ (1 << i) })}>S</button>
                </span>
                <div className="fwm-dg__cells">
                  {Array.from({ length: cols }, (_, j) => {
                    const out = j >= RL;
                    const n = out ? undefined : at(i, j)?.[1];
                    const label = `Pad ${i + 1} step ${j + 1}${n ? (n.a ? ', accent' : '') + (n.r ? `, roll ×${n.r}` : '') : ''}`;
                    return (
                      <button key={j} type="button" aria-label={label} aria-pressed={!!n} tabIndex={out ? -1 : 0} aria-hidden={out || undefined}
                        className={'fwm-dc' + (j % 4 === 0 ? ' is-beat' : '') + (out ? ' is-out' : n ? ' is-on' : '') + (n?.a ? ' is-acc' : '') + (steps[i] === j ? ' is-now' : '')}
                        style={n ? ({ '--v': n.v } as React.CSSProperties) : undefined}
                        onClick={() => !out && click(i, j)}>
                        {n?.r && <span className="fwm-dc__roll">×{n.r}</span>}
                      </button>
                    );
                  })}
                </div>
                <span className="fwm-dg__lenbox" role="group" aria-label={`Pad ${i + 1} row length`} data-tip="Row length"
                  data-tip-more="Each row loops on its own and starts again with each TRACK; the pattern is as long as its longest row">
                  <button type="button" aria-label={`Pad ${i + 1} row shorter`} disabled={RL <= 1} onClick={() => project.setRowLen(t.id, pat, i, RL - 1)}>−</button>
                  <span>{RL}</span>
                  <button type="button" aria-label={`Pad ${i + 1} row longer`} disabled={RL >= MAX_ROW} onClick={() => project.setRowLen(t.id, pat, i, RL + 1)}>+</button>
                </span>
              </div>
            );
          })}
          {lanes === 'vel' && <div className="fwm-dg__row fwm-dg__vel" style={grid}>
            <span className="fwm-dg__vlab">Velocity</span>
            <span className="fwm-dg__vlab">{sel + 1} · {padName(sel)}</span>
            <div className="fwm-dg__vbars" aria-label={`Velocity of pad ${sel + 1}: drag across to draw`} {...drawLane(vel)}>
              {Array.from({ length: cols }, (_, j) => {
                const n = j < lens[sel] ? at(sel, j)?.[1] : undefined;
                return (
                  <div key={j} className={'fwm-dg__vb' + (n?.a ? ' is-acc' : '')} style={j >= lens[sel] ? { visibility: 'hidden' } : undefined}>
                    {n && <i style={{ height: `${Math.round(n.v * 100)}%` }} />}
                  </div>
                );
              })}
            </div>
            <span />
          </div>}
          {lanes === 'auto' && auto.specs.length > 0 && (<>
            <AutoHead project={project} t={t} a={auto} setAdding={setAdding} />
            {auto.lanes.map(({ p, v }) => (
              <div key={p.id} className="fwm-dg__row fwm-dg__vel" style={grid}>
                <span className="fwm-dg__vlab">{autoName(p)}</span>
                <button type="button" className="fwm-tb fwm-tb--xs" aria-label={`Clear ${autoName(p)} automation`}
                  onClick={() => { setAdding(null); project.clearAutomation(t.id, pat, p.id); }}>Clear</button>
                <div className="fwm-dg__vbars" aria-label={`Automation lane for ${p.label}`} {...drawLane(autoSet(p.id))}>
                  {Array.from({ length: cols }, (_, j) => {
                    const x = v[j] ?? null;
                    return (
                      <div key={j} className="fwm-dg__vb is-auto" style={j >= L ? { visibility: 'hidden' } : undefined} title={x == null ? 'No automation' : formatParam(p, x)}>
                        {x != null && <i style={{ height: `${Math.round(x * 100)}%` }} />}
                      </div>
                    );
                  })}
                </div>
                <span />
              </div>
            ))}
          </>)}
        </div>
      </div>
    </div>
  );
}

// Automation lanes, shared by the Piano roll and Flint's drum grid: which knobs have a lane in this pattern,
// and the lane header (+ Automate a knob, Clear all automation). Each view draws the bars in its own grid
// (the roll under its notes, the drum grid under its pad rows), so the steps line up.
import { useState, type CSSProperties } from 'react';
import { deviceEntry } from '../../devices/registry';
import type { Project, TrackInfo } from '../../model/project';

export interface AutoSpec { id: string; label: string; type?: string }

/** The knobs that can be automated, the lanes shown (those that hold something, plus `adding`), and counts. */
export function autoLanesOf(project: Project, t: TrackInfo, pat: string, adding: string | null) {
  const specs = (deviceEntry(t.device)?.manifest?.params ?? []).filter((p) => p.type === 'float');
  const lanes = specs
    .map((p) => ({ p, v: project.automation(t.id, pat, p.id) }))
    .filter(({ p, v }) => p.id === adding || v.some((x) => x != null));
  return {
    specs,
    lanes,
    free: specs.filter((p) => !lanes.some((l) => l.p.id === p.id)),
    total: project.automationCount(t.id),
    used: lanes.filter(({ v }) => v.some((x) => x != null)).length, // knobs automated in this pattern
  };
}
export type AutoInfo = ReturnType<typeof autoLanesOf>;

/** A lane's name: envelope knobs say which envelope (Amp / Filter Attack), drum knobs which pad (Pad 3 Tune). */
export function autoName(p: AutoSpec) {
  const [head] = p.id.split('.');
  if (head === p.id) return p.label;
  if (/^p\d+$/.test(head)) return `Pad ${head.slice(1)} ${p.label}`;
  return `${head === 'amp' ? 'Amp' : 'Filter'} ${p.label}`;
}

/** The Lanes choice in ⚙: "Automation" only when the instrument has knobs to automate, with how many are used here. */
export const autoChoice = (a: AutoInfo) => (a.specs.length > 0 ? `Automation${a.used ? ` (${a.used})` : ''}` : null);

/** The automation header: + Automate a knob…, Clear all automation (asks once), and a line when nothing is automated. */
export function AutoHead({ project, t, a, setAdding, style }: {
  project: Project; t: TrackInfo; a: AutoInfo; setAdding(id: string | null): void; style?: CSSProperties;
}) {
  const [sure, setSure] = useState(false);
  return (
    <>
      <div className="fwm-lanehead" style={style}>
        <span>Automation</span>
        <select value="" aria-label="Automate a knob" disabled={!a.free.length} onChange={(e) => { setAdding(e.target.value || null); e.target.blur(); }}>
          <option value="">+ Automate a knob…</option>
          {a.free.map((p) => <option key={p.id} value={p.id}>{autoName(p)}</option>)}
        </select>
        <button type="button" className={'fwm-tb fwm-tb--xs' + (sure ? ' is-warn' : '')} disabled={!a.total}
          title={`Every automation lane of ${t.name}, in every pattern (Ctrl+Z brings it back)`}
          onClick={() => {
            if (!sure) {
              setSure(true);
              setTimeout(() => setSure(false), 4000);
              return;
            }
            setSure(false);
            setAdding(null);
            project.clearAllAutomation(t.id);
          }}
          onBlur={() => setSure(false)}>
          {sure ? `Sure? Clear all of ${t.name} (every pattern)` : 'Clear all automation'}
        </button>
      </div>
      {!a.lanes.length && (
        <p className="fwm-lanenone" style={style}>
          {a.total ? 'No automation in this pattern' : 'No automation yet'}: pick a knob in <b>+ Automate a knob</b>, or turn knobs with Rec + Play.
        </p>
      )}
    </>
  );
}

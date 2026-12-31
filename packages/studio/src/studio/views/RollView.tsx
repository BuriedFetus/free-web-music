// Piano roll for the pattern in the selected cell (instrument × TRACK): pick, name and size the pattern,
// edit notes with micro-timing, velocity and automation lanes. Patterns run from 1 step to 32 bars (128 beats).
// Edits go straight into the shared doc; other people's in-progress edits are outlined in their colour.
import type { Direction } from '@fwm/engine';
import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import type { Peer } from '../../collab/presence';
import { deviceEntry } from '../../devices/registry';
import { formatParam } from '../../model/params';
import { inKey, isRoot, keyLabel } from '../../model/scales';
import { BAR, MAX_LEN, MAX_ROW, type Note } from '../../model/project';
import { noteName } from '../../primitives/Keys';
import { QUANT, useStudio } from '../context';
import { usePlayRow, usePlayStep } from './common';
import { lenLabel } from './SeqView';
import { DrumGrid } from './DrumGrid';
import { AutoHead, autoChoice, autoLanesOf, autoName } from './AutoLanes';
import { NameInput } from './TrackName';
import { Icon } from '../icons';
import { usePop } from '../usePop';

// Zoom sets how many keys fit in the roll's height: 100% = 2 octaves, 150% ≈ 1⅓ (the default), 300% = 8 keys.
// The rest scroll. Rows are never thinner than RH_MIN × zoom, even in a small panel.
const RH_MIN = 14;
const LOW = 12, HIGH = 120; // C0 to C9 on every instrument: scroll for the rest
const VIEW_ROWS = 24; // rows in view at 100%
const KEYW0 = 84; // key column width: a real little keyboard, a name on every key
const ZOOMS = [1, 1.25, 1.5, 2, 2.5, 3];
const ZOOM0 = 1.5; // readable by default
/** Row height: fat keys, about VIEW_ROWS / zoom of them in view (all of them when there are fewer). */
const rowH = (h: number, rows: number, z: number) => Math.max(Math.round(RH_MIN * z), h ? Math.floor(h / Math.min(rows, Math.round(VIEW_ROWS / z))) : 0);
const DIRS: [Direction, string, string][] = [['fwd', '→', 'Forward'], ['rev', '←', 'Reverse'], ['pp', '↔', 'Ping-pong'], ['rnd', '?', 'Random']];
const RATES: [number, string][] = [[0.5, '½×'], [1, '1×'], [2, '2×']];
const isBlack = (m: number) => [1, 3, 6, 8, 10].includes(m % 12);

/** Notes copied with Ctrl+C: starts relative to the first one, and where they came from (one clipboard for every
 *  pattern and instrument in this tab). */
let clip: { notes: Note[]; at: number; span: number; from: string; /** The last paste, and where the next one goes while it is still there. */ last?: { ids: string[]; next: number } } | null = null;

interface Drag {
  id: string;
  /** move / len: one note; group: every picked note together; box: drawing a selection box. */
  mode: 'move' | 'len' | 'group' | 'box';
  /** group: where each picked note started. */
  orig?: Map<string, Note>;
  x0: number;
  s0: number;
  m0: number;
  row0: number;
  pitch: number;
  /** Shift+drag: this note is a copy; the original's start and length (its automation comes along). */
  copy?: { s: number; l: number };
}

export function RollView({ peers }: { peers: Peer[] }) {
  const st = useStudio();
  const { project, ws, setWs } = st;
  const t = ws.track ? project.track(ws.track) : null;
  const entry = t ? deviceEntry(t.device) : null;
  const slotStep = usePlayStep(t ? st.slotOf(t.id) : undefined);
  const playRow = usePlayRow();
  const grid = useRef<HTMLDivElement>(null);
  const drag = useRef<Drag | null>(null);
  const [sel, setSel] = useState<string | null>(null);
  const [picked, setPicked] = useState<string[]>([]); // the selection (Ctrl+drag a box, Ctrl+click, Ctrl+A)
  const [boxTool, setBoxTool] = useState(false); // ⬚: dragging on empty space draws a box (touch screens: no Ctrl)
  const [box, setBox] = useState<{ x0: number; r0: number; x1: number; r1: number } | null>(null);
  const [adding, setAdding] = useState<string | null>(null); // a knob picked in + Automate, its lane still empty
  const [prw, setPrw] = useState<HTMLDivElement | null>(null); // the roll's table on screen now (state, so a new one is always measured)
  const lanesRef = useRef<HTMLDivElement>(null); // velocity + automation scroll sideways with the notes
  const rollSc = useRef<HTMLDivElement>(null);
  const keyHeld = useRef<number | null>(null); // piano key being pressed
  const [tools, setToolsState] = useState(() => {
    try {
      return localStorage.getItem('fwm.roll.tools') === '1';
    } catch {
      return false;
    }
  });
  const setTools = (v: boolean) => {
    setToolsState(v);
    try {
      localStorage.setItem('fwm.roll.tools', v ? '1' : '0');
    } catch {
      /* ignore */
    }
  };
  const [gutter, setGutter] = useState(0); // the roll's scrollbar width: the lanes leave the same room
  const [fitH, setFitH] = useState(0);
  const [fitW, setFitW] = useState(0); // the grid's width: lines and numbers thin out when steps get narrow // the roll's height: rows are sized to fill it
  const [zoom, setZoomState] = useState(() => {
    try {
      const z = Number(localStorage.getItem('fwm.roll.zoom'));
      return ZOOMS.includes(z) ? z : ZOOM0;
    } catch {
      return ZOOM0;
    }
  });
  const setZoom = (z: number) => {
    setZoomState(z);
    try {
      localStorage.setItem('fwm.roll.zoom', String(z));
    } catch {
      /* ignore */
    }
  };
  const KEYW = Math.round(KEYW0 * zoom); // zoom = how tall (and wide) the keys are: fewer rows on screen, the whole pattern always fits across
  const [lanes, setLanesState] = useState<'none' | 'vel' | 'auto'>(() => {
    try {
      const v = localStorage.getItem('fwm.roll.lanes');
      return v === 'vel' || v === 'auto' ? v : 'none';
    } catch {
      return 'none';
    }
  });
  const setLanes = (v: 'none' | 'vel' | 'auto') => {
    setLanesState(v);
    try {
      localStorage.setItem('fwm.roll.lanes', v);
    } catch {
      /* ignore */
    }
  };
  useEffect(() => {
    const el = prw;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => {
      setFitH(el.clientHeight);
      setFitW(el.clientWidth);
      setGutter(el.offsetWidth - el.clientWidth);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [prw]);
  const pat = t ? project.cell(ws.row, t.id) : null;
  useEffect(() => setPicked([]), [t?.id, pat]); // a selection belongs to one pattern
  // Open centred on the pattern's notes (or the device's root note) when the pattern changes.
  useEffect(() => {
    if (!t || !entry || !prw) return;
    const ns = pat ? project.notes(t.id, pat).map(([, n]) => n.m) : [];
    const centre = ns.length ? (Math.min(...ns) + Math.max(...ns)) / 2 : entry.rootNote;
    const k = project.key;
    const fold = ws.fold && k.scale !== 'chromatic';
    let row = 0;
    for (let m = HIGH; m > centre; m--) if (!fold || inKey(m, k)) row++;
    const rh = rowH(prw.clientHeight, HIGH - LOW + 1, zoom);
    prw.scrollTop = row * rh - prw.clientHeight / 2;
  }, [prw, t?.id, pat, ws.fold, fitH > 0, zoom]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!t || !entry?.manifest) return <p className="fwm-empty">No instrument selected. Click one in the Song arrangement.</p>;
  const rowIds = project.rows().map((r) => r.id);
  const rowName = `TRACK ${rowIds.indexOf(ws.row ?? '') + 1}`;
  const info = project.patternInfo(t.id, pat);
  const pats = project.patternList(t.id);
  const choose = (p: string | null) => ws.row && project.setCell(ws.row, t.id, p);
  const patBtns = (
    <>
      <button type="button" className="fwm-tb fwm-tb--xs fwm-tb--icon" disabled={!info} aria-label={`Take the pattern out of ${rowName}`}
        data-tip={`Take it out of ${rowName}`} data-tip-more={`${t.name} is silent in ${rowName}; the pattern stays in the Pattern menu`}
        onClick={() => choose(null)}><Icon id="trash" /></button>
      <button type="button" className="fwm-tb fwm-tb--xs fwm-tb--icon" aria-label="New pattern" data-tip="New pattern" data-tip-more={`An empty one, playing in ${rowName}`}
        onClick={() => choose(project.addPattern(t.id))}><Icon id="plus" /></button>
      <button type="button" className="fwm-tb fwm-tb--xs fwm-patmenu" aria-expanded={tools} aria-label="Pattern options"
        data-tip="Pattern" data-tip-more="Pick a pattern, duplicate, name, length, direction, rate, quantize, clear" onClick={() => setTools(!tools)}>
        {info ? info.name : 'Pattern'} {tools ? '▴' : '▾'}
      </button>
    </>
  );
  // the first row of the Pattern menu: which pattern plays here, and Duplicate (a copy as a new pattern)
  const picks = (
    <div className="fwm-rtb fwm-rtools fwm-picks" role="group" aria-label={`Pattern ${t.name} plays in ${rowName}`}>
      {pats.map((p) => (
        <button key={p.id} type="button" className="fwm-pk" aria-pressed={p.id === pat} onClick={() => choose(p.id)}>{p.name}</button>
      ))}
      <button type="button" className="fwm-tb fwm-tb--xs" disabled={!pat} data-tip="Duplicate" data-tip-more="A copy of this pattern, as a new one"
        onClick={() => pat && choose(project.addPattern(t.id, pat))}>Duplicate</button>
    </div>
  );
  const patternBar = (
    <>
      <div className="fwm-rtb fwm-patbar">{patBtns}</div>
      {tools && picks}
    </>
  );
  if (!pat || !info)
    return (
      <div className="fwm-rl" style={{ '--fwm-rz': zoom } as React.CSSProperties}>
        {patternBar}
        <p className="fwm-empty">{t.name} is silent in {rowName}. Pick a pattern in the Pattern menu, or +.</p>
      </div>
    );
  const drums = entry.layout === 'pads'; // drum machines: the drum grid (one row per pad) instead of the keys
  const L = info.len;
  const maxLen = drums ? MAX_ROW : MAX_LEN;
  const q = drums ? 1 : QUANT[ws.snap] ?? 1;
  const lenBtn = (v: number) => (drums ? project.setDrumLen(t.id, pat, v) : project.setPatternLen(t.id, pat, v));
  const auto = autoLanesOf(project, t, pat, adding);
  const keyed = project.key.scale !== 'chromatic';
  const settings = (
    <RollSettings drums={drums} snap={ws.snap} setSnap={(v) => setWs({ snap: v })} fold={!!ws.fold} keyed={keyed} keyName={keyLabel(project.key)}
      setFold={(v) => setWs({ fold: v })} zoom={zoom} setZoom={setZoom} lanes={lanes} setLanes={setLanes} autoLabel={autoChoice(auto)} />
  );
  // The Pattern menu (Pattern ▾): the same for the roll and the drum grid
  const patMenu = tools && (
      <div className="fwm-rtb fwm-rtools">
      <label>
        Name
        <NameInput key={pat} value={info.name} label={`Rename pattern ${info.name}`} maxLength={24} className="fwm-pname"
          onCommit={(v) => project.renamePattern(t.id, pat, v)} />
      </label>
      <span className="fwm-lenbox" role="group" aria-label="Pattern length" data-tip={drums ? 'Every pad row this long' : undefined}>
        Length
        <button type="button" className="fwm-tb fwm-tb--xs" aria-label="One bar shorter" data-tip="One bar shorter" disabled={L <= BAR} onClick={() => lenBtn(Math.max(BAR, Math.ceil(L / BAR - 1) * BAR))}>−</button>
        <LenInput key={`${pat}:${L}`} steps={L} max={maxLen} onCommit={lenBtn} />
        <select className="fwm-lensel" aria-label="Length presets (bars)" title={lenLabel(L)}
          value={L % BAR === 0 && [1, 2, 4, 8, 16, 32].includes(L / BAR) ? String(L / BAR) : ''}
          onChange={(e) => e.target.value && lenBtn(Number(e.target.value) * BAR)}>
          <option value="" disabled>{L === BAR ? 'bar' : 'bars'}</option>
          {[1, 2, 4, 8, 16, 32].filter((b) => b * BAR <= maxLen).map((b) => (
            <option key={b} value={b}>{b} bar{b > 1 ? 's' : ''}</option>
          ))}
        </select>
        <button type="button" className="fwm-tb fwm-tb--xs" aria-label="One bar longer" data-tip="One bar longer" disabled={L >= maxLen} onClick={() => lenBtn(Math.min(maxLen, Math.floor(L / BAR + 1) * BAR))}>+</button>
      </span>
      <span className="fwm-grp" role="group" aria-label={`${t.name} direction`}>
        {DIRS.map(([d, icon, label]) => (
          <button key={d} type="button" className="fwm-tb fwm-tb--xs" aria-pressed={t.seq.dir === d} aria-label={label} title={`${label} (${t.name})`}
            onClick={() => project.setSeq(t.id, { dir: d })}>{icon}</button>
        ))}
      </span>
      <span className="fwm-grp" role="group" aria-label={`${t.name} rate`}>
        {RATES.map(([r, label]) => (
          <button key={r} type="button" className="fwm-tb fwm-tb--xs" aria-pressed={t.seq.rate === r} aria-label={`Rate ${label}`}
            onClick={() => project.setSeq(t.id, { rate: r })}>{label}</button>
        ))}
      </span>
      <label>
        Rec quantize
        <select value={ws.recQuant} aria-label="Quantize when recording" onChange={(e) => { setWs({ recQuant: e.target.value }); e.target.blur(); }}>
          {Object.keys(QUANT).map((k) => <option key={k}>{k}</option>)}
        </select>
      </label>
      <button type="button" className="fwm-tb fwm-tb--xs" disabled={!q} onClick={() => project.quantize(t.id, pat, q)}>
        Quantize notes to {drums ? '1/16' : ws.snap}
      </button>
      <button type="button" className="fwm-tb fwm-tb--xs fwm-tb--ok" disabled={L * 2 > maxLen}
        title={L * 2 > maxLen ? `Already longer than half the longest pattern (${lenLabel(maxLen)})` : `Twice as long: ${lenLabel(L)} → ${lenLabel(L * 2)}, the notes and automation repeated`}
        onClick={() => {
          if (project.duplicatePattern(t.id, pat, drums)) st.toast(`Duplicated ${info.name}: now ${lenLabel(L * 2)}`, { label: 'Undo', run: () => project.undo() });
        }}>
        Double length
      </button>
      <button type="button" className="fwm-tb fwm-tb--xs fwm-tb--danger"
        onClick={() => {
          project.clearPattern(t.id, pat);
          st.toast(`Cleared ${t.name} · ${info.name}`, { label: 'Undo', run: () => project.undo() });
        }}>
        Clear pattern
      </button>
      </div>
  );
  if (drums)
    return (
      <div className="fwm-rl" style={{ '--fwm-rz': zoom } as React.CSSProperties}>
        <DrumGrid track={t} pat={pat} head={patBtns} settings={settings} menu={tools && <>{picks}{patMenu}</>}
          lanes={lanes} auto={auto} setAdding={setAdding} />
      </div>
    );
  // The playhead shows only when this pattern is the one playing now.
  const step = playRow && project.cell(playRow, t.id) === pat ? slotStep : -1;
  const key = project.key;
  const folded = keyed && ws.fold;
  // Rows top to bottom. Folded: only the pitches in the song key.
  const pitches = Array.from({ length: HIGH - LOW + 1 }, (_, r) => HIGH - r).filter((m) => !folded || inKey(m, key));
  const rows = pitches.length;
  const rowOf = (m: number) => pitches.indexOf(m);
  const RH = rowH(fitH, rows, zoom);
  const notes = project.notes(t.id, pat);
  // What you can see and so select: not the notes past the pattern's end, nor those folded away.
  const seen = notes.filter(([, n]) => n.s < L && rowOf(n.m) >= 0);
  const chosen = seen.filter(([k]) => picked.includes(k));
  const hidden = folded ? notes.filter(([, n]) => n.m >= LOW && n.m <= HIGH && !inKey(n.m, key)).length : 0;
  // Only the lanes that hold something are shown (plus the one just picked in + Automate)
  const autoLanes = auto.lanes;
  const peerNote = (id: string) => peers.find((p) => p.touch?.track === t.id && p.touch.control === 'note:' + id);

  const at = (e: { clientX: number; clientY: number }) => {
    const r = grid.current!.getBoundingClientRect();
    const x = Math.max(0, Math.min(L, ((e.clientX - r.left) / r.width) * L));
    const row = Math.max(0, Math.min(rows - 1, Math.floor((e.clientY - r.top) / RH)));
    return { x, row, m: pitches[row] };
  };
  /** Move notes as one shape by dx steps and dr rows, stopping at the pattern's edges (a note already past one stays). */
  const shift = (from: Iterable<[string, Note]>, dx: number, dr: number) => {
    const ns = [...from].filter(([, v]) => rowOf(v.m) >= 0);
    if (!ns.length) return 0;
    const at = ns.map(([, v]) => rowOf(v.m));
    const x = Math.max(-Math.min(...ns.map(([, v]) => v.s)), Math.min(Math.max(0, L - Math.max(...ns.map(([, v]) => v.s + v.l))), dx));
    const r = Math.max(-Math.min(...at), Math.min(rows - 1 - Math.max(...at), dr));
    project.transact(() => ns.forEach(([k, v], i) => project.updateNote(t.id, pat, k, { s: v.s + x, m: pitches[at[i] + r] })));
    return r;
  };
  const touch = (id: string | null) => st.presence.set({ touch: id ? { track: t.id, control: 'note:' + id } : null });

  const down = (e: PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    try { grid.current!.setPointerCapture(e.pointerId); } catch { /* synthetic pointer (tests) */ }
    const c = at(e);
    const el = (e.target as HTMLElement).closest<HTMLElement>('[data-note]');
    const mod = e.ctrlKey || e.metaKey;
    grid.current!.focus({ preventScroll: true }); // Ctrl+A / C / V and the arrows go to the roll
    project.undoManager.stopCapturing(); // each edit gesture is its own undo step
    if (el) {
      const id = el.dataset.note!;
      const n = notes.find(([k]) => k === id)?.[1];
      if (!n) return;
      if (mod) { // Ctrl+click: add it to the selection, or take it out
        setSel(null);
        setPicked(picked.includes(id) ? picked.filter((k) => k !== id) : [...picked, id]);
        e.preventDefault();
        return;
      }
      if (chosen.length > 1 && chosen.some(([k]) => k === id) && !e.shiftKey) { // drag one picked note: they all move
        const orig = new Map(chosen);
        drag.current = { id, mode: 'group', orig, x0: c.x, s0: n.s, m0: n.m, row0: c.row, pitch: n.m };
        setSel(id);
        st.audition(t.id, n.m, true);
        touch(id);
        e.preventDefault();
        return;
      }
      setPicked([]);
      const r = el.getBoundingClientRect();
      const len = !e.shiftKey && e.clientX > r.right - 9;
      // Shift+drag: leave the note where it is and drag a copy of it (its automation follows on release)
      const cid = e.shiftKey ? project.addNote(t.id, pat, { ...n }) : id;
      if (!cid) return;
      drag.current = { id: cid, mode: len ? 'len' : 'move', x0: c.x, s0: n.s, m0: n.m, row0: c.row, pitch: n.m, copy: e.shiftKey ? { s: n.s, l: n.l } : undefined };
      setSel(cid);
      st.audition(t.id, n.m, true);
    } else if (mod || boxTool) { // a selection box from here
      drag.current = { id: '', mode: 'box', x0: c.x, s0: 0, m0: 0, row0: c.row, pitch: -1 };
      setBox({ x0: c.x, r0: c.row, x1: c.x, r1: c.row });
      setPicked([]);
      setSel(null);
      e.preventDefault();
      return;
    } else {
      setPicked([]);
      const s = q ? Math.min(L - q, Math.floor(c.x / q) * q) : Math.min(L - 0.25, c.x);
      const id = project.addNote(t.id, pat, { s, l: q || 0.25, m: c.m, v: 0.8 });
      if (!id) return;
      drag.current = { id, mode: 'len', x0: c.x, s0: s, m0: c.m, row0: c.row, pitch: c.m };
      setSel(id);
      st.audition(t.id, c.m, true);
    }
    touch(drag.current.id);
    e.preventDefault();
  };
  const move = (e: PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d) return;
    const c = at(e);
    if (d.mode === 'box') {
      const b = { x0: d.x0, r0: d.row0, x1: c.x, r1: c.row };
      setBox(b);
      const [xa, xb] = [Math.min(b.x0, b.x1), Math.max(b.x0, b.x1)], [ra, rb] = [Math.min(b.r0, b.r1), Math.max(b.r0, b.r1)];
      setPicked(seen.filter(([, v]) => { const r = rowOf(v.m); return r >= ra && r <= rb && v.s < xb && v.s + v.l > xa; }).map(([k]) => k));
      return;
    }
    if (d.mode === 'group' && d.orig) {
      const raw = c.x - d.x0;
      const dr = shift(d.orig, q ? Math.round(raw / q) * q : raw, c.row - d.row0);
      const m = pitches[rowOf(d.m0) + dr] ?? d.pitch;
      if (m !== d.pitch) {
        st.audition(t.id, d.pitch, false);
        st.audition(t.id, m, true);
        d.pitch = m;
      }
      return;
    }
    const n = project.notes(t.id, pat).find(([k]) => k === d.id)?.[1];
    if (!n) return;
    if (d.mode === 'len') {
      const end = q ? Math.ceil(c.x / q) * q : c.x;
      project.updateNote(t.id, pat, d.id, { l: Math.max(q || 1 / 16, end - n.s) });
    } else {
      const dx = c.x - d.x0;
      const s = Math.max(0, Math.min(Math.max(d.s0, L - n.l), d.s0 + (q ? Math.round(dx / q) * q : dx)));
      const m = pitches[Math.max(0, Math.min(rows - 1, rowOf(d.m0) + (c.row - d.row0)))];
      project.updateNote(t.id, pat, d.id, { s, m });
      if (m !== d.pitch) {
        st.audition(t.id, d.pitch, false);
        st.audition(t.id, m, true);
        d.pitch = m;
      }
    }
  };
  const up = () => {
    const d = drag.current;
    if (!d) return;
    drag.current = null;
    if (d.mode === 'box') return setBox(null);
    st.audition(t.id, d.pitch, false);
    touch(null);
    if (d.mode === 'group' && d.orig) {
      for (const k of d.orig.keys()) project.resolveOverlaps(t.id, pat, k);
      project.undoManager.stopCapturing();
      return;
    }
    const n = project.notes(t.id, pat).find(([k]) => k === d.id)?.[1];
    if (d.copy && n) project.copyAutomationSpan(t.id, pat, d.copy.s, d.copy.l, Math.round(n.s - d.copy.s));
    project.resolveOverlaps(t.id, pat, d.id); // the note you just edited wins: no stacked notes
    project.undoManager.stopCapturing();
  };
  const remove = (id: string) => {
    project.deleteNote(t.id, pat, id);
    if (sel === id) setSel(null);
  };
  const copy = () => {
    const ns = (chosen.length ? chosen : notes.filter(([k]) => k === sel)).map(([, v]) => v);
    if (!ns.length) return;
    const at = Math.min(...ns.map((v) => v.s));
    clip = { notes: ns.map((v) => ({ ...v, s: v.s - at })), at, span: Math.max(...ns.map((v) => v.s + v.l)) - at, from: pat };
  };
  /** Paste: right after the copied notes when it is the same pattern (again: after the last paste), else at the same
   *  place; the pasted notes are then the selection, ready to drag. Notes past the pattern's end are left out. One undo step. */
  const paste = () => {
    if (!clip) return;
    const g = q || 1 / 16;
    const again = clip.last && notes.some(([k]) => clip!.last!.ids.includes(k)); // not after an undo
    const start = clip.from !== pat ? clip.at : again ? clip.last!.next : Math.ceil((clip.at + clip.span) / g - 1e-6) * g;
    if (start >= L) return st.toast('No room after these notes: make the pattern longer');
    project.undoManager.stopCapturing();
    const ids: string[] = [];
    project.transact(() => {
      for (const v of clip!.notes) {
        const s = start + v.s;
        if (s >= L) continue;
        const id = project.addNote(t.id, pat, { ...v, s, l: Math.min(v.l, L - s) });
        if (id) ids.push(id);
      }
    });
    for (const id of ids) project.resolveOverlaps(t.id, pat, id);
    project.undoManager.stopCapturing();
    setPicked(ids);
    setSel(null);
    if (clip.from === pat) clip.last = { ids, next: Math.ceil((start + clip.span) / g - 1e-6) * g };
  };
  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const mod = e.ctrlKey || e.metaKey;
    const k = e.key.toLowerCase();
    if (mod && (k === 'a' || k === 'c' || k === 'v')) {
      e.preventDefault();
      if (k === 'a') { setSel(null); setPicked(seen.map(([id]) => id)); }
      else if (k === 'c') copy();
      else paste();
      return;
    }
    if (e.key === 'Escape' && picked.length) {
      e.preventDefault();
      e.stopPropagation(); // Esc clears the selection first; the next one goes back (full size)
      setPicked([]);
      return;
    }
    // the selection, else the note clicked last
    const on = chosen.length ? chosen : notes.filter(([k]) => k === sel);
    if (!on.length) return;
    const ids = on.map(([k]) => k);
    if (e.key === 'Delete' || e.key === 'Backspace') {
      e.preventDefault();
      project.deleteNotes(t.id, pat, ids);
      setPicked([]);
      setSel(null);
      return;
    }
    const g = q || 1 / 16;
    const dx = e.key === 'ArrowLeft' ? -g : e.key === 'ArrowRight' ? g : 0;
    const dr = e.key === 'ArrowUp' ? -1 : e.key === 'ArrowDown' ? 1 : 0;
    if (!dx && !dr) return;
    e.preventDefault();
    if (dx && e.shiftKey) project.transact(() => on.forEach(([k, v]) => project.updateNote(t.id, pat, k, { l: Math.max(g, v.l + dx) })));
    else shift(on, dx, dr);
    for (const k of ids) project.resolveOverlaps(t.id, pat, k);
  };

  // Piano keys: press to hear the note, slide to play the next ones.
  const keyAt = (e: PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    return pitches[Math.max(0, Math.min(rows - 1, Math.floor((e.clientY - r.top) / RH)))];
  };
  const keyOff = () => {
    if (keyHeld.current != null) st.audition(t.id, keyHeld.current, false);
    keyHeld.current = null;
  };
  const keyCol = {
    onPointerDown: (e: PointerEvent<HTMLDivElement>) => {
      if (e.button !== 0) return;
      try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* synthetic pointer (tests) */ }
      keyOff();
      keyHeld.current = keyAt(e);
      st.audition(t.id, keyHeld.current, true);
      e.preventDefault();
    },
    onPointerMove: (e: PointerEvent<HTMLDivElement>) => {
      if (keyHeld.current == null) return;
      const m = keyAt(e);
      if (m === keyHeld.current) return;
      st.audition(t.id, keyHeld.current, false);
      keyHeld.current = m;
      st.audition(t.id, m, true);
    },
    onPointerUp: keyOff,
    onPointerCancel: keyOff,
    onLostPointerCapture: keyOff,
  };

  // Velocity + automation lanes: drag across steps to draw.
  const lane = (kind: 'vel' | 'auto', autoSpec?: { id: string }) => {
    const set = (e: PointerEvent<HTMLDivElement>) => {
      const r = e.currentTarget.getBoundingClientRect();
      const i = Math.max(0, Math.min(L - 1, Math.floor(((e.clientX - r.left - 4) / (r.width - 8)) * L)));
      const v = Math.max(0, Math.min(1, 1 - (e.clientY - r.top - 4) / (r.height - 8)));
      if (kind === 'vel') {
        project.transact(() => {
          for (const [id, n] of project.notes(t.id, pat)) if (Math.floor(n.s) === i) project.updateNote(t.id, pat, id, { v: Math.max(0.05, v) });
        });
      } else if (autoSpec) project.setAutomation(t.id, pat, autoSpec.id, i, e.altKey || e.buttons === 2 ? null : v);
    };
    return {
      onPointerDown: (e: PointerEvent<HTMLDivElement>) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        project.undoManager.stopCapturing();
        set(e);
      },
      onPointerMove: (e: PointerEvent<HTMLDivElement>) => {
        if (e.currentTarget.hasPointerCapture(e.pointerId)) set(e);
      },
      onContextMenu: (e: React.MouseEvent) => e.preventDefault(),
    };
  };

  const minW = { minWidth: KEYW + 160 } as React.CSSProperties; // never scrolls sideways: the whole pattern is always in view
  // The grid's lines, placed exactly like the notes (same % of the width): a line on every Snap step,
  // a medium one on every beat, a bold one on every bar (X.1)
  const stepPx = fitW ? (fitW - KEYW) / L : 40;
  // thin lines only where they stay readable: Snap lines need 5 px, beat lines 5 px per beat
  const unit = q && q >= 0.25 && q * stepPx >= 5 ? q : stepPx >= 5 ? 1 : stepPx * 4 >= 5 ? 4 : BAR;
  const vlines: [number, string][] = [];
  for (let k = 1; k * unit < L - 1e-6; k++) {
    const x = Math.round(k * unit * 1000) / 1000;
    vlines.push([x, x % BAR === 0 ? 'is-bar' : x % 4 === 0 ? 'is-beat' : '']);
  }
  // ruler numbers: every beat when there is room, else every bar, else every 2nd / 4th / 8th bar
  const labelEvery = stepPx * 4 >= 38 ? 4 : [1, 2, 4, 8].map((b) => b * BAR).find((n) => n * stepPx >= 38) ?? BAR * 8;
  return (
    <div className="fwm-rl" style={{ '--fwm-rz': zoom } as React.CSSProperties}>
      <div className="fwm-rtb">
        {patBtns}
        <button type="button" className="fwm-tb fwm-tb--xs fwm-tb--icon" aria-pressed={boxTool} aria-label="Select notes"
          data-tip="Select" data-tip-more="Drag a box around notes, then drag one of them: they all move. Without this: Ctrl+drag. Ctrl+click adds one, Ctrl+A all, Ctrl+C / Ctrl+V copy and paste"
          onClick={() => setBoxTool(!boxTool)}><Icon id="select" /></button>
        {settings}
      </div>
      {tools && picks}
      {patMenu}
      <div className="fwm-rsc fwm-rsc--roll" ref={rollSc} onScroll={(e) => { if (lanesRef.current) lanesRef.current.scrollLeft = e.currentTarget.scrollLeft; }}>
      <div className="fwm-rsc__in" style={minW}>
      <div ref={setPrw} className="fwm-prw" style={{ gridTemplateColumns: `${KEYW}px minmax(0,1fr)` }}>
        {/* the ruler is the table's first row (it stays on top while the rows scroll): same width as the grid */}
        <div className="fwm-ruler__corner" />
        <div className="fwm-ruler" aria-hidden>
          {Array.from({ length: Math.ceil(L / labelEvery) }, (_, b) => {
            const i = b * labelEvery;
            return <span key={i} className={i % BAR === 0 ? 'is-bar' : ''} style={{ left: `${(i / L) * 100}%` }}>{`${Math.floor(i / BAR) + 1}.${(i % BAR) / 4 + 1}`}</span>;
          })}
        </div>
        <div className="fwm-pkeys" aria-label="Piano keys: press to hear a note" {...keyCol}>
          {pitches.map((m) => {
            const cls = (isBlack(m) ? ' is-b' : '') + (m % 12 === 0 ? ' is-c' : '') + (keyed && !inKey(m, key) ? ' is-out' : '') + (isRoot(m, key) ? ' is-root' : '');
            return (
              <div key={m} data-key={m} className={'fwm-pkr' + cls} style={{ height: RH, lineHeight: RH + 'px', fontSize: Math.max(11, Math.min(RH * 0.72, 13 * zoom)) }} title={noteName(m)}>
                {isBlack(m) && !folded && <i className="fwm-pkr__b" />}
                <span className="fwm-pkr__n">{noteName(m)}</span>
              </div>
            );
          })}
        </div>
        <div ref={grid} className="fwm-grid" style={{ height: rows * RH }} tabIndex={0} aria-label={`Piano roll, ${t.name}`}
          onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onKeyDown={onKey}
          onDoubleClick={(e) => { if (e.ctrlKey || e.metaKey) return; /* two quick Ctrl+clicks: pick, unpick */ const el = (e.target as HTMLElement).closest<HTMLElement>('[data-note]'); if (el) remove(el.dataset.note!); }}
          onContextMenu={(e) => { const el = (e.target as HTMLElement).closest<HTMLElement>('[data-note]'); if (el) { e.preventDefault(); if (!e.ctrlKey) remove(el.dataset.note!); } }}>
          {pitches.map((m) => {
            const cls = (isBlack(m) ? ' is-b' : '') + (m % 12 === 0 ? ' is-c' : '') + (keyed && !inKey(m, key) ? ' is-out' : '') + (isRoot(m, key) ? ' is-root' : '');
            return <div key={m} data-m={m} className={'fwm-gr' + cls} style={{ height: RH }} />;
          })}
          {notes.map(([id, n]) => {
            const row = rowOf(n.m);
            if (row < 0) return null;
            const peer = peerNote(id);
            const playingNow = step >= 0 && Math.floor(n.s) === step;
            return (
              <div key={id} data-note={id} title={`${noteName(n.m)} · start ${n.s} · length ${n.l} · velocity ${Math.round(n.v * 100)}%`}
                className={'fwm-nt' + (sel === id ? ' is-sel' : '') + (picked.includes(id) ? ' is-picked' : '') + (peer ? ' is-peer' : '') + (playingNow ? ' is-hit' : '')}
                style={{
                  left: `calc(${(n.s / L) * 100}% + 1px)`, width: `calc(${(n.l / L) * 100}% - 2px)`,
                  top: row * RH + 1, height: RH - 3, opacity: 0.45 + 0.55 * n.v,
                  ...(peer ? { '--fwm-who': peer.user.color } : {}),
                } as React.CSSProperties}>
                {RH >= 18 && <span className="fwm-nt__n" style={{ fontSize: Math.round(Math.min(RH * 0.55, 18)), lineHeight: RH - 3 + 'px' }}>{noteName(n.m)}</span>}
              </div>
            );
          })}
          {vlines.map(([x, cls]) => <div key={x} className={'fwm-vl ' + cls} style={{ left: `${(x / L) * 100}%` }} />)}
          {step >= 0 && <div className="fwm-phd" style={{ left: `${(step / L) * 100}%` }} />}
          {box && (
            <div className="fwm-selbox" aria-hidden="true" style={{
              left: `${(Math.min(box.x0, box.x1) / L) * 100}%`, width: `${(Math.abs(box.x1 - box.x0) / L) * 100}%`,
              top: Math.min(box.r0, box.r1) * RH, height: (Math.abs(box.r1 - box.r0) + 1) * RH,
            }} />
          )}
        </div>
      </div>
      </div>
      </div>
      {hidden > 0 && (
        <p className="fwm-hint" role="status">
          {hidden} note{hidden > 1 ? 's' : ''} outside {keyLabel(key)} hidden while folded.{' '}
          <button type="button" className="fwm-tb fwm-tb--xs" onClick={() => setWs({ fold: false })}>Unfold</button>
        </p>
      )}
      {lanes !== 'none' && (
      <div className="fwm-rsc fwm-rsc--lanes" ref={lanesRef} onScroll={(e) => { if (rollSc.current) rollSc.current.scrollLeft = e.currentTarget.scrollLeft; }}>
      <div style={{ ...minW, paddingRight: gutter }}>
{lanes === 'vel' && (<>
      <div className="fwm-lanehead" style={{ marginLeft: KEYW }}>Velocity</div>
      <div className="fwm-abars" style={{ marginLeft: KEYW, gridTemplateColumns: `repeat(${L}, minmax(0, 1fr))` }} aria-label="Velocity lane" {...lane('vel')}>
        {Array.from({ length: L }, (_, i) => {
          const n = notes.find(([, x]) => Math.floor(x.s) === i)?.[1];
          return <div key={i} className="fwm-ab is-vel"><i style={{ height: `${n ? Math.round(n.v * 100) : 0}%` }} /></div>;
        })}
      </div>
</>)}
{lanes === 'auto' && auto.specs.length > 0 && (<>
      <AutoHead project={project} t={t} a={auto} setAdding={setAdding} style={{ marginLeft: KEYW }} />
      {autoLanes.map(({ p, v: auto }) => (
        <div key={p.id} className="fwm-alane">
          <div className="fwm-lanehead fwm-lanehead--lane" style={{ marginLeft: KEYW }}>
            <span>{autoName(p)}</span>
            <button type="button" className="fwm-tb fwm-tb--xs" aria-label={`Clear ${autoName(p)} automation`}
              onClick={() => {
                if (adding === p.id) setAdding(null);
                project.clearAutomation(t.id, pat, p.id);
              }}>Clear</button>
          </div>
          <div className="fwm-abars" style={{ marginLeft: KEYW, gridTemplateColumns: `repeat(${L}, minmax(0, 1fr))` }} aria-label={`Automation lane for ${p.label}`} {...lane('auto', p)}>
            {auto.map((x, i) => (
              <div key={i} className={'fwm-ab' + (step === i ? ' is-now' : '')} title={x == null ? 'No automation' : formatParam(p, x)}>
                {x != null && <i style={{ height: `${Math.round(x * 100)}%` }} />}
              </div>
            ))}
          </div>
        </div>
      ))}
</>)}
      </div>
      </div>
      )}
    </div>
  );
}

/** Pattern length, typed in bars (1.5 = a bar and a half; steps are 1/16 of a bar). Enter or leaving the
 *  field applies it; Escape puts it back. */
function LenInput({ steps, max = MAX_LEN, onCommit }: { steps: number; max?: number; onCommit(steps: number): void }) {
  const shown = String(Math.round((steps / BAR) * 1000) / 1000);
  const [v, setV] = useState(shown);
  const commit = () => {
    const bars = Number(v.replace(',', '.'));
    if (!Number.isFinite(bars) || bars <= 0) return setV(shown);
    const n = Math.max(1, Math.min(max, Math.round(bars * BAR)));
    if (n !== steps) onCommit(n);
    else setV(shown);
  };
  return (
    <input className="fwm-lenin" inputMode="decimal" aria-label="Pattern length in bars" value={v} size={4}
      title={`Length in bars (1.5 = a bar and a half; up to ${max / BAR})`}
      onChange={(e) => setV(e.target.value)} onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
        else if (e.key === 'Escape') {
          setV(shown);
          (e.target as HTMLInputElement).blur();
        }
      }} />
  );
}

/** ⚙ in the Piano roll's toolbar (#14): the view's own settings (Snap, Fold, zoom, Lanes), so the toolbar keeps
 *  one row: 🗑 + Pattern ▾ ⚙. They change how you see and edit, not the pattern (that's the Pattern menu). */
function RollSettings(p: {
  drums?: boolean; snap: string; setSnap(v: string): void; fold: boolean; setFold(v: boolean): void; keyed: boolean; keyName: string;
  zoom: number; setZoom(z: number): void; lanes: 'none' | 'vel' | 'auto'; setLanes(v: 'none' | 'vel' | 'auto'): void; autoLabel: string | null;
}) {
  const pop = usePop();
  const zi = ZOOMS.indexOf(p.zoom);
  return (
    <div className="fwm-pop" ref={pop.box}>
      <button type="button" className="fwm-tb fwm-tb--xs fwm-tb--icon" aria-haspopup="dialog" aria-expanded={pop.open} aria-label="Piano roll settings"
        data-tip="Settings" data-tip-more={p.drums ? 'Zoom, lanes' : 'Snap, fold to the song key, zoom, lanes'} onClick={() => pop.setOpen(!pop.open)}><Icon id="gear" /></button>
      {pop.open && (
        <div className="fwm-popbox fwm-rset" style={pop.fixedAt(pop.box.current, 260)} role="dialog" aria-label="Piano roll settings">
          {!p.drums && (<>
          <span className="fwm-rset__k">Snap</span>
          <select value={p.snap} aria-label="Snap when editing" autoFocus onChange={(e) => p.setSnap(e.target.value)}>
            {Object.keys(QUANT).map((k) => <option key={k}>{k}</option>)}
          </select>
          <span className="fwm-rset__k">Fold</span>
          <button type="button" className="fwm-tb fwm-tb--xs" aria-pressed={p.fold && p.keyed} disabled={!p.keyed} aria-label="Fold to the song key"
            data-tip={p.keyed ? `Only the notes in ${p.keyName}` : 'Pick a song key first (top bar)'} onClick={() => p.setFold(!p.fold)}>
            {p.fold && p.keyed ? 'On' : 'Off'}
          </button>
          </>)}
          <span className="fwm-rset__k">Zoom</span>
          <span className="fwm-zoom" role="group" aria-label="Zoom the Piano roll">
            <button type="button" className="fwm-zoom__b" aria-label="Zoom out" disabled={zi <= 0} onClick={() => p.setZoom(ZOOMS[Math.max(0, zi - 1)])}>−</button>
            <span className="fwm-zoom__v" data-tip={p.drums ? 'Row size' : 'Key size'}
              data-tip-more={p.drums ? 'Taller pad rows; they always fill the view' : '100% shows 2 octaves, 300% 8 keys; the whole pattern always fits across'}>
              <Icon id="search" />{Math.round(p.zoom * 100)}%</span>
            <button type="button" className="fwm-zoom__b" aria-label="Zoom in" disabled={zi >= ZOOMS.length - 1} onClick={() => p.setZoom(ZOOMS[Math.min(ZOOMS.length - 1, zi + 1)])}>+</button>
          </span>
          <span className="fwm-rset__k">Lanes</span>
          <select value={p.lanes} aria-label="Lanes under the Piano roll" onChange={(e) => p.setLanes(e.target.value as 'none' | 'vel' | 'auto')}>
            <option value="none">Hidden</option>
            <option value="vel">Velocity</option>
            {p.autoLabel && <option value="auto">{p.autoLabel}</option>}
          </select>
        </div>
      )}
    </div>
  );
}

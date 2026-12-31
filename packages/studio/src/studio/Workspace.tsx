// The window layout: 2×2 resizable panels. Three always show the same (Song arrangement, Device, Piano roll); the bottom
// right one shows what its 👁 says. Which instrument Device and Piano roll show is chosen in the Song arrangement. It belongs to this user only
// (saved in their browser), so rearranging never changes anyone else's screen.
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type PointerEvent } from 'react';
import type { Peer } from '../collab/presence';
import { DeviceView } from './views/DeviceView';
import { Icon, type IconId } from './icons';
import { usePop } from './usePop';
import type { OpenView, ViewId } from './nav';
import { LibraryView } from './views/LibraryView';
import { FxWhose } from './views/FxRack';
import { FxView, MixerView } from './views/MixerView';
import { ScopeView } from './views/ScopeView';
import { RollView } from './views/RollView';
import { SeqView } from './views/SeqView';

const VIEWS: Record<ViewId, string> = { seq: 'Song arrangement', roll: 'Piano roll', device: 'Device', mixer: 'Mixer', fx: 'Effects', scope: 'Scope', library: 'Library' };
const VIEW_ICON: Record<ViewId, IconId> = { seq: 'vSeq', roll: 'vRoll', device: 'vDevice', mixer: 'vMixer', fx: 'vFx', scope: 'vScope', library: 'vLibrary' };

/** Three panels never change what they show: the song, the instrument chosen in it, and its notes. The fourth shows one of OTHER. */
const FIXED = ['seq', 'device', 'roll'] as const;
const OTHER = ['library', 'mixer', 'fx', 'scope'] as const;
type Other = (typeof OTHER)[number];
const isOther = (v: unknown): v is Other => OTHER.includes(v as Other);
const viewsOf = (L: Layout): ViewId[] => [...FIXED, L.other];

interface Layout {
  /** What the bottom right panel shows. */
  other: Other;
  c1: number;
  r1: number;
  max: number;
}
const DEFAULT: Layout = { other: 'library', c1: 48, r1: 46, max: -1 };

function load(key: string): Layout {
  try {
    const j = JSON.parse(localStorage.getItem(key) || 'null');
    if (!j) return DEFAULT;
    // before 2026-12-30 every panel could show anything (`views`): keep the sizes, and what was in the last panel if it still can be
    const old: unknown[] = Array.isArray(j.views) ? [j.views[3], ...j.views] : [];
    const num = (v: unknown, lo: number, hi: number, d: number) => (typeof v === 'number' && v >= lo && v <= hi ? v : d);
    return { other: [j.other, ...old].find(isOther) ?? DEFAULT.other, c1: num(j.c1, 22, 78, DEFAULT.c1), r1: num(j.r1, 18, 82, DEFAULT.r1), max: old.length ? -1 : num(j.max, -1, 3, -1) };
  } catch {
    /* ignore */
  }
  return DEFAULT;
}

export function WorkspaceGrid({ userId, peers }: { userId: string; peers: Peer[] }) {
  const key = `fwm.layout.${userId}`;
  const [L, setL] = useState<Layout>(() => load(key));
  // Where Esc / ← goes back to: the layouts before each double-click that went somewhere full size.
  // Any change made by hand (a panel's view, Tab) forgets them, so Back never surprises.
  const [trail, setTrail] = useState<{ layout: Layout; from: ViewId }[]>([]);
  const save = useCallback(
    (next: Layout, keepTrail = false) => {
      if (!keepTrail) setTrail([]);
      setL(next);
      try {
        localStorage.setItem(key, JSON.stringify(next));
      } catch {
        /* ignore */
      }
    },
    [key],
  );
  const grid = useRef<HTMLDivElement>(null);
  const drag = useRef<'v' | 'h' | null>(null);
  const live = useRef(L);
  live.current = L;
  // Tab zooms: out from a full-size panel to all four, then back into the same one. With nothing to go back
  // to, Tab brings the panel under the mouse to full size. Only while the mouse is over the panels (and not
  // typing), so Tab still moves the keyboard focus everywhere else.
  const over = useRef(-1);
  const back = useRef(-1);
  const [zoom, setZoom] = useState<'in' | 'out' | null>(null);
  useEffect(() => {
    const kd = (e: KeyboardEvent) => {
      if (e.key !== 'Tab' || e.shiftKey || e.ctrlKey || e.metaKey || e.altKey || over.current < 0) return;
      if ((e.target as HTMLElement).closest?.('input:not([type=range]), textarea, select, [contenteditable=true]')) return;
      e.preventDefault();
      if (e.repeat) return;
      const cur = live.current;
      if (cur.max >= 0) {
        back.current = cur.max;
        save({ ...cur, max: -1 });
        setZoom('out');
      } else {
        const i = back.current >= 0 ? back.current : over.current;
        back.current = -1;
        save({ ...cur, max: i });
        setZoom('in');
      }
    };
    addEventListener('keydown', kd, true);
    // something asks for a view (nav.ts: double-click a pattern → the Piano roll): show it, bring it forward;
    // with full, at full size, remembering the way back
    const openView = (e: Event) => {
      const d = (e as CustomEvent<OpenView | ViewId>).detail;
      const { view: v, full } = typeof d === 'string' ? { view: d, full: false } : d;
      if (!(v in VIEWS)) return;
      const cur = live.current;
      const at = FIXED.indexOf(v as (typeof FIXED)[number]);
      const i = at < 0 ? 3 : at, other = isOther(v) ? v : cur.other;
      if (full) {
        if (cur.max === i && other === cur.other) return; // already there
        const from = viewsOf(cur)[cur.max >= 0 ? cur.max : over.current] ?? 'seq';
        setTrail((t) => [...t, { layout: cur, from }]);
        back.current = -1;
        setZoom('in');
        return save({ ...cur, other, max: i }, true);
      }
      if (cur.max >= 0 && cur.max !== i) back.current = cur.max; // Tab goes back to where you were
      save({ ...cur, other, max: cur.max >= 0 ? i : -1 }, true);
    };
    const reset = () => save(DEFAULT);
    addEventListener('fwm:reset-layout', reset);
    addEventListener('fwm:open-view', openView);
    return () => {
      removeEventListener('keydown', kd, true);
      removeEventListener('fwm:open-view', openView);
      removeEventListener('fwm:reset-layout', reset);
    };
  }, [save]);

  // Esc (or ←) goes back along the trail. Pop-ups and fields that use Esc themselves mark it handled first.
  const goBack = useCallback(() => {
    const last = trail[trail.length - 1];
    if (!last) return;
    setTrail(trail.slice(0, -1));
    setZoom('out');
    save(last.layout, true);
  }, [trail, save]);
  useEffect(() => {
    if (!trail.length) return;
    const kd = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      if ((e.target as HTMLElement).closest?.('input, textarea, select, [contenteditable=true]')) return;
      if (document.querySelector('.fwm-app [role=dialog], .fwm-app [role=menu], [aria-modal=true]')) return;
      e.preventDefault();
      goBack();
    };
    addEventListener('keydown', kd);
    return () => removeEventListener('keydown', kd);
  }, [trail.length, goBack]);
  const backTo = trail.length ? trail[trail.length - 1].from : null;
  // Each view keeps the badge's corner free with --fwm-ph-w (and --fwm-ph-b, its bottom). Measured, not a guess:
  // the badge grows (the back chip, a long instrument name) and a guess let it cover the manual's title (round 9).
  useLayoutEffect(() => {
    const g = grid.current;
    if (!g || typeof ResizeObserver === 'undefined') return;
    // set in the next frame: setting it inside the observer reflows the view at once ("ResizeObserver loop")
    let raf = 0;
    const ro = new ResizeObserver((es) => {
      const hs = es.map((e) => e.target as HTMLElement);
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        for (const h of hs) {
          const w = h.offsetWidth + 'px', b = h.offsetTop + h.offsetHeight + 'px', pane = h.parentElement;
          if (pane && pane.style.getPropertyValue('--fwm-ph-w') !== w) pane.style.setProperty('--fwm-ph-w', w);
          if (pane && pane.style.getPropertyValue('--fwm-ph-b') !== b) pane.style.setProperty('--fwm-ph-b', b); // its bottom edge
        }
      });
    });
    g.querySelectorAll<HTMLElement>(':scope > .fwm-pane > .fwm-ph').forEach((h) => ro.observe(h));
    return () => { ro.disconnect(); cancelAnimationFrame(raf); };
  }, []);

  const splitDown = (which: 'v' | 'h') => (e: PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = which;
  };
  const splitMove = (e: PointerEvent<HTMLDivElement>) => {
    if (!drag.current || !grid.current) return;
    const r = grid.current.getBoundingClientRect();
    const cur = live.current;
    if (drag.current === 'v') setL({ ...cur, c1: Math.round(Math.max(22, Math.min(78, ((e.clientX - r.left) / r.width) * 100))) });
    else setL({ ...cur, r1: Math.round(Math.max(18, Math.min(82, ((e.clientY - r.top) / r.height) * 100))) });
  };
  const splitUp = () => {
    if (drag.current) save(live.current);
    drag.current = null;
  };

  return (
    <div ref={grid} className={'fwm-ws' + (L.max >= 0 ? ' is-max' : '') + (zoom ? ' is-zoom-' + zoom : '')} onAnimationEnd={() => setZoom(null)}
      onPointerLeave={() => (over.current = -1)} style={{ '--c1': L.c1 + '%', '--r1': L.r1 + '%' } as CSSProperties}>
      {viewsOf(L).map((v, i) => (
        <section key={i} className={'fwm-pane' + (v === 'fx' ? ' has-inst' : '') + (L.max === i ? ' is-maxed' : '')} data-i={i} aria-label={VIEWS[v]}
          onPointerMove={() => (over.current = i)} onPointerEnter={() => (over.current = i)}>
          <header className="fwm-ph">
            {backTo && L.max === i && (
              <button type="button" className="fwm-back" aria-label={`Back to ${VIEWS[backTo]}`} data-tip={`Back to ${VIEWS[backTo]}`} data-tip-key="Esc" onClick={goBack}>
                <Icon id="back" />
              </button>
            )}
            <ViewPicker panel={i} view={v} onFull={() => {
              const cur = live.current;
              back.current = -1;
              save({ ...cur, max: cur.max === i ? -1 : i });
              setZoom(cur.max === i ? 'out' : 'in');
            }} onPick={i === 3 ? (other) => save({ ...L, other }) : undefined} />
            {v === 'fx' && <FxWhose />}
          </header>
          <div className={'fwm-pb' + (v === 'seq' || v === 'roll' || v === 'mixer' || v === 'fx' || v === 'scope' ? ' is-blue' : '')}>
            {v === 'seq' && <SeqView peers={peers} />}
            {v === 'roll' && <RollView peers={peers} />}
            {v === 'device' && <DeviceView peers={peers} full={L.max === i} />}
            {v === 'mixer' && <MixerView peers={peers} expanded={L.max === i} />}
            {v === 'fx' && <FxView peers={peers} />}
            {v === 'scope' && <ScopeView />}
            {v === 'library' && <LibraryView />}
          </div>
        </section>
      ))}
      <div className="fwm-split fwm-split--v" role="separator" aria-orientation="vertical" aria-label="Resize columns"
        onPointerDown={splitDown('v')} onPointerMove={splitMove} onPointerUp={splitUp} onPointerCancel={splitUp} />
      <div className="fwm-split fwm-split--h" role="separator" aria-orientation="horizontal" aria-label="Resize rows"
        onPointerDown={splitDown('h')} onPointerMove={splitMove} onPointerUp={splitUp} onPointerCancel={splitUp} />
    </div>
  );
}


/** The eye at the start of a panel header. Double-click: full size and back. Where the panel can change (`onPick`), a click
 *  opens the views it can show, as tiles (like the ☰ menu). */
function ViewPicker({ panel, view, onPick, onFull }: { panel: number; view: ViewId; onPick?(v: Other): void; onFull(): void }) {
  const pop = usePop();
  return (
    <div className="fwm-pop" ref={pop.box}>
      <button type="button" className="fwm-ib fwm-ib--view" aria-haspopup={onPick && 'dialog'} aria-expanded={onPick && pop.open} aria-label={`Panel ${panel + 1} view: ${VIEWS[view]}`}
        data-tip={VIEWS[view]} data-tip-more={(onPick ? 'Click: show something else here · double-click' : 'Double-click') + ': full size and back (or Tab)'}
        onClick={(e) => {
          // the second click of a double-click: full size (or back), for every view, without a keyboard (#20). On a panel that
          // never changes a single click does nothing; Enter on it (detail 0: no mouse) is the keyboard's way.
          if (e.detail >= 2 || (!onPick && e.detail === 0)) { pop.setOpen(false); onFull(); } else if (onPick) pop.setOpen(!pop.open);
        }}>
        <Icon id="eye" />
      </button>
      {onPick && pop.open && (
        <div className="fwm-popbox fwm-menu fwm-views" style={pop.fixedAt(pop.box.current)} role="dialog" aria-label={`Panel ${panel + 1}: show`}>
          <div className="fwm-menu__tiles">
            {OTHER.map((id) => (
              <button key={id} type="button" aria-pressed={id === view} aria-label={VIEWS[id]}
                onClick={() => { pop.setOpen(false); if (id !== view) onPick(id); }}>
                <Icon id={VIEW_ICON[id]} /><span>{VIEWS[id]}</span>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

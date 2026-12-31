// Makes a whole view fit its panel (UI rule 5: everything fits, and fills).
//   width = 'content': its own size, shrunk until all of it shows, or grown up to `max` into a big panel (the
//     arrangement: every TRACK; it stops at `min` and the panel scrolls)
//   width = a number (fill): laid out that wide and scaled to the panel's width, down on a small panel and up (to
//     `max`) on a big screen, then shrunk more if it is taller than the panel; given the panel's whole height at that
//     scale, so the instrument's main area grows into it (an instrument). On a big monitor an instrument gets bigger,
//     not wider (stretched knobs and an empty band under keys that stopped growing).
// --fit-k on the inner box is the scale, so floating things (the panel's badge) can be kept clear of in CSS.
import { useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';

export function Fit({ width, min = 0.2, max = 2, children }: { width: number | 'content'; min?: number; max?: number; children: ReactNode }) {
  const outer = useRef<HTMLDivElement>(null);
  const inner = useRef<HTMLDivElement>(null);
  const fill = typeof width === 'number';
  const [g, setG] = useState<{ k: number; w?: number; h?: number; oh?: number }>({ k: 1 });
  useLayoutEffect(() => {
    const o = outer.current, i = inner.current;
    if (!o || !i || typeof ResizeObserver === 'undefined') return;
    const box = (o.closest('.fwm-pb') as HTMLElement | null) ?? o.parentElement!;
    const fit = () => {
      // layout sizes, not getBoundingClientRect: the panels' zoom animation scales them while it runs
      const aw = o.clientWidth;
      let top = 0;
      for (let e: HTMLElement | null = o; e && e !== box; e = e.offsetParent as HTMLElement | null) top += e.offsetTop;
      const ah = box.clientHeight - top;
      if (aw <= 0 || ah <= 0) return;
      if (fill) {
        // the largest scale whose layout (aw / k wide) is no taller than the panel. Measured on the element itself.
        // Searched, not shrunk step by step: a wider layout can be much shorter (sections that wrapped onto a second
        // row go back to one), so the first overshoot must not stick (Basalt with its SEND knobs, round 5).
        // --fit-k is set to the candidate too: CSS inside reads it (the header keeps the badge's corner free with
        // calc(… / var(--fit-k))), so measuring with the previous scale gave a wrong height and a scale that depended
        // on what was shown before (e.g. 0.86 or 0.88 for the same Opal).
        const fits = (k: number) => {
          i.style.setProperty('--fit-k', String(k));
          i.style.width = aw / k + 'px';
          i.style.height = 'auto';
          const nh = (i.firstElementChild as HTMLElement | null)?.scrollHeight ?? i.scrollHeight;
          return nh * k <= ah + 1;
        };
        let k = Math.max(min, Math.min(max, aw / width));
        if (!fits(k)) {
          let lo = min, hi = k;
          for (let n = 0; n < 9; n++) {
            const mid = (lo + hi) / 2;
            if (fits(mid)) lo = mid; else hi = mid;
          }
          k = lo;
        }
        i.style.setProperty('--fit-k', String(k));
        i.style.width = aw / k + 'px'; // what React sets too (it may skip the render when nothing changed)
        i.style.height = ah / k + 'px';
        setG((p) => (p.k === k && p.w === aw / k && p.h === ah / k ? p : { k, w: aw / k, h: ah / k, oh: ah }));
      } else {
        const nw = i.offsetWidth, nh = i.offsetHeight;
        const k = Math.max(min, Math.min(max, aw / nw, ah / nh));
        setG((p) => (p.k === k && p.oh === Math.ceil(nh * k) ? p : { k, oh: Math.ceil(nh * k) }));
      }
    };
    // Refit when the panel resizes, and (fill) when the instrument's own pieces change size without the panel
    // changing: a modulation row added, SEND knobs arriving, a preset name, another instrument shown in the same panel.
    // Its direct children are watched (their sizes follow their content); a refit that lands on the same scale
    // leaves them unchanged, so this settles. One refit per frame.
    let raf = 0;
    const later = () => { if (!raf) raf = requestAnimationFrame(() => { raf = 0; fit(); watch(); }); };
    const ro = new ResizeObserver(later);
    const mo = new MutationObserver(later);
    const watch = () => {
      if (!fill || !i.firstElementChild) return;
      for (const c of i.firstElementChild.children) ro.observe(c);
      mo.observe(i.firstElementChild, { childList: true }); // a piece added while the others keep their size (Agate's keys)
    };
    fit();
    ro.observe(box);
    if (fill) { watch(); mo.observe(i, { childList: true }); } else ro.observe(i);
    return () => { ro.disconnect(); mo.disconnect(); cancelAnimationFrame(raf); };
  }, [width, min, max, fill]);
  return (
    <div ref={outer} className={'fwm-fit' + (fill ? ' fwm-fit--fill' : '')} style={{ height: g.oh }}>
      <div ref={inner} className="fwm-fit__in"
        style={{ width: fill ? g.w : 'max-content', height: fill ? g.h : undefined, transform: g.k !== 1 ? `scale(${g.k})` : undefined, '--fit-k': g.k } as CSSProperties}>
        {children}
      </div>
    </div>
  );
}

// Makes a whole view fit its panel (UI rule 5: everything fits, and fills).
//   width = 'content': its own size, shrunk until all of it shows (the arrangement: every TRACK, smaller)
//   width = a number (fill): laid out at least that wide, shrunk only when the panel is narrower, and then given
//     the panel's whole height at that scale, so the instrument's main area grows into it (an instrument).
// --fit-k on the inner box is the scale, so floating things (the panel's badge) can be kept clear of in CSS.
import { useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';

export function Fit({ width, min = 0.2, children }: { width: number | 'content'; min?: number; children: ReactNode }) {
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
        // start from the width; if the instrument is still taller than the panel (nothing in it stretches),
        // shrink more until its height fits too. Measured on the element itself, a few rounds (a wider layout is shorter).
        let k = Math.max(min, Math.min(1, aw / width));
        for (let n = 0; n < 4; n++) {
          i.style.width = aw / k + 'px';
          i.style.height = 'auto';
          const nh = (i.firstElementChild as HTMLElement | null)?.scrollHeight ?? i.scrollHeight;
          const kh = ah / nh;
          if (kh >= k - 0.005) break;
          k = Math.max(min, kh);
        }
        i.style.width = aw / k + 'px'; // what React sets too (it may skip the render when nothing changed)
        i.style.height = ah / k + 'px';
        setG((p) => (p.k === k && p.w === aw / k && p.h === ah / k ? p : { k, w: aw / k, h: ah / k, oh: ah }));
      } else {
        const nw = i.offsetWidth, nh = i.offsetHeight;
        const k = Math.max(min, Math.min(1, aw / nw, ah / nh));
        setG((p) => (p.k === k && p.oh === Math.ceil(nh * k) ? p : { k, oh: Math.ceil(nh * k) }));
      }
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(box);
    if (!fill) ro.observe(i);
    return () => ro.disconnect();
  }, [width, min, fill]);
  return (
    <div ref={outer} className={'fwm-fit' + (fill ? ' fwm-fit--fill' : '')} style={{ height: g.oh }}>
      <div ref={inner} className="fwm-fit__in"
        style={{ width: fill ? g.w : 'max-content', height: fill ? g.h : undefined, transform: g.k < 1 ? `scale(${g.k})` : undefined, '--fit-k': g.k } as CSSProperties}>
        {children}
      </div>
    </div>
  );
}

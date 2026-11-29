// Shrinks what it holds so all of it shows in the panel: a small panel shows the whole instrument or the
// whole Song arrangement, smaller, instead of cutting it off. Never grows it past its own size.
//   width = a number: lay it out that wide (at least the space there is), then shrink to fit (an instrument)
//   width = 'content': its own width (the arrangement: as wide as its instruments)
import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';

export function Fit({ width, min = 0.2, children }: { width: number | 'content'; min?: number; children: ReactNode }) {
  const outer = useRef<HTMLDivElement>(null);
  const inner = useRef<HTMLDivElement>(null);
  const [k, setK] = useState(1);
  const [w, setW] = useState<number | undefined>(typeof width === 'number' ? width : undefined);
  const [h, setH] = useState<number | undefined>(undefined);
  const [sw, setSw] = useState<number | undefined>(undefined);
  useLayoutEffect(() => {
    const o = outer.current, i = inner.current;
    if (!o || !i || typeof ResizeObserver === 'undefined') return;
    const box = (o.closest('.fwm-pb') as HTMLElement | null) ?? o.parentElement!;
    const fit = () => {
      const aw = o.clientWidth;
      const ah = box.getBoundingClientRect().bottom - o.getBoundingClientRect().top - 8;
      if (aw <= 0 || ah <= 0) return;
      const nw = typeof width === 'number' ? Math.max(width, aw) : i.offsetWidth;
      if (typeof width === 'number') setW(nw);
      const nh = i.offsetHeight;
      const s = Math.max(min, Math.min(1, aw / nw, ah / nh));
      setK(s);
      setH(Math.ceil(nh * s));
      setSw(s < 1 ? Math.ceil(nw * s) : undefined);
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(box);
    ro.observe(i);
    return () => ro.disconnect();
  }, [width, min]);
  return (
    <div ref={outer} className="fwm-fit" style={{ height: h }}>
      <div className="fwm-fit__box" style={{ width: sw, margin: typeof width === 'number' ? '0 auto' : undefined }}>
      <div ref={inner} className="fwm-fit__in" style={{ width: typeof width === 'number' ? w : 'max-content', transform: k < 1 ? `scale(${k})` : undefined }}>
        {children}
      </div>
      </div>
    </div>
  );
}

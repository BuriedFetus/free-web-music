// The small settings a click on a thing in a drawn face opens (SNAP, Vitriol): beside what was clicked, always inside the
// scene (contract N1), closed by a click elsewhere or Esc.
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type RefObject } from 'react';

export function useBeside(o: {
  /** Where it was opened, in scene pixels; null = shut. */
  at: { x: number; y: number } | null;
  scene: RefObject<HTMLElement | null>;
  canvas: RefObject<HTMLElement | null>;
  /** The scene's width in its own pixels. */
  width: number;
  close(): void;
  /** What changes its size while it is open. */
  sized: unknown;
}) {
  const el = useRef<HTMLDivElement>(null);
  const [style, setStyle] = useState<CSSProperties>({ visibility: 'hidden' });
  const { at, width } = o;
  useLayoutEffect(() => {
    const p = el.current, w = o.scene.current;
    if (!at || !p || !w) return;
    const sw = w.offsetWidth, sh = w.offsetHeight, k = sw / width; // layout pixels (contract N1, N2)
    const above = at.y * k - p.offsetHeight - 10;
    setStyle({ left: Math.max(6, Math.min(sw - p.offsetWidth - 6, at.x * k - p.offsetWidth / 2)), top: Math.max(6, Math.min(sh - p.offsetHeight - 66, above < 6 ? at.y * k + 90 : above)) });
  }, [at, width, o.sized]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!at) return setStyle({ visibility: 'hidden' });
    const down = (e: PointerEvent) => {
      if (!el.current?.contains(e.target as Node) && e.target !== o.canvas.current) o.close();
    };
    const esc = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      o.close();
    };
    addEventListener('pointerdown', down, true);
    addEventListener('keydown', esc, true);
    return () => {
      removeEventListener('pointerdown', down, true);
      removeEventListener('keydown', esc, true);
    };
  }, [at]); // eslint-disable-line react-hooks/exhaustive-deps
  return { ref: el, style };
}

// A pop-up that closes on a click outside it or on Escape (the top bar's and the panel headers' pop-ups).
import { useEffect, useRef, useState, type CSSProperties } from 'react';

export function usePop() {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const down = (e: PointerEvent) => !box.current?.contains(e.target as Node) && setOpen(false);
    const esc = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.preventDefault(); // the panels' Esc (go back) waits for the next one
      setOpen(false);
    };
    addEventListener('pointerdown', down, true);
    addEventListener('keydown', esc, true);
    return () => {
      removeEventListener('pointerdown', down, true);
      removeEventListener('keydown', esc, true);
    };
  }, [open]);
  return { open, setOpen, box, fixedAt };
}

/** Where a pop-up goes when its parent clips (a panel header): fixed to the window, under the button,
 *  kept inside the window. */
function fixedAt(box: HTMLElement | null, width = 480): CSSProperties {
  if (!box) return {};
  const r = box.getBoundingClientRect();
  return { position: 'fixed', top: r.bottom + 6, left: Math.max(8, Math.min(r.left, innerWidth - width - 8)) };
}

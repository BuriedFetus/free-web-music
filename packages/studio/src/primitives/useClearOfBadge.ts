// A drawn face that fills its panel, clear of the studio's badge (the instrument's name and the people, over the panel's
// top left corner; it keeps its size on screen while the face is scaled). The face's own top strip may lie under it.
import { useLayoutEffect, useState, type CSSProperties, type RefObject } from 'react';

export interface Room { w: number; h: number }
/** Where a picture of `ratio` (width / height) goes: in the middle when that is clear, else in the far corner, else a little smaller. `strip`: the free band along its top, as a part of its width. */
export function placeFace(room: Room, badge: { r: number; b: number } | null, ratio: number, strip: number): { width: number; end: boolean } {
  const full = Math.min(room.w, room.h * ratio);
  if (!badge) return { width: full, end: false };
  const clear = (part: number) => (room.w - full) * part >= badge.r || (room.h - full / ratio) * part + strip * full >= badge.b;
  if (clear(0.5)) return { width: full, end: false };
  if (clear(1)) return { width: full, end: true };
  const beside = room.w - badge.r, below = (room.h - badge.b) / (1 / ratio - strip);
  return { width: Math.min(full, Math.max(beside, below)), end: true };
}

/** Styles for the room (alignment) and the face in it (width), measured again whenever the panel changes. */
export function useClearOfBadge(room: RefObject<HTMLElement | null>, ratio: number, strip: number): { room?: CSSProperties; face?: CSSProperties } {
  const [at, setAt] = useState<{ width: number; end: boolean } | null>(null);
  useLayoutEffect(() => {
    const el = room.current, pane = el?.closest<HTMLElement>('.fwm-pane'), ph = pane?.querySelector<HTMLElement>(':scope > .fwm-ph');
    if (!el || !pane || !ph || typeof ResizeObserver === 'undefined') return;
    const see = () => {
      const r = el.getBoundingClientRect(), b = ph.getBoundingClientRect(), k = el.offsetWidth ? r.width / el.offsetWidth : 0;
      if (!k || !el.offsetHeight) return;
      const over = b.right > r.left && b.bottom > r.top;
      const n = placeFace({ w: el.offsetWidth, h: el.offsetHeight }, over ? { r: (b.right - r.left) / k + 4, b: (b.bottom - r.top) / k + 4 } : null, ratio, strip);
      setAt((o) => (o && o.end === n.end && Math.abs(o.width - n.width) < 0.5 ? o : n));
    };
    see();
    const ro = new ResizeObserver(see);
    for (const x of [el, pane, ph]) ro.observe(x);
    // a new scale changes no layout size, so no ResizeObserver sees it; and the panel's zoom animation moves everything while it runs
    const mo = new MutationObserver(see), fit = el.closest('.fwm-fit__in');
    if (fit) mo.observe(fit, { attributes: true, attributeFilter: ['style'] });
    const ends = ['animationend', 'transitionend'] as const;
    for (const e of ends) pane.addEventListener(e, see);
    return () => { ro.disconnect(); mo.disconnect(); for (const e of ends) pane.removeEventListener(e, see); };
  }, [room, ratio, strip]);
  return at ? { room: { placeItems: at.end ? 'end' : 'center' }, face: { width: at.width } } : {};
}

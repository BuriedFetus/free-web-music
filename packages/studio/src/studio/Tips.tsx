// Tooltips for the whole studio, from one place. Any element with data-tip="Title" gets one (plus
// data-tip-more="a line of detail" and data-tip-key="Space" for its shortcut); nothing else to wire up.
// Timing follows the usual guidance: shows after 450 ms of hovering, at once while you slide to a
// neighbour (within 700 ms of the last one), at once on keyboard focus, and after a 500 ms press on touch.
// The element keeps its aria-label: the tip is for eyes, the label for screen readers.
// A face drawn on a canvas (VA_BEER's bar) has no element per control: it names the part under the pointer with
// `showRegionTip` (a box on screen and its words), and the same tip shows, with the same timing.
import { useEffect, useRef, useState } from 'react';

const DELAY = 450;

/** A tip for a part of a canvas face: `rect` is where that part is on screen; null = the pointer left it. */
export interface RegionTip {
  title: string;
  more?: string;
  rect: { left: number; top: number; width: number; height: number };
}
export function showRegionTip(t: RegionTip | null) {
  dispatchEvent(new CustomEvent<RegionTip | null>('fwm:tip', { detail: t }));
}
const WARM = 700;
const PRESS = 500;

interface Shown {
  title: string;
  more: string | null;
  key: string | null;
  x: number;
  y: number;
  above: boolean;
}

export function Tips() {
  const [tip, setTip] = useState<Shown | null>(null);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let timer = 0;
    let cur: HTMLElement | null = null;
    let lastHide = -Infinity;
    let pressed = false; // a touch press that showed the tip: its click must not also press the button
    const show = (el: HTMLElement, byPress = false) => {
      if (!el.isConnected || !el.dataset.tip) return;
      pressed = byPress;
      const r = el.getBoundingClientRect();
      const above = r.bottom + 90 > innerHeight;
      setTip({ title: el.dataset.tip, more: el.dataset.tipMore ?? null, key: el.dataset.tipKey ?? null, x: r.left + r.width / 2, y: above ? r.top - 8 : r.bottom + 8, above });
    };
    const hide = () => {
      clearTimeout(timer);
      if (cur) lastHide = performance.now();
      cur = null;
      setTip(null);
    };
    const start = (el: HTMLElement, wait: number, byPress = false) => {
      clearTimeout(timer);
      cur = el;
      if (wait <= 0) show(el);
      else timer = window.setTimeout(() => show(el, byPress), wait);
    };
    const tipOf = (t: EventTarget | null) => (t instanceof Element ? t.closest<HTMLElement>('[data-tip]') : null);
    const over = (e: PointerEvent) => {
      if (e.pointerType === 'touch') return;
      const el = tipOf(e.target);
      if (el === cur) return;
      if (!el) return hide();
      const warm = performance.now() - lastHide < WARM || !!cur;
      setTip(null);
      start(el, warm ? 0 : DELAY);
    };
    const leave = (e: PointerEvent) => {
      if (e.pointerType !== 'touch' && !tipOf(e.relatedTarget)) hide();
    };
    const focus = (e: FocusEvent) => {
      const el = tipOf(e.target);
      if (el && (e.target as HTMLElement).matches?.(':focus-visible')) start(el, 0);
    };
    const down = (e: PointerEvent) => {
      if (e.pointerType !== 'touch') return hide(); // a click hides the tip (the button may change)
      const el = tipOf(e.target);
      if (el) start(el, PRESS, true);
    };
    const up = (e: PointerEvent) => {
      if (e.pointerType !== 'touch') return;
      clearTimeout(timer);
      if (pressed) window.setTimeout(hide, 1500);
    };
    const click = (e: MouseEvent) => {
      if (!pressed) return;
      pressed = false;
      e.preventDefault();
      e.stopPropagation();
    };
    const key = (e: KeyboardEvent) => e.key === 'Escape' && hide();
    let region: HTMLElement | null = null; // stands in for `cur` while a canvas part is hovered
    const regionTip = (e: Event) => {
      const t = (e as CustomEvent<RegionTip | null>).detail;
      if (!t) return void (cur === region && hide());
      const warm = performance.now() - lastHide < WARM || !!cur;
      clearTimeout(timer);
      setTip(null);
      region = cur = document.body; // any element: only "something is hovered" matters for the warm-up
      const go = () => {
        const r = t.rect;
        const above = r.top + r.height + 90 > innerHeight;
        setTip({ title: t.title, more: t.more || null, key: null, x: r.left + r.width / 2, y: above ? r.top - 8 : r.top + r.height + 8, above });
      };
      if (warm) go();
      else timer = window.setTimeout(go, DELAY);
    };
    addEventListener('fwm:tip', regionTip);
    addEventListener('pointerover', over);
    addEventListener('pointerout', leave);
    addEventListener('focusin', focus);
    addEventListener('focusout', hide);
    addEventListener('pointerdown', down, true);
    addEventListener('pointerup', up);
    addEventListener('keydown', key);
    addEventListener('scroll', hide, true);
    addEventListener('click', click, true);
    return () => {
      clearTimeout(timer);
      removeEventListener('pointerover', over);
      removeEventListener('pointerout', leave);
      removeEventListener('focusin', focus);
      removeEventListener('focusout', hide);
      removeEventListener('pointerdown', down, true);
      removeEventListener('pointerup', up);
      removeEventListener('keydown', key);
      removeEventListener('scroll', hide, true);
      removeEventListener('click', click, true);
      removeEventListener('fwm:tip', regionTip);
    };
  }, []);

  // keep it on screen: shift sideways once its width is known
  const [dx, setDx] = useState(0);
  useEffect(() => {
    const el = box.current;
    if (!el || !tip) return setDx(0);
    const r = el.getBoundingClientRect();
    setDx(r.left < 6 ? 6 - r.left : r.right > innerWidth - 6 ? innerWidth - 6 - r.right : 0);
  }, [tip]);

  if (!tip) return null;
  return (
    <div ref={box} className={'fwm-tip' + (tip.above ? ' is-above' : '')} role="tooltip"
      style={{ left: tip.x + dx, top: tip.y }}>
      <b>{tip.title}</b>
      {tip.more && <span>{tip.more}</span>}
      {tip.key && <kbd>{tip.key}</kbd>}
    </div>
  );
}

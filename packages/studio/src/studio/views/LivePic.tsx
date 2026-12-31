// The Sidechain's and the Compressor's picture while they work: one bar, drawn as it is played. The sound they listen to
// (filled, from the engine: its real level; a Compressor hears its own instrument, or the mix), the Threshold (dashes), how loud the instrument stays (the line) and the deepest dip in dB.
// Nothing playing: nothing here, and the still picture under it shows (FxRack's Pic).
import { useEffect, useRef, useState } from 'react';
import { useEngine } from '../../engine/EngineProvider';
import { BAR } from '../../model/project';
import { createScene } from '../../primitives/scene';

export const PIC_W = 240, PIC_H = 130;
/** Heights in the picture: a level in dBFS (0 … -60), and a gain (0..1). */
export const levelY = (db: number) => 6 + (Math.min(60, Math.max(0, -db)) / 60) * (PIC_H - 6);
export const gainY = (g: number) => PIC_H - 6 - g * (PIC_H - 16);
export const dipText = (g: number) => (g > 0.99 ? '0 dB' : `−${Math.round(-20 * Math.log10(Math.max(g, 1e-3)))} dB`);

const N = 120; // columns in a bar: about one per tick at 120 BPM
const toDb = (x: number) => 20 * Math.log10(x + 1e-9);

/** `slot`: whose chain (MASTER_SLOT: Master's). `step`: which effect of it. `threshold` in dB. `own`: it hears the sound it is on. */
export function LivePic({ slot, step, threshold, own }: { slot: number | undefined; step: number; threshold: number; own?: boolean }) {
  const { engine, status } = useEngine();
  const [live, setLive] = useState(false);
  const canvas = useRef<HTMLCanvasElement>(null);
  const now = useRef({ step, threshold });
  now.current = { step, threshold };
  const bar = useRef({ level: new Float32Array(N), gain: new Float32Array(N).fill(1), at: 0 });

  useEffect(() => {
    if (!engine || status !== 'on' || slot == null) return;
    const b = bar.current;
    let was = -1, on = false, heard = -Infinity, before = 0;
    const unwatch = engine.watchFx(slot);
    const stop = engine.subscribe((m) => {
      if (m.fx?.slot !== slot) return;
      const level = m.fx.seen[now.current.step * 2] ?? 0, gain = m.fx.seen[now.current.step * 2 + 1] ?? 1;
      const { playing, pos, bpm, time } = m.transport;
      // stopped, but someone plays the drums by hand (a new hit, not the last one fading): the same bar, on its own clock
      if (playing) heard = -Infinity;
      else if (own ? level > 1e-2 : level > 1e-3 && level > before * 1.2) heard = time;
      before = level;
      const show = playing || time - heard < 240 / bpm;
      if (show !== on) {
        setLive((on = show));
        was = -1;
        if (show) { b.level.fill(0); b.gain.fill(1); }
      }
      if (!show) return;
      const steps = playing ? pos : (time * bpm) / 15;
      const at = Math.floor(((((steps % BAR) + BAR) % BAR) / BAR) * N) % N;
      if (at === was) {
        b.level[at] = Math.max(b.level[at], level);
        b.gain[at] = Math.min(b.gain[at], gain);
      } else {
        const gone = was < 0 ? 1 : (at - was + N) % N;
        for (let i = 0; i < (gone > N / 8 ? 1 : gone); i++) { // a jump in the song: only here
          b.level[(at - i + N) % N] = level;
          b.gain[(at - i + N) % N] = gain;
        }
      }
      b.at = was = at;
    });
    return () => { stop(); unwatch(); setLive(false); };
  }, [engine, status, slot, own]);

  useEffect(() => {
    const cv = canvas.current;
    if (!live || !cv) return;
    const col = PIC_W / N;
    let read = -Infinity, note = '', ink = '', back = '', font = '', glow = 1;
    const scene = createScene(cv, {
      width: PIC_W,
      draw(g, t) {
        if (t - read > 500) { // the look can change while it runs
          read = t;
          const css = getComputedStyle(cv), v = (k: string) => css.getPropertyValue(k).trim();
          [note, ink, back, font, glow] = [v('--fwm-note'), v('--fwm-roll-ink'), v('--fwm-roll-deep'), v('--fwm-font-ui'), parseFloat(v('--fwm-glow')) || 0];
        }
        const b = bar.current, thr = levelY(now.current.threshold);
        g.globalAlpha = 1;
        g.fillStyle = back;
        g.fillRect(0, 0, PIC_W, PIC_H);
        g.fillStyle = note;
        g.strokeStyle = note;
        // the bar before this one fades just ahead of the playhead
        const age = (i: number) => Math.min(1, ((i - b.at - 1 + N) % N) / 10);
        let deepest = 1;
        for (let i = 0; i < N; i++) {
          deepest = Math.min(deepest, b.gain[i]);
          const y = levelY(toDb(b.level[i])), a = i <= b.at ? 1 : age(i);
          if (y >= PIC_H) continue;
          g.globalAlpha = 0.28 * a;
          g.fillRect(i * col, y, col, PIC_H - y);
          if (y < thr) { // the part over the Threshold: what makes it dip
            g.globalAlpha = 0.35 * a;
            g.fillRect(i * col, y, col, thr - y);
          }
        }
        g.globalAlpha = 0.6;
        g.strokeStyle = ink;
        g.lineWidth = 1;
        g.setLineDash([4, 4]);
        g.beginPath();
        g.moveTo(0, thr);
        g.lineTo(PIC_W, thr);
        g.stroke();
        g.setLineDash([]);
        g.strokeStyle = note;
        const line = (from: number, to: number) => {
          g.beginPath();
          for (let i = from; i < to; i++) g[i === from ? 'moveTo' : 'lineTo']((i + 0.5) * col, gainY(b.gain[i]));
          g.stroke();
        };
        if (glow) { // a wide faint line, not shadowBlur (slow on a small computer)
          g.globalAlpha = 0.2 * Math.min(1, glow);
          g.lineWidth = 6;
          line(0, b.at + 1);
        }
        g.lineWidth = 2;
        g.globalAlpha = 0.45;
        line(b.at + 4, N);
        g.globalAlpha = 1;
        line(0, b.at + 1);
        g.beginPath();
        g.arc((b.at + 0.5) * col, gainY(b.gain[b.at]), 3.5, 0, 7);
        g.fill();
        g.fillStyle = ink;
        g.font = `700 13px ${font || 'sans-serif'}`;
        g.textAlign = 'right';
        g.fillText(dipText(deepest), PIC_W - 7, PIC_H - 8);
      },
    });
    return () => scene.destroy();
  }, [live]);
  return live ? <canvas ref={canvas} className="fwm-fxpic__live" /> : null;
}

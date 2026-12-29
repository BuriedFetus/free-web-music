import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import manifestJson from '@fwm/engine/devices/geode.json';
import type { DeviceManifest } from '@fwm/engine';
import { RoomPainter, semisToSpeed, speedToSemis, type Palette, type RoomInput } from '../src/devices/geode/room';
import { GEODE_FORMAT } from '../src/devices/geode/presets';
import { EngineProvider, Geode, GEODE_PRESETS, ThemeRoot, createDeviceStore } from '../src';

const m = manifestJson as unknown as DeviceManifest;
afterEach(cleanup);

function mount() {
  const store = createDeviceStore(m, GEODE_PRESETS[0]);
  render(
    <EngineProvider>
      <ThemeRoot theme={{ loadFonts: false }}>
        <Geode store={store} slot={0} />
      </ThemeRoot>
    </EngineProvider>,
  );
  return store;
}

describe('<Geode>', () => {
  it('shows the room and the dock with its ten icons', () => {
    mount();
    expect(screen.getByLabelText("Mica's room")).toBeTruthy();
    const dock = screen.getByRole('toolbar', { name: 'Geode controls' });
    expect(dock.querySelectorAll('button[data-id]')).toHaveLength(10);
    expect(within(dock).getByRole('group', { name: 'Room size' })).toBeTruthy(); // + / − beside Room
  });

  it('+ / − beside ROOM make the room bigger or smaller', () => {
    const store = mount();
    const r0 = store.getState().params.room;
    fireEvent.click(screen.getByRole('button', { name: 'Bigger room' }));
    expect(store.getState().params.room).toBeCloseTo(Math.min(1, r0 + 0.1));
    fireEvent.click(screen.getByRole('button', { name: 'Smaller room' }));
    fireEvent.click(screen.getByRole('button', { name: 'Smaller room' }));
    expect(store.getState().params.room).toBeCloseTo(Math.max(0, Math.min(1, r0 + 0.1) - 0.2));
  });

  it('the Room pop-up has the rug (it soaks up the room)', () => {
    const store = mount();
    fireEvent.click(screen.getByRole('button', { name: 'Room' }));
    const rug = screen.getByRole('slider', { name: 'Rug' });
    fireEvent.change(rug, { target: { value: '0.8' } });
    expect(store.getState().params.rug).toBeCloseTo(0.8);
  });

  it('the thermometer sets the temperature (arrow keys)', () => {
    const store = mount();
    fireEvent.click(screen.getByRole('button', { name: 'Temp' }));
    const th = screen.getByRole('slider', { name: 'Temperature' });
    fireEvent.keyDown(th, { key: 'ArrowUp' });
    expect(store.getState().params.temp).toBeCloseTo(0.67);
  });

  it("Mica's memory opens from her face, and Escape closes it", () => {
    mount();
    fireEvent.click(screen.getByRole('button', { name: 'Mica' }));
    expect(screen.getByRole('dialog', { name: "Mica's memory" })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Load the demo tape' })).toBeTruthy();
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByRole('dialog', { name: "Mica's memory" })).toBeNull();
  });

  it('Motion targets are bits of one param', () => {
    const store = mount();
    fireEvent.click(screen.getByRole('button', { name: 'Motion' }));
    fireEvent.click(screen.getByRole('button', { name: 'Motion moves Pan' }));
    expect(store.getState().params.mto).toBe(1 + 4);
    expect(store.getState().params.mdepth).toBeCloseTo(0.5); // switching a target on gives Motion some depth
  });

  it('a preset never moves Mica or the trim', () => {
    const store = mount();
    store.setParam('px', 0.2);
    store.setParam('end', 0.6);
    fireEvent.click(screen.getByRole('button', { name: 'Preset' })); // the icon in the dock opens ‹ name ›
    fireEvent.click(screen.getByRole('button', { name: 'Next preset' }));
    expect(store.getState().params.temp).toBeCloseTo(GEODE_PRESETS[1].params.temp);
    expect(store.getState().params.px).toBeCloseTo(0.2);
    expect(store.getState().params.end).toBeCloseTo(0.6);
  });
});

describe('<Geode> back (debug)', () => {
  it('flips to the back with every knob behind the macros', () => {
    window.history.pushState({}, '', '/?geodeback');
    mount();
    fireEvent.click(screen.getByRole('button', { name: 'BACK' }));
    expect(screen.getByLabelText('The back of Geode (debug)')).toBeTruthy();
    expect(screen.getByRole('slider', { name: 'Window filter' })).toBeTruthy();
    expect(screen.getByRole('slider', { name: 'Drive pull' })).toBeTruthy();
    window.history.pushState({}, '', '/');
  });
});

describe('<Geode> dock icons', () => {
  it('drag up sets the amount (scaled: 100 px ≈ 40%), drag does not open the pop-up, a click does', () => {
    const store = mount();
    const room = screen.getByRole('button', { name: 'Room' });
    const wet0 = store.getState().params.wet;
    fireEvent.pointerDown(room, { clientY: 400, button: 0 });
    fireEvent.pointerMove(window, { clientY: 300 });
    fireEvent.pointerUp(window, { clientY: 300 });
    fireEvent.click(room);
    expect(store.getState().params.wet).toBeCloseTo(wet0 + 0.4, 2);
    expect(screen.queryByRole('dialog', { name: 'room' })).toBeNull();
    fireEvent.click(room);
    expect(screen.getByRole('dialog', { name: 'room' })).toBeTruthy();
  });

  it('the thermometer pop-up is just the thermometer', () => {
    mount();
    fireEvent.click(screen.getByRole('button', { name: 'Temp' }));
    const d = screen.getByRole('dialog', { name: 'temp' });
    expect(d.querySelector('h3, p')).toBeNull();
    expect(d.className).toContain('is-bare');
  });
});

describe("Mica's room", () => {
  const rgb: [number, number, number] = [1, 2, 3], four = [rgb, rgb, rgb, rgb] as Palette['neon'];
  const pal: Palette = { bg: rgb, neon: four, temp: four, night: rgb, frost: rgb, accent: rgb, lamp: rgb, mica: rgb, micaFill: rgb, ink: rgb, mute: rgb, rec: rgb, pitchSat: 90, pitchLight: 60, glow: 1, font: 'sans' };
  const room = (w: number, h: number, over: Partial<RoomInput> = {}) => {
    const c = new Proxy({} as Record<string, unknown>, { get: (t, k) => (k === 'createRadialGradient' ? () => ({ addColorStop: vi.fn() }) : (t[k as string] ?? (() => {}))), set: () => true });
    const pt = new RoomPainter({ clientWidth: w, clientHeight: h, getContext: () => c } as unknown as HTMLCanvasElement, pal);
    pt.size();
    pt.frame(c as unknown as CanvasRenderingContext2D, {
      eased: true, temp: 0.6, air: 0, room: 0.35, light: 1, grains: 0.8, gsize: 0.35, spread: 0.3, crunch: 0, drive: 0, sway: 0, decay: 0.3, wet: 0.3, echoWet: 0.3, fb: 0.4, echoSec: 0.3,
      start: 0, end: 1, pos: 0, motion: 0, moving: false, x: 0, z: 0.55, voices: [], aud: -1, events: [], tape: { peaks: new Float32Array(40), name: 't', secs: 1 }, rec: null, zoom: false, reduceMotion: false,
      rug: 0, door: 0, width: 0.5, rev: false, speed: 2 / 3, wow: 0.15, gdens: 0.5, tag: null, ...over,
    }, 1, 0.016);
    return pt;
  };

  it('every thing you can grab is inside the picture, big enough, and clear of the others, in any room', () => {
    for (const [w, h] of [[980, 380], [980, 560], [1100, 700]]) for (const size of [0, 0.35, 0.7, 1]) for (const gdens of [0, 1]) {
      const b = room(w, h, { room: size, gdens }).boxes(), at = `${w}x${h}, room ${size}, plant ${gdens}`;
      const list = Object.entries(b);
      for (const [k, r] of list) {
        expect(r.x >= 0 && r.y >= 0 && r.x + r.w <= w && r.y + r.h <= h, `${k} sticks out at ${at}`).toBe(true);
        expect(Math.min(r.w, r.h), `${k} is too small to grab at ${at}`).toBeGreaterThan(22);
        for (const [k2, r2] of list) {
          if (k === k2) continue;
          const x = Math.min(r.x + r.w, r2.x + r2.w) - Math.max(r.x, r2.x), y = Math.min(r.y + r.h, r2.y + r2.h) - Math.max(r.y, r2.y);
          expect(x > 1 && y > 1 && x * y > 0.35 * Math.min(r.w * r.h, r2.w * r2.h), `${k} covers ${k2} at ${at}`).toBe(false);
        }
      }
    }
  });

  it('the clock: twelve is the tape itself, an hour a semitone, a turn an octave', () => {
    expect(speedToSemis(2 / 3)).toBeCloseTo(0);
    expect(semisToSpeed(-12)).toBeCloseTo(1 / 3);
    expect(GEODE_FORMAT.speed(semisToSpeed(0))).toBe('1.00×');
    expect(GEODE_FORMAT.speed(semisToSpeed(-12))).toBe('0.50× −12');
    expect(GEODE_FORMAT.speed(semisToSpeed(7))).toBe('1.50× +7');
  });

  it('there are no piano keys on its face', () => {
    mount();
    expect(document.querySelector('.fwm-perf')).toBeNull();
  });

  it('every preset only sets things Geode has', () => {
    const ids = new Set(m.params.map((p) => p.id));
    for (const p of GEODE_PRESETS) for (const id of Object.keys(p.params)) expect(ids.has(id), `${p.name}: ${id}`).toBe(true);
  });
});

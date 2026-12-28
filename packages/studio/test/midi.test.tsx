import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import * as Y from 'yjs';
import { deviceEntry, LIBRARY, Project, Studio } from '../src';
import { MidiBridge } from '../src/midi/bridge';
import map from '../src/midi/map.json';
import { decode, encode, type MidiMessage } from '../src/midi/values';
import type { MidiDriver, MidiPort } from '../src/midi/driver';

const add = (p: Project, id: string) => p.addTrack(deviceEntry(id)!.manifest!, deviceEntry(id)!.presets?.[0]);
const store = (p: Project, t: string) => p.deviceStore(t, deviceEntry(p.track(t)!.device)!.manifest!)!;
const cc = (dev: string, id: string) => map.instruments.find((d) => d.id === dev)!.params.find((p) => p.id === id)!.cc!;
const nrpn = (dev: string, id: string) => map.instruments.find((d) => d.id === dev)!.params.find((p) => p.id === id)!.nrpn!;
const ASK = [0xf0, 0x7d, 0x46, 0x57, 0x4d, 1, 0x7f, 0xf7];

function rig(...devices: string[]) {
  const project = new Project(new Y.Doc(), {});
  const ids = devices.map((d) => add(project, d));
  const out: number[][] = [];
  const notes: string[] = [];
  const auto: string[] = [];
  const bridge = new MidiBridge({
    project, send: (m) => out.push(m as number[]),
    noteOn: (t, n, v) => notes.push(`on ${ids.indexOf(t)} ${n} ${v.toFixed(2)}`),
    noteOff: (t, n) => notes.push(`off ${ids.indexOf(t)} ${n}`),
    paramChanged: (t, id) => auto.push(`${ids.indexOf(t)} ${id}`),
  });
  return { project, ids, out, notes, auto, bridge };
}

afterEach(() => {
  cleanup();
  localStorage.clear();
});

describe('MIDI map', () => {
  it('has a number for every parameter of every instrument (new one? run node tools/midi/build.mjs)', () => {
    for (const d of LIBRARY.filter((x) => x.available)) {
      const m = map.instruments.find((x) => x.id === d.id);
      expect(m, d.id).toBeTruthy();
      expect(m!.params.map((p) => p.id).sort()).toEqual(d.manifest!.params.map((p) => p.id).sort());
      expect(m!.presets).toEqual(d.presets!.map((p) => p.name));
    }
  });
  it('every number survives the trip, and the centre is exactly the centre', () => {
    // a 7- or 14-bit value widened to 32 bits and back (what the system does between old and new devices) is the same value
    for (const bits of [7, 14] as const) for (let n = 0; n < 2 ** bits; n++) expect(Math.floor(encode('float', decode('float', n, bits), 32) / 2 ** (32 - bits))).toBe(n);
    for (const n of [0, 1, 2 ** 31 - 1, 2 ** 31, 2 ** 31 + 1, 2 ** 32 - 1, 123456789, 3456789012]) expect(encode('float', decode('float', n, 32), 32)).toBe(n);
    for (let n = 0; n < 128; n++) expect(decode('flags', encode('flags', n, 32), 32)).toBe(n);
    for (let count = 1; count <= 40; count++) for (let i = 0; i < count; i++) expect(decode('list', encode('list', i, 32, count), 32, count)).toBe(i);
    for (const bits of [7, 14] as const) {
      for (let n = 0; n < 2 ** bits; n++) expect(encode('float', decode('float', n, bits), bits)).toBe(n);
      expect(decode('float', 2 ** (bits - 1), bits)).toBe(0.5);
      expect(decode('float', 2 ** bits - 1, bits)).toBe(1);
      for (let count = 1; count <= 9; count++) for (let i = 0; i < count; i++) expect(decode('list', encode('list', i, bits, count), bits, count)).toBe(i);
    }
  });
});

describe('contract P9: every instrument has its whole MIDI map (docs/INSTRUMENT-CONTRACT.md)', () => {
  const RESERVED = [0, 1, 6, 7, 10, 11, 32, 38, 64, 91, 94, 96, 97, 98, 99, 100, 101];
  it.each(LIBRARY.filter((d) => d.available).map((d) => d.id))('P9 %s', (id) => {
    const d = map.instruments.find((x) => x.id === id);
    expect(d, `${id}: run node tools/midi/build.mjs`).toBeTruthy();
    const label = (re: RegExp) => d!.params.some((p) => re.test(p.label));
    const has = (n: number) => d!.params.some((p) => p.cc === n);
    // every parameter has a full-resolution number; every one has a CC too while there are CCs left
    expect(new Set(d!.params.map((p) => p.nrpn)).size).toBe(d!.params.length);
    if (d!.params.length <= 95) expect(d!.params.filter((p) => p.cc == null).map((p) => p.id)).toEqual([]);
    const ccs = d!.params.flatMap((p) => p.cc ?? []);
    expect(new Set(ccs).size).toBe(ccs.length);
    expect(ccs.filter((n) => n > 119 || RESERVED.includes(n))).toEqual([]);
    // the usual synth numbers mean the usual thing (tools/midi/build.mjs SHARED)
    if (label(/cutoff$/i)) expect(has(74), 'cutoff is CC 74').toBe(true);
    if ([/attack$/i, /decay$/i, /sustain$/i, /release$/i].every(label)) expect([73, 75, 79, 72].every(has), 'attack 73, decay 75, sustain 79, release 72').toBe(true);
    // a controller can load its sounds, and read every knob with its name and value now
    expect(d!.presets.length).toBeGreaterThan(0);
    // MIDI 2.0: every parameter takes a 32-bit value, and gives the same one back
    const { project, ids, out, bridge } = rig2(id);
    const s = store(project, ids[0]);
    d!.params.forEach((p, i) => {
      const count = 'options' in p ? p.options!.length : 1;
      const type = p.type as 'float' | 'list' | 'flags';
      const n = type === 'float' ? (i * 40503001 + 7) % 2 ** 32 : encode(type, type === 'list' ? count - 1 : 5, 32, count);
      bridge.receive(Uint32Array.of(0x40300000 | (p.nrpn >> 7 << 8) | (p.nrpn & 127), n));
      expect(s.getState().params[p.id], p.id).toBeCloseTo(decode(type, n, 32, count), 12);
      if (p.cc != null) bridge.receive(Uint32Array.of(0x40b00000 | (p.cc << 8), 0)), bridge.receive(Uint32Array.of(0x40b00000 | (p.cc << 8), n));
      out.length = 0;
      bridge.sendAll(0);
      const back = out.filter((m): m is Uint32Array => m instanceof Uint32Array).find((m) => m[0] === (p.cc != null ? 0x40b00000 | (p.cc << 8) : 0x40300000 | (p.nrpn >> 7 << 8) | (p.nrpn & 127)));
      expect(back?.[1], p.id).toBe(n);
    });
  });
});

function rig2(...devices: string[]) {
  const project = new Project(new Y.Doc(), {});
  const ids = devices.map((d) => add(project, d));
  const out: MidiMessage[] = [];
  const notes: string[] = [];
  const bridge = new MidiBridge({
    project, send: (m) => out.push(m),
    noteOn: (t, n, v) => notes.push(`on ${ids.indexOf(t)} ${n} ${v.toFixed(5)}`),
    noteOff: (t, n) => notes.push(`off ${ids.indexOf(t)} ${n}`),
    paramChanged: () => {},
  }, undefined, true);
  return { project, ids, out, notes, bridge };
}

describe('MIDI 2.0', () => {
  it('fine values go in, are not echoed, and a tiny move on screen goes out', () => {
    const { project, ids, out, bridge } = rig2('basalt', 'opal');
    const s = store(project, ids[1]);
    bridge.receive(Uint32Array.of(0x40b14a00, 0x40000001));
    expect(s.getState().params.cut).toBe(0x40000001 / 2 ** 32);
    bridge.receive(Uint32Array.of(0x40b10a00, 0x9abcdef0)); // pan
    bridge.receive(Uint32Array.of(0x40b10700, 0x12345678)); // volume
    bridge.flush();
    expect(out).toEqual([]);
    s.setParam('cut', 0.25 + 1e-6); // far less than one 7-bit step
    bridge.flush();
    expect(out).toEqual([Uint32Array.of(0x40b14a00, encode('float', 0.25 + 1e-6, 32))]);
  });
  it('a turn (relative controller) moves the knob from where it is, and stops at the ends', () => {
    const { project, ids, bridge } = rig2('opal');
    const s = store(project, ids[0]);
    const turn = (by: number) => bridge.receive(Uint32Array.of(0x40500000 | nrpn('opal', 'cut'), by));
    s.setParam('cut', 0.5);
    turn(2 ** 30);
    expect(s.getState().params.cut).toBe(0.75);
    turn(-(2 ** 29));
    expect(s.getState().params.cut).toBe(0.625);
    turn(2 ** 31 - 1);
    expect(s.getState().params.cut).toBe(1);
  });
  it('notes with fine velocity, presets, and MIDI 1.0 in a packet', () => {
    const { project, ids, notes, out, bridge } = rig2('opal');
    bridge.receive(Uint32Array.of(0x40903c00, 0x80000000), 'k');
    bridge.receive(Uint32Array.of(0x40903e00, 0), 'k'); // velocity 0 is a note in MIDI 2.0
    bridge.receive(Uint32Array.of(0x40803c00, 0), 'k');
    bridge.receive(Uint32Array.of(0x20904040), 'k');
    bridge.receive(Uint32Array.of(0x20904000), 'k');
    bridge.releaseAll('k|');
    expect(notes).toEqual(['on 0 60 0.50001', 'on 0 62 0.00002', 'off 0 60', 'on 0 64 0.50394', 'off 0 64', 'off 0 62']);
    bridge.receive(Uint32Array.of(0x40c00000, 3 << 24));
    expect(store(project, ids[0]).getState().preset).toBe(3);
    out.length = 0;
    bridge.sendAll(0);
    expect(out).toContainEqual(Uint32Array.of(0x40c00000, 3 << 24));
  });
});

describe('MIDI channels', () => {
  it('instrument n is on channel n and stays there when another goes, is swapped, or the song is saved', () => {
    const { project, ids } = rig('basalt', 'opal', 'quartz');
    const chans = () => ids.map((id) => project.channels().get(id));
    expect(chans()).toEqual([0, 1, 2]);
    project.removeTrack(ids[1]);
    expect(chans()).toEqual([0, undefined, 2]);
    project.swapDevice(ids[2], deviceEntry('garnet')!.manifest!);
    expect(chans()).toEqual([0, undefined, 2]);
    const again = new Project(new Y.Doc(), {});
    again.loadFile(project.toFile(), Object.fromEntries(LIBRARY.filter((d) => d.manifest).map((d) => [d.id, d.manifest!])), null);
    expect(ids.map((id) => again.channels().get(id))).toEqual([0, undefined, 2]);
    const flint = add(project, 'flint');
    expect(project.channels().get(flint)).toBe(1); // the free one
  });
  it('a 17th instrument has no channel', () => {
    const { project } = rig(...Array(17).fill('basalt'));
    expect([...project.channels().values()]).toEqual([...Array(16).keys()]);
  });
});

describe('MIDI in', () => {
  it('a CC turns the knob of the instrument on its channel only, and is not echoed', () => {
    const r = rig('basalt', 'basalt');
    r.out.length = 0;
    r.bridge.flush();
    r.out.length = 0;
    const before = store(r.project, r.ids[0]).getState().params.cut;
    r.bridge.receive([0xb1, 74, 127]);
    r.bridge.flush();
    expect(store(r.project, r.ids[1]).getState().params.cut).toBe(1);
    expect(store(r.project, r.ids[0]).getState().params.cut).toBe(before);
    expect(r.out).toEqual([]);
    expect(r.auto).toEqual(['1 cut']);
  });
  it('every CC and NRPN of every instrument reaches its parameter', () => {
    for (const d of map.instruments) {
      const r = rig(d.id);
      const s = store(r.project, r.ids[0]);
      for (const p of d.params) {
        const count = ('options' in p && p.options?.length) || 1;
        const type = p.type as 'float' | 'list' | 'flags';
        if (p.cc != null) {
          r.bridge.receive([0xb0, p.cc, 100]);
          expect(s.getState().params[p.id], `${d.id}.${p.id} CC`).toBe(decode(type, 100, 7, count));
        }
        for (const [c, v] of [[99, 0], [98, p.nrpn!], [6, 3], [38, 5]]) r.bridge.receive([0xb0, c, v]);
        expect(s.getState().params[p.id], `${d.id}.${p.id} NRPN`).toBe(decode(type, 3 * 128 + 5, 14, count));
      }
      r.bridge.destroy();
    }
  });
  it('mixer CCs, and a preset by Program Change', () => {
    const r = rig('opal');
    for (const m of [[0xb0, 7, 0], [0xb0, 10, 64], [0xb0, 91, 127], [0xb0, 94, 64]]) r.bridge.receive(m);
    expect(r.project.mix(r.ids[0])).toMatchObject({ level: 0, pan: 0, rev: 1, dly: 0.5 });
    r.bridge.receive([0xc0, 5]);
    expect(store(r.project, r.ids[0]).getState().preset).toBe(5);
    r.bridge.receive([0xc0, 99]); // no such preset
    expect(store(r.project, r.ids[0]).getState().preset).toBe(5);
  });
  it('notes: both kinds of note off, and none hang when the device goes', () => {
    const r = rig('basalt', 'flint');
    r.bridge.receive([0x91, 36, 127], 'phone');
    r.bridge.receive([0x91, 36, 0], 'phone');
    r.bridge.receive([0x90, 40, 64], 'phone');
    r.bridge.receive([0x90, 41, 64], 'other');
    r.bridge.receive([0x95, 41, 64], 'phone'); // nobody on that channel
    r.bridge.releaseAll('phone|');
    r.bridge.receive([0xb0, 123, 0], 'other');
    expect(r.notes).toEqual(['on 1 36 1.00', 'off 1 36', 'on 0 40 0.50', 'on 0 41 0.50', 'off 0 40', 'off 0 41']);
  });
});

describe('MIDI out', () => {
  it('the whole state: who is on each channel, every value, then "done"; read back it changes nothing', () => {
    const r = rig('vabeer', 'basalt');
    store(r.project, r.ids[1]).setParam('cut', 0.25);
    r.out.length = 0;
    r.bridge.sendAll();
    expect(r.out[0].slice(0, 9)).toEqual([0xf0, 0x7d, 0x46, 0x57, 0x4d, 2, 0, 5, 'V'.charCodeAt(0)]);
    expect(r.out.at(-1)).toEqual([0xf0, 0x7d, 0x46, 0x57, 0x4d, 3, 0x7f, 0xf7]);
    expect(r.out).toContainEqual([0xb1, cc('basalt', 'cut'), 32]);
    expect(r.out).toContainEqual([0xf0, 0x7d, 0x46, 0x57, 0x4d, 2, 15, 0x7f, 0xf7]); // an empty channel
    const at = r.out.findIndex((m) => m[0] === 0xb0 && m[1] === 98 && m[2] === nrpn('vabeer', 'L_rowdy'));
    expect(r.out.slice(at - 1, at + 3).map((m) => m[1])).toEqual([99, 98, 6, 38]);
    expect(r.out.flat().every((b) => b >= 0 && b < 256)).toBe(true);
    const all = [...r.out];
    r.out.length = 0;
    for (const m of all) r.bridge.receive(m);
    r.bridge.flush();
    expect(r.out).toEqual([]);
  });
  it('a knob turned on screen goes out alone; a preset sends its whole channel', () => {
    const r = rig('basalt', 'opal');
    r.bridge.sendAll();
    r.out.length = 0;
    store(r.project, r.ids[1]).setParam('cut', 1);
    r.bridge.flush();
    expect(r.out).toEqual([[0xb1, 74, 127]]);
    r.out.length = 0;
    const p = deviceEntry('opal')!.presets![3];
    store(r.project, r.ids[1]).load(p, 3);
    r.bridge.flush();
    expect(r.out[0][5]).toBe(2);
    expect(r.out.at(-1)!.slice(5, 7)).toEqual([3, 1]);
    expect(r.out).toContainEqual([0xc1, 3]); // the program's number
    expect(r.out.every((m) => [0xb1, 0xc1, 0xf0].includes(m[0]))).toBe(true);
  });
});

/** A pretend cable: what the studio sends lands in `sent`. */
function fakePort(type: 'input' | 'output', name: string) {
  return { id: `${type}-${name}`, type, name, state: 'connected', onmidimessage: null as null | ((e: unknown) => void), sent: [] as number[][], send(m: number[]) { this.sent.push([...m]); }, close: async () => {} };
}
describe('<Studio> with MIDI devices', () => {
  const mount = async () => {
    const synthIn = fakePort('input', 'Desk Synth'), synthOut = fakePort('output', 'Desk Synth');
    const phoneIn = fakePort('input', 'Phone'), phoneOut = fakePort('output', 'Phone');
    const access = { inputs: new Map([synthIn, phoneIn].map((p) => [p.id, p])), outputs: new Map([synthOut, phoneOut].map((p) => [p.id, p])), onstatechange: null as null | (() => void) };
    const request = vi.fn(async () => access);
    vi.stubGlobal('navigator', Object.assign(Object.create(navigator), { requestMIDIAccess: request }));
    const doc = new Y.Doc();
    const project = new Project(doc, { test: true });
    add(project, 'basalt');
    render(<Studio doc={doc} user={{ id: 'u1', name: 'Tester', color: '#4fc3ff' }} theme={{ loadFonts: false }} />);
    return { project, synthOut, phoneIn, phoneOut, access, request };
  };
  afterEach(() => vi.unstubAllGlobals());

  it('asks the browser only when switched on; sends values only to the device that asked, never to a synth on the desk', async () => {
    const r = await mount();
    expect(r.request).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Menu' }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'MIDI' }));
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'On' })); });
    expect(r.request).toHaveBeenCalledWith({ sysex: true });
    expect(r.phoneOut.sent).toEqual([]);
    await act(async () => { r.phoneIn.onmidimessage!({ data: new Uint8Array(ASK) }); });
    expect(r.phoneOut.sent[0].slice(5, 8)).toEqual([2, 0, 0]);
    expect(r.phoneOut.sent.filter((m) => m[5] === 3)).toHaveLength(1); // once, not twice
    expect(within(screen.getByRole('group', { name: 'Phone' })).getByRole('button', { name: 'Out' }).getAttribute('aria-pressed')).toBe('true');
    // it comes back after being unplugged: it gets the values again without asking
    r.phoneOut.sent.length = 0;
    for (const s of ['disconnected', 'connected']) await act(async () => { r.phoneOut.state = r.phoneIn.state = s; r.access.onstatechange!(); });
    expect(r.phoneOut.sent.filter((m) => m[5] === 3)).toHaveLength(1);
    await act(async () => { r.phoneIn.onmidimessage!({ data: new Uint8Array([0xb0, 74, 0]) }); });
    const t = r.project.tracks()[0];
    expect(store(r.project, t.id).getState().params.cut).toBe(0);
    expect(r.synthOut.sent).toEqual([]);
  });

  it('a host driver: each device gets its own kind of MIDI, and hears what the other one did', async () => {
    const ports: MidiPort[] = [{ id: 'a', name: 'Old', in: true, out: true }, { id: 'b', name: 'New', in: true, out: true, midi2: true }, { id: 'c', name: 'Synth', in: true, out: true, midi2: true }];
    const sent: Record<string, MidiMessage[]> = { a: [], b: [], c: [] };
    let say: (id: string, d: ArrayLike<number>) => void = () => {};
    const driver: MidiDriver = {
      supported: () => true,
      open: async (on) => {
        say = on.message;
        return { midi2: true, ports: () => ports, listen() {}, send: (id, m) => void sent[id].push(m), close() {} };
      },
    };
    localStorage.setItem('fwm.midi.u1', JSON.stringify({ on: true, devices: {} }));
    const doc = new Y.Doc();
    const project = new Project(doc, { test: true });
    add(project, 'basalt');
    await act(async () => void render(<Studio doc={doc} midi={driver} user={{ id: 'u1', name: 'Tester', color: '#4fc3ff' }} theme={{ loadFonts: false }} />));
    await act(async () => { say('a', ASK); say('b', ASK); });
    const words = (m: MidiMessage) => m instanceof Uint32Array;
    expect(sent.a.length).toBeGreaterThan(20);
    expect(sent.a.some(words)).toBe(false);
    expect(sent.b.some(words)).toBe(true);
    expect(sent.b.filter((m) => !words(m)).every((m) => m[0] === 0xf0)).toBe(true);
    sent.a.length = sent.b.length = 0;
    await act(async () => {
      say('b', Uint32Array.of(0x40b04a00, 0x40000000));
      await new Promise((r) => setTimeout(r, 40));
    });
    expect(sent).toEqual({ a: [[0xb0, 74, 32]], b: [], c: [] });
  });
});

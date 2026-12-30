import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import { deviceEntry, Project } from '../src';
import { MidiBridge } from '../src/midi/bridge';

const PHONE = 0x0123456, STUDIO = 0x0abcdef, ALL = 0x7f;
const le = (v: number, n: number) => Array.from({ length: n }, (_, i) => (v >> (7 * i)) & 127);
const rd = (d: number[], at: number, n: number) => le(0, n).reduce((v, _, i) => v | (d[at + i] << (7 * i)), 0);
const ascii = (s: string) => [...s].map((c) => c.charCodeAt(0));
const head = (sub: number, to = STUDIO, device = ALL) => [0xf0, 0x7e, device, 0x0d, sub, 2, ...le(PHONE, 4), ...le(to, 4)];
const discovery = (max: number) => [...head(0x70, 0x0fffffff), 0x7d, 0, 0, 0, 0, 2, 0, 1, 0, 0, 0, 0x08, ...le(max, 4), 0, 0xf7];
const ask = (sub: number, request: number, header: object) => {
  const h = ascii(JSON.stringify(header));
  return [...head(sub), request, ...le(h.length, 2), ...h, 1, 0, 1, 0, 0, 0, 0xf7];
};
/** Take a Property Exchange message apart. */
const open = (m: number[]) => {
  const h = rd(m, 15, 2);
  const at = 17 + h;
  const n = rd(m, at + 4, 2);
  return { sub: m[4], request: m[14], header: h ? JSON.parse(String.fromCharCode(...m.slice(17, at))) : null, chunks: rd(m, at, 2), chunk: rd(m, at + 2, 2), body: String.fromCharCode(...m.slice(at + 6, at + 6 + n)), end: m[at + 6 + n], length: at + 7 + n === m.length };
};

function rig(max = 512, ...devices: string[]) {
  const project = new Project(new Y.Doc(), {});
  const ids = devices.map((d) => project.addTrack(deviceEntry(d)!.manifest!, deviceEntry(d)!.presets![0]));
  const out: number[][] = [];
  const bridge = new MidiBridge({ project, send: () => {}, sendTo: (_to, m) => out.push(m as number[]), noteOn() {}, noteOff() {}, paramChanged() {} }, STUDIO);
  const say = (m: number[]) => {
    out.length = 0;
    const got = bridge.receive(m, 'phone');
    return { got, out: [...out] };
  };
  const get = (header: object) => {
    const parts = say(ask(0x34, 9, header)).out;
    const all = parts.map(open);
    all.forEach((p, i) => expect(p).toMatchObject({ sub: 0x35, request: 9, chunks: all.length, chunk: i + 1, end: 0xf7, length: true }));
    for (const p of parts) {
      expect(p.length).toBeLessThanOrEqual(max);
      expect(p.slice(1, -1).every((b) => b < 128)).toBe(true);
    }
    const body = all.map((p) => p.body).join('');
    return { header: all[0].header, data: body ? JSON.parse(body) : null, parts };
  };
  const store = (i: number) => project.deviceStore(ids[i], deviceEntry(project.track(ids[i])!.device)!.manifest!)!;
  say(discovery(max));
  return { project, ids, out, bridge, say, get, store };
}

describe('MIDI-CI', () => {
  it('discovery and capabilities, byte for byte', () => {
    const r = rig(512, 'basalt');
    expect(r.say(discovery(512)).out).toEqual([[0xf0, 0x7e, 0x7f, 0x0d, 0x71, 2, ...le(STUDIO, 4), ...le(PHONE, 4), 0x7d, 0, 0, 0, 0, 1, 0, 1, 0, 0, 0, 0x18, 0, 32, 0, 0, 0, 0x7f, 0xf7]]);
    expect(r.say([...head(0x30), 1, 0, 0, 0xf7]).out).toEqual([[0xf0, 0x7e, 0x7f, 0x0d, 0x31, 2, ...le(STUDIO, 4), ...le(PHONE, 4), 4, 0, 0, 0xf7]]);
  });
  it('every channel, knob, option list and preset list, in pieces the phone can take', () => {
    const devices = ['basalt', 'garnet', 'quartz', 'opal', 'geode', 'vabeer', 'flint', 'snap', 'vitriol', 'agate'];
    for (const max of [128, 512, 4096]) {
      const r = rig(max, ...devices);
      const channels = r.get({ resource: 'ChannelList' }).data;
      expect(channels.map((c: { channel: number }) => c.channel)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
      for (const [i, c] of channels.entries()) {
        expect(c.programTitle).toBe(deviceEntry(devices[i])!.presets![0].name);
        const [ctrl, prog] = c.links;
        const knobs = r.get(ctrl).data;
        expect(knobs).toHaveLength(deviceEntry(devices[i])!.manifest!.params.length + 4);
        expect(knobs.map((k: { priority: number }) => k.priority)).toEqual([...knobs.map((k: { priority: number }) => k.priority)].sort());
        for (const k of knobs) {
          expect(typeof k.title === 'string' && Number.isInteger(k['x-value']) && k.default >= 0 && k.default < 2 ** 32, k.title).toBe(true);
          if (k.ctrlMapId && max === 4096) expect(r.get({ resource: 'CtrlMapList', resId: k.ctrlMapId }).data.map((o: { title: string }) => o.title)).toEqual(k['x-options']);
        }
        expect(r.get(prog)).toMatchObject({ header: { status: 200, totalCount: deviceEntry(devices[i])!.presets!.length } });
      }
      r.bridge.destroy();
    }
  });
  it('a page of presets; errors for what is not there', () => {
    const r = rig(512, 'opal');
    expect(r.get({ resource: 'ProgramList', resId: 'opal', offset: 2, limit: 1 })).toMatchObject({ header: { totalCount: 8 }, data: [{ title: 'Glass', bankPC: [0, 0, 2] }] });
    expect(r.get({ resource: 'ChCtrlList', resId: 'ch2' }).header.status).toBe(404);
    expect(r.get({ resource: 'Nope' }).header.status).toBe(404);
    expect(r.get({}).header.status).toBe(400);
    expect(r.say(head(0x55).concat(0xf7)).out[0].slice(4, 17)[10]).toBe(0x55); // not supported: NAK names it
    expect(r.say([...head(0x30, STUDIO + 1), 1, 0, 0, 0xf7]).out).toEqual([]); // for another device
  });
  it('value report: begin, the values, the preset, end; an empty channel is refused', () => {
    const r = rig(512, 'vabeer', 'basalt');
    r.store(1).setParam('cut', 1);
    const m = r.say([...head(0x42, STUDIO, 1), ALL, 0, 0, 0x3f, 0, 0xf7]);
    expect(m.got).toBe('values');
    expect(m.out[0].slice(4, 5).concat(m.out[0].slice(14))).toEqual([0x43, 0, 0, 0x1a, 0, 0xf7]);
    expect(m.out).toContainEqual([0xb1, 74, 127]);
    expect(m.out.at(-2)).toEqual([0xc1, 0]);
    expect(m.out.at(-1)![4]).toBe(0x44);
    const all = r.say([...head(0x42), ALL, 0, 0, 0x08, 0, 0xf7]).out;
    expect(all).toHaveLength(2 + 15 * 4); // VA_BEER's NRPN-only knobs
    expect(r.say([...head(0x42, STUDIO, 5), ALL, 0, 0, 2, 0, 0xf7]).out[0].slice(4).slice(10, 12)).toEqual([0x42, 3]);
    expect(r.say([...head(0x42), 0, 0, 0, 2, 0, 0xf7])).toMatchObject({ got: null, out: { length: 2 } }); // only asking what we can do
  });
  it('a subscriber hears a new preset once, with its name', () => {
    const r = rig(4096, 'opal');
    const sub = open(r.say(ask(0x38, 3, { command: 'start', resource: 'ChannelList' })).out[0]);
    expect(sub).toMatchObject({ sub: 0x39, header: { status: 200, subscribeId: 's1' } });
    r.out.length = 0;
    r.store(0).setParam('cut', 0.1);
    r.bridge.flush();
    expect(r.out).toEqual([]); // a knob is a CC, not news about the channels
    r.store(0).load(deviceEntry('opal')!.presets![5], 5);
    r.bridge.flush();
    expect(r.out).toHaveLength(1);
    expect(JSON.parse(open(r.out[0]).body)[0]).toMatchObject({ programTitle: 'Super Saw', bankPC: [0, 0, 5] });
    r.say(ask(0x38, 4, { command: 'end', subscribeId: 's1' }));
    r.out.length = 0;
    r.store(0).load(deviceEntry('opal')!.presets![1], 1);
    r.bridge.flush();
    expect(r.out).toEqual([]);
  });

  // The example for whoever writes the controller: made by the code above, so it is always true.
  // After a wanted change: npx vitest run packages/studio/test/midi-ci.test.ts -u
  it('docs/midi-ci-example.json is a real exchange', async () => {
    const r = rig(512, 'basalt');
    const steps: object[] = [];
    const hex = (m: number[]) => m.map((b) => b.toString(16).padStart(2, '0').toUpperCase()).join(' ');
    const step = (what: string, m: number[] | null, act?: () => void) => {
      let out: number[][];
      if (m) out = r.say(m).out;
      else {
        r.out.length = 0;
        act!();
        r.bridge.flush();
        out = [...r.out];
      }
      const pe = out.length && out[0][0] === 0xf0 && [0x35, 0x38, 0x39].includes(out[0][4]);
      const parts = pe ? out.map(open) : [];
      const body = parts.map((p) => p.body).join('');
      steps.push({ what, ...(m ? { phone: hex(m) } : {}), studio: out.map(hex), ...(pe ? { header: parts[0].header, data: body ? JSON.parse(body) : null } : {}) });
    };
    step('Discovery: who is there? (the phone takes messages of up to 512 bytes)', discovery(512));
    step('Property Exchange capabilities', [...head(0x30), 1, 0, 0, 0xf7]);
    step('Which resources are there?', ask(0x34, 1, { resource: 'ResourceList' }));
    step('Which instruments, on which channels, with which program?', ask(0x34, 2, { resource: 'ChannelList' }));
    step('Every control of channel 1: name, CC, range, value now (in several chunks: join the data, then parse)', ask(0x34, 3, { resource: 'ChCtrlList', resId: 'ch1' }));
    step('The programs of the instrument on channel 1', ask(0x34, 4, { resource: 'ProgramList', resId: 'basalt' }));
    step('Tell me when a program or an instrument changes', ask(0x38, 5, { command: 'start', resource: 'ChannelList' }));
    step('Optional: the current values again, as plain MIDI messages (channel 1)', [...head(0x42, STUDIO, 0), ALL, 0, 0, 0x1a, 0, 0xf7]);
    step('Someone loads program 2 in the studio: the subscription says so (the new values follow as CCs)', null, () => r.store(0).load(deviceEntry('basalt')!.presets![2], 2));
    step('The phone confirms it', [...ask(0x39, 1, { status: 200, subscribeId: 's1' })]);
    await expect(JSON.stringify({ note: 'phone MUID 0x0123456, studio MUID 0x0ABCDEF: both are random in real life. Hex strings are whole MIDI messages.', steps }, null, 1) + '\n').toMatchFileSnapshot('../../../docs/midi-ci-example.json');
  });
});

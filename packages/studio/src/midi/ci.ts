// MIDI-CI 1.2 over SysEx: a controller discovers the studio, then reads who plays on each channel, every knob
// (name, number, range, value now) and the presets, and is told when one changes. The studio only answers.
// Specs: M2-101 (MIDI-CI), M2-103 (Property Exchange), M2-105 / 107 / 117 (the resources). Worked example: docs/midi-ci-example.json.
import type { MidiMessage } from './values';

type Json = Record<string, unknown>;

/** What the bridge knows and the controller can ask for. */
export interface CiSource {
  /** Every channel in use, as the ChannelList resource has it. */
  channels(): Json[];
  /** ChCtrlList for one channel (0-15), or null when nothing is there. */
  controls(ch: number): Json[] | null;
  /** ProgramList for an instrument ("basalt"). */
  programs(id: string): Json[] | null;
  /** The named values of a control that is a list. */
  options(id: string): Json[] | null;
  /** Current values as plain messages: one channel's, in the order the spec asks for. */
  report(ch: number, bits: number, changedOnly: boolean): MidiMessage[];
  /** Channels in use (0-15). */
  used(): number[];
}

interface Peer {
  from: string;
  version: number;
  max: number;
  /** ChannelList subscription, and the list it was last told about. */
  sub: string | null;
  told: string;
}

export const REPORTED = { cc: 2, nrpn: 8, program: 16 };
const ALL = 0x7f;
const BROADCAST = 0x0fffffff;
const le = (v: number, n: number) => Array.from({ length: n }, (_, i) => (v >> (7 * i)) & 127);
const rd = (d: ArrayLike<number>, at: number, n: number) => {
  let v = 0;
  for (let i = 0; i < n; i++) v |= ((d[at + i] ?? 0) & 127) << (7 * i);
  return v;
};
/** JSON in 7-bit ASCII: anything else is written \uXXXX. */
const text = (v: unknown) =>
  [...JSON.stringify(v).replace(/[\u007f-\uffff]/g, (c) => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0'))].map((c) => c.charCodeAt(0));

/** Manufacturer 7D (non-commercial), family, model, version: the same in Discovery and DeviceInfo. */
const IDENTITY = { maker: [0x7d, 0, 0], family: [0, 0], model: [1, 0], version: [1, 0, 0, 0] };
const RESOURCES: Json[] = [
  { resource: 'DeviceInfo' },
  { resource: 'ChannelList', canSubscribe: true },
  { resource: 'ProgramList', requireResId: true, canPaginate: true },
  { resource: 'ChCtrlList', requireResId: true },
  { resource: 'CtrlMapList', requireResId: true },
];

export class CiResponder {
  private peers = new Map<number, Peer>();
  private request = 0;
  private subs = 0;

  /** `muid`: our 28-bit address, new for every visit. */
  constructor(private src: CiSource, private send: (to: string, message: MidiMessage) => void, readonly muid = Math.floor(Math.random() * 0x0fffff00)) {}

  private head(sub: number, version: number, to: number, device = ALL) {
    return [0xf0, 0x7e, device, 0x0d, sub, version, ...le(this.muid, 4), ...le(to, 4)];
  }
  /** Send a Property Exchange message, in as many chunks as the other side needs. */
  private property(sub: number, muid: number, request: number, header: Json, data?: unknown) {
    const p = this.peers.get(muid)!;
    const h = text(header);
    const body = data === undefined ? [] : text(data);
    const room = (first: boolean) => Math.max(16, Math.min(p.max, 4096) - 24 - (first ? h.length : 0));
    const parts = [body.slice(0, room(true))];
    for (let at = parts[0].length; at < body.length; at += room(false)) parts.push(body.slice(at, at + room(false)));
    parts.forEach((part, i) => {
      const hd = i ? [] : h;
      this.send(p.from, [...this.head(sub, p.version, muid), request, ...le(hd.length, 2), ...hd, ...le(parts.length, 2), ...le(i + 1, 2), ...le(part.length, 2), ...part, 0xf7]);
    });
  }
  private nak(muid: number, sub: number, status: number, device = ALL) {
    const p = this.peers.get(muid)!;
    this.send(p.from, [...this.head(0x7f, p.version, muid, device), ...(p.version >= 2 ? [sub, status, 0, 0, 0, 0, 0, 0, 0, 0] : []), 0xf7]);
  }

  /** One MIDI-CI message. 'values' = this controller shows our values, so it should be kept up to date from now on. */
  receive(d: ArrayLike<number>, from: string): 'values' | 'loop' | null {
    if (d[0] !== 0xf0 || d[1] !== 0x7e || d[3] !== 0x0d || d.length < 15) return null;
    const device = d[2], sub = d[4];
    const muid = rd(d, 6, 4), to = rd(d, 10, 4);
    if (muid === this.muid) return 'loop';
    if (sub === 0x70) {
      const version = Math.max(1, Math.min(2, d[5]));
      const old = this.peers.get(muid);
      const p: Peer = { from, version, max: Math.max(128, rd(d, 26, 4)), sub: old?.sub ?? null, told: old?.told ?? '' };
      this.peers.set(muid, p);
      this.send(from, [...this.head(0x71, version, muid), ...IDENTITY.maker, ...IDENTITY.family, ...IDENTITY.model, ...IDENTITY.version,
        0x08 | 0x10, ...le(4096, 4), ...(version >= 2 ? [d.length > 31 ? d[30] : 0, ALL] : []), 0xf7]);
      return null;
    }
    if (sub === 0x7e) {
      this.peers.delete(rd(d, 14, 4));
      return null;
    }
    const p = this.peers.get(muid);
    if (to !== this.muid || !p) return null; // for someone else, or it never said hello
    p.from = from;
    switch (sub) {
      case 0x30:
        this.send(from, [...this.head(0x31, p.version, muid), 4, ...(p.version >= 2 ? [0, 0] : []), 0xf7]);
        return null;
      case 0x34: return this.get(d, muid);
      case 0x36: {
        this.property(0x37, muid, d[14], { status: 405, message: 'Send the Control Change instead.' });
        return null;
      }
      case 0x38: return this.subscribe(d, muid, p);
      case 0x40:
        this.send(from, [...this.head(0x41, p.version, muid), 1, 0xf7]);
        return null;
      case 0x42: return this.report(d, muid, device);
      case 0x35: case 0x37: case 0x39: case 0x3f: case 0x7d: case 0x7f: return null; // answers: nothing to say back
      default:
        this.nak(muid, sub, 0x01, device);
        return null;
    }
  }
  private headerOf(d: ArrayLike<number>): Json | null {
    const n = rd(d, 15, 2);
    try {
      const h = JSON.parse(String.fromCharCode(...Array.from({ length: n }, (_, i) => d[17 + i] ?? 0)));
      return h && typeof h === 'object' ? h : null;
    } catch {
      return null;
    }
  }
  private get(d: ArrayLike<number>, muid: number): 'values' | null {
    const h = this.headerOf(d);
    const reply = (header: Json, data?: unknown) => this.property(0x35, muid, d[14], header, data);
    if (typeof h?.resource !== 'string') {
      reply({ status: 400, message: 'The header does not name a resource.' });
      return null;
    }
    const id = typeof h.resId === 'string' ? h.resId : '';
    let data: unknown = null;
    switch (h.resource) {
      case 'ResourceList': data = RESOURCES; break;
      case 'DeviceInfo':
        data = { manufacturerId: IDENTITY.maker, familyId: IDENTITY.family, modelId: IDENTITY.model, versionId: IDENTITY.version,
          manufacturer: 'free-web-music', family: 'free-web-music', model: 'Studio', version: '1' };
        break;
      case 'ChannelList': data = this.src.channels(); break;
      case 'ChCtrlList': data = /^ch([1-9]|1[0-6])$/.test(id) ? this.src.controls(Number(id.slice(2)) - 1) : null; break;
      case 'CtrlMapList': data = this.src.options(id); break;
      case 'ProgramList': {
        const all = this.src.programs(id);
        if (!all) break;
        const from = Math.max(0, Number(h.offset) || 0);
        const n = h.limit == null ? all.length : Math.max(0, Number(h.limit) || 0);
        reply({ status: 200, totalCount: all.length }, all.slice(from, from + n));
        return null;
      }
    }
    if (data) reply({ status: 200 }, data);
    else reply({ status: 404, message: 'Not found.' });
    return data && h.resource === 'ChCtrlList' ? 'values' : null;
  }
  private subscribe(d: ArrayLike<number>, muid: number, p: Peer): null {
    const h = this.headerOf(d);
    const reply = (header: Json) => this.property(0x39, muid, d[14], header);
    if (h?.command === 'start' && h.resource === 'ChannelList') {
      p.sub = `s${++this.subs}`;
      p.told = JSON.stringify(this.src.channels());
      reply({ status: 200, subscribeId: p.sub });
    } else if (h?.command === 'end' && p.sub && h.subscribeId === p.sub) {
      reply({ status: 200, subscribeId: p.sub });
      p.sub = null;
    } else reply({ status: h?.command === 'start' ? 404 : 400, message: 'Only ChannelList can be subscribed to.' });
    return null;
  }
  private report(d: ArrayLike<number>, muid: number, device: number): 'values' | null {
    const p = this.peers.get(muid)!;
    const used = this.src.used();
    if (device < 16 && !used.includes(device)) {
      this.nak(muid, 0x42, 0x03, device);
      return null;
    }
    const amount = d[14];
    const bits = d[17] & (REPORTED.cc | REPORTED.nrpn | REPORTED.program);
    this.send(p.from, [...this.head(0x43, p.version, muid, device), 0, 0, bits, 0, 0xf7]);
    if (amount) for (const ch of device < 16 ? [device] : used) for (const m of this.src.report(ch, bits, amount === 1)) this.send(p.from, m);
    this.send(p.from, [...this.head(0x44, p.version, muid, device), 0xf7]);
    return amount ? 'values' : null;
  }

  /** Tell subscribers when the instruments or their presets changed. */
  changed() {
    let list: Json[] | null = null;
    for (const [muid, p] of this.peers) {
      if (!p.sub) continue;
      list ??= this.src.channels();
      const now = JSON.stringify(list);
      if (now === p.told) continue;
      p.told = now;
      this.request = (this.request + 1) & 127;
      const full = { command: 'full', subscribeId: p.sub };
      // the spec: the whole list when it fits in one message, else "come and get it"
      if (text(full).length + text(list).length + 24 <= Math.min(p.max, 4096)) this.property(0x38, muid, this.request, full, list);
      else this.property(0x38, muid, this.request, { command: 'notify', subscribeId: p.sub });
    }
  }
  /** A device was unplugged: forget who was on it. */
  forget(from: string) {
    for (const [muid, p] of this.peers) if (p.from === from) this.peers.delete(muid);
  }
  /** MIDI is switched off: our address is no longer valid. */
  bye() {
    for (const from of new Set([...this.peers.values()].map((p) => p.from))) this.send(from, [...this.head(0x7e, 2, BROADCAST), ...le(this.muid, 4), 0xf7]);
    this.peers.clear();
  }
}

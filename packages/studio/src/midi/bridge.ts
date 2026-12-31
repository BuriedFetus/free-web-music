// The studio's side of docs/MIDI.md: instrument n ↔ MIDI channel, both ways. Knows nothing about browsers or
// devices (useMidi.ts does that): messages come in through `receive`, and go out through `send`. A bridge speaks
// MIDI 1.0 bytes, or (`midi2`) MIDI 2.0: 32-bit values, one message per value. SysEx is bytes in both.
import { deviceEntry } from '../devices/registry';
import { noteMineLoaded, presetName } from '../devices/soundEdited';
import type { MixSettings, Project } from '../model/project';
import { CiResponder, REPORTED } from './ci';
import map from './map.json';
import { decode, encode, type Bits, type MidiMessage, type MidiType } from './values';

interface Slot {
  key: string;
  type: MidiType;
  count: number;
  cc: number | null;
  nrpn: number | null;
  /** What MIDI-CI says about it. */
  about: { title: string; path: string; default: number; min?: number; max?: number; unit?: string; curve?: string; options?: string[] };
}
interface Instrument {
  number: number;
  slots: Slot[];
  byCC: Map<number, Slot>;
  byNRPN: Map<number, Slot>;
}

/** The knobs every synth has (cutoff, resonance, envelope, glide, level): a controller with few knobs takes these first. */
const USUAL = new Set([3, 5, 71, 72, 73, 74, 75, 79]);
/** A 7-bit value on MIDI 2.0's 32-bit scale. */
const wide = (n: number) => (n <= 64 ? n * 2 ** 25 : 2 ** 31 + Math.round(((n - 64) / 63) * (2 ** 31 - 1)));
const MIX: { key: string; mix: 'level' | 'pan' | 'rev' | 'dly'; cc: number; title: string; default: number }[] = map.mixer.map((m) => ({
  title: m.label, default: m.default,
  key: m.id, mix: m.id.slice(4) as 'level' | 'pan' | 'rev' | 'dly', cc: m.cc,
}));
const INSTRUMENTS = new Map<string, Instrument>(
  map.instruments.map((d) => {
    const slots = d.params.map((p): Slot => ({ key: p.id, type: p.type as MidiType, count: ('options' in p && p.options?.length) || 1, cc: p.cc, nrpn: p.nrpn,
      about: { title: p.label, path: `/${p.section}/${p.label.replaceAll('/', '-')}`, default: p.default, ...('options' in p ? { options: p.options } : { min: p.min, max: p.max, unit: p.unit, curve: p.curve }) } }));
    return [d.id, {
      number: d.number, slots,
      byCC: new Map(slots.filter((s) => s.cc != null).map((s) => [s.cc!, s])),
      byNRPN: new Map(slots.map((s) => [s.nrpn!, s])),
    }];
  }),
);

/** Our own SysEx: F0 7D 'F' 'W' 'M' type … F7. */
const HEAD = [0xf0, 0x7d, 0x46, 0x57, 0x4d];
const ASK = 1, WHO = 2, DONE = 3;
const ALL = 0x7f;
/** More changes than this at once = a new sound (a preset, an undo): the whole channel is sent again. */
const BIG_CHANGE = 4;

export interface BridgeHost {
  project: Project;
  /** To every device that gets the studio's values. */
  send(message: MidiMessage): void;
  /** An answer, to one device. */
  sendTo?(device: string, message: MidiMessage): void;
  noteOn(track: string, note: number, velocity: number): void;
  noteOff(track: string, note: number): void;
  /** A knob was turned from a device (Rec + Play writes it as automation). */
  paramChanged(track: string, id: string, v: number): void;
}

interface Known {
  /** Instrument + name: when it changes, the channel holds something else. */
  who: string;
  track: string;
  preset: number;
  sent: Map<string, number>;
}

export class MidiBridge {
  private known = new Map<number, Known>();
  private nrpn = new Map<string, { msb: number; lsb: number; hi: number }>();
  private held = new Map<string, { track: string; note: number }>();
  private timer: ReturnType<typeof setTimeout> | undefined;
  private off: () => void;
  /** MIDI-CI: a controller asks, the studio answers. */
  readonly ci: CiResponder;

  constructor(private host: BridgeHost, muid?: number, private midi2 = false) {
    this.ci = new CiResponder({
      channels: () => this.channelList(),
      controls: (ch) => this.controls(ch),
      programs: (id) => map.instruments.find((d) => d.id === id)?.presets.map((title, i) => ({ title, bankPC: [0, 0, i] })) ?? null,
      options: (id) => {
        const [dev, n] = id.split('_');
        const s = INSTRUMENTS.get(dev)?.byNRPN.get(Number(n));
        return s?.type === 'list' && n !== '' ? s.about.options!.map((title, i) => ({ value: wide(encode('list', i, 7, s.count)), title })) : null;
      },
      report: (ch, bits, changedOnly) => this.report(ch, bits, changedOnly),
      used: () => [...this.read().keys()].sort((a, b) => a - b),
    }, (to, m) => host.sendTo?.(to, m), muid);
    this.known = this.read();
    // At most one round of values per screen frame, however fast a knob turns.
    this.off = host.project.subscribe(() => {
      this.timer ??= setTimeout(() => {
        this.timer = undefined;
        this.flush();
      }, 16);
    });
  }
  destroy() {
    this.off();
    clearTimeout(this.timer);
    this.ci.bye();
    this.releaseAll();
  }

  /** How finely this bridge tells a parameter. */
  private bits(s?: Slot): Bits {
    return this.midi2 ? 32 : s && s.cc == null ? 14 : 7;
  }
  private program(ch: number, n: number): MidiMessage {
    return this.midi2 ? Uint32Array.of(0x40c00000 | (ch << 16), (n & 127) << 24) : [0xc0 | ch, n & 127];
  }

  // ---- studio → device ----
  /** What every channel should show now. */
  private read(): Map<number, Known> {
    const { project } = this.host;
    const out = new Map<number, Known>();
    for (const [track, ch] of project.channels()) {
      const t = project.track(track);
      const inst = t && INSTRUMENTS.get(t.device);
      const store = t && project.deviceStore(track, deviceEntry(t.device)!.manifest!);
      if (!t || !inst || !store) continue;
      const sent = new Map<string, number>();
      const { params } = store.getState();
      for (const s of inst.slots) sent.set(s.key, encode(s.type, params[s.key] ?? 0, this.bits(s), s.count));
      const mix = project.mix(track);
      for (const m of MIX) sent.set(m.key, encode('float', m.mix === 'pan' ? (mix.pan + 1) / 2 : mix[m.mix], this.bits()));
      out.set(ch, { who: `${t.device}|${t.name}`, track, preset: store.getState().preset, sent });
    }
    return out;
  }
  private value(ch: number, key: string, n: number) {
    for (const m of this.message(ch, key, n)) this.host.send(m);
  }
  private message(ch: number, key: string, n: number): MidiMessage[] {
    const cc = (num: number): MidiMessage => (this.midi2 ? Uint32Array.of(0x40b00000 | (ch << 16) | (num << 8), n) : [0xb0 | ch, num, n]);
    const mix = MIX.find((m) => m.key === key);
    if (mix) return [cc(mix.cc)];
    const t = this.host.project.track(this.known.get(ch)!.track);
    const s = t && INSTRUMENTS.get(t.device)?.slots.find((x) => x.key === key);
    if (!s) return [];
    if (s.cc != null) return [cc(s.cc)];
    if (this.midi2) return [Uint32Array.of(0x40300000 | (ch << 16) | ((s.nrpn! >> 7) << 8) | (s.nrpn! & 127), n)];
    return [[99, s.nrpn! >> 7], [98, s.nrpn! & 127], [6, n >> 7], [38, n & 127]].map(([cc, v]) => [0xb0 | ch, cc, v]);
  }

  // ---- what MIDI-CI can ask ----
  private slotsOf(ch: number): { slots: Slot[]; device: string; sent: Map<string, number> } | null {
    const k = this.read().get(ch);
    const t = k && this.host.project.track(k.track);
    return t ? { slots: INSTRUMENTS.get(t.device)!.slots, device: t.device, sent: k.sent } : null;
  }
  private channelList() {
    const { project } = this.host;
    return [...this.read()].sort((a, b) => a[0] - b[0]).map(([ch, k]) => {
      const t = project.track(k.track)!;
      const store = project.deviceStore(k.track, deviceEntry(t.device)!.manifest!)!;
      return {
        title: t.name, channel: ch + 1, programTitle: presetName(store, t.device) ?? '', bankPC: [0, 0, k.preset],
        links: [{ resource: 'ChCtrlList', resId: `ch${ch + 1}` }, { resource: 'ProgramList', resId: t.device }],
      };
    });
  }
  /** Every knob of a channel: the standard fields, and ours (x-…): its id, the value now as you would send it, and its real range. */
  private controls(ch: number) {
    const c = this.slotsOf(ch);
    if (!c) return null;
    const knobs = c.slots.map((s) => ({
      title: s.about.title,
      priority: s.cc == null ? 5 : USUAL.has(s.cc) ? 1 : 3,
      ctrlType: s.cc == null ? 'nrpn' : 'cc',
      ctrlIndex: s.cc == null ? [s.nrpn! >> 7, s.nrpn! & 127] : [s.cc],
      default: wide(encode(s.type, s.about.default, 7, s.count)),
      numSigBits: this.bits(s),
      paramPath: s.about.path,
      ...(s.type === 'list' ? { typeHint: 'valueSelect', stepCount: s.count, ctrlMapId: `${c.device}_${s.nrpn}` } : { typeHint: 'continuous' }),
      'x-id': s.key,
      'x-value': c.sent.get(s.key)!,
      ...(s.about.options ? { 'x-options': s.about.options } : { 'x-min': s.about.min, 'x-max': s.about.max, 'x-unit': s.about.unit, 'x-curve': s.about.curve }),
    }));
    const mixer = MIX.map((m) => ({
      title: m.title, priority: 2, ctrlType: 'cc', ctrlIndex: [m.cc], default: wide(encode('float', m.default, 7)), numSigBits: this.bits(), paramPath: `/mixer/${m.title}`, typeHint: 'continuous',
      'x-id': m.key, 'x-value': c.sent.get(m.key)!, 'x-min': m.mix === 'pan' ? -100 : 0, 'x-max': 100, 'x-unit': '%', 'x-curve': 'lin',
    }));
    return [...knobs, ...mixer].sort((a, b) => a.priority - b.priority);
  }
  private report(ch: number, bits: number, changedOnly: boolean): MidiMessage[] {
    const c = this.slotsOf(ch);
    if (!c) return [];
    const moved = (key: string, s?: Slot) => !changedOnly || c.sent.get(key) !== (s ? encode(s.type, s.about.default, this.bits(s), s.count) : encode('float', MIX.find((m) => m.key === key)!.default, this.bits()));
    const ccs = [...c.slots.filter((s) => s.cc != null && moved(s.key, s)).map((s) => ({ cc: s.cc!, key: s.key })), ...MIX.filter((m) => moved(m.key))].sort((a, b) => a.cc - b.cc);
    return [
      ...(bits & REPORTED.cc ? ccs.flatMap((x) => this.message(ch, x.key, c.sent.get(x.key)!)) : []),
      ...(bits & REPORTED.nrpn ? c.slots.filter((s) => s.cc == null && moved(s.key, s)).flatMap((s) => this.message(ch, s.key, c.sent.get(s.key)!)) : []),
      ...(bits & REPORTED.program ? [this.program(ch, this.read().get(ch)!.preset)] : []),
    ];
  }
  private who(ch: number) {
    const k = this.known.get(ch);
    const t = k && this.host.project.track(k.track);
    const inst = t && INSTRUMENTS.get(t.device);
    const name = t ? [...t.name].map((c) => c.charCodeAt(0)).map((c) => (c >= 32 && c < 127 ? c : 63)) : [];
    this.host.send([...HEAD, WHO, ch, inst ? inst.number : ALL, ...name, 0xf7]);
  }
  private sendChannel(ch: number) {
    this.who(ch);
    const k = this.known.get(ch);
    if (k) this.host.send(this.program(ch, k.preset));
    for (const [key, n] of this.known.get(ch)?.sent ?? []) this.value(ch, key, n);
  }
  /** Everything, for a device that just arrived or asked: who is on each channel and all values. */
  sendAll(ch = ALL) {
    this.known = this.read();
    if (ch === ALL) for (let c = 0; c < 16; c++) this.sendChannel(c);
    else this.sendChannel(ch);
    this.host.send([...HEAD, DONE, ch, 0xf7]);
  }
  /** Send what changed since the last time. */
  flush() {
    const before = this.known;
    this.known = this.read();
    for (let ch = 0; ch < 16; ch++) {
      const a = before.get(ch);
      const b = this.known.get(ch);
      if (!a && !b) continue;
      const changed = a && b ? [...b.sent].filter(([k, n]) => a.sent.get(k) !== n) : [];
      if (!a || !b || a.who !== b.who || a.track !== b.track || a.preset !== b.preset || changed.length > BIG_CHANGE) {
        this.sendChannel(ch);
        this.host.send([...HEAD, DONE, ch, 0xf7]);
      } else for (const [k, n] of changed) this.value(ch, k, n);
    }
    this.ci.changed();
  }

  // ---- device → studio ----
  /** One whole MIDI message from the device `from`. 'ask' = it wants the values; 'values' = it read them by MIDI-CI and wants to stay up to date; 'loop' = it is our own output coming back. */
  receive(d: ArrayLike<number>, from = ''): 'ask' | 'values' | 'loop' | null {
    if (d instanceof Uint32Array) return this.receiveWide(d[0], d[1], from);
    if (d[0] === 0xf0) {
      if (d[1] === 0x7e) return this.ci.receive(d, from);
      if (HEAD.some((b, i) => d[i] !== b)) return null;
      return d[5] === ASK ? 'ask' : d[5] === WHO || d[5] === DONE ? 'loop' : null;
    }
    if (d[0] < 0x80 || d[0] >= 0xf0) return null; // clock and other system messages
    const ch = d[0] & 15;
    const kind = d[0] & 0xf0;
    if (kind === 0x80 || (kind === 0x90 && d[2] === 0)) {
      this.release(`${from}|${ch}|${d[1]}`);
      return null;
    }
    const track = this.trackOn(ch);
    if (!track) return null;
    if (kind === 0x90) this.press(track, ch, d[1], d[2] / 127, from);
    else if (kind === 0xc0) this.preset(track, d[1]);
    else if (kind === 0xb0) this.control(track, ch, d[1], d[2], from);
    return null;
  }
  /** One MIDI 2.0 message (M2-104, "Universal MIDI Packet"). */
  private receiveWide(w: number, v: number, from: string): 'ask' | 'values' | 'loop' | null {
    const type = w >>> 28;
    if (type === 2) return this.receive([(w >>> 16) & 255, (w >>> 8) & 127, w & 127], from); // MIDI 1.0 in a packet
    if (type !== 4) return null; // clock, and what the system handles itself
    const ch = (w >>> 16) & 15, a = (w >>> 8) & 127, b = w & 127;
    const kind = (w >>> 20) & 15;
    if (kind === 0x8) {
      this.release(`${from}|${ch}|${a}`);
      return null;
    }
    const track = this.trackOn(ch);
    if (!track) return null;
    if (kind === 0x9) this.press(track, ch, a, Math.max(1, v >>> 16) / 65535, from); // velocity 0 is a (very soft) note in MIDI 2.0
    else if (kind === 0xc) this.preset(track, v >>> 24);
    else if (kind === 0xb) {
      if (a === 120 || a === 123) this.releaseAll(`${from}|${ch}|`);
      else this.byNumber(track, ch, a, v, 32);
    } else if (kind === 0x3 || kind === 0x5) {
      const s = INSTRUMENTS.get(this.device(track))?.byNRPN.get(a * 128 + b);
      if (kind === 0x3) this.set(track, ch, s, v, 32);
      else if (s?.type === 'float') this.nudge(track, ch, s, (v | 0) / 2 ** 32);
    }
    return null;
  }
  private trackOn(ch: number): string | undefined {
    return [...this.host.project.channels()].find(([, c]) => c === ch)?.[0];
  }
  private press(track: string, ch: number, note: number, velocity: number, from: string) {
    const id = `${from}|${ch}|${note}`;
    this.release(id);
    this.held.set(id, { track, note });
    this.host.noteOn(track, note, velocity);
  }
  /** The value asked for by one device over a channel: 0..15, or all of them. */
  static askedFor(d: ArrayLike<number>): number {
    return d[6] < 16 ? d[6] : ALL;
  }
  private release(id: string) {
    const h = this.held.get(id);
    if (!h) return;
    this.held.delete(id);
    this.host.noteOff(h.track, h.note);
  }
  /** Let go of every key a device holds (it was unplugged, or MIDI was switched off), so no note hangs. */
  releaseAll(prefix = '') {
    for (const id of [...this.held.keys()]) if (id.startsWith(prefix)) this.release(id);
  }
  private control(track: string, ch: number, cc: number, n: number, from: string) {
    if (cc === 120 || cc === 123) return this.releaseAll(`${from}|${ch}|`);
    const k = `${from}|${ch}`;
    const sel = this.nrpn.get(k) ?? { msb: ALL, lsb: ALL, hi: 0 };
    this.nrpn.set(k, sel);
    if (cc === 99) return void (sel.msb = n);
    if (cc === 98) return void (sel.lsb = n);
    if (cc === 100 || cc === 101) return void (sel.msb = sel.lsb = ALL); // an RPN: not ours
    if (cc === 6) return void (sel.hi = n);
    if (cc === 38) return this.set(track, ch, INSTRUMENTS.get(this.device(track))?.byNRPN.get(sel.msb * 128 + sel.lsb), (sel.hi << 7) | n, 14);
    this.byNumber(track, ch, cc, n, 7);
  }
  private byNumber(track: string, ch: number, cc: number, n: number, bits: Bits) {
    const mix = MIX.find((m) => m.cc === cc);
    if (mix) {
      const v = decode('float', n, bits);
      this.known.get(ch)?.sent.set(mix.key, encode('float', v, this.bits()));
      this.host.project.setMix(track, { [mix.mix]: mix.mix === 'pan' ? v * 2 - 1 : v } as Partial<MixSettings>);
    } else this.set(track, ch, INSTRUMENTS.get(this.device(track))?.byCC.get(cc), n, bits);
  }
  private device(track: string): string {
    return this.host.project.track(track)?.device ?? '';
  }
  private set(track: string, ch: number, s: Slot | undefined, n: number, bits: Bits) {
    if (s) this.put(track, ch, s, decode(s.type, n, bits, s.count));
  }
  /** A turn, not a position (MIDI 2.0's relative controller): what a gyro or an endless knob sends. */
  private nudge(track: string, ch: number, s: Slot, by: number) {
    const now = this.host.project.deviceStore(track, deviceEntry(this.device(track))!.manifest!)?.getState().params[s.key] ?? 0;
    this.put(track, ch, s, Math.max(0, Math.min(1, now + by)));
  }
  private put(track: string, ch: number, s: Slot, v: number) {
    const store = this.host.project.deviceStore(track, deviceEntry(this.device(track))!.manifest!);
    if (!store) return;
    // noted as sent, so a device's own move is not echoed back to it
    this.known.get(ch)?.sent.set(s.key, encode(s.type, v, this.bits(s), s.count));
    store.setParam(s.key, v);
    this.host.paramChanged(track, s.key, v);
  }
  private preset(track: string, n: number) {
    const entry = deviceEntry(this.device(track));
    const p = entry?.presets?.[n];
    const store = entry?.manifest && this.host.project.deviceStore(track, entry.manifest);
    if (!p || !store) return;
    const now = store.getState().params;
    const kept = Object.fromEntries((entry.presetKeep ?? []).filter((k) => now[k] != null).map((k) => [k, now[k]]));
    noteMineLoaded(store, null);
    store.load({ params: { ...p.params, ...kept }, routes: p.routes, waves: p.waves }, n);
  }
}

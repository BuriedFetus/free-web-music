// How the studio reaches MIDI devices. In a browser: Web MIDI (MIDI 1.0 only). A host that can do more, such as the
// application with the system's own MIDI 2.0, passes its driver as <Studio midi={…}>.
import type { MidiMessage } from './values';

export interface MidiPort {
  id: string;
  name: string;
  /** It can play the studio / it can get the studio's values. A device may be two ports with one name. */
  in: boolean;
  out: boolean;
  /** It speaks MIDI 2.0: messages to and from it are packets (Uint32Array), SysEx stays bytes. */
  midi2?: boolean;
}
export interface MidiSession {
  /** Some of its ports may speak MIDI 2.0. */
  midi2: boolean;
  /** What is plugged in now. */
  ports(): MidiPort[];
  listen(id: string, on: boolean): void;
  send(id: string, message: MidiMessage): void;
  close(): void;
}
export interface MidiDriver {
  supported(): boolean;
  /** `change`: something was plugged in or out. `message`: one whole message from a port that is listened to. */
  open(on: { change(): void; message(id: string, data: ArrayLike<number>): void }): Promise<MidiSession>;
}

const nameOf = (p: MIDIPort) => p.name || p.manufacturer || 'MIDI device';
export const webMidi: MidiDriver = {
  supported: () => typeof navigator !== 'undefined' && !!navigator.requestMIDIAccess,
  async open(on) {
    const access = await navigator.requestMIDIAccess({ sysex: true });
    access.onstatechange = () => on.change();
    const inputs = () => [...access.inputs.values()];
    const outputs = () => [...access.outputs.values()];
    const there = (p: MIDIPort) => p.state === 'connected';
    return {
      midi2: false,
      ports: () => [
        ...inputs().filter(there).map((p) => ({ id: `in:${p.id}`, name: nameOf(p), in: true, out: false })),
        ...outputs().filter(there).map((p) => ({ id: `out:${p.id}`, name: nameOf(p), in: false, out: true })),
      ],
      listen(id, yes) {
        const p = inputs().find((x) => `in:${x.id}` === id);
        if (p) p.onmidimessage = yes ? (e: MIDIMessageEvent) => e.data && on.message(id, e.data) : null;
      },
      send: (id, m) => outputs().find((x) => `out:${x.id}` === id)?.send(m as number[]),
      close() {
        access.onstatechange = null;
        for (const p of inputs()) {
          p.onmidimessage = null;
          void p.close();
        }
        for (const p of outputs()) void p.close();
      },
    };
  },
};

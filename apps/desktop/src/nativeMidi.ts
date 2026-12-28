// The studio's MIDI driver for the application: the system's own MIDI, with MIDI 2.0 (midi/src/main.rs says what the
// lines mean). When the helper can't run on this computer: Web MIDI, as in a browser.
import { webMidi, type MidiDriver, type MidiMessage, type MidiPort } from '@fwm/studio';
import type { AppBridge } from './bridge';

const hex = (n: number, digits: number) => n.toString(16).padStart(digits, '0');
export const toLine = (id: string, m: MidiMessage) =>
  m instanceof Uint32Array ? `u ${id} ${Array.from(m, (w) => hex(w, 8)).join('')}\n` : `b ${id} ${m.map((b) => hex(b, 2)).join('')}\n`;
export function fromHex(kind: string, s: string): Uint8Array | Uint32Array {
  const size = kind === 'u' ? 8 : 2;
  const n = Array.from({ length: s.length / size }, (_, i) => parseInt(s.slice(i * size, (i + 1) * size), 16));
  return kind === 'u' ? Uint32Array.from(n) : Uint8Array.from(n);
}

export const nativeMidi = (app: AppBridge['midi']): MidiDriver => ({
  supported: () => true,
  async open(on) {
    let ports: MidiPort[] = [];
    let ready = false;
    const off = app.hear((lines) => {
      for (const line of lines) {
        const [kind, id, data] = line.split(' ', 3);
        if (kind === 'ports') {
          ports = JSON.parse(line.slice(6));
          if (ready) on.change();
        } else if ((kind === 'b' || kind === 'u') && ready) on.message(id, fromHex(kind, data));
      }
    });
    if (!(await app.open())) {
      off();
      return webMidi.open(on);
    }
    ready = true;
    // one trip for everything said in the same moment (a whole song's values are thousands of lines)
    let waiting = '';
    const write = (line: string) => {
      if (!waiting) queueMicrotask(() => {
        app.write(waiting);
        waiting = '';
      });
      waiting += line;
    };
    return {
      midi2: true,
      ports: () => ports,
      listen: (id, yes) => write(`listen ${id} ${yes ? 1 : 0}\n`),
      send: (id, m) => write(toLine(id, m)),
      close() {
        off();
        if (waiting) app.write(waiting);
        waiting = '';
        app.close();
      },
    };
  },
});

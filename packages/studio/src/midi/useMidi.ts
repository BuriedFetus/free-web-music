// MIDI devices in this browser (Web MIDI), wired to the bridge. Off until the person switches it on in ☰ → MIDI;
// the choice is theirs alone (kept in this browser, never in the song).
import { useCallback, useEffect, useRef, useState } from 'react';
import type { Project } from '../model/project';
import { MidiBridge, type BridgeHost } from './bridge';

export type MidiStatus = 'off' | 'asking' | 'on' | 'blocked' | 'unsupported';
export interface MidiDevice {
  name: string;
  /** Its notes and knobs play the studio. */
  listen: boolean;
  /** It gets the studio's values. Off until it asks for them: a synth on the desk must not be changed by surprise. */
  send: boolean;
  canListen: boolean;
  canSend: boolean;
}
export interface MidiCtl {
  status: MidiStatus;
  devices: MidiDevice[];
  setOn(on: boolean): void;
  setDevice(name: string, patch: { listen?: boolean; send?: boolean }): void;
}

interface Saved {
  on: boolean;
  devices: Record<string, { listen?: boolean; send?: boolean }>;
}
const load = (key: string): Saved => {
  try {
    return { on: false, devices: {}, ...JSON.parse(localStorage.getItem(key) || '{}') };
  } catch {
    return { on: false, devices: {} };
  }
};
const nameOf = (p: MIDIPort) => p.name || p.manufacturer || 'MIDI device';
/** Linux's built-in cable: whatever goes in comes straight back. */
const isLoop = (name: string) => /^midi through/i.test(name);

export function useMidi(user: string, project: Project, host: Omit<BridgeHost, 'project' | 'send'>): MidiCtl {
  const key = `fwm.midi.${user}`;
  const [saved, setSaved] = useState(() => load(key));
  const savedRef = useRef(saved);
  const [status, setStatus] = useState<MidiStatus>('off');
  const [devices, setDevices] = useState<MidiDevice[]>([]);
  const hostRef = useRef(host);
  hostRef.current = host;
  const refresh = useRef<() => void>(() => {});

  const save = useCallback((next: Saved) => {
    savedRef.current = next;
    setSaved(next);
    try {
      localStorage.setItem(key, JSON.stringify(next));
    } catch {
      /* no storage: for this visit only */
    }
    refresh.current();
  }, [key]);
  const setOn = useCallback((on: boolean) => save({ ...savedRef.current, on }), [save]);
  const setDevice = useCallback((name: string, patch: { listen?: boolean; send?: boolean }) => {
    const s = savedRef.current;
    save({ ...s, devices: { ...s.devices, [name]: { ...s.devices[name], ...patch } } });
  }, [save]);

  useEffect(() => {
    if (!saved.on) {
      setStatus('off');
      setDevices([]);
      return;
    }
    if (typeof navigator === 'undefined' || !navigator.requestMIDIAccess) {
      setStatus('unsupported');
      return;
    }
    let dead = false;
    let access: MIDIAccess | null = null;
    const outs = new Map<string, MIDIOutput>(); // the devices that get values now
    let to: MIDIOutput[] = []; // where a message goes
    const loops = new Set<string>();
    const quiet = new Set<string>(); // just read everything by MIDI-CI: no need to send it all again
    const bridge = new MidiBridge({
      project,
      send: (m) => {
        for (const o of to) {
          try {
            o.send(m);
          } catch {
            /* unplugged a moment ago: the state change removes it */
          }
        }
      },
      sendTo: (name, m) => {
        if (savedRef.current.devices[name]?.send === false) return; // switched off by hand
        for (const o of access?.outputs.values() ?? []) {
          if (o.state !== 'connected' || nameOf(o) !== name) continue;
          try {
            o.send(m);
          } catch {
            /* unplugged a moment ago */
          }
        }
      },
      noteOn: (t, n, v) => hostRef.current.noteOn(t, n, v),
      noteOff: (t, n) => hostRef.current.noteOff(t, n),
      paramChanged: (t, id, v) => hostRef.current.paramChanged(t, id, v),
    });
    const sendAllTo = (o: MIDIOutput[], ch?: number) => {
      bridge.flush(); // what the other devices still had coming
      to = o;
      bridge.sendAll(ch);
      to = [...outs.values()];
    };
    const onMessage = (name: string) => (e: MIDIMessageEvent) => {
      if (!e.data) return;
      const got = bridge.receive(e.data, name);
      if (got === 'loop') {
        loops.add(name);
        update();
      } else if (got === 'values') {
        if (savedRef.current.devices[name]?.send != null) return;
        quiet.add(name);
        setDevice(name, { send: true });
        quiet.delete(name);
      } else if (got === 'ask') {
        const set = savedRef.current.devices[name];
        const mine = access ? [...access.outputs.values()].filter((o) => o.state === 'connected' && nameOf(o) === name) : [];
        if (set?.send === false) return; // switched off by hand
        const fresh = mine.some((o) => !outs.has(o.id));
        if (!set?.send) setDevice(name, { send: true }); // (sends everything to it: see update)
        if (!fresh) sendAllTo(mine, MidiBridge.askedFor(e.data));
      }
    };
    const update = () => {
      if (dead || !access) return;
      const set = savedRef.current.devices;
      const list = new Map<string, MidiDevice>();
      const row = (name: string) => {
        if (!list.has(name)) list.set(name, { name, listen: set[name]?.listen ?? true, send: set[name]?.send ?? false, canListen: false, canSend: false });
        return list.get(name)!;
      };
      for (const p of access.inputs.values()) {
        const name = nameOf(p);
        const there = p.state === 'connected' && !isLoop(name) && !loops.has(name);
        const listen = there && (set[name]?.listen ?? true);
        if (there) row(name).canListen = true;
        if (listen && !p.onmidimessage) p.onmidimessage = onMessage(name);
        else if (!listen && p.onmidimessage) {
          p.onmidimessage = null;
          bridge.ci.forget(name);
          bridge.releaseAll(`${name}|`);
        }
      }
      const fresh: MIDIOutput[] = [];
      for (const p of access.outputs.values()) {
        const name = nameOf(p);
        const there = p.state === 'connected' && !isLoop(name) && !loops.has(name);
        if (there) row(name).canSend = true;
        if (there && set[name]?.send) {
          if (!outs.has(p.id) && !quiet.has(name)) fresh.push(p);
          outs.set(p.id, p);
        } else outs.delete(p.id);
      }
      to = [...outs.values()];
      setDevices([...list.values()]);
      if (fresh.length) sendAllTo(fresh);
    };
    setStatus('asking');
    navigator.requestMIDIAccess({ sysex: true }).then(
      (a) => {
        if (dead) return;
        access = a;
        setStatus('on');
        a.onstatechange = update;
        refresh.current = update;
        update();
      },
      () => !dead && setStatus('blocked'),
    );
    return () => {
      dead = true;
      refresh.current = () => {};
      bridge.destroy();
      if (!access) return;
      access.onstatechange = null;
      for (const p of access.inputs.values()) {
        p.onmidimessage = null;
        void p.close();
      }
      for (const p of access.outputs.values()) void p.close();
    };
  }, [saved.on, project, setDevice]);

  return { status, devices, setOn, setDevice };
}

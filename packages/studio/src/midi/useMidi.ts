// MIDI devices, wired to the bridge: this browser's (Web MIDI), or the host's own driver (driver.ts). Off until the person switches it on in ☰ → MIDI;
// the choice is theirs alone (kept in this browser, never in the song).
import { useCallback, useEffect, useRef, useState } from 'react';
import type { Project } from '../model/project';
import { MidiBridge, type BridgeHost } from './bridge';
import { webMidi, type MidiDriver, type MidiPort, type MidiSession } from './driver';
import type { MidiMessage } from './values';

export type MidiStatus = 'off' | 'asking' | 'on' | 'blocked' | 'unsupported';
export interface MidiDevice {
  name: string;
  /** Its notes and knobs play the studio. */
  listen: boolean;
  /** It gets the studio's values. Off until it asks for them: a synth on the desk must not be changed by surprise. */
  send: boolean;
  canListen: boolean;
  canSend: boolean;
  /** It speaks MIDI 2.0. */
  midi2: boolean;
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
/** Linux's built-in cable: whatever goes in comes straight back. */
const isLoop = (name: string) => /^midi through/i.test(name);

export function useMidi(user: string, project: Project, host: Omit<BridgeHost, 'project' | 'send'>, driver: MidiDriver = webMidi): MidiCtl {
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
    if (!driver.supported()) {
      setStatus('unsupported');
      return;
    }
    let dead = false;
    let session: MidiSession | null = null;
    let ports: MidiPort[] = [];
    const heard = new Map<string, string>(); // the ports we listen to, and their device
    const loops = new Set<string>();
    const quiet = new Set<string>(); // just read everything by MIDI-CI: no need to send it all again
    const trySend = (id: string, m: MidiMessage) => {
      try {
        session?.send(id, m);
      } catch {
        /* unplugged a moment ago: the change removes it */
      }
    };
    /** One bridge per kind of MIDI: each device is told the values in its own, as finely as it can take them. */
    const lane = (midi2: boolean) => {
      const l = {
        midi2,
        outs: new Set<string>(), // the ports that get values now
        to: [] as string[], // where a message goes
        bridge: new MidiBridge({
          project,
          send: (m) => l.to.forEach((id) => trySend(id, m)),
          sendTo: (name, m) => {
            if (savedRef.current.devices[name]?.send === false) return; // switched off by hand
            for (const p of ports) if (p.out && p.name === name && !!p.midi2 === midi2) trySend(p.id, m);
          },
          noteOn: (t, n, v) => hostRef.current.noteOn(t, n, v),
          noteOff: (t, n) => hostRef.current.noteOff(t, n),
          paramChanged: (t, id, v) => hostRef.current.paramChanged(t, id, v),
        }, undefined, midi2),
        sendAllTo(ids: string[], ch?: number) {
          l.bridge.flush(); // what the other devices still had coming
          l.to = ids;
          l.bridge.sendAll(ch);
          l.to = [...l.outs];
        },
      };
      return l;
    };
    let lanes: ReturnType<typeof lane>[] = [];
    const laneOf = (p: MidiPort) => lanes.find((l) => l.midi2 === !!p.midi2);

    const onMessage = (id: string, data: ArrayLike<number>) => {
      const port = ports.find((p) => p.id === id);
      const l = port && heard.has(id) ? laneOf(port) : null;
      if (!port || !l) return;
      const { name } = port;
      const got = l.bridge.receive(data, name);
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
        if (set?.send === false) return; // switched off by hand
        const mine = ports.filter((p) => p.out && p.name === name && laneOf(p) === l).map((p) => p.id);
        const fresh = mine.some((x) => !l.outs.has(x));
        if (!set?.send) setDevice(name, { send: true }); // (sends everything to it: see update)
        if (!fresh) l.sendAllTo(mine, MidiBridge.askedFor(data));
      }
    };
    const update = () => {
      if (dead || !session) return;
      const set = savedRef.current.devices;
      ports = session.ports().filter((p) => !isLoop(p.name) && !loops.has(p.name));
      const list = new Map<string, MidiDevice>();
      for (const p of ports) {
        const d = list.get(p.name) ?? { name: p.name, listen: set[p.name]?.listen ?? true, send: set[p.name]?.send ?? false, canListen: false, canSend: false, midi2: false };
        list.set(p.name, { ...d, canListen: d.canListen || p.in, canSend: d.canSend || p.out, midi2: d.midi2 || !!p.midi2 });
      }
      const wanted = new Map(ports.filter((p) => p.in && list.get(p.name)!.listen).map((p) => [p.id, p.name]));
      for (const [id, name] of [...heard]) {
        if (wanted.has(id)) continue;
        heard.delete(id);
        session.listen(id, false);
        for (const l of lanes) {
          l.bridge.ci.forget(name);
          l.bridge.releaseAll(`${name}|`);
        }
      }
      for (const [id, name] of wanted) {
        if (heard.has(id)) continue;
        heard.set(id, name);
        session.listen(id, true);
      }
      setDevices([...list.values()]);
      for (const l of lanes) {
        const now = ports.filter((p) => p.out && laneOf(p) === l && list.get(p.name)!.send);
        const fresh = now.filter((p) => !l.outs.has(p.id) && !quiet.has(p.name)).map((p) => p.id);
        l.outs = new Set(now.map((p) => p.id));
        l.to = [...l.outs];
        if (fresh.length) l.sendAllTo(fresh);
      }
    };
    setStatus('asking');
    driver.open({ change: () => update(), message: onMessage }).then(
      (s) => {
        if (dead) return s.close();
        session = s;
        lanes = s.midi2 ? [lane(false), lane(true)] : [lane(false)];
        setStatus('on');
        refresh.current = update;
        update();
      },
      () => !dead && setStatus('blocked'),
    );
    return () => {
      dead = true;
      refresh.current = () => {};
      for (const l of lanes) l.bridge.destroy();
      session?.close();
    };
  }, [saved.on, project, setDevice, driver]);

  return { status, devices, setOn, setDevice };
}

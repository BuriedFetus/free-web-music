import { useMemo, type CSSProperties } from 'react';
import { Fit } from '../Fit';
import type { Peer } from '../../collab/presence';
import type { DeviceHost } from '../../devices/basalt/Basalt';
import { deviceEntry, FACE_WIDTH } from '../../devices/registry';
import { useEngine } from '../../engine/EngineProvider';
import { useStudio } from '../context';
import { toPresence } from './common';
import { drawStep } from './DrumGrid';
import { openView } from '../nav';
import { PAD_NOTE } from '../../model/project';

export function DeviceView({ peers, full = true }: { peers: Peer[]; full?: boolean }) {
  const st = useStudio();
  const { engine } = useEngine();
  const t = st.ws.track ? st.project.track(st.ws.track) : null;
  const entry = t ? deviceEntry(t.device) : null;
  const store = t && entry?.manifest ? st.project.deviceStore(t.id, entry.manifest) : null;
  const slot = t ? st.slotOf(t.id) : undefined;

  const host = useMemo<DeviceHost | null>(() => {
    if (!t) return null;
    const here = peers.filter((p) => p.track === t.id);
    return {
      noteOn: (n, v) => st.playNote(t.id, n, v),
      noteOff: (n) => st.releaseNote(t.id, n),
      presenceFor: (control) => peers.filter((p) => p.touch?.track === t.id && p.touch.control === control).map(toPresence),
      peerHeld: st.peerHeld[t.id] ?? [],
      myHeld: st.myHeld[t.id] ?? [],
      people: [{ userId: 'me', name: st.user.name, color: st.user.color }, ...here.map(toPresence)],
      touch: (control) => st.presence.set({ touch: control ? { track: t.id, control } : null }),
      paramChanged: (id, v) => {
        // Rec + Play: knob moves are written as automation on the step that is playing.
        if (!st.rec || !st.playing || slot == null) return;
        const step = engine?.last?.devices[slot]?.step ?? -1;
        const pat = st.project.cell(engine?.last?.transport.row, t.id); // the TRACK that is playing
        if (step >= 0 && pat) st.project.setAutomation(t.id, pat, id, step, v);
      },
      subtitle: t.name,
      songKey: st.project.key,
      myPresets: st.myPresets,
    };
  }, [t?.id, t?.name, peers, st, engine, slot]); // eslint-disable-line react-hooks/exhaustive-deps

  if (host && t) {
    const mix = st.project.mix(t.id);
    host.sends = { rev: mix.rev, dly: mix.dly, set: (k, v) => st.project.setMix(t.id, { [k]: v }) };
    // the shell (devices/Shell.tsx): the panel's badge is the frame; keys only at full size; SEND where the designer said
    host.framed = true;
    host.small = !full;
    host.sendKnobs = !!entry?.sendKnobs;
    if (entry?.layout !== 'pads') {
      const base = (entry?.rootNote ?? 48) + st.octave * 12;
      host.octave = { low: Math.floor(base / 12) * 12, shift: (d) => st.setOctave(st.octave + d) };
    }
    const pat = entry?.layout === 'pads' && full ? st.project.cell(st.ws.row, t.id) : null;
    host.steps = pat
      ? {
          pattern: st.project.patternInfo(t.id, pat)?.name ?? '',
          len: (pad) => st.project.rowLens(t.id, pat)[pad] ?? 16,
          hit: (pad, step) => st.project.notes(t.id, pat).find(([, n]) => n.m === PAD_NOTE + pad && Math.floor(n.s) === step)?.[1] ?? null,
          draw: (pad, step) => drawStep(st, t.id, pat, pad, step),
          vel: (pad, step, v) => {
            const hit = st.project.notes(t.id, pat).find(([, n]) => n.m === PAD_NOTE + pad && Math.floor(n.s) === step);
            if (hit) st.project.updateNote(t.id, pat, hit[0], { v });
            else st.project.addNote(t.id, pat, { s: step, l: 1, m: PAD_NOTE + pad, v });
          },
          open: () => openView('roll', true),
        }
      : undefined;
    if (t.device === 'geode') {
      const tp = st.tapes;
      const meta = st.project.tape(t.id);
      host.geode = {
        status: tp.status(t.id),
        rec: tp.rec?.geode === t.id ? tp.rec : null,
        busy: !!tp.rec && tp.rec.geode !== t.id,
        inputs: st.project.tracks().filter((x) => x.id !== t.id).map((x) => ({ id: x.id, name: x.name, muted: x.seq.mute })),
        record: (input) => tp.record(t.id, input),
        stop: () => tp.stop(),
        demo: () => tp.demo(t.id),
        file: (f) => tp.file(t.id, f),
        clear: () => tp.clear(t.id),
        tape: () => (meta ? tp.store.peek(meta.hash) : null),
        subscribe: tp.store.subscribe,
        version: tp.store.getVersion,
      };
    }
  }
  if (!t || !entry?.Component || !store || !host)
    return <p className="fwm-empty">No instrument yet. Click the + at the top of this panel to bring one in.</p>;
  const C = entry.Component;
  return (
    <div className={'fwm-devwrap' + (full ? '' : ' is-small')} style={{ '--fwm-star-min': `${entry.shape?.starMin ?? 0}px` } as CSSProperties}>
      {/* a small panel shows the whole instrument, smaller (and no keys); full size shows the keys too. Its shape comes from
          its registry entry (contract P6) */}
      <Fit width={entry.shape?.width ?? FACE_WIDTH}>
        <C key={t.id} store={store} host={host} slot={slot ?? 0} computerKeys={false} />
      </Fit>
    </div>
  );
}

// ☰ → MIDI: on / off, the devices, and which instrument is on which channel.
import { deviceEntry } from '../devices/registry';
import { useStudio } from '../studio/context';

const NOTE = { off: '', asking: 'Allow MIDI…', on: 'No device', blocked: 'Blocked by the browser', unsupported: 'Not in this browser' };

export function MidiMenu() {
  const { midi, project } = useStudio();
  const chans = [...project.channels()].sort((a, b) => a[1] - b[1]);
  const on = midi.status !== 'off';
  return (
    <div className="fwm-midi">
      <div className="fwm-midi__row">
        <span className="fwm-seg" role="group" aria-label="MIDI">
          <button type="button" aria-pressed={!on} onClick={() => midi.setOn(false)}>Off</button>
          <button type="button" aria-pressed={on} onClick={() => midi.setOn(true)}>On</button>
        </span>
        {!midi.devices.length && <span role="status">{NOTE[midi.status]}</span>}
      </div>
      {midi.devices.map((d) => (
        <div key={d.name} className="fwm-midi__row" role="group" aria-label={d.name}>
          <b data-tip={d.name} data-tip-more={d.midi2 ? 'MIDI 2.0' : 'MIDI 1.0'}>{d.name}</b>
          <span className="fwm-seg">
            <button type="button" aria-pressed={d.listen && d.canListen} disabled={!d.canListen} data-tip="In" data-tip-more="Its keys and knobs play the studio"
              onClick={() => midi.setDevice(d.name, { listen: !d.listen })}>In</button>
            <button type="button" aria-pressed={d.send && d.canSend} disabled={!d.canSend} data-tip="Out"
              data-tip-more="It gets the studio's values. Turns on by itself when a controller asks for them; on a synth it would move the synth's own knobs"
              onClick={() => midi.setDevice(d.name, { send: !d.send })}>Out</button>
          </span>
        </div>
      ))}
      <ol className="fwm-midi__chans" aria-label="MIDI channels">
        {chans.map(([id, ch]) => {
          const t = project.track(id)!;
          return <li key={id} data-tip={`Channel ${ch + 1}: ${t.name}`} data-tip-more={deviceEntry(t.device)?.kind}><small>{ch + 1}</small> {t.name}</li>;
        })}
      </ol>
    </div>
  );
}

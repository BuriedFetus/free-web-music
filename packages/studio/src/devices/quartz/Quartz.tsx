// Quartz: FM keys, front panel. The synth family layout: two rows (each a carrier pushed by its own
// modulator) with the FILTER block on the right, then AMP and PLAY. Only theme primitives and --dev-* tokens.
import { type CSSProperties } from 'react';
import { Shell, ShellSends } from '../Shell';
import type { ModSourceId } from '@fwm/engine';
import { useEngine } from '../../engine/EngineProvider';
import { useDeviceState, useDeviceSync } from '../../engine/useDeviceSync';
import { useDeviceTokens } from '../../theme/Theme';
import { ParamKnob, type DeviceProps, type ParamCtx } from '../basalt/Basalt';
import { StepDial, defaultsOf } from '../garnet/Garnet';
import { ModRow, useAssign } from '../ModRow';
import { Scope } from '../Scope';
import { PanelKeys } from '../PanelKeys';
import { QUARTZ_FORMAT, QUARTZ_PRESETS } from './presets';

const SRC_LABEL: Partial<Record<ModSourceId, string>> = { lfo: 'LFO', amp: 'Amp env', filt: 'Bark env' };

export function Quartz({ store, host, slot, user = { name: 'You', color: 'var(--fwm-me)' } }: DeviceProps) {
  const { engine, status } = useEngine();
  const tokens = useDeviceTokens('quartz');
  const state = useDeviceState(store);
  useDeviceSync(host ? null : engine, store, slot, 'quartz');

  const presetIx = state.preset % QUARTZ_PRESETS.length;
  const edited = Object.entries({ ...defaultsOf(store), ...QUARTZ_PRESETS[presetIx].params }).some(([id, v]) => Math.abs((state.params[id] ?? 0) - v) > 1e-6);
  const loadPreset = (i: number) => {
    const n = (i + QUARTZ_PRESETS.length) % QUARTZ_PRESETS.length;
    store.load(QUARTZ_PRESETS[n], n);
  };
  const set = (id: string, v: number) => {
    store.setParam(id, v);
    host?.paramChanged?.(id, v);
  };
  const [assign, setAssign] = useAssign();
  const ctx: ParamCtx = { store, slot, assign, setAssign, host };
  const knob = (id: string, size?: 'lg') => <ParamKnob key={id} ctx={ctx} id={id} size={size} format={QUARTZ_FORMAT[id]} />;
  const dial = (id: string) => <StepDial key={id} store={store} host={host} id={id} set={set} />;

  return (
    <Shell device="quartz" className="fwm-opal fwm-quartz" tokens={tokens as CSSProperties} store={store} host={host} user={user} sendsInFace
      plate={{ name: <>QUART<i>Z</i></>, kind: "FM keys", alone: "FM keys · 8 voices" }}
      preset={{ factory: QUARTZ_PRESETS, ix: presetIx, edited, load: loadPreset, noun: "sound" }}
      scope={<Scope engine={status === "on" && !host?.preview ? engine : null} slot={slot} note={null} label="Keys" />}
      keys={<PanelKeys host={host} slot={slot} />}>

      <div className="fwm-garnet__face fwm-opal__face">
        <div>
          <div className="fwm-brk">Operators</div>
          {[1, 2].map((r) => (
            <div key={r} className="fwm-garnet__row">
              <span className="fwm-garnet__rn">ROW {r}</span>
              {dial(`w${r}`)}
              {dial(`pitch${r}`)}
              {dial(`harm${r}`)}
              {knob(`depth${r}`)}
              {knob(`env${r}`)}
              {knob(`lvl${r}`)}
            </div>
          ))}
        </div>
        <div>
          <div className="fwm-brk">Filter</div>
          <div className="fwm-opal__filter">
            {knob('cut', 'lg')}
            {knob('res', 'lg')}
            {knob('touch')}
          </div>
        </div>
      </div>

      <div className="fwm-opal__low">
        <div>
          <div className="fwm-brk">Amp</div>
          <div className="fwm-garnet__play">{['atk', 'dec', 'sus', 'rel'].map((id) => knob(id))}</div>
        </div>
        <div>
          <div className="fwm-brk">Play</div>
          <div className="fwm-garnet__play">{['trem', 'trate', 'drive', 'lvl'].map((id) => knob(id))}<ShellSends /></div>
        </div>
      </div>

      <ModRow ctx={ctx} labels={SRC_LABEL} hint="Press Assign, then click a knob: the LFO or an envelope of the note played last (Bark env = row 1's push) moves it.">
        {knob('lrate')}
      </ModRow>

    </Shell>
  );
}

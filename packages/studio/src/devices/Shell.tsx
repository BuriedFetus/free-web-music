// The instrument shell (docs/INSTRUMENT-CONTRACT.md, issue #12): one frame for every instrument, so each one only
// draws its face. The shell owns the root (tokens, data-device), the header (name plate and people when the
// instrument stands alone; the preset icon; the small scope; SEND), the keys (full size only) and the standalone
// extras. In the studio the panel's corner badge already says which instrument and who is here (UI rule 3), so the
// shell leaves the plate and people out there (`host.framed`), instead of drawing them and hiding them with CSS.
import { createContext, useContext, type CSSProperties, type ReactNode, type Ref } from 'react';
import type { DeviceStore } from '../model/deviceStore';
import type { DeviceHost } from './basalt/Basalt';
import type { Preset } from './basalt/presets';
import { PresetBar } from './PresetBar';
import { Sends } from './Sends';

export interface ShellPreset {
  factory: Preset[];
  ix: number;
  edited: boolean;
  load(i: number): void;
  /** What one is called on this instrument: "preset", "sound", "kit". */
  noun: string;
  editedClass?: string;
  /** Params a preset never changes (Geode: where Mica stands, the trim). */
  keep?: string[];
}

export interface ShellProps {
  /** The device id: `data-device`, its skin's tokens. */
  device: string;
  /** Extra classes on the root (e.g. `fwm-opal fwm-quartz`, `is-assigning`). */
  className?: string;
  tokens: CSSProperties;
  store: DeviceStore;
  host?: DeviceHost;
  user?: { name: string; color: string };
  /** The name plate when it stands alone: the name (last letter in <i>) and its kind. */
  plate?: { name: ReactNode; kind: string; alone: string };
  preset: ShellPreset;
  /** The small live scope, beside the preset icon. `scopeFirst`: before the preset group (Basalt). */
  scope?: ReactNode;
  scopeFirst?: boolean;
  /** Where the face shows the preset icon or SEND itself (with <ShellPresetIcon/>, <ShellSends/>): its options zone. */
  presetInFace?: boolean;
  sendsInFace?: boolean;
  /** Never SEND knobs, wherever it is shown (Geode: the door in its room is the sends). */
  noSendKnobs?: boolean;
  /** The keys (piano keys, a neck): shown at full size, left out in a small panel. */
  keys?: ReactNode;
  /** Shown only when the instrument stands alone (not in the studio): legends, a note about the tape. */
  alone?: ReactNode;
  rootRef?: Ref<HTMLDivElement>;
  children: ReactNode;
}

interface Slots {
  preset: ReactNode;
  sends: ReactNode;
}
const SlotCtx = createContext<Slots>({ preset: null, sends: null });
/** The preset icon, placed by a face that has an options zone (Geode's dock). */
export const ShellPresetIcon = () => <>{useContext(SlotCtx).preset}</>;
/** SEND, placed by a face that wants it in a section (Basalt's Output). */
export const ShellSends = () => <>{useContext(SlotCtx).sends}</>;

export function Shell(p: ShellProps) {
  const { host, store } = p;
  const framed = !!host?.framed;
  const people = host?.people ?? [{ userId: 'me', name: p.user?.name ?? 'You', color: p.user?.color ?? 'var(--fwm-me)' }];
  const ps = p.preset;
  const preset = (
    <PresetBar device={p.device} store={store} host={host} factory={ps.factory} factoryIx={ps.ix} edited={ps.edited} loadFactory={ps.load}
      noun={ps.noun} editedClass={ps.editedClass ?? 'fwm-garnet__edited'} keep={ps.keep} asIcon />
  );
  const sends = host?.sendKnobs && !p.noSendKnobs ? <Sends host={host} /> : null;
  const presetHere = !p.presetInFace;
  const header = (
    <>
      {!framed && p.plate && (
        <div className="fwm-plate">
          <b>{p.plate.name}</b>
          <span>{host?.subtitle ? `${p.plate.kind} · ${host.subtitle}` : p.plate.alone}</span>
        </div>
      )}
      {!framed && (
        <div className="fwm-who" aria-label="People on this device">
          {people.map((x) => (
            <div key={x.userId} className="fwm-av" style={{ background: x.color }} title={x.name}>
              {x.name[0]}
            </div>
          ))}
        </div>
      )}
      {!p.sendsInFace && sends}
      {p.scopeFirst && p.scope}
      {(presetHere || (!p.scopeFirst && p.scope)) && (
        <div className="fwm-preset">
          {presetHere && preset}
          {!p.scopeFirst && p.scope}
        </div>
      )}
    </>
  );
  // nothing in the header (Geode in the studio: its preset sits in the dock, its door is the sends)
  const emptyHeader = framed && !presetHere && !p.scope && (p.sendsInFace || !sends);
  return (
    <SlotCtx.Provider value={{ preset: p.presetInFace ? preset : null, sends: p.sendsInFace ? sends : null }}>
      <div ref={p.rootRef} className={'fwm-dev' + (p.className ? ' ' + p.className : '')} data-device={p.device} style={p.tokens}>
        {!emptyHeader && <div className="fwm-dev__hdr">{header}</div>}
        {p.children}
        {!host?.small && p.keys}
        {!framed && p.alone}
      </div>
    </SlotCtx.Provider>
  );
}

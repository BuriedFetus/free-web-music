// Instruments in the panel headers (Device, Piano roll): one instrument icon. Click it: the song's
// instruments as tiles (click one to show it, right-click to remove it, after an "are you sure") and a
// [+] tile that lists the instruments you can add. The Song arrangement's "+ Add instrument" brings the
// Device panel forward and opens the add list here (askAddInstrument); the pick then plays P1 in that TRACK.
// The ⇄ tile swaps the instrument shown for another from the same list (swapInstrument): its notes and places in
// the song stay, and an edited sound is offered a save first.
import { useEffect, useState } from 'react';
import type { Peer } from '../collab/presence';
import { deviceEntry, LIBRARY, type DeviceEntry } from '../devices/registry';
import { presetName, saveSound, soundEdited } from '../devices/soundEdited';
import { useStudio, type StudioCtx } from './context';
import { Icon } from './icons';
import { openView } from './nav';
import { usePop } from './usePop';

/** Add `d` as a new track (its first sound), select it, say so. With `row`: its P1 plays in that TRACK. */
export function addInstrument(st: Pick<StudioCtx, 'project' | 'setWs' | 'toast'>, d: DeviceEntry, row?: string | null) {
  if (!d.available || !d.manifest) return;
  const id = st.project.addTrack(d.manifest, d.presets?.[0], 0, row);
  st.setWs({ track: id });
  st.toast(row ? `${st.project.track(id)?.name} added, playing P1 in this TRACK` : `${st.project.track(id)?.name} added as a new track`);
}

/** Take an instrument out of the song, with an Undo in the toast. Every Remove uses this. */
export function removeInstrument(st: Pick<StudioCtx, 'project' | 'toast'>, id: string) {
  const name = st.project.track(id)?.name;
  if (!name) return;
  st.project.removeTrack(id);
  st.toast(`Removed ${name}`, { label: 'Undo', run: () => st.project.undo() });
}

/** Swap the instrument of track `id` for `d` (its first sound), keeping its notes, places in the song and mixer.
 *  Undo in the toast. Every swap uses this. */
export function swapInstrument(st: Pick<StudioCtx, 'project' | 'toast'>, id: string, d: DeviceEntry) {
  const t = st.project.track(id);
  if (!t || !d.available || !d.manifest || t.device === d.id) return;
  const from = deviceEntry(t.device)?.name ?? '';
  if (!st.project.swapDevice(id, d.manifest, d.presets?.[0], 0, from)) return;
  st.toast(`${from} swapped for ${d.name}`, { label: 'Undo', run: () => st.project.undo() });
}

/** Does the sound of track `id` differ from its preset? (The swap then asks to save it.) */
function editedSound(st: Pick<StudioCtx, 'project'>, id: string) {
  const t = st.project.track(id);
  const m = t && deviceEntry(t.device)?.manifest;
  const store = m ? st.project.deviceStore(id, m) : null;
  return store && t ? { store, device: t.device, name: presetName(store, t.device), edited: soundEdited(store, t.device) } : null;
}

/** A request from the Song arrangement, waiting for the Device panel's picker (it may not be on screen yet). */
let asked: { row: string | null } | null = null;
const ASK = 'fwm:add-instrument';
/** Bring the Device panel forward and open its add list; the pick plays in `row`. */
export function askAddInstrument(row: string | null) {
  asked = { row };
  openView('device');
  dispatchEvent(new Event(ASK));
}

type Mode = 'song' | 'add' | 'swap';

/** The instrument icon in a panel header and its pop-up. `takesAsk`: this one answers the arrangement's
 *  "+ Add instrument" (only the Device panel's, so the list opens once). `master`: Master can be chosen too (Effects). */
export function InstPicker({ peers, takesAsk, master }: { peers: Peer[]; takesAsk?: boolean; master?: boolean }) {
  const st = useStudio();
  const { project, ws, setWs } = st;
  const pop = usePop();
  const [mode, setMode] = useState<Mode>('song');
  const [row, setRow] = useState<string | null | undefined>(undefined);
  const [confirm, setConfirm] = useState<string | null>(null); // the instrument asked "remove it?"
  const [ask, setAsk] = useState<{ to: DeviceEntry; name: string } | null>(null); // swap: "save the edited sound first?"
  useEffect(() => {
    if (!takesAsk) return;
    const take = () => {
      if (!asked) return;
      setRow(asked.row);
      asked = null;
      setMode('add');
      pop.setOpen(true);
    };
    take(); // the panel just came on screen for this request
    addEventListener(ASK, take);
    return () => removeEventListener(ASK, take);
  }, [takesAsk]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (pop.open) return;
    setRow(undefined);
    setMode('song');
    setConfirm(null);
    setAsk(null);
  }, [pop.open]);

  const tracks = project.tracks();
  const cur = ws.track ? project.track(ws.track) : null;
  const onMaster = !!master && (!ws.track || ws.fxMaster === ws.track);
  const toggle = () => {
    setMode(tracks.length ? 'song' : 'add');
    pop.setOpen(!pop.open);
  };
  const cats = [...new Set(LIBRARY.map((d) => d.category))];
  const swapTo = (d: DeviceEntry) => {
    if (!cur) return;
    const e = editedSound(st, cur.id);
    if (e?.edited) return setAsk({ to: d, name: `${e.name ?? 'My sound'} (mine)` });
    swapInstrument(st, cur.id, d);
    pop.setOpen(false);
  };
  const saveThenSwap = async () => {
    if (!cur || !ask) return;
    const e = editedSound(st, cur.id);
    if (e) await saveSound(st.myPresets, e.store, e.device, ask.name);
    swapInstrument(st, cur.id, ask.to);
    pop.setOpen(false);
  };

  return (
    <div className="fwm-pop fwm-instpick" ref={pop.box} style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
      <button type="button" className="fwm-instbtn" aria-haspopup="dialog" aria-expanded={pop.open}
        aria-label={onMaster ? 'Master' : cur ? `Instrument: ${cur.name}` : 'Instruments'} data-tip={onMaster ? 'Master' : cur ? cur.name : 'Instruments'}
        data-tip-more="Click: the song's instruments, and + to add one" onClick={toggle}>
        {onMaster ? <i className="fwm-thumb fwm-thumb--icon fwm-thumb--master" aria-hidden="true">Master</i> : cur ? <i className="fwm-thumb fwm-thumb--icon" data-device={cur.device} aria-hidden="true">{cur.name}</i> : <Icon id="plus" />}
      </button>
      {/* who is on this instrument: you, then the others (they used to sit inside the instrument) */}
      {cur && !onMaster && [{ id: 'me', name: st.user.name, color: st.user.color }, ...peers.filter((p) => p.track === cur.id).map((p) => ({ id: String(p.clientId), name: p.user.name, color: p.user.color }))].map((f) => (
        <span key={f.id} className="fwm-av" style={{ background: f.color }} title={f.name}>{f.name[0]}</span>
      ))}
      {pop.open && (
        <div className="fwm-popbox fwm-menu fwm-insts" style={pop.fixedAt(pop.box.current)} role="dialog" aria-label={mode === 'add' ? 'Add an instrument' : mode === 'swap' ? `Swap ${cur?.name ?? ''}` : 'Instruments in the song'}>
          {mode === 'song' ? (
            <div className="fwm-menu__tiles fwm-insts__tiles">
              {tracks.map((t) =>
                confirm === t.id ? (
                  <div key={t.id} className="fwm-insts__confirm" role="alertdialog" aria-label={`Remove ${t.name}?`}>
                    <b>{t.name}</b>
                    <span>
                      <button type="button" className="is-danger" aria-label="Remove" data-tip={`Remove ${t.name}`} autoFocus
                        onClick={() => { removeInstrument(st, t.id); setConfirm(null); }}><Icon id="trash" /></button>
                      <button type="button" aria-label="Keep" data-tip="Keep it" onClick={() => setConfirm(null)}><Icon id="close" /></button>
                    </span>
                  </div>
                ) : (
                  <button key={t.id} type="button" aria-pressed={t.id === ws.track && !onMaster} aria-label={`Show ${t.name}`}
                    data-tip={t.name} data-tip-more="Click: show it · right-click: remove it" data-tip-key="Del"
                    onClick={() => { setWs({ track: t.id, fxMaster: null }); pop.setOpen(false); }}
                    onContextMenu={(e) => { e.preventDefault(); setConfirm(t.id); }}
                    onKeyDown={(e) => (e.key === 'Delete' || e.key === 'Backspace') && (e.preventDefault(), setConfirm(t.id))}>
                    <i className="fwm-thumb fwm-insts__sq" data-device={t.device} aria-hidden="true">{t.name}</i>
                    {peers.filter((p) => p.track === t.id).map((p) => (
                      <span key={p.clientId} className="fwm-av fwm-av--xs" style={{ background: p.user.color }} title={`${p.user.name} is here`}>{p.user.name[0]}</span>
                    ))}
                  </button>
                ),
              )}
              {master && (
                <button type="button" aria-pressed={onMaster} aria-label="Show Master" data-tip="Master" data-tip-more="The effects of the whole mix"
                  onClick={() => { setWs({ fxMaster: ws.track }); pop.setOpen(false); }}>
                  <i className="fwm-thumb fwm-insts__sq fwm-thumb--master" aria-hidden="true">Master</i>
                </button>
              )}
              <button type="button" className="fwm-addinst" aria-label="+ Add instrument" data-tip="Add an instrument" onClick={() => setMode('add')}>
                <Icon id="plus" />
              </button>
              {cur && (
                <button type="button" className="fwm-addinst" aria-label={`Swap ${cur.name}`} data-tip={`Swap ${cur.name} for another instrument`}
                  data-tip-more="Its notes and places in the song stay" onClick={() => setMode('swap')}>
                  <Icon id="swap" />
                </button>
              )}
            </div>
          ) : ask && cur ? (
            <form className="fwm-swapsave" role="alertdialog" aria-label={`Save the edited ${cur.name} sound?`}
              onSubmit={(e) => { e.preventDefault(); void saveThenSwap(); }}
              onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); setAsk(null); } else e.stopPropagation(); }}>
              <div className="fwm-menu__head">
                <button type="button" className="fwm-ib" aria-label="Back" data-tip="Back" onClick={() => setAsk(null)}><Icon id="back" /></button>
                <b data-tip={`${cur.name}'s sound was changed: keep it as one of your presets?`}>Save the sound?</b>
              </div>
              <input autoFocus value={ask.name} maxLength={32} aria-label="Preset name" onChange={(e) => setAsk({ ...ask, name: e.target.value })} onFocus={(e) => e.target.select()} />
              <span>
                <button type="submit" className="is-go" aria-label="Save, then swap" data-tip={`Save it, then swap for ${ask.to.name}`}><Icon id="save" /></button>
                <button type="button" aria-label="Swap without saving" data-tip={`Swap for ${ask.to.name} without saving`}
                  onClick={() => { swapInstrument(st, cur.id, ask.to); pop.setOpen(false); }}><Icon id="swap" /></button>
                <button type="button" aria-label="Cancel" data-tip="Keep it" onClick={() => pop.setOpen(false)}><Icon id="close" /></button>
              </span>
            </form>
          ) : (
            <>
              {tracks.length > 0 && (
                <div className="fwm-menu__head">
                  <button type="button" className="fwm-ib" aria-label="Back to the song's instruments" data-tip="Back" onClick={() => setMode('song')}><Icon id="back" /></button>
                  <b>{mode === 'swap' && cur ? `Swap ${cur.name} for…` : 'Add an instrument'}</b>
                </div>
              )}
              <div className="fwm-addmenu" role="menu" aria-label={mode === 'swap' ? 'Swap for' : 'Add an instrument'}>
                {cats.map((c) => (
                  <div key={c} className="fwm-addmenu__cat">
                    <span>{c}</span>
                    {LIBRARY.filter((d) => d.category === c).map((d) => (
                      <button key={d.id} type="button" role="menuitem" disabled={!d.available || (mode === 'swap' && d.id === cur?.device)}
                        aria-label={mode === 'swap' ? `Swap for ${d.name}` : `Add ${d.name}`}
                        onClick={() => {
                          if (mode === 'swap') return swapTo(d);
                          addInstrument(st, d, row);
                          pop.setOpen(false);
                        }}>
                        <i className="fwm-thumb fwm-thumb--sm" data-device={d.id}>{d.name.toUpperCase()}</i>
                        <span><b>{d.name}</b><small>{d.available ? d.kind : `Coming in ${d.soon}`}</small></span>
                      </button>
                    ))}
                  </div>
                ))}
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}

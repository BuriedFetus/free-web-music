// Adding, removing and swapping instruments: one function each, used everywhere. The list of instruments (InstList) opens
// under the Song arrangement's + (add: it plays P1 in the selected TRACK) and under an instrument's ⇄ (swap: its notes and
// places in the song stay, and an edited sound is offered a save first).
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { deviceEntry, LIBRARY, type DeviceEntry } from '../devices/registry';
import { presetName, saveSound, soundEdited } from '../devices/soundEdited';
import { useStudio, type StudioCtx } from './context';
import { Icon } from './icons';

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

/** The list, under the button that opened it (`at`). `swap`: the instrument to swap; without it, add one that plays in `row`. */
export function InstList({ at, swap, row, close }: { at: HTMLElement; swap?: string; row?: string | null; close(): void }) {
  const st = useStudio();
  const box = useRef<HTMLDivElement>(null);
  const [ask, setAsk] = useState<{ to: DeviceEntry; name: string } | null>(null); // swap: "save the edited sound first?"
  const cur = swap ? st.project.track(swap) : null;
  const gone = !!swap && !cur; // someone took it out meanwhile
  useEffect(() => {
    if (gone) return close();
    const down = (e: PointerEvent) => !box.current?.contains(e.target as Node) && !at.contains(e.target as Node) && close();
    const esc = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || (e.target as HTMLElement).closest?.('.fwm-swapsave')) return;
      e.preventDefault(); // the panels' Esc (go back) waits for the next one
      close();
    };
    addEventListener('pointerdown', down, true);
    addEventListener('keydown', esc, true);
    return () => { removeEventListener('pointerdown', down, true); removeEventListener('keydown', esc, true); };
  }, [at, close, gone]);
  if (gone) return null;
  const doSwap = (to: DeviceEntry) => { swapInstrument(st, cur!.id, to); close(); };
  const pick = (d: DeviceEntry) => {
    if (!cur) { addInstrument(st, d, row); return close(); }
    const e = editedSound(st, cur.id);
    if (e?.edited) setAsk({ to: d, name: `${e.name ?? 'My sound'} (mine)` });
    else doSwap(d);
  };
  const saveThenSwap = async () => {
    const e = cur && editedSound(st, cur.id);
    if (e) await saveSound(st.myPresets, e.store, e.device, ask!.name);
    doSwap(ask!.to);
  };
  const r = at.getBoundingClientRect(), top = Math.min(r.bottom + 6, innerHeight * 0.6);
  return createPortal( // outside the arrangement: that one is scaled to its panel
    <div className="fwm-popbox fwm-menu fwm-insts" ref={box} role="dialog" aria-label={cur ? `Swap ${cur.name}` : 'Add an instrument'}
      style={{ position: 'fixed', top, left: Math.max(8, Math.min(r.left, innerWidth - 368)), maxHeight: innerHeight - top - 8 }}>
      {ask && cur ? (
        <form className="fwm-swapsave" role="alertdialog" aria-label={`Save the edited ${cur.name} sound?`}
          onSubmit={(e) => { e.preventDefault(); void saveThenSwap(); }}
          onKeyDown={(e) => { if (e.key === 'Escape') setAsk(null); e.stopPropagation(); }}>
          <div className="fwm-menu__head">
            <button type="button" className="fwm-ib" aria-label="Back" data-tip="Back" onClick={() => setAsk(null)}><Icon id="back" /></button>
            <b data-tip={`${cur.name}'s sound was changed: keep it as one of your presets?`}>Save the sound?</b>
          </div>
          <input autoFocus value={ask.name} maxLength={32} aria-label="Preset name" onChange={(e) => setAsk({ ...ask, name: e.target.value })} onFocus={(e) => e.target.select()} />
          <span>
            <button type="submit" className="is-go" aria-label="Save, then swap" data-tip={`Save it, then swap for ${ask.to.name}`}><Icon id="save" /></button>
            <button type="button" aria-label="Swap without saving" data-tip={`Swap for ${ask.to.name} without saving`} onClick={() => doSwap(ask.to)}><Icon id="swap" /></button>
            <button type="button" aria-label="Cancel" data-tip="Keep it" onClick={close}><Icon id="close" /></button>
          </span>
        </form>
      ) : (
        <>
          <div className="fwm-menu__head"><b>{cur ? `Swap ${cur.name} for…` : 'Add an instrument'}</b></div>
          <div className="fwm-addmenu" role="menu" aria-label={cur ? 'Swap for' : 'Add an instrument'}>
            {[...new Set(LIBRARY.map((d) => d.category))].map((c) => (
              <div key={c} className="fwm-addmenu__cat">
                <span>{c}</span>
                {LIBRARY.filter((d) => d.category === c).map((d) => (
                  <button key={d.id} type="button" role="menuitem" disabled={!d.available || d.id === cur?.device}
                    aria-label={`${cur ? 'Swap for' : 'Add'} ${d.name}`} onClick={() => pick(d)}>
                    <i className="fwm-thumb fwm-thumb--sm" data-device={d.id}>{d.name.toUpperCase()}</i>
                    <span><b>{d.name}</b><small>{d.available ? d.kind : `Coming in ${d.soon}`}</small></span>
                  </button>
                ))}
              </div>
            ))}
          </div>
        </>
      )}
    </div>,
    at.closest('.fwm-app') ?? document.body,
  );
}

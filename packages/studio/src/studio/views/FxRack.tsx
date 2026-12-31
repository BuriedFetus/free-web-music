// The effects of one instrument, or of Master: its own panel (Effects in the panel menu).
// Drawn the way the sound flows: effect ➜ effect ➜ … then a + to add one. Drag a card by its title to move it
// (or arrow keys on the title), or onto an instrument's name in the Song arrangement (or MASTER) to give it to that one. × takes it out. Shared like the rest.
// Whose effects: the instrument selected in the Song arrangement, or Master's (FxWhose, in the panel's corner).
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent as RPointerEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { MASTER_SLOT } from '@fwm/engine';
import type { Peer } from '../../collab/presence';
import { deviceEntry } from '../../devices/registry';
import { DRUM_TYPES } from '../../devices/flint/kits';
import {
  COMP_CHARACTERS, compCharacter, CP_KNEE, cpAttackS, cpGainDb, cpRatio, DELAY_DIVS, DELAY_STYLES, delayStyle, delayToneHz, fmtHz, fmtTime, FX_FOR_MASTER, FX_FOR_TRACK, FX_NAMES, fxDefault, fxKind, LOFI_KEYS, lofiAgeHz, lowpassHz, lowpassQ, MASTER, parseFrom,
  RELEASE_LENGTHS, REVERB_STYLES, reverbSeconds, reverbStyle, reverbToneHz, styleKey, WET, scAmountDb, scAttackS, scReleaseS, scThresholdDb, type DelayStyle, type FxId, type FxKind, type LofiKey, type ReverbStyle,
  distCurve, distToneHz, fxRateHz, isStyled, STYLED, styledStyle, SWEEP_LENGTHS, type EqBand, type StyledKind,
} from '../../model/fx';
import { BAR, PAD_NOTE, PADS, type Project } from '../../model/project';
import { usePrimitives } from '../../theme/Theme';
import { useStudio, type Workspace } from '../context';
import { Icon, type IconId } from '../icons';
import { toPresence } from './common';
import { EqPic } from './EqPic';
import { dipText, gainY, levelY as y, PIC_H as H, PIC_W as W, LivePic } from './LivePic';

const pct = (v: number) => `${Math.round(v * 100)}%`;
const LOFI_LABELS: Record<LofiKey, string> = { wow: 'Wow', flutter: 'Flutter', saturation: 'Saturation', age: 'Age', noise: 'Noise', crackle: 'Crackle', mix: 'Mix' };
const SUB: Record<FxKind, string> = {
  reverb: 'A room, a hall, a plate, a spring or a shimmer around the sound',
  delay: 'Echoes in time with the song',
  lofi: 'Tape and vinyl',
  lowpass: 'Cuts the highs or the lows',
  sidechain: 'Dips each time another sound plays: the pump',
  compressor: 'Turns the loud parts down, so the sound sits closer together',
  eq: 'Lows, mids and highs, up or down',
  distortion: 'Dirt, from warm to metallic',
  chorus: 'Wider and softly out of tune',
  phaser: 'Moving notches: a slow swirl',
};
/** Master's two are for everybody. */
const SUB_MASTER: Partial<Record<FxKind, string>> = {
  reverb: "One for everybody, fed by the Mixer's Reverb knobs",
  delay: "One for everybody, fed by the Mixer's Delay knobs",
};
const REVERB_TIPS: Record<ReverbStyle, string> = {
  room: 'Close walls: puts the sound in a place', hall: 'Big and slow, moves a little', plate: 'Dense and even, right from the start',
  spring: 'A spring in a box: every hit goes boing', shimmer: 'A hall whose tail climbs, an octave at a time',
};
const DELAY_TIPS: Record<DelayStyle, string> = {
  digital: 'Clean: every echo like the first', tape: 'Wavers and wears off, like an old tape echo', analog: 'Each echo darker and softer', reverse: 'Plays what you just played backwards',
};
const STYLED_TIPS: Record<StyledKind, Record<string, string>> = {
  distortion: { warm: 'Soft and round, keeps the lows: bass, keys', fuzz: 'Thick, holds every note, mids dipped', hard: 'Cut off flat: drums, acid', fold: 'Folds back on itself: metallic' },
  chorus: { vintage: 'Slow and warm, left against right', wide: 'Big, without a wobble; the lows stay in the middle', drift: 'Wanders like an old tape, never twice the same' },
  phaser: { soft: 'A gentle swirl', deep: 'Sweeps far and sings: vocal', lush: 'Twice the notches, moving across left and right' },
};
const cap = (s: string) => s[0].toUpperCase() + s.slice(1);
export const FX_ICON: Record<FxKind, IconId> = { reverb: 'fxReverb', delay: 'fxDelay', lofi: 'fxLofi', lowpass: 'fxFilter', sidechain: 'fxSidechain', compressor: 'fxCompressor', eq: 'fxEq', distortion: 'fxDistortion', chorus: 'fxChorus', phaser: 'fxPhaser' };
/** Whose effects are shown: the selected instrument's; Master's once its strip was picked, until another instrument is. */
/** In the Effects panel's corner: the selected instrument, or Master. */
export function FxWhose() {
  const { project, ws, setWs } = useStudio();
  const cur = ws.track ? project.track(ws.track) : null, owner = fxOwner(ws);
  return (
    <div className="fwm-fxwho" role="group" aria-label="Whose effects">
      {cur && <button type="button" className="fwm-thumb fwm-thumb--icon" data-device={cur.device} data-owner={cur.id} aria-pressed={owner === cur.id} aria-label={`Effects of ${cur.name}`}
        data-tip={cur.name} data-tip-more="Another instrument: click its name in the Song arrangement" onClick={() => setWs({ fxMaster: null })}>{cur.name}</button>}
      <button type="button" className="fwm-thumb fwm-thumb--icon fwm-thumb--master" data-owner={MASTER} aria-pressed={owner === MASTER} aria-label="Effects of Master"
        data-tip="Master" data-tip-more="The effects of the whole mix" onClick={() => setWs({ fxMaster: ws.track })}>Master</button>
    </div>
  );
}
export const fxOwner = (ws: Workspace) => (!ws.track || ws.fxMaster === ws.track ? MASTER : ws.track);
export const ownerName = (project: Project, owner: string) => (owner === MASTER ? 'Master' : project.track(owner)?.name ?? '');

/** The names of a drum machine's pads, from their types ("Kick", "Snare"…); null for any other instrument. */
function padNames(project: Project, track: string): string[] | null {
  const t = project.track(track);
  const e = t && deviceEntry(t.device);
  if (!e?.manifest || e.layout !== 'pads') return null;
  const params = project.deviceStore(track, e.manifest)?.getState().params ?? {};
  return Array.from({ length: PADS }, (_, i) => DRUM_TYPES[params[`p${i + 1}.type`] ?? i] ?? `Pad ${i + 1}`);
}

/** A pop-up under (or, `over`, on) the thing that opened it, outside any scaled panel and inside the window. */
function Menu({ at, over, label, close, children }: { at: HTMLElement; over?: boolean; label: string; close(): void; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ left: 0, top: 0 });
  useLayoutEffect(() => {
    const a = at.getBoundingClientRect(), b = box.current!;
    const x = over ? a.left + a.width / 2 - b.offsetWidth / 2 : a.left;
    const y = over ? a.top + a.height / 2 - b.offsetHeight / 2 : a.bottom + 6;
    setPos({ left: Math.max(8, Math.min(innerWidth - b.offsetWidth - 8, x)), top: Math.max(8, Math.min(innerHeight - b.offsetHeight - 8, y)) });
  }, [at, over]);
  useEffect(() => {
    const down = (e: PointerEvent) => !box.current?.contains(e.target as Node) && !at.contains(e.target as Node) && close();
    const esc = (e: globalThis.KeyboardEvent) => { if (e.key === 'Escape') { e.preventDefault(); close(); } };
    addEventListener('pointerdown', down, true);
    addEventListener('keydown', esc, true);
    return () => { removeEventListener('pointerdown', down, true); removeEventListener('keydown', esc, true); };
  }, [at, close]);
  return createPortal(
    <div ref={box} className="fwm-popbox fwm-menu fwm-fxmenu" role="dialog" aria-label={label} style={{ position: 'fixed', ...pos }}>{children}</div>,
    at.closest('.fwm-app') ?? document.body,
  );
}

/** What a Sidechain listens to, now: when it hits in one bar, and how loud (dBFS, about). From the pattern in the selected TRACK. */
function hitsOf(project: Project, from: string, row: string | null): [step: number, db: number][] {
  const { track, pad } = parseFrom(from);
  if (!track || !project.track(track)) return [];
  const pats = project.patternList(track);
  const pat = project.rows().find((x) => x.id === row)?.cells[track] ?? pats[0]?.id;
  const hits = pat ? project.notes(track, pat).map(([, n]) => n).filter((n) => n.s < BAR && (pad == null || n.m === PAD_NOTE + pad)) : [];
  if (!hits.length) return [0, 4, 8, 12].map((s) => [s, -6]);
  return hits.map((n) => [n.s, -6 + 20 * Math.log10(Math.max(0.05, n.v))]);
}

export function FxRack({ peers }: { peers: Peer[] }) {
  const { project, presence, ws, setWs, slotOf } = useStudio();
  const P = usePrimitives();
  const owner = fxOwner(ws);
  const chain = project.chain(owner);
  const flow = useRef<HTMLDivElement>(null);
  const [menu, setMenu] = useState<{ at: HTMLElement; what: 'add' | 'from' | 'to'; id?: FxId } | null>(null);
  const [drag, setDrag] = useState<{ id: FxId; x: number; y: number; to: number | null } | null>(null);
  const grab = useRef<{ id: FxId; x: number; y: number; live: boolean; strip: HTMLElement | null } | null>(null);
  const get = (k: string) => project.fxGet(owner, k);
  const set = (k: string, v: number | boolean | string) => project.fxSet(owner, k, v);
  const num = (k: string) => Number(get(k));
  const at = (k: string) => `${owner}|${k}`;
  const who = (k: string) => peers.filter((p) => p.touch?.track === 'fx' && p.touch.control === at(k)).map(toPresence);
  const touch = (k: string | null) => presence.set({ touch: k ? { track: 'fx', control: at(k) } : null });
  const knob = (k: string, label: string, format: (v: number) => string, size: 'md' | 'lg' = 'md') => (
    <P.Knob key={k} label={label} size={size} value={num(k)} defaultValue={Number(fxDefault(k))} format={format}
      onChange={(v) => set(k, v)} presence={who(k)} onGestureStart={() => touch(k)} onGestureEnd={() => touch(null)} />
  );
  /** A knob that steps through note lengths (a synced time). */
  const steps = (k: string, label: string, list: [string, number][]) => {
    const last = list.length - 1;
    return (
      <P.Knob key={k} label={label} value={num(k) / last} defaultValue={Number(fxDefault(k)) / last} format={(v) => list[Math.round(v * last)][0]}
        onChange={(v) => set(k, Math.round(v * last))} presence={who(k)} onGestureStart={() => touch(k)} onGestureEnd={() => touch(null)} />
    );
  };
  /** An instrument's Reverb or Delay: its dry/wet is the Mixer strip's knob, the very same value (also under other people's hands). */
  const wet = (kind: FxKind) => {
    const k = WET[kind]!;
    const hold = (control: string | null) => presence.set({ touch: control ? { track: owner, control } : null });
    return (
      <P.Knob key="mix" label="Mix" value={project.mix(owner)[k]} defaultValue={0} format={pct} onChange={(v) => project.setMix(owner, { [k]: v })}
        presence={peers.filter((p) => p.touch?.track === owner && p.touch.control === `mix.${k}`).map(toPresence)}
        onGestureStart={() => hold(`mix.${k}`)} onGestureEnd={() => hold(null)} />
    );
  };
  const seg = (label: string, choices: [name: string, on: boolean, pick: () => void, tip?: string][], word = false) => (
    <div className="fwm-fxu__row">
      {word && <span>{label}</span>}
      <div className="fwm-fxu__seg" role="group" aria-label={label}>
        {choices.map(([name, on, pick, tip]) => <button key={name} type="button" className="fwm-tb fwm-tb--xs" aria-pressed={on} title={tip} onClick={pick}>{name}</button>)}
      </div>
    </div>
  );
  const closeMenu = useRef(() => setMenu(null)).current;
  useEffect(closeMenu, [owner, closeMenu]);

  // ---- moving a card: within the chain, or onto an instrument's name (anything with data-owner) ----
  // The chain can take more than one line: the drop lands before the first card on a line below the pointer, or on its
  // line and to the right of it.
  const dropIndex = (id: FxId, x: number, y: number) => {
    const cards = [...(flow.current?.querySelectorAll<HTMLElement>('.fwm-fxu') ?? [])].filter((u) => u.dataset.id !== id);
    const i = cards.findIndex((u) => {
      const b = u.getBoundingClientRect();
      return y < b.top || (y < b.bottom && x < b.left + b.width / 2);
    });
    return i < 0 ? cards.length : i;
  };
  const overStrip = (el: HTMLElement | null) => {
    if (grab.current?.strip === el) return;
    grab.current?.strip?.classList.remove('is-over');
    if (grab.current) grab.current.strip = el;
    el?.classList.add('is-over');
  };
  const down = (id: FxId) => (e: RPointerEvent<HTMLElement>) => {
    if ((e.target as HTMLElement).closest('button') || e.button) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    grab.current = { id, x: e.clientX, y: e.clientY, live: false, strip: null };
  };
  const moveTo = (e: RPointerEvent) => {
    const g = grab.current;
    if (!g || (!g.live && Math.hypot(e.clientX - g.x, e.clientY - g.y) < 6)) return;
    g.live = true;
    const strip = document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>('[data-owner]') ?? null;
    const other = strip?.dataset.owner;
    overStrip(strip && other && other !== owner && project.canAddFx(other, fxKind(g.id)) ? strip : null);
    setDrag({ id: g.id, x: e.clientX, y: e.clientY, to: strip ? null : dropIndex(g.id, e.clientX, e.clientY) });
  };
  const drop = (keep: boolean) => (e: RPointerEvent) => {
    const g = grab.current;
    const target = g?.strip?.dataset.owner;
    overStrip(null);
    grab.current = null;
    setDrag(null);
    if (!g?.live || !keep) return;
    if (target) give(g.id, target);
    else if (!document.elementFromPoint(e.clientX, e.clientY)?.closest('[data-owner]')) project.moveFx(owner, g.id, dropIndex(g.id, e.clientX, e.clientY));
  };
  const show = (o: string) => setWs(o === MASTER ? { fxMaster: ws.track } : { track: o, fxMaster: null });
  const give = (id: FxId, target: string) => project.moveFx(owner, id, project.chain(target).length, target) && show(target);
  const arrows = (id: FxId, i: number) => (e: KeyboardEvent<HTMLElement>) => {
    const by = e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : 0;
    if (e.target !== e.currentTarget || (!by && e.key !== 'Delete')) return;
    e.preventDefault();
    e.stopPropagation();
    if (by) project.moveFx(owner, id, Math.max(0, i + by));
    else project.removeFx(owner, id);
  };

  // ---- the cards ----
  const fromName = (from: string) => {
    const { track, pad } = parseFrom(from);
    const t = track ? project.track(track) : null;
    if (!t || track === owner) return '—';
    return (pad != null && padNames(project, track)?.[pad]) || t.name;
  };
  const body = (id: FxId) => {
    const kind = fxKind(id);
    if (kind === 'sidechain') {
      const sync = !!get(id + '.sync');
      return (
        <>
          <div className="fwm-fxu__route">
            <button type="button" className="fwm-tb fwm-tb--xs" aria-label={`From: ${fromName(String(get(id + '.from')))}`} aria-haspopup="dialog" data-tip="From" data-tip-more="The sound that makes it dip"
              onClick={(e) => setMenu({ at: e.currentTarget, what: 'from', id })}>{fromName(String(get(id + '.from')))} ▾</button>
            <span aria-hidden="true">➜</span>
            <button type="button" className="fwm-tb fwm-tb--xs" aria-label={`To: ${ownerName(project, owner)}`} aria-haspopup="dialog" data-tip="To" data-tip-more="The instrument that dips"
              onClick={(e) => setMenu({ at: e.currentTarget, what: 'to', id })}>{ownerName(project, owner)} ▾</button>
          </div>
          <Pic kind={kind} get={(s) => num(id + s.slice(kind.length))} hits={hitsOf(project, String(get(id + '.from')), ws.row)} bpm={project.bpm} sync={sync}
            live={<LivePic slot={slotOf(owner) ?? undefined} step={chain.indexOf(id)} threshold={scThresholdDb(num(id + '.threshold'))} />} />
          {seg('Tempo', [['Seconds', !sync, () => set(id + '.sync', false)], ['Sync', sync, () => set(id + '.sync', true)]], true)}
          <div className="fwm-fxu__knobs">
            {knob(id + '.threshold', 'Threshold', (v) => `${Math.round(scThresholdDb(v))} dB`)}
            {knob(id + '.amount', 'Amount', (v) => `${Math.round(scAmountDb(v))} dB`)}
            {knob(id + '.attack', 'Attack', (v) => fmtTime(scAttackS(v)))}
            {sync ? steps(id + '.length', 'Release', RELEASE_LENGTHS) : knob(id + '.release', 'Release', (v) => fmtTime(scReleaseS(v)))}
          </div>
        </>
      );
    }
    if (kind === 'compressor') {
      const c = compCharacter(get(id + '.character'));
      const k = (s: string) => `${id}.${c}.${s}`;
      const tips = { punch: 'Fast and firm, with some grit: drums, acid', smooth: 'Gentle, and slow to let go of long notes: bass, pads', glue: 'Clean, minds the deep lows less: drum kits, the whole mix' };
      return (
        <>
          <Pic kind="compressor" get={(s) => num(k(s.slice(kind.length + 1)))} knee={CP_KNEE[c]}
            live={<LivePic own slot={owner === MASTER ? MASTER_SLOT : slotOf(owner) ?? undefined} step={chain.indexOf(id)} threshold={scThresholdDb(num(k('threshold')))} />} />
          {seg('Character', COMP_CHARACTERS.map((x): [string, boolean, () => void, string] => [x[0].toUpperCase() + x.slice(1), x === c, () => set(id + '.character', x), `${tips[x]} (keeps its own settings)`]))}
          <div className="fwm-fxu__knobs">
            {knob(k('threshold'), 'Threshold', (v) => `${Math.round(scThresholdDb(v))} dB`)}
            {knob(k('ratio'), 'Ratio', (v) => `${cpRatio(v).toFixed(cpRatio(v) < 9.95 ? 1 : 0)}:1`)}
            {knob(k('attack'), 'Attack', (v) => fmtTime(cpAttackS(v)))}
            {knob(k('release'), 'Release', (v) => fmtTime(scReleaseS(v)))}
            {knob(k('mix'), 'Mix', pct)}
            {knob(k('gain'), 'Gain', (v) => `${cpGainDb(v) > 0.05 ? '+' : ''}${cpGainDb(v).toFixed(1)} dB`)}
          </div>
        </>
      );
    }
    if (kind === 'eq') {
      const k = (b: string) => `${id}.${b}`;
      return (
        <EqPic get={(b) => num(k(b))} who={(b) => peers.find((p) => p.touch?.track === 'fx' && p.touch.control === at(k(b)))?.user.color}
          set={(b, place, gain) => project.transact(() => { set(k(b + 'Hz'), place); set(k(b), gain); })}
          begin={(b: EqBand) => { project.undoManager.stopCapturing(); touch(k(b)); }} end={() => touch(null)} />
      );
    }
    if (isStyled(kind)) {
      const style = styledStyle(kind, get(id + '.style'));
      const k = (s: string) => `${id}.${style}.${s}`;
      const sync = !!get(id + '.sync'), moves = kind !== 'distortion';
      const beats = SWEEP_LENGTHS[num(id + '.length')]?.[1] ?? 4;
      return (
        <>
          <Pic kind={kind} style={style} get={(s) => (s === 'hz' ? (sync ? project.bpm / 60 / beats : fxRateHz(num(k('rate')))) : num(k(s)))} />
          {seg('Style', (STYLED[kind] as readonly string[]).map((x): [string, boolean, () => void, string] => [cap(x), x === style, () => set(id + '.style', x), `${STYLED_TIPS[kind][x]} (keeps its own settings)`]))}
          {moves && seg('Tempo', [['Hz', !sync, () => set(id + '.sync', false)], ['Sync', sync, () => set(id + '.sync', true)]], true)}
          <div className="fwm-fxu__knobs">
            {kind === 'distortion' && knob(k('drive'), 'Drive', pct)}
            {kind === 'distortion' && knob(k('tone'), 'Tone', (v) => fmtHz(distToneHz(v)))}
            {moves && (sync ? steps(id + '.length', 'Speed', SWEEP_LENGTHS) : knob(k('rate'), 'Speed', (v) => `${fxRateHz(v).toFixed(fxRateHz(v) < 1 ? 2 : 1)} Hz`))}
            {moves && knob(k('depth'), 'Depth', pct)}
            {kind === 'phaser' && knob(k('feedback'), 'Feedback', pct)}
            {knob(k('mix'), 'Mix', pct)}
          </div>
        </>
      );
    }
    if (kind === 'reverb') {
      const style = reverbStyle(get(id + '.style'));
      const k = (s: string) => `${id}.${styleKey(style, s)}`;
      return (
        <>
          <Pic kind="reverb" style={style} get={(s) => num(k(s.slice(kind.length + 1)))} />
          {seg('Style', REVERB_STYLES.map((x): [string, boolean, () => void, string] => [cap(x), x === style, () => set(id + '.style', x), `${REVERB_TIPS[x]} (keeps its own settings)`]))}
          <div className="fwm-fxu__knobs">
            {knob(k('size'), 'Size', (v) => reverbSeconds(v, style).toFixed(1) + ' s')}
            {style !== 'shimmer' && knob(k('predelay'), 'Pre-delay', (v) => Math.round(v * 100) + ' ms')}
            {knob(k('tone'), 'Tone', (v) => fmtHz(reverbToneHz(v)))}
            {style === 'shimmer' && knob(k('shimmer'), 'Shimmer', pct)}
            {owner === MASTER ? knob('reverb.return', 'Return', pct) : wet(kind)}
          </div>
        </>
      );
    }
    if (kind === 'delay') {
      const style = delayStyle(get(id + '.style'));
      const k = (s: string) => `${id}.${styleKey(style, s)}`;
      const pp = !!get(id + '.pingpong');
      return (
        <>
          <Pic kind="delay" style={style} get={(s) => num(s === 'delay.div' ? id + '.div' : k(s.slice(kind.length + 1)))} pingpong={pp} />
          {seg('Style', DELAY_STYLES.map((x): [string, boolean, () => void, string] => [cap(x), x === style, () => set(id + '.style', x), `${DELAY_TIPS[x]} (keeps its own settings)`]))}
          {seg('Delay time', [
            ...DELAY_DIVS.map(([label], i): [string, boolean, () => void, string] => [label, num(id + '.div') === i, () => set(id + '.div', i), `Echo every ${label} note, in time with the song`]),
            ['Ping-pong', pp, () => set(id + '.pingpong', !pp), 'Echoes bounce left and right'],
          ])}
          <div className="fwm-fxu__knobs">
            {knob(k('feedback'), 'Feedback', pct)}
            {knob(k('tone'), 'Tone', (v) => fmtHz(delayToneHz(v)))}
            {style === 'tape' && knob(k('wobble'), 'Wobble', pct)}
            {owner === MASTER ? knob('delay.return', 'Return', pct) : wet(kind)}
          </div>
        </>
      );
    }
    if (kind === 'lofi') {
      const style = get(id + '.style') === 'vinyl' ? 'vinyl' : 'tape';
      return (
        <>
          <Pic kind="lofi" get={(k) => num(k.replace('lofi.', `${id}.${style}.`))} />
          {seg('Style', [
            ['Tape', style === 'tape', () => set(id + '.style', 'tape'), 'Tape: wobble, warmth, hiss (keeps its own settings)'],
            ['Vinyl', style === 'vinyl', () => set(id + '.style', 'vinyl'), 'Vinyl: subtle wobble, darker, surface noise and crackle (keeps its own settings)'],
          ])}
          <div className="fwm-fxu__knobs">
            {LOFI_KEYS.map((k) => knob(`${id}.${style}.${k}`, LOFI_LABELS[k], k === 'age' ? (v) => fmtHz(lofiAgeHz(v)) : pct))}
          </div>
        </>
      );
    }
    const high = !!get(id + '.high');
    // a filter that is fully open stays open when its kind changes (a closed one would mute the sound)
    const turn = (h: boolean) => {
      if (h === high) return;
      const c = num(id + '.cutoff');
      set(id + '.high', h);
      if (h ? c >= 0.999 : c <= 0.001) set(id + '.cutoff', h ? 0 : 1);
    };
    return (
      <>
        <Pic kind="lowpass" get={(k) => num(id + k.slice('lowpass'.length))} high={high} />
        {seg('Filter type', [['Low-pass', !high, () => turn(false), 'Keeps the lows'], ['High-pass', high, () => turn(true), 'Keeps the highs']])}
        <div className="fwm-fxu__knobs fwm-fxu__knobs--lp">
          {knob(id + '.cutoff', 'Cutoff', (v) => ((high ? v <= 0.001 : v >= 0.999) ? 'Open' : fmtHz(lowpassHz(v))), 'lg')}
          {knob(id + '.resonance', 'Resonance', (v) => lowpassQ(v).toFixed(1))}
        </div>
      </>
    );
  };
  const others = chain.filter((x) => x !== drag?.id);
  const card = (id: FxId, i: number) => {
    const kind = fxKind(id);
    const on = !!get(id + '.on');
    const name = FX_NAMES[kind];
    const cls = 'fwm-fxu' + (on ? '' : ' is-off') + (drag?.id === id ? ' is-dragging' : '')
      + (drag && drag.to === others.indexOf(id) && drag.id !== id ? ' is-drop-before' : '')
      + (drag && drag.to === others.length && others[others.length - 1] === id ? ' is-drop-after' : '');
    return (
      <div key={id} className={cls} data-fx={kind} data-id={id} role="group" aria-label={`${name} (step ${i + 1} of the chain)`}>
        <div className="fwm-fxu__h" tabIndex={0} role="button" aria-label={`Move ${name}`} onPointerDown={down(id)} onPointerMove={moveTo} onPointerUp={drop(true)} onPointerCancel={drop(false)} onKeyDown={arrows(id, i)}>
          <Icon id={FX_ICON[kind]} />
          <b data-tip={name} data-tip-more={`${(owner === MASTER && SUB_MASTER[kind]) || SUB[kind]} · drag to move it`}>{name}</b>
          <button type="button" className="fwm-fxu__on" aria-pressed={on} aria-label={`${name} ${on ? 'on' : 'off'}`}
            data-tip={on ? 'On' : 'Off'} onClick={() => set(id + '.on', !on)}><Icon id="power" /></button>
          <button type="button" className="fwm-fxu__x" aria-label={`Remove ${name}`} data-tip="Remove" onClick={() => project.removeFx(owner, id)}><Icon id="close" /></button>
        </div>
        {body(id)}
      </div>
    );
  };

  // ---- the menus ----
  const kinds = (owner === MASTER ? FX_FOR_MASTER : FX_FOR_TRACK).filter((k) => project.canAddFx(owner, k));
  const pick = (fn: () => void) => () => { fn(); setMenu(null); };
  /** A new Sidechain listens to the song's first drum machine (its first pad: the kick), if there is one. */
  const kick = () => {
    const d = project.tracks().find((t) => t.id !== owner && padNames(project, t.id));
    return d ? `${d.id}/0` : '';
  };
  const menuBody = () => {
    if (!menu) return null;
    if (menu.what === 'add')
      return kinds.map((k) => (
        <button key={k} type="button" aria-label={`Add ${FX_NAMES[k]}`} data-tip={FX_NAMES[k]} data-tip-more={(owner === MASTER && SUB_MASTER[k]) || SUB[k]}
          onClick={pick(() => project.addFx(owner, k, k === 'sidechain' ? { from: kick() } : k === 'compressor' && owner === MASTER ? { character: 'glue' } : {}))}><Icon id={FX_ICON[k]} /><span>{FX_NAMES[k]}</span></button>
      ));
    const tracks = project.tracks();
    if (menu.what === 'to')
      return tracks.map((t) => (
        <button key={t.id} type="button" aria-pressed={t.id === owner} disabled={t.id !== owner && !project.canAddFx(t.id, 'sidechain')}
          onClick={pick(() => t.id !== owner && give(menu.id!, t.id))}><span>{t.name}</span></button>
      ));
    const from = String(get(menu.id + '.from'));
    return tracks.filter((t) => t.id !== owner).flatMap((t) => {
      const pads = padNames(project, t.id);
      const choose = (v: string) => pick(() => set(menu.id + '.from', v));
      return [
        <button key={t.id} type="button" className={pads ? 'is-wide' : ''} aria-pressed={from === t.id} onClick={choose(t.id)}><span>{t.name}</span></button>,
        ...(pads ?? []).map((p, i) => <button key={t.id + i} type="button" className="is-pad" aria-pressed={from === `${t.id}/${i}`} aria-label={`${t.name}: ${p}`} onClick={choose(`${t.id}/${i}`)}><span>{p}</span></button>),
      ];
    });
  };

  return (
    <div className="fwm-fxrack">
      <div ref={flow} className="fwm-fxflow" aria-label={`Effects of ${ownerName(project, owner)}, in the order the sound goes through`}>
        {chain.map((id, i) => (
          <span key={id} className="fwm-fxstep">
            {card(id, i)}
            {(i < chain.length - 1 || kinds.length > 0) && <span className="fwm-arrow" aria-hidden="true">➜</span>}
          </span>
        ))}
        {kinds.length > 0 && (
          <button type="button" className="fwm-fxadd" aria-label="Add an effect" aria-haspopup="dialog" data-tip="Add an effect" onClick={(e) => setMenu({ at: e.currentTarget, what: 'add' })}><Icon id="plus" /></button>
        )}
      </div>
      {menu && (
        <Menu at={menu.at} over={menu.what === 'add'} label={menu.what === 'add' ? 'Add an effect' : menu.what === 'from' ? 'Listen to' : 'Dips'} close={closeMenu}>
          <div className={'fwm-menu__tiles' + (menu.what === 'add' ? '' : ' is-names')} style={{ '--n': menu.what === 'from' ? 4 : Math.min(4, menu.what === 'add' ? kinds.length : project.tracks().length) } as CSSProperties}>{menuBody()}</div>
        </Menu>
      )}
      {drag && createPortal(
        <div className="fwm-fxghost" style={{ left: drag.x + 10, top: drag.y + 10 }} aria-hidden="true"><Icon id={FX_ICON[fxKind(drag.id)]} />{FX_NAMES[fxKind(drag.id)]}</div>,
        flow.current?.closest('.fwm-app') ?? document.body,
      )}
    </div>
  );
}

/** A small drawing of what each effect does, from its settings. */
function Pic({ kind, style, get, pingpong, high, hits = [], bpm = 120, sync, knee = 6, live }: { kind: FxKind; style?: string; get: (k: string) => number; pingpong?: boolean; high?: boolean; hits?: [number, number][]; bpm?: number; sync?: boolean; knee?: number; live?: ReactNode }) { // the box gets W : H below (aspect-ratio), so the drawing is never stretched
  let inner = null;
  if (kind === 'sidechain') {
    // one bar: the hits it hears (bars), the threshold (dashes) and how loud the instrument stays (the line)
    const beat = 60 / bpm, bar = 4 * beat, step = beat / 4;
    const thr = scThresholdDb(get('sidechain.threshold')), amt = scAmountDb(get('sidechain.amount')), att = scAttackS(get('sidechain.attack'));
    const rel = sync ? (RELEASE_LENGTHS[get('sidechain.length')]?.[1] ?? 1) * beat : scReleaseS(get('sidechain.release'));
    let d = '';
    let g = 1, least = 1;
    for (let x = -W; x <= W; x += 2) { // the bar before it first, so its tail is there
      const t = (x / W) * bar;
      let key = -90;
      for (const [s, db] of hits) for (const b of [-2, -1, 0]) {
        const ago = t - s * step - b * bar;
        if (ago >= 0) key = Math.max(key, db - (18 * ago) / rel);
      }
      const want = Math.pow(10, -(amt * Math.max(0, Math.min(1, (key - thr) / 18))) / 20);
      g = want < g ? g + (want - g) * (1 - Math.exp(-((2 / W) * bar) / att)) : want;
      if (x < 0) continue;
      least = Math.min(least, g);
      d += `${x ? 'L' : 'M'}${x} ${gainY(g).toFixed(1)}`;
    }
    inner = (
      <>
        {hits.map(([s, db], i) => <rect key={i} className="fwm-fxpic__fill" x={(s / BAR) * W} y={y(db)} width={7} height={H - y(db)} />)}
        <path className="fwm-fxpic__dash" d={`M0 ${y(thr)}H${W}`} />
        <path className="fwm-fxpic__line" d={d} />
        <text className="fwm-fxpic__db" x={W - 7} y={H - 8}>{dipText(least)}</text>
      </>
    );
  } else if (kind === 'compressor') {
    // sound in (across) and out (up), -60 … 0 dB: the dashes are "untouched", the line bends away from them over Threshold
    const thr = scThresholdDb(get('compressor.threshold')), slope = 1 - 1 / cpRatio(get('compressor.ratio'));
    const px = (db: number) => ((db + 60) / 60) * W;
    let d = '';
    for (let i = -60; i <= 0; i++) {
      const over = i - thr;
      const dip = 2 * over <= -knee ? 0 : 2 * over < knee ? (slope * (over + knee / 2) ** 2) / (2 * knee) : slope * over;
      d += `${d ? 'L' : 'M'}${px(i).toFixed(1)} ${y(i - dip).toFixed(1)}`;
    }
    inner = (
      <>
        <rect className="fwm-fxpic__fill" x={px(thr)} y={0} width={W - px(thr)} height={H} />
        <path className="fwm-fxpic__dash" d={`M0 ${y(-60)}L${W} ${y(0)}`} />
        <path className="fwm-fxpic__line" d={d} />
      </>
    );
  } else if (kind === 'reverb') {
    // 6 seconds (short styles less): how the sound dies away, each style in its own way
    const rv = style as ReverbStyle;
    const t60 = reverbSeconds(get('reverb.size'), rv);
    const span = rv === 'room' ? 2500 : rv === 'spring' ? 4500 : 6000;
    const pre = rv === 'shimmer' ? 30 : get('reverb.predelay') * 100;
    const fall = (t: number) => Math.exp((-t / 1000) * (6.9 / t60));
    const rough = (x: number) => Math.abs((Math.sin(x * 12.9898) * 43758.5453) % 1); // steady "noise", no flicker
    let d = `M0 ${H}`;
    for (let x = 0; x <= W; x += rv === 'spring' ? 1.5 : 3) {
      const t = (x / W) * span - pre;
      let h = 0.6 + 0.4 * rough(x);
      if (rv === 'hall') h = (0.8 + 0.2 * rough(x)) * Math.min(1, 0.45 + t / 500);
      if (rv === 'shimmer') h = (0.5 + 0.2 * rough(x)) * Math.min(1, 0.5 + t / 600);
      if (rv === 'spring') h = 0.3 + 0.7 * Math.pow(Math.abs(Math.cos((t / 190) * Math.PI)), 3);
      if (rv === 'room') h = 0.5 + 0.35 * rough(x);
      d += ` L${x} ${t < 0 ? H : H - (H - 6) * fall(t) * h}`;
    }
    const at = (ms: number) => ((ms + pre) / span) * W;
    inner = (
      <>
        <path className="fwm-fxpic__fill" d={`${d} L${W} ${H}Z`} />
        {rv === 'room' && [0, 60, 130, 220].map((ms, i) => <rect key={ms} className="fwm-fxpic__fill" x={at(ms)} y={8 + i * 16} width={2.5} height={H - 8 - i * 16} />)}
        {rv === 'shimmer' && Array.from({ length: 16 }, (_, i) => {
          const t = 350 + i * 340, a = fall(t) * (0.25 + 0.75 * get('reverb.shimmer'));
          return <circle key={i} className="fwm-fxpic__fill" cx={at(t)} cy={H * 0.62 - i * 4.6 - rough(i + 1) * 12} r={1.5 + 6 * a} />;
        })}
      </>
    );
  } else if (kind === 'delay') {
    const beats = DELAY_DIVS[get('delay.div')]?.[1] ?? 0.75;
    const fb = get('delay.feedback') * 0.92;
    const bars = [];
    for (let k = 0, a = 1; k < 14 && a > 0.03; k++, a *= fb) {
      const x = 8 + k * beats * 40, h = a * (H - 10);
      if (x > W - 6) break;
      const y = H - 4 - h + (pingpong ? (k % 2 ? 2 : -2) : 0);
      if (style === 'reverse' && k) {
        const w = Math.min(30, beats * 34); // comes up out of nothing and stops
        bars.push(<path key={k} className="fwm-fxpic__fill" d={`M${x - w + 6} ${y + h}Q${x} ${y + h} ${x + 6} ${y}V${y + h}Z`} />);
      } else if (style === 'tape' && k) {
        const lean = get('delay.wobble') * (k % 2 ? 9 : -7); // the pitch wavers: each echo leans its own way
        bars.push(<path key={k} className="fwm-fxpic__fill" d={`M${x} ${y + h}Q${x + lean} ${y + h / 2} ${x} ${y}h6Q${x + 6 + lean} ${y + h / 2} ${x + 6} ${y + h}Z`} />);
      } else bars.push(<rect key={k} className="fwm-fxpic__fill" x={x} y={y} width={6} height={h} rx={style === 'digital' ? 0 : 2 + Math.min(1, k)} opacity={style === 'analog' ? Math.max(0.35, 1 - k * 0.12) : 1} />);
    }
    inner = <>{bars}</>;
  } else if (kind === 'distortion') {
    // a plain wave (dashes) and what comes out of the bend
    const drive = get('drive'), out = (x: number) => distCurve(style!, drive, 0.25 * Math.sin((x / W) * Math.PI * 4));
    let top = 0, d = '', plain = '';
    for (let x = 0; x <= W; x++) top = Math.max(top, Math.abs(out(x)));
    for (let x = 0; x <= W; x += style === 'fold' ? 0.5 : 1) {
      d += `${x ? 'L' : 'M'}${x} ${(H / 2 - (out(x) / top) * (H / 2 - 9)).toFixed(1)}`;
      plain += `${x ? 'L' : 'M'}${x} ${(H / 2 - Math.sin((x / W) * Math.PI * 4) * (H / 2 - 9)).toFixed(1)}`;
    }
    inner = <><path className="fwm-fxpic__dash" d={plain} /><path className="fwm-fxpic__line" d={d} /></>;
  } else if (kind === 'chorus') {
    // 6 seconds: the sound (dashes) and how far behind it each copy runs
    const hz = get('hz'), deep = get('depth') * Math.min(1, 1.2 / hz);
    const tri = (p: number) => 1 - 4 * Math.abs(p - Math.floor(p) - 0.5);
    const wander = (t: number, k: number) => (Math.sin(6.28 * (t * 0.71 + 0.1 + k * 0.27)) + 0.6 * Math.sin(6.28 * (t * 1.27 + 0.45 + k * 0.61)) + 0.35 * Math.sin(6.28 * (t * 2.63 + 0.8 + k * 0.43))) / 1.95;
    const copies: ((t: number) => number)[] = style === 'drift' ? [0, 1, 2, 3].map((k) => (t) => H * (0.36 + k * 0.15) + wander(t, k) * deep * 17)
      : [1, -1].map((s) => (t) => H * (style === 'wide' ? 0.62 - s * 0.12 : 0.56) + s * tri(t) * deep * (style === 'wide' ? 12 : 27));
    inner = (
      <>
        <path className="fwm-fxpic__dash" d={`M0 10H${W}`} />
        {copies.map((f, i) => <path key={i} className="fwm-fxpic__line" opacity={0.3 + 0.7 * Math.min(1, 2 * get('mix'))} d={Array.from({ length: W / 2 + 1 }, (_, x) => `${x ? 'L' : 'M'}${x * 2} ${f((x / (W / 2)) * 6 * hz).toFixed(1)}`).join('')} />)}
      </>
    );
  } else if (kind === 'phaser') {
    // what comes through, low to high: the notches in the middle of their way (line) and where they turn back (dashes)
    const [n, mid, oct] = ({ soft: [4, 700, 1.6], deep: [4, 520, 2.4], lush: [8, 900, 1.9] } as Record<string, number[]>)[style!]; // fx/phaser.rs
    const m = get('mix'), a = Math.min(1, 2 - 2 * m), b = Math.min(1, 2 * m), fb = get('feedback') * 0.88;
    const at = (o: number) => {
      const fc = mid * Math.pow(2, oct * get('depth') * o);
      return Array.from({ length: W / 1.5 + 1 }, (_, i) => {
        const x = i * 1.5, f = 20 * Math.pow(1000, x / W), ph = -2 * n * Math.atan(f / fc);
        const c = Math.cos(ph), s = Math.sin(ph), q = (1 - fb * c) ** 2 + (fb * s) ** 2; // the stages, fed back
        const re = a + b * (1 - 0.35 * fb) * ((c - fb) / q), im = b * (1 - 0.35 * fb) * (s / q);
        const db = 10 * Math.log10(Math.max(1e-4, (re * re + im * im) / (a * a + b * b)));
        return `${i ? 'L' : 'M'}${x} ${(H * 0.32 - Math.max(-24, db) * (H / 40)).toFixed(1)}`;
      }).join('');
    };
    inner = <>{get('depth') > 0.02 && [-1, 1].map((o) => <path key={o} className="fwm-fxpic__dash" d={at(o)} />)}<path className="fwm-fxpic__line" d={at(0)} /></>;
  } else if (kind === 'lofi') {
    const drive = 1 + get('lofi.saturation') * 5;
    const norm = Math.tanh(drive);
    let d = '';
    let ph = 0;
    for (let x = 0; x <= W; x++) {
      ph += 0.075 * (1 + get('lofi.wow') * 0.35 * Math.sin((x / W) * Math.PI * 2) + get('lofi.flutter') * 0.12 * Math.sin(x * 0.45));
      const noise = (Math.sin(x * 78.233) * 43758.5453) % 1;
      const y = Math.tanh(Math.sin(ph) * drive) / norm + noise * get('lofi.noise') * 0.12;
      d += `${x ? 'L' : 'M'}${x} ${H / 2 - y * (H / 2 - 8) * (1 - get('lofi.age') * 0.3)}`;
    }
    const ticks = Array.from({ length: Math.round(get('lofi.crackle') * 14) }, (_, k) => {
      const x = ((k * 97.13) % 1) * W + ((k * 37) % W);
      const h = 4 + ((k * 7) % 14);
      return <rect key={k} className="fwm-fxpic__fill" x={x % W} y={H / 2 - h / 2} width={2} height={h} />;
    });
    inner = <>{ticks}<path className="fwm-fxpic__line" d={d} /></>;
  } else {
    const open = high ? get('lowpass.cutoff') <= 0.001 : get('lowpass.cutoff') >= 0.999;
    const fc = lowpassHz(get('lowpass.cutoff'));
    const Q = lowpassQ(get('lowpass.resonance'));
    let d = '';
    for (let x = 0; x <= W; x += 2) {
      const f = 20 * Math.pow(1000, x / W);
      const r = f / fc;
      const mag = open ? 1 : (high ? r * r : 1) / Math.sqrt((1 - r * r) ** 2 + (r / Q) ** 2);
      const db = Math.max(-40, Math.min(18, 20 * Math.log10(mag)));
      d += `${x ? 'L' : 'M'}${x} ${H * 0.35 - db * ((H * 0.6) / 40)}`;
    }
    inner = <path className="fwm-fxpic__line" d={d} />;
  }
  return (
    <div className="fwm-fxpic" aria-hidden="true" style={{ aspectRatio: `${W} / ${H}` }}>
      <svg viewBox={`0 0 ${W} ${H}`}>{inner}</svg>
      {live}
    </div>
  );
}

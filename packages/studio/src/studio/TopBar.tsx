import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import type { Peer } from '../collab/presence';
import { useEngine } from '../engine/EngineProvider';
import { keyLabel, NOTE_NAMES, SCALES } from '../model/scales';
import { deviceEntry } from '../devices/registry';
import { MidiMenu } from '../midi/MidiMenu';
import { useStudio } from './context';
import { Icon } from './icons';
import { LookPanel } from './LookPanel';
import { SongMenu } from './SongMenu';
import { usePop } from './usePop';

/** Live position inside the playing TRACK: "row|bar.beat.step", from the engine. */
function usePosition(): string | null {
  const { engine, status } = useEngine();
  return useSyncExternalStore(
    (fn) => (engine && status === 'on' ? engine.subscribe(fn) : () => {}),
    () => {
      const p = status === 'on' ? engine?.last?.transport : null;
      if (!p?.playing) return null;
      const s = Math.max(0, Math.floor(p.row != null ? p.rowPos : p.pos)); // below 0 = about to start
      return `${p.row ?? ''}|${Math.floor(s / 16) + 1}.${Math.floor((s % 16) / 4) + 1}.${(s % 4) + 1}`;
    },
    () => null,
  );
}

/** How the connection to each person is: refreshed once a second (the chips). */
function useLinks() {
  const { transport, liveTiming, channel, ws } = useStudio();
  const [, tick] = useState(0);
  useEffect(() => {
    const i = setInterval(() => tick((x) => x + 1), 1000);
    return () => clearInterval(i);
  }, []);
  const clocks = transport.clocks();
  return (p: Peer): { cls: string; text: string; title: string } | null => {
    if (!channel) return null;
    const c = clocks.find((x) => x.user === p.user.id);
    if (!c || c.offset == null) return { cls: 'is-joining', text: 'joining…', title: 'Measuring the connection to them' };
    if (c.alone) return { cls: 'is-alone', text: 'playing alone', title: 'Their Play, Stop and TRACK clicks only affect them' };
    const info = liveTiming.info(c.session);
    const ms = Math.round(c.delay);
    const far = ms > 150;
    const timing =
      ws.liveMode === 'tight'
        ? 'Tight: you hear them as their keys arrive.'
        : info.lag != null
          ? `Even: you hear their keys ${Math.max(0, Math.round(info.lag))} ms after they do${info.late >= 0.01 ? ` (${Math.round(info.late * 100)}% arrived too late and played at once)` : ''}.`
          : 'Even: their keys will play at a steady delay.';
    return {
      cls: far ? 'is-far' : 'is-ok',
      text: `${far ? 'far' : 'in time'} · ${ms < 1 ? '<1' : ms} ms`,
      title: `Messages take about ${ms} ms to reach you. ${timing} The song itself plays in time for everyone.`,
    };
  };
}

/** How many faces the people button shows before "+N": it never grows past that. */
const FACES = 3;

export function TopBar({ peers, octave, hostMenu = null }: { peers: Peer[]; octave: number; hostMenu?: { label: string; tip?: string; body: ReactNode } | null }) {
  const { project, ws, setWs, playing, setPlaying, alone, setAlone, setLoop, rec, setRec, recMode, user, look, midi } = useStudio();
  const [lookOpen, setLookOpen] = useState(false);
  const menu = usePop();
  const [sub, setSub] = useState<null | 'host' | 'keys' | 'midi'>(null); // a sub-menu open inside the ☰ menu
  useEffect(() => {
    if (!menu.open) setSub(null);
  }, [menu.open]);
  const people = usePop();
  const link = useLinks();
  const { status, start, stop } = useEngine();
  const live = usePosition();
  const [playRow, pos] = live ? live.split('|') : [null, null];
  const trackName = (id: string | null) => (id ? project.track(id)?.name : null);
  const rowIds = project.rows().map((r) => r.id);
  const rowName = (id: string | null) => (id && rowIds.includes(id) ? `TRACK ${rowIds.indexOf(id) + 1}` : '');
  const rowShort = (id: string | null) => (id && rowIds.includes(id) ? `T${rowIds.indexOf(id) + 1}` : '');
  const pads = deviceEntry(ws.track ? project.track(ws.track)?.device ?? '' : '')?.layout === 'pads';
  const everyone = [{ clientId: -1, user, track: ws.track, row: ws.row, touch: null }, ...peers];
  const faces = everyone.slice(0, FACES);
  const more = everyone.length - faces.length;
  const recLabel = 'Record' + (rec && recMode === 'replace' ? ' · replace' : '') + (rec && !playing ? ' · waiting' : '');
  const soundLabel = status === 'on' ? 'Sound: on' : status === 'loading' ? 'Sound: loading…' : status === 'error' ? 'Sound: failed' : 'Sound: off';

  const bar = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => fitBar(bar.current)); // every render: a name, a face or a label may have changed its width
  useEffect(() => {
    const el = bar.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => fitBar(el));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  return (
    <div className="fwm-topbar" ref={bar}>
      <div className="fwm-pop" ref={menu.box}>
        <button type="button" className="fwm-ib fwm-ib--bar" aria-label="Menu" aria-haspopup="menu" aria-expanded={menu.open}
          data-tip="Menu" data-tip-more={`My look, reset the panels, key binds, MIDI${hostMenu ? ', ' + hostMenu.label.toLowerCase() : ''}`} onClick={() => menu.setOpen(!menu.open)}>
          <Icon id="menu" />
        </button>
        {menu.open && sub === 'host' && hostMenu && (
          <div className="fwm-popbox fwm-menu fwm-menu--sub" role="dialog" aria-label={hostMenu.label}>
            <div className="fwm-menu__head">
              <button type="button" className="fwm-ib" aria-label="Back to the menu" data-tip="Back" onClick={() => setSub(null)}><Icon id="back" /></button>
              <b>{hostMenu.label}</b>
            </div>
            <div className="fwm-menu__host">{hostMenu.body}</div>
          </div>
        )}
        {menu.open && sub === 'keys' && (
          <div className="fwm-popbox fwm-menu fwm-menu--sub" role="dialog" aria-label="Key binds">
            <div className="fwm-menu__head">
              <button type="button" className="fwm-ib" aria-label="Back to the menu" data-tip="Back" onClick={() => setSub(null)}><Icon id="back" /></button>
              <b>Key binds</b>
            </div>
            <div className="fwm-keys-help" role="note" aria-label="Computer keyboard">
              {pads ? <><span><kbd>A</kbd>…<kbd>K</kbd></span><span>pads</span></> : <><span><kbd>A</kbd>…<kbd>;</kbd></span><span>notes</span></>}
              {!pads && <><span><kbd>Z</kbd><kbd>X</kbd></span><span>octave {octave >= 0 ? '+' : ''}{octave}</span></>}
              <span><kbd>Space</kbd></span><span>play</span>
              <span><kbd>⇧</kbd><kbd>Space</kbd></span><span>record</span>
              <span><kbd>Ctrl</kbd><kbd>Z</kbd></span><span>undo</span>
              <span><kbd>Ctrl</kbd><kbd>S</kbd></span><span>save</span>
              <span><kbd>Tab</kbd></span><span>full size</span>
              <span><kbd>Esc</kbd></span><span>back</span>
            </div>
          </div>
        )}
        {menu.open && sub === 'midi' && (
          <div className="fwm-popbox fwm-menu fwm-menu--sub" role="dialog" aria-label="MIDI">
            <div className="fwm-menu__head">
              <button type="button" className="fwm-ib" aria-label="Back to the menu" data-tip="Back" onClick={() => setSub(null)}><Icon id="back" /></button>
              <b>MIDI</b>
            </div>
            <MidiMenu />
          </div>
        )}
        {menu.open && !sub && (
          <div className="fwm-popbox fwm-menu" role="menu" aria-label="Menu">
            <div className="fwm-menu__tiles">
              <button type="button" role="menuitem" aria-haspopup="dialog" aria-label="My look"
                data-tip="My look" data-tip-more="Restyle the studio for you only"
                onClick={() => { menu.setOpen(false); setLookOpen(true); }}>
                <Icon id="look" /><span>My look{look.css && !look.off ? ' ●' : ''}</span>
              </button>
              <button type="button" role="menuitem" aria-label="Reset the panels"
                data-tip="Reset the panels" data-tip-more="Back to the four you started with (your screen only)"
                onClick={() => { menu.setOpen(false); dispatchEvent(new CustomEvent('fwm:reset-layout')); }}>
                <Icon id="layout" /><span>Reset panels</span>
              </button>
              <button type="button" role="menuitem" aria-haspopup="true" aria-label="Key binds"
                data-tip="Key binds" data-tip-more="The computer keyboard: notes, play, record, undo…" onClick={() => setSub('keys')}>
                <Icon id="help" /><span>Key binds ›</span>
              </button>
              <button type="button" role="menuitem" aria-haspopup="true" aria-label="MIDI"
                data-tip="MIDI" data-tip-more="Play and turn knobs from a controller; it shows the studio's values" onClick={() => setSub('midi')}>
                <Icon id="midi" /><span>MIDI ›{midi.status === 'on' && midi.devices.length ? ' ●' : ''}</span>
              </button>
              {hostMenu && (
                <button type="button" role="menuitem" aria-haspopup="true" aria-label={hostMenu.label}
                  data-tip={hostMenu.label} data-tip-more={hostMenu.tip} onClick={() => setSub('host')}>
                  <Icon id="info" /><span>{hostMenu.label} ›</span>
                </button>
              )}
            </div>
          </div>
        )}
      </div>
      {lookOpen && <LookPanel onClose={() => setLookOpen(false)} />}
      <SongMenu />
      <span className="fwm-sep" />
      <div className="fwm-transport" role="group" aria-label="Transport">
        <button type="button" className="fwm-ib fwm-ib--bar fwm-ib--play" aria-pressed={playing} aria-label={playing ? 'Stop' : 'Play'}
          data-tip={playing ? 'Stop' : 'Play'} data-tip-key="Space" onClick={() => setPlaying(!playing)}>
          <Icon id={playing ? 'stop' : 'play'} />
        </button>
        <button type="button" className="fwm-ib fwm-ib--bar fwm-ib--rec" aria-pressed={rec} aria-label={recLabel}
          data-tip={recLabel} data-tip-more="Click: overdub · right-click: replace. Shift+Space arms and waits for your first note. Notes and knob moves are written into the pattern (up to 32 bars)."
          data-tip-key="Shift+Space"
          onClick={() => {
            // arming with the button also starts the song (Shift+Space arms and waits for your first note)
            setRec(!rec, 'over');
            if (!rec && !playing) setPlaying(true);
          }}
          onContextMenu={(e) => {
            e.preventDefault();
            const on = !rec || recMode !== 'replace';
            setRec(on, 'replace');
            if (on && !playing) setPlaying(true);
          }}>
          <Icon id="rec" />
          {rec && (recMode === 'replace' || !playing) && <span className="fwm-ib__tag" aria-hidden>{recMode === 'replace' ? 'R' : '…'}</span>}
        </button>
        <span className="fwm-lcdt fwm-lcdt--bar" aria-label="Position">
          {rowShort(playRow || ws.row)} {pos ?? '1.1.1'}
        </span>
        <button type="button" className="fwm-ib fwm-ib--bar fwm-ib--loop" data-loop={ws.loop} aria-label={`Loop ${ws.loop === 'track' ? 'TRACK' : 'SONG'}`}
          data-tip={`Loop ${ws.loop === 'track' ? 'TRACK' : 'SONG'}`}
          data-tip-more={(ws.loop === 'track' ? 'Repeats the TRACK that is playing' : 'Plays the TRACKs in order, then starts again') + '. Click to switch (for everyone).'}
          onClick={() => setLoop(ws.loop === 'track' ? 'song' : 'track')}>
          <Icon id={ws.loop === 'track' ? 'loopTrack' : 'loopSong'} />
          <span className="fwm-ib__txt">{ws.loop === 'track' ? 'TRACK' : 'SONG'}</span>
        </button>
        <button type="button" className="fwm-ib fwm-ib--bar" aria-pressed={ws.cueWait} aria-label="Wait for the end of the TRACK"
          data-tip={`Wait ${ws.cueWait ? 'on' : 'off'}`}
          data-tip-more={ws.cueWait ? 'A TRACK you click while playing starts when the playing one ends' : 'A TRACK you click while playing starts at once'}
          onClick={() => setWs({ cueWait: !ws.cueWait })}>
          <Icon id="wait" />
        </button>
      </div>
      <span className="fwm-sep" />
      <BpmField />
      <SwingField />
      <KeyField />
      <div className="fwm-grow" />
      <div className="fwm-grp">
        <button type="button" className="fwm-ib fwm-ib--bar" aria-label="Undo (your changes)" data-tip="Undo" data-tip-more="Your own last change" data-tip-key="Ctrl+Z"
          disabled={!project.canUndo()} onClick={() => project.undo()}><Icon id="undo" /></button>
        <button type="button" className="fwm-ib fwm-ib--bar" aria-label="Redo" data-tip="Redo" data-tip-key="Ctrl+Shift+Z"
          disabled={!project.canRedo()} onClick={() => project.redo()}><Icon id="redo" /></button>
      </div>
      <div className="fwm-pop" ref={people.box}>
        <button type="button" className={'fwm-people' + (alone ? ' is-alone' : '')} aria-haspopup="dialog" aria-expanded={people.open}
          aria-label={`People in this session: ${everyone.length}${alone ? ', playing alone' : ''}`}
          data-tip={everyone.length === 1 ? 'Just you' : `${everyone.length} people`} data-tip-more="Click: who is where, Play alone, live key timing"
          onClick={() => people.setOpen(!people.open)}>
          {faces.map((p) => {
            const l = p.clientId === -1 ? null : link(p);
            return <span key={p.clientId} className={'fwm-av' + (l ? ' ' + l.cls : '')} style={{ background: p.user.color }}>{p.user.name[0]}</span>;
          })}
          {more > 0 && <span className="fwm-people__more">+{more}</span>}
          {alone && <span className="fwm-people__alone"><Icon id="alone" /></span>}
        </button>
        {people.open && (
          <div className="fwm-popbox fwm-ppl" role="dialog" aria-label="People in this session">
            {everyone.map((p) => {
              const l = p.clientId === -1 ? null : link(p);
              return (
                <div key={p.clientId} className="fwm-pchip">
                  <span className="fwm-av" style={{ background: p.user.color }}>{p.user.name[0]}</span>
                  <span className="fwm-pchip__who">
                    {p.user.name}{p.clientId === -1 ? ' (you)' : ''}
                    <small>
                      {trackName(p.track) ? `${trackName(p.track)} ${rowName(p.row)}` : 'no instrument picked'}
                      {p.touch && project.track(p.touch.track) && !p.touch.control.startsWith('note:') ? ` · ${p.touch.control}` : ''}
                      {p.clientId === -1 && alone ? ' · playing alone' : ''}
                    </small>
                  </span>
                  {l && <span className={'fwm-plink ' + l.cls} title={l.title}>{l.text}</span>}
                </div>
              );
            })}
            <div className="fwm-ppl__row">
              <span data-tip="Play alone" data-tip-more="Your Play, Stop and TRACK clicks only affect you. Edits still reach everyone">Play</span>
              <span className="fwm-seg" role="group" aria-label="Play alone">
                <button type="button" aria-pressed={!alone} onClick={() => setAlone(false)}>Together</button>
                <button type="button" aria-pressed={alone} onClick={() => setAlone(true)}>Alone</button>
              </span>
            </div>
            {peers.length > 0 && (
              <div className="fwm-ppl__row">
                <span data-tip="Live keys" data-tip-more="Others' keys and knob turns: steady and slightly late (Even), or as they arrive (Tight)">Their keys</span>
                <span className="fwm-seg" role="group" aria-label="Other people's live keys">
                  <button type="button" aria-pressed={ws.liveMode === 'even'} onClick={() => setWs({ liveMode: 'even' })}>Even</button>
                  <button type="button" aria-pressed={ws.liveMode === 'tight'} onClick={() => setWs({ liveMode: 'tight' })}>Tight</button>
                </span>
              </div>
            )}
          </div>
        )}
      </div>
      <button type="button" className={'fwm-ib fwm-ib--bar fwm-ib--sound' + (status === 'on' ? '' : ' is-off')} aria-pressed={status === 'on'} aria-label={soundLabel}
        data-tip={soundLabel} data-tip-more={status === 'on' ? 'Click to stop the sound' : 'Browsers start silent until you click here'}
        onClick={() => (status === 'on' ? stop() : start())}>
        <Icon id={status === 'on' ? 'sound' : 'mute'} />
      </button>
    </div>
  );
}

/**
 * The bar never overflows (UI rule: nothing cut off, any screen down to 800×480). Measured, not
 * guessed: from the full bar, it steps down one level at a time until everything fits.
 * 1: the loop button shows its icon only (the name is in the tooltip). 2: smaller buttons.
 * 3: no "BPM" / "SW" / "KEY" captions. 4: the position readout goes; only then the song name shrinks.
 */
const FIT_LEVELS = 4;
function fitBar(el: HTMLElement | null) {
  if (!el) return;
  let lvl = 0;
  el.dataset.fit = '';
  while (el.scrollWidth > el.clientWidth + 1 && lvl < FIT_LEVELS) {
    lvl++;
    el.dataset.fit = Array.from({ length: lvl }, (_, i) => i + 1).join(' ');
  }
}

/** Song key: a readout like Swing ("KEY C min", "KEY –" for none); click it for the root and the scale. */
function KeyField() {
  const { project } = useStudio();
  const pop = usePop();
  const k = project.key;
  const none = k.scale === 'chromatic';
  return (
    <div className="fwm-pop" ref={pop.box}>
      <button type="button" className="fwm-lcdt fwm-lcdt--bar fwm-keybtn" aria-haspopup="dialog" aria-expanded={pop.open} aria-label={`Key: ${keyLabel(k)}`}
        data-tip={`Song key: ${keyLabel(k)}`} data-tip-more="For every instrument: the Piano roll highlights it and can fold to it. Click to change" onClick={() => pop.setOpen(!pop.open)}>
        <small>KEY </small>{none ? '–' : `${NOTE_NAMES[k.root]} ${SCALES[k.scale]?.short ?? k.scale}`}
      </button>
      {pop.open && (
        <div className="fwm-popbox fwm-keypop" role="dialog" aria-label="Song key">
          <select value={k.scale} aria-label="Scale" autoFocus onChange={(e) => project.setKey({ scale: e.target.value })}>
            {Object.entries(SCALES).map(([id, s]) => <option key={id} value={id}>{s.label}</option>)}
          </select>
          <div className="fwm-keypop__roots" role="group" aria-label="Key root note">
            {NOTE_NAMES.map((n, i) => (
              <button key={n} type="button" aria-pressed={!none && k.root === i} disabled={none} onClick={() => project.setKey({ root: i })}>{n}</button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

/** Tempo readout: click it and type a number (40–240), Enter to set, Escape to cancel. */
function BpmField() {
  const { project, toast } = useStudio();
  const [draft, setDraft] = useState<string | null>(null);
  const nudge = (d: number) => project.setBpm(Math.max(40, Math.min(240, project.bpm + d)));
  if (draft == null)
    return (
      <button type="button" className="fwm-lcdt fwm-lcdt--bar fwm-bpmbtn" aria-label={`Tempo ${project.bpm} BPM, click to type`}
        data-tip="Tempo" data-tip-more="Click to type 40–240 · ↑ ↓ or the mouse wheel: 1 BPM (Shift: 10)" onClick={() => setDraft(String(project.bpm))}
        onKeyDown={(e) => {
          const d = e.key === 'ArrowUp' ? 1 : e.key === 'ArrowDown' ? -1 : 0;
          if (!d) return;
          e.preventDefault();
          nudge(d * (e.shiftKey ? 10 : 1));
        }}
        onWheel={(e) => nudge((e.deltaY < 0 ? 1 : -1) * (e.shiftKey ? 10 : 1))}>
        {project.bpm}<small> BPM</small>
      </button>
    );
  const done = (ok: boolean) => {
    const v = Math.round(Number(draft));
    if (ok && Number.isFinite(v) && v >= 40 && v <= 240) project.setBpm(v);
    else if (ok && draft.trim() && draft !== String(project.bpm)) toast('Tempo is 40 to 240 BPM');
    setDraft(null);
  };
  return (
    <input className="fwm-lcdt fwm-lcdt--bar fwm-bpmin" aria-label="Tempo in BPM" inputMode="numeric" autoFocus value={draft}
      onFocus={(e) => e.currentTarget.select()}
      onChange={(e) => setDraft(e.target.value.replace(/[^0-9]/g, '').slice(0, 3))}
      onBlur={() => done(true)}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === 'Enter') done(true);
        else if (e.key === 'Escape') setDraft(null);
      }} />
  );
}

/** Swing: a small readout in the top bar; click it for the slider. */
function SwingField() {
  const { project } = useStudio();
  const pop = usePop();
  const v = Math.round(project.swing * 100);
  return (
    <div className="fwm-pop" ref={pop.box}>
      <button type="button" className="fwm-lcdt fwm-lcdt--bar fwm-swingbtn" aria-haspopup="dialog" aria-expanded={pop.open} aria-label={`Swing ${v}%`}
        data-tip="Swing" data-tip-more="Pushes every other 16th note late, for the whole song. Click to change" onClick={() => pop.setOpen(!pop.open)}>
        <small>SW </small>{v}%
      </button>
      {pop.open && (
        <div className="fwm-popbox fwm-swingpop" role="dialog" aria-label="Swing">
          <input type="range" min={0} max={60} value={v} aria-label="Swing" autoFocus
            onChange={(e) => project.setSwing(Number(e.target.value) / 100)} />
          <span>{v}%</span>
        </div>
      )}
    </div>
  );
}

import { afterEach, describe, expect, it } from 'vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import * as Y from 'yjs';
import { deviceEntry, Project, Studio, type PresetLibrary, type SongFile, type SongLibrary, type UserPreset } from '../src';

/** The Song arrangement's + → pick one. */
function addInst(q: Pick<typeof screen, 'getByRole' | 'queryByRole'>, name: string) {
  if (!q.queryByRole('menu', { name: 'Add an instrument' })) fireEvent.click(q.getByRole('button', { name: 'Add an instrument to this TRACK' }));
  fireEvent.click(q.getByRole('menuitem', { name: `Add ${name}` }));
}

afterEach(() => {
  cleanup();
  localStorage.clear();
});

function mount(songs?: SongLibrary) {
  const doc = new Y.Doc();
  render(<Studio doc={doc} user={{ id: 'u1', name: 'Tester', color: '#4fc3ff' }} theme={{ loadFonts: false }} songs={songs} />);
  return new Project(doc, { test: true });
}

/** An in-memory song library, standing in for the host's. */
function memorySongs() {
  const files = new Map<string, SongFile>();
  let n = 0;
  const lib: SongLibrary = {
    list: async () => [...files].map(([id, f]) => ({ id, name: f.name, updated: 0 })),
    load: async (id) => structuredClone(files.get(id)!),
    save: async (f, id) => {
      const sid = id || 'song' + ++n;
      files.set(sid, structuredClone(f));
      return sid;
    },
  };
  return { lib, files };
}

describe('<Studio>', () => {
  it("one octave: the panel's keys start where the computer keyboard's A key plays, and both move together", () => {
    mount();
    addInst(screen, 'Opal');
    // the keys are shown at full size (the shell leaves them out of a small panel)
    act(() => { dispatchEvent(new CustomEvent('fwm:open-view', { detail: { view: 'device', full: true } })); });
    const dev = () => within(document.querySelector<HTMLElement>('.fwm-devwrap')!);
    const readout = () => dev().getByRole('button', { name: 'Octave up' }).parentElement!.textContent!;
    expect(readout()).toContain('C4'); // A plays C4: the keys on screen start at C4
    fireEvent.keyDown(document.body, { key: 'z' });
    expect(readout()).toContain('C3');
    fireEvent.click(dev().getByRole('button', { name: 'Octave up' }));
    fireEvent.click(dev().getByRole('button', { name: 'Octave up' }));
    expect(readout()).toContain('C5');
    fireEvent.click(screen.getByRole('button', { name: 'Menu' })); // the keyboard keys live in the ☰ menu, behind [?] Keys
    fireEvent.click(within(screen.getByRole('menu', { name: 'Menu' })).getByRole('menuitem', { name: 'Key binds' }));
    expect(within(screen.getByRole('dialog', { name: 'Key binds' })).getByText(/octave \+1/)).toBeTruthy();
  }, 20000);

  it("☰ menu: the host's items sit in one sub-menu (no row of their own), ← goes back to the menu", () => {
    const doc = new Y.Doc();
    render(<Studio doc={doc} user={{ id: 'u1', name: 'Tester', color: '#4fc3ff' }} theme={{ loadFonts: false }}
      hostMenu={{ label: 'Session', body: <span>You are Tester</span> }} />);
    expect(screen.queryByText('You are Tester')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Menu' }));
    fireEvent.click(within(screen.getByRole('menu', { name: 'Menu' })).getByRole('menuitem', { name: 'Session' }));
    expect(within(screen.getByRole('dialog', { name: 'Session' })).getByText('You are Tester')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Back to the menu' }));
    expect(screen.getByRole('menu', { name: 'Menu' })).toBeTruthy();
  });

  it('Geode: no SEND knobs on its panel (the door is the sends), the preset sits in its screen beside the dock', () => {
    mount();
    addInst(screen, 'Geode');
    const g = document.querySelector<HTMLElement>('.fwm-devwrap .fwm-geode')!;
    expect(g.querySelector('.fwm-sends')).toBeNull();
    expect(g.querySelector('.fwm-geode__screen .fwm-geode__dock .fwm-geode__preset [aria-label="Preset"]')).toBeTruthy(); // one icon, in the dock (its options zone)
  });

  it('top bar: Loop is one button that switches TRACK / SONG; people, Play alone and live keys sit in one pop-up', () => {
    mount();
    const loop = () => screen.getByRole('button', { name: /^Loop (TRACK|SONG)$/ });
    expect(loop().getAttribute('aria-label')).toBe('Loop SONG');
    fireEvent.click(loop());
    expect(loop().getAttribute('aria-label')).toBe('Loop TRACK');
    fireEvent.click(loop());
    expect(loop().getAttribute('aria-label')).toBe('Loop SONG');
    const ppl = screen.getByRole('button', { name: /^People in this session: 1/ });
    fireEvent.click(ppl);
    const pop = screen.getByRole('dialog', { name: 'People in this session' });
    expect(within(pop).getByText(/Tester \(you\)/)).toBeTruthy();
    fireEvent.click(within(pop).getByRole('button', { name: 'Alone' }));
    expect(screen.getByRole('button', { name: /People in this session: 1, playing alone/ })).toBeTruthy();
    fireEvent.keyDown(document.body, { key: 'Escape' });
    expect(screen.queryByRole('dialog', { name: 'People in this session' })).toBeNull();
  });

  it('double-click goes there at full size: a pattern → the Piano roll, an instrument → its Device; Esc or ← goes back', () => {
    mount();
    addInst(screen, 'Basalt');
    const pane = (name: string) => screen.getByRole('region', { name });
    const maxed = () => document.querySelector('.fwm-pane.is-maxed')?.getAttribute('aria-label') ?? null;
    expect(maxed()).toBeNull();
    fireEvent.doubleClick(screen.getByRole('button', { name: /^TRACK 1, Basalt: / }));
    expect(maxed()).toBe('Piano roll');
    expect(within(pane('Piano roll')).getByRole('button', { name: 'Back to Song arrangement' })).toBeTruthy();
    fireEvent.keyDown(document.body, { key: 'Escape' });
    expect(maxed()).toBeNull(); // back to the four panels
    fireEvent.doubleClick(screen.getByRole('button', { name: 'Select Basalt' }));
    expect(maxed()).toBe('Device');
    fireEvent.click(within(pane('Device')).getByRole('button', { name: 'Back to Song arrangement' }));
    expect(maxed()).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Open Basalt in the Device panel' })); // the ↗: one tap
    expect(maxed()).toBe('Device');
    // a change by hand (here: Tab, out to all four) forgets the way back
    fireEvent.pointerEnter(pane('Device'));
    fireEvent.keyDown(window, { key: 'Tab' });
    expect(maxed()).toBeNull();
    fireEvent.keyDown(window, { key: 'Tab' });
    expect(maxed()).toBe('Device');
    expect(screen.queryByRole('button', { name: /^Back to / })).toBeNull();
  });

  it('F2 on an instrument renames it (double-click now opens it)', () => {
    const p = mount();
    addInst(screen, 'Basalt');
    fireEvent.keyDown(screen.getByRole('button', { name: 'Select Basalt' }), { key: 'F2' });
    const input = within(screen.getByRole('region', { name: 'Song arrangement' })).getByRole('textbox', { name: 'Rename Basalt' });
    fireEvent.change(input, { target: { value: 'Low' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    fireEvent.blur(input);
    expect(p.track(p.trackIds()[0])!.name).toBe('Low');
  });

  it('the Library is a manual: open an instrument, turn its pages, add it from there', () => {
    const p = mount();
    fireEvent.click(screen.getByRole('button', { name: 'How Geode works' }));
    expect(screen.getByRole('tab', { name: /1\. Meet Geode/ })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Next ›' }));
    expect(screen.getByRole('heading', { name: 'Recording into her memory' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Add Geode to the song' })); // an icon (round 8)
    expect(p.tracks().map((t) => t.device)).toEqual(['geode']);
    fireEvent.click(screen.getByRole('button', { name: 'All instruments' })); // an icon (round 8)
    expect(screen.getByRole('button', { name: 'How Opal works' })).toBeTruthy();
  });

  it('adds an instrument from the library: it plays P1 in TRACK 1; remove it with undo', () => {
    const p = mount();
    addInst(screen, 'Basalt');
    expect(p.tracks().map((t) => t.name)).toEqual(['Basalt']);
    const id = p.trackIds()[0];
    expect(screen.getByRole('button', { name: 'TRACK 1, Basalt: P1' })).toBeTruthy();
    expect(p.cell(p.rows()[0].id, id)).toBe(p.patternList(id)[0].id);
    fireEvent.click(screen.getByRole('button', { name: 'Pattern options' }));
    fireEvent.click(screen.getByRole('button', { name: 'Ping-pong' }));
    expect(p.track(id)!.seq.dir).toBe('pp');
    fireEvent.click(screen.getByRole('button', { name: 'Remove Basalt' }));
    expect(p.tracks()).toHaveLength(0);
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(p.tracks()).toHaveLength(1);
  });

  it('song arrangement: + opens the list of instruments, the pick plays P1 in the selected TRACK', () => {
    const p = mount();
    addInst(screen, 'Basalt');
    fireEvent.click(screen.getByRole('button', { name: '+ Add TRACK' }));
    const r2 = p.rows()[1].id;
    expect(screen.queryByRole('menu', { name: 'Add an instrument' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Add an instrument to this TRACK' }));
    const menu = screen.getByRole('menu', { name: 'Add an instrument' });
    fireEvent.click(within(menu).getByRole('menuitem', { name: 'Add Opal' }));
    const opal = p.tracks().find((t) => t.device === 'opal')!;
    expect(p.cell(r2, opal.id)).toBe(p.patternList(opal.id)[0].id);
    expect(p.cell(p.rows()[0].id, opal.id)).toBeFalsy();
    expect(screen.queryByRole('menu', { name: 'Add an instrument' })).toBeNull();
  });

  it('⇄ under its name swaps an instrument: same track and notes; an edited sound asks to save first', async () => {
    const p = mount();
    addInst(screen, 'Basalt');
    const id = p.tracks()[0].id;
    const pat = p.patternList(id)[0].id;
    p.addNote(id, pat, { s: 0, l: 1, m: 60, v: 0.5 });
    // unedited: straight swap
    fireEvent.click(screen.getByRole('button', { name: 'Swap Basalt' }));
    expect(screen.getByRole('menuitem', { name: 'Swap for Basalt' }).hasAttribute('disabled')).toBe(true); // not itself
    fireEvent.click(screen.getByRole('menuitem', { name: 'Swap for Opal' }));
    expect(p.tracks().map((t) => [t.id, t.device, t.name])).toEqual([[id, 'opal', 'Opal']]);
    expect(p.notes(id, pat)).toHaveLength(1);
    // edited: asked; Cancel keeps it
    act(() => p.deviceStore(id, deviceEntry('opal')!.manifest!)!.setParam('cut', 0.123));
    fireEvent.click(screen.getByRole('button', { name: 'Swap Opal' }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Swap for Quartz' }));
    const ask = () => within(screen.getByRole('alertdialog', { name: 'Save the edited Opal sound?' }));
    fireEvent.click(ask().getByRole('button', { name: 'Cancel' }));
    expect(p.track(id)!.device).toBe('opal');
    // edited: save, then swap; the saved preset is there for Opal
    fireEvent.click(screen.getByRole('button', { name: 'Swap Opal' }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Swap for Quartz' }));
    fireEvent.change(ask().getByRole('textbox', { name: 'Preset name' }), { target: { value: 'Keeper' } });
    await act(async () => fireEvent.click(ask().getByRole('button', { name: 'Save, then swap' })));
    expect(p.track(id)!.device).toBe('quartz');
    expect(JSON.stringify(localStorage)).toContain('Keeper');
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(p.track(id)!.device).toBe('opal');
  });

  it('arrangement: add a TRACK, give an instrument a new pattern there, name and size it in the Piano roll', () => {
    const p = mount();
    addInst(screen, 'Basalt');
    addInst(screen, 'Basalt');
    const [a, b] = p.trackIds();
    fireEvent.click(screen.getByRole('button', { name: '+ Add TRACK' }));
    const r2 = p.rows()[1].id;
    fireEvent.click(screen.getByRole('button', { name: 'TRACK 2, Basalt: silent' }));
    const roll = screen.getByRole('region', { name: 'Piano roll' });
    expect(within(roll).getByText(/Basalt is silent in TRACK 2/)).toBeTruthy();
    fireEvent.click(within(roll).getByRole('button', { name: 'New pattern' }));
    expect(p.patternInfo(a, p.cell(r2, a))!.name).toBe('P2');
    fireEvent.click(within(roll).getByRole('button', { name: 'Pattern options' })); // name, length… fold away
    const name = within(roll).getByRole('textbox', { name: 'Rename pattern P2' });
    fireEvent.focus(name);
    fireEvent.change(name, { target: { value: 'Drop' } });
    fireEvent.blur(name);
    fireEvent.change(within(roll).getByRole('combobox', { name: 'Length presets (bars)' }), { target: { value: '2' } });
    expect(p.patternInfo(a, p.cell(r2, a))).toMatchObject({ name: 'Drop', len: 32 });
    expect(screen.getByRole('button', { name: 'TRACK 2, Basalt: Drop' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'TRACK 2, 2 bars' })).toBeTruthy();
    // the length can be typed, in bars
    const lenIn = within(roll).getByRole('textbox', { name: 'Pattern length in bars' });
    fireEvent.change(lenIn, { target: { value: '1.5' } });
    fireEvent.blur(lenIn);
    expect(screen.getByRole('button', { name: /TRACK 2, 1\.5 bars|TRACK 2, 24 steps|TRACK 2, 1 bar 8/ })).toBeTruthy();
    // − / + move by whole bars: 1.5 → 2 → 3, then back 2 → 1; never below one bar
    fireEvent.click(within(roll).getByRole('button', { name: 'One bar longer' }));
    expect(p.patternInfo(a, p.cell(r2, a))!.len).toBe(32);
    fireEvent.click(within(roll).getByRole('button', { name: 'One bar longer' }));
    expect(p.patternInfo(a, p.cell(r2, a))!.len).toBe(48);
    fireEvent.click(within(roll).getByRole('button', { name: 'One bar shorter' }));
    fireEvent.click(within(roll).getByRole('button', { name: 'One bar shorter' }));
    expect(p.patternInfo(a, p.cell(r2, a))!.len).toBe(16);
    expect((within(roll).getByRole('button', { name: 'One bar shorter' }) as HTMLButtonElement).disabled).toBe(true);
    // Basalt 2 is silent in TRACK 2 until a pattern is picked for it; patterns are per instrument.
    expect(p.cell(r2, b)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'TRACK 2, Basalt 2: silent' }));
    expect(within(roll).queryByRole('button', { name: 'Drop' })).toBeNull();
    fireEvent.click(within(roll).getByRole('button', { name: 'P1' }));
    expect(p.cell(r2, b)).toBe(p.patternList(b)[0].id);
    // Duplicate TRACK 2 → TRACK 3 plays the same patterns.
    fireEvent.click(screen.getByRole('button', { name: 'Duplicate TRACK 2' }));
    expect(p.rows()[2].cells).toEqual(p.rows()[1].cells);
  }, 20000); // slow on the Pi when every test file runs at once

  it('BPM: click and type', () => {
    const p = mount();
    fireEvent.click(screen.getByRole('button', { name: /Tempo 120 BPM/ }));
    const input = screen.getByRole('textbox', { name: 'Tempo in BPM' });
    fireEvent.change(input, { target: { value: '96' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(p.bpm).toBe(96);
    fireEvent.click(screen.getByRole('button', { name: /Tempo 96 BPM/ }));
    fireEvent.change(screen.getByRole('textbox', { name: 'Tempo in BPM' }), { target: { value: '999' } });
    fireEvent.keyDown(screen.getByRole('textbox', { name: 'Tempo in BPM' }), { key: 'Enter' });
    expect(p.bpm).toBe(96); // out of range: ignored
  });

  it('three panels never change; an instrument is chosen by its name in the Song arrangement', () => {
    mount();
    addInst(screen, 'Basalt');
    addInst(screen, 'Opal');
    const views = () => [...document.querySelectorAll('.fwm-pane')].map((x) => x.getAttribute('aria-label'));
    const device = screen.getByRole('region', { name: 'Device' });
    expect(views()).toEqual(['Song arrangement', 'Device', 'Piano roll', 'Library']);
    expect(device.querySelector('.fwm-devwrap .fwm-opal')).toBeTruthy(); // the newest one is shown
    fireEvent.click(screen.getByRole('button', { name: 'Select Basalt' }));
    expect(device.querySelector('.fwm-devwrap .fwm-opal')).toBeNull();
    for (const n of [1, 2, 3]) {
      const eye = screen.getByRole('button', { name: new RegExp(`^Panel ${n} view`) });
      expect(eye.closest('.fwm-ph')!.querySelectorAll('button')).toHaveLength(1); // only the eye: no name beside it
      fireEvent.click(eye, { detail: 1 }); // one click: nothing
      expect(screen.queryByRole('dialog')).toBeNull();
      fireEvent.click(eye, { detail: 2 }); // double-click: full size, and back
      expect(document.querySelector('.fwm-pane.is-maxed')).toBe(eye.closest('.fwm-pane'));
      fireEvent.click(eye, { detail: 2 });
      expect(document.querySelector('.fwm-pane.is-maxed')).toBeNull();
    }
    fireEvent.click(screen.getByRole('button', { name: /^Panel 4 view/ }), { detail: 1 });
    const tiles = within(screen.getByRole('dialog', { name: 'Panel 4: show' })).getAllByRole('button');
    expect(tiles.map((t) => t.textContent)).toEqual(['Library', 'Mixer', 'Effects', 'Scope']);
    for (const v of ['mixer', 'seq', 'fx', 'device', 'roll', 'scope']) act(() => { dispatchEvent(new CustomEvent('fwm:open-view', { detail: { view: v } })); });
    expect(views()).toEqual(['Song arrangement', 'Device', 'Piano roll', 'Scope']); // asked from elsewhere: still in their places
  });

  it('a layout saved when every panel could change keeps its sizes and what the last panel showed', () => {
    localStorage.setItem('fwm.layout.u1', JSON.stringify({ views: ['mixer', 'roll', 'seq', 'scope'], c1: 60, r1: 30, max: 2 }));
    mount();
    expect([...document.querySelectorAll('.fwm-pane')].map((x) => x.getAttribute('aria-label'))).toEqual(['Song arrangement', 'Device', 'Piano roll', 'Scope']);
    expect(document.querySelector<HTMLElement>('.fwm-ws')!.style.getPropertyValue('--c1')).toBe('60%');
    expect(document.querySelector('.fwm-pane.is-maxed')).toBeNull();
  });

  it('Effects: its corner chooses Master or the selected instrument', () => {
    mount();
    addInst(screen, 'Basalt');
    act(() => { dispatchEvent(new CustomEvent('fwm:open-view', { detail: { view: 'fx' } })); });
    const who = () => within(screen.getByRole('group', { name: 'Whose effects' })).getAllByRole('button').filter((x) => x.getAttribute('aria-pressed') === 'true').map((x) => x.textContent);
    expect(who()).toEqual(['Basalt']);
    fireEvent.click(screen.getByRole('button', { name: 'Effects of Master' }));
    expect(who()).toEqual(['Master']);
    fireEvent.click(screen.getByRole('button', { name: 'Select Basalt' })); // clicking its name always shows that one
    expect(who()).toEqual(['Basalt']);
  });

  it('your panel layout is private (stored per user, not in the shared doc)', () => {
    const p = mount();
    fireEvent.click(screen.getByRole('button', { name: /^Panel 4 view/ }), { detail: 1 });
    fireEvent.click(within(screen.getByRole('dialog', { name: 'Panel 4: show' })).getByRole('button', { name: 'Mixer' }));
    expect(JSON.parse(localStorage.getItem('fwm.layout.u1')!).other).toBe('mixer');
    expect(JSON.stringify(p.doc.toJSON())).not.toContain('layout');
  });

  it('rename a track from the sequencer (✎)', () => {
    const p = mount();
    addInst(screen, 'Basalt');
    const id = p.trackIds()[0];
    const seq = screen.getByRole('region', { name: 'Song arrangement' });
    fireEvent.click(within(seq).getByRole('button', { name: 'Rename Basalt' }));
    const input = within(seq).getByRole('textbox', { name: 'Rename Basalt' });
    fireEvent.change(input, { target: { value: 'Bass' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    fireEvent.blur(input);
    expect(p.track(id)!.name).toBe('Bass');
    // the arrangement says it once; the instrument draws no name plate of its own in the studio (UI rule 3, the shell)
    expect(within(screen.getByRole('region', { name: 'Device' })).queryByText(/Mono bass synth/)).toBeNull();
  });

  it('piano roll: pick a key, fold to it', () => {
    const p = mount();
    addInst(screen, 'Basalt');
    const roll = screen.getByRole('region', { name: 'Piano roll' });
    const rows = () => roll.querySelectorAll('.fwm-gr').length;
    const all = rows();
    fireEvent.click(within(roll).getByRole('button', { name: 'Piano roll settings' })); // ⚙ holds Snap, Fold, zoom, Lanes (#14)
    expect((screen.getByRole('button', { name: 'Fold to the song key' }) as HTMLButtonElement).disabled).toBe(true);
    // the top bar's KEY readout opens the scale and the 12 roots (nothing to cut off at 800×480)
    fireEvent.click(screen.getByRole('button', { name: 'Key: No key' }));
    fireEvent.change(screen.getByRole('combobox', { name: 'Scale' }), { target: { value: 'minor' } });
    fireEvent.click(within(screen.getByRole('group', { name: 'Key root note' })).getByRole('button', { name: 'D' }));
    expect(p.key).toEqual({ root: 2, scale: 'minor' });
    expect(screen.getByRole('button', { name: 'Key: D Minor' }).textContent).toBe('KEY D min');
    expect(roll.querySelectorAll('.fwm-gr.is-out').length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole('button', { name: 'Fold to the song key' })); // the ⚙ opened above is still open
    expect(rows()).toBeLessThan(all);
    expect(roll.querySelectorAll('.fwm-gr.is-out').length).toBe(0);
    // D minor has no C♯ (37 = C♯2) but has D (38).
    expect(roll.querySelector('.fwm-gr[data-m="37"]')).toBeNull();
    expect(roll.querySelector('.fwm-gr[data-m="38"]')).not.toBeNull();
  });

  it('piano roll automation: only lanes that hold something show; clear one, clear all of the instrument (asks once, undo brings it back)', () => {
    const p = mount();
    addInst(screen, 'Basalt');
    const roll = within(screen.getByRole('region', { name: 'Piano roll' }));
    const lanes = () => roll.queryAllByLabelText(/^Automation lane for/).map((el) => el.getAttribute('aria-label'));
    expect(roll.queryByLabelText('Velocity lane')).toBeNull(); // lanes start hidden: the roll gets the room
    fireEvent.click(roll.getByRole('button', { name: 'Piano roll settings' }));
    fireEvent.change(roll.getByRole('combobox', { name: 'Lanes under the Piano roll' }), { target: { value: 'vel' } });
    expect(roll.getByLabelText('Velocity lane')).toBeTruthy();
    fireEvent.change(roll.getByRole('combobox', { name: 'Lanes under the Piano roll' }), { target: { value: 'auto' } });
    expect(lanes()).toEqual([]);
    expect(roll.getByText(/No automation yet/)).toBeTruthy();
    const tr = p.trackIds()[0];
    const pat = p.patternList(tr)[0].id;
    act(() => {
      p.setAutomation(tr, pat, 'cut', 0, 0.5);
      p.setAutomation(tr, pat, 'res', 3, 0.2);
    });
    expect(lanes()).toHaveLength(2);
    // + Automate a knob opens an empty lane for it
    fireEvent.change(roll.getByRole('combobox', { name: 'Automate a knob' }), { target: { value: 'drive' } });
    expect(lanes()).toHaveLength(3);
    fireEvent.click(roll.getByRole('button', { name: /^Clear .*Cutoff.* automation$/i }));
    expect(p.automation(tr, pat, 'cut').every((v) => v == null)).toBe(true);
    expect(lanes()).toHaveLength(2);
    const all = () => roll.getByRole('button', { name: /Clear all automation|Sure\?/ });
    fireEvent.click(all());
    expect(p.automationCount(tr)).toBe(1); // asks first
    fireEvent.click(all());
    expect(p.automationCount(tr)).toBe(0);
    expect(lanes()).toEqual([]);
    fireEvent.keyDown(window, { key: 'z', ctrlKey: true }); // the studio's own undo
    expect(p.automationCount(tr)).toBeGreaterThan(0);
  });

  it('piano roll automation: every knob can have a lane, LFO target or not (Garnet has no LFO)', () => {
    mount();
    addInst(screen, 'Garnet');
    const roll = within(screen.getByRole('region', { name: 'Piano roll' }));
    fireEvent.click(roll.getByRole('button', { name: 'Piano roll settings' }));
    fireEvent.change(roll.getByRole('combobox', { name: 'Lanes under the Piano roll' }), { target: { value: 'auto' } });
    const knobs = [...roll.getByRole('combobox', { name: 'Automate a knob' }).querySelectorAll('option')].map((o) => o.getAttribute('value'));
    expect(knobs).toEqual(expect.arrayContaining(['bright', 'drive', 'wham']));
  });

  it('piano roll: Shift+drag a note leaves it and drags a copy; the automation under it comes along', () => {
    const p = mount();
    addInst(screen, 'Basalt');
    const tr = p.trackIds()[0];
    const pat = p.patternList(tr)[0].id;
    act(() => {
      for (const [id] of p.notes(tr, pat)) p.deleteNote(tr, pat, id);
      p.addNote(tr, pat, { s: 0, l: 2, m: 48, v: 0.8 });
      p.setAutomation(tr, pat, 'cut', 0, 0.3);
      p.setAutomation(tr, pat, 'cut', 1, 0.6);
      p.setAutomation(tr, pat, 'cut', 2, 0.9); // after the note: stays behind
    });
    const g = screen.getByLabelText(/^Piano roll, /);
    const L = p.patternInfo(tr, pat)!.len;
    g.getBoundingClientRect = () => ({ left: 0, top: 0, right: L * 10, bottom: 2000, width: L * 10, height: 2000, x: 0, y: 0, toJSON() {} });
    const note = g.querySelector<HTMLElement>('[data-note]')!;
    note.getBoundingClientRect = () => ({ left: 0, top: 0, right: 20, bottom: 14, width: 20, height: 14, x: 0, y: 0, toJSON() {} });
    const y = Number.parseFloat(note.style.top) + 5 || 5;
    fireEvent.pointerDown(note, { button: 0, shiftKey: true, clientX: 5, clientY: y, pointerId: 1 });
    fireEvent.pointerMove(g, { clientX: 45, clientY: y, pointerId: 1 }); // 4 steps later
    fireEvent.pointerUp(g, { clientX: 45, clientY: y, pointerId: 1 });
    expect(g.querySelectorAll('.fwm-barl').length).toBe(Math.ceil(L / 16) - 1); // a crisp line at every X.1 after the first
    const ns = p.notes(tr, pat).map(([, n]) => n.s).sort((a, b) => a - b);
    expect(ns).toEqual([0, 4]);
    const cut = p.automation(tr, pat, 'cut');
    expect(cut.slice(0, 7)).toEqual([0.3, 0.6, 0.9, null, 0.3, 0.6, null]);
  });

  it('presets: save the sound as mine, it joins the list after the factory ones, replace it, delete it; the host keeps them', async () => {
    const kept = new Map<string, UserPreset>();
    const lib: PresetLibrary = {
      list: async () => [...kept.values()],
      save: async (_d, pr) => void kept.set(pr.id, structuredClone(pr)),
      remove: async (_d, id) => void kept.delete(id),
    };
    const doc = new Y.Doc();
    render(<Studio doc={doc} user={{ id: 'u1', name: 'Tester', color: '#4fc3ff' }} theme={{ loadFonts: false }} presets={lib} />);
    const p = new Project(doc, { test: true });
    addInst(screen, 'Basalt');
    const dev = () => within(document.querySelector<HTMLElement>('.fwm-devwrap')!);
    const menu = () => { if (!document.querySelector('.fwm-devwrap [role=dialog][aria-label="Preset"]')) fireEvent.click(dev().getByRole('button', { name: 'Preset' })); }; // one icon; ‹ name › and save in its menu
    const tr = p.trackIds()[0];
    const params = () => p.deviceStore(tr, deviceEntry('basalt')!.manifest!)!.getState().params;
    act(() => p.deviceStore(tr, deviceEntry('basalt')!.manifest!)!.setParam('cut', 0.123));
    menu();
    expect(dev().getAllByText(/edited/).length).toBeGreaterThan(0);
    menu();
    fireEvent.click(dev().getByRole('button', { name: 'Save this preset' }));
    fireEvent.change(dev().getByRole('textbox', { name: 'Preset name' }), { target: { value: 'Night Bass' } });
    await act(async () => fireEvent.click(dev().getByRole('button', { name: 'Save as new' })));
    expect([...kept.values()].map((x) => x.name)).toEqual(['Night Bass']); // the host keeps it
    menu();
    expect(dev().getByText('★ Night Bass')).toBeTruthy();
    // step away to a factory preset and back with ‹ (mine come after the factory ones)
    menu();
    fireEvent.click(dev().getByRole('button', { name: 'Next preset' }));
    expect(dev().queryByText('★ Night Bass')).toBeNull();
    expect(params().cut).not.toBeCloseTo(0.123);
    menu();
    fireEvent.click(dev().getByRole('button', { name: 'Previous preset' }));
    menu();
    expect(dev().getByText('★ Night Bass')).toBeTruthy();
    expect(params().cut).toBeCloseTo(0.123);
    // change it and replace it
    act(() => p.deviceStore(tr, deviceEntry('basalt')!.manifest!)!.setParam('cut', 0.5));
    menu();
    fireEvent.click(dev().getByRole('button', { name: 'Save this preset' }));
    await act(async () => fireEvent.click(dev().getByRole('button', { name: 'Replace “Night Bass”' })));
    expect(kept.size).toBe(1);
    expect([...kept.values()][0].params.cut).toBeCloseTo(0.5);
    // delete it
    menu();
    fireEvent.click(dev().getByRole('button', { name: 'Save this preset' }));
    await act(async () => fireEvent.click(dev().getByRole('button', { name: 'Delete Night Bass' })));
    expect(kept.size).toBe(0);
  });

  it('presets without a host library are kept in this browser', async () => {
    mount();
    addInst(screen, 'Opal');
    const dev = () => within(document.querySelector<HTMLElement>('.fwm-devwrap')!);
    const menu = () => { if (!document.querySelector('.fwm-devwrap [role=dialog][aria-label="Preset"]')) fireEvent.click(dev().getByRole('button', { name: 'Preset' })); }; // one icon; ‹ name › and save in its menu
    menu();
    fireEvent.click(dev().getByRole('button', { name: 'Save this sound' }));
    expect(dev().getByText(/Kept in this browser/)).toBeTruthy();
    fireEvent.change(dev().getByRole('textbox', { name: 'Preset name' }), { target: { value: 'Pad of mine' } });
    await act(async () => fireEvent.click(dev().getByRole('button', { name: 'Save as new' })));
    expect(JSON.parse(localStorage.getItem('fwm.presets.u1.opal')!)[0].name).toBe('Pad of mine');
  });

  it('song arrangement: double-click opens a pattern (an empty cell gets a new one), right-click or ✕ empties it', () => {
    const p = mount();
    addInst(screen, 'Basalt');
    const tr = p.trackIds()[0];
    const r1 = p.rows()[0].id;
    const cell = () => screen.getByRole('button', { name: new RegExp(`^TRACK 1, Basalt`) });
    const first = p.cell(r1, tr)!;
    fireEvent.contextMenu(cell());
    expect(p.cell(r1, tr)).toBeNull(); // right-click empties it (the pattern stays with Basalt)
    expect(p.patternList(tr).some((x) => x.id === first)).toBe(true);
    const n = p.patternList(tr).length;
    fireEvent.doubleClick(cell());
    expect(p.patternList(tr).length).toBe(n + 1); // an empty cell: a new pattern, in the Piano roll
    const made = p.cell(r1, tr)!;
    expect(made).toBeTruthy();
    // the Piano roll shows it: its name on the Pattern button (the picks are inside that menu)
    expect(within(screen.getByRole('region', { name: 'Piano roll' })).getByRole('button', { name: 'Pattern options' }).textContent).toContain(p.patternInfo(tr, made)!.name);
    fireEvent.click(screen.getByRole('button', { name: /^Empty TRACK 1, Basalt/ }));
    expect(p.cell(r1, tr)).toBeNull(); // the ✕ on hover
  });

  it('songs: save, new from INIT (asks first when not saved), open a saved song, undo', async () => {
    const { lib, files } = memorySongs();
    const p = mount(lib);
    addInst(screen, 'Basalt');
    const id = p.trackIds()[0];
    act(() => { p.addNote(id, p.patternList(id)[0].id, { s: 0, l: 1, m: 36, v: 1 }); });
    const songBtn = () => screen.getByRole('button', { name: /^Song/ });
    expect(songBtn().textContent).toContain('not saved');
    // Name it, save it.
    fireEvent.click(songBtn());
    const name = screen.getByRole('textbox', { name: 'Song name' });
    fireEvent.focus(name);
    fireEvent.change(name, { target: { value: 'Night Drive' } });
    fireEvent.blur(name);
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Save' })); });
    expect([...files.values()].map((f) => f.name)).toEqual(['Night Drive']);
    expect(songBtn().textContent).not.toContain('not saved');
    // Change something, then INIT: it asks first.
    act(() => { p.setBpm(99); });
    expect(songBtn().textContent).toContain('not saved');
    if (!screen.queryByRole('dialog', { name: 'Song' })) fireEvent.click(songBtn());
    fireEvent.click(screen.getByRole('button', { name: /New song from INIT/ }));
    expect(screen.getByRole('alertdialog', { name: 'Replace the song?' })).toBeTruthy();
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'New song' })); });
    expect([p.songName, p.bpm, p.tracks().length, p.notes(p.trackIds()[0], p.patternList(p.trackIds()[0])[0].id).length]).toEqual(['Untitled', 120, 1, 0]);
    // Open the saved song (INIT is not modified, so no question).
    fireEvent.click(songBtn());
    await act(async () => {});
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Open Night Drive' })); });
    expect([p.songName, p.bpm, p.unsaved]).toEqual(['Night Drive', 120, false]);
    expect(p.notes(id, p.patternList(id)[0].id)).toHaveLength(1);
    // The toast takes you back to the INIT song (undo).
    fireEvent.click(screen.getByRole('button', { name: 'Back to "Untitled"' }));
    expect(p.songName).toBe('Untitled');
  });

  it('Flint: add it, hit pads, change a pad drum and character, switch kits ("edited" when changed)', () => {
    const p = mount();
    addInst(screen, 'Flint');
    const id = p.trackIds()[0];
    const dev = screen.getByRole('region', { name: 'Device' });
    const store = () => p.deviceStore(id, deviceEntry('flint')!.manifest!)!;
    fireEvent.pointerDown(within(dev).getByRole('button', { name: /^Pad 4: Closed hat, Analog/ }), { button: 0 });
    expect(within(dev).getByText('Pad 4 sound')).toBeTruthy();
    fireEvent.click(within(dev).getByRole('button', { name: 'Noise' }));
    fireEvent.click(within(dev).getByRole('button', { name: 'Kick' }));
    expect(store().getState().params).toMatchObject({ 'p4.type': 0, 'p4.model': 2 });
    expect(within(dev).getByRole('button', { name: /^Pad 4: Kick, Noise/ })).toBeTruthy();
    fireEvent.click(within(dev).getByRole('button', { name: 'Preset' })); // one icon; ‹ kit › in its menu
    expect(dev.querySelector('.fwm-flint__edited')).not.toBeNull();
    fireEvent.click(within(dev).getByRole('button', { name: 'Next kit' }));
    expect(within(dev).getByText(/02 Chrome/)).toBeTruthy();
    expect(dev.querySelector('.fwm-flint__edited')).toBeNull();
    expect(store().getState().params['p1.model']).toBe(1); // Chrome = all Digital
  });

  it('Flint: each pad has its own EQ, Filter, Crunch and Bit; a kit resets them; no step pads on the face', () => {
    const p = mount();
    addInst(screen, 'Flint');
    const id = p.trackIds()[0];
    const dev = screen.getByRole('region', { name: 'Device' });
    const store = () => p.deviceStore(id, deviceEntry('flint')!.manifest!)!;
    expect(dev.querySelector('.fwm-flint__step')).toBeNull();
    fireEvent.pointerDown(within(dev).getByRole('button', { name: /^Pad 2: / }), { button: 0 });
    for (const k of ['EQ', 'Filter', 'Crunch', 'Bit']) expect(within(dev).getByRole('slider', { name: k })).toBeTruthy();
    const filter = within(dev).getByRole('slider', { name: 'Filter' });
    expect(filter.getAttribute('aria-valuetext')).toBe('Off');
    act(() => store().setParam('p2.filter', 0.2));
    expect(within(dev).getByRole('slider', { name: 'Filter' }).getAttribute('aria-valuetext')).toMatch(/^LP \d+$/);
    act(() => store().setParam('p2.filter', 0.9));
    expect(within(dev).getByRole('slider', { name: 'Filter' }).getAttribute('aria-valuetext')).toMatch(/^HP \d+$/);
    fireEvent.keyDown(within(dev).getByRole('slider', { name: 'Crunch' }), { key: 'ArrowUp' });
    expect(store().getState().params['p2.crunch']).toBeGreaterThan(0);
    expect(store().getState().params['p1.crunch']).toBe(0); // only the selected pad
    fireEvent.click(within(dev).getByRole('button', { name: 'Preset' }));
    expect(dev.querySelector('.fwm-flint__edited')).not.toBeNull();
    fireEvent.click(within(dev).getByRole('button', { name: 'Next kit' }));
    expect(store().getState().params).toMatchObject({ 'p2.crunch': 0, 'p2.filter': 0.5, 'p2.tilt': 0.5, 'p2.bit': 0 });
  });

  it('Flint drum grid: draw, accent, roll, row length, mute and solo', () => {
    const p = mount();
    addInst(screen, 'Flint');
    const id = p.trackIds()[0];
    const pat = () => p.cell(p.rows()[0].id, id)!;
    const roll = screen.getByRole('region', { name: 'Piano roll' });
    const step = (pad: number, n: number) => within(roll).getByRole('button', { name: new RegExp(`^Pad ${pad} step ${n}(,|$)`) });
    fireEvent.click(step(1, 1));
    fireEvent.click(step(1, 5));
    expect(p.notes(id, pat()).map(([, n]) => [n.m, n.s])).toEqual([[36, 0], [36, 4]]);
    fireEvent.click(within(roll).getByRole('button', { name: 'Accent' }));
    fireEvent.click(step(1, 5));
    fireEvent.click(within(roll).getByRole('button', { name: 'Roll' }));
    fireEvent.click(step(2, 9)); // new note with a ×2 roll
    fireEvent.click(step(2, 9)); // ×3
    const n = Object.fromEntries(p.notes(id, pat()).map(([, x]) => [`${x.m}@${x.s}`, x]));
    expect(n['36@4'].a).toBe(1);
    expect(n['37@8'].r).toBe(3);
    expect(step(2, 9).getAttribute('aria-label')).toContain('roll ×3');
    // Row length: pad 8 to 17 steps makes the pattern 17 steps; the other rows stay at 16.
    fireEvent.click(within(roll).getByRole('button', { name: 'Pad 8 row longer' }));
    expect(p.rowLens(id, pat())).toEqual([16, 16, 16, 16, 16, 16, 16, 17]);
    expect(p.patternInfo(id, pat())!.len).toBe(17);
    fireEvent.click(within(roll).getByRole('button', { name: 'Pad 3 row shorter' }));
    expect(p.rowLens(id, pat())[2]).toBe(15);
    // Mute pad 1, solo pad 2: shared settings on the instrument.
    fireEvent.click(within(roll).getByRole('button', { name: 'Mute pad 1' }));
    fireEvent.click(within(roll).getByRole('button', { name: 'Solo pad 2' }));
    expect(p.track(id)!.seq).toMatchObject({ pmute: 1, psolo: 2 });
  });

  it('Flint drum grid has the Piano roll\'s tools: Pattern menu (length for every row, double length per row), ⚙ zoom and lanes, automation', () => {
    const p = mount();
    addInst(screen, 'Flint');
    const id = p.trackIds()[0];
    const pat = () => p.cell(p.rows()[0].id, id)!;
    const roll = within(screen.getByRole('region', { name: 'Piano roll' }));
    expect(roll.queryByRole('textbox', { name: /^Rename pattern/ })).toBeNull(); // the name is in the Pattern menu, like the roll
    fireEvent.click(roll.getByRole('button', { name: 'Pattern options' }));
    roll.getByRole('textbox', { name: /^Rename pattern/ });
    roll.getByRole('group', { name: /direction$/ });
    roll.getByRole('group', { name: /rate$/ });
    // Rows of their own length; Double length doubles each row on its own (hits copied one row-length later).
    fireEvent.click(roll.getByRole('button', { name: 'Pad 1 step 1' }));
    fireEvent.click(roll.getByRole('button', { name: 'Pad 2 row shorter' }));
    fireEvent.click(roll.getByRole('button', { name: /^Pad 2 step 3(,|$)/ }));
    fireEvent.click(roll.getByRole('button', { name: 'Double length' }));
    expect(p.rowLens(id, pat()).slice(0, 2)).toEqual([32, 30]);
    expect(p.notes(id, pat()).map(([, n]) => `${n.m}@${n.s}`).sort()).toEqual(['36@0', '36@16', '37@17', '37@2']);
    // Length: every row the same again.
    fireEvent.change(roll.getByRole('textbox', { name: 'Pattern length in bars' }), { target: { value: '1' } });
    fireEvent.blur(roll.getByRole('textbox', { name: 'Pattern length in bars' }));
    expect(p.rowLens(id, pat())).toEqual(Array(8).fill(16));
    fireEvent.click(roll.getByRole('button', { name: 'Clear pattern' }));
    expect(p.notes(id, pat())).toEqual([]);
    // ⚙: zoom and lanes, no Snap or Fold (steps, no pitches).
    fireEvent.click(roll.getByRole('button', { name: 'Piano roll settings' }));
    expect(roll.queryByRole('combobox', { name: 'Snap when editing' })).toBeNull();
    roll.getByRole('group', { name: 'Zoom the Piano roll' });
    expect(roll.queryByLabelText(/^Velocity of pad/)).toBeNull(); // lanes start hidden, like the roll
    fireEvent.change(roll.getByRole('combobox', { name: 'Lanes under the Piano roll' }), { target: { value: 'vel' } });
    roll.getByLabelText(/^Velocity of pad 1/);
    fireEvent.change(roll.getByRole('combobox', { name: 'Lanes under the Piano roll' }), { target: { value: 'auto' } });
    fireEvent.change(roll.getByRole('combobox', { name: 'Automate a knob' }), { target: { value: 'p1.tune' } });
    const lane = roll.getByLabelText('Automation lane for Tune');
    lane.getBoundingClientRect = () => ({ left: 0, top: 0, width: 166, height: 66, right: 166, bottom: 66, x: 0, y: 0, toJSON() {} });
    fireEvent.pointerDown(lane, { clientX: 5, clientY: 10, buttons: 1, pointerId: 1 });
    expect(p.automation(id, pat(), 'p1.tune')[0]).toBeGreaterThan(0.5);
    roll.getByRole('button', { name: 'Clear Pad 1 Tune automation' });
  });

  it('choosing an instrument is per person: it never changes what another person has selected', () => {
    // Two people on one shared song (two Y.Docs kept in sync), each with their own studio.
    const a = new Y.Doc();
    const b = new Y.Doc();
    a.on('update', (u: Uint8Array, o: unknown) => o !== 'remote' && Y.applyUpdate(b, u, 'remote'));
    b.on('update', (u: Uint8Array, o: unknown) => o !== 'remote' && Y.applyUpdate(a, u, 'remote'));
    const ra = render(<Studio doc={a} user={{ id: 'ann', name: 'Ann', color: '#f80' }} theme={{ loadFonts: false }} />);
    const rb = render(<Studio doc={b} user={{ id: 'bob', name: 'Bob', color: '#08f' }} theme={{ loadFonts: false }} />);
    const A = within(ra.container);
    const B = within(rb.container);
    addInst(A, 'Basalt');
    addInst(A, 'Flint');
    const shown = (W: typeof A) => W.getByRole('button', { name: /^Select /, pressed: true }).getAttribute('aria-label');
    // Bob picks Basalt; Ann then clicks Flint in her sequencer.
    fireEvent.click(B.getByRole('button', { name: 'Select Basalt' }));
    fireEvent.click(A.getByRole('button', { name: 'Select Flint' }));
    expect(shown(A)).toMatch(/Flint|Drums/); // Ann's own panels follow her click
    expect(shown(B)).toBe('Select Basalt'); // Bob's stay where he left them
    expect(B.getByRole('region', { name: 'Device' }).querySelector('[data-device="basalt"]')).toBeTruthy(); // Basalt's face
  });
  it('Tab zooms: the panel under the mouse goes full size, Tab shows all panels, Tab goes back into the same one', () => {
    mount();
    const pane = (n: string) => screen.getByRole('region', { name: n });
    const ws = () => pane('Device').parentElement!;
    const tab = (shift = false) => fireEvent.keyDown(window, { key: 'Tab', shiftKey: shift });
    tab();
    expect(ws().classList.contains('is-max')).toBe(false); // mouse not over the panels: Tab is left alone
    fireEvent.pointerEnter(pane('Device'));
    tab();
    expect(pane('Device').classList.contains('is-maxed')).toBe(true);
    tab();
    expect(ws().classList.contains('is-max')).toBe(false); // zoomed out: all four
    fireEvent.pointerMove(pane('Piano roll')); // the mouse wandered, Tab still goes back where you were
    tab();
    expect(pane('Device').classList.contains('is-maxed')).toBe(true);
    tab(true);
    expect(pane('Device').classList.contains('is-maxed')).toBe(true); // Shift+Tab is focus, as usual
  });
});


import { LIBRARY, deviceEntry } from '@fwm/studio';
// In-page end-to-end test for two tabs (no browser automation needed). Results are POSTed to ./log.
//   tab A: ?e2e=a&room=R   plays, turns Cutoff, adds a note, plays a key
//   tab B: ?e2e=b&room=R   checks it sees and hears all of that, and that its undo is its own
import basaltManifest from '@fwm/engine/devices/basalt.json';
import flintManifest from '@fwm/engine/devices/flint.json';
import opalManifest from '@fwm/engine/devices/opal.json';
import type { DeviceManifest, Engine } from '@fwm/engine';
import { Project } from '@fwm/studio';
import { sidePipe } from './tabSync';
import type * as Y from 'yjs';
import type { Awareness } from 'y-protocols/awareness';

const m = basaltManifest as DeviceManifest;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** Two tabs "play together" when their positions differ by less than this. The engine reports its position once per
 *  audio block (≈3–5 ms), so 5 ms was inside the measurement's own grain: on the Pi it read 2–7 ms run to run. 10 ms is
 *  still far below what anyone hears (a 16th at 120 BPM is 125 ms). */
const TOGETHER_MS = 10;
async function until(what: string, fn: () => boolean, ms = 8000) {
  const t0 = performance.now();
  while (!fn()) {
    if (performance.now() - t0 > ms) throw new Error('timeout: ' + what);
    await sleep(50);
  }
}
const $ = <T extends Element = HTMLElement>(sel: string) => document.querySelector<T>(sel);
const VIEW_NAMES = { seq: 'Song arrangement', roll: 'Piano roll', device: 'Device', mixer: 'Mixer', fx: 'Effects', scope: 'Scope', library: 'Library' } as const;
type ViewKey = keyof typeof VIEW_NAMES;
/** What panel n (1-4) shows, from its 👁 button. */
const viewOf = (n: number): ViewKey => {
  const name = $(`[aria-label^="Panel ${n} view: "]`)!.getAttribute('aria-label')!.replace(/^Panel \d view: /, '');
  return (Object.keys(VIEW_NAMES) as ViewKey[]).find((k) => VIEW_NAMES[k] === name)!;
};
/** The bottom right panel shows `v`: its 👁 → the tile (the other three never change). */
async function setView(v: 'library' | 'mixer' | 'fx' | 'scope') {
  if (viewOf(4) === v) return;
  ($('[aria-label^="Panel 4 view: "]') as HTMLButtonElement).click();
  await sleep(30);
  ($(`[role=dialog][aria-label="Panel 4: show"] button[aria-label="${VIEW_NAMES[v]}"]`) as HTMLButtonElement).click();
  await sleep(30);
}
/** The Song arrangement's + → pick one. */
async function addInst(name: string) {
  await until('the arrangement\'s +', () => !!$('.fwm-addi'), 4000);
  if (!$('.fwm-addmenu')) ($('.fwm-addi') as HTMLButtonElement).click();
  await until(`menu item ${name}`, () => !!$(`[role="menuitem"][aria-label="Add ${name}"]`), 2000);
  ($(`[role="menuitem"][aria-label="Add ${name}"]`) as HTMLButtonElement).click();
  await sleep(50);
}
/** A button by the start of its text, or of its aria-label (the top bar's icon buttons have no text). */
const btn = (text: string) =>
  [...document.querySelectorAll('button')].find((b) => b.textContent?.trim().startsWith(text) || b.getAttribute('aria-label')?.startsWith(text));
/** Loop TRACK / SONG is one button that switches: press it until it says the one we want. */
const loopTo = (m: 'track' | 'song') => {
  const b = document.querySelector<HTMLButtonElement>('[data-loop]')!;
  if (b.dataset.loop !== m) b.click();
};
/** The people pop-up (Play alone, live keys, each person's connection): open it if it is closed. */
const peopleOpen = async () => {
  if (!document.querySelector('[role=dialog][aria-label="People in this session"]')) btn('People in this session')!.click();
  await sleep(60); // React draws the pop-up just after the click
};
/** An item of the ☰ menu. */
const menuItem = async (text: string) => {
  btn('Menu')!.click();
  await sleep(60);
  btn(text)!.click();
};

export async function runE2E(role: string, s: { doc: Y.Doc; awareness: Awareness }, engineRef: { current: Engine | null }) {
  const out: string[] = [];
  const ok = (cond: boolean, label: string) => out.push(`${cond ? 'PASS' : 'FAIL'} ${role}: ${label}`);
  const p = new Project(s.doc, { e2e: role });
  if (role === 'multi') return runMulti(p, engineRef, ok, out);
  if (role === 'switch') return runSwitch(p, engineRef, ok, out);
  if (role === 'roll') return runRoll(p, engineRef, ok, out);
  if (role === 'song') return runSong(p, engineRef, ok, out);
  if (role === 'songs') return runSongs(p, engineRef, ok, out);
  if (role === 'flint') return runFlint(p, engineRef, ok, out);
  if (role === 'drums') return runDrums(p, engineRef, ok, out);
  if (role === 'mixer') return runMixer(p, engineRef, ok, out);
  if (role === 'fx') return runFx(p, engineRef, ok, out);
  if (role === 'scope') return runScope(p, engineRef, ok, out);
  if (role === 'garnet') return runGarnet(p, engineRef, ok, out);
  if (role === 'opal') return runOpal(p, engineRef, ok, out);
  if (role === 'quartz') return runQuartz(p, engineRef, ok, out);
  if (role === 'swap') return runSwap(p, engineRef, ok, out);
  if (role === 'ga' || role === 'gb') return runGeode(role, p, s.doc, engineRef, ok, out);
  if (role === 'gp') return runGeodeKeep(p, engineRef, ok, out);
  if (role === 'gobj') return runGeodeObjects(p, engineRef, ok, out);
  if (role === 'vabeer') return runVaBeer(p, engineRef, ok, out);
  if (role === 'snap') return runSnap(p, engineRef, ok, out);
  if (role === 'vitriol') return runVitriol(p, engineRef, ok, out);
  if (role === 'agate') return runAgate(p, engineRef, ok, out);
  if (role === 'manual') return runManual(ok, out);
  if (role === 'check') return runCheck(ok, out);
  if (role === 'look') return runLook(s.doc, ok, out);
  if (role === 'arrange') return runArrange(p, ok, out);
  if (role === 'ta' || role === 'tb') return runTogether(role, p, s.awareness, engineRef, ok, out);
  try {
    await until('a peer', () => s.awareness.getStates().size >= 2, 10000);
    if (role === 'a') {
      if (!p.trackIds().length) {
        const id = p.addTrack(m, undefined, 0);
        for (const st of [0, 4, 8, 12]) p.addNote(id, p.patternList(id)[0].id, { s: st, l: 1, m: 36, v: 0.9 });
      }
      const id = p.trackIds()[0];
      btn('Sound')!.click();
      await until('engine', () => !!engineRef.current?.last);
      btn('Play')!.click();
      const steps = new Set<number>();
      let peak = 0;
      const t0 = performance.now();
      while (performance.now() - t0 < 2000) {
        const last = engineRef.current!.last!;
        Object.values(last.devices).forEach((d) => d.step >= 0 && steps.add(d.step));
        peak = Math.max(peak, ...Array.from(last.scope).map(Math.abs));
        await sleep(30);
      }
      ok(engineRef.current!.last!.transport.playing, 'transport plays');
      ok(steps.size >= 8, `sequencer advances (${steps.size} distinct steps in 2 s at 120 BPM)`);
      ok(peak > 0.02, `pattern makes sound (peak ${peak.toFixed(3)})`);
      btn('Stop')!.click();
      // Shared edits + presence for B to observe.
      p.deviceStore(id, m)!.setParam('cut', 0.91);
      p.addNote(id, p.patternList(id)[0].id, { s: 5.5, l: 0.5, m: 43, v: 0.7 });
      const knob = $('[role=slider][aria-label="Cutoff"]')!;
      knob.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, clientY: 100, pointerId: 1 }));
      // Live key: hold "a" (plays on B's copy of Basalt too).
      document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'a', bubbles: true }));
      await sleep(3000);
      document.body.dispatchEvent(new KeyboardEvent('keyup', { key: 'a', bubbles: true }));
      knob.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, pointerId: 1 }));
    } else {
      btn('Sound')!.click();
      await until('track from A', () => p.trackIds().length > 0);
      const id = p.trackIds()[0];
      // B watches at full size: the shell shows the panel's keys (lit by A's held keys) only there
      await sleep(300);
      dispatchEvent(new CustomEvent('fwm:open-view', { detail: { view: 'device', full: true } }));

      const store = () => p.deviceStore(id, m)!;
      await until('A turned Cutoff', () => store().getState().params.cut === 0.91);
      ok(true, 'sees Cutoff turned by A (0.91)');
      await until("A's note", () => p.notes(id, p.patternList(id)[0].id).some(([, n]) => n.m === 43 && n.s === 5.5));
      ok(true, "sees A's new note with micro-timing (s = 5.5)");
      await until('peer ring on Cutoff', () => !!$('.fwm-knob.is-peer'));
      ok(!!$('.fwm-knob.is-peer .fwm-knob__tag'), `sees A's presence on the Cutoff knob ("${$('.fwm-knob__tag')?.textContent}")`);
      await until("A's held key", () => !!$('.fwm-keys__w.is-peer, .fwm-keys__b.is-peer'));
      ok(true, "sees the key A is holding, in A's colour");
      await sleep(300);
      const peak = Math.max(...Array.from(engineRef.current?.last?.scope ?? [0]).map(Math.abs));
      ok(peak > 0.02, `hears A's key on its own Basalt (peak ${peak.toFixed(3)}, B played nothing itself)`);
      // My own edit, then undo: only mine is undone.
      const reso = $('[role=slider][aria-label="Reso"]')!;
      const before = store().getState().params.res;
      reso.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true }));
      await until('my Reso change', () => store().getState().params.res !== before);
      await sleep(500);
      btn('↶') ? (btn('↶') as HTMLButtonElement).click() : ($('[aria-label="Undo (your changes)"]') as HTMLButtonElement).click();
      await until('undo', () => store().getState().params.res === before);
      ok(store().getState().params.cut === 0.91, "undo reverted my Reso change and kept A's Cutoff");
    }
  } catch (e) {
    out.push(`FAIL ${role}: ${String(e)}`);
  }
  await fetch('./log', { method: 'POST', body: out.join('\n') }).catch(() => {});
}

/** One tab: a track plays, then more devices are added the way a user does (Library → Add). */
async function runMulti(p: Project, engineRef: { current: Engine | null }, ok: (c: boolean, l: string) => void, out: string[]) {
  const errs: string[] = [];
  window.addEventListener('error', (e) => errs.push(String(e.message)));
  window.addEventListener('unhandledrejection', (e) => errs.push(String(e.reason)));
  // Max amp envelope per slot and master peak over a window.
  const watch = async (ms: number) => {
    const env: Record<string, number> = {};
    let peak = 0;
    const t0 = performance.now();
    while (performance.now() - t0 < ms) {
      const last = engineRef.current!.last!;
      for (const [slot, d] of Object.entries(last.devices)) env[slot] = Math.max(env[slot] ?? 0, d.mods[1]);
      peak = Math.max(peak, ...Array.from(last.scope).map(Math.abs));
      await sleep(25);
    }
    return { env, peak };
  };
  const fmt = (w: { env: Record<string, number>; peak: number }) =>
    Object.entries(w.env).map(([k, v]) => `slot${k}=${v.toFixed(2)}`).join(' ') + ` peak=${w.peak.toFixed(3)}`;
  try {
    await sleep(300);
    const a = p.addTrack(m, undefined, 0);
    for (const st of [0, 4, 8, 12]) p.addNote(a, p.patternList(a)[0].id, { s: st, l: 1, m: 36, v: 0.9 });
    btn('Sound')!.click();
    await until('engine', () => !!engineRef.current?.last);
    btn('Play')!.click();
    let w = await watch(1500);
    ok(Object.values(w.env).some((v) => v > 0.1), `one track plays (${fmt(w)})`);
    // Add a second Basalt from the Library, while playing.
    await addInst('Basalt');
    await sleep(200);
    w = await watch(1500);
    const vals = () => Object.values(w.env);
    ok(Object.keys(w.env).length === 2, `engine has two devices (${Object.keys(w.env).join(',')})`);
    ok(vals()[0] > 0.1, `track 1 still plays after adding track 2 (${fmt(w)})`);
    const b = p.trackIds()[1];
    for (const st of [2, 6, 10, 14]) p.addNote(b, p.patternList(b)[0].id, { s: st, l: 1, m: 48, v: 0.9 });
    w = await watch(1500);
    ok(vals().length === 2 && vals().every((v) => v > 0.1), `both tracks play their patterns (${fmt(w)})`);
    btn('Stop')!.click();
    await sleep(400);
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'a', bubbles: true }));
    w = await watch(500);
    document.body.dispatchEvent(new KeyboardEvent('keyup', { key: 'a', bubbles: true }));
    ok(w.peak > 0.02, `computer key plays the new track (${fmt(w)})`);
    // Third copy and a removal.
    await addInst('Basalt');
    await sleep(200);
    p.removeTrack(p.trackIds()[0]);
    btn('Play')!.click();
    w = await watch(1500);
    ok(vals().some((v) => v > 0.1), `after removing track 1, track 2 still plays (${fmt(w)})`);
    btn('Stop')!.click();
  } catch (e) {
    out.push(`FAIL multi: ${String(e)}`);
  }
  ok(errs.length === 0, `no page errors (${errs.join(' | ')})`);
  await fetch('./log', { method: 'POST', body: out.join('\n') }).catch(() => {});
}

/** One tab: switch tracks in the main sequencer many times, stopped, playing, with keys held. */
async function runSwitch(p: Project, engineRef: { current: Engine | null }, ok: (c: boolean, l: string) => void, out: string[]) {
  const errs: string[] = [];
  window.addEventListener('error', (e) => errs.push('error: ' + String(e.message)));
  window.addEventListener('unhandledrejection', (e) => errs.push('rejection: ' + String(e.reason)));
  const ce = console.error.bind(console);
  console.error = (...a: unknown[]) => { errs.push('console: ' + a.map(String).join(' ').slice(0, 300)); ce(...a); };
  const sel = (name: string) => ($(`[aria-label="Select ${name}"]`) as HTMLButtonElement | null);
  const alive = () => document.querySelectorAll('.fwm-pane').length === 4 && !!$('.fwm-seq, .fwm-sq');
  try {
    await sleep(300);
    for (let i = 0; i < 3; i++) {
      const id = p.addTrack(m, undefined, 0);
      for (const st of [0, 4, 8, 12]) p.addNote(id, p.patternList(id)[0].id, { s: st + i, l: 1, m: 36 + i * 7, v: 0.9 });
    }
    await sleep(200);
    const names = p.tracks().map((t) => t.name);
    const cycle = async (label: string, n: number, delay: number) => {
      for (let k = 0; k < n; k++) {
        const name = names[k % names.length];
        const b = sel(name);
        if (!b) { errs.push(`${label}: no select button for ${name}`); return; }
        b.click();
        await sleep(delay);
        if (!alive()) { errs.push(`${label}: UI gone after selecting ${name} (step ${k})`); return; }
      }
    };
    await cycle('stopped, no sound', 12, 40);
    ok(alive() && errs.length === 0, `switch while stopped, no sound (${errs.join(' | ')})`);
    btn('Sound')!.click();
    await until('engine', () => !!engineRef.current?.last);
    await cycle('sound on', 12, 40);
    ok(alive() && errs.length === 0, `switch with sound on (${errs.join(' | ')})`);
    btn('Play')!.click();
    await cycle('playing', 30, 25);
    ok(alive() && errs.length === 0, `switch fast while playing (${errs.join(' | ')})`);
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'a', bubbles: true }));
    await cycle('key held', 6, 60);
    document.body.dispatchEvent(new KeyboardEvent('keyup', { key: 'a', bubbles: true }));
    ok(alive() && errs.length === 0, `switch while holding a key (${errs.join(' | ')})`);
    btn('Record')!.click();
    await cycle('recording', 10, 50);
    btn('Record')!.click();
    ok(alive() && errs.length === 0, `switch while recording (${errs.join(' | ')})`);
    // Switch on the piano-roll/device tabs too, and on a second TRACK.
    btn('+ Add TRACK')?.click();
    for (let k = 0; k < 6; k++) {
      const heads = [...document.querySelectorAll<HTMLButtonElement>('.fwm-ithumb')];
      if (k >= heads.length) break;
      heads[k].click();
      await sleep(40);
    }
    ok(alive() && errs.length === 0, `switch by the names, on TRACK 2 (${errs.join(' | ')})`);
    const env: Record<string, number> = {};
    const t0 = performance.now();
    while (performance.now() - t0 < 1500) {
      for (const [k, d] of Object.entries(engineRef.current!.last!.devices)) env[k] = Math.max(env[k] ?? 0, d.mods[1]);
      await sleep(25);
    }
    ok(Object.keys(env).length === 3, `engine still has 3 devices (${JSON.stringify(env)})`);
    btn('Stop')?.click();
    ok(!!$('[role=slider][aria-label="Cutoff"]'), 'device panel still shows Basalt');
    // Hold a key on track 1, switch to track 2, release: track 1 must not keep droning.
    sel(names[0])!.click();
    await sleep(100);
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'a', bubbles: true }));
    await sleep(300);
    sel(names[1])!.click();
    await sleep(100);
    document.body.dispatchEvent(new KeyboardEvent('keyup', { key: 'a', bubbles: true }));
    await sleep(1500);
    const env0 = engineRef.current!.last!.devices[0].mods[1];
    ok(env0 < 0.05, `no stuck note on the track you left (amp env ${env0.toFixed(3)})`);
    // Space with a step button focused: plays, and does not toggle the step.
    const stepBtn = $(`[aria-label="Mute ${names[1]}"]`) as HTMLButtonElement;
    const before = p.track(p.trackIds()[1])!.seq.mute;
    stepBtn.focus();
    stepBtn.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', code: 'Space', bubbles: true, cancelable: true }));
    const up = new KeyboardEvent('keyup', { key: ' ', code: 'Space', bubbles: true, cancelable: true });
    stepBtn.dispatchEvent(up);
    await until('Space plays', () => !!engineRef.current?.last?.transport.playing, 2000);
    ok(true, 'Space plays while a step button has focus');
    ok(up.defaultPrevented && p.track(p.trackIds()[1])!.seq.mute === before, 'Space does not press the focused button (Mute)');
    btn('Stop')?.click();
  } catch (e) {
    out.push(`FAIL switch: ${String(e)} | ${errs.join(' | ')}`);
  }
  out.push(`INFO errors: ${errs.length}`);
  await fetch('./log', { method: 'POST', body: out.join('\n') }).catch(() => {});
}

/** One tab: edit notes in the piano roll with real hit-testing (elementFromPoint), as a mouse would. */
async function runRoll(p: Project, engineRef: { current: Engine | null }, ok: (c: boolean, l: string) => void, out: string[]) {
  const errs: string[] = [];
  window.addEventListener('error', (e) => errs.push(String(e.message)));
  // Pointer at a grid position: step (0..16) and pitch.
  const ptr = (type: string, x: number, y: number, buttons = 1) => {
    const el = document.elementFromPoint(x, y)!;
    el.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y, pointerId: 0, pointerType: 'mouse', button: 0, buttons, isPrimary: true }));
    return el;
  };
  try {
    await sleep(300);
    const id = p.addTrack(m, undefined, 0);
    await sleep(200);
    const grid = $('.fwm-grid')!;
    const rowOf = (pitch: number) => $(`.fwm-gr[data-m="${pitch}"]`)!;
    const at = (step: number, pitch: number) => {
      const g = grid.getBoundingClientRect();
      const r = rowOf(pitch).getBoundingClientRect();
      return [g.left + (step / 16) * g.width, r.top + r.height / 2] as const;
    };
    rowOf(36).scrollIntoView({ block: 'center' });
    // Snap is saved per browser (not per room): start from 1/16, whatever an earlier run or person left
    // Snap lives behind the Piano roll's ⚙ (#14): open it, set Snap, close it again (Esc) so it doesn't cover the grid
    const snapTo = async (v: string) => {
      if (!$('[aria-label="Snap when editing"]')) $<HTMLButtonElement>('[aria-label="Piano roll settings"]')?.click();
      await sleep(80);
      const s = $<HTMLSelectElement>('[aria-label="Snap when editing"]');
      ok(!!s, 'Snap is in the Piano roll settings (⚙)');
      if (s && s.value !== v) { s.value = v; s.dispatchEvent(new Event('change', { bubbles: true })); }
      dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
      await sleep(80);
    };
    await snapTo('1/16');
    ok(!$('[aria-label="Snap when editing"]'), 'Esc closes the Piano roll settings');
    // Draw C2 across 16 steps.
    let [x, y] = at(0.5, 36);
    ptr('pointerdown', x, y);
    [x, y] = at(15.9, 36);
    ptr('pointermove', x, y);
    ptr('pointerup', x, y, 0);
    await sleep(100);
    const ns = () => p.notes(id, p.patternList(id)[0].id).map(([, n]) => n);
    ok(ns().length === 1 && ns()[0].l === 16, `draw one 16-step note (${JSON.stringify(ns())})`);
    // Press and hold in the middle of it, drag up two semitones: it moves, no new note.
    [x, y] = at(8, 36);
    const hit = ptr('pointerdown', x, y);
    [x, y] = at(8, 38);
    ptr('pointermove', x, y);
    ptr('pointerup', x, y, 0);
    await sleep(100);
    ok(ns().length === 1, `holding the note grabs it (hit ${hit.className}; notes ${JSON.stringify(ns())})`);
    ok(ns()[0]?.m === 38, `dragging moves it up (pitch ${ns()[0]?.m})`);
    // From an empty spot, draw a note across an existing one on the same pitch: no stacked notes.
    p.addNote(id, p.patternList(id)[0].id, { s: 8, l: 1, m: 41, v: 0.8 });
    rowOf(41).scrollIntoView({ block: 'center' }); // a short window can leave it under the sticky ruler
    await sleep(100);
    [x, y] = at(2.5, 41);
    const across = ptr('pointerdown', x, y);
    [x, y] = at(11.9, 41);
    ptr('pointermove', x, y);
    ptr('pointerup', x, y, 0);
    await sleep(100);
    const same = ns().filter((n) => n.m === 41);
    ok(same.length === 1 && same[0].s === 2 && same[0].l === 10, `drawing across a note replaces it, no overlap (${JSON.stringify(same)}; pressed ${across.className}, y ${Math.round(y)} of ${innerHeight})`);
    // Grid lines follow Snap.
    const setSnap = async (v: string) => {
      await snapTo(v);
      return grid.querySelectorAll('.fwm-vl').length;
    };
    const g8 = await setSnap('1/8');
    const g32 = await setSnap('1/32');
    await setSnap('1/16');
    ok(g8 > 0 && g32 > g8, `grid lines follow Snap (lines at 1/8: ${g8}, at 1/32: ${g32})`);
    // Piano keys sound when pressed.
    btn('Sound')!.click();
    await until('engine', () => !!engineRef.current?.last);
    await sleep(300);
    const k = $(`.fwm-pkr[data-key="36"]`)!;
    k.scrollIntoView({ block: 'center' }); // at the window's bottom edge something else covers it
    await sleep(100);
    const kr = k.getBoundingClientRect();
    const hitKey = ptr('pointerdown', kr.left + 10, kr.top + kr.height / 2);
    let env = 0;
    const t0 = performance.now();
    while (performance.now() - t0 < 500) { env = Math.max(env, engineRef.current!.last!.devices[0]?.mods[1] ?? 0); await sleep(20); }
    ptr('pointerup', kr.left + 10, kr.top + kr.height / 2, 0);
    await sleep(1200);
    const after = engineRef.current!.last!.devices[0]?.mods[1] ?? 1;
    ok(env > 0.1 && after < 0.05, `pressing a piano key plays it, releasing stops it (env ${env.toFixed(2)} → ${after.toFixed(3)}; hit ${hitKey.className || hitKey.tagName} at y ${Math.round(kr.top)}; slots ${Object.keys(engineRef.current!.last!.devices).join(',')})`);
  } catch (e) {
    out.push(`FAIL roll: ${String(e)}`);
  }
  ok(errs.length === 0, `no page errors (${errs.join(' | ')})`);
  await fetch('./log', { method: 'POST', body: out.join('\n') }).catch(() => {});
}

/** One tab: the song plays TRACK after TRACK (Loop SONG), repeats one (Loop TRACK), jumps on click, stays editable. */
async function runSong(p: Project, engineRef: { current: Engine | null }, ok: (c: boolean, l: string) => void, out: string[]) {
  const errs: string[] = [];
  window.addEventListener('error', (e) => errs.push(String(e.message)));
  try {
    await sleep(300);
    const id = p.addTrack(m, undefined, 0);
    const p1 = p.patternList(id)[0].id;
    for (const st of [0, 4, 8, 12]) p.addNote(id, p1, { s: st, l: 1, m: 36, v: 0.9 });
    const p2 = p.addPattern(id)!;
    p.setPatternLen(id, p2, 32);
    for (const st of [0, 8, 16, 24]) p.addNote(id, p2, { s: st, l: 2, m: 43, v: 0.9 });
    const [r1] = p.rows().map((r) => r.id);
    const r2 = p.addRow();
    p.setCell(r2, id, p2);
    p.setBpm(240); // 1 bar = 1 s
    await sleep(200);
    ($('[aria-label^="TRACK 1,"]') as HTMLButtonElement).click(); // start from TRACK 1
    btn('Sound')!.click();
    await until('engine', () => !!engineRef.current?.last);
    loopTo('song');
    btn('Play')!.click();
    // Watch which row plays, every 50 ms for 3.6 s: TRACK 1 (1 s) → TRACK 2 (2 s) → TRACK 1.
    const seen: string[] = [];
    const t0 = performance.now();
    let nowShown = false;
    while (performance.now() - t0 < 3600) {
      const row = engineRef.current!.last!.transport.row;
      if (row && seen[seen.length - 1] !== row) seen.push(row);
      if (row === r2 && $('.fwm-arow.is-now [aria-label^="TRACK 2"]')) nowShown = true;
      await sleep(50);
    }
    const names = seen.map((r) => (r === r1 ? 'T1' : r === r2 ? 'T2' : '?')).join(' → ');
    ok(names === 'T1 → T2 → T1', `Loop SONG plays TRACK 1, then TRACK 2 (2 bars), then back to 1 (${names})`);
    ok(nowShown, 'the arrangement highlights the TRACK that is playing');
    // Loop TRACK + Wait (default): clicking TRACK 2 queues it; it starts when TRACK 1 ends (1 bar = 1 s).
    // Wait is saved per browser: set it, don't toggle it (a run that toggled it left the next one inverted)
    const setWait = (on: boolean) => { const w = btn('Wait for the end'); if (w && (w.getAttribute('aria-pressed') === 'true') !== on) w.click(); };
    setWait(true);
    await sleep(60);
    loopTo('track');
    await until('back on TRACK 1', () => engineRef.current!.last!.transport.row === r1, 4000);
    await until('early in TRACK 1', () => engineRef.current!.last!.transport.rowPos < 4, 2000);
    ($('.fwm-tl[aria-label^="TRACK 2,"]') as HTMLButtonElement).click();
    await sleep(150);
    const tr = engineRef.current!.last!.transport;
    ok(tr.row === r1 && tr.next === r2 && !!$('.fwm-arow.is-next .fwm-tl__next'), 'with Wait on, TRACK 2 is queued ("next") while TRACK 1 finishes');
    const w0 = performance.now();
    await until('switch at the end', () => engineRef.current!.last!.transport.row === r2, 2000);
    const waited = performance.now() - w0;
    ok(waited > 400, `…and starts when TRACK 1 ends (${Math.round(waited)} ms later)`);
    // Wait off: switch at once.
    setWait(false);
    await sleep(60);
    ($('.fwm-tl[aria-label^="TRACK 1,"]') as HTMLButtonElement).click();
    await sleep(150);
    ok(engineRef.current!.last!.transport.row === r1, 'with Wait off, clicking a TRACK switches at once');
    ($('.fwm-tl[aria-label^="TRACK 2,"]') as HTMLButtonElement).click();
    await sleep(150);
    ok(engineRef.current!.last!.transport.row === r2, 'clicking TRACK 2 while playing jumps there');
    const rows = new Set<string>();
    const t1 = performance.now();
    while (performance.now() - t1 < 2600) {
      rows.add(engineRef.current!.last!.transport.row ?? '');
      await sleep(50);
    }
    ok(rows.size === 1 && rows.has(r2), `Loop TRACK keeps repeating TRACK 2 (${[...rows].length} row(s) seen)`);
    // Editing while playing: rename the pattern; the field keeps focus and text through playback.
    ($('[aria-label="TRACK 2, Basalt: P2"]') as HTMLButtonElement).click();
    await sleep(100);
    if (!$('[aria-label="Rename pattern P2"]')) $<HTMLButtonElement>('[aria-label="Pattern options"]')?.click(); // shows the pattern's name ("P2 ▾")
    await sleep(100);
    const name = $<HTMLInputElement>('[aria-label="Rename pattern P2"]')!;
    name.focus();
    const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
    set.call(name, 'Chorus');
    name.dispatchEvent(new Event('input', { bubbles: true }));
    await sleep(800);
    const still = $<HTMLInputElement>('.fwm-pname');
    ok(still === name && name.value === 'Chorus', 'typing a pattern name is not disturbed by playback');
    name.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    name.blur();
    name.dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
    await sleep(100);
    ok(p.patternInfo(id, p2)?.name === 'Chorus', `pattern renamed while playing (${p.patternInfo(id, p2)?.name})`);
    setWait(true); // leave the browser as we found it (the default)
    btn('Stop')!.click();
  } catch (e) {
    out.push(`FAIL song: ${String(e)}`);
  }
  ok(errs.length === 0, `no page errors (${errs.join(' | ')})`);
  await fetch('./log', { method: 'POST', body: out.join('\n') }).catch(() => {});
}

/** One tab: save the song, start a new one from INIT, open the saved one again, all while playing. */
async function runSongs(p: Project, engineRef: { current: Engine | null }, ok: (c: boolean, l: string) => void, out: string[]) {
  const errs: string[] = [];
  window.addEventListener('error', (e) => errs.push(String(e.message)));
  const peak = async (ms: number) => {
    let pk = 0;
    const t0 = performance.now();
    while (performance.now() - t0 < ms) {
      pk = Math.max(pk, ...Array.from(engineRef.current!.last!.scope).map(Math.abs));
      await sleep(30);
    }
    return pk;
  };
  const menu = () => $<HTMLButtonElement>('.fwm-songbtn')!;
  try {
    await sleep(300);
    const id = p.addTrack(m, undefined, 0);
    for (const st of [0, 4, 8, 12]) p.addNote(id, p.patternList(id)[0].id, { s: st, l: 1, m: 36, v: 0.9 });
    p.renameSong('E2E song ' + Math.random().toString(36).slice(2, 6));
    const name = p.songName;
    btn('Sound')!.click();
    await until('engine', () => !!engineRef.current?.last);
    btn('Play')!.click();
    ok((await peak(800)) > 0.02, 'the song plays');
    menu().click();
    await sleep(60);
    btn('Save')!.click();
    await until('saved', () => !p.unsaved);
    ok(!menu().textContent!.includes('not saved'), 'Save: "not saved" goes away');
    // INIT while playing (nothing unsaved, so no question).
    menu().click();
    await sleep(100);
    btn('New song from INIT')!.click();
    await until('INIT', () => p.songName === 'Untitled');
    const t = p.trackIds();
    ok(t.length === 1 && p.notes(t[0], p.patternList(t[0])[0].id).length === 0, 'INIT: one Basalt with an empty P1');
    await sleep(1500); // the reverb / delay tail of what played before dies away first
    const quiet = await peak(800);
    ok(quiet < 0.01, `INIT is silent (empty pattern), still playing without errors (peak ${quiet.toFixed(3)})`);
    // Open the saved song again.
    menu().click();
    await until('list', () => !!$(`[aria-label="Open ${name}"]`));
    ($(`[aria-label="Open ${name}"]`) as HTMLButtonElement).click();
    await until('opened', () => p.songName === name);
    ok(p.notes(id, p.patternList(id)[0].id).length === 4 && !p.unsaved, 'Open: the saved song is back, notes and all');
    ok((await peak(1000)) > 0.02, 'and it plays again');
    btn('Stop')!.click();
  } catch (e) {
    out.push(`FAIL songs: ${String(e)}`);
  }
  ok(errs.length === 0, `no page errors (${errs.join(' | ')})`);
  await fetch('./log', { method: 'POST', body: out.join('\n') }).catch(() => {});
}

/** One tab: Flint from the Library; its pads sound in the real engine; a pad's settings reach the engine. */
async function runFlint(_p: Project, engineRef: { current: Engine | null }, ok: (c: boolean, l: string) => void, out: string[]) {
  const errs: string[] = [];
  window.addEventListener('error', (e) => errs.push(String(e.message)));
  const peak = async (ms: number) => {
    let pk = 0;
    const t0 = performance.now();
    while (performance.now() - t0 < ms) {
      pk = Math.max(pk, ...Array.from(engineRef.current!.last!.scope).map(Math.abs));
      await sleep(20);
    }
    return pk;
  };
  const press = async (i: number) => {
    const pad = $(`.fwm-pad[data-pad="${i}"]`)!;
    pad.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0, pointerId: 1 }));
    pad.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, pointerId: 1 }));
  };
  try {
    await sleep(300);
    await addInst('Flint');
    await sleep(200);
    ok(!!$('.fwm-flint'), 'Flint shows in the Device panel');
    btn('Sound')!.click();
    await until('engine', () => !!engineRef.current?.last);
    await sleep(300);
    const levels: string[] = [];
    let all = true;
    for (let i = 0; i < 8; i++) {
      await press(i);
      const pk = await peak(250);
      levels.push(pk.toFixed(2));
      if (pk < 0.02) all = false;
      await sleep(250);
    }
    ok(all, `all 8 pads make sound in the browser (peaks ${levels.join(' ')})`);
    // Pad 1 → Noise character: the engine's value follows.
    await press(0);
    btn('Noise')!.click();
    const slot = Number(Object.keys(engineRef.current!.last!.devices)[0]);
    await until('engine param', () => engineRef.current!.last!.devices[slot].eff[1] === 2, 2000);
    ok(true, 'changing a pad character reaches the engine');
    // Keys A S D F play pads 1–4.
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'd', bubbles: true }));
    const kp = await peak(250);
    document.body.dispatchEvent(new KeyboardEvent('keyup', { key: 'd', bubbles: true }));
    ok(kp > 0.02 && $('.fwm-pad[data-pad="2"]')!.classList.contains('is-hit') !== undefined, `key D plays pad 3 (peak ${kp.toFixed(2)})`);
    // the pad's chain (EQ, Filter, Crunch, Bit) replaced the step pads: no steps, even at full size
    dispatchEvent(new CustomEvent('fwm:open-view', { detail: { view: 'device', full: true } }));
    await sleep(800);
    ok(!$('.fwm-devwrap .fwm-flint__step'), 'no step pads on Flint, even at full size');
    const fl = _p.trackIds().find((id) => _p.track(id)?.device === 'flint')!;
    const fs = _p.deviceStore(fl, deviceEntry('flint')!.manifest!)!;
    const fslot = Number(Object.keys(engineRef.current!.last!.devices).find((k) => engineRef.current!.last!.devices[Number(k)].eff.length > 80));
    const idx = deviceEntry('flint')!.manifest!.params.findIndex((q) => q.id === 'p1.crunch');
    ($('.fwm-devwrap .fwm-pad[data-pad="0"]') as HTMLElement).dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0 }));
    await sleep(50);
    for (const k of ['EQ', 'Filter', 'Crunch', 'Bit']) ok(!!$(`.fwm-devwrap [role=slider][aria-label="${k}"]`), `pad knob ${k} on the face`);
    const kick = async () => {
      engineRef.current!.noteOn(fslot, 36, 1);
      const r = await peak(400);
      return r;
    };
    fs.setParam('p1.filter', 0.5);
    const clean = await kick();
    fs.setParam('p1.filter', 0.95); // high-pass near 4 kHz: the kick nearly vanishes
    await until('filter in the engine', () => engineRef.current!.last!.devices[fslot].eff[idx - 1] > 0.9, 2000);
    const thin = await kick();
    ok(thin < clean * 0.5, `Filter right (high-pass) thins the kick (peak ${clean.toFixed(2)} → ${thin.toFixed(2)})`);
    fs.setParam('p1.filter', 0.5);
    fs.setParam('p1.crunch', 1);
    await until('crunch in the engine', () => engineRef.current!.last!.devices[fslot].eff[idx] === 1, 2000);
    ok(true, 'Crunch reaches the engine');
    fs.setParam('p1.crunch', 0);
    dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
  } catch (e) {
    out.push(`FAIL flint: ${String(e)}`);
  }
  ok(errs.length === 0, `no page errors (${errs.join(' | ')})`);
  await fetch('./log', { method: 'POST', body: out.join('\n') }).catch(() => {});
}

/** One tab: a drum pattern plays in the song; rows with different lengths show their own playheads. */
async function runDrums(p: Project, engineRef: { current: Engine | null }, ok: (c: boolean, l: string) => void, out: string[]) {
  const errs: string[] = [];
  window.addEventListener('error', (e) => errs.push(String(e.message)));
  try {
    await sleep(300);
    await addInst('Flint');
    await sleep(200);
    const id = p.trackIds()[0];
    const pat = p.patternList(id)[0].id;
    for (const st of [0, 4, 8, 12]) p.addNote(id, pat, { s: st, l: 1, m: 36, v: 0.9 });
    p.addNote(id, pat, { s: 0, l: 1, m: 42, v: 0.9 });
    p.setRowLen(id, pat, 6, 5); // rim row: 5 steps
    p.setBpm(240);
    await sleep(200);
    ok(document.querySelectorAll('.fwm-dg__row').length === 8, 'the Piano roll panel shows the drum grid (8 pad rows; lanes hidden until ⚙)');
    btn('Sound')!.click();
    await until('engine', () => !!engineRef.current?.last);
    btn('Play')!.click();
    let pk = 0;
    const pairs = new Set<string>();
    const t0 = performance.now();
    while (performance.now() - t0 < 2500) {
      pk = Math.max(pk, ...Array.from(engineRef.current!.last!.scope).map(Math.abs));
      const rows = [...document.querySelectorAll('.fwm-dg__cells')];
      const kick = [...rows[0].children].findIndex((c) => c.classList.contains('is-now'));
      const rim = [...rows[6].children].findIndex((c) => c.classList.contains('is-now'));
      if (kick >= 0 && rim >= 0) pairs.add(`${kick}:${rim}`);
      await sleep(30);
    }
    ok(pk > 0.05, `the drum pattern plays in the song (peak ${pk.toFixed(2)})`);
    const drift = [...pairs].some((x) => { const [a, b] = x.split(':').map(Number); return a !== b; });
    ok(drift && [...pairs].every((x) => Number(x.split(':')[1]) < 5), `the 5-step rim row has its own playhead (${[...pairs].slice(0, 8).join(' ')})`);
    // Mute the kick: still playing, no errors.
    ($('[aria-label="Mute pad 1"]') as HTMLButtonElement).click();
    await sleep(300);
    ok(p.track(id)!.seq.pmute === 1, 'mute pad 1 is shared on the instrument');
    btn('Stop')!.click();
  } catch (e) {
    out.push(`FAIL drums: ${String(e)}`);
  }
  ok(errs.length === 0, `no page errors (${errs.join(' | ')})`);
  await fetch('./log', { method: 'POST', body: out.join('\n') }).catch(() => {});
}

/**
 * Two tabs, one song (shared transport). Tab A: ?e2e=ta&room=R, tab B: ?e2e=tb&room=R, in one Firefox.
 * Each tab asks its own engine where the song is at the same wall-clock moment and they compare.
 */
async function runTogether(
  role: string, p: Project, awareness: Awareness, engineRef: { current: Engine | null },
  ok: (c: boolean, l: string) => void, out: string[],
) {
  const errs: string[] = [];
  window.addEventListener('error', (e) => errs.push(String(e.message)));
  const bc = sidePipe('fwm-e2e-together' + (new URLSearchParams(location.search).get('room') ?? '')); // tabs, or two browsers via the relay
  const got = new Map<string, unknown>();
  const wall = () => performance.timeOrigin + performance.now();
  const where = (W: number) => engineRef.current?.where(W - performance.timeOrigin) ?? null;
  bc.onmessage = async (e) => {
    const m = e.data;
    if (m.t === 'probe') {
      while (wall() < m.W + 40) await sleep(10);
      bc.postMessage({ t: 'at', id: m.id, w: where(m.W) });
    } else got.set(m.t === 'at' ? 'at' + m.id : m.t, m);
  };
  const post = (t: string) => bc.postMessage({ t });
  const wait = (t: string, ms = 20000) => until('the other tab: ' + t, () => got.has(t), ms);
  let probes = 0;
  /** ms between the two tabs' song positions at the same moment, or null if either is stopped / on another TRACK. */
  const apart = async () => {
    const id = ++probes;
    const W = wall() + 150;
    bc.postMessage({ t: 'probe', id, W });
    while (wall() < W + 40) await sleep(10);
    const mine = where(W);
    await until('probe reply', () => got.has('at' + id), 2000);
    const theirs = (got.get('at' + id) as { w: ReturnType<typeof where> }).w;
    if (!mine || !theirs || mine.row !== theirs.row) return { ms: null, mine, theirs };
    return { ms: Math.abs(mine.pos - theirs.pos) / mine.stepsPerMs, mine, theirs };
  };
  const playingUi = () => !!btn('Stop');
  const isPlaying = () => !!engineRef.current?.last?.transport.playing;
  const fmt = (x: { ms: number | null }) => (x.ms == null ? 'not comparable' : `${x.ms.toFixed(1)} ms apart`);
  try {
    await until('a peer', () => awareness.getStates().size >= 2, 10000);
    btn('Sound')!.click();
    await until('engine', () => !!engineRef.current?.last);
    if (role === 'ta') {
      p.setBpm(120);
      const id = p.addTrack(m, undefined, 0);
      for (const st of [0, 4, 8, 12]) p.addNote(id, p.patternList(id)[0].id, { s: st, l: 1, m: 36, v: 0.9 });
      const r2 = p.addRow();
      p.setCell(r2, id, p.patternList(id)[0].id);
      await sleep(1500); // clocks
      post('ready');
      await wait('ready');
      ($('[aria-label^="TRACK 1,"]') as HTMLButtonElement).click();
      btn('Play')!.click();
      await wait('b-playing', 3000);
      ok(true, 'B started when A pressed Play');
      loopTo('track'); // stays on TRACK 1 (shared: B's loop changes too)
      await sleep(1200);
      let d = await apart();
      ok(d.ms != null && d.ms < TOGETHER_MS, `both tabs play the same place at the same moment (${fmt(d)})`);
      await sleep(6000);
      d = await apart();
      ok(d.ms != null && d.ms < TOGETHER_MS, `still together 6 s later (${fmt(d)})`);
      post('b-cue');
      await wait('b-cued');
      ok((got.get('b-cued') as { loop: boolean }).loop, "A's Loop TRACK reached B");
      await until('TRACK 2 queued or playing here', () => {
        const tr = engineRef.current!.last!.transport;
        return tr.next === r2 || tr.row === r2;
      }, 3000);
      ok(true, "B's click on TRACK 2 (Wait on) queued it on A too");
      await until('TRACK 2 playing', () => engineRef.current!.last!.transport.row === r2, 4000);
      await sleep(300);
      d = await apart();
      ok(d.ms != null && d.ms < TOGETHER_MS && d.mine!.row === r2, `both switched to TRACK 2 on the same beat (${fmt(d)})`);
      post('b-stop');
      await until('stopped by B', () => !isPlaying() && !playingUi(), 3000);
      ok(true, 'B pressed Stop: A stopped');
      // Play alone.
      await peopleOpen();
      btn('Alone')!.click();
      btn('Play')!.click();
      await sleep(1500);
      post('check-b-stopped');
      await wait('b-was-stopped');
      ok((got.get('b-was-stopped') as { v: boolean }).v, 'A playing alone did not start B');
      btn('Stop')!.click();
      post('b-play');
      await wait('b-playing2');
      await sleep(800);
      ok(!isPlaying(), 'A (alone) ignored B pressing Play');
      await peopleOpen();
      btn('Together')!.click(); // back to the group: drops in where B's song is
      await until('joined the group', () => isPlaying(), 3000);
      ok(true, 'turning Play alone off joined the song B is playing');
      await sleep(1200);
      d = await apart();
      ok(d.ms != null && d.ms < TOGETHER_MS, `…in step with B (${fmt(d)})`);
      post('b-stop');
      await until('stopped', () => !isPlaying(), 3000);
      // Live keys and a knob turn (B listens in Even, then Tight).
      const key = async (k: string) => {
        document.body.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true }));
        await sleep(120);
        document.body.dispatchEvent(new KeyboardEvent('keyup', { key: k, bubbles: true }));
        await sleep(130);
      };
      post('live');
      for (let i = 0; i < 12; i++) await key('asdf'[i % 4]);
      const store = p.deviceStore(id, m)!;
      for (let i = 1; i <= 10; i++) {
        store.setParam('cut', 0.3 + i * 0.05);
        await sleep(40);
      }
      post('live-done');
      await wait('tight');
      for (let i = 0; i < 6; i++) await key('a');
      post('tight-done');
      await wait('b-done');
      post('done');
    } else {
      await until('track from A', () => p.trackIds().length > 0 && p.rows().length >= 2);
      // B watches at full size: the shell shows the panel's keys (lit by A's held keys) only there
      dispatchEvent(new CustomEvent('fwm:open-view', { detail: { view: 'device', full: true } }));
      post('ready');
      await wait('ready');
      const t0 = performance.now();
      await until('A pressed Play', () => playingUi() && isPlaying(), 5000);
      ok(performance.now() - t0 < 5000, 'started when A pressed Play');
      post('b-playing');
      await wait('b-cue');
      ($('[aria-label^="TRACK 2,"]') as HTMLButtonElement).click();
      bc.postMessage({ t: 'b-cued', loop: document.querySelector<HTMLElement>('[data-loop]')?.dataset.loop === 'track' });
      await wait('b-stop');
      btn('Stop')!.click();
      await wait('check-b-stopped');
      ok(!isPlaying(), 'stayed stopped while A played alone');
      bc.postMessage({ t: 'b-was-stopped', v: !isPlaying() });
      await wait('b-play');
      ($('[aria-label^="TRACK 1,"]') as HTMLButtonElement).click();
      btn('Play')!.click();
      post('b-playing2');
      got.delete('b-stop');
      await wait('b-stop');
      btn('Stop')!.click();
      // Live keys from A, Even (the default).
      await wait('live');
      let peak = 0;
      let lit = false;
      while (!got.has('live-done')) {
        peak = Math.max(peak, ...Array.from(engineRef.current!.last!.scope).map(Math.abs));
        lit ||= !!$('.fwm-keys__w.is-peer, .fwm-keys__b.is-peer');
        await sleep(20);
      }
      ok(peak > 0.02, `Even: hears A's live keys (peak ${peak.toFixed(3)})`);
      ok(lit, "Even: A's keys light up when they sound");
      await peopleOpen();
      const chip = $('.fwm-plink');
      ok(!!chip && /in time · (<1|\d+) ms/.test(chip.textContent ?? ''), `A's chip shows the connection ("${chip?.textContent}")`);
      const lag = Number(/you hear their keys (\d+) ms/.exec(chip?.title ?? '')?.[1] ?? NaN);
      ok(lag >= 0 && lag < 300, `Even plays A's keys at a steady delay (${lag} ms; "${chip?.title}")`);
      const id = p.trackIds()[0];
      await until("A's knob turn", () => Math.abs(p.deviceStore(id, m)!.getState().params.cut - 0.8) < 1e-6, 3000);
      ok(true, "A's live knob turn arrived (Cutoff 0.8)");
      btn('Tight')!.click();
      post('tight');
      peak = 0;
      while (!got.has('tight-done')) {
        peak = Math.max(peak, ...Array.from(engineRef.current!.last!.scope).map(Math.abs));
        await sleep(20);
      }
      ok(peak > 0.02, `Tight: hears A's live keys on arrival (peak ${peak.toFixed(3)})`);
      post('b-done');
      await wait('done');
    }
  } catch (e) {
    out.push(`FAIL ${role}: ${String(e)}`);
  }
  ok(errs.length === 0, `no page errors (${errs.join(' | ')})`);
  await fetch('./log', { method: 'POST', body: out.join('\n') }).catch(() => {});
}

/** One tab: the Mixer panel. Levels, pan, mute and solo are checked on the engine's own meters. */
async function runMixer(p: Project, engineRef: { current: Engine | null }, ok: (c: boolean, l: string) => void, out: string[]) {
  const errs: string[] = [];
  window.addEventListener('error', (e) => errs.push(String(e.message)));
  // Peak per slot / master over a while, from the engine's meters (they are cleared every tick).
  const level = async (ms: number) => {
    const pk = new Float32Array(34);
    const t0 = performance.now();
    while (performance.now() - t0 < ms) {
      const m = engineRef.current?.last?.meters;
      if (m) for (let i = 0; i < 34; i++) pk[i] = Math.max(pk[i], m[i]);
      await sleep(20);
    }
    return pk;
  };
  try {
    await sleep(300);
    const a = p.addTrack(m, undefined, 0);
    const b = p.addTrack(m, undefined, 0);
    for (const id of [a, b]) for (const st of [0, 2, 4, 6, 8, 10, 12, 14]) p.addNote(id, p.patternList(id)[0].id, { s: st, l: 2, m: id === a ? 36 : 48, v: 0.9 });
    await setView('mixer');
    await sleep(200);
    ok(document.querySelectorAll('.fwm-strip').length === 3, `the Mixer shows a strip per instrument + master (${document.querySelectorAll('.fwm-strip').length})`);
    btn('Sound')!.click();
    await until('engine', () => !!engineRef.current?.last);
    btn('Play')!.click();
    await sleep(600);
    let L = await level(800);
    ok(L[0] > 0.02 && L[2] > 0.02 && L[32] > 0.02, `meters: both strips and the master move (${L[0].toFixed(3)}, ${L[2].toFixed(3)}, master ${L[32].toFixed(3)})`);
    const bar = $<HTMLElement>('.fwm-strip .fwm-meter i');
    ok(parseFloat(bar?.style.getPropertyValue('--lvl') ?? '0') > 10, `the meter bar moves on screen (${bar?.style.getPropertyValue('--lvl')})`);
    // the fader alone: the band's low end (which can move a bass strip's level as ownership passes) off
    engineRef.current!.setMaster({ lowend: false });
    await sleep(300);
    L = await level(800);
    const a0 = L[0];
    p.setMix(a, { level: 0.4 }); // -18 dB
    await sleep(200);
    L = await level(800);
    const db = 20 * Math.log10(L[0] / a0);
    ok(db < -15 && db > -21, `fader down to 0.4 = about -18 dB on strip 1 (${db.toFixed(1)} dB)`);
    ok($('.fwm-strip__db')?.textContent === '-18.1 dB', `the strip shows its level ("${$('.fwm-strip__db')?.textContent}")`);
    p.setMix(a, { level: 0.8 });
    p.setMix(a, { pan: -1 });
    await sleep(200);
    L = await level(600);
    ok(L[0] > 0.02 && L[1] < 0.001, `pan hard left: right side silent (L ${L[0].toFixed(3)}, R ${L[1].toFixed(4)})`);
    p.setMix(a, { pan: 0 });
    ($('[aria-label="Mute Basalt"]') as HTMLButtonElement).click();
    await sleep(200);
    L = await level(600);
    ok(L[0] < 0.001 && L[2] > 0.02 && !!p.track(a)?.seq.mute, `M mutes strip 1 (the same Mute as the arrangement) (${L[0].toFixed(4)})`);
    ($('[aria-label="Mute Basalt"]') as HTMLButtonElement).click();
    ($('[aria-label="Solo Basalt 2"]') as HTMLButtonElement).click();
    await sleep(200);
    L = await level(600);
    ok(L[0] < 0.001 && L[2] > 0.02, `S on Basalt 2: only it is heard (${L[0].toFixed(4)} / ${L[2].toFixed(3)})`);
    ($('[aria-label="Solo Basalt 2"]') as HTMLButtonElement).click();
    const fader = $<HTMLElement>('.fwm-strip [role=slider][aria-label="Level"]')!;
    fader.focus();
    fader.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
    await sleep(100);
    ok(Math.abs(p.mix(a).level - 0.75) < 1e-6, `arrow key on the fader moves it (level ${p.mix(a).level})`);
    p.setMasterLevel(0);
    await sleep(200);
    L = await level(500);
    ok(L[32] < 0.001, `master fader down: silence (${L[32].toFixed(4)})`);
    p.setMasterLevel(0.8);
    btn('Stop')!.click();
    // the end of the mix: clipper and limiter on the Master strip
    const endBtn = (n: string) => $<HTMLButtonElement>(`.fwm-strip--master button[aria-label="${n}"]`)!, knob = (n: string) => $<HTMLElement>(`.fwm-strip--master [role=slider][aria-label="${n}"]`)!;
    ok(endBtn('Clipper').ariaPressed === 'true' && endBtn('Limiter').ariaPressed === 'true' && knob('Clip') && !!knob('Ceiling'), 'Master: the clipper and the limiter are there, both on');
    { const r = $('.fwm-strip--master')!.getBoundingClientRect(), q = $('.fwm-strip:not(.fwm-strip--master)')!, a = q.querySelector('.fwm-strip__fader')!.getBoundingClientRect().top, z = $('.fwm-strip--master .fwm-strip__fader')!.getBoundingClientRect();
      const out2 = [...document.querySelectorAll('.fwm-strip--master *')].filter((x) => { const b = x.getBoundingClientRect(); return b.width > 0 && (b.left < r.left - 1 || b.right > r.right + 1); });
      ok(!out2.length && Math.abs(z.top - a) < 1.5, `Master: nothing sticks out, its fader lines up with the others (${out2.map((x) => x.className).join(' ')} ${(z.top - a).toFixed(1)})`); }
    p.setMasterLevel(1);
    for (const id of [a, b]) p.setMix(id, { level: 1 });
    p.setMasterEnd({ drive: 12 });
    await until('stopped', () => !!btn('Play'));
    btn('Play')!.click();
    await sleep(700);
    const red = async (ms: number) => { let c = 1, l = 1; const t0 = performance.now(); while (performance.now() - t0 < ms) { const m = engineRef.current?.last?.meters; if (m) { c = Math.min(c, m[34]); l = Math.min(l, m[35]); } await sleep(15); } return [c, l]; };
    let R = await red(700);
    L = await level(600);
    ok(R[0] < 0.9 && R[1] < 1 && L[32] <= 0.9, `everything up, pushed into the clipper: both work (${R.map((x) => (20 * Math.log10(x)).toFixed(1)).join(' / ')} dB), the master stays under -1 dB (${(20 * Math.log10(L[32])).toFixed(1)})`);
    ok([...document.querySelectorAll<HTMLElement>('.fwm-meter--gr i')].some((x) => parseFloat(x.style.getPropertyValue('--lvl')) > 2), 'their bars show it');
    knob('Ceiling').focus();
    for (let i = 0; i < 30; i++) knob('Ceiling').dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
    await sleep(700);
    const top = p.masterEnd.ceiling;
    L = await level(700);
    const got = 20 * Math.log10(L[32]);
    ok(top < -2 && got <= top + 0.1 && got > top - 3, `the ceiling turned down holds the whole mix (${top} dB: ${got.toFixed(1)})`);
    endBtn('Limiter').click();
    await sleep(900); // it lets go in about a tenth of a second
    R = await red(400);
    ok(!p.masterEnd.limit && R[1] > 0.99, 'the limiter off: it takes nothing off');
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true, cancelable: true }));
    await sleep(100);
    ok(p.masterEnd.limit && p.toFile().master?.ceiling === top, 'undo puts it back; the song file has the ceiling');
    p.setMasterEnd({ drive: 0, ceiling: -1 });
    btn('Stop')?.click();
  } catch (e) {
    out.push(`FAIL mixer: ${String(e)}`);
  }
  ok(errs.length === 0, `no page errors (${errs.join(' | ')})`);
  await fetch('./log', { method: 'POST', body: out.join('\n') }).catch(() => {});
}

/** One tab: the effects. Tails, cuts and levels are checked on the engine's master meter. */
async function runFx(p: Project, engineRef: { current: Engine | null }, ok: (c: boolean, l: string) => void, out: string[]) {
  const errs: string[] = [];
  window.addEventListener('error', (e) => errs.push(String(e.message)));
  const master = async (ms: number) => {
    let pk = 0;
    let finite = true;
    const t0 = performance.now();
    while (performance.now() - t0 < ms) {
      const m = engineRef.current?.last?.meters;
      if (m) {
        if (!Number.isFinite(m[32])) finite = false;
        pk = Math.max(pk, m[32] || 0);
      }
      await sleep(20);
    }
    return finite ? pk : NaN;
  };
  const owner = (o: string) => $<HTMLButtonElement>(`.fwm-fxwho [data-owner="${o}"]`)!;
  /** Show this one's effects: Master in the panel's corner, an instrument by its name in the arrangement. */
  const whose = (o: string) => o === 'master' ? owner(o) : $<HTMLButtonElement>(`.fwm-ihead[data-owner="${o}"] .fwm-ithumb`)!;
  const order = () => [...document.querySelectorAll<HTMLElement>('.fwm-fxflow .fwm-fxu')].map((u) => u.dataset.fx).join(',');
  // Play a short phrase, stop, and measure what is still sounding 150–700 ms after Stop (the tails).
  const tail = async () => {
    btn('Play')!.click();
    await sleep(1200);
    btn('Stop')!.click();
    await sleep(150);
    return master(550);
  };
  try {
    await sleep(300);
    const id = p.addTrack(m, undefined, 0);
    // C5: well above the low-pass when it is closed (a bass note's sub oscillator would sit right on it)
    for (const st of [0, 4, 8, 12]) p.addNote(id, p.patternList(id)[0].id, { s: st, l: 1, m: 72, v: 0.9 });
    await setView('fx');
    await sleep(150);
    ok(!!$('.fwm-fxview .fwm-fxadd') && !$('.fwm-fxview .fwm-fxu'),
      'choosing Effects in a panel shows the selected instrument\'s chain (empty: just the +)');
    owner('master').click();
    await sleep(150);
    ok(!!$('.fwm-fxview .fwm-fxu[data-fx=lowpass]') , "MASTER in its corner shows Master's chain");
    // the pictures are drawn for their box, never stretched (round 8: "those are so stretched")
    const pics = [...document.querySelectorAll<SVGSVGElement>('.fwm-fxview .fwm-fxpic svg')];
    const shape = pics.map((s) => { const r = s.parentElement!.getBoundingClientRect(); const v = s.viewBox.baseVal; return r.height > 0 ? (r.width / r.height) / (v.width / v.height) : 0; });
    ok(pics.length === 4 && shape.every((x) => Math.abs(x - 1) < 0.03), `effect pictures keep their drawing's shape (${shape.map((x) => x.toFixed(2)).join(' ')})`);
    dispatchEvent(new CustomEvent('fwm:open-view', { detail: { view: 'mixer', full: true } }));
    await sleep(400);
    ok(!!$('.fwm-pane.is-maxed .fwm-strip') && !$('.fwm-pane.is-maxed .fwm-fxrack') && !$('.fwm-strip .fwm-i'), 'the Mixer only mixes: no effects on its strips, none under it at full size');
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await sleep(400);
    await setView('fx');
    await sleep(150);
    ok(!$('.fwm-pane.is-maxed') && order() === 'reverb,delay,lofi,lowpass', `back: the Effects panel's chain shows Reverb ➜ Delay ➜ Lo-fi ➜ Filter (${order()})`);
    ok(document.querySelectorAll('.fwm-fxflow .fwm-arrow').length === 4, 'an arrow between every two effects, and to the +');
    btn('Sound')!.click();
    await until('engine', () => !!engineRef.current?.last);
    const shapes = document.querySelectorAll('.fwm-cell .fwm-cell__pv .fwm-cell__note').length;
    ok(shapes === 4, `the arrangement cell previews the pattern: one shape per note (${shapes})`);
    btn('Play')!.click();
    await sleep(500);
    ok(!!$('.fwm-cell .fwm-cell__ph'), 'while playing, a playhead moves over the playing cell');
    btn('Stop')!.click();
    await sleep(300);
    const dry = await tail();
    p.setMix(id, { rev: 0.9 });
    const wet = await tail();
    ok(dry < 0.005 && wet > 0.02, `Reverb knob up: a tail after Stop (none ${dry.toFixed(4)}, with reverb ${wet.toFixed(3)})`);
    p.setMix(id, { rev: 0 });
    p.setFx('delay.feedback', 0.7);
    p.setMix(id, { dly: 0.9 });
    const echo = await tail();
    ok(echo > 0.02, `Delay knob up: echoes after Stop (${echo.toFixed(3)})`);
    p.setMix(id, { dly: 0 });
    await sleep(2500); // let the echoes die
    btn('Play')!.click();
    await sleep(600);
    const open = await master(800);
    p.setFx('lowpass.cutoff', 0); // 60 Hz
    await sleep(200);
    const closed = await master(800);
    ok(20 * Math.log10(closed / open) < -20, `Low-pass closed: much quieter (${(20 * Math.log10(closed / open)).toFixed(1)} dB)`);
    p.setFx('lowpass.cutoff', 1);
    ($('[aria-label="Lo-fi off"]') as HTMLButtonElement).click();
    await sleep(300);
    const lofi = await master(1000);
    ok(Number.isFinite(lofi) && Math.abs(20 * Math.log10(lofi / open)) < 4, `Lo-fi (tape) on: about the same level, never NaN (${(20 * Math.log10(lofi / open)).toFixed(1)} dB)`);
    ($('.fwm-fxu[data-fx=lofi] .fwm-fxu__seg button:nth-child(2)') as HTMLButtonElement).click(); // Vinyl
    p.setFx('lofi.vinyl.noise', 0.3);
    await sleep(100);
    ($('.fwm-fxu[data-fx=lofi] .fwm-fxu__seg button:nth-child(1)') as HTMLButtonElement).click(); // Tape
    await sleep(100);
    const noiseKnob = () => $('.fwm-fxu[data-fx=lofi] [role=slider][aria-label="Noise"]')?.getAttribute('aria-valuenow');
    ok(noiseKnob() === '0', `Tape keeps its own Noise (0) (${noiseKnob()})`);
    ($('.fwm-fxu[data-fx=lofi] .fwm-fxu__seg button:nth-child(2)') as HTMLButtonElement).click();
    await sleep(100);
    ok(noiseKnob() === '30', `Vinyl remembers its Noise (30) (${noiseKnob()})`);
    btn('Stop')!.click();
    // chain editing
    const press = (el: Element, key: string) => el.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
    const head = (kind: string) => $(`.fwm-fxu[data-fx=${kind}] .fwm-fxu__h`)!;
    const point = (type: string, el: Element, x: number, y: number) => el.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 1, button: 0, clientX: x, clientY: y }));
    const mid = (el: Element) => { const b = el.getBoundingClientRect(); return [b.left + b.width / 2, b.top + b.height / 2]; };
    const dragTo = async (el: Element, x: number, y: number) => {
      const [a, b] = mid(el);
      Object.assign(el, { setPointerCapture: () => {} }); // a made-up pointer can't be captured
      point('pointerdown', el, a, b);
      point('pointermove', el, a + 10, b);
      await sleep(30);
      point('pointermove', el, x, y);
      await sleep(30);
      point('pointerup', el, x, y);
      await sleep(80);
    };
    press(head('reverb'), 'ArrowRight');
    await sleep(50);
    ok(order() === 'delay,reverb,lofi,lowpass' && p.fxChain.join(',') === 'delay,reverb,lofi,lowpass', `→ on its title moves Reverb after Delay (${order()})`);
    ($('[aria-label="Remove Lo-fi"]') as HTMLButtonElement).click();
    await sleep(50);
    ok(order() === 'delay,reverb,lowpass', `× takes Lo-fi out (${order()})`);
    btn('Add an effect')!.click();
    await sleep(80);
    const mb = $('.fwm-fxmenu')!.getBoundingClientRect();
    ok(mb.left >= 0 && mb.top >= 0 && mb.right <= innerWidth && mb.bottom <= innerHeight && !btn('Add Reverb') && !btn('Add Sidechain') && !!btn('Add Compressor'), 'the + menu is inside the window, without a second Reverb or a Sidechain (Master)');
    btn('Add Lo-fi')!.click();
    await sleep(50);
    ok(order() === 'delay,reverb,lowpass,lofi' && p.fx('lofi.style') === 'vinyl' && !$('.fwm-fxmenu'), `+ adds Lo-fi at the end, as it was (${order()})`);
    const fr = $('.fwm-fxflow .fwm-fxu')!.getBoundingClientRect();
    await dragTo(head('lowpass'), fr.left + 5, fr.top + 20);
    ok(order() === 'lowpass,delay,reverb,lofi', `drag Filter to the start of the chain (${order()})`);
    // onto an instrument's name in the Song arrangement: it becomes that one's, and its chain shows
    const [sx, sy] = mid($(`.fwm-ihead[data-owner="${id}"] .fwm-ithumb`)!);
    await dragTo(head('lofi'), sx, sy);
    ok(p.chain(id).length === 1 && p.fxChain.join(',') === 'lowpass,delay,reverb' && order() === 'lofi' && p.fxGet(id, p.chain(id)[0] + '.style') === 'vinyl',
      `drag Lo-fi onto the instrument's name gives it that effect, settings and all (${p.chain(id)} / ${order()})`);
    ok(!$('.fwm-fxghost'), 'nothing is left hanging after the drag');
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true })); // the studio's own undo
    await sleep(80);
    ok(p.chain(id).length === 0 && p.fxChain.includes('lofi'), 'one undo gives it back to Master');
    p.removeFx('master', 'reverb');
    // with Reverb out of the chain, its send does nothing (Lo-fi off: Vinyl's noise was left at 30%)
    p.setFx('lofi.on', false);
    p.setMix(id, { rev: 0.9 });
    const none = await tail();
    ok(none < 0.005, `Reverb out of the chain: no tail even with its knob up (${none.toFixed(4)})`);
    // its own Reverb and Delay: any style, and their Mix is the Mixer's knob
    owner(id).click();
    await sleep(100);
    p.setMix(id, { rev: 0 });
    for (const name of ['Reverb', 'Delay']) {
      btn('Add an effect')!.click();
      await sleep(80);
      btn(`Add ${name}`)!.click();
      await sleep(80);
    }
    const mixOf = (kind: string) => $(`.fwm-fxu[data-fx=${kind}] [role=slider][aria-label="Mix"]`);
    ok(order() === 'reverb,delay' && mixOf('reverb')?.getAttribute('aria-valuenow') === '30' && p.mix(id).rev === 0.3, `an instrument gets its own Reverb and Delay, heard at once (Mix ${mixOf('reverb')?.getAttribute('aria-valuenow')})`);
    p.setMix(id, { rev: 0.5, dly: 0 });
    await sleep(80);
    ok(mixOf('reverb')?.getAttribute('aria-valuenow') === '50' && mixOf('delay')?.getAttribute('aria-valuenow') === '0', 'the Mixer\'s Reverb and Delay knobs turned: Mix follows');
    press(mixOf('reverb')!, 'ArrowUp');
    await sleep(80);
    ok(p.mix(id).rev > 0.5, `Mix turned: the Mixer's knob follows (${p.mix(id).rev})`);
    const chosen = (kind: string) => $(`.fwm-fxu[data-fx=${kind}] .fwm-fxu__seg [aria-pressed=true]`)?.textContent;
    const rings: string[] = [];
    let good = true;
    for (const [kind, n] of [['reverb', 5], ['delay', 4]] as const) {
      p.setMix(id, { rev: kind === 'reverb' ? 0.6 : 0, dly: kind === 'delay' ? 0.6 : 0 });
      for (let k = 1; k <= n; k++) {
        ($(`.fwm-fxu[data-fx=${kind}] .fwm-fxu__seg button:nth-child(${k})`) as HTMLButtonElement).click();
        await sleep(60);
        const card = $(`.fwm-fxu[data-fx=${kind}]`)!;
        const t = await tail();
        good &&= t > 0.01 && Number.isFinite(t) && card.scrollWidth <= card.clientWidth + 1;
        rings.push(`${chosen(kind)} ${t.toFixed(3)}`);
        await sleep(1200);
      }
    }
    ok(good && rings.length === 9, `every style rings after Stop, with Master's Reverb out (${rings.join(', ')})`);
    for (const kind of ['Reverb', 'Delay']) btn(`Remove ${kind}`)!.click();
    await sleep(80);
    ok(p.mix(id).rev === 0 && p.mix(id).dly === 0 && !p.chain(id).length, 'taken out: the Mixer\'s knobs go down');
    // Sidechain: a held Opal chord dips under a muted Flint's kick
    p.setMix(id, { rev: 0 });
    p.removeTrack(id);
    const flint = p.addTrack(flintManifest as DeviceManifest, undefined, 1), pad = p.addTrack(opalManifest as DeviceManifest, undefined, 0);
    const fp = p.patternList(flint)[0].id, op = p.patternList(pad)[0].id;
    for (const st of [0, 4, 8, 12]) p.addNote(flint, fp, { s: st, l: 1, m: 36, v: 1 });
    for (const st of [2, 6, 10, 14]) p.addNote(flint, fp, { s: st, l: 1, m: 38, v: 1 });
    p.addNote(pad, op, { s: 0, l: 16, m: 60, v: 0.9 });
    const row = p.rows()[0].id;
    p.setCell(row, flint, fp);
    p.setCell(row, pad, op);
    p.setSeq(flint, { mute: true });
    p.setMix(flint, { level: 0 });
    await sleep(200);
    whose(pad).click();
    await sleep(100);
    btn('Add an effect')!.click();
    await sleep(80);
    btn('Add Sidechain')!.click();
    await sleep(150);
    const sc = p.chain(pad)[0];
    ok(p.fxGet(pad, sc + '.from') === `${flint}/0` && !!btn('From: Kick'), `a new Sidechain listens to the drum machine's kick (${p.fxGet(pad, sc + '.from')})`);
    let seen = { live: false, slot: -1, heard: 0, dip: 0 };
    const swing = async () => { // loudest against quietest moment of the chord, in dB
      btn('Play')!.click();
      await sleep(1200);
      const cv = $<HTMLCanvasElement>('.fwm-fxu[data-fx=sidechain] .fwm-fxpic__live');
      const f = engineRef.current!.last!.fx!;
      let heard = 0, least = 1;
      for (let i = 0; i < 40; i++) { const s = engineRef.current!.last!.fx!.seen; heard = Math.max(heard, s[0]); least = Math.min(least, s[1]); await sleep(16); }
      seen = { live: !!cv && cv.width > 50, slot: f.slot, heard, dip: -20 * Math.log10(least) };
      let hi = 0, lo = 9;
      for (let i = 0; i < 24; i++) { const v = await master(60); hi = Math.max(hi, v); lo = Math.min(lo, v); }
      btn('Stop')!.click();
      await sleep(400);
      return 20 * Math.log10(hi / Math.max(lo, 1e-6));
    };
    p.fxSet(pad, sc + '.amount', 1);
    p.fxSet(pad, sc + '.release', 0.5);
    const pump = await swing();
    ok(seen.live && seen.heard > 0.1 && seen.dip > 6, `its picture is live: the kick's level (${seen.heard.toFixed(2)}) and the dip (${seen.dip.toFixed(1)} dB)`);
    ok(!$('.fwm-fxpic__live') && /dB/.test($('.fwm-fxpic__db')?.textContent ?? ''), `stopped: the forecast, with its dip (${$('.fwm-fxpic__db')?.textContent})`);
    p.fxSet(pad, sc + '.on', false);
    const still = await swing();
    ok(pump > still + 6, `it pumps under the muted kick (${pump.toFixed(1)} dB up and down; off: ${still.toFixed(1)} dB)`);
    // EQ, Distortion, Chorus, Phaser: every style plays, and its card fits
    const colour: string[] = [];
    let fine = true;
    for (const [kind, name] of [['distortion', 'Distortion'], ['chorus', 'Chorus'], ['phaser', 'Phaser'], ['eq', 'EQ']] as const) {
      btn('Add an effect')!.click();
      await sleep(80);
      btn(`Add ${name}`)!.click();
      await sleep(120);
      const card = () => $(`.fwm-fxu[data-fx=${kind}]`)!;
      btn('Play')!.click();
      await sleep(500);
      for (const b of kind === 'eq' ? [null] : [...card().querySelectorAll<HTMLButtonElement>('.fwm-fxu__seg[aria-label=Style] button')]) {
        b?.click();
        await sleep(150);
        const v = await master(200);
        const cut = card().scrollWidth > card().clientWidth + 1 || [...card().querySelectorAll('button')].some((x) => x.scrollWidth > x.clientWidth + 1);
        fine &&= v > 0.005 && v < 1.01 && !cut;
        colour.push(`${b?.textContent ?? name} ${v.toFixed(3)}${cut ? ' CUT' : ''}`);
      }
      btn('Stop')!.click();
      await sleep(300);
      if (kind === 'chorus') {
        [...card().querySelectorAll('button')].find((b) => b.textContent === 'Sync')!.click();
        await sleep(80);
        ok(p.fxGet(pad, p.chain(pad).at(-1) + '.sync') === true && /bar|\/\d/.test(card().querySelector('[role=slider][aria-label=Speed]')?.getAttribute('aria-valuetext') ?? ''), 'Chorus: Speed as a note length');
      }
      if (kind === 'eq') {
        const eq = p.chain(pad).at(-1)!, svg = card().querySelector<SVGSVGElement>('.fwm-eqpic svg')!;
        const pt = () => card().querySelector('[data-band=mid]')!;
        const [x, y] = mid(pt()), r = svg.getBoundingClientRect(), hz0 = Number(p.fxGet(pad, eq + '.midHz'));
        point('pointerdown', pt(), x, y);
        point('pointermove', pt(), x + r.width * 0.1, y - r.height * 0.2);
        point('pointerup', pt(), x + r.width * 0.1, y - r.height * 0.2);
        await sleep(80);
        const [nx, ny] = mid(pt());
        ok(Number(p.fxGet(pad, eq + '.mid')) > 0.6 && Number(p.fxGet(pad, eq + '.midHz')) > hz0 && Math.hypot(nx - x - r.width * 0.1, ny - y + r.height * 0.2) < 3, `EQ: the point goes where it is dragged (${pt().getAttribute('aria-valuetext')})`);
        press(pt() as unknown as HTMLElement, 'Delete');
        await sleep(60);
        ok(p.fxGet(pad, eq + '.mid') === 0.5, 'EQ: Delete puts a point back to 0 dB');
      }
      p.removeFx(pad, p.chain(pad).at(-1)!);
      await sleep(80);
    }
    ok(fine && colour.length === 11, `every style plays and fits (${colour.join(', ')})`);
    // Compressor: on an instrument, then on Master, with its live picture
    const fxu = () => $('.fwm-fxu[data-fx=compressor]');
    for (const [who, strip] of [['an instrument', pad], ['Master', 'master']]) {
      whose(strip).click();
      await sleep(120);
      btn('Add an effect')!.click();
      await sleep(80);
      btn('Add Compressor')!.click();
      await sleep(120);
      const cp = p.chain(strip).at(-1)!;
      [...fxu()!.querySelectorAll('button')].find((b) => b.textContent === 'Smooth')!.click();
      p.fxSet(strip, cp + '.smooth.threshold', 0.3);
      await sleep(80);
      ok(p.fxGet(strip, cp + '.character') === 'smooth' && !!fxu()!.querySelector('.fwm-fxpic__dash'), `${who}: Compressor, its character and its curve`);
      btn('Play')!.click();
      await sleep(900);
      let least = 1, heard = 0;
      const at = p.chain(strip).indexOf(cp) * 2;
      for (let i = 0; i < 30; i++) { const s = engineRef.current!.last!.fx!.seen; heard = Math.max(heard, s[at]); least = Math.min(least, s[at + 1]); await sleep(16); }
      const on = !!fxu()!.querySelector('.fwm-fxpic__live');
      btn('Stop')!.click();
      await sleep(400);
      ok(on && heard > 0.01 && least < 0.9, `${who}: it squeezes, live (hears ${heard.toFixed(2)}, ${(-20 * Math.log10(least)).toFixed(1)} dB)`);
      p.removeFx(strip, cp);
    }
    whose(pad).click();
    await sleep(120);
    p.fxSet(pad, sc + '.on', true);
    await sleep(80);
    btn('From: Kick')!.click();
    await sleep(80);
    btn(`${p.track(flint)!.name}: Snare`)?.click();
    await sleep(80);
    ok(/\/[1-7]$/.test(String(p.fxGet(pad, sc + '.from'))), `From: another pad can be chosen (${p.fxGet(pad, sc + '.from')})`);
  } catch (e) {
    out.push(`FAIL fx: ${String(e)}`);
  }
  ok(errs.length === 0, `no page errors (${errs.join(' | ')})`);
  await fetch('./log', { method: 'POST', body: out.join('\n') }).catch(() => {});
}

/** One tab: the Scope panel follows the master or one instrument, draws, freezes and shows a spectrum. */
async function runScope(p: Project, engineRef: { current: Engine | null }, ok: (c: boolean, l: string) => void, out: string[]) {
  const errs: string[] = [];
  window.addEventListener('error', (e) => errs.push(String(e.message)));
  const pixels = () => {
    const c = $<HTMLCanvasElement>('.fwm-scopev canvas')!;
    const d = c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data;
    let h = 0;
    for (let i = 0; i < d.length; i += 64) h = (h * 31 + d[i]) | 0;
    return h;
  };
  const peak = () => Math.max(...Array.from(engineRef.current?.last?.probe ?? [0]).map(Math.abs));
  try {
    await sleep(300);
    const a = p.addTrack(m, undefined, 0);
    const b = p.addTrack(m, undefined, 0);
    for (const st of [0, 2, 4, 6, 8, 10, 12, 14]) p.addNote(a, p.patternList(a)[0].id, { s: st, l: 2, m: 48, v: 0.9 });
    await setView('scope');
    await sleep(200);
    ok(!!$('.fwm-scopev canvas'), 'Scope is a panel view');
    btn('Sound')!.click();
    await until('engine', () => !!engineRef.current?.last);
    btn('Play')!.click();
    await sleep(800);
    ok(peak() > 0.02, `master: the engine sends the scope what you hear (peak ${peak().toFixed(3)})`);
    const h1 = pixels();
    await sleep(300);
    ok(pixels() !== h1, 'the picture moves while playing');
    const src = $<HTMLSelectElement>('[aria-label="What the scope shows"]')!;
    src.value = b; // the silent instrument
    src.dispatchEvent(new Event('change', { bubbles: true }));
    await sleep(400);
    ok(peak() < 1e-4 && /silent/.test($('.fwm-scopev__read')!.textContent ?? ''), `one instrument: Basalt 2 is silent (${peak().toFixed(5)})`);
    src.value = a;
    src.dispatchEvent(new Event('change', { bubbles: true }));
    await sleep(400);
    ok(peak() > 0.02 && /peak/.test($('.fwm-scopev__read')!.textContent ?? ''), `one instrument: Basalt plays ("${$('.fwm-scopev__read')!.textContent}")`);
    btn('Freeze')!.click();
    await sleep(100);
    const f1 = pixels();
    await sleep(400);
    ok(pixels() === f1, 'Freeze holds the picture');
    btn('Freeze')!.click();
    btn('Spectrum')!.click();
    await sleep(500);
    ok(/top -?\d+ dB/.test($('.fwm-scopev__read')!.textContent ?? ''), `spectrum shows ("${$('.fwm-scopev__read')!.textContent}")`);
    btn('Stop')!.click();
    await setView('library');
    await sleep(300);
    ok(!engineRef.current?.last?.probe, 'closing the Scope stops the probe (nothing extra sent)');
  } catch (e) {
    out.push(`FAIL scope: ${String(e)}`);
  }
  ok(errs.length === 0, `no page errors (${errs.join(' | ')})`);
  await fetch('./log', { method: 'POST', body: out.join('\n') }).catch(() => {});
}

/** One tab: Garnet's panel and neck. Chords follow the song's key and the chord type; strumming plays the right
 *  notes and is recorded; Notes mode lights the scale; keys 1–7 strum; drag across strings plucks each. */
async function runGarnet(p: Project, engineRef: { current: Engine | null }, ok: (c: boolean, l: string) => void, out: string[]) {
  // the Device panel only (the manual's pictures in the Library have a Garnet too)
  const dev = () => document.querySelector('.fwm-devwrap') ?? document;
  const errs: string[] = [];
  window.addEventListener('error', (e) => errs.push(String(e.message)));
  const heads = () => [...dev().querySelectorAll('.fwm-garnet__chords .fwm-garnet__ch b')].map((b) => b.textContent).join(' ');
  const ptr = (type: string, x: number, y: number) => {
    const el = dev().querySelector<HTMLElement>('.fwm-garnet__neck')!;
    el.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y, pointerId: 1, pointerType: 'mouse', button: 0, buttons: type === 'pointerup' ? 0 : 1, isPrimary: true }));
  };
  const peak = async (ms: number) => {
    let pk = 0;
    const t0 = performance.now();
    while (performance.now() - t0 < ms) {
      pk = Math.max(pk, ...Array.from(engineRef.current!.last!.scope).map(Math.abs));
      await sleep(25);
    }
    return pk;
  };
  try {
    await sleep(300);
    await addInst('Garnet');
    await sleep(300);
    // full size: the shell shows an instrument's keys (Garnet's neck, Opal's keys) only there, as a person sees them
    dispatchEvent(new CustomEvent('fwm:open-view', { detail: { view: 'device', full: true } }));
    await sleep(1500);
    const id = p.trackIds()[0];
    ok(!!$('.fwm-garnet'), 'Garnet shows in the Device panel');
    ok(heads() === 'C Dm Em F G Am B°', `no song key: the chords of C major (${heads()})`);
    p.setKey({ root: 4, scale: 'minor' });
    await sleep(150);
    ok(heads() === 'Em F♯° G Am Bm C D', `song key E minor: its chords (${heads()})`);
    p.setKey({ root: 0, scale: 'major' });
    await sleep(150);
    ok(!btn('Chords') && !btn('Notes'), 'no Chords / Notes switch any more: the neck always shows notes');

    btn('Sound')!.click();
    await until('engine', () => !!engineRef.current?.last);
    await sleep(300);
    ($('.fwm-garnet__chords .fwm-garnet__ch') as HTMLButtonElement).click();
    ok((await peak(700)) > 0.05, 'clicking a chord button strums it');
    ok(dev().querySelectorAll('.fwm-garnet__str.is-ringing').length >= 5, 'the strings it played are ringing');

    // the String scope is Garnet's own sound, not the master
    {
      const en = engineRef.current!;
      const mine = Number(Object.keys(en.last!.devices)[0]);
      const listen = async (ms: number) => {
        let own = 0, all = 0;
        for (const t0 = performance.now(); performance.now() - t0 < ms; await sleep(30)) {
          const l = en.last!;
          own = Math.max(own, l.own?.slot === mine ? Math.max(...Array.from(l.own.wave).map(Math.abs)) : 9);
          all = Math.max(all, ...Array.from(l.scope).map(Math.abs));
        }
        return { own, all };
      };
      const strummed = await listen(200);
      ok(strummed.own > 0.01 && strummed.own < 9, `the String scope moves with a strum (${strummed.own.toFixed(3)})`);
      en.allOff(mine);
      await until('the strings die away', () => Math.max(...Array.from(en.last!.own?.wave ?? [9]).map(Math.abs)) < 0.002, 15000);
      en.add(15, 'basalt');
      en.noteOn(15, 48, 0.9);
      await sleep(200);
      const other = await listen(400);
      ok(other.all > 0.05 && other.own < 0.003, `another instrument plays: the String scope stays flat (master ${other.all.toFixed(3)}, own ${other.own.toFixed(4)})`);
      en.remove(15);
      await sleep(200);
    }

    // Rec + Play: a strum is recorded as the chord's notes, a few ms apart
    const pat = p.cell(p.rows()[0].id, id)!;
    const before = p.notes(id, pat).length;
    btn('Record')!.click();
    btn('Play')!.click();
    await sleep(500);
    document.body.dispatchEvent(new KeyboardEvent('keydown', { code: 'Digit5', key: '5', bubbles: true })); // G
    await sleep(600);
    btn('Stop')!.click();
    btn('Record')?.click();
    await sleep(200);
    const rec = p.notes(id, pat).slice(before).map(([, n]) => n);
    const pitches = rec.map((n) => n.m).sort((a, b) => a - b).join(',');
    ok(pitches === '43,47,50,55,59,67', `key 5 strums G (320003) and Rec writes its six notes (${pitches})`);
    const starts = rec.map((n) => n.s).sort((a, b) => a - b);
    ok(starts.length === 6 && starts[5] - starts[0] > 0 && starts[5] - starts[0] < 1 /* a strum, within one step: a slow machine (the Pi, headless) stretches 13 ms gaps */ && starts[0] === Math.round(starts[0]), `strummed: the first note on the grid, the rest a few ms apart (5 gaps of 13 ms ≈ 0.53 steps at 120 BPM) (${starts.map((x) => x.toFixed(3)).join(' ')})`);

    // drag down across the strings at one fret: each string plucks once. The neck is on screen (full size, above):
    // before, this drag "passed" on a hidden 0×0 neck in a small panel, by dividing by 0.
    const r = dev().querySelector('.fwm-garnet__neck')!.getBoundingClientRect();
    ok(r.width > 50 && r.height > 50, `the neck is on screen at full size (${Math.round(r.width)}×${Math.round(r.height)})`);
    const x = r.left + (r.width * 3.5) / 13;
    const ringing0 = dev().querySelectorAll('.fwm-garnet__str.is-ringing').length;
    dev().querySelectorAll('.fwm-garnet__str').forEach((e) => e.classList.remove('is-ringing'));
    ptr('pointerdown', x, r.top + 4);
    for (let k = 1; k <= 12; k++) { ptr('pointermove', x, r.top + (r.height * k) / 12 - 2); await sleep(8); }
    ptr('pointerup', x, r.bottom - 2);
    await sleep(60);
    const rung = dev().querySelectorAll('.fwm-garnet__str.is-ringing').length;
    ok(rung >= 5 && ringing0 >= 0, `dragging down across the neck plucks the strings it crosses (${rung})`);

    // the neck: the scale lit, the root brightest; round notes without the chord guide
    if (btn('Chord guide')?.getAttribute('aria-pressed') === 'true') btn('Chord guide')!.click();
    await sleep(150);
    const r0 = dev().querySelector('.fwm-garnet__dot:not(.is-off)') as HTMLElement;
    ok(!!r0 && Math.abs(r0.offsetWidth - r0.offsetHeight) <= 8 && !dev().querySelector('.fwm-garnet__neck.is-guide'), `chord guide off: the notes are round (${r0?.offsetWidth}×${r0?.offsetHeight})`);
    const lit = dev().querySelectorAll('.fwm-garnet__dot:not(.is-off)').length;
    const roots = [...dev().querySelectorAll('.fwm-garnet__dot.is-root')].map((d) => d.textContent);
    ok(lit === 6 * 13 - dev().querySelectorAll('.fwm-garnet__dot.is-off').length && roots.length > 0 && roots.every((t) => t === 'C'), `C major lit, roots are C (${lit} lit, ${roots.length} roots)`);
    btn('Chord guide')!.click(); // back on for the guide checks below
    await sleep(100);
    ok(!!dev().querySelector('.fwm-garnet__neck.is-guide'), 'chord guide on: labelled rectangles again');

    btn('Palm mute')!.click();
    await sleep(100);
    ok(btn('Palm mute')!.getAttribute('aria-pressed') === 'true', 'Palm mute is on (a shared setting of the instrument)');
    // computer keys: the note's place on the neck lights up and its string rings
    await sleep(100);
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'a', bubbles: true }));
    await sleep(100);
    const mineDots = dev().querySelectorAll('.fwm-garnet__neck .is-mine').length;
    const ringing = dev().querySelectorAll('.fwm-garnet__str.is-ringing').length;
    document.body.dispatchEvent(new KeyboardEvent('keyup', { key: 'a', bubbles: true }));
    await sleep(100);
    ok(mineDots === 1 && ringing >= 1 && !$('.fwm-garnet__neck .is-mine'), `a computer key shows its place on the neck and rings the string (${mineDots}, ${ringing})`);
    // chord guide (Notes mode, song in C major): C → root blue + E / G; then E → Em's G and B purple
    p.setKey({ root: 0, scale: 'major' });
    await sleep(150);
    const gRoles = () => {
      const r: Record<string, Set<string>> = {};
      for (const d of dev().querySelectorAll('.fwm-garnet__neck .fwm-garnet__dot')) {
        const c = [...d.classList].find((x) => x.startsWith('is-g-'));
        if (c) (r[c.slice(5)] ??= new Set()).add(d.firstChild?.textContent ?? '');
      }
      return Object.entries(r).map(([k, v]) => `${k}:${[...v].sort().join('')}`).sort().join(' ');
    };
    const tapKey = async (k: string) => {
      document.body.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true }));
      await sleep(80);
      document.body.dispatchEvent(new KeyboardEvent('keyup', { key: k, bubbles: true }));
      await sleep(80);
    };
    await tapKey('a'); // C (A = the root of the key)
    ok(gRoles() === 'root:C second:E third:G', `guide after C: ${gRoles()}`);
    await tapKey('d'); // E
    ok(gRoles() === 'alt:BG root:C second:E', `guide after E: C stays the root, Em's G and B purple (${gRoles()})`);
    const rns = [...new Set([...dev().querySelectorAll('.fwm-garnet__rn-badge')].map((e) => e.textContent))].sort().join(' ');
    ok(rns === 'I V iii vii°', `Roman numerals on every guided note: C = I, E = iii, G = V, B = vii° (${rns})`);
    // the legend is a sentence: only when Garnet stands alone, never in the studio (UI rule 2; the shell's `alone`)
    ok(!dev().querySelector('.fwm-garnet__legend'), 'no legend sentence in the studio');
    await tapKey('g'); // G: one of the purple notes → E becomes the root
    ok(gRoles().includes('root:E'), `a purple note makes E the root (${gRoles()})`);
    ([...dev().querySelectorAll('.fwm-garnet__chords .fwm-garnet__ch')][3] as HTMLButtonElement).click(); // F
    await sleep(500);
    ok(gRoles() === 'root:F second:A third:C', `the F chord button guides like pressing F (${gRoles()})`);
    // whammy ribbon: drag to the left end dives, letting go springs back to rest
    const rib = $('.fwm-garnet [role=slider][aria-label="Whammy"]')!;
    const rr = rib.getBoundingClientRect();
    const gslot = Number(Object.keys(engineRef.current!.last!.devices)[0]);
    rib.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, clientX: rr.left + 1, clientY: rr.top + 5, pointerId: 7, buttons: 1 }));
    await until('whammy dives in the engine', () => engineRef.current!.last!.devices[gslot].eff[17] < 0.05, 2000);
    ok(true, 'whammy: pressing the left end dives (engine value ~0)');
    rib.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, clientX: rr.left + 1, clientY: rr.top + 5, pointerId: 7 }));
    await until('whammy springs back', () => engineRef.current!.last!.devices[gslot].eff[17] === 0.5, 2000);
    ok(true, 'whammy: letting go springs back to rest');
    // SEND knobs = the Mixer strip's sends, both ways
    const tid = p.trackIds()[0];
    const rev = $('.fwm-devwrap .fwm-garnet .fwm-sends [role=slider][aria-label="Reverb"]')!;
    rev.focus();
    for (let i = 0; i < 5; i++) rev.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true }));
    await sleep(100);
    ok(p.mix(tid).rev > 0, `turning Reverb on Garnet sets the Mixer send (${p.mix(tid).rev.toFixed(2)})`);
    p.setMix(tid, { dly: 0.5 });
    await sleep(150);
    const dl = $('.fwm-devwrap .fwm-garnet .fwm-sends [role=slider][aria-label="Delay"]')!;
    ok(dl.getAttribute('aria-valuenow') === '0.5' || (dl.getAttribute('aria-valuetext') ?? '').includes('50'), `the Mixer's Delay send shows on Garnet (${dl.getAttribute('aria-valuenow')} ${dl.getAttribute('aria-valuetext')})`);
  } catch (e) {
    out.push(`FAIL garnet: ${String(e)}`);
  }
  ok(errs.length === 0, `no page errors (${errs.join(' | ')})`);
  await fetch('./log', { method: 'POST', body: out.join('\n') }).catch(() => {});
}

/** One tab: "My look". Copy the brief, paste a look, try it, keep it (only in this browser, never in the
 *  shared song), see what was left out, go back to the default. */
async function runLook(doc: Y.Doc, ok: (c: boolean, l: string) => void, out: string[]) {
  const errs: string[] = [];
  window.addEventListener('error', (e) => errs.push(String(e.message)));
  const root = () => $('.fwm-root')!;
  const bg = () => getComputedStyle(root()).getPropertyValue('--fwm-bg').trim();
  const type = (el: HTMLTextAreaElement, v: string) => {
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(el, v);
    el.dispatchEvent(new Event('input', { bubbles: true }));
  };
  try {
    await sleep(300);
    const before = bg();
    await menuItem('My look');
    await sleep(100);
    ok(!!$('[role="dialog"][aria-labelledby="fwm-look-title"]'), 'My look opens');
    btn('Copy the brief')!.click();
    await sleep(300);
    const shown = $<HTMLTextAreaElement>('[aria-label^="The brief for your AI agent"]');
    ok(!!$('.fwm-look__ok') || (!!shown && shown.value.includes('--fwm-bg') && shown.value.includes('--dev-case')), 'the brief is copied (or shown to copy by hand) and names the tokens');
    const box = $<HTMLTextAreaElement>('[aria-label="Your look (CSS)"]')!;
    type(box, '& { --fwm-bg: #010203; }\n.fwm-tb { letter-spacing: 1px; }');
    await sleep(50);
    btn('Try it')!.click();
    await sleep(100);
    ok(bg() === '#010203', `Try it shows the look at once (--fwm-bg ${bg()})`);
    btn('Keep this look')!.click();
    await sleep(150);
    ok(!$('.fwm-look') && bg() === '#010203', 'Keep: the dialog closes and the look stays');
    const keys = Object.keys(localStorage).filter((k) => k.startsWith('fwm.look.'));
    ok(keys.length === 1 && localStorage.getItem(keys[0])!.includes('#010203'), `kept in this browser under this person (${keys.join(', ')})`);
    ok(!JSON.stringify(doc.toJSON()).includes('010203'), 'not in the shared song: nobody else gets it');
    ok(!!$('style[data-fwm-look]')?.textContent?.startsWith('.fwm-root {'), 'scoped to the studio (nested under .fwm-root)');
    await menuItem('My look');
    await sleep(100);
    type($<HTMLTextAreaElement>('[aria-label="Your look (CSS)"]')!, '@import url("https://example.com/x.css");\n.fwm-dev { background: url(https://example.com/w.png); }');
    await sleep(50);
    ok(/Left out:.*import.*1 link/s.test($('.fwm-look')!.textContent ?? ''), 'remote files are left out, and it says so');
    btn('Back to default')!.click();
    await sleep(150);
    // `before` can be an older look this browser kept (looks are per person, per browser), so check what matters:
    ok(bg() !== '#010203' && !$('style[data-fwm-look]'), `Back to default: the look is gone (--fwm-bg ${bg()}, was ${before})`);
    ok(Object.keys(localStorage).every((k) => !k.startsWith('fwm.look.')), 'nothing kept any more');
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await sleep(100);
    ok(!$('.fwm-look'), 'Escape closes it');
  } catch (e) {
    out.push(`FAIL look: ${String(e)}`);
  }
  ok(errs.length === 0, `no page errors (${errs.join(' | ')})`);
  await fetch('./log', { method: 'POST', body: out.join('\n') }).catch(() => {});
}

/** One tab: song arrangement cells. Drag a cell to another TRACK (same pattern; Ctrl = a separate copy),
 *  not into another instrument, Escape cancels; double-click or Delete empties a cell; all undoable. */
async function runArrange(p: Project, ok: (c: boolean, l: string) => void, out: string[]) {
  const errs: string[] = [];
  window.addEventListener('error', (e) => errs.push(String(e.message)));
  const cellEl = (row: string, track: string) => $(`[data-cell-row="${row}"][data-cell-track="${track}"]`)!;
  const mid = (el: Element) => { const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; };
  const fire = (target: EventTarget, type: string, x: number, y: number, mods: PointerEventInit = {}) =>
    target.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y, pointerId: 1, pointerType: 'mouse', button: 0, buttons: type === 'pointerup' ? 0 : 1, isPrimary: true, ...mods }));
  const dragCell = async (from: Element, to: Element, mods: PointerEventInit = {}, finish = true) => {
    const a = mid(from), b = mid(to);
    fire(from, 'pointerdown', a.x, a.y);
    for (let k = 1; k <= 8; k++) { fire(window, 'pointermove', a.x + ((b.x - a.x) * k) / 8, a.y + ((b.y - a.y) * k) / 8, mods); await sleep(16); }
    if (finish) { fire(window, 'pointerup', b.x, b.y, mods); from.dispatchEvent(new MouseEvent('click', { bubbles: true })); }
    await sleep(120);
  };
  try {
    await sleep(300);
    const t = p.addTrack(m, undefined, 0);
    const t2 = p.addTrack(m, undefined, 0);
    const drums = p.addTrack(flintManifest as DeviceManifest, undefined, 0);
    const r1 = p.rows()[0].id;
    const r2 = p.addRow();
    const r3 = p.addRow();
    await sleep(200);
    const groove = p.cell(r1, t)!;
    // a short panel: dragging to its bottom edge scrolls it
    const pb = cellEl(r1, t).closest('.fwm-pb') as HTMLElement;
    const top0 = pb.scrollTop;
    { const a = mid(cellEl(r1, t)); const r = pb.getBoundingClientRect();
      fire(cellEl(r1, t), 'pointerdown', a.x, a.y);
      for (let k = 0; k < 6; k++) { fire(window, 'pointermove', a.x, r.bottom - 10); await sleep(20); }
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      fire(window, 'pointerup', 0, 0);
      await sleep(80); }
    ok(pb.scrollHeight <= pb.clientHeight + 1 || pb.scrollTop > top0, `dragging to the edge of the panel scrolls it (${top0} → ${pb.scrollTop})`);
    // Tab with the mouse over the arrangement: it fills the window, every TRACK in view
    $('.fwm-pane[data-i="0"]')!.dispatchEvent(new PointerEvent('pointermove', { bubbles: true }));
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true }));
    await sleep(200);
    await dragCell(cellEl(r1, t), cellEl(r2, t));
    ok(p.cell(r2, t) === groove, 'drag a cell to another TRACK: the same pattern plays there');
    ok(p.cell(r1, t) === groove, 'the original stays');
    await dragCell(cellEl(r1, t), cellEl(r3, t), { ctrlKey: true });
    const c = p.cell(r3, t);
    ok(!!c && c !== groove && p.patternInfo(t, c)!.name === `${p.patternInfo(t, groove)!.name} 2`, `hold Ctrl: a separate copy (${c && p.patternInfo(t, c)?.name})`);
    p.addNote(t, groove, { s: 0, l: 1, m: 50, v: 0.9 });
    await dragCell(cellEl(r1, t), cellEl(r2, t2));
    const into = p.cell(r2, t2);
    ok(!!into && into !== groove && p.notes(t2, into).map(([, n]) => n.m).join() === p.notes(t, groove).map(([, n]) => n.m).join(),
      `into another instrument: a copy there with the same notes (${into && p.patternInfo(t2, into)?.name})`);
    const drumsBefore = p.cell(r2, drums);
    await dragCell(cellEl(r1, t), cellEl(r2, drums));
    ok(p.cell(r2, drums) === drumsBefore, 'a melody does not go into a drum machine');
    await dragCell(cellEl(r1, t), cellEl(r3, drums), {}, false);
    ok(!!$('.fwm-dragghost') && cellEl(r3, drums).classList.contains('is-drop-no') && /drum pads/.test($('.fwm-dragghost')!.textContent ?? ''),
      `while dragging: a label follows and says why not (${$('.fwm-dragghost')?.textContent})`);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await sleep(80);
    ok(!$('.fwm-dragghost'), 'Escape cancels the drag');
    fire(window, 'pointerup', 0, 0);
    cellEl(r2, t).dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
    await sleep(100);
    ok(p.cell(r2, t) === null && p.patternList(t).some((x) => x.id === groove), 'right-click empties the cell; the pattern stays with the instrument');
    btn('Undo')!.click();
    await sleep(100);
    ok(p.cell(r2, t) === groove, 'Undo puts it back');
    cellEl(r2, t).focus();
    cellEl(r2, t).dispatchEvent(new KeyboardEvent('keydown', { key: 'Delete', bubbles: true }));
    await sleep(100);
    ok(p.cell(r2, t) === null, 'Delete on a cell empties it too');
    const n = p.rows().length;
    await dragCell(cellEl(r1, t), $('[data-drop-newrow]')!);
    ok(p.rows().length === n + 1 && p.cell(p.rows()[n].id, t) === groove, 'dropped on + Add TRACK: a new TRACK plays it');
  } catch (e) {
    out.push(`FAIL arrange: ${String(e)}`);
  }
  ok(errs.length === 0, `no page errors (${errs.join(' | ')})`);
  await fetch('./log', { method: 'POST', body: out.join('\n') }).catch(() => {});
}

/** One tab: Opal's panel. It shows, plays a held chord (computer keys), presets step, Chorus and Stack reach the engine. */
async function runOpal(p: Project, engineRef: { current: Engine | null }, ok: (c: boolean, l: string) => void, out: string[]) {
  const errs: string[] = [];
  window.addEventListener('error', (e) => errs.push(String(e.message)));
  try {
    await sleep(300);
    await addInst('Opal');
    // full size: the shell shows an instrument's keys (Garnet's neck, Opal's keys) only there, as a person sees them
    dispatchEvent(new CustomEvent('fwm:open-view', { detail: { view: 'device', full: true } }));
    await sleep(1500);
    await sleep(400);
    ok(!!$('.fwm-opal') && p.trackIds().length === 1, 'Opal shows in the Device panel');
    ok(document.querySelectorAll('.fwm-opal [role=slider]').length >= 20, `every control is there (${document.querySelectorAll('.fwm-opal [role=slider]').length} dials)`);
    // the preset is one icon: its tooltip names the sound ("Preset: Warm Pad"); ‹ › are in its menu
    const screen = () => $('.fwm-devwrap .fwm-opal .fwm-presetbtn')?.getAttribute('data-tip') ?? '';
    ok(screen().includes('Warm Pad'), 'starts on Warm Pad');
    btn('Sound')?.click();
    await until('engine', () => !!engineRef.current?.last, 4000);
    for (const k of ['a', 'd', 'g']) document.body.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true }));
    let pk = 0;
    const t0 = performance.now();
    while (performance.now() - t0 < 1800) {
      pk = Math.max(pk, ...Array.from(engineRef.current!.last!.scope).map(Math.abs));
      await sleep(25);
    }
    for (const k of ['a', 'd', 'g']) document.body.dispatchEvent(new KeyboardEvent('keyup', { key: k, bubbles: true }));
    ok(pk > 0.02 && pk <= 1, `a held chord swells in (peak ${pk.toFixed(3)})`);
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'd', bubbles: true }));
    await sleep(80);
    const lit = document.querySelectorAll('.fwm-opal .fwm-keys .is-on').length;
    document.body.dispatchEvent(new KeyboardEvent('keyup', { key: 'd', bubbles: true }));
    await sleep(80);
    ok(lit === 1 && document.querySelectorAll('.fwm-opal .fwm-keys .is-on').length === 0, `a computer key lights its key on the panel while held (${lit})`);
    ($('.fwm-devwrap .fwm-opal .fwm-presetbtn') as HTMLButtonElement).click();
    await sleep(60);
    ($('.fwm-devwrap .fwm-opal [aria-label="Next sound"]') as HTMLButtonElement).click();
    await sleep(100);
    ok(screen().includes('Ensemble Strings'), `next sound: ${screen()}`);
    const slot = Number(Object.keys(engineRef.current!.last!.devices)[0]);
    ($('.fwm-opal [aria-label="Chorus I+II"]') as HTMLButtonElement).click();
    await until('chorus in engine', () => engineRef.current!.last!.devices[slot].eff[20] === 3, 2000);
    ok(true, 'Chorus I+II reaches the engine');
    ($('.fwm-opal [aria-label="Stack: 1"]') as HTMLButtonElement).click();
    await until('stack in engine', () => engineRef.current!.last!.devices[slot].eff[2] === 0, 2000);
    ok(true, 'Stack 1 reaches the engine');
    // modulation, as on Basalt: Assign LFO, click Cutoff → a route; the engine's cutoff moves
    [...document.querySelectorAll<HTMLButtonElement>('.fwm-opal .fwm-btn--assign')][0].click();
    await sleep(50);
    const cutK = $('.fwm-opal [role=slider][aria-label="Cutoff"]')!.closest('.fwm-target')!;
    ok(cutK.classList.contains('is-target'), 'Assign LFO: Cutoff becomes a target');
    cutK.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, pointerId: 1 }));
    await sleep(100);
    const st = p.deviceStore(p.trackIds()[0], deviceEntry('opal')!.manifest!)!.getState();
    ok(st.routes.some((r) => r.src === 'lfo' && r.target === 'cut'), `route LFO → Cutoff added (${st.routes.map((r) => r.src + '>' + r.target).join(',')})`);
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'a', bubbles: true }));
    const seen = new Set<string>();
    const t1 = performance.now();
    while (performance.now() - t1 < 1500) {
      seen.add(engineRef.current!.last!.devices[slot].eff[9].toFixed(2));
      await sleep(40);
    }
    document.body.dispatchEvent(new KeyboardEvent('keyup', { key: 'a', bubbles: true }));
    ok(seen.size > 4, `the engine's cutoff moves with the LFO (${seen.size} values)`);
    // Rec: Shift+Space arms; a take runs past the loop (the pattern grows instead of wrapping)
    {
      const tid = p.trackIds()[0];
      const pat = p.patternList(tid)[0].id;
      p.setCell(p.rows()[0].id, tid, pat);
      p.setPatternLen(tid, pat, 16);
      p.clearPattern(tid, pat);
      p.setBpm(240); // 1 bar = 1 s
      document.body.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', code: 'Space', shiftKey: true, bubbles: true }));
      await sleep(100);
      ok(btn('Record')?.getAttribute('aria-pressed') === 'true', 'Shift+Space arms Rec');
      btn('Play')!.click();
      await sleep(400);
      const tap = async (k: string) => {
        document.body.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true }));
        await sleep(60);
        document.body.dispatchEvent(new KeyboardEvent('keyup', { key: k, bubbles: true }));
      };
      await tap('a');
      await sleep(1400); // past the 1-bar loop point
      await tap('s');
      await sleep(100);
      const ss = p.notes(tid, pat).map(([, n]) => n.s).sort((x, y) => x - y);
      const len = p.patternInfo(tid, pat)!.len;
      ok(ss.length === 2 && ss[1] > 16 && len >= 32, `a take runs past the loop: notes at ${ss.map((x) => x.toFixed(1)).join(', ')}, pattern ${len} steps`);
      btn('Stop')!.click();
      // a length you set is kept: the take loops inside it (2 bars here) instead of growing
      await sleep(200);
      p.clearPattern(tid, pat);
      p.setPatternLen(tid, pat, 32);
      btn('Play')!.click();
      await sleep(300);
      await tap('a');
      await sleep(2300); // past the 2-bar end
      await tap('s');
      await sleep(100);
      const s2 = p.notes(tid, pat).map(([, n]) => n.s).sort((x, y) => x - y);
      ok(s2.length === 2 && s2.every((x) => x < 32) && p.patternInfo(tid, pat)!.len === 32, `a pattern with a set length keeps it: notes at ${s2.map((x) => x.toFixed(1)).join(', ')}, ${p.patternInfo(tid, pat)!.len} steps`);
      btn('Stop')!.click();
      document.body.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', code: 'Space', shiftKey: true, bubbles: true }));
      await sleep(100);
      ok(btn('Record')?.getAttribute('aria-pressed') === 'false', 'Shift+Space disarms Rec');
      // right-click = replace: the first note clears the pattern
      btn('Record')!.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
      await sleep(100);
      ok((btn('Record')?.getAttribute('aria-label') ?? '').includes('replace') && !!btn('Stop'), 'right-click arms Rec in replace mode and starts the song');
      await sleep(300);
      await tap('d');
      await sleep(100);
      ok(p.notes(tid, pat).length === 1, `replace: the take's first note cleared the pattern (${p.notes(tid, pat).length} note)`);
      btn('Stop')!.click();
      btn('Record')!.click();
      // wait for a note: song stopped + Rec armed → the first note starts the song at the pattern's start
      await sleep(300);
      p.clearPattern(tid, pat);
      document.body.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', code: 'Space', shiftKey: true, bubbles: true }));
      await sleep(100);
      ok((btn('Record')?.getAttribute('aria-label') ?? '').includes('waiting') && !!btn('Play'), 'Shift+Space while stopped: armed and waiting');
      await sleep(500);
      const tA = performance.now();
      await tap('a');
      await sleep(600);
      const playingNow = !!btn('Stop');
      const gap = performance.now() - tA;
      await tap('s');
      await sleep(100);
      const ws2 = p.notes(tid, pat).map(([, n]) => n.s).sort((x, y) => x - y);
      ok(playingNow && ws2.length === 2 && ws2[0] < 0.5 && ws2[1] > 1, `the first note started the song at step 0 (notes at ${ws2.map((x) => x.toFixed(2)).join(', ')})`);
      // in time: the second note was played ~660 ms after the first = ~10.6 steps at 240 BPM (the head start must not shift it)
      ok(Math.abs(ws2[1] - gap * 16 / 1000) <= 1.01, `the second note is in time with the first (${ws2[1]} steps for ${gap.toFixed(0)} ms)`);
      btn('Stop')?.click();
      btn('Record')!.click();
      p.setBpm(120);
      await sleep(200);
      btn('Record')!.click();
      await sleep(150);
      ok(btn('Record')?.getAttribute('aria-pressed') === 'true' && !!btn('Stop'), 'clicking Rec while stopped arms it and starts the song');
      btn('Stop')!.click();
      btn('Record')!.click();
    }
    // SEND knobs on Opal's panel, at the end of MOTION (round 11, #19; registry sendKnobs). Scoped to the
    // studio's panel (the manual's picture of Opal has them too).
    ok(!!$('.fwm-devwrap .fwm-opal .fwm-sends'), 'SEND knobs on Opal in the studio');
  } catch (e) {
    out.push(`FAIL opal: ${String(e)}`);
  }
  ok(errs.length === 0, `no page errors (${errs.join(' | ')})`);
  await fetch('./log', { method: 'POST', body: out.join('\n') }).catch(() => {});
}

/** One tab: Quartz's panel shows, a chord makes sound, presets step, Harmonics reaches the engine. */
/** Swap an instrument while the song plays: the notes keep sounding on the new one; an edited sound asks to save. */
async function runSwap(p: Project, engineRef: { current: Engine | null }, ok: (c: boolean, l: string) => void, out: string[]) {
  const errs: string[] = [];
  window.addEventListener('error', (e) => errs.push(String(e.message)));
  const peak = async (ms: number) => {
    let pk = 0;
    const t0 = performance.now();
    while (performance.now() - t0 < ms) {
      pk = Math.max(pk, ...Array.from(engineRef.current!.last!.scope).map(Math.abs));
      await sleep(25);
    }
    return pk;
  };
  const swapTo = async (from: string, to: string) => {
    ($(`.fwm-ihead [aria-label="Swap ${from}"]`) as HTMLButtonElement).click();
    await sleep(60);
    ($(`[role="menuitem"][aria-label="Swap for ${to}"]`) as HTMLButtonElement).click();
    await sleep(300);
  };
  try {
    await sleep(300);
    await addInst('Basalt');
    const id = p.trackIds()[0];
    const pat = p.patternList(id)[0].id;
    for (let s = 0; s < 16; s += 2) p.addNote(id, pat, { s, l: 1.5, m: 60, v: 0.9 });
    btn('Sound')?.click();
    await until('engine', () => !!engineRef.current?.last, 4000);
    btn('Play')?.click();
    await sleep(300);
    ok((await peak(1000)) > 0.02, 'Basalt plays the pattern');
    await swapTo('Basalt', 'Quartz');
    ok(!!$('.fwm-devwrap .fwm-quartz') && p.track(id)?.device === 'quartz' && p.trackIds().length === 1, 'the same track now shows Quartz');
    const pk = await peak(1500);
    ok(pk > 0.02 && pk <= 1, `the notes keep playing on Quartz (peak ${pk.toFixed(3)})`);
    p.deviceStore(id, deviceEntry('quartz')!.manifest!)!.setParam('cut', 0.111);
    await sleep(100);
    await swapTo('Quartz', 'Opal');
    ok(!!$('[role=alertdialog][aria-label="Save the edited Quartz sound?"]') && p.track(id)?.device === 'quartz', 'an edited sound asks to save first');
    ($('[role=alertdialog] [aria-label="Swap without saving"]') as HTMLButtonElement).click();
    await sleep(300);
    ok(p.track(id)?.device === 'opal' && !!$('.fwm-devwrap .fwm-opal'), 'swap without saving: Opal');
    ok((await peak(1500)) > 0.02, 'the notes keep playing on Opal');
    btn('Undo')?.click();
    await sleep(300);
    ok(p.track(id)?.device === 'quartz', 'Undo brings Quartz back');
    btn('Stop')?.click();
  } catch (e) {
    out.push(`FAIL swap: ${String(e)}`);
  }
  ok(errs.length === 0, `no page errors (${errs.join(' | ')})`);
  await fetch('./log', { method: 'POST', body: out.join('\n') }).catch(() => {});
}

async function runQuartz(p: Project, engineRef: { current: Engine | null }, ok: (c: boolean, l: string) => void, out: string[]) {
  const errs: string[] = [];
  window.addEventListener('error', (e) => errs.push(String(e.message)));
  try {
    await sleep(300);
    await addInst('Quartz');
    await sleep(400);
    ok(!!$('.fwm-quartz') && p.trackIds().length === 1, 'Quartz shows in the Device panel');
    btn('Sound')?.click();
    await until('engine', () => !!engineRef.current?.last, 4000);
    for (const k of ['a', 'd', 'g']) document.body.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true }));
    let pk = 0;
    const t0 = performance.now();
    while (performance.now() - t0 < 1200) {
      pk = Math.max(pk, ...Array.from(engineRef.current!.last!.scope).map(Math.abs));
      await sleep(25);
    }
    for (const k of ['a', 'd', 'g']) document.body.dispatchEvent(new KeyboardEvent('keyup', { key: k, bubbles: true }));
    ok(pk > 0.02 && pk <= 1, `a chord rings (peak ${pk.toFixed(3)})`);
    ($('.fwm-devwrap .fwm-quartz .fwm-presetbtn') as HTMLButtonElement).click(); // one icon; ‹ › in its menu
    await sleep(60);
    ($('.fwm-devwrap .fwm-quartz [aria-label="Next sound"]') as HTMLButtonElement).click();
    await sleep(100);
    ok(($('.fwm-devwrap .fwm-quartz .fwm-presetbtn')?.getAttribute('data-tip') ?? '').includes('Soft Rhodes'), 'next sound: Soft Rhodes');
    const slot = Number(Object.keys(engineRef.current!.last!.devices)[0]);
    ($('.fwm-quartz [aria-label="Harmonics: 3"]') as HTMLButtonElement).click();
    await until('harmonics in engine', () => engineRef.current!.last!.devices[slot].eff[2] === 3, 2000);
    ok(true, 'Harmonics reaches the engine');
    ok(!!$('.fwm-quartz .fwm-sends'), 'SEND knobs on Quartz');
    [...document.querySelectorAll<HTMLButtonElement>('.fwm-quartz .fwm-btn--assign')][0].click();
    await sleep(50);
    $('.fwm-quartz [role=slider][aria-label="Cutoff"]')!.closest('.fwm-target')!.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, pointerId: 1 }));
    await sleep(100);
    const qs = p.deviceStore(p.trackIds()[0], deviceEntry('quartz')!.manifest!)!.getState();
    ok(qs.routes.some((r) => r.src === 'lfo' && r.target === 'cut'), 'Quartz: Assign LFO → Cutoff adds a route');
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'a', bubbles: true }));
    const seenQ = new Set<string>();
    const tq = performance.now();
    while (performance.now() - tq < 1500) {
      seenQ.add(engineRef.current!.last!.devices[slot].eff[12].toFixed(2));
      await sleep(40);
    }
    document.body.dispatchEvent(new KeyboardEvent('keyup', { key: 'a', bubbles: true }));
    ok(seenQ.size > 3, `Quartz: the engine's cutoff moves with the LFO (${seenQ.size} values)`);
  } catch (e) {
    out.push(`FAIL quartz: ${String(e)}`);
  }
  ok(errs.length === 0, `no page errors (${errs.join(' | ')})`);
  await fetch('./log', { method: 'POST', body: out.join('\n') }).catch(() => {});
}

/**
 * Two tabs, one room: A records an Opal into a Geode through Mica's REC (its keys play the Opal while
 * armed), plays the tape, moves the thermometer, removes the tape and undoes it. B gets the tape over
 * the live channel (never through the song) and its own Geode plays it.
 */
async function runGeode(role: string, p: Project, doc: Y.Doc, engineRef: { current: Engine | null }, ok: (c: boolean, l: string) => void, out: string[]) {
  const errs: string[] = [];
  window.addEventListener('error', (e) => errs.push(String(e.message)));
  const peak = async (ms: number) => {
    let pk = 0;
    const t0 = performance.now();
    while (performance.now() - t0 < ms) {
      pk = Math.max(pk, ...Array.from(engineRef.current!.last!.scope).map(Math.abs));
      await sleep(25);
    }
    return pk;
  };
  const key = (k: string, down: boolean) => document.body.dispatchEvent(new KeyboardEvent(down ? 'keydown' : 'keyup', { key: k, bubbles: true }));
  const geodeId = () => p.tracks().find((t) => t.device === 'geode')?.id;
  try {
    await sleep(400);
    if (role === 'ga') {
      await addInst('Opal');
      await sleep(300);
      await addInst('Geode');
      await sleep(400);
      ok(!!$('.fwm-geode canvas') && !!geodeId(), 'Geode shows in the Device panel with its room');
      ok(document.querySelectorAll('.fwm-devwrap .fwm-geode__dock button[data-id]').length === 10, 'the dock has its ten icons');
      btn('Sound')?.click();
      await until('engine', () => !!engineRef.current?.last, 4000);
      const gid = geodeId()!;
      ($('.fwm-devwrap .fwm-geode__dock [data-id="mica"]') as HTMLButtonElement).click();
      await sleep(200);
      const sel = $('.fwm-geode__note select') as HTMLSelectElement | null;
      ok(!!sel && [...sel.options].some((o) => o.textContent === 'Opal'), "Mica's menu offers the Opal as input");
      ($('[aria-label="Rec: wait for sound, then record"]') as HTMLButtonElement).click();
      await sleep(300);
      ok(($('.fwm-geode__note') as HTMLElement).textContent!.includes('Waiting for sound'), 'REC waits for sound');
      for (const k of ['a', 'd', 'g']) key(k, true);
      await sleep(1300);
      for (const k of ['a', 'd', 'g']) key(k, false);
      await sleep(400);
      ok(($('.fwm-geode__note') as HTMLElement).textContent!.includes('Recording'), `the keys played the Opal and it records (${$('.fwm-geode__note')!.textContent})`);
      ($('[aria-label="Stop recording"]') as HTMLButtonElement).click();
      await until('tape on the track', () => !!p.tape(gid), 4000);
      const meta = p.tape(gid)!;
      ok(meta.frames / meta.sr > 0.8 && meta.frames / meta.sr < 4, `a tape of ${(meta.frames / meta.sr).toFixed(2)} s is on the track (${meta.name})`);
      await sleep(400);
      const slot = Number(Object.entries(engineRef.current!.last!.devices).find(([, d]) => d.eff.length === deviceEntry('geode')!.manifest!.params.length)![0]);
      key('a', true);
      const pk = await peak(700);
      const viz = engineRef.current!.last!.devices[slot].viz;
      key('a', false);
      ok(pk > 0.02 && pk <= 1, `the Geode plays the tape (peak ${pk.toFixed(3)})`);
      ok(!!viz && viz[3] >= 0, `the panel sees the voice (note ${viz?.[3]})`);
      {
        // grains: their events reach the panel (sparks, the film strip)
        key('a', true);
        let ev = 0;
        const t0 = performance.now();
        while (performance.now() - t0 < 600) {
          ev = Math.max(ev, engineRef.current!.last!.devices[slot].viz?.[19] ?? 0);
          await sleep(20);
        }
        key('a', false);
        ok(ev > 0, `grain events reach the panel (${ev} in one tick)`);
      }
      // the thermometer eases in the engine (the same for everyone)
      const st = p.deviceStore(gid, deviceEntry('geode')!.manifest!)!;
      st.setParam('temp', 0);
      await sleep(250);
      const mid = engineRef.current!.last!.devices[slot].eff[0];
      await sleep(1800);
      const end = engineRef.current!.last!.devices[slot].eff[0];
      ok(mid > 0.05 && mid < 0.55 && end < 0.03, `the thermometer moves slowly (${mid.toFixed(2)} after 0.25 s, ${end.toFixed(2)} after 2 s)`);
      st.setParam('px', 0.1);
      await until('Mica moved', () => engineRef.current!.last!.devices[slot].eff[19] < 0.2, 3000);
      ok(true, 'placing Mica reaches the engine');
      ($('[aria-label="Play the tape"]') as HTMLButtonElement).click();
      await until('tape plays', () => (engineRef.current!.last!.devices[slot].viz?.[0] ?? -1) >= 0, 2000);
      ok(true, "Mica's PLAY plays the tape on its own");
      ($('[aria-label="Trash: remove the tape"]') as HTMLButtonElement).click();
      await sleep(100);
      ok(!p.tape(gid), 'REMOVE empties her memory');
      btn('Undo')?.click();
      await sleep(100);
      ok(p.tape(gid)?.hash === meta.hash, 'Undo brings the tape back');
      // a file: a 0.5 s WAV through the FILE button
      {
        const sr = 22050, n = sr / 2, b = new DataView(new ArrayBuffer(44 + n * 2));
        const w = (o: number, t: string) => [...t].forEach((ch, i) => b.setUint8(o + i, ch.charCodeAt(0)));
        w(0, 'RIFF'); b.setUint32(4, 36 + n * 2, true); w(8, 'WAVEfmt '); b.setUint32(16, 16, true); b.setUint16(20, 1, true); b.setUint16(22, 1, true);
        b.setUint32(24, sr, true); b.setUint32(28, sr * 2, true); b.setUint16(32, 2, true); b.setUint16(34, 16, true); w(36, 'data'); b.setUint32(40, n * 2, true);
        for (let i = 0; i < n; i++) b.setInt16(44 + i * 2, Math.round(Math.sin((2 * Math.PI * 330 * i) / sr) * 12000), true);
        const dt = new DataTransfer();
        dt.items.add(new File([b.buffer], 'beep.wav', { type: 'audio/wav' }));
        const fi = $('.fwm-geode input[type=file]') as HTMLInputElement;
        fi.files = dt.files;
        fi.dispatchEvent(new Event('change', { bubbles: true }));
        await until('file tape', () => (p.tape(gid)?.name ?? '').startsWith('beep'), 4000);
        ok(Math.abs(p.tape(gid)!.frames / p.tape(gid)!.sr - 0.5) < 0.1, `an audio file becomes the tape (${p.tape(gid)!.name}, ${p.tape(gid)!.sr} Hz)`);
      }
      ok(true, `engine sample rate ${engineRef.current!.context.sampleRate} Hz`);
      await sleep(4000); // let B finish
    } else {
      await until('a Geode with a tape', () => !!geodeId() && !!p.tape(geodeId()!), 40000);
      btn('Sound')?.click();
      await until('engine', () => !!engineRef.current?.last, 4000);
      const gid = geodeId()!;
      const hash = p.tape(gid)!.hash;
      await until('geode slot', () => Object.values(engineRef.current!.last!.devices).some((d) => d.eff.length === deviceEntry('geode')!.manifest!.params.length), 4000);
      const slot = Number(Object.entries(engineRef.current!.last!.devices).find(([, d]) => d.eff.length === deviceEntry('geode')!.manifest!.params.length)![0]);
      await sleep(1500); // the tape arrives in pieces, then loads
      engineRef.current!.noteOn(slot, 60, 0.9);
      const pk = await peak(700);
      engineRef.current!.noteOff(slot, 60);
      ok(pk > 0.02, `B's Geode plays the tape it got from A (peak ${pk.toFixed(3)}, ${hash})`);
      const size = (await import('yjs')).encodeStateAsUpdate(doc).length;
      ok(size < 60000, `the sound never went into the song (doc ${size} bytes)`);
    }
  } catch (e) {
    out.push(`FAIL ${role}: ${String(e)}`);
  }
  ok(errs.length === 0, `no page errors (${errs.join(' | ')})`);
  await fetch('./log', { method: 'POST', body: out.join('\n') }).catch(() => {});
}

/** One tab, reloaded: a tape comes back from this browser (IndexedDB) with nobody else in the room. */
async function runGeodeKeep(p: Project, engineRef: { current: Engine | null }, ok: (c: boolean, l: string) => void, out: string[]) {
  const errs: string[] = [];
  window.addEventListener('error', (e) => errs.push(String(e.message)));
  try {
    await sleep(400);
    if (!sessionStorage.getItem('fwm.e2e.gp')) {
      await addInst('Geode');
      await sleep(300);
      ($('.fwm-devwrap .fwm-geode__dock [data-id="mica"]') as HTMLButtonElement).click();
      await sleep(200);
      ($('[aria-label="Load the demo tape"]') as HTMLButtonElement).click();
      const gid = p.tracks().find((t) => t.device === 'geode')!.id;
      await until('tape', () => !!p.tape(gid), 3000);
      await sleep(1200); // IndexedDB and the doc's local save
      sessionStorage.setItem('fwm.e2e.gp', '1');
      location.reload();
      return;
    }
    sessionStorage.removeItem('fwm.e2e.gp');
    btn('Sound')?.click();
    await until('engine', () => !!engineRef.current?.last, 4000);
    await until('geode slot', () => Object.values(engineRef.current!.last!.devices).some((d) => d.eff.length === deviceEntry('geode')!.manifest!.params.length), 4000);
    const slot = Number(Object.entries(engineRef.current!.last!.devices).find(([, d]) => d.eff.length === deviceEntry('geode')!.manifest!.params.length)![0]);
    await sleep(1200);
    engineRef.current!.noteOn(slot, 60, 0.9);
    let pk = 0;
    const t0 = performance.now();
    while (performance.now() - t0 < 700) {
      pk = Math.max(pk, ...Array.from(engineRef.current!.last!.scope).map(Math.abs));
      await sleep(25);
    }
    engineRef.current!.noteOff(slot, 60);
    ok(pk > 0.02, `after a reload the tape comes back from this browser, alone in the room (peak ${pk.toFixed(3)})`);
  } catch (e) {
    out.push(`FAIL gp: ${String(e)}`);
  }
  ok(errs.length === 0, `no page errors (${errs.join(' | ')})`);
  await fetch('./log', { method: 'POST', body: out.join('\n') }).catch(() => {});
}

/** Geode's rug, door and mirror: drag them in the room (real pointer events on the canvas). */
/** VA_BEER (`?e2e=vabeer`): every kind of object in the bar answers the pointer, in its panel and at full size (the
 *  bar's pixels are not the screen's: Fit scales it); the tiles, the links (drop a box, the icon's depth, remove),
 *  the sound (the engine plays, the bar sees it), and no label on the board. */
async function runVaBeer(p: Project, engineRef: { current: Engine | null }, ok: (c: boolean, l: string) => void, out: string[]) {
  const errs: string[] = [];
  window.addEventListener('error', (e) => errs.push(String(e.message)));
  const key = (k: string, down: boolean) => document.body.dispatchEvent(new KeyboardEvent(down ? 'keydown' : 'keyup', { key: k, bubbles: true }));
  try {
    await sleep(400);
    await addInst('VA_BEER');
    await sleep(600);
    const vid = p.tracks().find((t) => t.device === 'vabeer')!.id;
    const man = deviceEntry('vabeer')!.manifest!;
    const dev = () => p.deviceStore(vid, man)!;
    const val = (id: string) => dev().getState().params[id] ?? man.params.find((q) => q.id === id)!.default;
    type BarT = { hint(): boolean; spots: Record<string, { x: number; y: number }>; labels(): { x: number; y: number; w: number; h: number; text: string }[]; board: { x: number; y: number; w: number; h: number }; geo(): { frontY: number } };
    const cv = () => $('.fwm-devwrap canvas[aria-label="The bar: drag or click anything"]') as HTMLCanvasElement & { fwmBar?: BarT };
    await until('the bar', () => !!cv()?.fwmBar && cv().clientWidth > 0, 3000);
    const scr = (x: number, y: number) => { const r = cv().getBoundingClientRect(); return [r.left + (x / 1600) * r.width, r.top + (y / 900) * r.height]; };
    const ev = (type: string, x: number, y: number) => { const [cx, cy] = scr(x, y); cv().dispatchEvent(new PointerEvent(type, { bubbles: true, clientX: cx, clientY: cy, pointerId: 9, button: 0, buttons: type === 'pointerup' ? 0 : 1 })); };
    const frame = () => sleep(120); // hit regions are rebuilt every frame
    const drag = async (from: { x: number; y: number }, dx: number, dy: number) => { // in bar pixels
      ev('pointerdown', from.x, from.y);
      for (let i = 1; i <= 6; i++) { ev('pointermove', from.x + (dx * i) / 6, from.y + (dy * i) / 6); await sleep(16); }
      ev('pointerup', from.x + dx, from.y + dy);
      await frame();
    };
    const spot = (k: string) => cv().fwmBar!.spots[k];
    const tileNames = () => [...document.querySelectorAll('.fwm-devwrap .fwm-vabeer__tiles button span')].map((x) => x.textContent);
    for (const where of ['in its panel', 'full size'] as const) {
      if (where === 'full size') {
        dispatchEvent(new CustomEvent('fwm:open-view', { detail: { view: 'device', full: true } }));
        await sleep(1500);
      }
      dev().load({ params: {}, routes: [] });
      await frame();
      out.push(`INFO vabeer: ${where}, bar drawn at ×${(cv().getBoundingClientRect().width / 1600).toFixed(2)} of its pixels`);
      const chk = async (what: string, id: string, k: string, dx: number, dy: number, dir: number) => {
        await frame();
        const v0 = val(id);
        await drag(spot(k), dx, dy);
        const v1 = val(id);
        ok(Math.sign(v1 - v0) === dir, `${where}: ${what} (${id} ${v0.toFixed(2)} → ${v1.toFixed(2)})`);
      };
      { const g = spot('organ10'); for (let i = 0; i < 20 && !cv().fwmBar!.hint(); i++) { ev('pointermove', g.x, g.y); await frame(); } ok(cv().fwmBar!.hint(), `${where}: ⋯ on the organ under the pointer`); }
      await chk('the left meter\'s bar down = quieter', 'v1', 'meter0', 0, 60, -1);
      await chk('the right sunglasses sideways = brighter', 'cut2', 'glasses1', 90, 0, 1);
      await chk('the left sunglasses up the forehead = drier', 'wet1', 'glasses0', 0, -60, -1);
      await chk('the left heart up = more of its effect', 'a1', 'organ01', 0, -50, 1);
      await chk('the right brain down = less of its effect', 'b2', 'organ12', 0, 40, -1);
      // a click on an organ: the effects as tiles; picking one sets it
      await frame();
      await drag(spot('organ10'), 0, 0);
      ok(tileNames().length === 7 && tileNames()[6] === 'Rowdy', `${where}: a click on the right stomach shows the effects (${tileNames().join(', ')})`);
      ([...document.querySelectorAll('.fwm-devwrap .fwm-vabeer__tiles button')][6] as HTMLButtonElement)?.click();
      await frame();
      ok(Math.round(val('b0fx')) === 6 && !tileNames().length, `${where}: picking Rowdy puts it in the right stomach, the tiles close`);
      // links: drop LFO 1 on the left heart, its icon's depth, double-click removes it
      await frame();
      { const b = spot('boxl1'), o = spot('organ01'); await drag(b, o.x - b.x, o.y - b.y); }
      const rs = () => dev().getState().routes;
      ok(rs().some((r) => r.src === 'l1' && r.target === 'a1'), `${where}: dropping LFO 1 on the left heart links them`);
      await frame();
      const ic = spot('iconl1a10');
      ok(!!ic && ic.x < 800, `${where}: the link's icon sits by the left heart's label, on the left`);
      if (ic) {
        const d0 = rs().find((r) => r.target === 'a1')!.depth;
        await drag(ic, 0, -40);
        const d1 = rs().find((r) => r.target === 'a1')?.depth ?? 0;
        ok(d1 > d0, `${where}: the icon dragged up = more (${d0.toFixed(2)} → ${d1.toFixed(2)})`);
        await frame();
        const ic2 = spot('iconl1a10'), [cx, cy] = scr(ic2.x, ic2.y);
        cv().dispatchEvent(new MouseEvent('dblclick', { bubbles: true, clientX: cx, clientY: cy }));
        await frame();
        ok(!rs().some((r) => r.target === 'a1'), `${where}: a double-click on the icon removes the link`);
      }
      // a thing with two drag-able values: a menu; one without text: its icon by the box
      await frame();
      { const b = spot('boxe2'), g = spot('glasses0'); await drag(b, g.x - b.x, g.y - b.y); }
      ok(tileNames().join() === 'L tint,L cutoff', `${where}: ENV 2 dropped on the left sunglasses asks which (${tileNames().join(' / ')})`);
      ([...document.querySelectorAll('.fwm-devwrap .fwm-vabeer__tiles button')][1] as HTMLButtonElement)?.click();
      await frame(); await frame();
      ok(rs().some((r) => r.src === 'e2' && r.target === 'cut1') && !!spot('icone2cut1box'), `${where}: … cutoff: linked, its icon by the ENV 2 box`);
      // a button cannot be linked
      await frame();
      { const b = spot('boxl2'), G = cv().fwmBar!.geo(); await drag(b, 800 - b.x, G.frontY + 78 - b.y); }
      ok(!rs().some((r) => r.src === 'l2'), `${where}: a button (the merge picker) cannot be linked`);
      if (where === 'full size') {
        dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
        await sleep(900);
      }
    }
    // no label on the board, however close or tipsy they are
    { const bad: string[] = [], B = cv().fwmBar!.board;
      for (const dist of [0, 0.3, 0.5, 0.8, 1]) for (const t of [0, 1]) {
        dev().setParam('dist', dist); dev().setParam('d1t', t); dev().setParam('d2t', t);
        await sleep(150);
        for (const r of cv().fwmBar!.labels()) if (r.x < B.x + B.w && r.x + r.w > B.x && r.y < B.y + B.h && r.y + r.h > B.y) bad.push(`${r.text} at closeness ${dist}`);
      }
      ok(!bad.length, 'no label on the board' + (bad.length ? ': ' + [...new Set(bad)].join(', ') : '')); }
    // the sound: the engine plays VA_BEER and the bar sees it
    dev().load({ params: {}, routes: [] });
    ok(!!engineRef.current, 'the first touch in the bar started the sound');
    if (!engineRef.current) btn('Sound')?.click();
    await until('engine', () => !!engineRef.current?.last, 4000);
    await sleep(300);
    await until('VA_BEER in the engine', () => Object.values(engineRef.current!.last!.devices).some((d) => d?.eff.length === man.params.length), 4000);
    const slot = Number(Object.entries(engineRef.current!.last!.devices).find(([, d]) => d?.eff.length === man.params.length)![0]);
    out.push(`INFO vabeer: slot ${slot}`);
    key('a', true);
    let pk = 0, cnt = 0, wave = 0;
    const t0 = performance.now();
    while (performance.now() - t0 < 800) {
      const L = engineRef.current!.last!;
      pk = Math.max(pk, ...Array.from(L.scope).map(Math.abs));
      const v = L.devices[slot]?.viz;
      if (v) { cnt = Math.max(cnt, v[4]); for (let i = 18; i < 146; i++) wave = Math.max(wave, Math.abs(v[i])); }
      await sleep(30);
    }
    key('a', false);
    ok(pk > 0.02 && pk <= 1, `the keys play VA_BEER (peak ${pk.toFixed(3)})`);
    ok(cnt >= 1 && wave > 0.05, `the bar sees the voice and its waves (voices ${cnt}, wave ${wave.toFixed(2)})`);
  } catch (e) {
    out.push(`FAIL vabeer: ${String(e)}`);
  }
  ok(errs.length === 0, `no page errors (${errs.join(' | ')})`);
  await fetch('./log', { method: 'POST', body: out.join('\n') }).catch(() => {});
}

async function runGeodeObjects(p: Project, engineRef: { current: Engine | null }, ok: (c: boolean, l: string) => void, out: string[]) {
  const errs: string[] = [];
  window.addEventListener('error', (e) => errs.push(String(e.message)));
  try {
    await sleep(400);
    await addInst('Geode');
    await sleep(600);
    const gid = p.tracks().find((t) => t.device === 'geode')!.id;
    const store = () => p.deviceStore(gid, deviceEntry('geode')!.manifest!)!.getState().params;
    const cv = $('.fwm-devwrap canvas[aria-label="Mica\'s room"]') as HTMLCanvasElement & { fwmRoom?: { spots(): Record<string, [number, number]>; boxes(): Record<string, { x: number; y: number; w: number; h: number }>; mica: { x: number; y: number; u: number } | null; wall: { poly: [number, number][] } | null } };
    await until('the room', () => !!cv.fwmRoom && cv.clientWidth > 0, 3000);
    const spot = (k: string): [number, number] => {
      const R = cv.fwmRoom!, b = R.boxes()[k];
      if (k === 'clock') return [b.x + b.w / 2, b.y + b.h * 0.16]; // the hand at twelve
      if (k === 'pendulum') return [b.x + b.w * 0.6, b.y + b.h * 0.6];
      if (k === 'mica') return [R.mica!.x, R.mica!.y - R.mica!.u * 0.6];
      if (k === 'film') { const q = R.wall!.poly; return [q[0][0] * 0.7 + q[1][0] * 0.3, (q[0][1] + q[1][1] + q[2][1] + q[3][1]) / 4]; }
      return b ? [b.x + b.w / 2, b.y + b.h / 2] : R.spots()[k];
    };
    const at = (k: string) => {
      // spots are in the room's own pixels; the studio scales the instrument (Fit), so map them to the screen
      const r = cv.getBoundingClientRect(), [x, y] = spot(k);
      return [r.left + (x * r.width) / cv.clientWidth, r.top + (y * r.height) / cv.clientHeight];
    };
    const drag = async (k: string, dx: number, dy: number, during?: () => Promise<void>) => { // dx, dy: in room pixels, like the spots
      const [x, y] = at(k);
      const z = cv.getBoundingClientRect().width / cv.clientWidth;
      dx *= z; dy *= z;
      const ev = (type: string, cx: number, cy: number) => cv.dispatchEvent(new PointerEvent(type, { bubbles: true, clientX: cx, clientY: cy, pointerId: 7, button: 0, buttons: type === 'pointerup' ? 0 : 1 }));
      ev('pointerdown', x, y);
      for (let i = 1; i <= 6; i++) {
        ev('pointermove', x + (dx * i) / 6, y + (dy * i) / 6);
        await sleep(20);
      }
      await during?.();
      ev('pointerup', x + dx, y + dy);
      await sleep(150);
    };
    const dev = () => p.deviceStore(gid, deviceEntry('geode')!.manifest!)!;
    // a tape in her memory, and the sound on: she sings while held
    btn('Sound')?.click();
    await until('engine', () => !!engineRef.current?.last, 12000);
    ($('.fwm-devwrap .fwm-geode__dock [data-id="mica"]') as HTMLButtonElement).click();
    await sleep(200);
    ($('[aria-label="Load the demo tape"]') as HTMLButtonElement).click();
    await until('tape', () => !!p.tape(gid), 3000);
    ($('.fwm-devwrap .fwm-geode__dock [data-id="mica"]') as HTMLButtonElement).click();
    await sleep(1500);
    const notes = () => { // how many voices sing, in the engine
      const d = Object.values(engineRef.current!.last!.devices).find((q) => q?.eff.length === deviceEntry('geode')!.manifest!.params.length);
      return d?.viz ? [0, 1, 2, 3, 4, 5, 6, 7].filter((i) => d.viz![3 + i * 2] >= 0 && d.viz![4 + i * 2] > 0.01).length : -1;
    };
    // twice: in its panel, then full size. The studio scales the instrument (Fit), so the room's pixels and the
    // screen's differ; at full size on a big screen by ×1.7. Drags must still land on the objects.
    for (const where of ['in its panel', 'full size'] as const) {
    if (where === 'full size') {
      dispatchEvent(new CustomEvent('fwm:open-view', { detail: { view: 'device', full: true } }));
      await sleep(1800);
      dev().setParam('rug', 0); dev().setParam('width', 0.5); dev().setParam('mode', 0);
      await sleep(200);
    }
    const k = (cv.getBoundingClientRect().width / cv.clientWidth).toFixed(2);
    out.push(`INFO gobj: ${where}, room drawn at ×${k}`);
    const r0 = store().rug ?? 0;
    await drag('rug', 140, 30);
    ok((store().rug ?? 0) > r0 + 0.2, `dragging the rug's corner out makes it bigger (${r0.toFixed(2)} → ${(store().rug ?? 0).toFixed(2)})`);
    await drag('mirror', 120, 0);
    ok((store().width ?? 0.5) > 0.9, `dragging the mirror right widens the sound (width ${(store().width ?? 0).toFixed(2)})`);
    const m0 = Math.round(store().mode ?? 0);
    await drag('mirror', 0, 0);
    ok(Math.round(store().mode ?? 0) === 1 && m0 !== 1, 'a click on the mirror plays the tape backwards');
    await drag('mirror', 0, 0);
    ok(Math.round(store().mode ?? 0) === 0, 'another click: forwards again');
    await drag('door', -400, 0);
    const mix = p.mix(gid);
    ok(mix.rev > 0.7 && mix.dly > 0.4, `pulling the door left opens it: the SEND knobs go up (reverb ${mix.rev.toFixed(2)}, delay ${mix.dly.toFixed(2)})`);
    await drag('door', 400, 0);
    ok(p.mix(gid).rev < 0.05, `pushing it back closes it (reverb ${p.mix(gid).rev.toFixed(2)})`);
    ok(!$('.fwm-devwrap .fwm-perf'), `${where}: no piano keys`);
    for (const [id, v] of [['breath', 0.5], ['speed', 2 / 3], ['wow', 0.15], ['freeze', 0], ['gsize', 0.35], ['gdens', 0.4], ['spread', 0.3], ['shim', 0]] as const) dev().setParam(id, v);
    await sleep(300);
    const val = (id: string) => store()[id];
    { const b = cv.fwmRoom!.boxes().clock, r = b.h * 0.34;
      await drag('clock', r, r);
      const st = val('speed') * 36 - 24;
      ok(Math.abs(st - 3) < 0.01, `turning the clock's hand from 12 to 3 = three semitones faster (${st.toFixed(2)})`); }
    await drag('clock', 0, 0);
    ok(Math.abs(val('speed') - 2 / 3) < 0.001, 'a click on the clock: the tape\'s own speed again');
    await drag('clock', 0, 0);
    ok(Math.abs(val('speed') - 1 / 3) < 0.001, 'and another: half speed');
    dev().setParam('speed', 2 / 3);
    await drag('pendulum', 70, 0);
    ok(val('wow') > 0.5, `pulling the pendulum aside = more wobble (${val('wow').toFixed(2)})`);
    await drag('plant', 60, -60);
    ok(val('gdens') > 0.65 && val('spread') > 0.5, `growing the plant up and sideways = more grains, more spread (${val('gdens').toFixed(2)}, ${val('spread').toFixed(2)})`);
    let held = 0;
    await drag('mica', 0, 0, async () => { await sleep(500); held = notes(); });
    ok(held === 1, `she sings while you hold her (${held} voice)`);
    ok(!$('.fwm-geode__menu'), 'and her memory stays closed');
    dev().setParam('breath', 0.05);
    await until('she is quiet again', () => notes() === 0, 8000);
    dev().setParam('breath', 0.5);
    const pos0 = val('pos') ?? 0;
    await drag('film', -30, 0, async () => { await sleep(400); held = notes(); });
    ok(held === 1 && Math.abs((val('pos') ?? 0) - pos0) > 0.02, `the film strip plays under your hand (${held} voice, position ${pos0.toFixed(2)} → ${(val('pos') ?? 0).toFixed(2)})`);
    dev().setParam('breath', 0.05);
    await until('it stops with your hand', () => notes() === 0, 8000);
    ok(true, 'and it stops when you let go');
    dev().setParam('pos', 0);
    }
  } catch (e) {
    out.push(`FAIL gobj: ${String(e)}`);
  }
  ok(errs.length === 0, `no page errors (${errs.join(' | ')})`);
  await fetch('./log', { method: 'POST', body: out.join('\n') }).catch(() => {});
}

/** The Library (manual): every page's numbered spots find their control on the real panel. */
async function runManual(ok: (c: boolean, l: string) => void, out: string[]) {
  const errs: string[] = [];
  window.addEventListener('error', (e) => errs.push(String(e.message)));
  try {
    await sleep(600);
    const names = [...document.querySelectorAll('.fwm-man__card[aria-label]')].map((c) => c.getAttribute('aria-label')!);
    ok(names.length >= 6, `the manual shows every instrument (${names.length})`);
    for (const n of names) {
      ($(`.fwm-man__card[aria-label="${n}"]`) as HTMLButtonElement).click();
      await sleep(500);
      const tabs = [...document.querySelectorAll<HTMLButtonElement>('.fwm-man__tabs button')];
      const missing: string[] = [];
      for (const t of tabs) {
        t.click();
        await sleep(900);
        const want = document.querySelectorAll('.fwm-man__notes li').length;
        const got = document.querySelectorAll('.fwm-man__spot').length;
        if (got < want) { const have = [...document.querySelectorAll('.fwm-man__spot')].map((b) => b.getAttribute('aria-label')!.split(': ')[1]); missing.push(`${t.textContent}: missing ${[...document.querySelectorAll('.fwm-man__notes li b')].map((b) => b.textContent!).filter((x) => !have.includes(x)).join(', ')}`); }
      }
      ok(!missing.length, `${n}: every spot is on the panel ${missing.join(' | ')}`);
      btn('All instruments')?.click(); // an icon since round 8
      await sleep(300);
    }
  } catch (e) {
    out.push(`FAIL manual: ${String(e)}`);
  }
  ok(errs.length === 0, `no page errors (${errs.join(' | ')})`);
  await fetch('./log', { method: 'POST', body: out.join('\n') }).catch(() => {});
}

/** The instrument checker (issue #24, docs/INSTRUMENT-CONTRACT.md): every instrument, in a small panel and at full
 *  size, at the screen size the runner set. Failures name the clause they break, so a new instrument (by a person
 *  or an AI) learns what to fix without a review round:
 *   G1  it fits and fills: the instrument's parts cover ≥ 90 % of its panel's width or height (scaled, never reflowed)
 *   N1  nothing sticks out: no visible part outside the panel, or outside the instrument's own box
 *   N4  no sentences on the face: words only as labels, values and tooltips
 *  `&info`: report only (INFO instead of FAIL), e.g. at 800×480 until roadmap step 4. */
async function runCheck(ok: (c: boolean, l: string) => void, out: string[]) {
  const errs: string[] = [];
  window.addEventListener('error', (e) => errs.push(String(e.message) + ' [after: ' + (out.at(-1) ?? '').slice(0, 90) + ']'));
  const infoOnly = new URLSearchParams(location.search).has('info');
  const report1 = (c: boolean, l: string) => { if (infoOnly) out.push(`INFO check: ${c ? 'ok' : 'would fail'}: ${l}`); else ok(c, l); };
  const report = report1;
  const visible = (el: Element) => {
    const r = el.getBoundingClientRect();
    if (r.width < 1 || r.height < 1) return false;
    const cs = getComputedStyle(el);
    return cs.visibility !== 'hidden' && cs.display !== 'none' && Number(cs.opacity) > 0.05;
  };
  const name = (el: Element) => {
    const c = typeof el.className === 'string' ? el.className.split(' ').filter(Boolean)[0] : '';
    return el.tagName.toLowerCase() + (c ? '.' + c : '') + (el.getAttribute('aria-label') ? `[${el.getAttribute('aria-label')}]` : '');
  };
  /** Clipped on purpose inside the face (a scroll area, the neck): an ancestor strictly inside the instrument clips it.
   *  (Stopping at the panel instead made N1 check nothing: the Fit box clips everything. The self-test caught it.) */
  const clippedInside = (el: Element, stop: Element) => {
    for (let a = el.parentElement; a && a !== stop; a = a.parentElement) {
      const o = getComputedStyle(a);
      if (o.overflow !== 'visible' || o.overflowX !== 'visible' || o.overflowY !== 'visible') return true;
    }
    return false;
  };
  let report2: typeof report | null = null; // the self-test listens in
  /** G2: the badge's corner is free. Nothing a person reads or uses (text, a control, a picture) lies under the panel's
   *  badge (👁, back, instrument, people), whatever its width. A big picture the badge floats over is a backdrop. */
  const badgeFree = (pane: Element, tag: string) => {
    const report = report2 ?? report1;
    const ph = pane.querySelector(':scope > .fwm-ph');
    if (!ph || !visible(ph)) return report(false, `G2 the panel has its badge (${tag})`);
    const B = ph.getBoundingClientRect();
    const under: string[] = [];
    const hits = (r: DOMRect | { left: number; top: number; right: number; bottom: number }) => Math.min(r.right, B.right) - Math.max(r.left, B.left) > 2 && Math.min(r.bottom, B.bottom) - Math.max(r.top, B.top) > 2;
    // what shows of a box: cut by every ancestor that clips (a scrolled list's rows above its top are not on screen)
    const shown = (el: Element, r: DOMRect) => {
      let b = { left: r.left, top: r.top, right: r.right, bottom: r.bottom };
      for (let a = el.parentElement; a && a !== pane; a = a.parentElement) {
        const o = getComputedStyle(a);
        if (o.overflowX === 'visible' && o.overflowY === 'visible') continue;
        const c = a.getBoundingClientRect();
        b = { left: Math.max(b.left, c.left), top: Math.max(b.top, c.top), right: Math.min(b.right, c.right), bottom: Math.min(b.bottom, c.bottom) };
      }
      return b;
    };
    const area = B.width * B.height;
    for (const el of pane.querySelectorAll('*')) {
      if (ph.contains(el) || !visible(el)) continue;
      if (el.closest('svg') !== el && el.closest('svg')) continue; // an svg counts as one picture
      if (el.matches('button, input, select, textarea, a, img, [role=button], [role=slider]')) { if (hits(shown(el, el.getBoundingClientRect()))) under.push(name(el)); continue; }
      if (el.matches('svg, canvas')) {
        // a picture the badge floats over (Geode's room) is a backdrop; a small one (an icon, a meter) must be clear
        const r = el.getBoundingClientRect();
        if (r.width * r.height < 6 * area && hits(shown(el, r))) under.push(name(el));
        continue;
      }
      for (const n of el.childNodes) { // text: the words themselves, not the padding around them
        if (n.nodeType !== 3 || !n.textContent!.trim()) continue;
        const rg = document.createRange();
        rg.selectNodeContents(n);
        if ([...rg.getClientRects()].some((r) => hits(shown(el, r)))) { under.push(`${name(el)} "${n.textContent!.trim().slice(0, 20)}"`); break; }
      }
    }
    report(!under.length, `G2 the badge's corner is free (${tag})${under.length ? ': ' + [...new Set(under)].slice(0, 6).join(', ') : ''}`);
  };
  /** The top bar fits on one row at any screen down to 800×480 (#22): nothing past its edge, no label cut inside a
   *  control. A hard check even with &info (the bar is the shell's, not an instrument's). */
  const barFits = (tag: string, rep: (c: boolean, l: string) => void = ok) => {
    const bar = $('.fwm-topbar');
    if (!bar) return rep(false, `BAR the top bar is shown (${tag})`);
    const B = bar.getBoundingClientRect();
    const bad: string[] = [];
    if (bar.scrollWidth > bar.clientWidth + 1) bad.push(`${bar.scrollWidth - bar.clientWidth} px too wide`);
    for (const el of bar.querySelectorAll('button, select, input, .fwm-lcdt')) {
      if (!visible(el) || el.closest('.fwm-popbox')) continue;
      const r = el.getBoundingClientRect();
      if (r.left < B.left - 1 || r.right > B.right + 1) bad.push(`${name(el)} past the edge`);
      else if (el.scrollWidth > el.clientWidth + 1) bad.push(`${name(el)} cut`);
    }
    rep(!bad.length, `BAR the top bar fits (${tag}, fit level ${(bar as HTMLElement).dataset.fit || 'none'})${bad.length ? ': ' + bad.slice(0, 5).join(', ') : ''}`);
  };
  /** FIT: the face fits its panel above Fit's floor (0.2). At the floor it did not fit at any scale and something got
   *  crushed (VA_BEER's 16:9 bar at 1920×1080 squeezed the keys to a strip, and G1 / N1 still passed). */
  const fitFloor = (tag: string, rep: (c: boolean, l: string) => void) => {
    const i = $('.fwm-devwrap .fwm-fit__in') as HTMLElement | null;
    const k = Number(i?.style.getPropertyValue('--fit-k') || 1);
    rep(k > 0.2 + 1e-3, `FIT it fits without being crushed (${tag}): scale ${k.toFixed(2)}`);
  };
  const inspect = (inst: string, where: string) => {
    const report = report2 ?? report1;
    const wrap = $('.fwm-devwrap');
    const root = wrap?.querySelector('.fwm-dev');
    if (!wrap || !root) return report(false, `${inst} ${where}: no instrument in the Device panel`);
    const P = wrap.getBoundingClientRect();
    const R = root.getBoundingClientRect();
    const tag = `${inst}, ${where}, ${innerWidth}×${innerHeight}`;
    // G1: union of the instrument's visible parts (header row, face, keys) against the panel
    const parts = [...root.children].filter(visible).map((c) => c.getBoundingClientRect());
    const u = parts.reduce((a, r) => ({ l: Math.min(a.l, r.left), t: Math.min(a.t, r.top), r: Math.max(a.r, r.right), b: Math.max(a.b, r.bottom) }), { l: Infinity, t: Infinity, r: -Infinity, b: -Infinity });
    const fw = (u.r - u.l) / P.width, fh = (u.b - u.t) / P.height;
    report(Math.max(fw, fh) >= 0.9, `G1 fills its panel (${tag}): ${Math.round(fw * 100)} % of the width, ${Math.round(fh * 100)} % of the height`);
    if (inst !== 'planted') fitFloor(tag, report);
    // N1: visible parts outside the panel or the instrument's box (2 px of rounding allowed)
    const out1: string[] = [];
    for (const el of root.querySelectorAll('*')) {
      if (!visible(el) || clippedInside(el, root)) continue; // only clipping inside the face is on purpose (the Fit box clips everything)
      const r = el.getBoundingClientRect();
      const box = r.left < P.left - 2 || r.top < P.top - 2 || r.right > P.right + 2 || r.bottom > P.bottom + 2 ? 'panel'
        : r.left < R.left - 2 || r.top < R.top - 2 || r.right > R.right + 2 || r.bottom > R.bottom + 2 ? 'instrument' : '';
      if (box) out1.push(`${name(el)} outside the ${box}`);
    }
    report(!out1.length, `N1 nothing sticks out (${tag})${out1.length ? ': ' + [...new Set(out1)].slice(0, 6).join(', ') + (out1.length > 6 ? ` … (${out1.length})` : '') : ''}`);
    // N4: visible text that reads as a sentence (6 words or more, or 3+ words ending in . ! ?)
    const sentences: string[] = [];
    const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let n = walk.nextNode(); n; n = walk.nextNode()) {
      const el = n.parentElement!;
      if (!visible(el) || el.closest('select, option, [role=tooltip]')) continue;
      const t = (n.textContent ?? '').replace(/\s+/g, ' ').trim();
      const words = t ? t.split(' ').length : 0;
      if (words >= 6 || (words >= 3 && /[.!?]$/.test(t))) sentences.push(`"${t.length > 60 ? t.slice(0, 57) + '…' : t}"`);
    }
    report(!sentences.length, `N4 no sentences on the face (${tag})${sentences.length ? ': ' + [...new Set(sentences)].join(', ') : ''}`);
    badgeFree(wrap.closest('.fwm-pane')!, tag);
  };
  try {
    // start from the default four panels: the view steps below change panels, and the browser keeps the layout
    dispatchEvent(new Event('fwm:reset-layout'));
    await sleep(600);
    out.push(`INFO check: screen ${innerWidth}×${innerHeight}`);
    // every instrument in the library, so a new one is checked without anyone adding it here
    for (const inst of LIBRARY.filter((e) => e.available).map((e) => e.name)) {
      await addInst(inst);
      await sleep(1500); // Fit settles (one refit per frame, the Geode room draws)
      inspect(inst, 'small panel');
      dispatchEvent(new CustomEvent('fwm:open-view', { detail: { view: 'device', full: true } }));
      await sleep(1500);
      inspect(inst, 'full size');
      dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
      await sleep(900);
    }
    // every view keeps the badge's corner free: in its panel, and at full size where the back chip makes the badge wider
    const paneOf = (v: string) => [...document.querySelectorAll('.fwm-ws > .fwm-pane')].find((p) => p.getAttribute('aria-label') === VIEW_NAMES[v as keyof typeof VIEW_NAMES]);
    for (const v of ['seq', 'roll', 'device', 'mixer', 'fx', 'scope', 'library'] as const) {
      dispatchEvent(new CustomEvent('fwm:open-view', { detail: { view: v, full: false } }));
      await sleep(1200);
      const small = paneOf(v);
      if (small) badgeFree(small, `${VIEW_NAMES[v]}, small panel, ${innerWidth}×${innerHeight}`); else report(false, `${VIEW_NAMES[v]} is shown`);
      dispatchEvent(new CustomEvent('fwm:open-view', { detail: { view: v, full: true } }));
      await sleep(1200);
      const full = paneOf(v);
      if (full) badgeFree(full, `${VIEW_NAMES[v]}, full size with the back chip, ${innerWidth}×${innerHeight}`);
      dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
      await sleep(900);
    }
    barFits(`${innerWidth}×${innerHeight}`);
    // the checker bites: plant a sentence, a part outside the box and a shrunken instrument; all three must be caught
    const root = $('.fwm-devwrap .fwm-dev')!;
    const planted = document.createElement('div');
    planted.innerHTML = '<span>This is a whole sentence on the face.</span><i style="position:absolute;left:-60px;top:4px;width:30px;height:30px;display:block;background:red"></i>';
    root.appendChild(planted);
    const prev = root.style.cssText;
    root.style.cssText += ';width:40%;min-height:0;height:40%;position:relative';
    planted.style.cssText = 'position:absolute;left:0;top:0';
    await sleep(100);
    const caught: string[] = [];
    report2 = (c, l) => { if (!c) caught.push(l.slice(0, 2));};
    inspect('planted', 'self-test');
    report2 = null;
    planted.remove();
    root.style.cssText = prev;
    const pane = root.closest('.fwm-pane')!, ph = pane.querySelector(':scope > .fwm-ph')!.getBoundingClientRect(), pr = pane.getBoundingClientRect();
    const hidden = document.createElement('button');
    hidden.textContent = 'x';
    hidden.style.cssText = `position:absolute;left:${ph.left - pr.left + 4}px;top:${ph.top - pr.top + 4}px;width:20px;height:20px;z-index:0`;
    pane.appendChild(hidden);
    report2 = (c, l) => { if (!c) caught.push(l.slice(0, 2)); };
    badgeFree(pane, 'planted under the badge');
    report2 = null;
    hidden.remove();
    const wide = document.createElement('button'); // and a top bar that would overflow
    wide.textContent = 'planted';
    wide.style.cssText = 'flex:none;width:2000px';
    $('.fwm-topbar')!.appendChild(wide);
    await sleep(100);
    barFits('planted', (c) => { if (!c) caught.push('BAR'); });
    wide.remove();
    const part = root.firstElementChild as HTMLElement; // and a face taller than any scale allows
    const keep = part.style.minHeight;
    part.style.minHeight = '20000px';
    await sleep(400);
    fitFloor('planted', (c) => { if (!c) caught.push('FIT'); });
    part.style.minHeight = keep;
    await sleep(400);
    ok(['G1', 'N1', 'N4', 'G2', 'BAR', 'FIT'].every((c) => caught.includes(c)), `the checker catches planted mistakes (caught ${caught.join(', ') || 'nothing'})`);
  } catch (e) {
    out.push(`FAIL check: ${String(e)}`);
  }
  ok(errs.length === 0, `no page errors (${errs.join(' | ')})`);
  await fetch('./log', { method: 'POST', body: out.join('\n') }).catch(() => {});
}

/** SNAP: every thing in the greenhouse does its job, small and full size, and the engine plays it. */
async function runSnap(p: Project, engineRef: { current: Engine | null }, ok: (c: boolean, l: string) => void, out: string[]) {
  const errs: string[] = [];
  window.addEventListener('error', (e) => errs.push(String(e.message)));
  try {
    await sleep(400);
    await addInst('SNAP');
    await sleep(600);
    const id = p.tracks().find((t) => t.device === 'snap')!.id;
    const man = deviceEntry('snap')!.manifest!;
    const dev = () => p.deviceStore(id, man)!;
    const val = (k: string) => dev().getState().params[k] ?? man.params.find((q) => q.id === k)!.default;
    type G = { spots: Record<string, { x: number; y: number }>; hint(): string | null };
    const cv = () => $('.fwm-devwrap .fwm-snap__scene canvas') as HTMLCanvasElement & { fwmGarden?: G };
    await until('the greenhouse', () => !!cv()?.fwmGarden?.spots.moon, 4000);
    const ev = (type: string, x: number, y: number, shiftKey = false) => {
      const r = cv().getBoundingClientRect();
      cv().dispatchEvent(new PointerEvent(type, { bubbles: true, clientX: r.left + (x / 1600) * r.width, clientY: r.top + (y / 900) * r.height, pointerId: 9, button: 0, buttons: type === 'pointerup' ? 0 : 1, shiftKey }));
    };
    const drag = async (k: string, dx: number, dy: number) => {
      await sleep(50);
      const from = { ...cv().fwmGarden!.spots[k] };
      ev('pointerdown', from.x, from.y);
      for (let i = 1; i <= 6; i++) { ev('pointermove', from.x + (dx * i) / 6, from.y + (dy * i) / 6); await sleep(9); }
      ev('pointerup', from.x + dx, from.y + dy);
      await sleep(50);
    };
    const popNames = () => [...document.querySelectorAll('.fwm-devwrap .fwm-snap__pop [role=slider]')].map((x) => x.getAttribute('aria-label'));
    const part = new URLSearchParams(location.search).get('part'); // two halves for two browsers at once
    for (const where of ['in its panel', 'full size'] as const) {
      if (part && (part === 'full') !== (where === 'full size')) continue;
      if (where === 'full size') {
        dispatchEvent(new CustomEvent('fwm:open-view', { detail: { view: 'device', full: true } }));
        await sleep(1500);
      }
      dev().load({ params: {}, routes: [] });
      out.push(`INFO snap: ${where}, drawn at ×${(cv().getBoundingClientRect().width / 1600).toFixed(2)}`);
      const chk = async (what: string, k: string, spot: string, dx: number, dy: number, dir: number) => {
        const v0 = val(k);
        await drag(spot, dx, dy);
        ok(Math.sign(val(k) - v0) === dir, `${where}: ${what} (${k} ${v0.toFixed(2)} → ${val(k).toFixed(2)})`);
      };
      await chk('the moon up = fuller', 'tone', 'moon', 0, -60, 1);
      await chk('the mushrooms down = darker', 'cut', 'glow', 0, 60, -1);
      await chk('the mushrooms sideways = more reso', 'res', 'glow', 140, 0, 1);
      await chk('the vines pulled down = longer notes', 'dec', 'vines', 0, 80, 1);
      await chk('… and a longer release', 'rel', 'vines', 0, 80, 1);
      await chk('the lamp up = more drive', 'heat', 'heat', 0, -60, 1);
      await chk('the moth sideways = more strum', 'strum', 'moth', 90, 0, 1);
      await chk('the puffball down = less chorus', 'spores', 'spores', 0, 60, -1);
      await chk('the puffball sideways = narrower', 'width', 'spores', -140, 0, -1);
      await chk('the beer up = more drift', 'drift', 'beer', 0, -60, 1);
      await chk('the fog up = older tape', 'fog', 'fog0', 0, -60, 1);
      await chk('the bucket up = more echo', 'drip', 'drip', 0, -60, 1);
      await chk('the sundew up = more bloom', 'bloom', 'bloom', 0, -60, 1);
      await chk('the well up = more reverb', 'well', 'well', 0, -60, 1);
      await chk('the well sideways = bigger', 'wsize', 'well', 140, 0, 1);
      await chk('the lantern up = a faster firefly', 'rate', 'lantern', 0, -80, 1);
      await drag('lantern', 0, 0);
      ok(val('arp') === 1, `${where}: a click on the lantern lets the firefly out`);
      await drag('mode2', 0, 0);
      await drag('oct', 0, 0);
      ok(val('mode') === 2 && val('oct') === 1, `${where}: its path and octaves by a click`);
      await drag('jar2', 0, 0);
      await drag('voicing', 0, 0);
      await drag('lead', 0, 0);
      ok(val('chord') === 2 && val('voicing') === 1 && val('lead') === 0, `${where}: the minor jar, open, not smoothed`);
      // every click opens its own small settings, inside the greenhouse
      const bad: string[] = [];
      for (const [k, n] of [['plants', 4], ['well', 4], ['arpmore', 1], ['bug0', 4], ['bug1', 4], ['bug2', 1], ['bug3', 1], ['glow', 6], ['vines', 4], ['heat', 3], ['spores', 2], ['beer', 2], ['drip', 2], ['bloom', 2], ['rate', 1]] as const) {
        await drag(k, 0, 0);
        const el = $('.fwm-devwrap .fwm-snap__pop'), r = el?.getBoundingClientRect(), s = cv().getBoundingClientRect();
        if (!r || r.left < s.left - 1 || r.right > s.right + 1 || r.top < s.top - 1 || r.bottom > s.bottom + 1) bad.push(`${k}: ${r ? 'sticks out' : 'nothing opened'}`);
        else if (el!.querySelectorAll('[role=slider]').length < n) bad.push(`${k}: only ${popNames().join()}`);
        else if ([...el!.querySelectorAll('button')].some((b) => b.scrollWidth > b.clientWidth + 1 || b.offsetHeight > 60)) bad.push(`${k}: a choice's name is cut or broken`);
        dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
        await sleep(60);
        if ($('.fwm-devwrap .fwm-snap__pop')) bad.push(`${k}: Esc left it open`);
      }
      ok(!bad.length, `${where}: fifteen things open their settings, all inside${bad.length ? ': ' + bad.join('; ') : ''}`);
      // pointing at a thing that opens more shows it; at one that does not, nothing
      const points = async (k: string) => { const s = cv().fwmGarden!.spots[k]; for (let i = 0; i < 20; i++) { ev('pointermove', s.x, s.y); await sleep(60); if (cv().fwmGarden!.hint() === (k === 'moon' ? null : k.replace(/\d$/, ''))) break; } return cv().fwmGarden!.hint(); };
      ok((await points('glow')) === 'glow' && (await points('bug2')) === 'bug' && (await points('moon')) === null, `${where}: ⋯ on the mushrooms and the cricket, not on the moon`);
      // links: a cricket on the moon (one knob: at once), a snail on the mushrooms (asks which), amount, removal
      const rs = () => dev().getState().routes;
      const drop = async (bug: string, on: string) => { const g = cv().fwmGarden!.spots, a = g[bug], b = g[on]; await drag(bug, b.x - a.x, b.y - a.y); };
      await drop('bug2', 'moon');
      ok(rs().length === 1 && rs()[0].src === 'l1' && rs()[0].target === 'tone', `${where}: cricket 1 dropped on the moon moves the tone`);
      const d0 = rs()[0]?.depth ?? 0;
      await drag('link0', 0, -45);
      ok((rs()[0]?.depth ?? 0) > d0, `${where}: its mark dragged up = more (${d0.toFixed(2)} → ${rs()[0]?.depth.toFixed(2)})`);
      await drop('bug1', 'glow');
      const asks = [...document.querySelectorAll('.fwm-devwrap .fwm-snap__pop button')] as HTMLButtonElement[];
      ok(asks.length === 6 && asks.every((b) => b.scrollWidth <= b.clientWidth + 1), `${where}: snail 2 on the mushrooms asks which knob (${asks.map((b) => b.textContent).join(', ')})`);
      asks[0]?.click();
      await sleep(80);
      ok(rs().some((r) => r.src === 'e2' && r.target === 'cut'), `${where}: … cutoff, linked`);
      await drop('bug2', 'jar2');
      await drop('bug2', 'bug2');
      ok(rs().length === 2, `${where}: a jar, or itself, takes no cricket`);
      await sleep(80);
      { const l = cv().fwmGarden!.spots.link0, r = cv().getBoundingClientRect(); cv().dispatchEvent(new MouseEvent('dblclick', { bubbles: true, clientX: r.left + (l.x / 1600) * r.width, clientY: r.top + (l.y / 900) * r.height })); }
      await sleep(60);
      ok(rs().length === 1 && rs()[0].src === 'e2', `${where}: a double-click on the mark removes the link`);
      ($('.fwm-devwrap .fwm-snap__dock button[aria-label^="Plant"]') as HTMLButtonElement)?.click();
      await drag('plants', 0, 0);
      { const waves = [...document.querySelectorAll('.fwm-devwrap .fwm-snap__pop [aria-label^="Pitcher wave"] button')] as HTMLElement[];
        const r = $('.fwm-devwrap .fwm-snap__pop')?.getBoundingClientRect(), s = cv().getBoundingClientRect();
        ok(val('plant') === 1 && waves.length === 8 && waves.every((b) => b.scrollWidth <= b.clientWidth + 1) && !!r && r.left >= s.left - 1 && r.right <= s.right + 1, `${where}: the pitcher is planted; the shelf's ⋯ shows its waves, all inside (${waves.length})`); }
      dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    }
    // the sound: a plant plays, snaps, and lets go
    dev().load({ params: {}, routes: [] });
    if (!engineRef.current?.last) btn('Sound')?.click();
    await until('SNAP in the engine', () => Object.values(engineRef.current?.last?.devices ?? {}).some((d) => d?.eff.length === man.params.length), 5000);
    const slot = Number(Object.entries(engineRef.current!.last!.devices).find(([, d]) => d?.eff.length === man.params.length)![0]);
    const viz = () => engineRef.current!.last!.devices[slot].viz!;
    await sleep(300);
    const t = { ...cv().fwmGarden!.spots.trap4 };
    ev('pointerdown', t.x, t.y);
    let pk = 0, sn = 0;
    for (let i = 0; i < 20; i++) { pk = Math.max(pk, ...Array.from(engineRef.current!.last!.scope).map(Math.abs)); sn = Math.max(sn, viz()[4]); await sleep(30); }
    ev('pointerup', t.x, t.y);
    ok(pk > 0.02 && pk <= 1 && sn > 0.1, `the E plant plays an E (peak ${pk.toFixed(3)}, its snap ${sn.toFixed(2)})`);
    // a fast cricket on the tone is heard: the engine's own tone moves
    dev().setParam('l1r', 0.8);
    dev().addRoute({ src: 'l1', target: 'tone', depth: 0.6 });
    { const ix = man.params.findIndex((q) => q.id === 'tone'); let lo = 1, hi = 0; for (let i = 0; i < 25; i++) { await sleep(25); const x = engineRef.current!.last!.devices[slot].eff[ix]; lo = Math.min(lo, x); hi = Math.max(hi, x); }
      ok(hi - lo > 0.25, `a cricket moves the engine's tone (${lo.toFixed(2)} … ${hi.toFixed(2)})`); }
    dev().removeRoute(0);
    dev().setParam('arp', 1);
    dev().setParam('hold', 1);
    await sleep(200);
    for (const k of ['a', 'd', 'g']) document.body.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true }));
    await sleep(200);
    for (const k of ['a', 'd', 'g']) document.body.dispatchEvent(new KeyboardEvent('keyup', { key: k, bubbles: true }));
    const seen = new Set<number>();
    for (let i = 0; i < 40; i++) { seen.add(viz()[12]); await sleep(30); }
    seen.delete(-1);
    ok(seen.size === 3, `the firefly holds the chord and visits its notes (${[...seen].join(', ')})`);
    dev().setParam('hold', 0);
    await sleep(2500);
    ok(viz()[14] === 0, 'Hold off: it is quiet again');
    ok(!errs.length, 'no errors' + (errs.length ? ': ' + errs.join('; ') : ''));
  } catch (e) {
    out.push(`FAIL snap: ${String(e)}`);
  }
  await fetch('./log', { method: 'POST', body: out.join('\n') }).catch(() => {});
}

/** Vitriol: the tubes are the pattern's notes, everything in the laboratory drags, clicks and links; the line sounds. */
async function runVitriol(p: Project, engineRef: { current: Engine | null }, ok: (c: boolean, l: string) => void, out: string[]) {
  const errs: string[] = [];
  window.addEventListener('error', (e) => errs.push(String(e.message)));
  try {
    await sleep(400);
    await addInst('Vitriol');
    await sleep(600);
    const id = p.tracks().find((t) => t.device === 'vitriol')!.id;
    const man = deviceEntry('vitriol')!.manifest!;
    const dev = () => p.deviceStore(id, man)!;
    const val = (k: string) => dev().getState().params[k] ?? man.params.find((q) => q.id === k)!.default;
    const notes = () => p.notes(id, p.patternList(id)[0].id).map(([, n]) => n);
    type G = { spots: Record<string, { x: number; y: number }>; hint(): string | null };
    const cv = () => $('.fwm-devwrap .fwm-vitriol__scene canvas') as HTMLCanvasElement & { fwmLab?: G };
    await until('the laboratory', () => !!cv()?.fwmLab?.spots.toad, 4000);
    const ev = (type: string, x: number, y: number) => {
      const r = cv().getBoundingClientRect();
      cv().dispatchEvent(new PointerEvent(type, { bubbles: true, clientX: r.left + (x / 1600) * r.width, clientY: r.top + (y / 900) * r.height, pointerId: 9, button: 0, buttons: type === 'pointerup' ? 0 : 1 }));
    };
    const drag = async (k: string, dx: number, dy: number) => {
      await until(k, () => !!cv().fwmLab!.spots[k], 2000);
      await sleep(70);
      const from = { ...cv().fwmLab!.spots[k] };
      ev('pointerdown', from.x, from.y);
      if (dx || dy) for (let i = 1; i <= 6; i++) { ev('pointermove', from.x + (dx * i) / 6, from.y + (dy * i) / 6); await sleep(9); }
      ev('pointerup', from.x + dx, from.y + dy);
      await sleep(70);
    };
    const part = new URLSearchParams(location.search).get('part');
    for (const where of ['in its panel', 'full size'] as const) {
      if (part && (part === 'full') !== (where === 'full size')) continue;
      if (where === 'full size') {
        dispatchEvent(new CustomEvent('fwm:open-view', { detail: { view: 'device', full: true } }));
        await sleep(1500);
      }
      dev().load({ params: {}, routes: [] });
      out.push(`INFO vitriol: ${where}, drawn at ×${(cv().getBoundingClientRect().width / 1600).toFixed(2)}`);
      // the tubes write the pattern
      p.setNotes(id, p.patternList(id)[0].id, []);
      await sleep(150);
      await drag('tube0', 0, 0);
      await drag('tube1', 0, -60);
      ok(notes().length === 2 && notes()[0].m === 36 && notes()[1].s === 1 && notes()[1].m > 36, `${where}: a click pours a note, a drag chooses it (${notes().map((n) => n.m).join(', ')})`);
      await drag('tube0', 0, 45);
      ok(notes()[0].m < 36, `${where}: a full tube dragged down = a lower note (${notes()[0].m})`);
      await drag('accent1', 0, 0);
      await drag('pipe0', 0, 0);
      ok(notes()[1].v === 1 && notes()[0].l > 1, `${where}: a click lights an accent, a click opens a slide`);
      await drag('tube1', 0, 0);
      ok(notes().length === 1 && notes()[0].l < 1, `${where}: a click empties a tube, and shuts the pipe into it`);
      await sleep(500);
      await drag('flask', 0, 0);
      ok(notes().length > 6 && notes()[0].s === 0, `${where}: the flask shakes a new line (${notes().length} notes)`);
      document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true, cancelable: true }));
      await sleep(80);
      ok(notes().length === 1, `${where}: … and undo brings the old one back`);
      p.setPatternLen(id, p.patternList(id)[0].id, 32);
      await sleep(150);
      await drag('page', 0, 0);
      await drag('tube2', 0, 0);
      ok(notes().some((n) => n.s === 18), `${where}: the next sixteen of a longer pattern`);
      await drag('page', 0, 0);
      p.setPatternLen(id, p.patternList(id)[0].id, 16);
      const chk = async (what: string, k: string, spot: string, dx: number, dy: number, dir: number) => {
        const v0 = val(k);
        await drag(spot, dx, dy);
        ok(Math.sign(val(k) - v0) === dir, `${where}: ${what} (${k} ${v0.toFixed(2)} → ${val(k).toFixed(2)})`);
      };
      await chk('the toad up = brighter', 'cut', 'toad', 0, -60, 1);
      await chk('the toad sideways = more reso', 'res', 'toad', 140, 0, 1);
      await chk('its throat up = more push', 'env', 'sac', 0, -60, 1);
      await chk('its throat sideways = shorter', 'dec', 'sac', -140, 0, -1);
      await chk('the scope sideways = squarer', 'wave', 'scope', 120, 0, 1);
      await chk('the burner up = dirtier', 'burn', 'burner', 0, -60, 1);
      await chk('the spark coil down = softer accents', 'acc', 'spark', 0, 60, -1);
      await chk('the glass coil sideways = longer slides', 'slide', 'coil', 90, 0, 1);
      await chk('the pendulum up = more echo', 'echo', 'clock', 0, -60, 1);
      await chk('the pendulum sideways = more repeats', 'efb', 'clock', 140, 0, 1);
      await chk('the drain up = more reverb', 'duct', 'drain', 0, -60, 1);
      await chk('the drain sideways = smaller', 'dsize', 'drain', -140, 0, -1);
      const bad: string[] = [];
      for (const [k, n] of [['toad', 5], ['sac', 5], ['scope', 3], ['burner', 3], ['coil', 2], ['clock', 2], ['drain', 2], ['fly0', 0], ['fly1', 1]] as const) {
        await drag(k, 0, 0);
        const el = $('.fwm-devwrap .fwm-vitriol__pop'), r = el?.getBoundingClientRect(), s = cv().getBoundingClientRect();
        if (!r || r.left < s.left - 1 || r.right > s.right + 1 || r.top < s.top - 1 || r.bottom > s.bottom + 1) bad.push(`${k}: ${r ? 'sticks out' : 'nothing opened'}`);
        else if (el!.querySelectorAll('[role=slider]').length < n) bad.push(`${k}: too few knobs`);
        else if ([...el!.querySelectorAll('button')].some((b) => b.scrollWidth > b.clientWidth + 1 || b.offsetHeight > 60)) bad.push(`${k}: a choice's name is cut or broken`);
        dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
        await sleep(60);
        if ($('.fwm-devwrap .fwm-vitriol__pop')) bad.push(`${k}: Esc left it open`);
      }
      ok(!bad.length, `${where}: nine things open their settings, all inside${bad.length ? ': ' + bad.join('; ') : ''}`);
      const points = async (k: string, want: string | null) => { const s = cv().fwmLab!.spots[k]; for (let i = 0; i < 20; i++) { ev('pointermove', s.x, s.y); await sleep(60); if (cv().fwmLab!.hint() === want) return true; } return false; };
      ok((await points('toad', 'toad')) && (await points('spark', null)), `${where}: ⋯ on the toad, not on the spark coil`);
      const rs = () => dev().getState().routes;
      const drop = async (fly: string, on: string) => { const g = cv().fwmLab!.spots, a = g[fly], b = g[on]; await drag(fly, b.x - a.x, b.y - a.y); };
      await drop('fly0', 'spark');
      ok(rs().length === 1 && rs()[0].src === 'l1' && rs()[0].target === 'acc', `${where}: fly 1 dropped on the spark coil moves the accent`);
      const d0 = rs()[0]?.depth ?? 0;
      await drag('link0', 0, -45);
      ok((rs()[0]?.depth ?? 0) > d0, `${where}: its mark dragged up = more`);
      await drop('fly1', 'toad');
      const asks = [...document.querySelectorAll('.fwm-devwrap .fwm-vitriol__pop button')] as HTMLButtonElement[];
      ok(asks.length === 3 && asks.every((b) => b.scrollWidth <= b.clientWidth + 1), `${where}: fly 2 on the toad asks which knob (${asks.map((b) => b.textContent).join(', ')})`);
      asks[0]?.click();
      await sleep(80);
      ok(rs().some((r) => r.src === 'l2' && r.target === 'cut'), `${where}: … cutoff, linked`);
      { const l = cv().fwmLab!.spots.link0, r = cv().getBoundingClientRect(); cv().dispatchEvent(new MouseEvent('dblclick', { bubbles: true, clientX: r.left + (l.x / 1600) * r.width, clientY: r.top + (l.y / 900) * r.height })); }
      await sleep(60);
      ok(rs().length === 1 && rs()[0].src === 'l2', `${where}: a double-click on the mark removes the link`);
    }
    // the sound: Play, and the line is heard as written
    dev().load({ params: {}, routes: [] });
    p.setNotes(id, p.patternList(id)[0].id, [0, 2, 4, 6, 8, 10, 12, 14].flatMap((s) => [{ s, l: 1.25, m: 36, v: 0.8 }, { s: s + 1, l: 0.5, m: 48, v: 1 }]));
    if (!engineRef.current?.last) btn('Sound')?.click();
    await until('Vitriol in the engine', () => Object.values(engineRef.current?.last?.devices ?? {}).some((d) => d?.eff.length === man.params.length), 5000);
    const slot = Number(Object.entries(engineRef.current!.last!.devices).find(([, d]) => d?.eff.length === man.params.length)![0]);
    const viz = () => engineRef.current!.last!.devices[slot].viz!;
    await sleep(300);
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', code: 'Space', bubbles: true, cancelable: true }));
    let pk = 0, charge = 0, between = 0, accents = 0;
    for (let i = 0; i < 120; i++) {
      await sleep(16);
      const v = viz();
      pk = Math.max(pk, ...Array.from(engineRef.current!.last!.scope).map(Math.abs));
      charge = Math.max(charge, v[4]);
      if (v[0] > 37 && v[0] < 47) between++;
      if (v[11]) accents++;
    }
    ok(pk > 0.02 && pk <= 1, `Play: the line is heard (peak ${pk.toFixed(3)})`);
    ok(between > 0, `… it slides between its notes (caught ${between} times on the way)`);
    ok(accents > 0 && charge > 0.1, `… and its accents charge the filter (${charge.toFixed(2)})`);
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', code: 'Space', bubbles: true, cancelable: true }));
    await sleep(1500);
    ok(viz()[1] === 0, 'Stop: no note is left on');
    ok(!errs.length, 'no errors' + (errs.length ? ': ' + errs.join('; ') : ''));
  } catch (e) {
    out.push(`FAIL vitriol: ${String(e)}`);
  }
  await fetch('./log', { method: 'POST', body: out.join('\n') }).catch(() => {});
}

/** Agate: draw on both wavetables, drag every picture, link, the scopes show the sound, C = A + B, undo and sounds. */
async function runAgate(p: Project, engineRef: { current: Engine | null }, ok: (c: boolean, l: string) => void, out: string[]) {
  const errs: string[] = [];
  window.addEventListener('error', (e) => errs.push(String(e.message)));
  try {
    await sleep(400);
    await addInst('Agate');
    await sleep(600);
    const id = p.tracks().find((t) => t.device === 'agate')!.id;
    const man = deviceEntry('agate')!.manifest!;
    const dev = () => p.deviceStore(id, man)!;
    const val = (k: string) => dev().getState().params[k] ?? man.params.find((q) => q.id === k)!.default;
    const layers = (t: 'A' | 'B') => dev().getState().waves![t];
    type F = { spots: Record<string, { x: number; y: number }>; hint(): string | null; onGlass(x: number, y: number): { x: number; y: number } };
    const cv = () => $('.fwm-devwrap .fwm-agate__scene canvas') as HTMLCanvasElement & { fwmFace?: F };
    await until('the face', () => !!cv()?.fwmFace?.spots.land0, 4000);
    const ev = (type: string, x: number, y: number) => {
      const r = cv().getBoundingClientRect(), q = cv().fwmFace!.onGlass(x, y);
      cv().dispatchEvent(new PointerEvent(type, { bubbles: true, clientX: r.left + (q.x / 1200) * r.width, clientY: r.top + (q.y / 675) * r.height, pointerId: 9, button: 0, buttons: type === 'pointerup' ? 0 : 1 }));
    };
    const from = async (k: string) => { await until(k, () => !!cv().fwmFace!.spots[k], 2000); await sleep(60); return { ...cv().fwmFace!.spots[k] }; };
    const drag = async (k: string, dx: number, dy: number, ox = 0, oy = 0) => {
      const s = await from(k), x = s.x + ox, y = s.y + oy;
      ev('pointerdown', x, y);
      if (dx || dy) for (let i = 1; i <= 6; i++) { ev('pointermove', x + (dx * i) / 6, y + (dy * i) / 6); await sleep(9); }
      ev('pointerup', x + dx, y + dy);
      await sleep(60);
    };
    const dbl = async (k: string) => { const f = await from(k), l = cv().fwmFace!.onGlass(f.x, f.y), r = cv().getBoundingClientRect(); cv().dispatchEvent(new MouseEvent('dblclick', { bubbles: true, clientX: r.left + (l.x / 1200) * r.width, clientY: r.top + (l.y / 675) * r.height })); await sleep(60); };
    const undo = async () => { document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true, cancelable: true })); await sleep(80); };
    const pop = () => $('.fwm-devwrap .fwm-agate__pop');
    const part = new URLSearchParams(location.search).get('part');
    for (const where of ['in its panel', 'full size'] as const) {
      if (part && (part === 'full') !== (where === 'full size')) continue;
      if (where === 'full size') {
        dispatchEvent(new CustomEvent('fwm:open-view', { detail: { view: 'device', full: true } }));
        await sleep(1500);
      }
      dev().load(deviceEntry('agate')!.presets![0], 0);
      await sleep(80);
      out.push(`INFO agate: ${where}, drawn at ×${(cv().getBoundingClientRect().width / 1200).toFixed(2)}`);
      ok(val('pan1') === 0.5 && val('pan2') === 0.5 && !$('.fwm-devwrap .fwm-agate .fwm-keys'), `${where}: both wavetables start in the middle, no keys on screen`);
      const br = cv().closest('.fwm-pane')?.querySelector(':scope > .fwm-ph')?.getBoundingClientRect(), cr = cv().getBoundingClientRect(), u = cr.width / 1200;
      ok(!!br && br.right < cr.left + 520 * u && (br.right <= cr.left + 10 * u || br.bottom <= cr.top + 50 * u), `${where}: the studio's badge covers nothing of it`);
      // draw
      await sleep(450);
      const a0 = layers('A')[0];
      await drag('draw0', 120, -30, -80, 20);
      const a1 = layers('A')[0];
      ok(a0 === 'soft 1' && a1[0] === '~' && a1.length < 1500 && layers('A')[1] === 'soft 2', `${where}: a line drawn on A's first layer, only that one (${a1.length} letters)`);
      await undo();
      ok(layers('A')[0] === a0, `${where}: … undo takes it back`);
      await sleep(450);
      await drag('line1', 0, 0);
      await drag('draw1', 150, 30, -80, -20);
      ok(layers('B')[0][0] === '~', `${where}: a straight line on B`);
      await drag('harm0', 0, 0);
      await drag('draw0', 60, -20, -100, 0);
      ok(layers('A')[0][0] === '~', `${where}: its harmonics as bars`);
      await drag('pen0', 0, 0);
      const n0 = layers('A').length;
      await drag('plus0', 0, 0);
      await drag('copy0', 0, 0);
      ok(layers('A').length === n0 + 2 && layers('A')[n0 + 1] === layers('A')[n0], `${where}: add a layer, duplicate it`);
      await drag('del0', 0, 0);
      ok(layers('A').length === n0 + 1, `${where}: remove it`);
      { const a = await from('layer00'), b = await from('layer02'), was = [...layers('A')]; await drag('layer00', b.x - a.x, b.y - a.y); ok(layers('A')[2] === was[0] && layers('A')[0] === was[1], `${where}: a layer dragged to another place`); }
      await drag('shapes0', 0, 0);
      ok(pop()?.querySelectorAll('button').length === 8, `${where}: eight shapes to start from`);
      ([...pop()!.querySelectorAll('button')].find((b) => b.textContent === 'Organ') as HTMLButtonElement).click();
      await sleep(80);
      ok(layers('A')[2] === 'Organ' && !pop(), `${where}: … one replaces the layer`);
      const chk = async (what: string, k: string, spot: string, dx: number, dy: number, dir: number, ox = 0, oy = 0) => {
        const v0 = val(k);
        await drag(spot, dx, dy, ox, oy);
        ok(Math.sign(val(k) - v0) === dir, `${where}: ${what} (${k} ${v0.toFixed(2)} → ${val(k).toFixed(2)})`);
      };
      await chk('the landscape up = further through the layers', 'scan1', 'land0', 0, -50, 1);
      await chk('pitch', 'pit2', 'pic10', 0, -20, 1);
      await chk('warp', 'wa1', 'pic01', 0, -60, 1);
      await chk('voices', 'vo1', 'pic02', 0, -80, 1);
      await chk('detune', 'det1', 'pic03', 0, -40, 1);
      await chk('drift down', 'dr1', 'pic04', 0, 30, -1);
      await chk('the filter sideways = cutoff', 'cut1', 'filter0', 40, 0, 1);
      await chk('… up = resonance', 'res1', 'filter0', 0, -40, 1);
      await chk('the fader', 'lev2', 'fader1', 0, -50, 1);
      await chk('the pan', 'pan1', 'pan0', -15, 0, -1);
      await dbl('pan0');
      ok(val('pan1') === 0.5, `${where}: a double-click brings the pan back to the middle`);
      await chk('LFO 1 faster', 'l1r', 'lfo0', 60, 0, 1);
      await drag('tempo13', 0, 0);
      await drag('trig12', 0, 0);
      await drag('shape14', 0, 0);
      await drag('tempo11', 0, 0);
      ok(val('my') === 1 && val('l3m') === 1 && val('l2w') === 4 && val('l2y') === 1, `${where}: tempo, trigger and shape buttons`);
      await drag('tempo03', 0, 0);
      for (const t of ['0', '1']) { const v = val(t === '0' ? 'aR' : 'bR'); await drag('env' + t, 25, 0, 90, 40); ok(val(t === '0' ? 'aR' : 'bR') > v, `${where}: ADSR ${'AB'[+t]}: a longer release`); }
      for (const [k, n, on] of [['pic01', 4, 'Hard sync'], ['ftype1', 3, 'High-pass']] as const) {
        await drag(k, 0, 0);
        const r = pop()?.getBoundingClientRect(), s = cv().getBoundingClientRect(), b = [...(pop()?.querySelectorAll('button') ?? [])];
        ok(!!r && r.left >= s.left - 1 && r.right <= s.right + 1 && r.top >= s.top - 1 && r.bottom <= s.bottom + 1 && b.length === n && b.every((x) => x.scrollWidth <= x.clientWidth + 1), `${where}: ${k} opens ${n} kinds, all inside`);
        (b.find((x) => x.textContent === on) as HTMLButtonElement)?.click();
        await sleep(60);
      }
      ok(val('wk1') === 2 && val('ft2') === 2, `${where}: … and they are chosen`);
      const rs = () => dev().getState().routes;
      for (const r of [...rs()]) if (r) dev().removeRoute(0);
      const drop = async (src: string, on: string, ox = 0) => { const a = await from(src), b = await from(on); await drag(src, b.x + ox - a.x, b.y - a.y); };
      await drop('chip_l2', 'pic00');
      await drop('chip_e3', 'filter1', 30);
      await drop('chip_e1', 'land1');
      await drop('chip_l1', 'pan1');
      ok(rs().map((r) => r.src + r.target).join() === 'l2pit1,e3res2,e1scan2,l1pan2', `${where}: sources dropped on things move them (${rs().map((r) => r.src + '→' + r.target).join(', ')})`);
      await drop('chip_l3', 'pic02');
      ok(rs().length === 4, `${where}: … not on a choice (Voices)`);
      const d0 = rs()[0].depth;
      await drag('link0', 0, -30);
      ok(rs()[0].depth > d0, `${where}: the bar dragged up = more`);
      await dbl('link0');
      ok(rs().length === 3, `${where}: a double-click removes it`);
      let seen = false;
      { const s = await from('pic01'); for (let i = 0; i < 20 && !seen; i++) { ev('pointermove', s.x, s.y); await sleep(60); seen = cv().fwmFace!.hint() === 'pic01'; } }
      ok(seen, `${where}: ⋯ on Warp`);
      await drag('ab1', 0, 0);
      ok(val('on2') === 0, `${where}: B off`);
      await drag('ab1', 0, 0);
      if (where === 'full size') {
        const k = () => document.querySelector<HTMLButtonElement>('.fwm-devwrap .fwm-agate__dock button[aria-label=Keys]');
        k()!.click(); await sleep(300);
        const r = cv().getBoundingClientRect(), q = $('.fwm-devwrap .fwm-agate .fwm-perf')?.getBoundingClientRect();
        ok(!!q && q.top >= r.bottom - 1 && q.bottom <= innerHeight + 1, `the keys icon opens the keys under it, nothing covered (face to ${Math.round(r.bottom)}, keys ${Math.round(q?.top ?? 0)} to ${Math.round(q?.bottom ?? 0)} of ${innerHeight})`);
        k()!.click(); await sleep(200);
      }
    }
    // the sound
    dev().load(deviceEntry('agate')!.presets![0], 0);
    for (const [k, v] of [['aA', 0.1], ['bA', 0.1]] as const) dev().setParam(k, v);
    if (!engineRef.current?.last) btn('Sound')?.click();
    const find = () => Object.entries(engineRef.current?.last?.devices ?? {}).find(([, d]) => d?.eff.length === man.params.length);
    await until('Agate in the engine', () => !!find(), 5000);
    const slot = Number(find()![0]), viz = () => engineRef.current!.last!.devices[slot].viz!;
    const top = (a: number) => Math.max(...Array.from(viz().slice(13 + a * 160, 173 + a * 160), Math.abs));
    ok(viz().length === 493 && top(0) + top(1) + top(2) === 0, 'at rest every scope is flat');
    engineRef.current!.noteOn(slot, 57, 0.9);
    engineRef.current!.noteOn(slot, 64, 0.9);
    await sleep(700);
    ok(top(0) > 0.01 && top(1) > 0.01 && top(2) > 0.01 && Math.max(...Array.from(viz().slice(0, 4))) > 0.01, `playing: scopes and meters move (${[0, 1, 2].map((i) => top(i).toFixed(2)).join(', ')})`);
    dev().setParam('on2', 0);
    await sleep(500);
    const same = Array.from(viz().slice(13, 173)).every((v, i) => Math.abs(v - viz()[13 + 320 + i]) < 1e-6);
    ok(top(1) === 0 && same, 'B off: C is exactly A');
    dev().load({ ...deviceEntry('agate')!.presets![0], waves: { A: ['Square'], B: ['Sine'] }, routes: [] });
    for (const [k, v] of Object.entries({ aA: 0, vo1: 0, dr1: 0, on2: 0, cut1: 1, res1: 0 })) dev().setParam(k, v);
    await sleep(500);
    engineRef.current!.noteOff(slot, 64);
    await until('one note', () => { const s = Array.from(viz().slice(13, 173)), t = Math.max(...s); return t > 0.05 && s.filter((v) => Math.abs(v) > t * 0.7).length > 130; }, 9000);
    ok(true, 'the drawn waves reach the engine: a square is a square in the scope');
    const before = layers('A')[0];
    { const s = await from('draw0'); ev('pointerdown', s.x - 100, s.y); for (let i = 1; i <= 12; i++) { ev('pointermove', s.x - 100 + i * 16, s.y); await sleep(20); } }
    const mid = layers('A')[0];
    await sleep(250);
    const flat = Array.from(viz().slice(13, 173)).filter((v) => Math.abs(v) < 0.03).length;
    { const s = await from('draw0'); ev('pointerup', s.x + 92, s.y); }
    await sleep(80);
    ok(mid === before && layers('A')[0] !== before && flat > 25, `a line is heard while it is drawn, and in the song when it is done (${flat} flat points)`);
    engineRef.current!.noteOff(slot, 57);
    const file = JSON.stringify(p.toFile());
    ok(file.includes('"waves"') && file.includes('"Sine"'), 'the song file has the waves');
  } catch (e) {
    out.push(`FAIL agate: ${String(e)}`);
  }
  ok(errs.length === 0, `no page errors (${errs.join(' | ')})`);
  await fetch('./log', { method: 'POST', body: out.join('\n') }).catch(() => {});
}

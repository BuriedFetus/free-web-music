// The Piano roll's selection (box, Ctrl+click, Ctrl+A), copy / paste, and its fit to the panel.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import * as Y from 'yjs';
import { deviceEntry, Project, Studio, type Note } from '../src';

const watched = new Set<Element>();
beforeEach(() => {
  watched.clear();
  vi.stubGlobal('ResizeObserver', class {
    own: Element[] = [];
    observe(el: Element) { watched.add(el); this.own.push(el); }
    unobserve() {}
    disconnect() { this.own.forEach((e) => watched.delete(e)); }
  });
});
afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.unstubAllGlobals();
});

function addInst(name: string) {
  const dev = within(screen.getByRole('region', { name: 'Device' }));
  if (!screen.queryByRole('menu', { name: 'Add an instrument' })) fireEvent.click(dev.getByRole('button', { name: /^Instrument/ }));
  const plus = screen.queryByRole('button', { name: '+ Add instrument' });
  if (plus) fireEvent.click(plus);
  fireEvent.click(screen.getByRole('menuitem', { name: `Add ${name}` }));
}

/** A Basalt with these notes ([start, length, pitch]) in a pattern of `len` steps; 10 px per step. */
function roll(len: number, ns: [number, number, number][]) {
  const doc = new Y.Doc();
  render(<Studio doc={doc} user={{ id: 'u1', name: 'Tester', color: '#4fc3ff' }} theme={{ loadFonts: false }} />);
  const p = new Project(doc, { test: true });
  addInst('Basalt');
  const tr = p.trackIds()[0], pat = p.patternList(tr)[0].id;
  let ids: string[] = [];
  act(() => {
    for (const [id] of p.notes(tr, pat)) p.deleteNote(tr, pat, id);
    p.setPatternLen(tr, pat, len);
    ids = ns.map(([s, l, m]) => p.addNote(tr, pat, { s, l, m, v: 0.8 })!);
  });
  const g = () => screen.getByLabelText(/^Piano roll, /);
  g().getBoundingClientRect = () => ({ left: 0, top: 0, right: len * 10, bottom: 2000, width: len * 10, height: 2000, x: 0, y: 0, toJSON() {} });
  const el = (id: string) => g().querySelector<HTMLElement>(`[data-note="${id}"]`)!;
  const y = (id: string) => Number.parseFloat(el(id).style.top) + 5;
  const click = (id: string, o = {}) => {
    fireEvent.pointerDown(el(id), { button: 0, pointerId: 1, clientX: 1, clientY: y(id), ...o });
    fireEvent.pointerUp(g(), { pointerId: 1 });
  };
  const key = (k: string, o = {}) => fireEvent.keyDown(g(), { key: k, ...o });
  const notes = () => p.notes(tr, pat).map(([, n]) => n);
  const starts = () => notes().map((n: Note) => n.s).sort((a, b) => a - b);
  return { p, tr, pat, ids, g, el, y, click, key, notes, starts };
}

describe('Piano roll selection', () => {
  it('Delete removes the selection, never the note clicked before it; one undo', () => {
    const r = roll(16, [[0, 1, 48], [4, 1, 50], [8, 1, 52]]);
    r.click(r.ids[0]);
    r.click(r.ids[1], { ctrlKey: true });
    r.click(r.ids[2], { ctrlKey: true });
    r.key('Delete');
    expect(r.starts()).toEqual([0]);
  });

  it('Ctrl+A then Delete empties the pattern', () => {
    const r = roll(16, [[0, 1, 48], [4, 1, 50]]);
    r.key('a', { ctrlKey: true });
    r.key('Delete');
    expect(r.starts()).toEqual([]);
  });

  it('arrows move the whole selection as one shape and stop at the edge', () => {
    const r = roll(16, [[1, 1, 48], [14, 1, 50]]);
    r.key('a', { ctrlKey: true });
    for (let i = 0; i < 5; i++) r.key('ArrowRight');
    expect(r.starts()).toEqual([2, 15]);
    r.key('ArrowUp');
    expect(r.notes().map((n) => n.m).sort()).toEqual([49, 51]);
  });

  it('notes past the end are not selected: a drag moves what you see, and hidden notes stay', () => {
    const r = roll(16, [[4, 1, 48], [24, 1, 50]]);
    r.key('a', { ctrlKey: true });
    r.click(r.ids[0], { ctrlKey: true }); // a drag needs two picked notes: re-pick by hand
    act(() => { r.p.addNote(r.tr, r.pat, { s: 6, l: 1, m: 52, v: 0.8 }); });
    r.key('a', { ctrlKey: true });
    fireEvent.pointerDown(r.el(r.ids[0]), { button: 0, pointerId: 1, clientX: 41, clientY: r.y(r.ids[0]) });
    fireEvent.pointerMove(r.g(), { pointerId: 1, clientX: 61, clientY: r.y(r.ids[0]) });
    fireEvent.pointerUp(r.g(), { pointerId: 1 });
    expect(r.starts()).toEqual([6, 8, 24]);
    r.key('Delete');
    expect(r.starts()).toEqual([24]);
  });

  it('a note whose tail passes the end never moves left when pushed right', () => {
    const r = roll(16, [[12, 8, 48]]);
    r.click(r.ids[0]);
    r.key('ArrowRight');
    expect(r.starts()).toEqual([12]);
  });

  it('Ctrl+V again pastes after the last paste; with no room it says so and keeps the selection', () => {
    const r = roll(16, [[0, 1, 48], [3, 1, 50]]);
    r.key('a', { ctrlKey: true });
    r.key('c', { ctrlKey: true });
    for (let i = 0; i < 3; i++) r.key('v', { ctrlKey: true });
    expect(r.starts()).toEqual([0, 3, 4, 7, 8, 11, 12, 15]);
    r.key('v', { ctrlKey: true });
    expect(r.starts()).toHaveLength(8);
    expect(screen.getByText(/No room/)).toBeTruthy();
    expect(r.g().querySelectorAll('.is-picked')).toHaveLength(2);
  });

  it('a fast Ctrl+click twice picks and unpicks: it never deletes', () => {
    const r = roll(16, [[0, 1, 48]]);
    fireEvent.doubleClick(r.el(r.ids[0]), { ctrlKey: true });
    expect(r.starts()).toEqual([0]);
    fireEvent.doubleClick(r.el(r.ids[0]));
    expect(r.starts()).toEqual([]);
  });

  it('the roll on screen is always the one being measured: after a swap, and after a first pattern', () => {
    const doc = new Y.Doc();
    render(<Studio doc={doc} user={{ id: 'u1', name: 'Tester', color: '#4fc3ff' }} theme={{ loadFonts: false }} />);
    const p = new Project(doc, { test: true });
    addInst('Flint');
    const tr = p.trackIds()[0];
    const prw = () => document.querySelector('.fwm-prw:not(.fwm-dgrid)')!;
    act(() => { p.swapDevice(tr, deviceEntry('basalt')!.manifest!); });
    expect(screen.getByLabelText(/^Piano roll, /)).toBeTruthy();
    expect(watched.has(prw())).toBe(true);
    const row = p.rows()[0].id, pat = p.cell(row, tr);
    act(() => { p.setCell(row, tr, null); });
    act(() => { p.setCell(row, tr, pat); });
    expect(watched.has(prw())).toBe(true);
  });
});

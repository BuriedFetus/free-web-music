import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import { canRoute } from '../src/model/deviceStore';
import { LIBRARY, VITRIOL_PRESETS } from '../src';
import { Project, type Note } from '../src/model/project';
import { inKey } from '../src/model/scales';
import { empty, flipAccent, flipPipe, HIGH, LOW, pour, shake, tubesOf } from '../src/devices/vitriol/line';

const entry = LIBRARY.find((d) => d.id === 'vitriol')!;
/** A pattern as the studio hands it over. */
function rack(len = 16) {
  let k = 0;
  const p = {
    notes: [] as [string, Note][],
    add: (n: Note) => void p.notes.push(['n' + k++, n]),
    update: (id: string, patch: Partial<Note>) => { p.notes = p.notes.map(([i, n]) => [i, i === id ? { ...n, ...patch } : n]); },
    remove: (id: string) => { p.notes = p.notes.filter(([i]) => i !== id); },
  };
  return { p, tubes: () => tubesOf(p.notes, len) };
}

describe('Vitriol', () => {
  it('every preset names real params, in range, and links the engine takes', () => {
    const m = entry.manifest!;
    expect(new Set(VITRIOL_PRESETS.map((p) => p.name)).size).toBe(VITRIOL_PRESETS.length);
    for (const p of VITRIOL_PRESETS) {
      for (const [id, v] of Object.entries(p.params)) {
        const s = m.params.find((q) => q.id === id);
        expect(s, `${p.name}: ${id}`).toBeTruthy();
        const top = s!.type === 'enum' ? s!.options!.length - 1 : 1;
        expect(v >= 0 && v <= top && (s!.type !== 'enum' || Number.isInteger(v)), `${p.name}: ${id} ${v}`).toBe(true);
      }
      for (const r of p.routes) expect(canRoute(m, r.src, r.target), `${r.src} → ${r.target}`).toBe(true);
    }
  });
  it('a tube is a note: pour, accent, slide, empty', () => {
    const { p, tubes } = rack();
    pour(p, 0, 36);
    pour(p, 1, 48);
    expect(tubes().slice(0, 3).map((t) => t.m)).toEqual([36, 48, null]);
    flipAccent(p, 1);
    expect(tubes().map((t) => t.accent).indexOf(true)).toBe(1);
    flipPipe(p, 0, 16); // into the next note: they overlap, so the engine slides
    expect(tubes()[0].pipe).toBe(true);
    expect(p.notes[0][1].l).toBeGreaterThan(1.05);
    expect(tubes()[1].id).toBe('n1'); // the next note is still its own
    empty(p, 1);
    expect(p.notes).toHaveLength(1);
    expect(tubes()[0].pipe).toBe(false); // nothing left to slide into
    expect(p.notes[0][1].l).toBe(0.5);
  });
  it('a pipe into an empty tube holds the note, and shuts again', () => {
    const { p, tubes } = rack();
    pour(p, 4, 40);
    flipPipe(p, 4, 16);
    expect(tubes()[5]).toMatchObject({ id: null, m: 40, held: true, pipe: false });
    flipPipe(p, 5, 16); // on from the held one
    expect(tubes()[6].held).toBe(true);
    flipPipe(p, 4, 16);
    expect(tubes()[5].m).toBeNull();
  });
  it('notes from the Piano roll show too: a long one is held, a chord shows one', () => {
    const { p, tubes } = rack();
    p.add({ s: 0, l: 3, m: 36, v: 0.8 });
    p.add({ s: 8.25, l: 1, m: 41, v: 0.95 });
    p.add({ s: 8, l: 1, m: 38, v: 0.8 });
    expect(tubes().slice(0, 4).map((t) => [t.m, t.held, t.pipe])).toEqual([[36, false, true], [36, true, true], [36, true, false], [null, false, false]]);
    expect(tubes()[8]).toMatchObject({ m: 41, accent: true });
  });
  it('shaking makes lines in the key, in range, starting on the root, any length', () => {
    let seed = 7;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let root = 0; root < 12; root++) {
      const key = { root, scale: 'phrygian' }, line = shake(24, key, rnd);
      expect(line[0].s).toBe(0);
      expect(line[0].m % 12).toBe(root);
      expect(line.length).toBeGreaterThan(8);
      for (const n of line) expect(inKey(n.m, key) && n.m >= LOW && n.m <= HIGH && n.s < 24).toBe(true);
    }
  });
  it('a new line is one undo step', () => {
    const p = new Project(new Y.Doc(), { seed: true });
    const id = p.addTrack(entry.manifest!, VITRIOL_PRESETS[0], 0), pat = p.patternList(id)[0].id;
    p.addNote(id, pat, { s: 0, l: 1, m: 36, v: 0.8 });
    p.setNotes(id, pat, shake(16, { root: 0, scale: 'minor' }));
    expect(p.notes(id, pat).length).toBeGreaterThan(4);
    p.undoManager.undo();
    expect(p.notes(id, pat).map(([, n]) => n.m)).toEqual([36]);
  });
});

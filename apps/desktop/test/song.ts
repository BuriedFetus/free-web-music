// A song with one instrument that plays a six-note chord, for speed.mjs (which bundles this).
import * as Y from 'yjs';
import { Project } from '../../../packages/studio/src/model/project';
import { LIBRARY } from '../../../packages/studio/src/devices/registry';
const all = LIBRARY.filter((d) => d.available);
export const ids = all.map((d) => d.id);
export function song(id: string): Uint8Array {
  const d = all.find((x) => x.id === id)!, doc = new Y.Doc(), p = new Project(doc, {});
  p.initSong(d.manifest!, d.presets![0]);
  const t = p.trackIds()[0], pat = p.patternList(t)[0].id;
  for (const s of [0, 4, 8, 12]) for (const m of d.layout === 'pads' ? [36, 37, 38, 39, 40, 41] : [48, 55, 60, 64, 67, 72]) p.addNote(t, pat, { s, l: 3.5, m, v: 0.8 });
  return Y.encodeStateAsUpdate(doc);
}

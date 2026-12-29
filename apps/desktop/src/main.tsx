// The application's window: the same <Studio> as the web version, with files instead of a browser's storage.
import { createRoot } from 'react-dom/client';
import * as Y from 'yjs';
import type { DeviceManifest } from '@fwm/engine';
import basaltManifest from '@fwm/engine/devices/basalt.json';
import { BASALT_PRESETS, Project, Studio } from '@fwm/studio';
import './bridge';
import { nativeMidi } from './nativeMidi';
import './desktop.css';

const app = window.fwmApp;
const doc = new Y.Doc();
let restored = false;
let keep = true; // autosave: never over a song that could not be read and is still in its place
try {
  const saved = app.session.load();
  if (saved === 'unreadable') throw new Error('unreadable');
  if (saved) {
    Y.applyUpdate(doc, saved, 'storage');
    restored = true;
  }
} catch (e) {
  keep = app.session.setAside();
  console.error('The last song could not be opened; it is kept beside the new one.', e);
}
const first = new Project(doc, { seed: true });
if (!restored || !first.rows().length) first.initSong(basaltManifest as DeviceManifest, BASALT_PRESETS[0]);

// The open song is on disk within a second of any change, so pulling the plug loses at most that.
let timer: ReturnType<typeof setTimeout> | undefined;
let last = Promise.resolve();
doc.on('update', () => {
  if (!keep) return;
  timer ??= setTimeout(() => {
    timer = undefined;
    last = last.then(() => app.session.save(Y.encodeStateAsUpdate(doc))).catch((e) => console.error('Autosave failed', e));
  }, 800);
});
addEventListener('pagehide', () => keep && app.session.saveNow(Y.encodeStateAsUpdate(doc)));

// In an application MIDI is simply on; the person can still switch it off in ☰ → MIDI.
const midiKey = `fwm.midi.${app.user.id}`;
if (localStorage.getItem(midiKey) == null) localStorage.setItem(midiKey, JSON.stringify({ on: true, devices: {} }));

const midi = nativeMidi(app.midi);
const user = { ...app.user, color: '#4fc3ff' };
createRoot(document.getElementById('root')!).render(
  <div className="d-studio">
    <Studio doc={doc} user={user} songs={app.songs} presets={app.presets} midi={midi}
      hostMenu={{ label: 'Window', tip: 'Full screen (F11)', body: <span className="fwm-seg"><button type="button" onClick={() => app.fullScreen()}>Full screen</button></span> }} />
  </div>,
);

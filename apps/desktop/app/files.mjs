// Everything the application keeps on disk. No Electron in here, so it can be tested alone.
//   <music>/free-web-music/*.fwm   songs (JSON, one file each: copy them, back them up)
//   <data>/session.bin             the song that is open now (autosave)
//   <data>/presets/<device>.json   my presets
import { closeSync, existsSync, fsyncSync, mkdirSync, openSync, readFileSync, readdirSync, renameSync, statSync, unlinkSync, writeSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { dirname, join } from 'node:path';

/** All or nothing: a power cut leaves the old file or the new one, never half of one. */
export function writeSafe(file, data) {
  mkdirSync(dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  const fd = openSync(tmp, 'w');
  try {
    const buf = typeof data === 'string' ? Buffer.from(data) : Buffer.from(data.buffer, data.byteOffset, data.byteLength);
    for (let at = 0; at < buf.length; ) at += writeSync(fd, buf, at);
    fsyncSync(fd);
  } finally {
    closeSync(fd);
  }
  renameSync(tmp, file);
}
const json = (file, none) => {
  try {
    return JSON.parse(readFileSync(file, 'utf8'));
  } catch (e) {
    if (e.code === 'ENOENT') return none;
    throw e;
  }
};
const EXT = '.fwm';

export function makeFiles({ songsDir, dataDir, remove = async (f) => unlinkSync(f) }) {
  const session = join(dataDir, 'session.bin');
  /** A song's id is its file name: never a path. */
  const songFile = (id) => {
    if (typeof id !== 'string' || !id || /[/\\\0]/.test(id) || id.startsWith('.')) throw new Error('Not a song');
    return join(songsDir, id + EXT);
  };
  const presetFile = (device) => {
    if (typeof device !== 'string' || !/^[a-z0-9-]+$/.test(device)) throw new Error('Not an instrument');
    return join(dataDir, 'presets', device + '.json');
  };
  return {
    user() {
      const f = join(dataDir, 'user.json');
      let u = null;
      try {
        u = json(f, null);
      } catch {
        /* unreadable: a new one */
      }
      if (typeof u?.id === 'string' && typeof u?.name === 'string') return u;
      const made = { id: 'u' + randomUUID().slice(0, 8), name: 'Me' };
      writeSafe(f, JSON.stringify(made));
      return made;
    },
    loadSession: () => (existsSync(session) ? new Uint8Array(readFileSync(session)) : null),
    saveSession: (state) => writeSafe(session, state),
    /** It can't be opened: keep it under another name, so the new song's autosave does not replace it. */
    setSessionAside() {
      if (existsSync(session)) renameSync(session, join(dataDir, `session-${Date.now()}.bin`));
      return true;
    },
    async listSongs() {
      if (!existsSync(songsDir)) return [];
      return readdirSync(songsDir).filter((f) => f.endsWith(EXT) && !f.startsWith('.')).flatMap((f) => {
        try {
          const file = join(songsDir, f);
          return [{ id: f.slice(0, -EXT.length), name: String(json(file).name || f.slice(0, -EXT.length)), updated: statSync(file).mtimeMs }];
        } catch {
          return []; // not a song, or damaged: the others still show
        }
      }).sort((a, b) => b.updated - a.updated);
    },
    async loadSong(id) {
      const s = json(songFile(id), null);
      if (!s) throw new Error('Song not found');
      return s;
    },
    async saveSong(file, id) {
      if (!file || typeof file !== 'object' || !Array.isArray(file.tracks)) throw new Error('Not a song');
      let sid = id && existsSync(songFile(id)) ? id : '';
      if (!sid) {
        const base = String(file.name || 'Untitled').replace(/[^\p{L}\p{N} _()-]/gu, '').trim().slice(0, 60) || 'Untitled';
        sid = base;
        for (let n = 2; existsSync(songFile(sid)); n++) sid = `${base} ${n}`;
      }
      writeSafe(songFile(sid), JSON.stringify(file, null, 1));
      return sid;
    },
    removeSong: (id) => remove(songFile(id)),
    listPresets: async (device) => json(presetFile(device), []),
    async savePreset(device, preset) {
      const f = presetFile(device);
      writeSafe(f, JSON.stringify([...json(f, []).filter((p) => p.id !== preset.id), preset], null, 1));
    },
    async removePreset(device, id) {
      const f = presetFile(device);
      writeSafe(f, JSON.stringify(json(f, []).filter((p) => p.id !== id), null, 1));
    },
  };
}

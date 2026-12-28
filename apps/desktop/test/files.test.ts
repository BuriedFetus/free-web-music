// @vitest-environment node
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { makeFiles } from '../app/files.mjs';

let dir = '';
const make = () => makeFiles({ songsDir: join(dir, 'songs'), dataDir: join(dir, 'data') });
beforeEach(() => void (dir = mkdtempSync(join(tmpdir(), 'fwm-files-'))));
afterEach(() => rmSync(dir, { recursive: true, force: true }));
const song = (name: string) => ({ name, tracks: [] });

describe('the application’s files', () => {
  it('songs: one readable file each, never one over another, saving again keeps the file', async () => {
    const f = make();
    expect(await f.listSongs()).toEqual([]);
    const a = await f.saveSong(song('Été / 1'), null);
    const b = await f.saveSong(song('Été / 1'), null);
    expect([a, b]).toEqual(['Été  1', 'Été  1 2']);
    expect(await f.saveSong(song('Renamed'), a)).toBe(a);
    expect((await f.loadSong(a)).name).toBe('Renamed');
    writeFileSync(join(dir, 'songs', 'broken.fwm'), '{');
    expect((await f.listSongs()).map((s) => s.id).sort()).toEqual([a, b].sort());
    await f.removeSong(b);
    expect((await f.listSongs()).map((s) => s.id)).toEqual([a]);
    expect(readdirSync(join(dir, 'songs')).filter((x) => x.endsWith('.tmp'))).toEqual([]);
  });
  it('a name can never reach outside the folders', async () => {
    const f = make();
    for (const id of ['../data/user', '/etc/passwd', '..', 'a\\b', '']) await expect(f.loadSong(id)).rejects.toThrow();
    await expect(f.saveSong(song('x'), '../../x')).rejects.toThrow();
    await expect(f.savePreset('../x', { id: '1' })).rejects.toThrow();
  });
  it('the open song: saved, read back, and put aside instead of overwritten when it is damaged', () => {
    const f = make();
    expect(f.loadSession()).toBeNull();
    f.saveSession(new Uint8Array([1, 2, 3]));
    expect(f.loadSession()).toEqual(new Uint8Array([1, 2, 3]));
    expect(f.setSessionAside()).toBe(true);
    expect(f.loadSession()).toBeNull();
    const kept = readdirSync(join(dir, 'data')).filter((x) => /^session-\d+\.bin$/.test(x));
    expect([...readFileSync(join(dir, 'data', kept[0]))]).toEqual([1, 2, 3]);
  });
  it('presets per instrument, and one person who stays the same', async () => {
    const f = make();
    await f.savePreset('opal', { id: '1', name: 'A' });
    await f.savePreset('opal', { id: '1', name: 'B' });
    expect(await f.listPresets('opal')).toEqual([{ id: '1', name: 'B' }]);
    await f.removePreset('opal', '1');
    expect(await f.listPresets('opal')).toEqual([]);
    expect(make().user()).toEqual(f.user());
  });
});

type Json = any; // eslint-disable-line @typescript-eslint/no-explicit-any
export function writeSafe(file: string, data: string | Uint8Array): void;
export function makeFiles(o: { songsDir: string; dataDir: string; remove?(file: string): Promise<void> }): {
  user(): { id: string; name: string };
  loadSession(): Uint8Array | null;
  saveSession(state: Uint8Array): void;
  setSessionAside(): boolean;
  listSongs(): Promise<{ id: string; name: string; updated: number }[]>;
  loadSong(id: string): Promise<Json>;
  saveSong(file: Json, id?: string | null): Promise<string>;
  removeSong(id: string): Promise<void>;
  listPresets(device: string): Promise<Json[]>;
  savePreset(device: string, preset: Json): Promise<void>;
  removePreset(device: string, id: string): Promise<void>;
};

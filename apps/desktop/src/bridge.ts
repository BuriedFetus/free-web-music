// What app/preload.cjs offers the page: files and MIDI, and nothing else.
import type { SongFile, SongSummary, UserPreset } from '@fwm/studio';

export interface AppBridge {
  user: { id: string; name: string };
  session: { load(): Uint8Array | 'unreadable' | null; setAside(): boolean; save(state: Uint8Array): Promise<void>; saveNow(state: Uint8Array): void };
  songs: { list(): Promise<SongSummary[]>; load(id: string): Promise<SongFile>; save(file: SongFile, id?: string | null): Promise<string>; remove(id: string): Promise<void> };
  presets: { list(device: string): Promise<UserPreset[]>; save(device: string, preset: UserPreset): Promise<void>; remove(device: string, id: string): Promise<void> };
  /** Lines to and from the MIDI helper (midi/src/main.rs); `open` is false when it can't run here. */
  midi: { open(): Promise<boolean>; write(lines: string): void; close(): void; hear(fn: (lines: string[]) => void): () => void };
  fullScreen(): void;
}
declare global {
  interface Window {
    fwmApp: AppBridge;
  }
}

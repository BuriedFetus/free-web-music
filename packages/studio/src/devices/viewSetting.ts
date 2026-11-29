// A per-browser view setting for an instrument (which neck view, a zoom): kept by the core, never by the instrument
// calling localStorage itself (docs/INSTRUMENT-CONTRACT.md, N7). One place, so settings can be listed and reset.
// Song data never goes here: it lives in the store (shared with everyone) or with the host.
import { useCallback, useState } from 'react';

const PREFIX = 'fwm.view.';

function read(key: string): unknown {
  try {
    return JSON.parse(localStorage.getItem(key) || 'null');
  } catch {
    return null; // no storage (private mode, tests)
  }
}

/** `[value, update]`. `parse` turns what was saved (or null) into a valid value; `legacy` = an older storage key to read once. */
export function useViewSetting<T>(id: string, parse: (saved: unknown) => T, legacy?: string): [T, (f: (old: T) => T) => void] {
  const key = PREFIX + id;
  const [value, setValue] = useState<T>(() => parse(read(key) ?? (legacy ? read(legacy) : null)));
  const update = useCallback(
    (f: (old: T) => T) =>
      setValue((old) => {
        const next = f(old);
        try {
          localStorage.setItem(key, JSON.stringify(next));
        } catch {
          /* no storage */
        }
        return next;
      }),
    [key],
  );
  return [value, update];
}

/** Every view setting the core keeps (to show or reset them). */
export function viewSettingKeys(): string[] {
  try {
    return Object.keys(localStorage).filter((k) => k.startsWith(PREFIX));
  } catch {
    return [];
  }
}

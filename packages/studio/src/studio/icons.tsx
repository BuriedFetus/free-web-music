// The studio's own line icons (24×24, drawn in currentColor, so every look and skin colours them).
// One set for the whole studio: add new ones here rather than drawing them in a view.
const PATHS = {
  play: <path d="M7 5l12 7-12 7z" fill="currentColor" stroke="none" />,
  stop: <rect x="6" y="6" width="12" height="12" rx="1.5" fill="currentColor" stroke="none" />,
  rec: <circle cx="12" cy="12" r="6.5" fill="currentColor" stroke="none" />,
  loopTrack: <><path d="M4 12a7 7 0 0 1 12-5l2 2M20 12a7 7 0 0 1-12 5l-2-2M18 4v5h-5M6 20v-5h5" /><path d="M12 9.5v5" /></>,
  loopSong: <path d="M4 12a7 7 0 0 1 12-5l2 2M20 12a7 7 0 0 1-12 5l-2-2M18 4v5h-5M6 20v-5h5" />,
  wait: <path d="M7 3h10M7 21h10M8 3c0 5 8 5 8 9s-8 4-8 9M16 3c0 5-8 5-8 9s8 4 8 9" />,
  undo: <><path d="M9 14L4 9l5-5" /><path d="M4 9h10a6 6 0 0 1 0 12h-3" /></>,
  redo: <><path d="M15 14l5-5-5-5" /><path d="M20 9H10a6 6 0 0 0 0 12h3" /></>,
  sound: <><path d="M4 9v6h4l5 4V5L8 9z" /><path d="M16 9a4 4 0 0 1 0 6M19 6a8 8 0 0 1 0 12" /></>,
  mute: <><path d="M4 9v6h4l5 4V5L8 9z" /><path d="M17 9l5 6M22 9l-5 6" /></>,
  menu: <path d="M4 7h16M4 12h16M4 17h16" />,
  back: <path d="M15 18l-6-6 6-6" />,
  go: <path d="M7 17L17 7M9 7h8v8" />,
  look: <><path d="M12 3a9 9 0 1 0 0 18c1.2 0 2-.8 2-1.8 0-.5-.2-.9-.5-1.2-.3-.3-.5-.7-.5-1.2 0-1 .8-1.8 1.8-1.8H17a4 4 0 0 0 4-4c0-4.4-4-8-9-8z" /><circle cx="7.5" cy="11" r="1" /><circle cx="10" cy="7" r="1" /><circle cx="15" cy="7.5" r="1" /></>,
  layout: <><rect x="3" y="3" width="8" height="8" rx="1.5" /><rect x="13" y="3" width="8" height="8" rx="1.5" /><rect x="3" y="13" width="8" height="8" rx="1.5" /><rect x="13" y="13" width="8" height="8" rx="1.5" /></>,
  info: <><circle cx="12" cy="12" r="9" /><path d="M12 11v6" /><circle cx="12" cy="7.5" r="0.6" fill="currentColor" /></>,
  midi: <><circle cx="12" cy="12" r="9" /><path d="M10 20.5v-2h4v2" /><g fill="currentColor" stroke="none"><circle cx="6.8" cy="12" r="1.2" /><circle cx="8.3" cy="8.3" r="1.2" /><circle cx="12" cy="6.8" r="1.2" /><circle cx="15.7" cy="8.3" r="1.2" /><circle cx="17.2" cy="12" r="1.2" /></g></>,
  eye: <><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z" /><circle cx="12" cy="12" r="3" /></>,
  plus: <path d="M12 5v14M5 12h14" />,
  select: <><rect x="4" y="4" width="16" height="16" rx="1" strokeDasharray="3 2.5" /><path d="M13 13l7 3-3 1-1 3z" /></>,
  swap: <path d="M4 8h14M14 4l4 4-4 4M20 16H6M10 12l-4 4 4 4" />,
  help: <><circle cx="12" cy="12" r="9" /><path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.7.3-1 .9-1 1.7v.5" /><circle cx="12" cy="17" r="0.6" fill="currentColor" /></>,
  vSeq: <><rect x="3" y="5" width="7" height="5" rx="1" /><rect x="12" y="5" width="9" height="5" rx="1" /><rect x="3" y="14" width="11" height="5" rx="1" /><rect x="16" y="14" width="5" height="5" rx="1" /></>,
  vRoll: <><rect x="3" y="4" width="18" height="16" rx="1.5" /><path d="M7 4v16M3 9h4M3 14h4" /><path d="M10 8h4M13 12h5M10 16h3" /></>,
  vDevice: <><rect x="3" y="4" width="18" height="16" rx="2" /><circle cx="8.5" cy="10" r="2.5" /><circle cx="15.5" cy="10" r="2.5" /><path d="M6 16h12" /></>,
  vMixer: <><path d="M6 4v16M12 4v16M18 4v16" /><rect x="4" y="12" width="4" height="3" rx="1" /><rect x="10" y="7" width="4" height="3" rx="1" /><rect x="16" y="14" width="4" height="3" rx="1" /></>,
  vFx: <><rect x="3" y="8" width="5" height="8" rx="1" /><rect x="10" y="8" width="5" height="8" rx="1" /><path d="M8 12h2M15 12h2" /><path d="M17 12h4" /></>,
  vScope: <><rect x="3" y="4" width="18" height="16" rx="2" /><path d="M5 13c1.5-5 3-5 4.5 0s3 5 4.5 0 3-5 5-1" /></>,
  vLibrary: <><path d="M4 5a2 2 0 0 1 2-2h5v17H6a2 2 0 0 0-2 2z" /><path d="M20 5a2 2 0 0 0-2-2h-5v17h5a2 2 0 0 1 2 2z" /></>,
  trash: <><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13" /><path d="M10 11v6M14 11v6" /></>,
  save: <><path d="M5 3h11l3 3v15H5z" /><rect x="8" y="3" width="7" height="5" /><rect x="8" y="13" width="8" height="6" rx="1" /></>,
  search: <><circle cx="11" cy="11" r="6" /><path d="M20 20l-4.5-4.5" /></>,
  close: <path d="M6 6l12 12M18 6L6 18" />,
  edit: <><path d="M4 20h4L19 9l-4-4L4 16z" /><path d="M13.5 6.5l4 4" /></>,
  accent: <path d="M5 6l14 6-14 6" />,
  roll: <path d="M6 7v10M10.5 7v10M15 7v10M19 7v10" />,
  presets: <><rect x="3" y="5" width="18" height="14" rx="2" /><path d="M7 10h10M7 14h6" /></>,
  wave: <path d="M3 12c2-7 4-7 6 0s4 7 6 0 4-7 6 0" />,
  spectrum: <path d="M4 20V13M8 20V8M12 20V11M16 20V5M20 20v-9" />,
  freeze: <><path d="M12 3v18M4.2 7.5l15.6 9M4.2 16.5l15.6-9" /><path d="M9.5 4.5L12 7l2.5-2.5M9.5 19.5L12 17l2.5 2.5" /></>,
  gear: <><circle cx="12" cy="12" r="3" /><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1L7 17M17 7l2.1-2.1" /></>,
  fxSidechain: <path d="M2 6h4c2 0 1 12 4 12 4 0 4-12 8-12h4" />,
  fxCompressor: <path d="M12 2v6M9 5.5l3 3 3-3M12 22v-6M9 18.5l3-3 3 3M4 12h16" />,
  fxFilter: <path d="M2 8h9c4 0 4-3 6 2l3 10" />,
  fxLofi: <><rect x="3" y="6" width="18" height="12" rx="1.5" /><circle cx="8.5" cy="11.5" r="1.8" /><circle cx="15.5" cy="11.5" r="1.8" /><path d="M8 18l1.5-2.5h5L16 18" /></>,
  fxReverb: <path d="M4 20V5M8 20V8M12 20v-9M16 20v-6M20 20v-3" />,
  fxEq: <><path d="M6 4v16M12 4v16M18 4v16" /><path d="M3.5 15h5M9.5 8h5M15.5 13h5" /></>,
  fxDistortion: <path d="M2 12h3l2-7h4l2 14h4l2-7h3" />,
  fxChorus: <path d="M2 10c4-8 6 8 10 0s6 8 10 0M2 16c4-8 6 8 10 0s6 8 10 0" />,
  fxPhaser: <path d="M2 7h5l2 10 2-10h3l2 10 2-10h4" />,
  fxDelay: <path d="M4 4v16M10 8v12M15 12v8M20 16v4" />,
  power: <><path d="M12 3v8" /><path d="M6.3 6.8a8 8 0 1 0 11.4 0" /></>,
  alone: <><path d="M4 15v-3a8 8 0 0 1 16 0v3" /><rect x="3" y="14" width="4" height="6" rx="1.5" /><rect x="17" y="14" width="4" height="6" rx="1.5" /></>,
} as const;

export type IconId = keyof typeof PATHS;

export function Icon({ id }: { id: IconId }) {
  return (
    <svg className="fwm-i" viewBox="0 0 24 24" aria-hidden="true" focusable="false" fill="none" stroke="currentColor"
      strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
      {PATHS[id]}
    </svg>
  );
}

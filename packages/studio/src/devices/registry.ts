// The device library. Adding a device = a manifest + DSP in the engine + a UI component + an entry here.
// What each part must do, and what the core does for it: docs/INSTRUMENT-CONTRACT.md.
import type { ComponentType } from 'react';
import type { DeviceId, DeviceManifest } from '@fwm/engine';
import basaltManifest from '@fwm/engine/devices/basalt.json';
import flintManifest from '@fwm/engine/devices/flint.json';
import garnetManifest from '@fwm/engine/devices/garnet.json';
import { Basalt, type DeviceProps } from './basalt/Basalt';
import { BASALT_PRESETS, type Preset } from './basalt/presets';
import { Flint } from './flint/Flint';
import { FLINT_KITS } from './flint/kits';
import { Garnet } from './garnet/Garnet';
import { GARNET_PRESETS } from './garnet/presets';
import opalManifest from '@fwm/engine/devices/opal.json';
import { Opal } from './opal/Opal';
import { OPAL_PRESETS } from './opal/presets';
import quartzManifest from '@fwm/engine/devices/quartz.json';
import { Quartz } from './quartz/Quartz';
import { QUARTZ_PRESETS } from './quartz/presets';
import geodeManifest from '@fwm/engine/devices/geode.json';
import { Geode } from './geode/Geode';
import { GEODE_PRESETS } from './geode/presets';
import vabeerManifest from '@fwm/engine/devices/vabeer.json';
import { VaBeer } from './vabeer/VaBeer';
import { VABEER_PRESETS } from './vabeer/presets';
import snapManifest from '@fwm/engine/devices/snap.json';
import { Snap } from './snap/Snap';
import { SNAP_PRESETS } from './snap/presets';
import vitriolManifest from '@fwm/engine/devices/vitriol.json';
import { Vitriol } from './vitriol/Vitriol';
import { VITRIOL_PRESETS } from './vitriol/presets';
import agateManifest from '@fwm/engine/devices/agate.json';
import { Agate } from './agate/Agate';
import { AGATE_PRESETS } from './agate/presets';

export interface DeviceEntry {
  id: string;
  name: string;
  kind: string;
  category: 'Synths' | 'Strings' | 'Drums' | 'Keys & pads' | 'Samplers';
  /** Range shown in the piano roll (MIDI notes). */
  roll: { low: number; high: number };
  /** Default pitch when a step is switched on in the main sequencer. */
  rootNote: number;
  available: boolean;
  /** When it arrives, for devices not built yet. */
  soon?: string;
  manifest?: DeviceManifest;
  Component?: ComponentType<DeviceProps>;
  presets?: Preset[];
  /** Params a preset never saves or changes (Geode: Mica's place, the tape trim): they don't make a sound "edited". */
  presetKeep?: string[];
  /** SEND knobs on its panel in the studio (the designer's pick, UI rule 3). */
  sendKnobs?: boolean;
  /** Its face shows and edits the open pattern's notes (`host.pattern`): Vitriol's tubes. */
  showsPattern?: boolean;
  /** How notes are edited and played: a piano roll and piano keys, or drum pads (grid + A–K keys). */
  layout?: 'piano' | 'pads';
  /** Its preferred shape (contract P6): the width its face is designed at, in layout px (the core scales it to any
   * panel), and optionally the least height of its star part (the element marked `data-star`, like Geode's room), so a
   * big screen grows the face only as far as that part keeps its height. */
  shape?: { width: number; starMin?: number };
}

/** The width a face is designed at when its entry does not say (every instrument so far). */
export const FACE_WIDTH = 980;

export const LIBRARY: DeviceEntry[] = [
  {
    id: 'basalt', name: 'Basalt', kind: 'Mono bass synth', category: 'Synths', roll: { low: 24, high: 60 }, rootNote: 36,
    available: true, manifest: basaltManifest as DeviceManifest, Component: Basalt, presets: BASALT_PRESETS, sendKnobs: true,
  },
  {
    id: 'garnet', name: 'Garnet', kind: 'String synth: strum & pick', category: 'Strings', roll: { low: 40, high: 84 }, rootNote: 52,
    available: true, manifest: garnetManifest as DeviceManifest, Component: Garnet, presets: GARNET_PRESETS, sendKnobs: true,
  },
  { id: 'cobalt', name: 'Cobalt', kind: 'Chip lead + arpeggiator', category: 'Synths', roll: { low: 60, high: 96 }, rootNote: 72, available: false, soon: 'Phase 5' },
  {
    id: 'quartz', name: 'Quartz', kind: 'FM keys: tines, bells, organs', category: 'Keys & pads', roll: { low: 36, high: 96 }, rootNote: 60,
    available: true, manifest: quartzManifest as DeviceManifest, Component: Quartz, presets: QUARTZ_PRESETS, sendKnobs: true,
  },
  {
    id: 'opal', name: 'Opal', kind: 'Pad synth: 8 voices, stack & chorus', category: 'Keys & pads', roll: { low: 36, high: 84 }, rootNote: 60,
    available: true, manifest: opalManifest as DeviceManifest, Component: Opal, presets: OPAL_PRESETS, sendKnobs: true,
  },
  {
    id: 'geode', name: 'Geode', kind: "Sampler: record anything into Mica's room", category: 'Samplers', roll: { low: 36, high: 84 }, rootNote: 60,
    available: true, manifest: geodeManifest as unknown as DeviceManifest, Component: Geode, presets: GEODE_PRESETS, presetKeep: ['px', 'pz', 'start', 'end'],
    shape: { width: FACE_WIDTH, starMin: 380 },
  },
  {
    id: 'vabeer', name: 'VA_BEER', kind: 'Two drinkers at a bar: a playful analog synth', category: 'Synths', roll: { low: 36, high: 84 }, rootNote: 60,
    available: true, manifest: vabeerManifest as unknown as DeviceManifest, Component: VaBeer, presets: VABEER_PRESETS,
    shape: { width: FACE_WIDTH, starMin: 550 }, // the bar: at least its 16:9 height at the face width (980 × 9 / 16). No on-screen keys (maintainer, round 13): the bar is the whole face
  },
  {
    id: 'snap', name: 'SNAP', kind: 'Chords, keys and plucks in a night greenhouse', category: 'Synths', roll: { low: 36, high: 96 }, rootNote: 60,
    available: true, manifest: snapManifest as unknown as DeviceManifest, Component: Snap, presets: SNAP_PRESETS,
    shape: { width: FACE_WIDTH, starMin: 550 }, // the greenhouse, 16:9 as VA_BEER's bar; its plants are its keys
  },
  {
    id: 'vitriol', name: 'Vitriol', kind: 'Acid lines from a night laboratory', category: 'Synths', roll: { low: 24, high: 72 }, rootNote: 36,
    available: true, manifest: vitriolManifest as unknown as DeviceManifest, Component: Vitriol, presets: VITRIOL_PRESETS, showsPattern: true,
    shape: { width: FACE_WIDTH, starMin: 550 }, // the laboratory, 16:9 as SNAP's greenhouse; its tubes are the pattern's notes
  },
  {
    id: 'agate', name: 'Agate', kind: 'Wavetable synth: draw your waves', category: 'Synths', roll: { low: 24, high: 96 }, rootNote: 60,
    available: true, manifest: agateManifest as unknown as DeviceManifest, Component: Agate, presets: AGATE_PRESETS,
    shape: { width: FACE_WIDTH, starMin: 550 }, // one 16:9 screen, as the drawn faces before it
  },
  {
    id: 'flint', name: 'Flint', kind: 'Drum machine', category: 'Drums', roll: { low: 36, high: 43 }, rootNote: 36, layout: 'pads',
    available: true, manifest: flintManifest as DeviceManifest, Component: Flint, presets: FLINT_KITS, sendKnobs: true,
  },
];

export const deviceEntry = (id: DeviceId | string) => LIBRARY.find((d) => d.id === id);

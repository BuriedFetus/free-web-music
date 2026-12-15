// @fwm/studio public API.
import './styles/studio.css';

export { Basalt, type BasaltProps, type DeviceProps } from './devices/basalt/Basalt';
export { Flint } from './devices/flint/Flint';
export { Garnet } from './devices/garnet/Garnet';
export { GARNET_PRESETS } from './devices/garnet/presets';
export { Opal } from './devices/opal/Opal';
export { OPAL_PRESETS } from './devices/opal/presets';
export { Quartz } from './devices/quartz/Quartz';
export { QUARTZ_PRESETS } from './devices/quartz/presets';
export { Geode } from './devices/geode/Geode';
export { GEODE_PRESETS } from './devices/geode/presets';
export { VaBeer } from './devices/vabeer/VaBeer';
export { VABEER_PRESETS } from './devices/vabeer/presets';
export { Shell, ShellPresetIcon, ShellSends, type ShellProps, type ShellPreset } from './devices/Shell'; // the instrument shell (docs/INSTRUMENT-CONTRACT.md)
export { TapeStore, browserTapeStorage, demoTape, makeTape, type Tape, type TapeStorage } from './model/sampleStore';
export { chordsOfKey, CHORD_TYPES, TUNING as GARNET_TUNING, type Chord, type ChordType } from './devices/garnet/music';
export { FLINT_KITS, DRUM_TYPES, CHARACTERS } from './devices/flint/kits';
export { BASALT_PRESETS, type Preset } from './devices/basalt/presets';
export { Scope } from './devices/Scope';
export { EngineProvider, useEngine, type EngineStatus } from './engine/EngineProvider';
export { useDeviceState, useDeviceSync, useEffectiveValue, useModSources } from './engine/useDeviceSync';
export { useComputerKeys, KEY_MAP } from './hooks/useComputerKeys';
export { canRoute, createDeviceStore, defaults, modRange, MAX_ROUTES, type DeviceState, type DeviceStore, type Route } from './model/deviceStore';
export { formatParam, toNormal, toPhysical } from './model/params';
export * from './primitives';
export { ThemeRoot, useDeviceTokens, usePrimitives, type StudioTheme } from './theme/Theme';
export { Studio, type StudioProps } from './studio/Studio';
export * from './model/fx';
export { Project, BAR, DEFAULT_MIX, MAX_LEN, MAX_ROW, PAD_NOTE, PADS, SCHEMA, patternKey, type MixSettings, type Note, type PatternInfo, type SeqSettings, type SongFile, type SongRow, type TapeMeta, type TrackInfo } from './model/project';
export { DEFAULT_KEY, NOTE_NAMES, SCALES, inKey, isRoot, keyLabel, type SongKey } from './model/scales';
export { PresenceModel, type Peer, type PresenceState, type Touch } from './collab/presence';
export type { LiveChannel, LiveMessage, PresetLibrary, SongLibrary, SongSummary, StudioUser, UserPreset } from './collab/types';
export { browserPresetLibrary } from './model/myPresets';
export type { DeviceHost } from './devices/basalt/Basalt';
export { LIBRARY, deviceEntry, type DeviceEntry } from './devices/registry';
export { lookBrief, prepareLook, LOOK_EXAMPLE, lookStorageKey } from './model/look';

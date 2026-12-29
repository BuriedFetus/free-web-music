// Names of the factory presets, in Program Change order (bundled by build.mjs).
import { BASALT_PRESETS } from '../../packages/studio/src/devices/basalt/presets';
import { GARNET_PRESETS } from '../../packages/studio/src/devices/garnet/presets';
import { QUARTZ_PRESETS } from '../../packages/studio/src/devices/quartz/presets';
import { OPAL_PRESETS } from '../../packages/studio/src/devices/opal/presets';
import { GEODE_PRESETS } from '../../packages/studio/src/devices/geode/presets';
import { VABEER_PRESETS } from '../../packages/studio/src/devices/vabeer/presets';
import { FLINT_KITS } from '../../packages/studio/src/devices/flint/kits';
const all = { basalt: BASALT_PRESETS, garnet: GARNET_PRESETS, quartz: QUARTZ_PRESETS, opal: OPAL_PRESETS, geode: GEODE_PRESETS, vabeer: VABEER_PRESETS, flint: FLINT_KITS };
export const presets: Record<string, string[]> = Object.fromEntries(Object.entries(all).map(([k, v]) => [k, v.map((p) => p.name)]));

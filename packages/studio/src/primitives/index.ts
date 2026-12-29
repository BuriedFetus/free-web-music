import { Button } from './Button';
import { Fader } from './Fader';
import { Keys } from './Keys';
import { Knob } from './Knob';
import { Screen } from './Screen';
import type { Primitives } from './types';

export const defaultPrimitives: Primitives = { Knob, Fader, Button, Screen, Keys };
export { Button, Fader, Keys, Knob, Screen };
export { noteName } from './Keys';
// safe building blocks (docs/INSTRUMENT-CONTRACT.md G6, G7)
export { pointerSpace, type Space, type PointerXY } from './space';
export { trigger, peak, fitGain, nextGain, traceY, type TraceFit } from './trace';
export type * from './types';
export * from './scene';

// A choice among a few (a row of buttons), the same on every face that uses it. A modulator's two questions are asked in
// the same words and order everywhere (UI rule 10): Trigger = Each note | Free run, Tempo = Hz or Seconds | Sync.
import type { ParamSpec } from '@fwm/engine';
import { usePrimitives } from '../theme/Theme';

const FIRST = ['Each note', 'Hz', 'Seconds'];
export function Choices({ spec, value, onPick }: { spec: ParamSpec; value: number; onPick(i: number): void }) {
  const { Button } = usePrimitives();
  const word = /(trigger|tempo)$/.exec(spec.label)?.[1];
  const order = spec.options!.map((o, i) => ({ o, i })).sort((a, b) => +FIRST.includes(b.o) - +FIRST.includes(a.o));
  return (
    <div className="fwm-choices">
      {word && <span className="fwm-choices__word">{word[0].toUpperCase() + word.slice(1)}</span>}
      <div className="fwm-seg fwm-seg--wrap" role="group" aria-label={spec.label}>
        {order.map(({ o, i }) => <Button key={o} variant="seg" pressed={Math.round(value) === i} label={`${spec.label}: ${o}`} onPress={() => onPick(i)}>{o}</Button>)}
      </div>
    </div>
  );
}

// MIDI numbers ↔ the studio's stored values (docs/MIDI.md). 7 bits for a CC, 14 for an NRPN.
// The middle of the range is exactly 0.5 and the top exactly 1, so a centred knob stays centred.
export type MidiType = 'float' | 'list' | 'flags';

export function encode(type: MidiType, v: number, bits: 7 | 14, count = 1): number {
  const size = 2 ** bits;
  if (type === 'flags') return Math.max(0, Math.min(127, Math.round(v)));
  if (type === 'list') return Math.floor(((Math.max(0, Math.min(count - 1, Math.round(v))) + 0.5) * size) / count);
  const x = Math.max(0, Math.min(1, v));
  return x <= 0.5 ? Math.round(x * size) : size / 2 + Math.round((x - 0.5) * (size - 2));
}

export function decode(type: MidiType, n: number, bits: 7 | 14, count = 1): number {
  const size = 2 ** bits;
  if (type === 'flags') return Math.min(127, n);
  if (type === 'list') return Math.floor((n * count) / size);
  return n <= size / 2 ? n / size : 0.5 + (n - size / 2) / (size - 2);
}

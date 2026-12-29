// MIDI numbers ↔ the studio's stored values (docs/MIDI.md). MIDI 1.0: 7 bits for a CC, 14 for an NRPN; MIDI 2.0: 32 for both.
// The middle of the range is exactly 0.5 and the top exactly 1, so a centred knob stays centred.
export type MidiType = 'float' | 'list' | 'flags';
export type Bits = 7 | 14 | 32;
/** MIDI 1.0 bytes, or one MIDI 2.0 message (a Universal MIDI Packet, in 32-bit words). SysEx is always bytes. */
export type MidiMessage = number[] | Uint32Array;

export function encode(type: MidiType, v: number, bits: Bits, count = 1): number {
  const size = 2 ** bits;
  if (type === 'flags') return Math.max(0, Math.min(127, Math.round(v))) * (bits === 32 ? 2 ** 25 : 1); // 32 bits: in the top 7, as MIDI 2.0 widens a 7-bit value
  if (type === 'list') return Math.floor(((Math.max(0, Math.min(count - 1, Math.round(v))) + 0.5) * size) / count);
  const x = Math.max(0, Math.min(1, v));
  return x <= 0.5 ? Math.round(x * size) : size / 2 + Math.round((x - 0.5) * (size - 2));
}

export function decode(type: MidiType, n: number, bits: Bits, count = 1): number {
  const size = 2 ** bits;
  if (type === 'flags') return Math.min(127, bits === 32 ? Math.floor(n / 2 ** 25) : n);
  if (type === 'list') return Math.floor((n * count) / size);
  return n <= size / 2 ? n / size : 0.5 + (n - size / 2) / (size - 2);
}

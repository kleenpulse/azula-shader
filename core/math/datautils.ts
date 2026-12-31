import { NAME } from "../name.ts";
import { clamp } from "./mathutils.ts";

const float = new Float32Array(1);
const bits = new Uint32Array(float.buffer);

/** The sixteen bits of a half float, as a whole number. What does not fit is cut off, not rounded, and the largest number is 65504. */
export function toHalfFloat(value: number): number {
  if (Math.abs(value) > 65504) console.warn(`${NAME}: ${value} is too large for a half float.`);
  float[0] = clamp(value, -65504, 65504);
  const f = bits[0]!;
  const sign = (f >>> 16) & 0x8000;
  const exponent = ((f >>> 23) & 0xff) - 127;
  const mantissa = f & 0x7fffff;
  if (exponent < -24) return sign;
  // Below 2^-14 the exponent stays where it is, and the leading 1 that is otherwise left out has to be written down.
  if (exponent < -14) return sign | ((mantissa | 0x800000) >> (-1 - exponent));
  // Only "not a number" gets past 15.
  return sign | (Math.min(exponent + 15, 31) << 10) | (mantissa >> 13);
}

export function fromHalfFloat(half: number): number {
  const exponent = (half >> 10) & 31;
  const mantissa = half & 0x3ff;
  if (exponent === 0) return (half & 0x8000 ? -mantissa : mantissa) * 2 ** -24;
  bits[0] = ((half & 0x8000) << 16) | ((exponent === 31 ? 255 : exponent + 112) << 23) | (mantissa << 13);
  return float[0]!;
}

export const DataUtils = { toHalfFloat, fromHalfFloat };

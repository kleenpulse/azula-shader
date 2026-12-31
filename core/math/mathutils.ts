export const DEG2RAD = Math.PI / 180;
export const RAD2DEG = 180 / Math.PI;

/** A random name that nothing else has: a UUID of version 4 (RFC 9562). */
export function generateUUID(): string {
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (digit) =>
    Math.floor(digit === "x" ? Math.random() * 16 : 8 + Math.random() * 4).toString(16),
  );
}

export function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

/** The remainder that is never negative: −1 modulo 5 is 4. */
export function euclideanModulo(n: number, m: number): number {
  return ((n % m) + m) % m;
}

/** Takes x from the span a1…a2 to the same place in the span b1…b2. */
export function mapLinear(x: number, a1: number, a2: number, b1: number, b2: number): number {
  return b1 + ((x - a1) * (b2 - b1)) / (a2 - a1);
}

/** Where a value sits between x and y: 0 at x, 1 at y. */
export function inverseLerp(x: number, y: number, value: number): number {
  return x === y ? 0 : (value - x) / (y - x);
}

export function lerp(x: number, y: number, t: number): number {
  return (1 - t) * x + t * y;
}

/** Moves x towards y by a share that does not depend on the frame rate. `dt` is in seconds. */
export function damp(x: number, y: number, lambda: number, dt: number): number {
  return lerp(x, y, 1 - Math.exp(-lambda * dt));
}

/** Runs from 0 to `length` and back again as x grows. */
export function pingpong(x: number, length = 1): number {
  return length - Math.abs(euclideanModulo(x, length * 2) - length);
}

export function smoothstep(x: number, min: number, max: number): number {
  if (x <= min) return 0;
  if (x >= max) return 1;
  const t = (x - min) / (max - min);
  return t * t * (3 - 2 * t);
}

/** Smoother still: it starts and ends without a jolt (Ken Perlin). */
export function smootherstep(x: number, min: number, max: number): number {
  if (x <= min) return 0;
  if (x >= max) return 1;
  const t = (x - min) / (max - min);
  return t * t * t * (t * (t * 6 - 15) + 10);
}

/** A whole number from low to high, both included. */
export function randInt(low: number, high: number): number {
  return low + Math.floor(Math.random() * (high - low + 1));
}

export function randFloat(low: number, high: number): number {
  return low + Math.random() * (high - low);
}

/** A number within half a range on either side of 0. */
export function randFloatSpread(range: number): number {
  return range * (0.5 - Math.random());
}

let seed = 1234567;

/** 0…1, the same row of numbers every time. A number given to it starts a row of its own (Mulberry32). */
export function seededRandom(s?: number): number {
  if (s !== undefined) seed = s;
  seed += 0x6d2b79f5;
  let t = seed;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

export function degToRad(degrees: number): number {
  return degrees * DEG2RAD;
}

export function radToDeg(radians: number): number {
  return radians * RAD2DEG;
}

export function isPowerOfTwo(value: number): boolean {
  return value > 0 && Number.isInteger(value) && 2 ** Math.round(Math.log2(value)) === value;
}

export function ceilPowerOfTwo(value: number): number {
  return 2 ** Math.ceil(Math.log2(value));
}

export function floorPowerOfTwo(value: number): number {
  return 2 ** Math.floor(Math.log2(value));
}

/** The whole number that stands for 1 in an array of this kind, or undefined where numbers are stored as they are. */
export function getNormalizationScale(array: ArrayBufferView): number | undefined {
  switch (array.constructor) {
    case Uint32Array:
      return 4294967295;
    case Uint16Array:
      return 65535;
    case Uint8Array:
    case Uint8ClampedArray:
      return 255;
    case Int32Array:
      return 2147483647;
    case Int16Array:
      return 32767;
    case Int8Array:
      return 127;
    default:
      return undefined;
  }
}

/** What a stored number means to a shader: 0…1 or −1…1, where the array holds whole numbers. */
export function denormalize(value: number, array: ArrayBufferView): number {
  const scale = getNormalizationScale(array);
  return scale === undefined ? value : Math.max(value / scale, -1);
}

/** The way back: the number to store so that a shader reads `value`. */
export function normalize(value: number, array: ArrayBufferView): number {
  const scale = getNormalizationScale(array);
  return scale === undefined ? value : Math.round(value * scale);
}

export const MathUtils = {
  DEG2RAD,
  RAD2DEG,
  generateUUID,
  clamp,
  euclideanModulo,
  mapLinear,
  inverseLerp,
  lerp,
  damp,
  pingpong,
  smoothstep,
  smootherstep,
  randInt,
  randFloat,
  randFloatSpread,
  seededRandom,
  degToRad,
  radToDeg,
  isPowerOfTwo,
  ceilPowerOfTwo,
  floorPowerOfTwo,
  normalize,
  denormalize,
};

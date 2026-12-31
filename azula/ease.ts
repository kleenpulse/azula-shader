/** Small maths used everywhere. All of it is pure. */
export const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
/** Where x sits between a and b, held to 0…1. */
export const range = (x: number, a: number, b: number) => clamp((x - a) / (b - a));
export const remap = (x: number, a: number, b: number, c: number, d: number) => lerp(c, d, range(x, a, b));

export const smooth = (t: number) => t * t * (3 - 2 * t);
export const smoother = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);
export const in2 = (t: number) => t * t;
export const in3 = (t: number) => t * t * t;
export const out2 = (t: number) => 1 - (1 - t) ** 2;
export const out3 = (t: number) => 1 - (1 - t) ** 3;
export const inOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
/** Goes a little past the end, then settles. */
export const outBack = (t: number, s = 1.4) => 1 + (s + 1) * (t - 1) ** 3 + s * (t - 1) ** 2;
/** A damped spring from 0 to 1. `t` in seconds. */
export const spring = (t: number, freq = 2.2, damping = 5) => (t <= 0 ? 0 : 1 - Math.exp(-damping * t) * Math.cos(freq * Math.PI * 2 * t));
/** Up and back down: 0 at both ends, 1 in the middle. */
export const bump = (t: number) => Math.sin(clamp(t) * Math.PI);
/** Rises over [a,b], stays, falls over [c,d]. */
export const plateau = (x: number, a: number, b: number, c: number, d: number) => smooth(range(x, a, b)) * (1 - smooth(range(x, c, d)));
/** Moves a toward b at a rate that does not depend on the frame rate. For live, pointer-driven things only. */
export const damp = (a: number, b: number, lambda: number, dt: number) => lerp(a, b, 1 - Math.exp(-lambda * dt));

/** A seeded random source: the same seed always gives the same world. */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Smooth one-dimensional noise, −1…1. For drift and breathing. */
export function wander(x: number, seed = 0): number {
  const h = (n: number) => {
    const s = Math.sin((n + seed * 57.31) * 127.1) * 43758.5453;
    return (s - Math.floor(s)) * 2 - 1;
  };
  const i = Math.floor(x);
  return lerp(h(i), h(i + 1), smoother(x - i));
}

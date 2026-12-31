// Turns as four numbers in a long list, which is how a mixer keeps them.

/**
 * How much of the second there is when two things are blended. It lies here and is not handed over, because Chrome makes an object of
 * every fraction that is given to a function, and a crowd blends a hundred thousand times for every picture.
 */
export const share = new Float64Array(1);

/**
 * Blends the turn at `i` in `a` with the one at `j` in `b`: from one to the other at an even speed, the short way round.
 * Ken Shoemake, "Animating Rotation with Quaternion Curves".
 */
export function slerp(a: ArrayLike<number>, i: number, b: ArrayLike<number>, j: number, to: Float64Array, at: number): void {
  // prettier-ignore
  const ax = a[i]!, ay = a[i + 1]!, az = a[i + 2]!, aw = a[i + 3]!,
    bx = b[j]!, by = b[j + 1]!, bz = b[j + 2]!, bw = b[j + 3]!;
  if (ax === bx && ay === by && az === bz && aw === bw) {
    to[at] = ax;
    to[at + 1] = ay;
    to[at + 2] = az;
    to[at + 3] = aw;
    return;
  }
  const t = share[0]!;
  const cos = ax * bx + ay * by + az * bz + aw * bw;
  const near = Math.abs(cos);
  let mine = 1 - t;
  // A quaternion and its opposite are the same turn: take the nearer of the two.
  let yours = cos < 0 ? -t : t;
  if (near < 0.9995) {
    const angle = Math.acos(near);
    const sin = Math.sin(angle);
    mine = Math.sin(mine * angle) / sin;
    yours = Math.sin(yours * angle) / sin;
  }
  const x = ax * mine + bx * yours;
  const y = ay * mine + by * yours;
  const z = az * mine + bz * yours;
  const w = aw * mine + bw * yours;
  // So close together that a straight line will do, which cuts the corner by a hair.
  const s = near < 0.9995 ? 1 : 1 / Math.sqrt(x * x + y * y + z * z + w * w);
  to[at] = x * s;
  to[at + 1] = y * s;
  to[at + 2] = z * s;
  to[at + 3] = w * s;
}

/** First the turn at `j` in `b`, then the one at `i` in `a`. */
export function multiply(a: ArrayLike<number>, i: number, b: ArrayLike<number>, j: number, to: Float32Array | Float64Array, at: number): void {
  // prettier-ignore
  const ax = a[i]!, ay = a[i + 1]!, az = a[i + 2]!, aw = a[i + 3]!,
    bx = b[j]!, by = b[j + 1]!, bz = b[j + 2]!, bw = b[j + 3]!;
  to[at] = ax * bw + aw * bx + ay * bz - az * by;
  to[at + 1] = ay * bw + aw * by + az * bx - ax * bz;
  to[at + 2] = az * bw + aw * bz + ax * by - ay * bx;
  to[at + 3] = aw * bw - ax * bx - ay * by - az * bz;
}

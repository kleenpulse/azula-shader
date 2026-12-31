/**
 * Works out the table with which rough and smooth surfaces mirror glowing rectangles: `bun tools/lobes.ts` prints it for areas.ts.
 *
 * Heitz, Dupuy, Hill and Neubelt, "Real-Time Polygonal-Light Shading with Linearly Transformed Cosines" (2016): what GGX facets send towards
 * the eye looks like a cosine that somebody has narrowed, leant and tilted, and through a cosine a polygon can be seen in closed form. The
 * four numbers that say how are found here by trying. They are kept in relation to how wide a mirror of that roughness blurs things. So they
 * change little from one place in the table to the next, and one byte for each of 16 by 16 places is enough.
 */
import { LOBES, LOBE_TOPS } from "../core/shaders/areas.ts";

type Way = [x: number, y: number, z: number];
/** `wide` in the plane of the eye and `high` across it, how far it leans, and the angle between its middle and the normal. */
export interface Lobe {
  wide: number;
  high: number;
  lean: number;
  tilt: number;
}
const { PI, abs, acos, atan2, cos, hypot, max, min, sin, sqrt } = Math;

/** How likely facets are to look into a direction whose cosine with the normal is `nh`. */
const facets = (nh: number, a: number): number => (a * a) / (PI * (nh * nh * (a * a - 1) + 1) ** 2);

/** What a white surface sends from `l` to `v`, as in lights_physical_pars_fragment, times the cosine of `l`. The normal is z. */
export function sent(v: Way, l: Way, a: number): number {
  if (l[2] <= 0) return 0;
  const nh = (v[2] + l[2]) / hypot(v[0] + l[0], v[1] + l[1], v[2] + l[2]);
  const hidden = l[2] * sqrt(a * a + (1 - a * a) * v[2] ** 2) + v[2] * sqrt(a * a + (1 - a * a) * l[2] ** 2);
  return (facets(nh, a) * 0.5 * l[2]) / hidden;
}
/** A direction in which a facet mirrors the eye, for two numbers from 0 to 1. */
export function mirrored(v: Way, a: number, s: number, t: number): Way {
  const z = sqrt((1 - t) / (1 + (a * a - 1) * t));
  const r = sqrt(1 - z * z);
  const h: Way = [r * cos(2 * PI * s), r * sin(2 * PI * s), z];
  const vh = v[0] * h[0] + v[1] * h[1] + v[2] * h[2];
  return [2 * vh * h[0] - v[0], 2 * vh * h[1] - v[1], 2 * vh * h[2] - v[2]];
}
/** How often `mirrored` gives that direction. */
export function often(v: Way, l: Way, a: number): number {
  const h: Way = [v[0] + l[0], v[1] + l[1], v[2] + l[2]];
  const size = hypot(...h);
  const nh = h[2] / size;
  return (facets(nh, a) * nh * size) / (4 * abs(v[0] * h[0] + v[1] * h[1] + v[2] * h[2]));
}

/** The changed cosine in one direction, and a direction drawn from it. */
function through({ wide, high, lean, tilt }: Lobe, l: Way): number {
  const [c, s] = [cos(tilt), sin(tilt)];
  const z = l[2] * c - l[0] * s;
  const x = (l[0] * c + l[2] * s - lean * z) / wide;
  const size = hypot(x, l[1] / high, z);
  return max(z, 0) / (PI * wide * high * size ** 4);
}
function drawn({ wide, high, lean, tilt }: Lobe, s: number, t: number): Way {
  const z = sqrt(1 - s);
  const x = wide * sqrt(s) * cos(2 * PI * t) + lean * z;
  const y = high * sqrt(s) * sin(2 * PI * t);
  const size = hypot(x, y, z);
  return [(x * cos(tilt) - z * sin(tilt)) / size, y / size, (x * sin(tilt) + z * cos(tilt)) / size];
}

/** How much a white surface sends to the eye in all, and the angle of the middle of it. */
export function middle(v: Way, a: number, tries = 64): { tilt: number; amount: number } {
  let [x, z, amount] = [0, 0, 0];
  for (let i = 0; i < tries * tries; i++) {
    const l = mirrored(v, a, ((i % tries) + 0.5) / tries, (Math.floor(i / tries) + 0.5) / tries);
    const share = sent(v, l, a) / often(v, l, a) / tries ** 2;
    if (!(share > 0)) continue;
    amount += share;
    x += share * l[0];
    z += share * l[2];
  }
  return { tilt: atan2(-x, z), amount };
}
/** How far the two are apart. Where one of them has much, it is looked at more often. */
function apart(v: Way, a: number, amount: number, lobe: Lobe, tries = 24): number {
  let sum = 0;
  for (let i = 0; i < tries * tries; i++) {
    const [s, t] = [((i % tries) + 0.5) / tries, (Math.floor(i / tries) + 0.5) / tries];
    for (const l of [drawn(lobe, s, t), mirrored(v, a, s, t)]) sum += abs(sent(v, l, a) - amount * through(lobe, l)) ** 3 / (often(v, l, a) + through(lobe, l));
  }
  return sum;
}

/** The lowest place of a function, found by a triangle that crawls downhill: Nelder and Mead, "A Simplex Method for Function Minimization" (1965). */
function lowest(height: (at: number[]) => number, start: number[], step: number): number[] {
  const n = start.length;
  const put = (at: number[]) => ({ at, height: height(at) });
  const all = [start, ...start.map((_, i) => start.map((x, k) => x + (k === i ? step : 0)))].map(put);
  for (let round = 0; round < 160; round++) {
    all.sort((a, b) => a.height - b.height);
    const [best, worst] = [all[0]!, all[n]!];
    if (worst.height - best.height <= 1e-7 * (worst.height + best.height)) break;
    const centre = start.map((_, i) => all.slice(0, n).reduce((sum, { at }) => sum + at[i]! / n, 0));
    const along = (way: number) => put(centre.map((x, i) => x + way * (worst.at[i]! - x)));
    const other = along(-1);
    if (other.height < best.height) {
      const farther = along(-2);
      all[n] = farther.height < other.height ? farther : other;
    } else if (other.height < all[n - 1]!.height) all[n] = other;
    else {
      const nearer = along(other.height < worst.height ? -0.5 : 0.5);
      if (nearer.height < min(worst.height, other.height)) all[n] = nearer;
      else for (let i = 1; i <= n; i++) all[i] = put(all[i]!.at.map((x, k) => (x + best.at[k]!) / 2));
    }
  }
  return all.sort((a, b) => a.height - b.height)[0]!.at;
}

/** The numbers for one roughness and one cosine between the normal and the eye, as they are kept. `guess` are those of a neighbour. */
export function fit(roughness: number, nv: number, guess: number[] = [0.6, 0.6, 0, 0]): number[] {
  const a = roughness ** 2;
  const v: Way = [sqrt(1 - nv * nv), 0, nv];
  const { tilt, amount } = middle(v, a);
  // Seen head-on it is as wide as it is high, and does not lean.
  const straight = nv > 0.99999;
  const kept = ([wide, high, lean]: number[]): number[] => [
    max(abs(wide!), 1e-4),
    max(abs(straight ? wide! : high!), 1e-4),
    straight ? 0 : lean!,
    straight ? 0 : (acos(nv) - tilt) / a,
  ];
  const best = lowest((at) => apart(v, a, amount, lobeOf(kept(at), roughness, nv)), guess.slice(0, 3), 0.05);
  return kept(best);
}
/** What the kept numbers mean. A mirror of that roughness blurs things over about two times its square. */
export const lobeOf = ([wide, high, lean, back]: number[], roughness: number, nv: number): Lobe => {
  const a = roughness ** 2;
  return { wide: wide! * 2 * a, high: high! * 2 * a, lean: -lean! * 2 * a, tilt: acos(nv) - back! * a };
};

/** The whole table, a byte for each number: roughness along a row, from row to row what the cosine lacks of 1, below a root. */
export function lobes(size = LOBES): Uint8Array {
  const out = new Uint8Array(size * size * 4);
  for (let row = 0; row < size; row++) {
    let guess: number[] | undefined;
    // The rougher it is, the easier. So each begins where the one that is a little rougher has ended.
    for (let column = size - 1; column >= 0; column--) {
      guess = fit(max(column / (size - 1), 0.03), max(1 - (row / (size - 1)) ** 2, 2e-3), guess);
      out.set(
        guess.map((n, i) => Math.round(max(0, min(1, n / LOBE_TOPS[i]!)) * 255)),
        (row * size + column) * 4,
      );
    }
  }
  return out;
}

if (import.meta.main) console.log(btoa(String.fromCharCode(...lobes())));

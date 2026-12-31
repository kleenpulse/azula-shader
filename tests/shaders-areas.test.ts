/** The table with which surfaces mirror glowing rectangles: see tools/lobes.ts. */
import { expect, test } from "bun:test";
import { LOBE_TOPS, LOBES, lobeTable } from "../core/shaders/areas.ts";
import { fit, lobeOf, middle, mirrored, often, sent } from "../tools/lobes.ts";

const bytes = lobeTable().image.data as Uint8Array;
const kept = (column: number, row: number): number[] => LOBE_TOPS.map((top, i) => (bytes[(row * LOBES + column) * 4 + i]! / 255) * top);
const cosineOf = (row: number): number => 1 - (row / (LOBES - 1)) ** 2;

test("the table is there once, a byte for each number", () => {
  expect(lobeTable()).toBe(lobeTable());
  expect(bytes.length).toBe(LOBES * LOBES * 4);
});

test("the tool finds the numbers that are in the table", () => {
  for (const [column, row] of [
    [4, 0],
    [9, 3],
    [15, 8],
    [6, 10],
    [12, 12],
  ] as const) {
    const mine = kept(column, row);
    fit(column / (LOBES - 1), cosineOf(row), mine).forEach((n, i) => expect(Math.abs(n - mine[i]!)).toBeLessThan(0.03));
  }
});

test("a cosine that is changed like that looks as what the facets mirror: so much of it goes to either side", () => {
  for (const [column, row] of [
    [3, 4],
    [7, 7],
    [11, 9],
    [15, 5],
  ] as const) {
    const [roughness, nv] = [column / (LOBES - 1), cosineOf(row)];
    const a = roughness ** 2;
    const v: [number, number, number] = [Math.sqrt(1 - nv * nv), 0, nv];
    const { amount } = middle(v, a);
    const { wide, high, lean, tilt } = lobeOf(kept(column, row), roughness, nv);
    // How much of both lies farther from the eye than their middle, and how much within one width of it.
    const share = [0, 0];
    const cosine = [0, 0];
    const tries = 200;
    for (let i = 0; i < tries * tries; i++) {
      const [s, t] = [((i % tries) + 0.5) / tries, (Math.floor(i / tries) + 0.5) / tries];
      const l = mirrored(v, a, s, t);
      const much = l[2] > 0 ? sent(v, l, a) / often(v, l, a) / amount / tries ** 2 : 0;
      const z = l[2] * Math.cos(tilt) - l[0] * Math.sin(tilt);
      const x = l[0] * Math.cos(tilt) + l[2] * Math.sin(tilt);
      if (x < 0) share[0]! += much;
      if (z > 0 && Math.hypot((x / z - lean) / wide, l[1] / z / high) < 1) share[1]! += much;
      // Drawn from a plain cosine.
      const [r, up] = [Math.sqrt(s), Math.sqrt(1 - s)];
      if (wide * r * Math.cos(2 * Math.PI * t) + lean * up < 0) cosine[0]! += 1 / tries ** 2;
      if (r / up < 1) cosine[1]! += 1 / tries ** 2;
    }
    share.forEach((n, i) => expect(Math.abs(n - cosine[i]!)).toBeLessThan(0.08));
  }
});

/** Filling an outline with triangles, around the holes in it. */
import { expect, test } from "bun:test";
import { ShapeUtils } from "../core/geometry/index.ts";
import { Vector2 } from "../core/math/vector2.ts";

/** Points from a flat list of x, y, x, y … */
const points = (flat: number[]) => Array.from({ length: flat.length / 2 }, (_, i) => new Vector2(flat[i * 2], flat[i * 2 + 1]));
const square = (x: number, y: number, size: number) => points([x, y, x + size, y, x + size, y + size, x, y + size]);
/** Points around (x, y), of which `far` says how far away each of them is. */
const around = (count: number, x: number, y: number, far: (i: number) => number) =>
  Array.from({ length: count }, (_, i) => {
    const angle = (i / count) * Math.PI * 2;
    const r = far(i);
    return new Vector2(x + r * Math.cos(angle), y + r * Math.sin(angle));
  });
const star = (rays: number, x: number, y: number, big: number, small: number) => around(rays * 2, x, y, (i) => (i % 2 ? small : big));
const digest = (values: number[]) => values.reduce((sum, value, i) => sum + value * (((i * 7919) % 1009) + 1), 0);

/** The triangles, and their order, are those of three.js r188. */
const outlines: [name: string, outline: number[], holes: number[][], triangles: number[]][] = [
  ["a triangle", [0, 0, 1, 0, 0, 1], [], [1, 2, 0]],
  ["a triangle that runs clockwise", [0, 0, 0, 1, 1, 0], [], [1, 0, 2]],
  ["a square", [0, 0, 1, 0, 1, 1, 0, 1], [], [2, 3, 0, 0, 1, 2]],
  ["a corner", [0, 0, 2, 0, 2, 1, 1, 1, 1, 2, 0, 2], [], [4, 5, 0, 0, 1, 2, 3, 4, 0, 0, 2, 3]],
  ["points on a straight line", [0, 0, 1, 0, 2, 0, 2, 2, 1, 2, 0, 2], [], [4, 5, 0, 1, 2, 3, 3, 4, 0, 0, 1, 3]],
  ["a hole", [0, 0, 4, 0, 4, 4, 0, 4], [[1, 1, 2, 1, 2, 2, 1, 2]], [0, 4, 7, 5, 4, 0, 3, 0, 7, 5, 0, 1, 2, 3, 7, 6, 5, 1, 2, 7, 6, 6, 1, 2]],
  ["a hole that touches the edge", [0, 0, 4, 0, 4, 4, 0, 4], [[0, 2, 1, 1, 1, 3]], [3, 4, 6, 5, 4, 0, 2, 3, 6, 5, 0, 1, 1, 2, 6, 6, 5, 1]],
  [
    "two holes that begin at one point",
    [0, 0, 6, 0, 6, 6, 0, 6],
    [
      [1, 3, 3, 4, 3, 5],
      [1, 3, 3, 1, 3, 2],
    ],
    [3, 0, 4, 5, 7, 9, 8, 7, 0, 3, 4, 6, 8, 0, 1, 2, 3, 6, 9, 8, 1, 1, 2, 6, 5, 9, 1, 1, 6, 5],
  ],
  ["a hole of a single point", [0, 0, 4, 0, 4, 4, 0, 4], [[1, 2]], [4, 0, 1, 1, 2, 3, 3, 0, 4, 4, 1, 3]],
  ["a line that crosses itself", [0, 0, 2, 2, 2, 0, 0, 2], [], [3, 2, 1]],
  ["two parts that meet in a point", [0, 0, 2, 0, 1, 1, 2, 2, 0, 2, 1, 1], [], [5, 0, 1, 2, 3, 4]],
];
test.each(outlines)("%s", (_name, outline, holes, triangles) => {
  expect(ShapeUtils.triangulateShape(points(outline), holes.map(points)).flat()).toEqual(triangles);
});

test("larger ones have the triangles of three.js as well", () => {
  const stars = Array.from({ length: 16 }, (_, i) => star(5 + (i % 3), 2.5 * (i % 4), 2.5 * (i >> 2), 1, 0.4));
  const between = ShapeUtils.triangulateShape(square(-2, -2, 11.5), stars);
  expect(between).toHaveLength(224);
  expect(digest(between.flat())).toBe(31786785);
  const rays = ShapeUtils.triangulateShape(star(300, 0, 0, 2, 1), []);
  expect(rays).toHaveLength(598);
  expect(digest(rays.flat())).toBe(272492292);
});

test("the triangles cover everything but the holes, and nothing twice", () => {
  let seed = 1;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const any = (from: number, to: number) => from + random() * (to - from);
  for (let round = 0; round < 200; round++) {
    const outline = around(Math.floor(any(12, 60)), 0, 0, () => any(7, 14));
    const holes = [-3, 0, 3].flatMap((x) => [-3, 0, 3].flatMap((y) => (random() < 0.5 ? [around(Math.floor(any(3, 12)), x, y, () => any(0.2, 1.4))] : [])));
    if (random() < 0.5) outline.reverse();
    for (const hole of holes) if (random() < 0.5) hole.reverse();

    const triangles = ShapeUtils.triangulateShape(outline, holes);
    const all = [...outline, ...holes.flat()];
    expect(triangles).toHaveLength(all.length + holes.length * 2 - 2);
    let covered = 0;
    for (const triangle of triangles) {
      const area = ShapeUtils.area(triangle.map((i) => all[i]!));
      expect(area).toBeGreaterThan(0);
      covered += area;
    }
    expect(covered).toBeCloseTo(
      holes.reduce((sum, hole) => sum - Math.abs(ShapeUtils.area(hole)), Math.abs(ShapeUtils.area(outline))),
      9,
    );
  }
});

test("an outline that ends where it began loses its last point", () => {
  const outline = points([0, 0, 1, 0, 1, 1, 0, 1, 0, 0]);
  expect(ShapeUtils.triangulateShape(outline, []).flat()).toEqual([2, 3, 0, 0, 1, 2]);
  expect(outline).toHaveLength(4);
});

test("what has no inside has no triangles", () => {
  for (const flat of [[], [0, 0], [0, 0, 1, 1], [0, 0, 1, 1, 2, 2]]) expect(ShapeUtils.triangulateShape(points(flat), [])).toEqual([]);
});

test("the area says which way an outline runs", () => {
  const outline = square(1, 1, 3);
  expect(ShapeUtils.area(outline)).toBe(9);
  expect(ShapeUtils.isClockWise(outline)).toBe(false);
  outline.reverse();
  expect(ShapeUtils.area(outline)).toBe(-9);
  expect(ShapeUtils.isClockWise(outline)).toBe(true);
});

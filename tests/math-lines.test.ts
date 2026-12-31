/** Lines, places on a ball and round a column, and the smallest of the matrices. */
import { expect, test } from "bun:test";
import { Cylindrical } from "../core/math/cylindrical.ts";
import { Line3 } from "../core/math/line3.ts";
import { Matrix2 } from "../core/math/matrix2.ts";
import { Matrix4 } from "../core/math/matrix4.ts";
import { Plane } from "../core/math/plane.ts";
import { Spherical } from "../core/math/spherical.ts";
import { Vector3 } from "../core/math/vector3.ts";

const near = (numbers: readonly number[]) => numbers.map((n) => expect.closeTo(n, 12));
const v = (x: number, y: number, z: number) => new Vector3(x, y, z);
const { PI } = Math;

test("a line knows its middle, its length, and every place on it", () => {
  const line = new Line3(v(1, 1, 1), v(4, 5, 1));
  const there = v(0, 0, 0);
  expect(line.getCenter(there).toArray()).toEqual([2.5, 3, 1]);
  expect(line.delta(there).toArray()).toEqual([3, 4, 0]);
  expect([line.distance(), line.distanceSq()]).toEqual([5, 25]);
  expect([0, 0.5, 1, 2].map((t) => line.at(t, there).toArray())).toEqual([
    [1, 1, 1],
    [2.5, 3, 1],
    [4, 5, 1],
    [7, 9, 1],
  ]);
});

test("a line can be copied, moved and compared", () => {
  const line = new Line3(v(1, 0, 0), v(2, 0, 0));
  const copy = line.clone();
  expect([copy.equals(line), copy.start === line.start]).toEqual([true, false]);
  copy.applyMatrix4(new Matrix4().makeTranslation(0, 3, 0));
  expect([copy.start.toArray(), copy.end.toArray(), copy.equals(line)]).toEqual([[1, 3, 0], [2, 3, 0], false]);
  expect(new Line3().set(copy.start, copy.end).equals(copy)).toBeTrue();
  expect([new Line3().start.toArray(), new Line3().end.toArray()]).toEqual([
    [0, 0, 0],
    [0, 0, 0],
  ]);
});

test("the nearest place on a line can be beyond its ends, or not", () => {
  const line = new Line3(v(0, 0, 0), v(4, 0, 0));
  const there = v(0, 0, 0);
  expect([
    line.closestPointToPointParameter(v(1, 5, 2)),
    line.closestPointToPointParameter(v(-2, 1, 0)),
    line.closestPointToPointParameter(v(8, 1, 0), true),
  ]).toEqual([0.25, -0.5, 1]);
  expect(line.closestPointToPoint(v(-2, 1, 0), false, there).toArray()).toEqual([-2, 0, 0]);
  expect(line.closestPointToPoint(v(-2, 1, 0), true, there).toArray()).toEqual([0, 0, 0]);
  // A line without a length is a point.
  expect(new Line3(v(3, 3, 3), v(3, 3, 3)).closestPointToPoint(v(9, 9, 9), false, there).toArray()).toEqual([3, 3, 3]);
});

test("two lines know where they come nearest to each other", () => {
  const [on, off] = [v(0, 0, 0), v(0, 0, 0)];
  const nearest = (one: Line3, other: Line3) => [one.distanceSqToLine3(other, on, off), on.toArray(), off.toArray()];
  const line = new Line3(v(0, 0, 0), v(4, 0, 0));
  // Across each other, two apart.
  expect(nearest(line, new Line3(v(1, 2, -3), v(1, 2, 3)))).toEqual([4, [1, 0, 0], [1, 2, 0]]);
  // The other one ends before it gets there, or begins too far on.
  expect(nearest(line, new Line3(v(1, 5, 0), v(1, 3, 0)))).toEqual([9, [1, 0, 0], [1, 3, 0]]);
  expect(nearest(line, new Line3(v(7, 4, 0), v(9, 9, 0)))).toEqual([25, [4, 0, 0], [7, 4, 0]]);
  // Side by side, and one that is only a point.
  expect(nearest(line, new Line3(v(0, 0, 3), v(4, 0, 3)))[0]).toBe(9);
  expect(nearest(line, new Line3(v(2, 1, 0), v(2, 1, 0)))).toEqual([1, [2, 0, 0], [2, 1, 0]]);
  expect(nearest(new Line3(v(2, 1, 0), v(2, 1, 0)), line)).toEqual([1, [2, 1, 0], [2, 0, 0]]);
});

test("a line goes through a plane at one place, or not at all", () => {
  const plane = new Plane(v(0, 1, 0), -2);
  const through = new Line3(v(1, 0, 0), v(1, 4, 0));
  expect([plane.intersectsLine(through), plane.intersectLine(through, v(0, 0, 0))?.toArray()]).toEqual([true, [1, 2, 0]]);
  const above = new Line3(v(1, 3, 0), v(1, 4, 0));
  expect([plane.intersectsLine(above), plane.intersectLine(above, v(0, 0, 0))]).toEqual([false, null]);
});

test("a place on a ball is counted from the pole down, and round from the front", () => {
  const places: [Vector3, number[]][] = [
    [v(0, 2, 0), [2, 0, 0]],
    [v(0, 0, 3), [3, PI / 2, 0]],
    [v(3, 0, 0), [3, PI / 2, PI / 2]],
    [v(0, 0, -3), [3, PI / 2, PI]],
    [v(1, -1, 0), [Math.SQRT2, (PI * 3) / 4, PI / 2]],
    [v(0, 0, 0), [0, 0, 0]],
  ];
  for (const [place, numbers] of places) {
    const { radius, phi, theta } = new Spherical().setFromVector3(place);
    expect([radius, phi, theta]).toEqual(near(numbers));
    expect(
      v(9, 9, 9)
        .setFromSpherical(new Spherical(radius, phi, theta))
        .toArray(),
    ).toEqual(near(place.toArray()));
  }
});

test("a place on a ball can be kept away from the poles", () => {
  const top = new Spherical(1, 0, 2).makeSafe();
  const bottom = new Spherical(1, 4, 2).makeSafe();
  expect([top.phi, bottom.phi, top.theta]).toEqual([1e-6, PI - 1e-6, 2]);
  const copy = top.clone();
  expect([copy, copy === top]).toEqual([top, false]);
  expect(new Spherical()).toEqual(new Spherical(1, 0, 0));
});

test("a place round a column has a height", () => {
  const places: [Vector3, number[]][] = [
    [v(0, 5, 2), [2, 0, 5]],
    [v(2, -1, 0), [2, PI / 2, -1]],
    [v(-3, 0, -3), [3 * Math.SQRT2, (-PI * 3) / 4, 0]],
  ];
  for (const [place, numbers] of places) {
    const found = new Cylindrical().setFromVector3(place);
    expect([found.radius, found.theta, found.y]).toEqual(near(numbers));
    expect(v(9, 9, 9).setFromCylindrical(found.clone()).toArray()).toEqual(near(place.toArray()));
  }
  expect(new Cylindrical()).toEqual(new Cylindrical(1, 0, 0));
});

test("two rows of two numbers are given row by row, and kept column by column", () => {
  const matrix = new Matrix2(1, 2, 3, 4);
  expect(matrix.elements).toEqual([1, 3, 2, 4]);
  expect([matrix.clone().elements, matrix.clone() === matrix, matrix.isMatrix2]).toEqual([[1, 3, 2, 4], false, true]);
  expect(new Matrix2().fromArray([9, 5, 6, 7, 8], 1).elements).toEqual([5, 6, 7, 8]);
  expect([new Matrix2().elements, matrix.identity().elements]).toEqual([
    [1, 0, 0, 1],
    [1, 0, 0, 1],
  ]);
});

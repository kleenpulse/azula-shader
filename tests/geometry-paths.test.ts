/** Several outlines at once, as in a letter, and what geometries, shapes and curves know about themselves. */
import { describe, expect, spyOn, test } from "bun:test";
import { BufferGeometry, LineCurve, Path, Shape, ShapePath, ShapeUtils } from "../core/geometry/index.ts";
import { Vector2 } from "../core/math/vector2.ts";

/** A square round the middle. It runs to the left, or to the right when it is said so. */
function square(path: ShapePath, half: number, toTheRight = false, x = 0): void {
  const corners = [
    [-half, -half],
    [half, -half],
    [half, half],
    [-half, half],
  ] as const;
  const [first, ...rest] = toTheRight ? corners.toReversed() : corners;
  path.moveTo(first![0] + x, first![1]);
  for (const [cx, cy] of [...rest, first!]) path.lineTo(cx + x, cy);
}
/** How large every shape is, and how large its holes are. */
const sizes = (shapes: Shape[]) =>
  shapes.map((shape) => [Math.abs(ShapeUtils.area(shape.getPoints())), ...shape.getPointsHoles().map((hole) => Math.abs(ShapeUtils.area(hole)))]);

describe("a path of several outlines", () => {
  test("is a shape with a hole when the inner outline runs the other way", () => {
    const path = new ShapePath();
    square(path, 1, true);
    square(path, 2);
    expect(sizes(path.toShapes())).toEqual([[16, 4]]);
  });
  test("is filled all over when both run the same way, unless the rule is to count the outlines", () => {
    const path = new ShapePath();
    square(path, 2);
    square(path, 1);
    expect(sizes(path.toShapes())).toEqual([[16]]);
    path.userData = { style: { fillRule: "evenodd" } };
    expect(sizes(path.toShapes())).toEqual([[16, 4]]);
  });
  test("has another shape inside of its hole", () => {
    const path = new ShapePath();
    square(path, 3);
    square(path, 2, true);
    square(path, 1);
    expect(sizes(path.toShapes())).toEqual([[36, 16], [4]]);
  });
  test("is several shapes when they lie beside each other", () => {
    const path = new ShapePath();
    square(path, 1);
    square(path, 2, false, 10);
    square(path, 0.5, true, 10);
    expect(sizes(path.toShapes())).toEqual([[16, 1], [4]]);
  });
  test("sees that something in the notch of a crescent is not inside of it", () => {
    const path = new ShapePath();
    path.moveTo(0, 0);
    for (const [x, y] of [
      [9, 0],
      [9, 1],
      [1, 1],
      [1, 8],
      [9, 8],
      [9, 9],
      [0, 9],
      [0, 0],
    ] as const)
      path.lineTo(x, y);
    square(path, 1, true, 5);
    path.subPaths[1]!.curves.forEach((curve) => {
      const { v1, v2 } = curve as LineCurve;
      v1.y += 4.5;
      v2.y += 4.5;
    });
    expect(path.toShapes()).toHaveLength(2);
    expect(path.toShapes().every(({ holes }) => holes.length === 0)).toBe(true);
  });
  test("leaves out what has no inside", () => {
    const path = new ShapePath();
    path.moveTo(0, 0).lineTo(1, 1);
    path.moveTo(0, 0).lineTo(1, 0).lineTo(2, 0).lineTo(0, 0);
    expect(path.toShapes()).toEqual([]);
  });
  test("is drawn with all kinds of curves, and its shapes have the same ones", () => {
    const path = new ShapePath().moveTo(0, 0).quadraticCurveTo(1, 2, 3, 0).bezierCurveTo(4, 1, 5, 1, 6, 0);
    path.splineThru([new Vector2(5, -3), new Vector2(0, 0)]);
    expect(path.currentPath).toBe(path.subPaths[0]!);
    expect(path.currentPath!.curves.map(({ type }) => type)).toEqual(["QuadraticBezierCurve", "CubicBezierCurve", "SplineCurve"]);
    expect(path.toShapes()[0]!.curves).toBe(path.currentPath!.curves);
  });
  test("is filled by the usual rule when nobody knows the one it asks for", () => {
    const warn = spyOn(console, "warn").mockImplementation(() => {});
    const path = new ShapePath();
    path.userData = { style: { fillRule: "sometimes" } };
    square(path, 2);
    square(path, 1);
    expect(sizes(path.toShapes())).toEqual([[16]]);
    expect(warn).toHaveBeenCalledTimes(1);
    warn.mockRestore();
  });
});

test.each([
  ["geometry", () => new BufferGeometry()],
  ["shape", () => new Shape()],
])("a %s has a uuid that stays the same and that nothing else has", (_, make) => {
  const one = make();
  expect(one.uuid).toMatch(/^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-/);
  expect(one.uuid).toBe(one.uuid);
  expect(one.uuid).not.toBe(make().uuid);
  one.uuid = "from-a-file";
  expect(one.uuid).toBe("from-a-file");
});

test("curves keep the lengths they have measured, and forget them when they are copied over", () => {
  const curve = new LineCurve(new Vector2(), new Vector2(3, 4));
  expect(curve.cacheArcLengths).toBeNull();
  curve.arcLengthDivisions = 2;
  curve.getLength();
  expect(curve.cacheArcLengths).toEqual([0, 2.5, 5]);
  const path = new Path().lineTo(3, 4).lineTo(3, 5);
  expect(path.cacheLengths).toBeNull();
  path.getLength();
  expect(path.cacheLengths).toEqual([5, 6].map((n) => expect.closeTo(n, 9)));
  expect(path.copy(new Path().lineTo(1, 0)).cacheLengths).toBeNull();
});

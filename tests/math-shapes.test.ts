/** Balls, planes, triangles and what a camera can see. */
import { expect, test } from "bun:test";
import { BufferAttribute } from "../core/geometry/attribute.ts";
import { BufferGeometry } from "../core/geometry/geometry.ts";
import { Box3 } from "../core/math/box3.ts";
import { Euler } from "../core/math/euler.ts";
import { Frustum } from "../core/math/frustum.ts";
import { Matrix4 } from "../core/math/matrix4.ts";
import { Plane } from "../core/math/plane.ts";
import { Quaternion } from "../core/math/quaternion.ts";
import { Sphere } from "../core/math/sphere.ts";
import { Triangle } from "../core/math/triangle.ts";
import { Vector3 } from "../core/math/vector3.ts";
import { InstancedMesh } from "../core/objects/instancedmesh.ts";
import { Mesh } from "../core/objects/mesh.ts";

/** Longer numbers in these tests were worked out with three.js r188. */
const near = (numbers: readonly number[]) => numbers.map((n) => expect.closeTo(n, 9));
const v = (x: number, y: number, z: number) => new Vector3(x, y, z);
const box = (...n: [number, number, number, number, number, number]) => new Box3(v(n[0], n[1], n[2]), v(n[3], n[4], n[5]));
const corners = (b: Box3) => [...b.min.toArray(), ...b.max.toArray()];
/** Moved, turned, and stretched unevenly, even inside out. */
const placed = new Matrix4().compose(v(1.5, -2, 3.25), new Quaternion().setFromEuler(new Euler(0.3, -0.7, 1.1)), v(2, 0.5, -1.5));

test("a ball around things", () => {
  const ball = new Sphere().setFromPoints([v(-1, 0, 0), v(3, 0, 0), v(1, 1, 0)]);
  expect([...ball.center.toArray(), ball.radius]).toEqual([1, 0.5, 0, Math.hypot(2, 0.5)]);
  expect(new Sphere().setFromPoints([v(3, 4, 0)], v(0, 0, 0)).radius).toBe(5);
  expect(new Sphere().setFromPoints([v(0, 0, 0), v(0.5, 0, 0)]).radius).toBe(0.25);
  const both = new Sphere(v(0, 0, 0), 1).union(new Sphere(v(4, 0, 0), 2));
  expect([...both.center.toArray(), both.radius]).toEqual([2.5, 0, 0, 3.5]);
  expect(new Sphere(v(0, 0, 0), 5).union(new Sphere(v(1, 0, 0), 2)).equals(new Sphere(v(0, 0, 0), 5))).toBeTrue();
  expect(new Sphere().union(both).union(new Sphere()).equals(both)).toBeTrue();
  const [small, large] = [new Sphere(v(1, 2, 3), 1), new Sphere(v(1, 2, 3), 2)];
  expect([small.clone().union(large).radius, large.clone().union(small).radius]).toEqual([2, 2]);
  // One point is little, but it is not nothing.
  expect([new Sphere().isEmpty(), new Sphere(v(0, 0, 0), 0).isEmpty()]).toEqual([true, false]);
  expect(large.makeEmpty().equals(new Sphere())).toBeTrue();
  expect(new Sphere().expandByPoint(v(1, 2, 3)).equals(new Sphere(v(1, 2, 3), 0))).toBeTrue();
  expect(new Sphere(v(0, 0, 0), 3).expandByPoint(v(2.9, 0, 0)).radius).toBe(3);
  const moved = new Sphere(v(1, 0, 0), 2).applyMatrix4(placed);
  expect([...moved.center.toArray(), moved.radius]).toEqual(near([2.19385889931, -0.469904843249, 4.335066191131, 4]));
  expect(corners(new Sphere(v(1, 2, 3), 1).getBoundingBox(new Box3()))).toEqual([0, 1, 2, 2, 3, 4]);
  expect(
    box(-1, -2, -2, 1, 2, 2)
      .getBoundingSphere(new Sphere())
      .equals(new Sphere(v(0, 0, 0), 3)),
  ).toBeTrue();
});

test("what lies in a ball, and what touches it", () => {
  const ball = new Sphere(v(1, 0, 0), 3);
  expect([ball.containsPoint(v(4, 0, 0)), ball.containsPoint(v(4, 1, 0)), new Sphere().containsPoint(v(0, 0, 0))]).toEqual([true, false, false]);
  expect(new Sphere(v(0, 0, 0), 0).containsPoint(v(0, 0, 0))).toBeTrue();
  expect([ball.distanceToPoint(v(1, 5, 0)), ball.distanceToPoint(v(1, 0, 0))]).toEqual([2, -3]);
  expect(ball.clampPoint(v(1, 5, 0), v(0, 0, 0)).toArray()).toEqual([1, 3, 0]);
  expect(ball.clampPoint(v(1, 2.5, 0), v(0, 0, 0)).toArray()).toEqual([1, 2.5, 0]);
  expect([ball.intersectsSphere(new Sphere(v(5, 0, 0), 1)), ball.intersectsSphere(new Sphere(v(5.1, 0, 0), 1))]).toEqual([true, false]);
  expect([ball.intersectsSphere(new Sphere()), new Sphere().intersectsSphere(ball)]).toEqual([false, false]);
  expect([ball.intersectsPlane(new Plane(v(0, 1, 0), 3)), ball.intersectsPlane(new Plane(v(0, 1, 0), -3.1))]).toEqual([true, false]);
  expect([ball.intersectsBox(box(4, 0, 0, 5, 1, 1)), ball.intersectsBox(box(4.1, 0, 0, 5, 1, 1))]).toEqual([true, false]);
});

test("a plane", () => {
  expect(new Plane().equals(new Plane(v(1, 0, 0), 0))).toBeTrue();
  const plane = new Plane().setFromCoplanarPoints(v(1, 0, 0), v(0, 2, 0), v(0, 0, 4));
  expect([...plane.normal.toArray(), plane.constant]).toEqual(near([0.872871560944, 0.436435780472, 0.218217890236, -0.872871560944]));
  const moved = plane.clone().applyMatrix4(placed);
  expect([...moved.normal.toArray(), moved.constant]).toEqual(near([-0.354567219428, 0.905174986209, -0.234393539266, 2.219328067244]));
  expect(moved.distanceToPoint(v(1, 0, 0).applyMatrix4(placed))).toBeCloseTo(0, 12);

  const floor = new Plane().setFromNormalAndCoplanarPoint(v(0, 1, 0), v(7, 3, 7));
  expect([floor.distanceToPoint(v(0, 5, 0)), floor.distanceToPoint(v(0, 1, 0))]).toEqual([2, -2]);
  expect(floor.projectPoint(v(4, 9, 4), v(0, 0, 0)).toArray()).toEqual([4, 3, 4]);
  expect(floor.coplanarPoint(v(0, 0, 0)).y).toBe(3);
  expect(
    floor
      .clone()
      .negate()
      .distanceToPoint(v(0, 5, 0)),
  ).toBe(-2);
  expect(
    floor
      .clone()
      .translate(v(0, 1, 0))
      .distanceToPoint(v(0, 4, 0)),
  ).toBe(0);
  expect(new Plane().setComponents(0, 2, 0, -6).normalize().equals(floor)).toBeTrue();
});

test("a triangle", () => {
  const t = new Triangle(v(0, 0, 0), v(2, 0, 0), v(0, 1, 0));
  expect([t.getArea(), ...t.getNormal(v(9, 9, 9)).toArray()]).toEqual([1, 0, 0, 1]);
  expect(t.getMidpoint(v(0, 0, 0)).toArray()).toEqual(near([2 / 3, 1 / 3, 0]));
  expect(t.getBarycoord(v(0.5, 0.25, 9), v(0, 0, 0))?.toArray()).toEqual([0.5, 0.25, 0.25]);
  for (const [x, y, inside] of [
    [0.5, 0.25, true],
    [0, 0, true],
    [2, 0, true],
    [0, 1, true],
    [1, 0.5, true],
    [1, 0.51, false],
    [-0.1, 0.1, false],
    [0.1, -0.1, false],
  ] as const) {
    expect(t.containsPoint(v(x, y, 7)), `${x}, ${y}`).toBe(inside);
  }
  expect(t.getPlane(new Plane()).equals(new Plane(v(0, 0, 1), 0))).toBeTrue();
  expect(new Triangle(v(0, 0, 0), v(1e-4, 0, 0), v(0, 1e-4, 0)).getNormal(v(0, 0, 0)).toArray()).toEqual([0, 0, 1]);

  // A point made of three shares of the corners falls into the same three shares again.
  const [a, b, c] = [v(1, 0, 2), v(4, 2, 0), v(0, 5, 3)];
  const mixed = v(0, 0, 0).addScaledVector(a, 0.2).addScaledVector(b, 0.3).addScaledVector(c, 0.5);
  expect(new Triangle(a, b, c).getBarycoord(mixed, v(0, 0, 0))?.toArray()).toEqual(near([0.2, 0.3, 0.5]));
  const line = new Triangle(v(0, 0, 0), v(1, 1, 1), v(2, 2, 2));
  expect(line.getNormal(v(9, 9, 9)).toArray()).toEqual([0, 0, 0]);
  const shares = v(9, 9, 9);
  expect([line.getBarycoord(v(1, 1, 1), shares), ...shares.toArray()]).toEqual([null, 0, 0, 0]);
  expect(line.containsPoint(v(1, 1, 1))).toBeFalse();
});

test("what a camera can see", () => {
  // It stands at 0, 0, 10 and looks along −z: twice as wide as it is high.
  const lens = new Matrix4().makePerspective(-1, 1, 0.5, -0.5, 1, 100);
  const seen = new Frustum().setFromProjectionMatrix(lens.multiply(new Matrix4().makeTranslation(0, 0, -10)));
  const sides = [-Math.SQRT1_2, Math.SQRT1_2, 0, 0, 0, 0].map((x, i) => [x, [0, 0, 0.894427191, -0.894427191, 0, 0][i]!]);
  expect(seen.planes.map(({ normal }) => [normal.x, normal.y])).toEqual(sides.map(near));
  expect(seen.planes.map((plane) => plane.distanceToPoint(v(0, 0, 0)))).toEqual(near([7.071067811865, 7.071067811865, 4.472135955, 4.472135955, 90, 9]));

  const points = [v(0, 0, 0), v(9.9, 0, 0), v(10.1, 0, 0), v(0, 4.9, 0), v(0, 5.1, 0), v(0, 0, 9.1), v(0, 0, -89), v(0, 0, -91)];
  expect(points.map((p) => seen.containsPoint(p))).toEqual([true, true, false, true, false, false, true, false]);
  expect([seen.intersectsSphere(new Sphere(v(11, 0, 0), 1)), seen.intersectsSphere(new Sphere(v(12, 0, 0), 1))]).toEqual([true, false]);
  expect([seen.intersectsBox(box(9, 0, 0, 12, 1, 1)), seen.intersectsBox(box(11, 0, 0, 12, 1, 1))]).toEqual([true, false]);

  const points3 = new BufferGeometry().setAttribute("position", new BufferAttribute(new Float32Array([-1, 0, 0, 1, 0, 0]), 3));
  const mesh = new Mesh(points3);
  const visible = (x: number) => {
    mesh.position.x = x;
    mesh.updateMatrixWorld();
    return seen.intersectsObject(mesh);
  };
  expect([visible(0), visible(11), visible(12)]).toEqual([true, true, false]);
  const many = new InstancedMesh(points3, undefined, 2);
  many.setMatrixAt(0, new Matrix4().makeTranslation(-40, 0, 0));
  many.setMatrixAt(1, new Matrix4().makeTranslation(-30, 0, 0));
  expect(seen.intersectsObject(many)).toBeFalse();
  many.setMatrixAt(1, new Matrix4());
  many.boundingSphere = null;
  expect(seen.intersectsObject(many)).toBeTrue();

  // Six planes of one's own. What only just touches one of them is still seen.
  const planes = [1, 2, 3, 4, 5, 6].map((n) => new Plane(v(1, 0, 0), n)) as [Plane, Plane, Plane, Plane, Plane, Plane];
  const own = new Frustum().set(...planes);
  expect(own.clone().planes.map((plane) => plane.constant)).toEqual([1, 2, 3, 4, 5, 6]);
  expect([own.containsPoint(v(-1, 0, 0)), own.containsPoint(v(-1.1, 0, 0))]).toEqual([true, false]);
  expect([own.intersectsSphere(new Sphere(v(-3, 0, 0), 2)), own.intersectsSphere(new Sphere(v(-3.1, 0, 0), 2))]).toEqual([true, false]);
});

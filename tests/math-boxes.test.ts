/** Boxes in space and rectangles in a picture. */
import { expect, test } from "bun:test";
import { BufferAttribute } from "../core/geometry/attribute.ts";
import { BufferGeometry } from "../core/geometry/geometry.ts";
import { Box2 } from "../core/math/box2.ts";
import { Box3 } from "../core/math/box3.ts";
import { Euler } from "../core/math/euler.ts";
import { Frustum } from "../core/math/frustum.ts";
import { seededRandom } from "../core/math/mathutils.ts";
import { Matrix4 } from "../core/math/matrix4.ts";
import { Plane } from "../core/math/plane.ts";
import { Quaternion } from "../core/math/quaternion.ts";
import { Sphere } from "../core/math/sphere.ts";
import { Vector2 } from "../core/math/vector2.ts";
import { Vector3 } from "../core/math/vector3.ts";
import { Group } from "../core/objects/group.ts";
import { InstancedMesh } from "../core/objects/instancedmesh.ts";
import { Mesh } from "../core/objects/mesh.ts";

/** Longer numbers in these tests were worked out with three.js r188. */
const near = (numbers: readonly number[]) => numbers.map((n) => expect.closeTo(n, 9));
const v = (x: number, y: number, z: number) => new Vector3(x, y, z);
const box = (...n: [number, number, number, number, number, number]) => new Box3(v(n[0], n[1], n[2]), v(n[3], n[4], n[5]));
const corners = (b: Box3) => [...b.min.toArray(), ...b.max.toArray()];
/** Moved, turned, and stretched unevenly, even inside out. */
const placed = new Matrix4().compose(v(1.5, -2, 3.25), new Quaternion().setFromEuler(new Euler(0.3, -0.7, 1.1)), v(2, 0.5, -1.5));

test("a box is empty until something is in it", () => {
  const b = new Box3();
  expect(b.isEmpty()).toBeTrue();
  expect(b.getCenter(v(1, 1, 1)).toArray()).toEqual([0, 0, 0]);
  expect(b.getSize(v(1, 1, 1)).toArray()).toEqual([0, 0, 0]);
  expect(b.applyMatrix4(placed).isEmpty()).toBeTrue();
  expect(b.getBoundingSphere(new Sphere(v(1, 1, 1), 5)).isEmpty()).toBeTrue();
  expect(corners(b.expandByPoint(v(1, 2, 3)))).toEqual([1, 2, 3, 1, 2, 3]);
  // One point is little, but it is not nothing.
  expect(b.isEmpty()).toBeFalse();
  expect(new Box2().isEmpty()).toBeTrue();
  expect(new Box2().setFromPoints([]).getSize(new Vector2(1, 1)).toArray()).toEqual([0, 0]);
  expect(new Box2().getCenter(new Vector2(1, 1)).toArray()).toEqual([0, 0]);
});

test("a box around things", () => {
  const b = new Box3().setFromPoints([v(1, 5, -2), v(-1, 2, 4), v(0, 9, 0)]);
  expect(corners(b)).toEqual([-1, 2, -2, 1, 9, 4]);
  expect(b.getCenter(v(0, 0, 0)).toArray()).toEqual([0, 5.5, 1]);
  expect(b.getSize(v(0, 0, 0)).toArray()).toEqual([2, 7, 6]);
  expect(corners(new Box3().setFromCenterAndSize(v(1, 2, 3), v(2, 4, 6)))).toEqual([0, 0, 0, 2, 4, 6]);
  expect(
    corners(
      b
        .clone()
        .expandByScalar(1)
        .expandByVector(v(1, 0, 0)),
    ),
  ).toEqual([-3, 1, -3, 3, 10, 5]);
  expect(corners(box(0, 0, 0, 1, 1, 1).union(box(2, -1, 0, 3, 0, 4)))).toEqual([0, -1, 0, 3, 1, 4]);
  expect(corners(box(0, 0, 0, 2, 2, 2).intersect(box(1, -1, 0, 3, 1, 4)))).toEqual([1, 0, 0, 2, 1, 2]);
  expect(
    box(0, 0, 0, 1, 1, 1)
      .intersect(box(2, 2, 2, 3, 3, 3))
      .equals(new Box3()),
  ).toBeTrue();
  expect(corners(box(0, 0, 0, 1, 1, 1).translate(v(1, 2, 3)))).toEqual([1, 2, 3, 2, 3, 4]);
  const turned = [-2.774471478473, -5.150218001134, -1.53757561017, 5.774471478473, 1.150218001134, 8.03757561017];
  expect(corners(box(-1, -2, -3, 1, 2, 3).applyMatrix4(placed))).toEqual(near(turned));
  const flat = new Box2().setFromCenterAndSize(new Vector2(1, 2), new Vector2(2, 4)).union(new Box2(new Vector2(5, 0), new Vector2(6, 1)));
  expect([flat.min.x, flat.min.y, flat.max.x, flat.max.y]).toEqual([0, 0, 6, 4]);
});

test("what lies in a box, and what touches it", () => {
  const b = box(0, 0, 0, 2, 2, 2);
  expect([b.containsPoint(v(2, 1, 0)), b.containsPoint(v(2.1, 1, 0))]).toEqual([true, false]);
  expect([b.containsBox(box(0, 1, 1, 2, 2, 2)), b.containsBox(box(0, 1, 1, 2, 2, 3))]).toEqual([true, false]);
  expect([b.intersectsBox(box(2, 2, 2, 3, 3, 3)), b.intersectsBox(box(0, 0, 2.1, 3, 3, 3))]).toEqual([true, false]);
  expect([b.intersectsSphere(new Sphere(v(3, 1, 1), 1)), b.intersectsSphere(new Sphere(v(3, 3, 1), 1))]).toEqual([true, false]);
  expect([b.intersectsPlane(new Plane(v(1, 0, 0), -2)), b.intersectsPlane(new Plane(v(1, 0, 0), -2.1))]).toEqual([true, false]);
  expect(b.clampPoint(v(5, 1, -3), v(0, 0, 0)).toArray()).toEqual([2, 1, 0]);
  expect(b.distanceToPoint(v(5, 1, -4))).toBe(5);
  const flat = new Box2(new Vector2(0, 0), new Vector2(2, 2));
  expect([flat.containsPoint(new Vector2(2, 1)), flat.containsPoint(new Vector2(2, 3))]).toEqual([true, false]);
  expect(flat.distanceToPoint(new Vector2(5, 6))).toBe(5);
});

test("a box around an object and everything in it", () => {
  const points = new BufferGeometry().setAttribute("position", new BufferAttribute(new Float32Array([0, 0, 0, 1, 1, 0]), 3));
  const child = new Mesh(points);
  child.position.set(10, 0, 0);
  child.rotation.z = Math.PI / 4;
  const all = new Group().add(new Mesh(points), child);
  all.position.y = 5;
  all.updateMatrixWorld(true);
  // The two points of the child now stand one above the other. The box around its turned box is wider than that.
  expect(corners(new Box3().setFromObject(all))).toEqual(near([0, 5, 0, 10 + Math.SQRT1_2, 5 + Math.SQRT2, 0]));
  expect(corners(box(0, 0, 0, 1, 1, 1).expandByObject(all))).toEqual(near([0, 0, 0, 10 + Math.SQRT1_2, 5 + Math.SQRT2, 1]));
  expect(corners(new Box3().setFromObject(all, true))).toEqual(near([0, 5, 0, 10, 5 + Math.SQRT2, 0]));

  const many = new InstancedMesh(points, undefined, 2);
  many.setMatrixAt(1, new Matrix4().makeTranslation(3, 0, 0));
  expect(corners(new Box3().setFromObject(many))).toEqual([0, 0, 0, 4, 1, 0]);
  expect(corners(new Box3().setFromBufferAttribute(points.getAttribute("position")!))).toEqual([0, 0, 0, 1, 1, 0]);
});

/** Whole numbers, so that many of these boxes only just touch each other. */
const some = () => Math.floor(seededRandom() * 7) - 3;
const point = () => v(some(), some(), some());
const anyBox = () => new Box3().setFromPoints([point(), point()]);
const eight = ({ min, max }: Box3) => Array.from({ length: 8 }, (_, i) => v(i & 1 ? max.x : min.x, i & 2 ? max.y : min.y, i & 4 ? max.z : min.z));

test("boxes and planes, corner by corner", () => {
  seededRandom(5);
  for (let i = 0; i < 1000; i++) {
    const [a, b] = [anyBox(), anyBox()];
    expect(a.containsBox(b)).toBe(eight(b).every((corner) => a.containsPoint(corner)));
    expect(a.intersectsBox(b)).toBe(!a.clone().intersect(b).isEmpty());
    const planes = Array.from({ length: 6 }, () => new Plane(point(), some())) as [Plane, Plane, Plane, Plane, Plane, Plane];
    const distances = planes.map((plane) => eight(a).map((corner) => plane.distanceToPoint(corner)));
    expect(a.intersectsPlane(planes[0])).toBe(Math.min(...distances[0]!) <= 0 && Math.max(...distances[0]!) >= 0);
    // Out of sight is only what lies behind one of the planes as a whole.
    expect(new Frustum(...planes).intersectsBox(a)).toBe(!distances.some((all) => Math.max(...all) < 0));
  }
});

test("a rectangle does what a box without depth does", () => {
  seededRandom(6);
  const flat = (p: Vector3) => new Vector2(p.x, p.y);
  const flatBox = (b: Box3) => new Box2(flat(b.min), flat(b.max));
  const sides = (b: Box2 | Box3) => [b.min.x, b.min.y, b.max.x, b.max.y];
  for (let i = 0; i < 300; i++) {
    const [a, b, p, q] = [anyBox(), anyBox(), point().setZ(0), point().setZ(0)];
    for (const { min, max } of [a, b]) min.z = max.z = 0;
    const [a2, b2, p2, q2] = [flatBox(a), flatBox(b), flat(p), flat(q)];
    expect(a2.containsPoint(p2)).toBe(a.containsPoint(p));
    expect(a2.containsBox(b2)).toBe(a.containsBox(b));
    expect(a2.intersectsBox(b2)).toBe(a.intersectsBox(b));
    expect(a2.distanceToPoint(p2)).toBe(a.distanceToPoint(p));
    expect(a2.getCenter(new Vector2()).equals(a.getCenter(v(0, 0, 0)))).toBeTrue();
    expect(a2.getSize(new Vector2()).equals(a.getSize(v(0, 0, 0)))).toBeTrue();
    expect(sides(a2.clone().union(b2))).toEqual(sides(a.clone().union(b)));
    expect(sides(a2.clone().translate(p2))).toEqual(sides(a.clone().translate(p)));
    expect(sides(a2.clone().expandByScalar(2).expandByVector(p2))).toEqual(sides(a.clone().expandByScalar(2).expandByVector(p)));
    expect(sides(new Box2().setFromPoints([p2, q2]))).toEqual(sides(new Box3().setFromPoints([p, q])));
    expect(sides(new Box2().setFromCenterAndSize(p2, q2))).toEqual(sides(new Box3().setFromCenterAndSize(p, q)));
    if (a.intersectsBox(b)) expect(sides(a2.intersect(b2))).toEqual(sides(a.intersect(b)));
    else expect(a2.intersect(b2).equals(new Box2())).toBeTrue();
  }
});

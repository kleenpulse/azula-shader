/** Where a ray meets balls, boxes and planes. */
import { expect, test } from "bun:test";
import { Box3 } from "../core/math/box3.ts";
import { seededRandom } from "../core/math/mathutils.ts";
import { Matrix4 } from "../core/math/matrix4.ts";
import { Plane } from "../core/math/plane.ts";
import { Ray } from "../core/math/ray.ts";
import { Sphere } from "../core/math/sphere.ts";
import { Vector3 } from "../core/math/vector3.ts";

/** Longer numbers in these tests were worked out with three.js r188. */
const near = (numbers: readonly number[]) => numbers.map((n) => expect.closeTo(n, 9));
const v = (x: number, y: number, z: number) => new Vector3(x, y, z);
const cube = new Box3(v(-1, -1, -1), v(1, 1, 1));
const hit = v(0, 0, 0);
/** From the origin along z. */
const straight = () => new Ray(v(0, 0, 0), v(0, 0, 1));

test("a ray and a ball", () => {
  const ray = new Ray(v(-5, 0.5, 0.25)).lookAt(v(5, 1.5, 0.75));
  expect(ray.intersectSphere(new Sphere(v(0, 1, 0), 2), hit)?.toArray()).toEqual(near([-1.949350643941, 0.805064935606, 0.402532467803]));
  const ball = (z: number, radius: number) => straight().intersectSphere(new Sphere(v(0, 0, z), radius), hit)?.z;
  expect([ball(2, 1.5), ball(9, 1)]).toEqual([0.5, 8]);
  // From the inside it only comes out, and behind its beginning there is nothing.
  expect([ball(0, 0.5), ball(1, 3)]).toEqual([0.5, 4]);
  expect([ball(-3, 2), ball(-3, 3), ball(5, -1)]).toEqual([undefined, 0, undefined]);
  // Just touched, and just missed.
  for (const [radius, touches] of [
    [3, true],
    [2.9, false],
    [-1, false],
  ] as const) {
    const beside = new Sphere(v(3, 0, 9), radius);
    expect(straight().intersectsSphere(beside)).toBe(touches);
    expect(straight().intersectSphere(beside, hit)?.toArray()).toEqual(touches ? [0, 0, 9] : undefined);
  }
});

test("a ray and a box", () => {
  expect(
    new Ray(v(-5, 0.5, 0.25))
      .lookAt(v(5, 1.5, 0.75))
      .intersectBox(cube, hit)
      ?.toArray(),
  ).toEqual(near([-1, 0.9, 0.45]));
  // Along a side, where it neither comes in nor goes out.
  expect(new Ray(v(1, 0, -5), v(0, 0, 1)).intersectBox(cube, hit)?.toArray()).toEqual([1, 0, -1]);
  expect(new Ray(v(1.1, 0, -5), v(0, 0, 1)).intersectsBox(cube)).toBeFalse();
  // Just past an edge, and just not.
  const slanted = (x: number) => new Ray(v(x, 0, 0), v(1, 1, 0).normalize()).intersectsBox(cube);
  expect([slanted(-2), slanted(-2.1)]).toEqual([true, false]);
  expect(new Ray(v(0, -2, 0), v(1, 1, 0).normalize()).intersectsBox(cube)).toBeTrue();
  // Where it begins is part of it, even when it only leads away from there.
  expect(new Ray(v(0, 0, 1), v(0, 0, 1)).intersectBox(cube, hit)?.toArray()).toEqual([0, 0, 1]);

  // Every place where it passes one of the six sides: the first one that lies on the box is where it goes in.
  seededRandom(9);
  const point = () => v(seededRandom(), seededRandom(), seededRandom()).subScalar(0.5).multiplyScalar(6);
  let found = 0;
  for (let i = 0; i < 1000; i++) {
    const box = new Box3().setFromPoints([point(), point()]);
    const ray = new Ray(point()).lookAt(point());
    const wider = box.clone().expandByScalar(1e-9);
    const passes = (["x", "y", "z"] as const)
      .flatMap((axis) => [box.min[axis], box.max[axis]].map((side) => (side - ray.origin[axis]) / ray.direction[axis]))
      .filter((t) => t > 0 && wider.containsPoint(ray.at(t, hit)));
    const at = ray.intersectBox(box, hit)?.distanceTo(ray.origin);
    if (passes.length === 0) expect(at).toBeUndefined();
    else expect(at).toBeCloseTo(Math.min(...passes), 9);
    if (passes.length > 0) found++;
  }
  expect(found).toBeGreaterThan(100);
});

test("a ray and a plane", () => {
  const wall = (constant: number) => new Plane(v(0, 0, 1), constant);
  expect(straight().intersectPlane(wall(-3), hit)?.toArray()).toEqual([0, 0, 3]);
  expect([straight().distanceToPlane(wall(-3)), straight().distanceToPlane(wall(3))]).toEqual([3, null]);
  expect(straight().distanceToPlane(wall(0))).toBeCloseTo(0);
  // Along a plane, in it or beside it.
  expect([straight().distanceToPlane(new Plane(v(1, 0, 0), 0)), straight().distanceToPlane(new Plane(v(1, 0, 0), 1))]).toEqual([0, null]);
  seededRandom(10);
  const some = () => Math.floor(seededRandom() * 7) - 3;
  for (let i = 0; i < 500; i++) {
    const ray = new Ray(v(some(), some(), some()), v(some(), some(), some()));
    const plane = new Plane(v(some(), some(), some()), some());
    const t = ray.distanceToPlane(plane);
    expect(ray.intersectsPlane(plane)).toBe(t !== null);
    if (t !== null) expect(plane.distanceToPoint(ray.at(t, hit))).toBeCloseTo(0, 9);
  }
});

test("a ray and a point", () => {
  expect(new Ray().direction.toArray()).toEqual([0, 0, -1]);
  // Beside it, and behind its beginning.
  expect([v(3, 4, 9), v(3, 4, 0.5), v(3, 0, -4)].map((p) => straight().distanceToPoint(p))).toEqual([5, 5, 5]);
  expect(
    straight()
      .closestPointToPoint(v(3, 4, 0.5), hit)
      .toArray(),
  ).toEqual([0, 0, 0.5]);
  const moved = straight().applyMatrix4(new Matrix4().makeRotationY(Math.PI / 2).setPosition(1, 2, 3));
  expect([...moved.origin.toArray(), ...moved.direction.toArray()]).toEqual(near([1, 2, 3, 1, 0, 0]));
});

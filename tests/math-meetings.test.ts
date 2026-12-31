/** Where rays, planes, boxes and triangles meet, and what small matrices can do. */
import { describe, expect, test } from "bun:test";
import { Float32BufferAttribute } from "../core/geometry/attribute.ts";
import { Box2 } from "../core/math/box2.ts";
import { Box3 } from "../core/math/box3.ts";
import { Frustum } from "../core/math/frustum.ts";
import { seededRandom } from "../core/math/mathutils.ts";
import { Matrix3 } from "../core/math/matrix3.ts";
import { Matrix4 } from "../core/math/matrix4.ts";
import { Plane } from "../core/math/plane.ts";
import { Ray } from "../core/math/ray.ts";
import { Sphere } from "../core/math/sphere.ts";
import { Triangle } from "../core/math/triangle.ts";
import { Vector2 } from "../core/math/vector2.ts";
import { Vector3 } from "../core/math/vector3.ts";
import { PerspectiveCamera } from "../core/objects/camera.ts";
import { Sprite } from "../core/objects/sprite.ts";

const near = (numbers: readonly number[], digits = 9) => numbers.map((n) => expect.closeTo(n, digits));
const at = (x = 0, y = 0, z = 0) => new Vector3(x, y, z);

describe("a small matrix", () => {
  const m = () => new Matrix3(1, 2, 3, 4, 5, 6, 7, 8, 9);
  test("gives its columns, and all its numbers the other way round", () => {
    const columns = [at(), at(), at()] as const;
    m().extractBasis(...columns);
    expect(columns.map((column) => column.toArray())).toEqual([
      [1, 4, 7],
      [2, 5, 8],
      [3, 6, 9],
    ]);
    const list: number[] = [];
    expect(m().transposeIntoArray(list).elements).toEqual(m().elements);
    expect(list).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9]);
    expect(m().multiplyScalar(2).elements).toEqual(m().elements.map((n) => n * 2) as never);
  });
  test("moves, stretches and turns what it has done before, clockwise", () => {
    const place = (matrix: Matrix3) => near(new Vector2(1, 0).applyMatrix3(matrix).toArray());
    expect([2, 0]).toEqual(place(new Matrix3().scale(2, 3)));
    expect([0, -1]).toEqual(place(new Matrix3().rotate(Math.PI / 2)));
    expect([5, 6]).toEqual(place(new Matrix3().translate(4, 6)));
    expect([10, 18]).toEqual(place(new Matrix3().translate(4, 6).scale(2, 3)));
  });
});
describe("a large matrix", () => {
  test("takes over a small one, multiplies all its numbers and leans things over", () => {
    expect(new Matrix4().makeTranslation(1, 2, 3).setFromMatrix3(new Matrix3(1, 2, 3, 4, 5, 6, 7, 8, 9)).elements).toEqual([
      1, 4, 7, 0, 2, 5, 8, 0, 3, 6, 9, 0, 0, 0, 0, 1,
    ]);
    expect(new Matrix4().multiplyScalar(3).determinant()).toBe(81);
    expect(
      at(0, 1, 0)
        .applyMatrix4(new Matrix4().makeShear(0, 0, 0.5, 0, 0, 0))
        .toArray(),
    ).toEqual([0.5, 1, 0]);
  });
});

describe("a box", () => {
  test("says where in it a point is, from 0 to 1 in every direction", () => {
    expect(new Box2(new Vector2(1, 1), new Vector2(3, 5)).getParameter(new Vector2(2, 2), new Vector2()).toArray()).toEqual([0.5, 0.25]);
    expect(new Box3(at(1, 1, 1), at(3, 5, 9)).getParameter(at(2, 2, 7), at()).toArray()).toEqual([0.5, 0.25, 0.75]);
  });
  test("is as large as the points in a list need it to be", () => {
    expect(new Box3().setFromArray([1, 5, -2, -3, 4, 0, 2, 2, 2])).toEqual(new Box3(at(-3, 2, -2), at(2, 5, 2)));
    expect(new Box3().setFromArray([]).isEmpty()).toBe(true);
  });
  test("meets a triangle that cuts off a corner, and not one that only passes the corner by", () => {
    const box = new Box3(at(-1, -1, -1), at(1, 1, 1));
    const cut = (far: number) => new Triangle(at(far, 0, 0), at(0, far, 0), at(0, 0, far));
    expect(box.intersectsTriangle(cut(2.9))).toBe(true);
    expect(box.intersectsTriangle(cut(3.1))).toBe(false);
    expect(cut(2.9).intersectsBox(box)).toBe(true);
    expect(box.intersectsTriangle(new Triangle(at(9, 0, 0), at(-9, 0.5, 0), at(-9, 0, 0.5)))).toBe(true);
    expect(new Box3().intersectsTriangle(cut(1))).toBe(false);
  });
});

describe("a plane", () => {
  const floor = () => new Plane(at(0, 1, 0), -1);
  test("knows how far it is to the skin of a sphere", () => {
    expect(floor().distanceToSphere(new Sphere(at(5, 4, 0), 1))).toBe(2);
  });
  test("meets a line between its ends, or beyond them when asked", () => {
    const line = { start: at(0, 0, 0), end: at(4, 4, 0) };
    expect(floor().intersectLine(line, at())?.toArray()).toEqual([1, 1, 0]);
    expect(floor().intersectsLine(line)).toBe(true);
    const short = { start: at(0, 3, 0), end: at(2, 2, 0) };
    expect(floor().intersectLine(short, at())).toBeNull();
    expect(floor().intersectsLine(short)).toBe(false);
    expect(floor().intersectLine(short, at(), false)?.toArray()).toEqual([4, 1, 0]);
  });
  test("meets a line that lies in it where the line begins, and one beside it nowhere", () => {
    expect(
      floor()
        .intersectLine({ start: at(3, 1, 0), end: at(4, 1, 0) }, at())
        ?.toArray(),
    ).toEqual([3, 1, 0]);
    expect(floor().intersectLine({ start: at(3, 2, 0), end: at(4, 2, 0) }, at())).toBeNull();
  });
});

describe("a ray", () => {
  const ray = () => new Ray(at(0, 0, 5), at(0, 0, -1));
  test("begins farther along when it is moved on", () => {
    expect(ray().recast(3).origin.toArray()).toEqual([0, 0, 2]);
  });
  test("passes a piece of a line at the nearest places of both", () => {
    const [onRay, onLine] = [at(), at()];
    expect(ray().distanceSqToSegment(at(-1, 2, 0), at(1, 2, 0), onRay, onLine)).toBeCloseTo(4, 12);
    expect([onRay.toArray(), onLine.toArray()]).toEqual([near([0, 0, 0]), near([0, 2, 0])]);
    expect(ray().distanceSqToSegment(at(3, 0, 0), at(9, 0, 0), onRay, onLine)).toBeCloseTo(9, 12);
    expect(ray().distanceSqToSegment(at(0, 0, 9), at(0, 3, 9))).toBeCloseTo(16, 12);
  });
  test("is as far from a line beside it as the two are apart, wherever that line begins", () => {
    seededRandom(5);
    const random = () => seededRandom();
    for (let i = 0; i < 300; i++) {
      const way = at(random() - 0.5, random() - 0.5, random() - 0.5).normalize();
      const aside = at(random(), random(), random()).cross(way);
      const start = aside.clone().addScaledVector(way, random() * 5);
      const end = start.clone().addScaledVector(way, random() * 5 - 2);
      const nearest = Math.max(0, -Math.max(start.dot(way), end.dot(way)));
      expect(new Ray(at(), way).distanceSqToSegment(start, end)).toBeCloseTo(aside.lengthSq() + nearest * nearest, 9);
    }
  });
  test("meets a triangle from the front, and from behind only if that is wanted", () => {
    const corners = [at(-1, -1, 0), at(1, -1, 0), at(0, 1, 0)] as const;
    const back = [corners[2], corners[1], corners[0]] as const;
    expect(
      ray()
        .intersectTriangle(...corners, true, at())
        ?.toArray(),
    ).toEqual([0, 0, 0]);
    expect(ray().intersectTriangle(...back, true, at())).toBeNull();
    expect(
      ray()
        .intersectTriangle(...back, false, at())
        ?.toArray(),
    ).toEqual([0, 0, 0]);
    expect(new Ray(at(0, 0, 5), at(0, 0, 1)).intersectTriangle(...corners, false, at())).toBeNull();
    expect(new Ray(at(5, 0, 5), at(0, 0, -1)).intersectTriangle(...corners, false, at())).toBeNull();
    expect(new Ray(at(-5, 0, 0), at(1, 0, 0)).intersectTriangle(...corners, false, at())).toBeNull();
  });
});

describe("a triangle", () => {
  const flat = () => new Triangle(at(0, 0, 0), at(4, 0, 0), at(0, 4, 0));
  test("has its corners from a list of points, or from an attribute", () => {
    const points = [at(1), at(2), at(3), at(4)];
    const { a, b, c } = new Triangle().setFromPointsAndIndices(points, 3, 0, 1);
    expect([a.x, b.x, c.x]).toEqual([4, 1, 2]);
    const attribute = new Float32BufferAttribute([1, 0, 0, 2, 0, 0, 3, 0, 0], 3);
    expect(new Triangle().setFromAttributeAndIndices(attribute, 2, 1, 0).a.x).toBe(3);
  });
  test("blends what its corners have at any place in it", () => {
    const values = [new Vector2(0, 0), new Vector2(1, 0), new Vector2(0, 1)] as const;
    expect(
      flat()
        .getInterpolation(at(1, 2, 0), ...values, new Vector2())
        ?.toArray(),
    ).toEqual([0.25, 0.5]);
    const colours = new Float32BufferAttribute([0, 0, 0, 1, 0, 0, 0, 1, 0], 3);
    expect(Triangle.getInterpolatedAttribute(colours, 0, 1, 2, at(0.25, 0.25, 0.5), at()).toArray()).toEqual([0.25, 0.5, 0]);
  });
  test("has nothing to blend when it has no area", () => {
    const line = new Triangle(at(0), at(1), at(2));
    expect(line.getInterpolation(at(1), at(1), at(1), at(1), at(7, 7, 7))).toBeNull();
  });
  test("shows its front to whoever sees its corners run to the left", () => {
    expect(flat().isFrontFacing(at(0, 0, -1))).toBe(true);
    expect(flat().isFrontFacing(at(0, 0, 1))).toBe(false);
  });
  test("has the nearest point inside, on a side or in a corner", () => {
    expect(
      flat()
        .closestPointToPoint(at(1, 1, 7), at())
        .toArray(),
    ).toEqual(near([1, 1, 0]));
    expect(
      flat()
        .closestPointToPoint(at(1, -3, 2), at())
        .toArray(),
    ).toEqual(near([1, 0, 0]));
    expect(
      flat()
        .closestPointToPoint(at(4, 4, 1), at())
        .toArray(),
    ).toEqual(near([2, 2, 0]));
    expect(
      flat()
        .closestPointToPoint(at(-1, -1, 0), at())
        .toArray(),
    ).toEqual(near([0, 0, 0]));
  });
  test("still has one when all its corners are on a line", () => {
    expect(new Triangle(at(0), at(1), at(5)).closestPointToPoint(at(3, 1, 0), at()).toArray()).toEqual(near([3, 0, 0]));
  });
});

test("a sprite is in sight when any part of it is", () => {
  const camera = new PerspectiveCamera(60, 1, 0.1, 100);
  camera.updateMatrixWorld();
  const frustum = new Frustum().setFromProjectionMatrix(new Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
  const sprite = new Sprite();
  sprite.position.set(0, 0, -5);
  sprite.updateMatrixWorld();
  expect(frustum.intersectsSprite(sprite)).toBe(true);
  sprite.position.set(0, 0, 5);
  sprite.updateMatrixWorld();
  expect(frustum.intersectsSprite(sprite)).toBe(false);
});

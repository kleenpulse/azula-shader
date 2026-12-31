/** Vectors of two, three and four numbers. */
import { expect, test } from "bun:test";
import { Euler } from "../core/math/euler.ts";
import { seededRandom } from "../core/math/mathutils.ts";
import { Matrix3 } from "../core/math/matrix3.ts";
import { Matrix4 } from "../core/math/matrix4.ts";
import { Quaternion } from "../core/math/quaternion.ts";
import { Vector2 } from "../core/math/vector2.ts";
import { Vector3 } from "../core/math/vector3.ts";
import { Vector4 } from "../core/math/vector4.ts";
import type { Camera } from "../core/objects/camera.ts";

/** Longer numbers in these tests were worked out with three.js r188. */
const near = (numbers: readonly number[]) => numbers.map((n) => expect.closeTo(n, 9));

/** What becomes of a when b is there as well, and what that is for each of its numbers. */
const METHODS: Record<string, [call: (a: Vector4, b: Vector4) => Vector4, each: (a: number, b: number) => number]> = {
  add: [(a, b) => a.add(b), (a, b) => a + b],
  addScalar: [(a) => a.addScalar(0.5), (a) => a + 0.5],
  addVectors: [(a, b) => a.addVectors(b, b), (_, b) => b + b],
  addScaledVector: [(a, b) => a.addScaledVector(b, 2), (a, b) => a + b * 2],
  sub: [(a, b) => a.sub(b), (a, b) => a - b],
  subScalar: [(a) => a.subScalar(0.5), (a) => a - 0.5],
  subVectors: [(a, b) => a.subVectors(b, a), (a, b) => b - a],
  multiply: [(a, b) => a.multiply(b), (a, b) => a * b],
  multiplyScalar: [(a) => a.multiplyScalar(-3), (a) => a * -3],
  divide: [(a, b) => a.divide(b), (a, b) => a / b],
  divideScalar: [(a) => a.divideScalar(4), (a) => a / 4],
  min: [(a, b) => a.min(b), (a, b) => Math.min(a, b)],
  max: [(a, b) => a.max(b), (a, b) => Math.max(a, b)],
  clamp: [(a, b) => a.clamp(b.clone().subScalar(1), b.clone().addScalar(2)), (a, b) => Math.min(Math.max(a, b - 1), b + 2)],
  floor: [(a) => a.floor(), Math.floor],
  ceil: [(a) => a.ceil(), Math.ceil],
  round: [(a) => a.round(), Math.round],
  negate: [(a) => a.negate(), (a) => -a],
  lerp: [(a, b) => a.lerp(b, 0.25), (a, b) => a + (b - a) / 4],
  lerpVectors: [(a, b) => a.lerpVectors(b, a, 0.25), (a, b) => b + (a - b) / 4],
  copy: [(a, b) => a.copy(b), (_, b) => b],
  setScalar: [(a) => a.setScalar(7), () => 7],
  fromArray: [(a, b) => a.fromArray([9, ...b.toArray(), 9], 1), (_, b) => b],
};

test.each([
  ["Vector2", Vector2],
  ["Vector3", Vector3],
  ["Vector4", Vector4],
] as const)("%s does its sums number by number", (_, Kind) => {
  seededRandom(1);
  // Quarters, so that the sums come out without rounding, and never 0, so that they can be divided by.
  const some = (): number => Math.floor(seededRandom() * 81 - 40) / 4 || some();
  for (let i = 0; i < 20; i++)
    for (const [name, [call, each]] of Object.entries(METHODS)) {
      const a = new Kind(some(), some(), some(), some()) as Vector4;
      const b = new Kind(some(), some(), some(), some()) as Vector4;
      const [from, other] = [a.toArray(), b.toArray()];
      expect(call(a, b), name).toBe(a);
      expect(a.toArray(), name).toEqual(from.map((n, k) => each(n, other[k]!)));
      expect(b.toArray(), name).toEqual(other);
    }
});

test.each([
  [new Vector2(3, -4), 5],
  [new Vector3(2, -3, 6), 7],
  [new Vector4(1, -3, 5, 1), 6],
] as [Vector4, number][])("%p is %p long", (v, length) => {
  expect(v.length()).toBe(length);
  expect(v.lengthSq()).toBe(length * length);
  expect(v.dot(v.clone().multiplyScalar(2))).toBe(2 * length * length);
  expect(v.clone().normalize().toArray()).toEqual(near(v.toArray().map((n) => n / length)));
  expect(v.clone().setLength(3).length()).toBeCloseTo(3, 12);
  expect(v.equals(v.clone())).toBeTrue();
  expect(v.equals(v.clone().setY(0))).toBeFalse();
});

test("a vector without a length does not become a vector of NaN", () => {
  for (const v of [new Vector2(), new Vector3(), new Vector4(0, 0, 0, 0)]) {
    expect(v.normalize().setLength(5).lengthSq()).toBe(0);
  }
  expect(new Vector2().angleTo(new Vector2(1, 0))).toBe(Math.PI / 2);
  expect(new Vector3().angleTo(new Vector3(1, 0, 0))).toBe(Math.PI / 2);
});

test("distances and angles", () => {
  expect(new Vector2(1, 1).distanceTo(new Vector2(4, 5))).toBe(5);
  expect(new Vector3(1, 1, 1).distanceTo(new Vector3(3, 4, 7))).toBe(7);
  expect(new Vector3(1, 1, 1).distanceToSquared(new Vector3(3, 4, 7))).toBe(49);
  expect(new Vector2(1, 2).angleTo(new Vector2(-2, 0.5))).toBeCloseTo(1.789465272669, 9);
  expect(new Vector3(1, 2, 3).angleTo(new Vector3(-2, 0.5, 4))).toBeCloseTo(0.858854355457, 9);
  expect(new Vector2(1, 2).angleTo(new Vector2(2, -0.5))).toBeCloseTo(Math.PI - 1.789465272669, 9);
  expect(new Vector3(1, 2, 3).angleTo(new Vector3(2, -0.5, -4))).toBeCloseTo(Math.PI - 0.858854355457, 9);
  // Rounding must not push the cosine past 1, which would give NaN.
  const v = new Vector3(0.1, 0.7, 0.3);
  expect(v.angleTo(v.clone().multiplyScalar(3))).toBeCloseTo(0, 7);
});

test("products of two vectors go by the right hand", () => {
  expect(new Vector3(1, 0, 0).cross(new Vector3(0, 1, 0)).toArray()).toEqual([0, 0, 1]);
  const v = new Vector3(1, 2, 3);
  expect(v.crossVectors(new Vector3(4, 5, 6), v).toArray()).toEqual([3, -6, 3]);
  expect(new Vector2(2, 3).cross(new Vector2(5, 7))).toBe(-1);
  expect(v.multiplyVectors(new Vector3(1, 2, 3), new Vector3(4, 5, 6)).toArray()).toEqual([4, 10, 18]);
});

test("single numbers", () => {
  expect(new Vector3(1, 2, 3).set(4, 5).toArray()).toEqual([4, 5, 3]);
  expect(new Vector4().toArray()).toEqual([0, 0, 0, 1]);
  expect(new Vector4(1, 2, 3, 4).copy(new Vector3(5, 6, 7)).toArray()).toEqual([5, 6, 7, 1]);
  expect(new Vector2().setX(9).setY(8).toArray()).toEqual([9, 8]);
  expect(new Vector3().setX(9).setY(8).setZ(7).toArray()).toEqual([9, 8, 7]);
  expect(new Vector4().setX(9).setY(8).setZ(7).setW(6).toArray()).toEqual([9, 8, 7, 6]);
  for (const v of [new Vector2(1, 2), new Vector3(1, 2, 3), new Vector4(1, 2, 3, 4)]) {
    const numbers = v.toArray();
    expect(numbers.map((_, i) => v.getComponent(i))).toEqual(numbers);
    numbers.forEach((n, i) => v.setComponent(i, 10 * n));
    expect(v.toArray()).toEqual(numbers.map((n) => 10 * n));
  }
  expect(() => new Vector3().setComponent(3, 1)).toThrow(RangeError);
  expect(() => new Vector2().getComponent(-1)).toThrow(RangeError);
  const size = new Vector2(640, 480);
  size.width *= 2;
  size.height = 720;
  expect([size.x, size.y, size.width, size.height]).toEqual([1280, 720, 1280, 720]);
});

test("into an array and out of it", () => {
  const array = new Float32Array(5);
  expect(new Vector3(1, 2, 3).toArray(array, 1)).toBe(array);
  expect([...array]).toEqual([0, 1, 2, 3, 0]);
  expect(new Vector2().fromArray(array, 2).toArray()).toEqual([2, 3]);
  expect(new Vector2().fromArray([5, 6, 7, 8]).toArray()).toEqual([5, 6]);
  expect(new Vector3().fromArray([5, 6, 7, 8]).toArray()).toEqual([5, 6, 7]);
  expect(new Vector4().fromArray([5, 6, 7, 8]).toArray()).toEqual([5, 6, 7, 8]);
});

test("a place is moved, a direction is not", () => {
  const m = new Matrix4(2, 0, 1, 3, 0, 1, 4, -2, 1, 0, 1, 5, 0, 2, 0, 1);
  // The last row asks for perspective: divided by 2 × 2 + 1.
  expect(new Vector3(1, 2, 3).applyMatrix4(m).toArray()).toEqual(near([1.6, 2.4, 1.8]));
  expect(new Vector3(1, 2, 3).transformDirection(m).toArray()).toEqual(near([0.324784901231, 0.909397723446, 0.259827920985]));
  expect(new Vector4(5, 7, 3, 9).applyMatrix4(new Matrix4(1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16)).toArray()).toEqual([64, 160, 256, 352]);
  const n = new Matrix3(2, 0, 1, 0, 1, 4, 1, 2, 5);
  expect(new Vector3(1, 2, 3).applyMatrix3(n).toArray()).toEqual([5, 14, 20]);
  expect(new Vector3(1, 2, 3).applyNormalMatrix(n).length()).toBeCloseTo(1, 12);
  expect(new Vector2(1, 2).applyMatrix3(n).toArray()).toEqual([3, 6]);
});

test("a turn about an axis goes counterclockwise, seen from its tip", () => {
  const up = new Vector3(0, 1, 0);
  expect(new Vector3(1, 0, 0).applyAxisAngle(up, Math.PI / 2).toArray()).toEqual(near([0, 0, -1]));
  const euler = new Euler(0.3, -0.7, 1.1, "ZXY");
  const v = new Vector3(1, 2, 3);
  const turned = v.clone().applyMatrix4(new Matrix4().makeRotationFromEuler(euler)).toArray();
  expect(v.clone().applyEuler(euler).toArray()).toEqual(near(turned));
  expect(v.clone().applyQuaternion(new Quaternion().setFromEuler(euler)).toArray()).toEqual(near(turned));
});

test("from the world to the picture and back", () => {
  const matrixWorld = new Matrix4().makeTranslation(1, 2, 3);
  const projectionMatrix = new Matrix4().makePerspective(-1, 1, 1, -1, 1, 3);
  const camera = {
    matrixWorld,
    matrixWorldInverse: matrixWorld.clone().invert(),
    projectionMatrix,
    projectionMatrixInverse: projectionMatrix.clone().invert(),
  } as unknown as Camera;
  const v = new Vector3(1.5, 2, 1).project(camera);
  expect(v.toArray()).toEqual(near([0.25, 0, 0.5]));
  expect(v.unproject(camera).toArray()).toEqual(near([1.5, 2, 1]));
});

test("what a matrix holds", () => {
  const m = new Matrix4().compose(new Vector3(1, 2, 3), new Quaternion(0, 0, Math.SQRT1_2, Math.SQRT1_2), new Vector3(2, 3, 4));
  expect(new Vector3().setFromMatrixPosition(m).toArray()).toEqual([1, 2, 3]);
  expect(new Vector3().setFromMatrixScale(m).toArray()).toEqual(near([2, 3, 4]));
  expect(new Vector3().setFromMatrixColumn(m, 0).toArray()).toEqual(near([0, 2, 0]));
});

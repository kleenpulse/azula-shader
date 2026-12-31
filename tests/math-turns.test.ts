/** Turns in space: as three angles, as a quaternion, as a matrix, and from one to the other. */
import { expect, test } from "bun:test";
import { Euler, type EulerOrder } from "../core/math/euler.ts";
import { seededRandom } from "../core/math/mathutils.ts";
import { Matrix4 } from "../core/math/matrix4.ts";
import { Quaternion } from "../core/math/quaternion.ts";
import { Vector3 } from "../core/math/vector3.ts";

/** Longer numbers in these tests were worked out with three.js r188. */
const near = (numbers: readonly number[]) => numbers.map((n) => expect.closeTo(n, 9));
const between = (low: number, high: number) => low + seededRandom() * (high - low);
const matrixOf = (turn: Euler | Quaternion) =>
  turn instanceof Euler ? new Matrix4().makeRotationFromEuler(turn) : new Matrix4().makeRotationFromQuaternion(turn);

const ORDERS: [order: EulerOrder, middle: "x" | "y" | "z", last: "x" | "y" | "z", quaternion: number[]][] = [
  ["XYZ", "y", "z", [-0.05753998818, -0.362420094355, 0.441799672227, 0.818629265655]],
  ["YXZ", "x", "z", [-0.05753998818, -0.362420094355, 0.529169808944, 0.765062179348]],
  ["ZXY", "x", "y", [0.296891540058, -0.21567241009, 0.441799672227, 0.818629265655]],
  ["ZYX", "y", "x", [0.296891540058, -0.21567241009, 0.529169808944, 0.765062179348]],
  ["YZX", "z", "x", [-0.05753998818, -0.21567241009, 0.529169808944, 0.818629265655]],
  ["XZY", "z", "y", [0.296891540058, -0.362420094355, 0.441799672227, 0.765062179348]],
];

test.each(ORDERS)("three angles in the order %s", (order, middle, last, quaternion) => {
  const euler = new Euler(0.3, -0.7, 1.1, order);
  expect(new Quaternion().setFromEuler(euler).toArray()).toEqual(near(quaternion));

  // The order says which axis is turned about first, as seen from the thing itself.
  const steps = { X: new Matrix4().makeRotationX(0.3), Y: new Matrix4().makeRotationY(-0.7), Z: new Matrix4().makeRotationZ(1.1) };
  const product = new Matrix4();
  for (const axis of order) product.multiply(steps[axis as "X" | "Y" | "Z"]);
  expect(matrixOf(euler).elements).toEqual(near(product.elements));

  seededRandom(7);
  for (let i = 0; i < 200; i++) {
    const angles = { x: between(-Math.PI, Math.PI), y: between(-Math.PI, Math.PI), z: between(-Math.PI, Math.PI), [middle]: between(-1.5, 1.5) };
    const e = new Euler(angles.x, angles.y, angles.z, order);
    const q = new Quaternion().setFromEuler(e);
    expect(matrixOf(q).elements).toEqual(near(matrixOf(e).elements));
    const back = new Euler(0, 0, 0, order).setFromQuaternion(q);
    expect([back.x, back.y, back.z]).toEqual(near([e.x, e.y, e.z]));
  }

  // A quarter turn about the middle axis makes the other two the same: the last one then stays at 0.
  for (const quarter of [Math.PI / 2, -Math.PI / 2]) {
    const locked = new Euler(0.3, -0.7, 1.1, order);
    locked[middle] = quarter;
    const back = new Euler().setFromRotationMatrix(matrixOf(locked), order);
    expect(back[last]).toBe(0);
    expect(back.order).toBe(order);
    expect(matrixOf(back).elements).toEqual(near(matrixOf(locked).elements));
  }
});

test("a matrix that turns becomes a quaternion, whichever of its four numbers is the largest", () => {
  const h = Math.SQRT1_2;
  for (const q of [
    [0, 0, 0, 1],
    [1, 0, 0, 0],
    [h, h, 0, 0],
    [0, h, h, 0],
    [0.2, -0.4, 0.4, 0.8],
    [0.8, 0.4, -0.4, 0.2],
    [0.4, 0.8, 0.2, -0.4],
    [-0.4, 0.2, 0.8, 0.4],
  ] as const) {
    expect(new Quaternion().setFromRotationMatrix(matrixOf(new Quaternion(...q))).toArray()).toEqual(near(q));
  }
});

const a = new Quaternion().setFromEuler(new Euler(0.3, -0.7, 1.1));
const b = new Quaternion().setFromEuler(new Euler(-1.2, 0.4, 2.5));

test("one turn after another", () => {
  const product = [-0.55650347944, 0.375001115247, 0.719115785488, 0.180417648797];
  expect(a.clone().multiply(b).toArray()).toEqual(near(product));
  expect(b.clone().premultiply(a).toArray()).toEqual(near(product));
  expect(matrixOf(a.clone().multiply(b)).elements).toEqual(near(matrixOf(a).multiply(matrixOf(b)).elements));
  expect(a.clone().multiply(a.clone().invert()).toArray()).toEqual(near([0, 0, 0, 1]));
  expect(a.angleTo(b)).toBeCloseTo(2.29345230876, 9);
  expect(a.angleTo(a.clone().set(-a.x, -a.y, -a.z, -a.w))).toBeCloseTo(0, 6);
});

test("a quaternion without a length becomes no turn at all", () => {
  expect(new Quaternion(0, 0, 0, 0).normalize().toArray()).toEqual([0, 0, 0, 1]);
  expect(new Quaternion(0, 3, 0, 4).normalize().toArray()).toEqual(near([0, 0.6, 0, 0.8]));
});

test("halfway between two turns", () => {
  expect(a.clone().slerp(b, 0.3).toArray()).toEqual(near([-0.052397954865, -0.072533524687, 0.61961055567, 0.779792345064]));
  expect(new Quaternion().slerpQuaternions(a, b, 0).toArray()).toEqual(near(a.toArray()));
  expect(new Quaternion().slerpQuaternions(a, b, 1).toArray()).toEqual(near(b.toArray()));
  // At an even speed.
  for (const t of [0.1, 0.5, 0.8]) expect(a.clone().slerp(b, t).angleTo(a)).toBeCloseTo(t * a.angleTo(b), 9);
  // The short way round, also when the other one is written with the opposite signs.
  const same = new Quaternion(-b.x, -b.y, -b.z, -b.w);
  expect(a.clone().slerp(same, 0.3).angleTo(a.clone().slerp(b, 0.3))).toBeCloseTo(0, 6);
  // So close together that the sine is of no use.
  const close = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), 1e-9);
  expect(new Quaternion().slerp(close, 0.5).toArray()).toEqual([0, 2.5e-10, 0, 1]);
});

test("the shortest turn from one direction to another", () => {
  seededRandom(11);
  const direction = () => new Vector3(between(-1, 1), between(-1, 1), between(-1, 1)).normalize();
  const axes = [new Vector3(1, 0, 0), new Vector3(0, 1, 0), new Vector3(0, 0, 1)];
  for (const from of [...axes, ...Array.from({ length: 200 }, direction)]) {
    const to = direction();
    expect(from.clone().applyQuaternion(new Quaternion().setFromUnitVectors(from, to)).toArray()).toEqual(near(to.toArray()));
    // Straight back there is no shortest one: any half turn will do.
    const back = new Quaternion().setFromUnitVectors(from, from.clone().negate());
    expect(back.length()).toBeCloseTo(1, 12);
    expect(from.clone().applyQuaternion(back).toArray()).toEqual(near(from.clone().negate().toArray()));
  }
});

const X = new Vector3(1, 0, 0);
const m = new Matrix4().makeRotationY(2);
/** Everything that changes a turn, and how often it says so. An `Object3D` would go wrong, or round in circles, with any other number. */
const CHANGES: [name: string, times: number, call: (q: Quaternion, e: Euler) => unknown][] = [
  ["q.x", 4, (q) => (q.x = q.y = q.z = q.w = 0.5)],
  ["q.set", 1, (q) => q.set(1, 2, 3, 4)],
  ["q.copy", 1, (q) => q.copy(a)],
  ["q.identity", 1, (q) => q.identity()],
  ["q.invert", 1, (q) => q.invert()],
  ["q.normalize", 1, (q) => q.normalize()],
  ["q.multiply", 1, (q) => q.multiply(a)],
  ["q.premultiply", 1, (q) => q.premultiply(a)],
  ["q.slerp", 1, (q) => q.slerp(b, 0.5)],
  ["q.slerp, close together", 1, (q) => q.slerp(q.clone(), 0.5)],
  ["q.setFromEuler", 1, (q) => q.setFromEuler(new Euler(1, 2, 3))],
  ["q.setFromEuler, quietly", 0, (q) => q.setFromEuler(new Euler(1, 2, 3), false)],
  ["q.setFromAxisAngle", 1, (q) => q.setFromAxisAngle(X, 1)],
  ["q.setFromRotationMatrix", 1, (q) => q.setFromRotationMatrix(m)],
  ["q.setFromUnitVectors", 1, (q) => q.setFromUnitVectors(X, X)],
  ["q.fromArray", 1, (q) => q.fromArray([1, 2, 3, 4])],
  ["e.x", 3, (_, e) => (e.x = e.y = e.z = 0.5)],
  ["e.order", 1, (_, e) => (e.order = "ZYX")],
  ["e.set", 1, (_, e) => e.set(1, 2, 3)],
  ["e.copy", 1, (_, e) => e.copy(new Euler(1, 2, 3))],
  ["e.setFromRotationMatrix", 1, (_, e) => e.setFromRotationMatrix(m)],
  ["e.setFromRotationMatrix, quietly", 0, (_, e) => e.setFromRotationMatrix(m, "ZYX", false)],
  ["e.setFromQuaternion", 1, (_, e) => e.setFromQuaternion(a)],
  ["e.setFromQuaternion, quietly", 0, (_, e) => e.setFromQuaternion(a, undefined, false)],
  ["e.fromArray", 1, (_, e) => e.fromArray([1, 2, 3])],
  ["reading", 0, (q, e) => [q.x, q.clone(), q.dot(a), q.toArray(), q.equals(a), e.x, e.clone(), e.toArray(), e.equals(e)]],
];
test.each(CHANGES)("%s tells of its change %p times", (_, times, call) => {
  let heard = 0;
  const q = new Quaternion(0.5, 0.1, -0.3, 0.7)._onChange(() => heard++);
  const e = new Euler(0.5, 0.1, -0.3, "ZXY")._onChange(() => heard++);
  call(q, e);
  expect(heard).toBe(times);
});

test("angles as they were given", () => {
  expect(new Euler().toArray()).toEqual([0, 0, 0, "XYZ"]);
  const e = new Euler(0.1, 0.2, 0.3, "ZXY");
  expect(e.set(4, 5, 6).toArray()).toEqual([4, 5, 6, "ZXY"]);
  expect(new Euler().fromArray([1, 2, 3, "YXZ"]).equals(new Euler(1, 2, 3, "YXZ"))).toBeTrue();
  expect(new Euler(1, 2, 3).equals(new Euler(1, 2, 3, "YXZ"))).toBeFalse();
  expect(e.clone().toArray()).toEqual(e.toArray());
});

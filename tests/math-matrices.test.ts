/** Matrices: how they are laid out, multiplied, turned back, put together and taken apart. */
import { expect, test } from "bun:test";
import { Euler } from "../core/math/euler.ts";
import { seededRandom } from "../core/math/mathutils.ts";
import { Matrix3 } from "../core/math/matrix3.ts";
import { Matrix4 } from "../core/math/matrix4.ts";
import { Quaternion } from "../core/math/quaternion.ts";
import { Vector2 } from "../core/math/vector2.ts";
import { Vector3 } from "../core/math/vector3.ts";

/** Longer numbers in these tests were worked out with three.js r188. */
const near = (numbers: readonly number[], digits = 9) => numbers.map((n) => expect.closeTo(n, digits));
const IDENTITY = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
const turn = new Quaternion().setFromEuler(new Euler(0.3, -0.7, 1.1));
const placed = () => new Matrix4().compose(new Vector3(1.5, -2, 3.25), turn, new Vector3(2, 0.5, -1.5));

test("written row by row, kept column by column", () => {
  const m = new Matrix4(1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16);
  expect(m.elements).toEqual([1, 5, 9, 13, 2, 6, 10, 14, 3, 7, 11, 15, 4, 8, 12, 16]);
  expect(m.transpose().elements).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16]);
  expect(new Matrix4().elements).toEqual(IDENTITY);
  expect(m.clone().identity().toArray()).toEqual(IDENTITY);
  const n = new Matrix3(1, 2, 3, 4, 5, 6, 7, 8, 9);
  expect(n.elements).toEqual([1, 4, 7, 2, 5, 8, 3, 6, 9]);
  expect(n.transpose().elements).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9]);
  expect(new Matrix3().setFromMatrix4(m).elements).toEqual([1, 2, 3, 5, 6, 7, 9, 10, 11]);

  const all = new Float32Array(20);
  expect(m.toArray(all, 2)).toBe(all);
  expect([all[1], all[2], all[17], all[18]]).toEqual([0, 1, 16, 0]);
  expect(new Matrix4().fromArray(all, 2).equals(m)).toBeTrue();
  expect(m.equals(new Matrix4())).toBeFalse();
  expect(n.clone().equals(n)).toBeTrue();
  expect([...n.toArray(new Float32Array(12), 2)]).toEqual([0, 0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 0]);
  expect(new Matrix3().elements).toEqual([1, 0, 0, 0, 1, 0, 0, 0, 1]);
  expect(n.toArray()).toEqual(n.elements);
  expect(n.identity().elements).toEqual([1, 0, 0, 0, 1, 0, 0, 0, 1]);
});

test("products, also of a matrix with itself", () => {
  const a = () => new Matrix4(1, 2, 0, 3, 0, 1, 4, 0, 2, 0, 1, 1, 0, 3, 0, 1);
  const b = () => new Matrix4(0, 1, 2, 0, 1, 0, 0, 5, 3, 1, 0, 0, 0, 0, 2, 1);
  const product = [2, 13, 3, 3, 1, 4, 3, 0, 8, 0, 6, 2, 13, 5, 1, 16];
  expect(a().multiply(b()).elements).toEqual(product);
  expect(b().premultiply(a()).elements).toEqual(product);
  const m = a();
  expect(m.multiply(m).elements).toEqual(a().multiply(a()).elements);
  const n = new Matrix3(1, 2, 0, 0, 1, 4, 2, 0, 1);
  expect(n.clone().multiply(new Matrix3(0, 1, 2, 1, 0, 0, 3, 1, 0)).elements).toEqual([2, 13, 3, 1, 4, 3, 2, 0, 4]);
  expect(new Matrix3(0, 1, 2, 1, 0, 0, 3, 1, 0).premultiply(n).elements).toEqual([2, 13, 3, 1, 4, 3, 2, 0, 4]);
  expect(n.premultiply(n).elements).toEqual([1, 8, 4, 4, 1, 4, 8, 8, 1]);
});

test("the way back", () => {
  const m = new Matrix4(2, 0, 1, 3, 0, 1, 4, -2, 1, 0, 1, 5, 0, 2, 0, 1);
  expect(m.determinant()).toBe(61);
  // prettier-ignore
  const back = [
    0.737704918033, 0.06557377049180, -0.081967213115, -0.131147540984, -0.065573770492, 0.016393442623, 0.229508196721, -0.032786885246,
    -0.475409836066, -0.131147540984, 0.163934426230, 0.262295081967, 0.032786885246, 0.491803278689, -0.114754098361, 0.016393442623,
  ];
  expect(m.clone().invert().elements).toEqual(near(back));
  const n = new Matrix3(2, 0, 1, 0, 1, 4, 1, 2, 5);
  expect(n.determinant()).toBe(-7);

  seededRandom(3);
  const any = (count: number) => Array.from({ length: count }, () => seededRandom() * 4 - 2);
  for (let i = 0; i < 50; i++) {
    m.fromArray(any(16));
    n.fromArray(any(9));
    expect(m.clone().multiply(m.clone().invert()).elements).toEqual(near(IDENTITY, 6));
    expect(n.clone().multiply(n.clone().invert()).elements).toEqual(near([1, 0, 0, 0, 1, 0, 0, 0, 1], 6));
    // What two matrices do to a volume one after the other is what their product does.
    expect(m.clone().multiply(m.clone().transpose()).determinant()).toBeCloseTo(m.determinant() ** 2, 6);
    const [x, y, z] = [0, 3, 6].map((at) => new Vector3().fromArray(n.elements, at)) as [Vector3, Vector3, Vector3];
    expect(new Matrix4().makeBasis(x, y, z).determinantAffine()).toBeCloseTo(n.determinant(), 9);
  }
});

test("what is squashed flat has no way back: zeros, not NaN", () => {
  const flat = new Matrix4().makeScale(1, 0, 1).setPosition(4, 5, 6);
  expect(flat.clone().invert().elements).toEqual(new Array(16).fill(0));
  expect(new Matrix3(1, 2, 3, 2, 4, 6, 0, 0, 1).invert().elements).toEqual([0, 0, 0, 0, 0, 0, 0, 0, 0]);
  expect(new Matrix3().getNormalMatrix(flat).elements).toEqual([0, 0, 0, 0, 0, 0, 0, 0, 0]);

  const [p, q, s] = [new Vector3(), new Quaternion(1, 0, 0, 0), new Vector3()];
  flat.decompose(p, q, s);
  expect([...p.toArray(), ...q.toArray(), ...s.toArray()]).toEqual([4, 5, 6, 0, 0, 0, 1, 1, 1, 1]);
  expect(new Matrix4().makeScale(2, 2, 2).extractRotation(flat).elements).toEqual(IDENTITY);
  const [x, y, z] = [new Vector3(), new Vector3(), new Vector3()];
  flat.extractBasis(x, y, z);
  expect([...x.toArray(), ...y.toArray(), ...z.toArray()]).toEqual([1, 0, 0, 0, 1, 0, 0, 0, 1]);
});

test("a place, a turn and a stretch, put together and taken apart", () => {
  const m = placed();
  // prettier-ignore
  expect(m.elements).toEqual(near([
    0.69385889931, 1.530095156751, 1.085066191131, 0, -0.340816493297, 0.30150219938, -0.207220997165, 0,
    0.966326530857, 0.339039481874, -1.096022474903, 0, 1.5, -2, 3.25, 1,
  ]));
  expect(m.determinantAffine()).toBeCloseTo(-1.5, 12);
  for (const [x, y, z] of [
    [3, 1, 2],
    [1, -3, 2],
    [2, 1, 3],
  ] as const) {
    expect(
      m
        .clone()
        .compose(new Vector3(), turn, new Vector3(x, y, z))
        .getMaxScaleOnAxis(),
    ).toBeCloseTo(3, 12);
  }
  const [p, q, s] = [new Vector3(), new Quaternion(), new Vector3()];
  m.decompose(p, q, s);
  // It has been turned inside out, but along which axis nobody can tell any more: x is as good as z.
  expect(p.toArray()).toEqual([1.5, -2, 3.25]);
  expect(s.toArray()).toEqual(near([-2, 0.5, 1.5]));
  expect(q.toArray()).toEqual(near([-0.441799672227, 0.818629265655, -0.05753998818, 0.362420094355]));
  expect(new Matrix4().compose(p, q, s).elements).toEqual(near(m.elements));

  expect(
    new Matrix4()
      .extractRotation(m)
      .scale(new Vector3(2, 0.5, 1.5))
      .setPosition(p).elements,
  ).toEqual(near(m.elements));
  const [x, y, z] = [new Vector3(), new Vector3(), new Vector3()];
  m.extractBasis(x, y, z);
  expect(new Matrix4().makeBasis(x, y, z).copyPosition(m).elements).toEqual(near(m.elements));
  // Both leave out where it is.
  for (const n of [m.clone().makeBasis(x, y, z), m.clone().extractRotation(m)])
    expect([3, 7, 11, 12, 13, 14, 15].map((i) => n.elements[i])).toEqual([0, 0, 0, 0, 0, 0, 1]);
  // What is only small is not inside out.
  new Matrix4().makeScale(0.5, 0.5, 0.5).decompose(p, q, s);
  expect(s.toArray()).toEqual([0.5, 0.5, 0.5]);
});

test("single steps", () => {
  const v = new Vector3(1, 2, 3);
  expect(
    v
      .clone()
      .applyMatrix4(new Matrix4().makeTranslation(4, 5, 6))
      .toArray(),
  ).toEqual([5, 7, 9]);
  expect(v.clone().applyMatrix4(new Matrix4().makeTranslation(v)).toArray()).toEqual([2, 4, 6]);
  expect(
    v
      .clone()
      .applyMatrix4(new Matrix4().makeScale(2, 3, 4))
      .toArray(),
  ).toEqual([2, 6, 12]);
  const quarter = Math.PI / 2;
  expect(v.clone().applyMatrix4(new Matrix4().makeRotationX(quarter)).toArray()).toEqual(near([1, -3, 2]));
  expect(v.clone().applyMatrix4(new Matrix4().makeRotationY(quarter)).toArray()).toEqual(near([3, 2, -1]));
  expect(v.clone().applyMatrix4(new Matrix4().makeRotationZ(quarter)).toArray()).toEqual(near([-2, 1, 3]));
  const axis = new Vector3(1, 2, 2).normalize();
  const about = new Matrix4().makeRotationFromQuaternion(new Quaternion().setFromAxisAngle(axis, 0.8));
  expect(new Matrix4().makeRotationAxis(axis, 0.8).elements).toEqual(near(about.elements));
});

test("looking at something", () => {
  const look = (eye: Vector3, target: Vector3, up: Vector3) => new Matrix4().lookAt(eye, target, up).elements;
  const up = new Vector3(0, 1, 0);
  // prettier-ignore
  expect(look(new Vector3(1, 2, 3), new Vector3(-4, 0, 1), up)).toEqual(near([
    0.371390676354, 0, -0.928476690885, 0, -0.323254091918, 0.937436866561, -0.129301636767, 0,
    0.870388279788, 0.348155311911, 0.348155311911, 0, 0, 0, 0, 1,
  ]));
  // Straight down there is no left and right. It has to choose, or the picture would be gone.
  expect(look(new Vector3(0, 5, 0), new Vector3(), up)).toEqual(near([1, 0, 0, 0, 0, 1e-4, -0.999999995, 0, 0, 0.999999995, 1e-4, 0, 0, 0, 0, 1]));
  const z = new Vector3(0, 0, 1);
  expect(look(new Vector3(0, 0, 5), new Vector3(), z)).toEqual(near([0, 1, 0, 0, -0.999999995, 0, 1e-4, 0, 1e-4, 0, 0.999999995, 0, 0, 0, 0, 1]));
  expect(look(up, up, up)).toEqual(IDENTITY);
  expect(look(z, z, z)).toEqual(look(new Vector3(0, 0, 5), new Vector3(), z));
  // Where it stands is left alone.
  expect(new Matrix4().makeTranslation(7, 8, 9).lookAt(up, new Vector3(), z).elements.slice(12)).toEqual([7, 8, 9, 1]);
});

test("what a camera sees", () => {
  const perspective = new Matrix4().makePerspective(-1, 2, 1.5, -0.5, 0.5, 8.5);
  expect(perspective.elements).toEqual(near([1 / 3, 0, 0, 0, 0, 0.5, 0, 0, 1 / 3, 0.5, -1.125, -1, 0, 0, -1.0625, 0]));
  const flat = new Matrix4().makeOrthographic(-1, 3, 5, -3, 1, 9);
  expect(flat.elements).toEqual([0.5, 0, 0, 0, 0, 0.25, 0, 0, 0, 0, -0.25, 0, -0.5, -0.25, -1.25, 1]);
  // The corners of what is in sight are the corners of the picture.
  expect(new Vector3(-1, 1.5, -0.5).applyMatrix4(perspective).toArray()).toEqual(near([-1, 1, -1]));
  expect(new Vector3(34, -8.5, -8.5).applyMatrix4(perspective).toArray()).toEqual(near([1, -1, 1]));
  expect(new Vector3(3, -3, -9).applyMatrix4(flat).toArray()).toEqual(near([1, -1, 1]));
});

test("normals stay upright on a surface that is stretched", () => {
  const m = placed();
  const normal = new Vector3(1, 2, 3).normalize();
  const along = new Vector3(2, -1, 0);
  const n = new Matrix3().getNormalMatrix(m);
  // prettier-ignore
  expect(n.elements).toEqual(near([
    0.173464724827, 0.382523789188, 0.271266547783, -1.363265973187, 1.206008797520, -0.828883988658, 0.429478458158, 0.150684214166, -0.487121099957,
  ]));
  expect(normal.applyNormalMatrix(n).dot(along.transformDirection(m))).toBeCloseTo(0, 12);
});

test("how a picture lies on a surface", () => {
  const uv = new Matrix3().setUvTransform(0.1, -0.2, 3, 4, 0.5, 0.25, 0.75);
  expect(uv.elements).toEqual(near([2.632747685671, -1.917702154417, 0, 1.438276615813, 3.510330247561, 0, -1.386894383277, -1.603322147067, 1]));
  // The point about which it turns only moves.
  expect(new Vector2(0.25, 0.75).applyMatrix3(new Matrix3().setUvTransform(0.1, -0.2, 1, 1, 2, 0.25, 0.75)).toArray()).toEqual(near([0.35, 0.55]));
  expect(new Matrix3().makeTranslation(3, 4).elements).toEqual([1, 0, 0, 0, 1, 0, 3, 4, 1]);
  expect(new Matrix3().makeTranslation(new Vector2(3, 4)).elements).toEqual([1, 0, 0, 0, 1, 0, 3, 4, 1]);
  expect(new Matrix3().makeScale(3, 4).elements).toEqual([3, 0, 0, 0, 4, 0, 0, 0, 1]);
  expect(new Matrix3().makeRotation(Math.PI / 2).elements).toEqual(near([0, 1, 0, -1, 0, 0, 0, 0, 1]));
});

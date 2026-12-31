/** Lengths, directions and turns: what vectors, quaternions and Euler angles can do besides reckoning. */
import { describe, expect, test } from "bun:test";
import { Color } from "../core/math/color.ts";
import { Euler, type EulerOrder } from "../core/math/euler.ts";
import { seededRandom } from "../core/math/mathutils.ts";
import { Matrix3 } from "../core/math/matrix3.ts";
import { Matrix4 } from "../core/math/matrix4.ts";
import { Quaternion } from "../core/math/quaternion.ts";
import { Vector2 } from "../core/math/vector2.ts";
import { Vector3 } from "../core/math/vector3.ts";
import { Vector4 } from "../core/math/vector4.ts";

const near = (numbers: readonly number[], digits = 9) => numbers.map((n) => expect.closeTo(n, digits));
const KINDS = [
  ["Vector2", Vector2],
  ["Vector3", Vector3],
  ["Vector4", Vector4],
] as const;
/** The same three numbers in every one of them, as far as they have room. */
const filled = (Kind: (typeof KINDS)[number][1]) => new Kind().fromArray([3, -4, 1.5, 0]) as Vector4;

describe.each(KINDS)("a %s", (_, Kind) => {
  test("keeps each of its numbers between two others", () => {
    expect(filled(Kind).clampScalar(-1, 2).toArray()).toEqual(
      filled(Kind)
        .toArray()
        .map((n) => Math.min(Math.max(n, -1), 2)),
    );
  });
  test("can be made longer or shorter without being turned, and without a length it stays nothing", () => {
    const way = filled(Kind).normalize();
    expect(filled(Kind).clampLength(1, 2).toArray()).toEqual(near(way.clone().multiplyScalar(2).toArray()));
    expect(filled(Kind).clampLength(10, 20).toArray()).toEqual(near(way.clone().multiplyScalar(10).toArray()));
    expect(new Kind().fromArray([0, 0, 0, 0]).clampLength(1, 2).length()).toBe(0);
  });
  test("loses what is behind the point when it is rounded towards nothing", () => {
    expect(filled(Kind).fromArray([1.9, -1.9, 0.5, -7.2]).roundToZero().toArray()).toEqual([1, -1, 0, -7].slice(0, filled(Kind).toArray().length));
  });
  test("measures the way along the axes", () => {
    expect(filled(Kind).manhattanLength()).toBe(
      filled(Kind)
        .toArray()
        .reduce((sum, n) => sum + Math.abs(n), 0),
    );
  });
  test("is filled with chance numbers from 0 up to 1", () => {
    const numbers = new Kind().random().toArray();
    expect(numbers.every((n) => n >= 0 && n < 1)).toBe(true);
    expect(new Set(numbers).size).toBe(numbers.length);
  });
});

test("everything that is made of numbers can be spread into them", () => {
  expect([...new Vector2(1, 2)]).toEqual([1, 2]);
  expect(new Vector3().set(...(new Vector3(1, 2, 3) as Iterable<number> as [number, number, number])).z).toBe(3);
  expect(Array.from(new Vector4(1, 2, 3, 4))).toEqual([1, 2, 3, 4]);
  expect([...new Quaternion(1, 2, 3, 4)]).toEqual([1, 2, 3, 4]);
  expect([...new Color(1, 2, 3)]).toEqual([1, 2, 3]);
  const [x, y, z, order] = new Euler(1, 2, 3, "ZYX");
  expect([x, y, z, order]).toEqual([1, 2, 3, "ZYX"]);
});

test("the way between two points along the axes is as long as all its pieces together", () => {
  expect(new Vector2(1, 2).manhattanDistanceTo({ x: -1, y: 5 })).toBe(5);
  expect(new Vector3(1, 2, 3).manhattanDistanceTo(new Vector3(-1, 5, 3.5))).toBe(5.5);
});

test("the angle of a Vector2 is counted from +x to the left, all the way round", () => {
  const angles = [new Vector2(1, 0), new Vector2(0, 1), new Vector2(-1, 0), new Vector2(0, -1)].map((v) => v.angle() % (2 * Math.PI));
  expect(angles).toEqual(near([0, Math.PI / 2, Math.PI, 1.5 * Math.PI]));
});
test("a Vector2 is turned to the left about any point", () => {
  expect(new Vector2(3, 1).rotateAround({ x: 2, y: 1 }, Math.PI / 2).toArray()).toEqual(near([2, 2]));
});

describe("a direction in space", () => {
  const v = () => new Vector3(1, 2, 3);
  test("is taken apart into what follows another one and what is at right angles to it", () => {
    const other = new Vector3(2, 0, -1);
    const along = v().projectOnVector(other);
    const across = v().projectOnPlane(other.clone().normalize());
    expect(along.clone().add(across).toArray()).toEqual(near([1, 2, 3]));
    expect(across.dot(other)).toBeCloseTo(0, 12);
    expect(v().projectOnVector(new Vector3()).toArray()).toEqual([0, 0, 0]);
  });
  test("comes back from a mirror with the same length", () => {
    expect(
      v()
        .reflect(new Vector3(0, 1, 0))
        .toArray(),
    ).toEqual([1, -2, 3]);
  });
  test("is found from two angles and a distance, or from an angle, a distance and a height", () => {
    expect(new Vector3().setFromSpherical({ radius: 2, phi: Math.PI / 2, theta: 0 }).toArray()).toEqual(near([0, 0, 2]));
    expect(new Vector3().setFromSphericalCoords(2, 0, 1).toArray()).toEqual(near([0, 2, 0]));
    expect(new Vector3().setFromCylindrical({ radius: 2, theta: Math.PI / 2, y: 5 }).toArray()).toEqual(near([2, 5, 0]));
    expect(new Vector3().setFromCylindricalCoords(2, 0, -1).toArray()).toEqual(near([0, -1, 2]));
  });
  test("can be read out of a small matrix, out of angles and out of a colour", () => {
    expect(new Vector3().setFromMatrix3Column(new Matrix3(1, 2, 3, 4, 5, 6, 7, 8, 9), 1).toArray()).toEqual([2, 5, 8]);
    expect(new Vector3().setFromEuler(new Euler(1, 2, 3, "ZYX")).toArray()).toEqual([1, 2, 3]);
    expect(new Vector3().setFromColor(new Color(0.1, 0.2, 0.3)).toArray()).toEqual([0.1, 0.2, 0.3]);
  });
  test("is just as likely to point one way as any other when it is left to chance", () => {
    const sum = new Vector3();
    for (let i = 0; i < 4000; i++) {
      const way = new Vector3().randomDirection();
      expect(way.length()).toBeCloseTo(1, 12);
      sum.add(way);
    }
    expect(sum.length() / 4000).toBeLessThan(0.08);
  });
});

describe("a Vector4", () => {
  test("lends its last two numbers as a width and a height, for a part of a picture", () => {
    const part = new Vector4(1, 2, 3, 4);
    expect([part.width, part.height]).toEqual([3, 4]);
    part.width = 5;
    part.height = 6;
    expect(part.toArray()).toEqual([1, 2, 5, 6]);
  });
  test("holds an axis and the angle about it", () => {
    const axis = new Vector3(1, -2, 0.5).normalize();
    const turn = new Quaternion().setFromAxisAngle(axis, 1.2);
    const expected = near([...axis.toArray(), 1.2]);
    expect(new Vector4().setAxisAngleFromQuaternion(turn).toArray()).toEqual(expected);
    expect(new Vector4().setAxisAngleFromRotationMatrix(new Matrix4().makeRotationFromQuaternion(turn)).toArray()).toEqual(expected);
    expect(new Vector4().setAxisAngleFromQuaternion(new Quaternion()).toArray()).toEqual([1, 0, 0, 0]);
  });
  test("sees a turn of a tenth of a degree in a matrix, however little that is", () => {
    const angle = Math.PI / 1800;
    expect(new Vector4().setAxisAngleFromRotationMatrix(new Matrix4().makeRotationY(angle)).toArray()).toEqual(near([0, 1, 0, angle]));
  });
  test("takes the last column of a matrix, with the number below it", () => {
    expect(new Vector4().setFromMatrixPosition(new Matrix4().makeTranslation(1, 2, 3)).toArray()).toEqual([1, 2, 3, 1]);
  });
});

describe("a quaternion", () => {
  const a = () => new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), 0.2);
  const b = () => new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), 1.4);
  test("goes a step towards another turn and never beyond it", () => {
    expect(a().angleTo(a().rotateTowards(b(), 0.5))).toBeCloseTo(0.5, 9);
    expect(a().rotateTowards(b(), 5).toArray()).toEqual(near(b().toArray()));
    expect(a().rotateTowards(a(), 0.5).toArray()).toEqual(a().toArray());
  });
  test("turns back when it is conjugated", () => {
    expect(b().multiply(b().conjugate()).toArray()).toEqual(near([0, 0, 0, 1]));
  });
  test("is one unit long when it is left to chance", () => {
    for (let i = 0; i < 50; i++) expect(new Quaternion().random().length()).toBeCloseTo(1, 12);
  });
  test("can be blended and multiplied where it lies in a long list", () => {
    const list = [9, ...a().toArray(), ...b().toArray()];
    const to: number[] = [7];
    Quaternion.slerpFlat(to, 1, list, 1, list, 5, 0.25);
    expect(to).toEqual([7, ...near(a().slerp(b(), 0.25).toArray())]);
    expect(Quaternion.multiplyQuaternionsFlat(to, 1, list, 1, list, 5)).toBe(to);
    expect(to).toEqual([7, ...near(a().multiply(b()).toArray())]);
  });
});

describe("Euler angles", () => {
  test("are in another order afterwards and still the same turn", () => {
    seededRandom(3);
    const random = () => seededRandom();
    for (const order of ["XYZ", "YZX", "ZXY", "XZY", "YXZ", "ZYX"] as EulerOrder[]) {
      const angles = new Euler(random() - 0.5, random() - 0.5, random() - 0.5, "XYZ");
      const before = new Quaternion().setFromEuler(angles);
      expect(angles.reorder(order).order).toBe(order);
      expect(new Quaternion().setFromEuler(angles).angleTo(before)).toBeCloseTo(0, 6);
    }
  });
  test("take their numbers from a vector and keep their order unless another one is given", () => {
    const angles = new Euler(0, 0, 0, "ZYX").setFromVector3(new Vector3(1, 2, 3));
    expect(angles.toArray()).toEqual([1, 2, 3, "ZYX"]);
    expect(angles.setFromVector3(new Vector3(1, 2, 3), "YXZ").order).toBe("YXZ");
  });
  test("begin in the order that is set for all", () => {
    expect(new Euler().order).toBe("XYZ");
    try {
      Euler.DEFAULT_ORDER = "ZXY";
      expect(new Euler().order).toBe("ZXY");
    } finally {
      Euler.DEFAULT_ORDER = "XYZ";
    }
  });
});

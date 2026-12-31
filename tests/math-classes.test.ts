/** What all classes of core/math have in common. */
import { expect, test } from "bun:test";
import { Box2 } from "../core/math/box2.ts";
import { Box3 } from "../core/math/box3.ts";
import { Color } from "../core/math/color.ts";
import { Euler, type EulerOrder } from "../core/math/euler.ts";
import { Matrix3 } from "../core/math/matrix3.ts";
import { Matrix4 } from "../core/math/matrix4.ts";
import { Plane } from "../core/math/plane.ts";
import { Quaternion } from "../core/math/quaternion.ts";
import { Ray } from "../core/math/ray.ts";
import { Sphere } from "../core/math/sphere.ts";
import { Triangle } from "../core/math/triangle.ts";
import { Vector2 } from "../core/math/vector2.ts";
import { Vector3 } from "../core/math/vector3.ts";
import { Vector4 } from "../core/math/vector4.ts";
import { MeshStandardMaterial } from "../core/materials/lit.ts";
import { Mesh } from "../core/objects/mesh.ts";

test("every class says what it is", () => {
  const kinds = { Box2, Box3, Color, Euler, Matrix3, Matrix4, Plane, Quaternion, Sphere, Vector2, Vector3, Vector4 };
  for (const [name, Kind] of Object.entries(kinds)) expect((new Kind() as unknown as Record<string, unknown>)[`is${name}`], name).toBeTrue();
});

interface Thing {
  equals(other: never): boolean;
  copy(other: never): unknown;
  clone(): Thing;
}
const v2 = (n: number[], at = 0) => new Vector2().fromArray(n, at);
const v3 = (n: number[], at = 0) => new Vector3().fromArray(n, at);
const ORDERS: EulerOrder[] = ["XYZ", "YXZ", "ZXY", "ZYX", "YZX", "XZY"];
const KINDS: [name: string, numbers: number, make: (n: number[]) => Thing][] = [
  ["Vector2", 2, v2],
  ["Vector3", 3, v3],
  ["Vector4", 4, (n) => new Vector4().fromArray(n)],
  ["Quaternion", 4, (n) => new Quaternion().fromArray(n)],
  ["Euler", 4, (n) => new Euler(n[0], n[1], n[2], ORDERS[Math.floor(Math.abs(n[3]!))])],
  ["Matrix3", 9, (n) => new Matrix3().fromArray(n)],
  ["Matrix4", 16, (n) => new Matrix4().fromArray(n)],
  ["Color", 3, (n) => new Color().fromArray(n)],
  ["Box2", 4, (n) => new Box2(v2(n), v2(n, 2))],
  ["Box3", 6, (n) => new Box3(v3(n), v3(n, 3))],
  ["Sphere", 4, (n) => new Sphere(v3(n), n[3])],
  ["Plane", 4, (n) => new Plane(v3(n), n[3])],
  ["Ray", 6, (n) => new Ray(v3(n), v3(n, 3))],
  ["Triangle", 9, (n) => new Triangle(v3(n), v3(n, 3), v3(n, 6))],
];
test("colours, turns and angles come out of a file as they went in, those of a thing as well", () => {
  const mesh = new Mesh(undefined, new MeshStandardMaterial({ color: 0xff8800 }));
  mesh.rotation.set(0.1, 0.2, 0.3, "ZYX");
  mesh.layers.enable(3);
  const { rotation, quaternion, layers, material } = mesh;
  const file = JSON.parse(JSON.stringify({ rotation, quaternion, layers, color: material.color, other: new Color(0x123456) }));
  // The same words as in a file of three.js.
  expect(file).toMatchObject({ rotation: { _x: 0.1, _y: 0.2, _z: 0.3, _order: "ZYX" }, layers: { mask: 9 }, color: 0xff8800, other: 0x123456 });
  expect(new Euler().copy(file.rotation).equals(rotation)).toBeTrue();
  expect(new Quaternion().fromArray(file.quaternion).equals(new Quaternion().setFromEuler(rotation))).toBeTrue();
  expect(new Color(file.color).getHex()).toBe(material.color.getHex());
});

test.each(KINDS)("%s: equal when every number is, and a copy stands on its own", (_, count, make) => {
  const numbers = Array.from({ length: count }, (_, i) => i + 1);
  const one = make(numbers);
  expect(one.equals(make(numbers) as never)).toBeTrue();
  numbers.forEach((n, i) => expect(one.equals(make(numbers.with(i, n + 1)) as never), `number ${i}`).toBeFalse());

  const copy = one.clone();
  expect(copy.constructor).toBe(one.constructor);
  expect(copy.equals(one as never)).toBeTrue();
  const other = make(numbers.map((n) => 0.5 - n));
  copy.copy(other as never);
  expect(copy.equals(other as never)).toBeTrue();
  expect(one.equals(make(numbers) as never)).toBeTrue();
});

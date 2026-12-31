import type { BufferAttribute, InterleavedBufferAttribute } from "../geometry/attribute.ts";
import type { Camera } from "../objects/camera.ts";
import type { RGB } from "./color.ts";
import type { Euler } from "./euler.ts";
import { clamp } from "./mathutils.ts";
import type { Matrix3 } from "./matrix3.ts";
import type { Matrix4 } from "./matrix4.ts";
import { Quaternion, type QuaternionLike } from "./quaternion.ts";

export type Vector3Tuple = [x: number, y: number, z: number];

/** Anything with an x, a y and a z. */
export interface Vector3Like {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

/** Three numbers: a place, a direction, a size. What changes it also returns it, so that calls can be chained. */
export class Vector3 {
  // Only declared: fields would begin as undefined, and Chrome stays slow at writing numbers into those.
  declare x: number;
  declare y: number;
  declare z: number;

  constructor(x = 0, y = 0, z = 0) {
    this.x = x;
    this.y = y;
    this.z = z;
  }

  get isVector3(): true {
    return true;
  }

  /** Without a z, that one stays as it is. */
  set(x: number, y: number, z = this.z): this {
    this.x = x;
    this.y = y;
    this.z = z;
    return this;
  }

  setScalar(scalar: number): this {
    return this.set(scalar, scalar, scalar);
  }

  setX(x: number): this {
    this.x = x;
    return this;
  }

  setY(y: number): this {
    this.y = y;
    return this;
  }

  setZ(z: number): this {
    this.z = z;
    return this;
  }

  setComponent(index: number, value: number): this {
    this[axis(index)] = value;
    return this;
  }

  getComponent(index: number): number {
    return this[axis(index)];
  }

  clone(): this {
    return new (this.constructor as new (x: number, y: number, z: number) => this)(this.x, this.y, this.z);
  }

  copy(v: Vector3Like): this {
    return this.set(v.x, v.y, v.z);
  }

  add(v: Vector3Like): this {
    return this.set(this.x + v.x, this.y + v.y, this.z + v.z);
  }

  addScalar(s: number): this {
    return this.set(this.x + s, this.y + s, this.z + s);
  }

  addVectors(a: Vector3Like, b: Vector3Like): this {
    return this.set(a.x + b.x, a.y + b.y, a.z + b.z);
  }

  addScaledVector(v: Vector3Like, s: number): this {
    return this.set(this.x + v.x * s, this.y + v.y * s, this.z + v.z * s);
  }

  sub(v: Vector3Like): this {
    return this.set(this.x - v.x, this.y - v.y, this.z - v.z);
  }

  subScalar(s: number): this {
    return this.set(this.x - s, this.y - s, this.z - s);
  }

  subVectors(a: Vector3Like, b: Vector3Like): this {
    return this.set(a.x - b.x, a.y - b.y, a.z - b.z);
  }

  multiply(v: Vector3Like): this {
    return this.set(this.x * v.x, this.y * v.y, this.z * v.z);
  }

  multiplyScalar(scalar: number): this {
    return this.set(this.x * scalar, this.y * scalar, this.z * scalar);
  }

  multiplyVectors(a: Vector3Like, b: Vector3Like): this {
    return this.set(a.x * b.x, a.y * b.y, a.z * b.z);
  }

  divide(v: Vector3Like): this {
    return this.set(this.x / v.x, this.y / v.y, this.z / v.z);
  }

  divideScalar(scalar: number): this {
    return this.multiplyScalar(1 / scalar);
  }

  applyEuler(euler: Euler): this {
    return this.applyQuaternion(turn.setFromEuler(euler));
  }

  applyAxisAngle(axis: Vector3Like, angle: number): this {
    return this.applyQuaternion(turn.setFromAxisAngle(axis, angle));
  }

  /** Turns it. The quaternion has to be one unit long. */
  applyQuaternion(q: QuaternionLike): this {
    const { x, y, z } = this;
    const qx = q.x;
    const qy = q.y;
    const qz = q.z;
    const qw = q.w;
    // v + w·t + q × t, with t = 2 q × v: half the multiplications of turning it with two products of quaternions.
    const tx = 2 * (qy * z - qz * y);
    const ty = 2 * (qz * x - qx * z);
    const tz = 2 * (qx * y - qy * x);
    return this.set(x + qw * tx + qy * tz - qz * ty, y + qw * ty + qz * tx - qx * tz, z + qw * tz + qx * ty - qy * tx);
  }

  applyMatrix3(m: Matrix3): this {
    const { x, y, z } = this;
    const e = m.elements;
    return this.set(e[0] * x + e[3] * y + e[6] * z, e[1] * x + e[4] * y + e[7] * z, e[2] * x + e[5] * y + e[8] * z);
  }

  applyNormalMatrix(m: Matrix3): this {
    return this.applyMatrix3(m).normalize();
  }

  /** Treats it as a place: moved, turned, stretched, and brought into perspective if the matrix has one. */
  applyMatrix4(m: Matrix4): this {
    const { x, y, z } = this;
    const e = m.elements;
    const w = 1 / (e[3] * x + e[7] * y + e[11] * z + e[15]);
    return this.set((e[0] * x + e[4] * y + e[8] * z + e[12]) * w, (e[1] * x + e[5] * y + e[9] * z + e[13]) * w, (e[2] * x + e[6] * y + e[10] * z + e[14]) * w);
  }

  /** Treats it as a direction: turned, not moved, and one unit long afterwards. */
  transformDirection(m: Matrix4): this {
    const { x, y, z } = this;
    const e = m.elements;
    return this.set(e[0] * x + e[4] * y + e[8] * z, e[1] * x + e[5] * y + e[9] * z, e[2] * x + e[6] * y + e[10] * z).normalize();
  }

  /** From the world to the picture: x and y run from −1 to 1 across it, z from near to far. */
  project(camera: Camera): this {
    return this.applyMatrix4(camera.matrixWorldInverse).applyMatrix4(camera.projectionMatrix);
  }

  unproject(camera: Camera): this {
    return this.applyMatrix4(camera.projectionMatrixInverse).applyMatrix4(camera.matrixWorld);
  }

  min(v: Vector3Like): this {
    return this.set(Math.min(this.x, v.x), Math.min(this.y, v.y), Math.min(this.z, v.z));
  }

  max(v: Vector3Like): this {
    return this.set(Math.max(this.x, v.x), Math.max(this.y, v.y), Math.max(this.z, v.z));
  }

  clamp(min: Vector3Like, max: Vector3Like): this {
    return this.set(clamp(this.x, min.x, max.x), clamp(this.y, min.y, max.y), clamp(this.z, min.z, max.z));
  }

  clampScalar(min: number, max: number): this {
    return this.set(clamp(this.x, min, max), clamp(this.y, min, max), clamp(this.z, min, max));
  }

  /** Neither shorter nor longer than that. A vector without a length has no direction in which it could grow, and stays as it is. */
  clampLength(min: number, max: number): this {
    return this.setLength(clamp(this.length(), min, max));
  }

  floor(): this {
    return this.set(Math.floor(this.x), Math.floor(this.y), Math.floor(this.z));
  }

  ceil(): this {
    return this.set(Math.ceil(this.x), Math.ceil(this.y), Math.ceil(this.z));
  }

  round(): this {
    return this.set(Math.round(this.x), Math.round(this.y), Math.round(this.z));
  }

  roundToZero(): this {
    return this.set(Math.trunc(this.x), Math.trunc(this.y), Math.trunc(this.z));
  }

  negate(): this {
    return this.set(-this.x, -this.y, -this.z);
  }

  dot(v: Vector3Like): number {
    return this.x * v.x + this.y * v.y + this.z * v.z;
  }

  lengthSq(): number {
    return this.dot(this);
  }

  length(): number {
    return Math.sqrt(this.dot(this));
  }

  /** How far it is along the axes, one after the other, as a taxi drives in Manhattan. */
  manhattanLength(): number {
    return Math.abs(this.x) + Math.abs(this.y) + Math.abs(this.z);
  }

  /** Makes it one unit long. A vector without a length stays as it is. */
  normalize(): this {
    return this.divideScalar(this.length() || 1);
  }

  setLength(length: number): this {
    return this.normalize().multiplyScalar(length);
  }

  lerp(v: Vector3Like, alpha: number): this {
    return this.lerpVectors(this, v, alpha);
  }

  lerpVectors(a: Vector3Like, b: Vector3Like, alpha: number): this {
    return this.set(a.x + (b.x - a.x) * alpha, a.y + (b.y - a.y) * alpha, a.z + (b.z - a.z) * alpha);
  }

  cross(v: Vector3Like): this {
    return this.crossVectors(this, v);
  }

  /** At right angles to both, by the right hand: x × y is z. */
  crossVectors(a: Vector3Like, b: Vector3Like): this {
    return this.set(a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x);
  }

  /** Keeps only what goes along `v`. */
  projectOnVector(v: Vector3Like): this {
    const lengthSq = v.x * v.x + v.y * v.y + v.z * v.z;
    const share = lengthSq && this.dot(v) / lengthSq;
    return this.copy(v).multiplyScalar(share);
  }

  /** Keeps only what goes along a plane, which is given by its normal. */
  projectOnPlane(planeNormal: Vector3Like): this {
    return this.sub(part.copy(this).projectOnVector(planeNormal));
  }

  /** Thrown back like a ball by a wall. The normal of the wall has to be one unit long. */
  reflect(normal: Vector3Like): this {
    return this.addScaledVector(normal, -2 * this.dot(normal));
  }

  angleTo(v: Vector3Like): number {
    const lengths = Math.sqrt(this.lengthSq() * (v.x * v.x + v.y * v.y + v.z * v.z));
    return lengths === 0 ? Math.PI / 2 : Math.acos(clamp(this.dot(v) / lengths, -1, 1));
  }

  distanceTo(v: Vector3Like): number {
    return Math.sqrt(this.distanceToSquared(v));
  }

  distanceToSquared(v: Vector3Like): number {
    const dx = this.x - v.x;
    const dy = this.y - v.y;
    const dz = this.z - v.z;
    return dx * dx + dy * dy + dz * dz;
  }

  manhattanDistanceTo(v: Vector3Like): number {
    return Math.abs(this.x - v.x) + Math.abs(this.y - v.y) + Math.abs(this.z - v.z);
  }

  /** From a distance and two angles: `phi` is counted from straight up, `theta` round the y axis from +z towards +x. */
  setFromSpherical({ radius, phi, theta }: { readonly radius: number; readonly phi: number; readonly theta: number }): this {
    return this.setFromSphericalCoords(radius, phi, theta);
  }

  setFromSphericalCoords(radius: number, phi: number, theta: number): this {
    const out = Math.sin(phi) * radius;
    return this.set(out * Math.sin(theta), Math.cos(phi) * radius, out * Math.cos(theta));
  }

  /** From the distance to the y axis, the angle round it from +z towards +x, and the height. */
  setFromCylindrical({ radius, theta, y }: { readonly radius: number; readonly theta: number; readonly y: number }): this {
    return this.setFromCylindricalCoords(radius, theta, y);
  }

  setFromCylindricalCoords(radius: number, theta: number, y: number): this {
    return this.set(radius * Math.sin(theta), y, radius * Math.cos(theta));
  }

  setFromMatrixPosition(m: Matrix4): this {
    return this.setFromMatrixColumn(m, 3);
  }

  setFromMatrixScale(m: Matrix4): this {
    const x = this.setFromMatrixColumn(m, 0).length();
    const y = this.setFromMatrixColumn(m, 1).length();
    const z = this.setFromMatrixColumn(m, 2).length();
    return this.set(x, y, z);
  }

  setFromMatrixColumn(m: Matrix4, index: number): this {
    return this.fromArray(m.elements, index * 4);
  }

  setFromMatrix3Column(m: Matrix3, index: number): this {
    return this.fromArray(m.elements, index * 3);
  }

  setFromEuler(e: Vector3Like): this {
    return this.copy(e);
  }

  setFromColor(c: Readonly<RGB>): this {
    return this.set(c.r, c.g, c.b);
  }

  equals(v: Vector3Like): boolean {
    return v.x === this.x && v.y === this.y && v.z === this.z;
  }

  fromArray(array: ArrayLike<number>, offset = 0): this {
    return this.set(array[offset]!, array[offset + 1]!, array[offset + 2]!);
  }

  toArray(array?: number[], offset?: number): number[];
  toArray(array?: Vector3Tuple, offset?: 0): Vector3Tuple;
  toArray(array: ArrayLike<number>, offset?: number): ArrayLike<number>;
  toArray(array: ArrayLike<number> = [], offset = 0): ArrayLike<number> {
    const to = array as number[];
    to[offset] = this.x;
    to[offset + 1] = this.y;
    to[offset + 2] = this.z;
    return array;
  }

  *[Symbol.iterator](): Generator<number, void> {
    yield* this.toArray();
  }

  fromBufferAttribute(attribute: BufferAttribute | InterleavedBufferAttribute, index: number): this {
    return this.set(attribute.getX(index), attribute.getY(index), attribute.getZ(index));
  }

  random(): this {
    return this.set(Math.random(), Math.random(), Math.random());
  }

  /** One unit long, and no direction is more likely than another. */
  randomDirection(): this {
    const angle = 2 * Math.PI * Math.random();
    // Slices of a ball that are equally thick have equally much of its skin (Archimedes), so any height is as good as the next.
    const y = 2 * Math.random() - 1;
    const out = Math.sqrt(1 - y * y);
    return this.set(out * Math.cos(angle), y, out * Math.sin(angle));
  }
}

function axis(index: number): "x" | "y" | "z" {
  if (index === 0) return "x";
  if (index === 1) return "y";
  if (index === 2) return "z";
  throw new RangeError(`A Vector3 has no component ${index}.`);
}

const turn = new Quaternion();
const part = new Vector3();

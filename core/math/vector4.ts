import type { BufferAttribute, InterleavedBufferAttribute } from "../geometry/attribute.ts";
import { clamp } from "./mathutils.ts";
import type { Matrix4 } from "./matrix4.ts";
import { Quaternion, type QuaternionLike } from "./quaternion.ts";
import type { Vector3Like } from "./vector3.ts";

export type Vector4Tuple = [x: number, y: number, z: number, w: number];

/** Anything with an x, a y, a z and a w. */
export interface Vector4Like {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly w: number;
}

/** Four numbers: a place with its perspective, a rectangle (x, y, width, height), four settings for a shader. */
export class Vector4 {
  // Only declared: fields would begin as undefined, and Chrome stays slow at writing numbers into those.
  declare x: number;
  declare y: number;
  declare z: number;
  declare w: number;

  constructor(x = 0, y = 0, z = 0, w = 1) {
    this.x = x;
    this.y = y;
    this.z = z;
    this.w = w;
  }

  get isVector4(): true {
    return true;
  }

  /** Of a rectangle. */
  get width(): number {
    return this.z;
  }
  set width(value: number) {
    this.z = value;
  }

  get height(): number {
    return this.w;
  }
  set height(value: number) {
    this.w = value;
  }

  set(x: number, y: number, z: number, w: number): this {
    this.x = x;
    this.y = y;
    this.z = z;
    this.w = w;
    return this;
  }

  setScalar(scalar: number): this {
    return this.set(scalar, scalar, scalar, scalar);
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

  setW(w: number): this {
    this.w = w;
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
    return new (this.constructor as new (x: number, y: number, z: number, w: number) => this)(this.x, this.y, this.z, this.w);
  }

  /** A vector of three counts as a place: its w is 1. */
  copy(v: Vector3Like | Vector4Like): this {
    return this.set(v.x, v.y, v.z, (v as Vector4Like).w ?? 1);
  }

  add(v: Vector4Like): this {
    return this.set(this.x + v.x, this.y + v.y, this.z + v.z, this.w + v.w);
  }

  addScalar(s: number): this {
    return this.set(this.x + s, this.y + s, this.z + s, this.w + s);
  }

  addVectors(a: Vector4Like, b: Vector4Like): this {
    return this.set(a.x + b.x, a.y + b.y, a.z + b.z, a.w + b.w);
  }

  addScaledVector(v: Vector4Like, s: number): this {
    return this.set(this.x + v.x * s, this.y + v.y * s, this.z + v.z * s, this.w + v.w * s);
  }

  sub(v: Vector4Like): this {
    return this.set(this.x - v.x, this.y - v.y, this.z - v.z, this.w - v.w);
  }

  subScalar(s: number): this {
    return this.set(this.x - s, this.y - s, this.z - s, this.w - s);
  }

  subVectors(a: Vector4Like, b: Vector4Like): this {
    return this.set(a.x - b.x, a.y - b.y, a.z - b.z, a.w - b.w);
  }

  multiply(v: Vector4Like): this {
    return this.set(this.x * v.x, this.y * v.y, this.z * v.z, this.w * v.w);
  }

  multiplyScalar(scalar: number): this {
    return this.set(this.x * scalar, this.y * scalar, this.z * scalar, this.w * scalar);
  }

  divide(v: Vector4Like): this {
    return this.set(this.x / v.x, this.y / v.y, this.z / v.z, this.w / v.w);
  }

  divideScalar(scalar: number): this {
    return this.multiplyScalar(1 / scalar);
  }

  applyMatrix4(m: Matrix4): this {
    const { x, y, z, w } = this;
    const e = m.elements;
    return this.set(
      e[0] * x + e[4] * y + e[8] * z + e[12] * w,
      e[1] * x + e[5] * y + e[9] * z + e[13] * w,
      e[2] * x + e[6] * y + e[10] * z + e[14] * w,
      e[3] * x + e[7] * y + e[11] * z + e[15] * w,
    );
  }

  /** The axis of a turn in x, y and z, and its angle in w. The quaternion has to be one unit long. Without a turn, the axis is x. */
  setAxisAngleFromQuaternion(q: QuaternionLike): this {
    const cos = clamp(q.w, -1, 1);
    const sin = Math.sqrt(1 - cos * cos);
    const angle = 2 * Math.acos(cos);
    return sin < 0.0001 ? this.set(1, 0, 0, angle) : this.set(q.x / sin, q.y / sin, q.z / sin, angle);
  }

  /** The same for the turn in a matrix that does not stretch. The angle is never more than half a turn. */
  setAxisAngleFromRotationMatrix(m: Matrix4): this {
    const { x, y, z, w } = turn.setFromRotationMatrix(m);
    // A quaternion and its opposite are the same turn: take the one that goes the short way round.
    return this.setAxisAngleFromQuaternion(w < 0 ? turn.set(-x, -y, -z, -w) : turn);
  }

  setFromMatrixPosition(m: Matrix4): this {
    return this.fromArray(m.elements, 12);
  }

  min(v: Vector4Like): this {
    return this.set(Math.min(this.x, v.x), Math.min(this.y, v.y), Math.min(this.z, v.z), Math.min(this.w, v.w));
  }

  max(v: Vector4Like): this {
    return this.set(Math.max(this.x, v.x), Math.max(this.y, v.y), Math.max(this.z, v.z), Math.max(this.w, v.w));
  }

  clamp(min: Vector4Like, max: Vector4Like): this {
    return this.set(clamp(this.x, min.x, max.x), clamp(this.y, min.y, max.y), clamp(this.z, min.z, max.z), clamp(this.w, min.w, max.w));
  }

  clampScalar(min: number, max: number): this {
    return this.set(clamp(this.x, min, max), clamp(this.y, min, max), clamp(this.z, min, max), clamp(this.w, min, max));
  }

  /** Neither shorter nor longer than that. A vector without a length stays as it is. */
  clampLength(min: number, max: number): this {
    return this.setLength(clamp(this.length(), min, max));
  }

  floor(): this {
    return this.set(Math.floor(this.x), Math.floor(this.y), Math.floor(this.z), Math.floor(this.w));
  }

  ceil(): this {
    return this.set(Math.ceil(this.x), Math.ceil(this.y), Math.ceil(this.z), Math.ceil(this.w));
  }

  round(): this {
    return this.set(Math.round(this.x), Math.round(this.y), Math.round(this.z), Math.round(this.w));
  }

  roundToZero(): this {
    return this.set(Math.trunc(this.x), Math.trunc(this.y), Math.trunc(this.z), Math.trunc(this.w));
  }

  negate(): this {
    return this.set(-this.x, -this.y, -this.z, -this.w);
  }

  dot(v: Vector4Like): number {
    return this.x * v.x + this.y * v.y + this.z * v.z + this.w * v.w;
  }

  lengthSq(): number {
    return this.dot(this);
  }

  length(): number {
    return Math.sqrt(this.dot(this));
  }

  manhattanLength(): number {
    return Math.abs(this.x) + Math.abs(this.y) + Math.abs(this.z) + Math.abs(this.w);
  }

  normalize(): this {
    return this.divideScalar(this.length() || 1);
  }

  setLength(length: number): this {
    return this.normalize().multiplyScalar(length);
  }

  lerp(v: Vector4Like, alpha: number): this {
    return this.lerpVectors(this, v, alpha);
  }

  lerpVectors(a: Vector4Like, b: Vector4Like, alpha: number): this {
    return this.set(a.x + (b.x - a.x) * alpha, a.y + (b.y - a.y) * alpha, a.z + (b.z - a.z) * alpha, a.w + (b.w - a.w) * alpha);
  }

  equals(v: Vector4Like): boolean {
    return v.x === this.x && v.y === this.y && v.z === this.z && v.w === this.w;
  }

  fromArray(array: ArrayLike<number>, offset = 0): this {
    return this.set(array[offset]!, array[offset + 1]!, array[offset + 2]!, array[offset + 3]!);
  }

  toArray(array?: number[], offset?: number): number[];
  toArray(array?: Vector4Tuple, offset?: 0): Vector4Tuple;
  toArray(array: ArrayLike<number>, offset?: number): ArrayLike<number>;
  toArray(array: ArrayLike<number> = [], offset = 0): ArrayLike<number> {
    const to = array as number[];
    to[offset] = this.x;
    to[offset + 1] = this.y;
    to[offset + 2] = this.z;
    to[offset + 3] = this.w;
    return array;
  }

  /** For `...`, which wants the numbers one by one. */
  *[Symbol.iterator](): Generator<number, void> {
    yield* this.toArray();
  }

  fromBufferAttribute(attribute: BufferAttribute | InterleavedBufferAttribute, index: number): this {
    return this.set(attribute.getX(index), attribute.getY(index), attribute.getZ(index), attribute.getW(index));
  }

  random(): this {
    return this.set(Math.random(), Math.random(), Math.random(), Math.random());
  }
}

function axis(index: number): "x" | "y" | "z" | "w" {
  if (index === 0) return "x";
  if (index === 1) return "y";
  if (index === 2) return "z";
  if (index === 3) return "w";
  throw new RangeError(`A Vector4 has no component ${index}.`);
}

const turn = new Quaternion();

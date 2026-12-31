import type { BufferAttribute, InterleavedBufferAttribute } from "../geometry/attribute.ts";
import type { Euler } from "./euler.ts";
import { clamp } from "./mathutils.ts";
import type { Matrix4 } from "./matrix4.ts";
import { ORDERS } from "./orders.ts";
import type { Vector3Like } from "./vector3.ts";

export type QuaternionTuple = [x: number, y: number, z: number, w: number];

export interface QuaternionLike {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly w: number;
}

/** A turn in space, as four numbers that can be blended and put one after the other without a hitch. It has to be one unit long. */
export class Quaternion {
  // Only declared: fields would begin as undefined, and Chrome stays slow at writing numbers into those.
  declare private _x: number;
  declare private _y: number;
  declare private _z: number;
  declare private _w: number;
  private callback: (() => void) | null = null;
  /** The same turn as angles, if those have been changed since. */
  private leader: Euler | null = null;

  constructor(x = 0, y = 0, z = 0, w = 1) {
    this._x = x;
    this._y = y;
    this._z = z;
    this._w = w;
  }

  /** `slerp` for turns that lie in long lists, four numbers each: from the one in `src0` (0) to the one in `src1` (1). */
  static slerpFlat(
    dst: ArrayLike<number>,
    dstOffset: number,
    src0: ArrayLike<number>,
    srcOffset0: number,
    src1: ArrayLike<number>,
    srcOffset1: number,
    t: number,
  ): void {
    one.fromArray(src0, srcOffset0);
    two.fromArray(src1, srcOffset1);
    // What does not change is not rounded either.
    if (!one.equals(two)) one.slerp(two, t);
    one.toArray(dst, dstOffset);
  }

  /** The same for `multiplyQuaternions`. */
  static multiplyQuaternionsFlat<T extends ArrayLike<number>>(
    dst: T,
    dstOffset: number,
    src0: ArrayLike<number>,
    srcOffset0: number,
    src1: ArrayLike<number>,
    srcOffset1: number,
  ): T {
    one.fromArray(src0, srcOffset0).multiply(two.fromArray(src1, srcOffset1)).toArray(dst, dstOffset);
    return dst;
  }

  get isQuaternion(): true {
    return true;
  }

  get x(): number {
    if (this.leader) this.catchUp();
    return this._x;
  }
  set x(value: number) {
    if (this.leader) this.catchUp();
    this._x = value;
    this._changed();
  }

  get y(): number {
    if (this.leader) this.catchUp();
    return this._y;
  }
  set y(value: number) {
    if (this.leader) this.catchUp();
    this._y = value;
    this._changed();
  }

  get z(): number {
    if (this.leader) this.catchUp();
    return this._z;
  }
  set z(value: number) {
    if (this.leader) this.catchUp();
    this._z = value;
    this._changed();
  }

  get w(): number {
    if (this.leader) this.catchUp();
    return this._w;
  }
  set w(value: number) {
    if (this.leader) this.catchUp();
    this._w = value;
    this._changed();
  }

  /** Calls back after every change. */
  _onChange(callback: () => void): this {
    this.callback = callback;
    return this;
  }
  _changed(): void {
    if (this.callback !== null) this.callback();
  }
  /** From now on it is the same turn as `leader`, but the numbers are only worked out when somebody asks for them. */
  _follow(leader: Euler): void {
    this.leader = leader;
  }
  get _follows(): boolean {
    return this.leader !== null;
  }
  private catchUp(): void {
    this.setFromEuler(this.leader!, false);
  }

  set(x: number, y: number, z: number, w: number): this {
    this.leader = null;
    this._x = x;
    this._y = y;
    this._z = z;
    this._w = w;
    this._changed();
    return this;
  }

  clone(): this {
    return new (this.constructor as new (x: number, y: number, z: number, w: number) => this)(this.x, this.y, this.z, this.w);
  }

  copy(q: QuaternionLike): this {
    return this.set(q.x, q.y, q.z, q.w);
  }

  /** With `update = false` nobody is told, which keeps two things that follow each other from going round in circles. */
  setFromEuler(euler: Euler, update = true): this {
    const c1 = Math.cos(euler.x / 2);
    const c2 = Math.cos(euler.y / 2);
    const c3 = Math.cos(euler.z / 2);
    const s1 = Math.sin(euler.x / 2);
    const s2 = Math.sin(euler.y / 2);
    const s3 = Math.sin(euler.z / 2);
    const { j, sign } = ORDERS[euler.order];
    this.leader = null;
    this._x = s1 * c2 * c3 + (j === 0 ? -sign : sign) * c1 * s2 * s3;
    this._y = c1 * s2 * c3 + (j === 1 ? -sign : sign) * s1 * c2 * s3;
    this._z = c1 * c2 * s3 + (j === 2 ? -sign : sign) * s1 * s2 * c3;
    this._w = c1 * c2 * c3 - sign * s1 * s2 * s3;
    if (update) this._changed();
    return this;
  }

  /** A turn about an axis, which has to be one unit long. */
  setFromAxisAngle(axis: Vector3Like, angle: number): this {
    const s = Math.sin(angle / 2);
    return this.set(axis.x * s, axis.y * s, axis.z * s, Math.cos(angle / 2));
  }

  /** The turn in a matrix that does not stretch. */
  setFromRotationMatrix(m: Matrix4): this {
    const e = m.elements;
    // prettier-ignore
    const m11 = e[0], m12 = e[4], m13 = e[8],
      m21 = e[1], m22 = e[5], m23 = e[9],
      m31 = e[2], m32 = e[6], m33 = e[10];
    const trace = m11 + m22 + m33;
    // Ken Shoemake's way: begin with the largest of the four numbers, so that nothing is divided by something close to 0.
    if (trace > 0) {
      const s = 0.5 / Math.sqrt(trace + 1);
      return this.set((m32 - m23) * s, (m13 - m31) * s, (m21 - m12) * s, 0.25 / s);
    }
    if (m11 > m22 && m11 > m33) {
      const s = 2 * Math.sqrt(1 + m11 - m22 - m33);
      return this.set(0.25 * s, (m12 + m21) / s, (m13 + m31) / s, (m32 - m23) / s);
    }
    if (m22 > m33) {
      const s = 2 * Math.sqrt(1 + m22 - m11 - m33);
      return this.set((m12 + m21) / s, 0.25 * s, (m23 + m32) / s, (m13 - m31) / s);
    }
    const s = 2 * Math.sqrt(1 + m33 - m11 - m22);
    return this.set((m13 + m31) / s, (m23 + m32) / s, 0.25 * s, (m21 - m12) / s);
  }

  /** The shortest turn from one direction to another. Both have to be one unit long. */
  setFromUnitVectors(from: Vector3Like, to: Vector3Like): this {
    const w = from.x * to.x + from.y * to.y + from.z * to.z + 1;
    this.leader = null;
    if (w >= 1e-8) {
      this._x = from.y * to.z - from.z * to.y;
      this._y = from.z * to.x - from.x * to.z;
      this._z = from.x * to.y - from.y * to.x;
      this._w = w;
    } else if (Math.abs(from.x) > Math.abs(from.z)) {
      // Straight back: half a turn about any axis at right angles.
      this._x = -from.y;
      this._y = from.x;
      this._z = 0;
      this._w = 0;
    } else {
      this._x = 0;
      this._y = -from.z;
      this._z = from.y;
      this._w = 0;
    }
    return this.normalize();
  }

  angleTo(q: Quaternion): number {
    return 2 * Math.acos(Math.abs(clamp(this.dot(q), -1, 1)));
  }

  /** Turns it towards `q` by an angle in radians, but not past it. */
  rotateTowards(q: Quaternion, step: number): this {
    const angle = this.angleTo(q);
    return angle === 0 ? this : this.slerp(q, Math.min(1, step / angle));
  }

  identity(): this {
    return this.set(0, 0, 0, 1);
  }

  /** The way back. */
  invert(): this {
    return this.set(this.x * -1, this.y * -1, this.z * -1, this.w);
  }

  /** The same as `invert`, as long as it is one unit long. */
  conjugate(): this {
    return this.invert();
  }

  dot(q: QuaternionLike): number {
    return this.x * q.x + this.y * q.y + this.z * q.z + this.w * q.w;
  }

  lengthSq(): number {
    return this.dot(this);
  }

  length(): number {
    return Math.sqrt(this.lengthSq());
  }

  normalize(): this {
    const length = this.length();
    if (length === 0) return this.identity();
    const s = 1 / length;
    return this.set(this.x * s, this.y * s, this.z * s, this.w * s);
  }

  /** First `q`, then what was here. */
  multiply(q: QuaternionLike): this {
    return this.multiplyQuaternions(this, q);
  }

  /** First what was here, then `q`. */
  premultiply(q: QuaternionLike): this {
    return this.multiplyQuaternions(q, this);
  }

  multiplyQuaternions(a: QuaternionLike, b: QuaternionLike): this {
    const ax = a.x;
    const ay = a.y;
    const az = a.z;
    const aw = a.w;
    const bx = b.x;
    const by = b.y;
    const bz = b.z;
    const bw = b.w;
    return this.set(
      ax * bw + aw * bx + ay * bz - az * by,
      ay * bw + aw * by + az * bx - ax * bz,
      az * bw + aw * bz + ax * by - ay * bx,
      aw * bw - ax * bx - ay * by - az * bz,
    );
  }

  /** From here (0) to `q` (1) at an even speed, the short way round. */
  slerp(q: QuaternionLike, t: number): this {
    const cos = this.dot(q);
    const angle = Math.abs(cos);
    let mine = 1 - t;
    let yours = t;
    // So close together that a straight line will do; dividing by the sine would not.
    const close = !(angle < 0.9995);
    if (!close) {
      const theta = Math.acos(angle);
      const sin = Math.sin(theta);
      mine = Math.sin(mine * theta) / sin;
      yours = Math.sin(yours * theta) / sin;
    }
    // A quaternion and its opposite are the same turn: take the nearer of the two.
    if (cos < 0) yours = -yours;
    this.set(this.x * mine + q.x * yours, this.y * mine + q.y * yours, this.z * mine + q.z * yours, this.w * mine + q.w * yours);
    return close ? this.normalize() : this;
  }

  slerpQuaternions(a: QuaternionLike, b: QuaternionLike, t: number): this {
    return this.copy(a).slerp(b, t);
  }

  equals(q: QuaternionLike): boolean {
    return q.x === this.x && q.y === this.y && q.z === this.z && q.w === this.w;
  }

  fromArray(array: ArrayLike<number>, offset = 0): this {
    return this.set(array[offset]!, array[offset + 1]!, array[offset + 2]!, array[offset + 3]!);
  }

  toArray(array?: number[], offset?: number): number[];
  toArray(array?: QuaternionTuple, offset?: 0): QuaternionTuple;
  toArray(array: ArrayLike<number>, offset?: number): ArrayLike<number>;
  toArray(array: ArrayLike<number> = [], offset = 0): ArrayLike<number> {
    const to = array as number[];
    to[offset] = this.x;
    to[offset + 1] = this.y;
    to[offset + 2] = this.z;
    to[offset + 3] = this.w;
    return array;
  }

  /** For `JSON.stringify`. */
  toJSON(): number[] {
    return this.toArray();
  }

  /** For `...`, which wants the numbers one by one. */
  *[Symbol.iterator](): Generator<number, void> {
    yield* this.toArray();
  }

  fromBufferAttribute(attribute: BufferAttribute | InterleavedBufferAttribute, index: number): this {
    return this.set(attribute.getX(index), attribute.getY(index), attribute.getZ(index), attribute.getW(index));
  }

  /** Any turn, none more likely than another. Ken Shoemake, "Uniform Random Rotations", in Graphics Gems III. */
  random(): this {
    const a = 2 * Math.PI * Math.random();
    const b = 2 * Math.PI * Math.random();
    const share = Math.random();
    const r = Math.sqrt(1 - share);
    const s = Math.sqrt(share);
    return this.set(r * Math.sin(a), r * Math.cos(a), s * Math.sin(b), s * Math.cos(b));
  }
}

const one = new Quaternion();
const two = new Quaternion();

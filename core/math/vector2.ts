import type { BufferAttribute, InterleavedBufferAttribute } from "../geometry/attribute.ts";
import { clamp } from "./mathutils.ts";
import type { Matrix3 } from "./matrix3.ts";

export type Vector2Tuple = [x: number, y: number];

/** Anything with an x and a y. */
export interface Vector2Like {
  readonly x: number;
  readonly y: number;
}

/** Two numbers: a place in a picture, a direction, a size. What changes it also returns it, so that calls can be chained. */
export class Vector2 {
  // Only declared: fields would begin as undefined, and Chrome stays slow at writing numbers into those.
  declare x: number;
  declare y: number;

  constructor(x = 0, y = 0) {
    this.x = x;
    this.y = y;
  }

  get isVector2(): true {
    return true;
  }

  get width(): number {
    return this.x;
  }
  set width(value: number) {
    this.x = value;
  }

  get height(): number {
    return this.y;
  }
  set height(value: number) {
    this.y = value;
  }

  set(x: number, y: number): this {
    this.x = x;
    this.y = y;
    return this;
  }

  setScalar(scalar: number): this {
    return this.set(scalar, scalar);
  }

  setX(x: number): this {
    this.x = x;
    return this;
  }

  setY(y: number): this {
    this.y = y;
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
    return new (this.constructor as new (x: number, y: number) => this)(this.x, this.y);
  }

  copy(v: Vector2Like): this {
    return this.set(v.x, v.y);
  }

  add(v: Vector2Like): this {
    return this.set(this.x + v.x, this.y + v.y);
  }

  addScalar(s: number): this {
    return this.set(this.x + s, this.y + s);
  }

  addVectors(a: Vector2Like, b: Vector2Like): this {
    return this.set(a.x + b.x, a.y + b.y);
  }

  addScaledVector(v: Vector2Like, s: number): this {
    return this.set(this.x + v.x * s, this.y + v.y * s);
  }

  sub(v: Vector2Like): this {
    return this.set(this.x - v.x, this.y - v.y);
  }

  subScalar(s: number): this {
    return this.set(this.x - s, this.y - s);
  }

  subVectors(a: Vector2Like, b: Vector2Like): this {
    return this.set(a.x - b.x, a.y - b.y);
  }

  multiply(v: Vector2Like): this {
    return this.set(this.x * v.x, this.y * v.y);
  }

  multiplyScalar(scalar: number): this {
    return this.set(this.x * scalar, this.y * scalar);
  }

  divide(v: Vector2Like): this {
    return this.set(this.x / v.x, this.y / v.y);
  }

  divideScalar(scalar: number): this {
    return this.multiplyScalar(1 / scalar);
  }

  /** Treats it as a point: moved, turned and stretched. */
  applyMatrix3(m: Matrix3): this {
    const { x, y } = this;
    const e = m.elements;
    return this.set(e[0] * x + e[3] * y + e[6], e[1] * x + e[4] * y + e[7]);
  }

  min(v: Vector2Like): this {
    return this.set(Math.min(this.x, v.x), Math.min(this.y, v.y));
  }

  max(v: Vector2Like): this {
    return this.set(Math.max(this.x, v.x), Math.max(this.y, v.y));
  }

  clamp(min: Vector2Like, max: Vector2Like): this {
    return this.set(clamp(this.x, min.x, max.x), clamp(this.y, min.y, max.y));
  }

  clampScalar(min: number, max: number): this {
    return this.set(clamp(this.x, min, max), clamp(this.y, min, max));
  }

  clampLength(min: number, max: number): this {
    return this.setLength(clamp(this.length(), min, max));
  }

  floor(): this {
    return this.set(Math.floor(this.x), Math.floor(this.y));
  }

  ceil(): this {
    return this.set(Math.ceil(this.x), Math.ceil(this.y));
  }

  round(): this {
    return this.set(Math.round(this.x), Math.round(this.y));
  }

  roundToZero(): this {
    return this.set(Math.trunc(this.x), Math.trunc(this.y));
  }

  negate(): this {
    return this.set(-this.x, -this.y);
  }

  dot(v: Vector2Like): number {
    return this.x * v.x + this.y * v.y;
  }

  /** Twice the area of the triangle between the two: positive when `v` lies to the left. */
  cross(v: Vector2Like): number {
    return this.x * v.y - this.y * v.x;
  }

  lengthSq(): number {
    return this.dot(this);
  }

  length(): number {
    return Math.sqrt(this.dot(this));
  }

  /** How long the way is along the axes, as in a city with straight streets. */
  manhattanLength(): number {
    return Math.abs(this.x) + Math.abs(this.y);
  }

  /** Makes it one unit long. A vector without a length stays as it is. */
  normalize(): this {
    return this.divideScalar(this.length() || 1);
  }

  /** How far it is turned from +x to the left, from 0 up to a whole turn. */
  angle(): number {
    return Math.atan2(-this.y, -this.x) + Math.PI;
  }

  /** The angle between the two, whichever way round. */
  angleTo(v: Vector2Like): number {
    const lengths = Math.sqrt(this.lengthSq() * (v.x * v.x + v.y * v.y));
    return lengths === 0 ? Math.PI / 2 : Math.acos(clamp(this.dot(v) / lengths, -1, 1));
  }

  distanceTo(v: Vector2Like): number {
    return Math.sqrt(this.distanceToSquared(v));
  }

  distanceToSquared(v: Vector2Like): number {
    const dx = this.x - v.x;
    const dy = this.y - v.y;
    return dx * dx + dy * dy;
  }

  manhattanDistanceTo(v: Vector2Like): number {
    return Math.abs(this.x - v.x) + Math.abs(this.y - v.y);
  }

  setLength(length: number): this {
    return this.normalize().multiplyScalar(length);
  }

  /** Turns it to the left about a point. */
  rotateAround(center: Vector2Like, angle: number): this {
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    const x = this.x - center.x;
    const y = this.y - center.y;
    return this.set(x * cos - y * sin + center.x, x * sin + y * cos + center.y);
  }

  lerp(v: Vector2Like, alpha: number): this {
    return this.lerpVectors(this, v, alpha);
  }

  lerpVectors(a: Vector2Like, b: Vector2Like, alpha: number): this {
    return this.set(a.x + (b.x - a.x) * alpha, a.y + (b.y - a.y) * alpha);
  }

  equals(v: Vector2Like): boolean {
    return v.x === this.x && v.y === this.y;
  }

  fromArray(array: ArrayLike<number>, offset = 0): this {
    return this.set(array[offset]!, array[offset + 1]!);
  }

  toArray(array?: number[], offset?: number): number[];
  toArray(array?: Vector2Tuple, offset?: 0): Vector2Tuple;
  toArray(array: ArrayLike<number>, offset?: number): ArrayLike<number>;
  toArray(array: ArrayLike<number> = [], offset = 0): ArrayLike<number> {
    const to = array as number[];
    to[offset] = this.x;
    to[offset + 1] = this.y;
    return array;
  }

  /** For `...`, which wants the numbers one by one. */
  *[Symbol.iterator](): Generator<number, void> {
    yield* this.toArray();
  }

  fromBufferAttribute(attribute: BufferAttribute | InterleavedBufferAttribute, index: number): this {
    return this.set(attribute.getX(index), attribute.getY(index));
  }

  /** Each of the two from 0 up to 1. */
  random(): this {
    return this.set(Math.random(), Math.random());
  }
}

function axis(index: number): "x" | "y" {
  if (index === 0) return "x";
  if (index === 1) return "y";
  throw new RangeError(`A Vector2 has no component ${index}.`);
}

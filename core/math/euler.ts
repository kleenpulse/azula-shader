import { clamp } from "./mathutils.ts";
import { Matrix4 } from "./matrix4.ts";
import { ORDERS, type EulerOrder } from "./orders.ts";
import type { QuaternionLike } from "./quaternion.ts";
import type { Vector3Like } from "./vector3.ts";

export type { EulerOrder } from "./orders.ts";
export type EulerTuple = [x: number, y: number, z: number, order?: EulerOrder];

/** A turn in space, as three angles in radians and the order in which they are taken. Easy to write down, awkward to blend: for that see `Quaternion`. */
export class Euler {
  /** The order of all that are made from now on, unless they are given another. */
  static DEFAULT_ORDER: EulerOrder = "XYZ";

  // Only declared: fields would begin as undefined, and Chrome stays slow at writing numbers into those.
  declare private _x: number;
  declare private _y: number;
  declare private _z: number;
  declare private _order: EulerOrder;
  private callback: (() => void) | null = null;
  /** The same turn in other words, if that has been changed since. */
  private leader: QuaternionLike | null = null;

  constructor(x = 0, y = 0, z = 0, order: EulerOrder = Euler.DEFAULT_ORDER) {
    this._x = x;
    this._y = y;
    this._z = z;
    this._order = order;
  }

  get isEuler(): true {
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

  get order(): EulerOrder {
    return this._order;
  }
  set order(value: EulerOrder) {
    if (this.leader) this.catchUp();
    this._order = value;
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
  /** From now on it is the same turn as `leader`, but the angles are only worked out when somebody asks for them. */
  _follow(leader: QuaternionLike): void {
    this.leader = leader;
  }
  private catchUp(): void {
    const leader = this.leader!;
    this.leader = null;
    this.setFromQuaternion(leader, this._order, false);
  }

  set(x: number, y: number, z: number, order: EulerOrder = this._order): this {
    this.leader = null;
    this._x = x;
    this._y = y;
    this._z = z;
    this._order = order;
    this._changed();
    return this;
  }

  clone(): this {
    return new (this.constructor as new (x: number, y: number, z: number, order: EulerOrder) => this)(this.x, this.y, this.z, this._order);
  }

  /** Also takes one that has been through a file. */
  copy(euler: Euler | ReturnType<Euler["toJSON"]>): this {
    return "x" in euler ? this.set(euler.x, euler.y, euler.z, euler._order) : this.set(euler._x, euler._y, euler._z, euler._order);
  }

  setFromVector3(v: Vector3Like, order?: EulerOrder): this {
    return this.set(v.x, v.y, v.z, order);
  }

  /** The same turn, taken in another order. How many times it went round is lost. */
  reorder(newOrder: EulerOrder): this {
    return this.setFromRotationMatrix(matrix.makeRotationFromEuler(this), newOrder);
  }

  /** The angles in a matrix that does not stretch. With `update = false` nobody is told of the change. */
  setFromRotationMatrix(m: Matrix4, order: EulerOrder = this._order, update = true): this {
    const e = m.elements;
    const { i, j, k, sign } = ORDERS[order];
    // The number in row r and column c is e[c * 4 + r].
    const sin = e[k * 4 + i]!;
    angles[j] = Math.asin(sign * clamp(sin, -1, 1));
    if (Math.abs(sin) < 0.9999999) {
      angles[i] = Math.atan2(-sign * e[k * 4 + j]!, e[k * 4 + k]!);
      angles[k] = Math.atan2(-sign * e[j * 4 + i]!, e[i * 4 + i]!);
    } else {
      // Turned so far about the second axis that the other two do the same thing: the first one does it all.
      angles[i] = Math.atan2(sign * e[j * 4 + k]!, e[j * 4 + j]!);
      angles[k] = 0;
    }
    this.leader = null;
    this._x = angles[0]!;
    this._y = angles[1]!;
    this._z = angles[2]!;
    this._order = order;
    if (update) this._changed();
    return this;
  }

  setFromQuaternion(q: QuaternionLike, order?: EulerOrder, update?: boolean): this {
    return this.setFromRotationMatrix(matrix.makeRotationFromQuaternion(q), order, update);
  }

  equals(euler: Euler): boolean {
    return euler.x === this.x && euler.y === this.y && euler.z === this.z && euler._order === this._order;
  }

  fromArray(array: Readonly<EulerTuple>): this {
    return this.set(array[0], array[1], array[2], array[3]);
  }

  toArray(array: Partial<EulerTuple> = [], offset = 0): EulerTuple {
    const to = array as (number | EulerOrder)[];
    to[offset] = this.x;
    to[offset + 1] = this.y;
    to[offset + 2] = this.z;
    to[offset + 3] = this._order;
    return array as EulerTuple;
  }

  /** For `JSON.stringify`. */
  toJSON() {
    return { isEuler: true, _x: this.x, _y: this.y, _z: this.z, _order: this._order };
  }

  /** For `...`, which wants the numbers and the order one by one. */
  *[Symbol.iterator](): Generator<number | EulerOrder, void> {
    yield* this.toArray() as Iterable<number | EulerOrder>;
  }
}

const angles = [0, 0, 0];
const matrix = new Matrix4();

import { FloatType, StaticDrawUsage, type IntType, type Usage } from "../constants.ts";
import { EventDispatcher } from "../events.ts";
import { generateUUID } from "../math/mathutils.ts";
import type { Matrix3 } from "../math/matrix3.ts";
import type { Matrix4 } from "../math/matrix4.ts";
import { Vector2 } from "../math/vector2.ts";
import { Vector3 } from "../math/vector3.ts";
import { NAME } from "../name.ts";
import type { Plain } from "../stock.ts";
import { writeAttribute, writeBuffer } from "./json.ts";
import { nothing } from "./twins.ts";

export type TypedArray = Int8Array | Uint8Array | Uint8ClampedArray | Int16Array | Uint16Array | Int32Array | Uint32Array | Float32Array | Float64Array;

/** A stretch of an array that has to go to the graphics card again, counted in numbers, not in items. */
export interface UpdateRange {
  start: number;
  count: number;
}

/** The whole number that stands for 1 in a normalized array. Arrays of fractions are not in here: they hold the value itself. */
const ONE = new Map<unknown, number>([
  [Int8Array, 127],
  [Uint8Array, 255],
  [Uint8ClampedArray, 255],
  [Int16Array, 32767],
  [Uint16Array, 65535],
  [Int32Array, 2147483647],
  [Uint32Array, 4294967295],
]);

/** Reading and writing one item at a time, wherever in the array it begins. */
abstract class Items extends EventDispatcher {
  name = "";
  itemSize: number;
  /** Whether whole numbers stand for fractions: 255 in a `Uint8Array` is then 1, and −127 in an `Int8Array` is −1. */
  normalized: boolean;
  protected one: number | undefined;

  constructor(array: TypedArray, itemSize: number, normalized: boolean) {
    super();
    this.itemSize = itemSize;
    this.normalized = normalized;
    this.one = ONE.get(array.constructor);
  }

  abstract readonly array: TypedArray;
  abstract readonly count: number;
  /** Where in the array an item begins. */
  protected abstract at(index: number): number;

  getComponent(index: number, component: number): number {
    const value = this.array[this.at(index) + component]!;
    return this.normalized && this.one ? Math.max(value / this.one, -1) : value;
  }
  setComponent(index: number, component: number, value: number): this {
    this.array[this.at(index) + component] = this.normalized && this.one ? Math.round(value * this.one) : value;
    return this;
  }

  getX(index: number): number {
    return this.getComponent(index, 0);
  }
  getY(index: number): number {
    return this.getComponent(index, 1);
  }
  getZ(index: number): number {
    return this.getComponent(index, 2);
  }
  getW(index: number): number {
    return this.getComponent(index, 3);
  }
  setX(index: number, x: number): this {
    return this.setComponent(index, 0, x);
  }
  setY(index: number, y: number): this {
    return this.setComponent(index, 1, y);
  }
  setZ(index: number, z: number): this {
    return this.setComponent(index, 2, z);
  }
  setW(index: number, w: number): this {
    return this.setComponent(index, 3, w);
  }
  setXY(index: number, x: number, y: number): this {
    return this.setX(index, x).setY(index, y);
  }
  setXYZ(index: number, x: number, y: number, z: number): this {
    return this.setX(index, x).setY(index, y).setZ(index, z);
  }
  setXYZW(index: number, x: number, y: number, z: number, w: number): this {
    return this.setXYZ(index, x, y, z).setW(index, w);
  }

  applyMatrix4(m: Matrix4): this {
    return this.change((v) => v.applyMatrix4(m));
  }
  /** For normals: `m` comes from `Matrix3.getNormalMatrix`, and they are one unit long again afterwards. */
  applyNormalMatrix(m: Matrix3): this {
    return this.change((v) => v.applyNormalMatrix(m));
  }
  /** For directions: they turn with the matrix but do not move, and are one unit long afterwards. */
  transformDirection(m: Matrix4): this {
    return this.change((v) => v.transformDirection(m));
  }

  protected change(how: (v: Vector3) => void): this {
    const v = new Vector3();
    for (let i = 0; i < this.count; i++) {
      how(v.set(this.getX(i), this.getY(i), this.getZ(i)));
      this.setXYZ(i, v.x, v.y, v.z);
    }
    return this;
  }
}

function renew(numbers: BufferAttribute | InterleavedBuffer): void {
  numbers.version++;
  if (numbers._told === null) return;
  numbers._told();
  numbers._told = null;
}

/** One value for every point (or instance) of a geometry: `itemSize` numbers in a row for each of them. */
export class BufferAttribute extends Items {
  readonly isBufferAttribute = true;
  array: TypedArray;
  count: number;
  usage: Usage = StaticDrawUsage;
  updateRanges: UpdateRange[] = [];
  /** `IntType` hands whole numbers to an `int` of the shader instead of turning them into fractions. */
  gpuType: typeof FloatType | typeof IntType = FloatType;
  version = 0;
  onUploadCallback: () => void = nothing;
  /** Whoever has to hear when the numbers change. They ask once, and are told once. */
  _told: (() => void) | null = null;

  constructor(array: TypedArray, itemSize: number, normalized = false) {
    if (Array.isArray(array)) throw new TypeError(`${NAME}: a BufferAttribute needs a typed array, such as a Float32Array.`);
    super(array, itemSize, normalized);
    this.array = array;
    this.count = array.length / itemSize;
  }

  protected at(index: number): number {
    return index * this.itemSize;
  }

  /** Say so after writing into the array: it goes to the graphics card again before the next picture. */
  set needsUpdate(yes: boolean) {
    if (yes) renew(this);
  }

  /** `DynamicDrawUsage` for what changes in every picture. Only counts before the first drawing. */
  setUsage(usage: Usage): this {
    this.usage = usage;
    return this;
  }

  /** Only these numbers go to the graphics card with the next `needsUpdate`, not the whole array. */
  addUpdateRange(start: number, count: number): void {
    this.updateRanges.push({ start, count });
  }
  clearUpdateRanges(): void {
    this.updateRanges.length = 0;
  }

  /** Called whenever the array has gone to the graphics card. */
  onUpload(callback: () => void): this {
    this.onUploadCallback = callback;
    return this;
  }
  /** Says that nobody needs it any more. */
  dispose(): void {
    this.dispatchEvent({ type: "dispose" });
  }

  /** Writes numbers as they are, also into a normalized array. */
  set(values: ArrayLike<number>, offset = 0): this {
    this.array.set(values, offset);
    return this;
  }
  copyArray(values: ArrayLike<number>): this {
    return this.set(values);
  }
  copyAt(index: number, from: BufferAttribute, fromIndex: number): this {
    for (let i = 0; i < this.itemSize; i++) this.array[this.at(index) + i] = from.array[from.at(fromIndex) + i]!;
    return this;
  }

  applyMatrix3(m: Matrix3): this {
    if (this.itemSize === 3) return this.change((v) => v.applyMatrix3(m));
    if (this.itemSize === 2) {
      const v = new Vector2();
      for (let i = 0; i < this.count; i++) {
        v.set(this.getX(i), this.getY(i)).applyMatrix3(m);
        this.setXY(i, v.x, v.y);
      }
    }
    return this;
  }

  clone(): this {
    // Empty at first, because `copy` brings the array.
    return new (this.constructor as new (array: TypedArray, itemSize: number) => this)(this.array.subarray(0, 0), this.itemSize).copy(this);
  }

  copy(from: BufferAttribute): this {
    this.name = from.name;
    this.array = from.array.slice();
    this.itemSize = from.itemSize;
    this.count = from.count;
    this.normalized = from.normalized;
    this.one = from.one;
    this.usage = from.usage;
    this.gpuType = from.gpuType;
    return this;
  }

  /** As plain data, for a file. */
  toJSON(_data?: unknown): Plain {
    return writeAttribute(this);
  }
}

/** One value for every instance, or for every `meshPerAttribute` instances in a row. */
export class InstancedBufferAttribute extends BufferAttribute {
  readonly isInstancedBufferAttribute = true;
  meshPerAttribute: number;

  constructor(array: TypedArray, itemSize: number, normalized?: boolean, meshPerAttribute = 1) {
    super(array, itemSize, normalized);
    this.meshPerAttribute = meshPerAttribute;
  }

  override copy(from: BufferAttribute): this {
    if (from instanceof InstancedBufferAttribute) this.meshPerAttribute = from.meshPerAttribute;
    return super.copy(from);
  }
}

/** Several attributes in one array: `stride` numbers in a row belong to one point. */
export class InterleavedBuffer {
  readonly isInterleavedBuffer = true;
  array: TypedArray;
  stride: number;
  count: number;
  usage: Usage = StaticDrawUsage;
  updateRanges: UpdateRange[] = [];
  version = 0;
  onUploadCallback: () => void = nothing;
  _told: (() => void) | null = null;
  /** A name that nothing else has. */
  uuid = generateUUID();

  constructor(array: TypedArray, stride: number) {
    this.array = array;
    this.stride = stride;
    this.count = array.length / stride;
  }

  /** Leaves its numbers in the `data` of a geometry, because others may use the same ones. */
  toJSON(data: Plain): Plain {
    return writeBuffer(this, data);
  }

  set needsUpdate(yes: boolean) {
    if (yes) renew(this);
  }
  setUsage(usage: Usage): this {
    this.usage = usage;
    return this;
  }
  addUpdateRange(start: number, count: number): void {
    this.updateRanges.push({ start, count });
  }
  clearUpdateRanges(): void {
    this.updateRanges.length = 0;
  }
  onUpload(callback: () => void): this {
    this.onUploadCallback = callback;
    return this;
  }

  set(values: ArrayLike<number>, offset = 0): this {
    this.array.set(values, offset);
    return this;
  }
  copyAt(index: number, from: InterleavedBuffer, fromIndex: number): this {
    for (let i = 0; i < this.stride; i++) this.array[index * this.stride + i] = from.array[fromIndex * from.stride + i]!;
    return this;
  }

  clone(): this {
    return new (this.constructor as new (array: TypedArray, stride: number) => this)(this.array.subarray(0, 0), this.stride).copy(this);
  }
  copy(from: InterleavedBuffer): this {
    this.array = from.array.slice();
    this.stride = from.stride;
    this.count = from.count;
    this.usage = from.usage;
    return this;
  }
}

export class InstancedInterleavedBuffer extends InterleavedBuffer {
  readonly isInstancedInterleavedBuffer = true;
  meshPerAttribute: number;

  constructor(array: TypedArray, stride: number, meshPerAttribute = 1) {
    super(array, stride);
    this.meshPerAttribute = meshPerAttribute;
  }

  override copy(from: InterleavedBuffer): this {
    if (from instanceof InstancedInterleavedBuffer) this.meshPerAttribute = from.meshPerAttribute;
    return super.copy(from);
  }
}

/** One of the attributes in an `InterleavedBuffer`: `itemSize` numbers, `offset` numbers after the beginning of each point. */
export class InterleavedBufferAttribute extends Items {
  readonly isInterleavedBufferAttribute = true;
  data: InterleavedBuffer;
  offset: number;

  constructor(data: InterleavedBuffer, itemSize: number, offset: number, normalized = false) {
    super(data.array, itemSize, normalized);
    this.data = data;
    this.offset = offset;
  }

  get array(): TypedArray {
    return this.data.array;
  }
  get count(): number {
    return this.data.count;
  }
  set needsUpdate(yes: boolean) {
    this.data.needsUpdate = yes;
  }

  protected at(index: number): number {
    return index * this.data.stride + this.offset;
  }

  /** Given the `data` of a geometry, it leaves its buffer there. Without it, it is written as an attribute that is not interleaved. */
  toJSON(data?: Plain): Plain {
    return writeAttribute(this, data);
  }

  /**
   * An attribute with an array of its own. Given a map, the copy stays interleaved instead: the map remembers which buffer
   * has been copied to which, so that attributes which shared a buffer still share one afterwards.
   */
  clone(): BufferAttribute;
  clone(copies: Map<InterleavedBuffer, InterleavedBuffer>): InterleavedBufferAttribute;
  clone(copies?: Map<InterleavedBuffer, InterleavedBuffer>): BufferAttribute | InterleavedBufferAttribute {
    if (copies) {
      const data = copies.get(this.data) ?? this.data.clone();
      copies.set(this.data, data);
      return new InterleavedBufferAttribute(data, this.itemSize, this.offset, this.normalized);
    }
    const array = new (this.array.constructor as new (length: number) => TypedArray)(this.count * this.itemSize);
    for (let i = 0; i < this.count; i++) for (let j = 0; j < this.itemSize; j++) array[i * this.itemSize + j] = this.array[this.at(i) + j]!;
    return new BufferAttribute(array, this.itemSize, this.normalized);
  }
}

type Numbers = Iterable<number> | ArrayLike<number> | ArrayBuffer | number;

/** An attribute that puts numbers of any origin into an array of one kind. */
const kind = (Kind: new (from: ArrayLike<number>) => TypedArray): new (array: Numbers, itemSize: number, normalized?: boolean) => BufferAttribute =>
  class extends BufferAttribute {
    constructor(array: Numbers, itemSize: number, normalized?: boolean) {
      super(new Kind(array as ArrayLike<number>), itemSize, normalized);
    }
  };

export class Int8BufferAttribute extends kind(Int8Array) {}
export class Uint8BufferAttribute extends kind(Uint8Array) {}
export class Uint8ClampedBufferAttribute extends kind(Uint8ClampedArray) {}
export class Int16BufferAttribute extends kind(Int16Array) {}
export class Uint16BufferAttribute extends kind(Uint16Array) {}
export class Int32BufferAttribute extends kind(Int32Array) {}
export class Uint32BufferAttribute extends kind(Uint32Array) {}
export class Float32BufferAttribute extends kind(Float32Array) {}

/** Where the browser has no array of 16-bit fractions yet, those of 32 bits do the same in twice the room. */
const Halves = ((globalThis as { Float16Array?: unknown }).Float16Array ?? Float32Array) as Float32ArrayConstructor;
export class Float16BufferAttribute extends kind(Halves) {
  readonly isFloat16BufferAttribute = true;
}

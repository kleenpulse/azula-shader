/** What a geometry knows about its points: arrays of numbers, read and written item by item. */
import { expect, test } from "bun:test";
import { DynamicDrawUsage, FloatType, IntType, StaticDrawUsage } from "../core/constants.ts";
import {
  BufferAttribute,
  Float16BufferAttribute,
  Float32BufferAttribute,
  InstancedBufferAttribute,
  InstancedInterleavedBuffer,
  Int16BufferAttribute,
  Int32BufferAttribute,
  Int8BufferAttribute,
  InterleavedBuffer,
  InterleavedBufferAttribute,
  Uint16BufferAttribute,
  Uint32BufferAttribute,
  Uint8BufferAttribute,
  Uint8ClampedBufferAttribute,
} from "../core/geometry/index.ts";
import { Matrix3 } from "../core/math/matrix3.ts";
import { Matrix4 } from "../core/math/matrix4.ts";
import { Vector3 } from "../core/math/vector3.ts";

const near = (numbers: readonly number[], digits = 6) => numbers.map((n) => expect.closeTo(n, digits));

test("an attribute counts its items and hands out their numbers", () => {
  const color = new BufferAttribute(new Float32Array([1, 2, 3, 4, 5, 6, 7, 8]), 4);
  expect([color.count, color.itemSize, color.normalized, color.version]).toEqual([2, 4, false, 0]);
  expect([color.usage, color.gpuType]).toEqual([StaticDrawUsage, FloatType]);
  expect([color.getX(1), color.getY(1), color.getZ(1), color.getW(1), color.getComponent(0, 2)]).toEqual([5, 6, 7, 8, 3]);
  color.setX(0, 10).setY(0, 20).setZ(0, 30).setW(0, 40).setComponent(1, 3, 80);
  expect([...color.array]).toEqual([10, 20, 30, 40, 5, 6, 7, 80]);
  color.setXY(0, -1, -2).setXYZ(1, 50, 60, 70);
  expect([...color.array]).toEqual([-1, -2, 30, 40, 50, 60, 70, 80]);
  color.setXYZW(0, 0, 0, 0, 1);
  expect([...color.array]).toEqual([0, 0, 0, 1, 50, 60, 70, 80]);
  expect(() => new BufferAttribute([1, 2, 3] as unknown as Float32Array, 3)).toThrow(TypeError);
});

const kinds = [
  [Int8BufferAttribute, Int8Array],
  [Uint8BufferAttribute, Uint8Array],
  [Uint8ClampedBufferAttribute, Uint8ClampedArray],
  [Int16BufferAttribute, Int16Array],
  [Uint16BufferAttribute, Uint16Array],
  [Int32BufferAttribute, Int32Array],
  [Uint32BufferAttribute, Uint32Array],
  [Float32BufferAttribute, Float32Array],
] as const;
for (const [Kind, List] of kinds)
  test(`a ${Kind.name} makes its own array`, () => {
    const attribute = new Kind([1, 2, 3, 4], 2, true);
    expect(attribute.array).toEqual(new List([1, 2, 3, 4]));
    expect([attribute.count, attribute.normalized]).toEqual([2, true]);
    expect(new Kind(3, 1).array).toEqual(new List(3));
    const given = new List([5, 6]);
    expect(new Kind(given, 1).array).toEqual(given);
    expect(new Kind(given, 1).array).not.toBe(given);
    expect(attribute.clone()).toBeInstanceOf(Kind);
  });

test("fractions of 16 bits need an array that not every browser has", () => {
  const { array, itemSize } = new Float16BufferAttribute([0.5, 1, 2], 3);
  expect(array.constructor.name).toBe("Float16Array" in globalThis ? "Float16Array" : "Float32Array");
  expect([[...array], itemSize]).toEqual([[0.5, 1, 2], 3]);
});

/** What is stored for −1, 0, 0.5 and 1, and what comes back. */
const fractions = [
  [Int8BufferAttribute, [-127, 0, 64, 127], 127],
  [Uint8BufferAttribute, [1, 0, 128, 255], 255],
  [Uint8ClampedBufferAttribute, [0, 0, 128, 255], 255],
  [Int16BufferAttribute, [-32767, 0, 16384, 32767], 32767],
  [Uint16BufferAttribute, [1, 0, 32768, 65535], 65535],
  [Int32BufferAttribute, [-2147483647, 0, 1073741824, 2147483647], 2147483647],
  [Uint32BufferAttribute, [1, 0, 2147483648, 4294967295], 4294967295],
  [Float32BufferAttribute, [-1, 0, 0.5, 1], 1],
] as const;
for (const [Kind, stored, one] of fractions)
  test(`a normalized ${Kind.name} holds fractions`, () => {
    const attribute = new Kind(4, 4, true).setXYZW(0, -1, 0, 0.5, 1);
    expect([...attribute.array]).toEqual([...stored]);
    expect([attribute.getX(0), attribute.getY(0), attribute.getZ(0), attribute.getW(0)]).toEqual(
      near(
        stored.map((n) => n / one),
        12,
      ),
    );
    // The array itself is written as it is.
    attribute.set([1, 1], 2);
    expect(attribute.getW(0)).toBeCloseTo(1 / one, 12);
  });

test("the smallest number of a signed kind is −1 like the one above it", () => {
  expect(new Int8BufferAttribute([-128, -127], 2, true).getX(0)).toBe(-1);
  expect(new Int16BufferAttribute([-32768, -32767], 2, true).getX(0)).toBe(-1);
});

test("the graphics card is told what to fetch", () => {
  for (const attribute of [new BufferAttribute(new Float32Array(9), 3), new InterleavedBuffer(new Float32Array(9), 3)]) {
    expect(attribute.setUsage(DynamicDrawUsage)).toBe(attribute);
    expect(attribute.usage).toBe(DynamicDrawUsage);
    attribute.needsUpdate = true;
    attribute.needsUpdate = true;
    attribute.needsUpdate = false;
    expect(attribute.version).toBe(2);
    attribute.addUpdateRange(3, 3);
    attribute.addUpdateRange(0, 1);
    expect(attribute.updateRanges).toEqual([
      { start: 3, count: 3 },
      { start: 0, count: 1 },
    ]);
    attribute.clearUpdateRanges();
    expect(attribute.updateRanges).toEqual([]);
    let times = 0;
    expect(attribute.onUpload(() => times++)).toBe(attribute);
    attribute.onUploadCallback();
    expect(times).toBe(1);
  }
});

test("numbers are copied in one go", () => {
  const from = new BufferAttribute(new Float32Array([1, 2, 3, 4, 5, 6]), 3);
  const to = new BufferAttribute(new Float32Array(6), 3).copyAt(1, from, 0);
  expect([...to.array]).toEqual([0, 0, 0, 1, 2, 3]);
  expect([...to.copyArray([9, 8, 7]).array]).toEqual([9, 8, 7, 1, 2, 3]);
  expect([...to.set([5, 5], 4).array]).toEqual([9, 8, 7, 1, 5, 5]);
});

test("a copy has everything but the state on the graphics card", () => {
  const attribute = new InstancedBufferAttribute(new Uint8Array([1, 2, 3, 4]), 2, true, 3).setUsage(DynamicDrawUsage);
  attribute.name = "seeds";
  attribute.gpuType = IntType;
  attribute.needsUpdate = true;
  attribute.addUpdateRange(0, 1);
  const copy = attribute.clone();
  expect(copy).toBeInstanceOf(InstancedBufferAttribute);
  expect([copy.name, copy.itemSize, copy.count, copy.normalized, copy.usage, copy.gpuType]).toEqual(["seeds", 2, 2, true, DynamicDrawUsage, IntType]);
  expect([copy.meshPerAttribute, copy.version, copy.updateRanges]).toEqual([3, 0, []]);
  expect(copy.getX(1)).toBeCloseTo(3 / 255, 12);
  copy.setX(0, 1);
  expect(attribute.array[0]).toBe(1);

  // `copy` takes over the kind of array as well.
  const other = new BufferAttribute(new Float32Array(9), 3).copy(attribute);
  expect([other.array, other.count, other.getX(0)]).toEqual([new Uint8Array([1, 2, 3, 4]), 2, expect.closeTo(1 / 255, 12)]);
});

test("points, normals and directions follow a matrix each in its way", () => {
  const list = () => new BufferAttribute(new Float32Array([1, 0, 0, 0, 3, 4]), 3);
  const matrix = new Matrix4().makeScale(2, 1, 1).setPosition(5, 0, 0);
  expect([...list().applyMatrix4(matrix).array]).toEqual([7, 0, 0, 5, 3, 4]);
  expect([...list().transformDirection(matrix).array]).toEqual(near([1, 0, 0, 0, 0.6, 0.8]));
  const tilted = new BufferAttribute(new Float32Array([1, 1, 0]), 3).applyNormalMatrix(new Matrix3().getNormalMatrix(matrix));
  expect([...tilted.array]).toEqual(near([1 / Math.sqrt(5), 2 / Math.sqrt(5), 0]));
  const swap = new Matrix3().set(0, 1, 0, 1, 0, 0, 0, 0, 1);
  expect([...list().applyMatrix3(swap).array]).toEqual([0, 1, 0, 3, 0, 4]);
  // Two numbers are a place in the plane, which such a matrix can also move.
  expect([...new BufferAttribute(new Float32Array([1, 2]), 2).applyMatrix3(new Matrix3().set(1, 0, 10, 0, 1, 20, 0, 0, 1)).array]).toEqual([11, 22]);
  expect([...new Int8BufferAttribute([127, 0, 0], 3, true).applyMatrix4(new Matrix4().makeRotationZ(Math.PI / 2)).array]).toEqual([0, 127, 0]);
});

const shared = () => {
  const data = new InterleavedBuffer(new Float32Array([1, 2, 3, 10, 20, 4, 5, 6, 30, 40]), 5);
  return { data, position: new InterleavedBufferAttribute(data, 3, 0), uv: new InterleavedBufferAttribute(data, 2, 3) };
};

test("attributes can lie in one array, item by item", () => {
  const { data, position, uv } = shared();
  expect([data.count, position.count, uv.count]).toEqual([2, 2, 2]);
  expect([position.getX(1), position.getY(1), position.getZ(1), uv.getX(1), uv.getY(1)]).toEqual([4, 5, 6, 30, 40]);
  uv.setXY(0, 11, 22);
  position.applyMatrix4(new Matrix4().makeTranslation(1, 1, 1));
  expect([...data.array]).toEqual([2, 3, 4, 11, 22, 5, 6, 7, 30, 40]);
  expect(new Vector3().fromBufferAttribute(position, 1).toArray()).toEqual([5, 6, 7]);
  uv.needsUpdate = true;
  expect(data.version).toBe(1);
  data.copyAt(0, data, 1);
  expect([...data.array.slice(0, 5)]).toEqual([5, 6, 7, 30, 40]);
  expect(new InterleavedBufferAttribute(new InterleavedBuffer(new Uint8Array([0, 255]), 2), 1, 1, true).getX(0)).toBe(1);
});

test("a copy of an interleaved attribute has an array of its own, or shares one with its siblings", () => {
  const { data, position, uv } = shared();
  const alone = uv.clone();
  expect(alone).toBeInstanceOf(BufferAttribute);
  expect([[...alone.array], alone.itemSize, alone.count]).toEqual([[10, 20, 30, 40], 2, 2]);

  const copies = new Map<InterleavedBuffer, InterleavedBuffer>();
  const [first, second] = [position.clone(copies), uv.clone(copies)];
  expect(first.data).toBe(second.data);
  expect(first.data).not.toBe(data);
  expect([...second.data.array]).toEqual([...data.array]);
  expect([second.offset, second.getX(1)]).toEqual([3, 30]);
});

test("a buffer for instances says how many of them share a value", () => {
  const data = new InstancedInterleavedBuffer(new Float32Array(8), 4, 2).setUsage(DynamicDrawUsage);
  const copy = data.clone();
  expect(copy).toBeInstanceOf(InstancedInterleavedBuffer);
  expect([copy.meshPerAttribute, copy.stride, copy.count, copy.usage]).toEqual([2, 4, 2, DynamicDrawUsage]);
  expect(copy.array).not.toBe(data.array);
  expect(new InstancedBufferAttribute(new Float32Array(3), 3).meshPerAttribute).toBe(1);
});

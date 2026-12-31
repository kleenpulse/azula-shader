/** Helpers for single numbers, and half floats. Longer numbers in these tests were worked out with three.js r188. */
import { expect, spyOn, test } from "bun:test";
import { fromHalfFloat, toHalfFloat } from "../core/math/datautils.ts";
import * as numbers from "../core/math/mathutils.ts";

const { clamp, damp, euclideanModulo, inverseLerp, lerp, mapLinear, pingpong, smootherstep, smoothstep } = numbers;

test("from one span to another", () => {
  expect([clamp(-3, -1, 2), clamp(0.5, -1, 2), clamp(7, -1, 2)]).toEqual([-1, 0.5, 2]);
  expect([lerp(2, 6, 0), lerp(2, 6, 0.25), lerp(2, 6, 1)]).toEqual([2, 3, 6]);
  expect([inverseLerp(2, 6, 3), inverseLerp(4, 4, 9)]).toEqual([0.25, 0]);
  expect(mapLinear(3, 1, 5, 10, 30)).toBe(20);
  expect([euclideanModulo(7, 5), euclideanModulo(-1, 5)]).toEqual([2, 4]);
  expect([pingpong(0.25), pingpong(1.25), pingpong(-0.25), pingpong(5, 2)]).toEqual([0.25, 0.75, 0.25, 1]);
  expect([smoothstep(1, 2, 4), smoothstep(2.5, 2, 4), smoothstep(5, 2, 4)]).toEqual([0, 0.15625, 1]);
  expect([smootherstep(1, 2, 4), smootherstep(2.5, 2, 4), smootherstep(5, 2, 4)]).toEqual([0, 0.103515625, 1]);
  expect(numbers.radToDeg(numbers.degToRad(30))).toBeCloseTo(30, 12);
});

test("damp comes to the same place at any frame rate", () => {
  expect(damp(1, 5, 2, 0.1)).toBeCloseTo(1.72507698769, 9);
  let x = 1;
  for (let i = 0; i < 10; i++) x = damp(x, 5, 2, 0.01);
  expect(x).toBeCloseTo(1.72507698769, 9);
});

test("a row of random numbers that can be had again", () => {
  const row = [0.6011037519201636, 0.44829055899754167, 0.8524657934904099];
  expect([numbers.seededRandom(42), numbers.seededRandom(), numbers.seededRandom()]).toEqual(row);
  expect(numbers.seededRandom(42)).toBe(row[0]!);
});

test("random numbers keep to their span", () => {
  const seen = new Set<number>();
  for (let i = 0; i < 400; i++) {
    seen.add(numbers.randInt(-1, 2));
    expect(numbers.randFloat(3, 4)).toBeWithin(3, 4);
    expect(Math.abs(numbers.randFloatSpread(2))).toBeLessThanOrEqual(1);
  }
  expect([...seen].sort((a, b) => a - b)).toEqual([-1, 0, 1, 2]);
  const names = Array.from({ length: 400 }, numbers.generateUUID);
  expect(new Set(names).size).toBe(400);
  for (const name of names) expect(name).toMatch(/^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/);
});

test("powers of two", () => {
  expect([1, 2, 1024, 2 ** 30].every(numbers.isPowerOfTwo)).toBeTrue();
  expect([0, -2, 3, 0.5, 1023, NaN].some(numbers.isPowerOfTwo)).toBeFalse();
  expect([5, 8, 1000].map(numbers.ceilPowerOfTwo)).toEqual([8, 8, 1024]);
  expect([5, 8, 1000].map(numbers.floorPowerOfTwo)).toEqual([4, 8, 512]);
});

test("whole numbers that stand for fractions", () => {
  const { denormalize, normalize } = numbers;
  const kinds = [
    [new Uint8Array(), 255],
    [new Uint8ClampedArray(), 255],
    [new Uint16Array(), 65535],
    [new Uint32Array(), 4294967295],
    [new Int8Array(), 127],
    [new Int16Array(), 32767],
    [new Int32Array(), 2147483647],
  ] as const;
  for (const [array, one] of kinds) {
    expect(normalize(1, array)).toBe(one);
    expect(denormalize(one, array)).toBe(1);
  }
  // There is one more step below 0 than above, and it is not less than −1.
  expect(denormalize(-128, new Int8Array())).toBe(-1);
  expect(denormalize(0.3, new Float32Array())).toBe(0.3);
  expect(normalize(0.3, new Float32Array())).toBe(0.3);
});

test("half floats", () => {
  const halves = [1, -2, 0.1, 65504, 6.103515625e-5, 5.96e-8, 1e-9, 1 / 3, -0.0001];
  expect(halves.map(toHalfFloat)).toEqual([15360, 49152, 11878, 31743, 1024, 0, 0, 13653, 34445]);
  expect([0x3c00, 0xc000, 0x2e66, 0x7bff, 0x0001, 0x7c00, 0xfc00, 0x8000].map(fromHalfFloat)).toEqual([
    1,
    -2,
    0.0999755859375,
    65504,
    2 ** -24,
    Infinity,
    -Infinity,
    -0,
  ]);
  expect(fromHalfFloat(toHalfFloat(NaN))).toBeNaN();
  // Every number that a half float can hold comes back as it was.
  for (let h = 0; h < 0x10000; h++) if ((h & 0x7c00) !== 0x7c00 && toHalfFloat(fromHalfFloat(h)) !== h) expect(h).toBeNull();

  const said = spyOn(console, "warn").mockImplementation(() => {});
  expect([toHalfFloat(70000), toHalfFloat(-Infinity)]).toEqual([0x7bff, 0xfbff]);
  expect(said).toHaveBeenCalledTimes(2);
  said.mockRestore();
});

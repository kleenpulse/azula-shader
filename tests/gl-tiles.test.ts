/** How room on the map of shadows is given out, who stands near a lamp, and how it finds out that something around it has changed. */
import { describe, expect, test } from "bun:test";
import { Neighbours } from "../core/gl/neighbours.ts";
import { codeOf, Squares } from "../core/gl/squares.ts";
import { Stirs } from "../core/gl/stirs.ts";
import { Object3D, PointLight, PointLightShadow, Vector3 } from "../index.ts";
import { dice } from "./gpu/alike.ts";

/** Where a square is, from the number that the shaders get. */
const read = (code: number) => {
  const side = 128 >> (code >> 14);
  return { x: (code & 127) * side, y: ((code >> 7) & 127) * side, side };
};

describe("neighbours", () => {
  test("whoever is near a point is found, once, and hardly anybody else is", () => {
    const roll = dice(8);
    const neighbours = new Neighbours();
    let asked = 0;
    let met = 0;
    let right = 0;
    for (const [count, wide] of [
      [60, 20],
      [2000, 120],
      [700, 8],
      [300, 1e5],
    ] as const) {
      const balls = new Float64Array(count * 4);
      for (let i = 0; i < count; i++)
        balls.set([(roll() - 0.5) * wide, (roll() - 0.5) * wide * 0.1, (roll() - 0.5) * wide, -(roll() < 0.02 ? 30 : roll())], i * 4);
      neighbours.sort(balls, count, 6);
      for (let k = 0; k < 200; k++) {
        const [x, y, z, reach] = [(roll() - 0.5) * wide, (roll() - 0.5) * 9, (roll() - 0.5) * wide, 1 + roll() * 5];
        const found = [...neighbours.found.subarray(0, neighbours.near(x, y, z, reach))];
        const set = new Set(found);
        expect(set.size).toBe(found.length);
        for (let i = 0; i < count; i++) {
          const near = Math.hypot(balls[i * 4]! - x, balls[i * 4 + 1]! - y, balls[i * 4 + 2]! - z) <= reach - balls[i * 4 + 3]!;
          if (near && !set.has(i)) throw new Error(`Number ${i} was not found.`);
          if (near) right++;
        }
        if (wide === 120) {
          asked += count;
          met += found.length;
        }
      }
    }
    expect(right).toBeGreaterThan(10_000);
    // In the wide world with two thousand of them.
    expect(met / asked).toBeLessThan(0.08);
  });

  test("whoever is nowhere, or without end, is always among them", () => {
    const neighbours = new Neighbours();
    neighbours.sort([0, 0, 0, -1, NaN, 0, 0, -1, 1e300, 0, 0, -1, 90, 0, 0, -Infinity, 90, 0, 0, -1], 5, 4);
    expect([...neighbours.found.subarray(0, neighbours.near(0, 0, 0, 3))].sort()).toEqual([0, 1, 2, 3]);
  });
});

describe("squares of a large square", () => {
  test("no two of them lie on one another, and all of the room can be used", () => {
    const squares = new Squares(3);
    const seen = new Uint8Array(128 * 128);
    let all = 0;
    // One quarter, then as many smaller ones as fit in.
    for (const level of [1, ...Array<number>(8).fill(2), ...Array<number>(16).fill(3)]) {
      const n = squares.take(level);
      expect(n).toBeGreaterThanOrEqual(0);
      const { x, y, side } = read(codeOf(level, n));
      expect(side).toBe(128 >> level);
      for (let i = y; i < y + side; i++) for (let k = x; k < x + side; k++) seen[i * 128 + k]!++;
      all++;
    }
    expect(all).toBe(25);
    expect(seen.every((n) => n === 1)).toBe(true);
    expect(squares.taken).toBe(1);
    expect(squares.take(3)).toBe(-1);
  });

  test("what is given back can be used again, also for something larger", () => {
    const squares = new Squares(2);
    const small = Array.from({ length: 16 }, () => squares.take(2));
    expect(new Set(small).size).toBe(16);
    expect(squares.take(0)).toBe(-1);
    for (const n of small) squares.give(2, n);
    expect(squares.taken).toBe(0);
    expect(squares.take(0)).toBe(0);
  });

  test("after a long time of taking and giving nothing is lost", () => {
    const roll = dice(4);
    const squares = new Squares(5);
    const held: [number, number][] = [];
    for (let i = 0; i < 5000; i++) {
      const level = 1 + Math.floor(roll() * 5);
      if (roll() < 0.55) {
        const n = squares.take(level);
        if (n >= 0) held.push([level, n]);
      } else if (held.length) squares.give(...held.splice(Math.floor(roll() * held.length), 1)[0]!);
      const area = held.reduce((sum, [level]) => sum + 4 ** -level, 0);
      expect(squares.taken).toBeCloseTo(area, 9);
    }
    for (const [level, n] of held) squares.give(level, n);
    expect(squares.take(0)).toBe(0);
  });
});

describe("where something has changed", () => {
  // Crowds keep the radius below zero.
  const ball = [10, 0, 0, -2];
  test("a lamp hears only of what is within its reach", () => {
    const stirs = new Stirs();
    // Before anybody has listened, everything may be new.
    expect(stirs.near(0, 0, 0, 1)).toBe(true);
    stirs.empty();
    expect(stirs.near(0, 0, 0, 100)).toBe(false);
    stirs.add(ball, 0);
    expect(stirs.near(0, 0, 0, 7.9)).toBe(false);
    expect(stirs.near(0, 0, 0, 8.1)).toBe(true);
    stirs.empty();
    expect(stirs.near(0, 0, 0, 8.1)).toBe(false);
  });
  test("something without a size is everywhere", () => {
    const stirs = new Stirs();
    stirs.empty();
    stirs.add([0, 0, 0, -Infinity], 0);
    expect(stirs.near(1e6, 0, 0, 1)).toBe(true);
  });
  test("so many changes are as good as one everywhere", () => {
    const stirs = new Stirs();
    stirs.empty();
    for (let i = 0; i < 2048; i++) stirs.add(ball, 0);
    expect(stirs.near(0, 0, 0, 1)).toBe(false);
    stirs.add(ball, 0);
    expect(stirs.near(0, 0, 0, 1)).toBe(true);
  });
});

describe("the shadow of a lamp", () => {
  test("is what three.js would give it", () => {
    const { shadow } = new PointLight();
    expect(shadow).toBeInstanceOf(PointLightShadow);
    expect([shadow.camera.fov, shadow.camera.aspect, shadow.camera.near, shadow.camera.far]).toEqual([90, 1, 0.5, 500]);
    expect([shadow.mapSize.x, shadow.bias, shadow.normalBias, shadow.radius, shadow.intensity]).toEqual([512, 0, 0, 1, 1]);
  });
  test("is there once, and a copy has its own", () => {
    const lamp = new PointLight(0xffffff, 1, 9);
    lamp.shadow.bias = -0.01;
    expect(lamp.shadow).toBe(lamp.shadow);
    const copy = lamp.clone();
    expect(copy.shadow).not.toBe(lamp.shadow);
    expect(copy.shadow.bias).toBe(-0.01);
  });
  test("reaches as far as the light", () => {
    const lamp = new PointLight(0xffffff, 1, 9);
    const holder = new Object3D();
    holder.position.x = 4;
    holder.add(lamp);
    holder.updateMatrixWorld();
    lamp.shadow.updateMatrices(lamp);
    expect(lamp.shadow.camera.far).toBe(9);
    expect(new Vector3().setFromMatrixPosition(lamp.shadow.camera.matrixWorld).x).toBe(4);
  });
});

import {
  InterpolateBezier,
  InterpolateCubicSpline,
  InterpolateDiscrete,
  InterpolateLinear,
  WrapAroundEnding,
  ZeroSlopeEnding,
  type InterpolationEndingModes,
  type InterpolationModes,
} from "../constants.ts";
import { clamp } from "../math/mathutils.ts";
import { share, slerp } from "./turns.ts";

/** The handles of a Bézier curve: a time and a value for every number of every key. One list is for the way to the keys, one for the way on. */
export interface Handles {
  inTangents: ArrayLike<number>;
  outTangents: ArrayLike<number>;
}

/** Tracks that are worked out in one go, because they have their keys at the same times and values of the same kind. */
export interface Run {
  times: Float32Array;
  /** Which of the lists of times in a clip that is. */
  clock: number;
  mode: InterpolationModes;
  turns: boolean;
  /** How many numbers each value has. */
  size: number;
  /** The values of each track. */
  values: Float32Array[];
  /** Their handles, where the mode is `InterpolateBezier`. */
  handles: (Handles | undefined)[];
  /** Which track of the clip the first one is, and where its result goes. Those of the others follow. */
  first: number;
  at: number;
}

/** A moment of a clip, and how smooth curves begin and end there. */
export interface Moment {
  moment: number;
  atStart: InterpolationEndingModes;
  atEnd: InterpolationEndingModes;
}

/** Which key comes next after a moment: 0 before the first one, and one more than there are after the last. `guess` is what it was the last time. */
export function keyAfter(times: ArrayLike<number>, time: number, guess: number): number {
  // Most of the time it is the same one still, or the one behind it.
  if (guess > 0 && guess < times.length && times[guess - 1]! <= time) {
    if (time < times[guess]!) return guess;
    if (guess + 1 < times.length && time < times[guess + 1]!) return guess + 1;
  }
  let low = 0;
  let high = times.length;
  while (low < high) {
    const middle = (low + high) >>> 1;
    if (time < times[middle]!) high = middle;
    else low = middle + 1;
  }
  return low;
}

/** How steep a smooth curve is at a key: so much of the line between the two keys around the moment, and so much of the one beyond. */
interface Slope {
  here: number;
  beyond: number;
  /** The key at the far end of the line beyond. */
  key: number;
}
const start: Slope = { here: 0, beyond: 0, key: 0 };
const end: Slope = { here: 0, beyond: 0, key: 0 };

/** As steep as the two lines that meet in a key are on average. Where only one of them is there, the ending decides. */
function lean(slope: Slope, key: number, length: number, beyond: number, ending: InterpolationEndingModes): void {
  const alone = beyond === 0;
  slope.here = !alone ? 0.5 : ending === ZeroSlopeEnding ? 0 : 1;
  slope.beyond = alone ? 0 : (0.5 * length) / beyond;
  slope.key = key;
}

/**
 * Writes down what the tracks of a run say at a moment. `next` is the key after it. Between two values that are the same it is that
 * value to the last digit, so that nobody has to be told of a change that is none.
 */
export function sample(run: Run, { moment, atStart, atEnd }: Moment, next: number, to: Float64Array): void {
  const { times, mode, turns, size, values } = run;
  const keys = times.length;
  const spline = mode === InterpolateCubicSpline;
  let { at } = run;
  if (mode === InterpolateDiscrete || next === 0 || next === keys) {
    const from = Math.max(next - 1, 0) * size * (spline ? 3 : 1) + (spline ? size : 0);
    for (let i = 0; i < values.length; i++) {
      const list = values[i]!;
      for (let k = 0; k < size; k++) to[at++] = list[from + k]!;
    }
    return;
  }

  const before = times[next - 1]!;
  const length = times[next]! - before;
  const t = (moment - before) / length;
  const a = (next - 1) * size;
  const b = a + size;
  if (mode === InterpolateBezier) {
    for (let i = 0; i < values.length; i++) {
      const list = values[i]!;
      const handles = run.handles[i];
      for (let k = 0; k < size; k++, at++) {
        const from = list[a + k]!;
        const goal = list[b + k]!;
        to[at] = handles ? bezier(moment, before, times[next]!, from, goal, handles, 2 * (a + k), 2 * (b + k)) : from + (goal - from) * t;
      }
      if (turns) straighten(to, at - size);
    }
    return;
  }
  if (mode === InterpolateLinear) {
    if (turns) {
      share[0] = t;
      for (let i = 0; i < values.length; i++, at += 4) slerp(values[i]!, a, values[i]!, b, to, at);
      return;
    }
    for (let i = 0; i < values.length; i++) {
      const list = values[i]!;
      for (let k = 0; k < size; k++) to[at++] = list[a + k]! + (list[b + k]! - list[a + k]!) * t;
    }
    return;
  }

  // Charles Hermite's curve: how much of the second value, and of how steep it is at both ends. The first value has the rest.
  const second = t * t * (3 - 2 * t);
  const leave = t * (t - 1) * (t - 1);
  const arrive = t * t * (t - 1);
  if (spline) {
    for (let i = 0; i < values.length; i++, at += size) {
      const list = values[i]!;
      // Behind the first value lies how steep it goes on, and in front of the second how steep it gets there.
      for (let k = 0; k < size; k++) {
        const v = 3 * a + size + k;
        const from = list[v]!;
        to[at + k] = from + (list[v + 3 * size]! - from) * second + (list[v + size]! * leave + list[v + 2 * size]! * arrive) * length;
      }
      if (turns) straighten(to, at);
    }
    return;
  }
  if (next > 1) lean(start, next - 2, length, before - times[next - 2]!, atStart);
  else lean(start, keys - 2, length, atStart === WrapAroundEnding ? times[keys - 1]! - times[keys - 2]! : 0, atStart);
  if (next + 1 < keys) lean(end, next + 1, length, times[next + 1]! - times[next]!, atEnd);
  else lean(end, 1, length, atEnd === WrapAroundEnding ? times[1]! - times[0]! : 0, atEnd);
  const p = start.key * size;
  const n = end.key * size;
  for (let i = 0; i < values.length; i++) {
    const list = values[i]!;
    for (let k = 0; k < size; k++) {
      const from = list[a + k]!;
      const goal = list[b + k]!;
      const line = goal - from;
      const left = start.here * line + start.beyond * (from - list[p + k]!);
      const right = end.here * line + end.beyond * (list[n + k]! - goal);
      to[at++] = from + line * second + left * leave + right * arrive;
    }
  }
}

/**
 * What a Bézier curve from one key to the next says at a moment. The time runs along such a curve as well, so Newton's method has to find
 * first how far along it the moment is. The handles begin at `leave` and at `arrive` in their lists.
 */
// prettier-ignore
export function bezier(moment: number, t0: number, t1: number, from: number, goal: number, handles: Handles, leave: number, arrive: number): number {
  const { outTangents, inTangents } = handles;
  const x0 = outTangents[leave]!;
  const x1 = inTangents[arrive]!;
  let s = (moment - t0) / (t1 - t0);
  for (let i = 0; i < 8; i++) {
    const off = cubic(s, t0, x0, x1, t1) - moment;
    const speed = 3 * (1 - s) * (1 - s) * (x0 - t0) + 6 * (1 - s) * s * (x1 - x0) + 3 * s * s * (t1 - x1);
    if (Math.abs(off) < 1e-10 || Math.abs(speed) < 1e-10) break;
    s = clamp(s - off / speed, 0, 1);
  }
  return cubic(s, from, outTangents[leave + 1]!, inTangents[arrive + 1]!, goal);
}
function cubic(s: number, a: number, b: number, c: number, d: number): number {
  const r = 1 - s;
  return r * r * r * a + 3 * r * r * s * b + 3 * r * s * s * c + s * s * s * d;
}

/** Makes a turn one unit long again. */
function straighten(list: Float64Array, at: number): void {
  const x = list[at]!;
  const y = list[at + 1]!;
  const z = list[at + 2]!;
  const w = list[at + 3]!;
  const length = Math.sqrt(x * x + y * y + z * z + w * w);
  const s = length === 0 ? 0 : 1 / length;
  list[at] = x * s;
  list[at + 1] = y * s;
  list[at + 2] = z * s;
  list[at + 3] = length === 0 ? 1 : w * s;
}

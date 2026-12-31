import { InterpolateCubicSpline, WrapAroundEnding, ZeroCurvatureEnding, ZeroSlopeEnding, type InterpolationEndingModes } from "../constants.ts";
import { Quaternion } from "../math/quaternion.ts";
import { bezier, keyAfter, sample, type Handles } from "./run.ts";

/** A list to read from or to write into. Most have numbers in them, but words and switches can be samples as well. */
// biome-ignore lint/suspicious/noExplicitAny: what is in it depends on what is sampled
export type SampleList = { [index: number]: any; readonly length: number };

/** How a smooth curve begins and ends. */
export interface InterpolantSettings {
  endingStart?: InterpolationEndingModes;
  endingEnd?: InterpolationEndingModes;
}

/**
 * Says what lies between samples. They are `valueSize` numbers each, all in the list `sampleValues`, and `parameterPositions` says where each
 * of them is, from the lowest to the highest. Before the first and after the last nothing changes any more. A mixer has a quicker way for
 * whole clips: this is for whoever wants to know a single thing. A class that extends it fills `resultBuffer` in `interpolate_`.
 */
export abstract class Interpolant {
  parameterPositions: ArrayLike<number>;
  sampleValues: SampleList;
  valueSize: number;
  /** What `evaluate` gives back. It is always the same list, unless you put another one here. */
  resultBuffer: SampleList;
  /** In place of `DefaultSettings_`. */
  settings: InterpolantSettings | null = null;
  DefaultSettings_: InterpolantSettings = {};
  /** The sample that came next the last time. */
  _cachedIndex = 0;

  constructor(parameterPositions: ArrayLike<number>, sampleValues: SampleList, sampleSize: number, resultBuffer?: SampleList) {
    this.parameterPositions = parameterPositions;
    this.sampleValues = sampleValues;
    this.valueSize = sampleSize;
    this.resultBuffer = resultBuffer ?? new (sampleValues.constructor as new (length: number) => SampleList)(sampleSize);
  }

  evaluate(t: number): SampleList {
    const { parameterPositions: places, _cachedIndex: last } = this;
    const next = (this._cachedIndex = keyAfter(places, t, last));
    if (next === 0 || next === places.length) return this.copySampleValue_(Math.max(next - 1, 0));
    const before = places[next - 1]!;
    const after = places[next]!;
    if (next !== last) this.intervalChanged_(next, before, after);
    return this.interpolate_(next, before, t, after);
  }

  getSettings_(): InterpolantSettings {
    return this.settings ?? this.DefaultSettings_;
  }
  copySampleValue_(index: number): SampleList {
    const { resultBuffer, sampleValues, valueSize } = this;
    for (let k = 0; k < valueSize; k++) resultBuffer[k] = sampleValues[index * valueSize + k];
    return resultBuffer;
  }
  /** What is at `t`, which lies between the sample before `i1`, at `t0`, and the one with that number, at `t1`. */
  abstract interpolate_(i1: number, t0: number, t: number, t1: number): SampleList;
  /** Called when `t` lies between two other samples than the last time. */
  intervalChanged_(_i1: number, _t0: number, _t1: number): void {}
}

/** Every sample holds until the next. */
export class DiscreteInterpolant extends Interpolant {
  interpolate_(i1: number): SampleList {
    return this.copySampleValue_(i1 - 1);
  }
}

/** A straight line from one to the next. */
export class LinearInterpolant extends Interpolant {
  interpolate_(i1: number, t0: number, t: number, t1: number): SampleList {
    const { resultBuffer, sampleValues, valueSize } = this;
    const share = (t - t0) / (t1 - t0);
    const b = i1 * valueSize;
    const a = b - valueSize;
    for (let k = 0; k < valueSize; k++) resultBuffer[k] = sampleValues[a + k] * (1 - share) + sampleValues[b + k] * share;
    return resultBuffer;
  }
}

/** From one turn to the next at an even speed and the short way round. */
export class QuaternionLinearInterpolant extends Interpolant {
  interpolate_(i1: number, t0: number, t: number, t1: number): SampleList {
    const { resultBuffer, sampleValues, valueSize } = this;
    const b = i1 * valueSize;
    const share = (t - t0) / (t1 - t0);
    for (let k = 0; k < valueSize; k += 4)
      Quaternion.slerpFlat(resultBuffer as number[], k, sampleValues as number[], b - valueSize + k, sampleValues as number[], b + k, share);
    return resultBuffer;
  }
}

/** A curve through all samples. At each of them it is as steep as the lines to the ones beside it are on average. */
export class CubicInterpolant extends Interpolant {
  override DefaultSettings_: InterpolantSettings = { endingStart: ZeroCurvatureEnding, endingEnd: ZeroCurvatureEnding };
  /** The samples beyond the two around `t`, by where they begin in the list, and how much the line to each of them counts. */
  _offsetPrev = 0;
  _weightPrev = 0;
  _offsetNext = 0;
  _weightNext = 0;

  override intervalChanged_(i1: number, t0: number, t1: number): void {
    const { parameterPositions: places, valueSize } = this;
    const { endingStart, endingEnd } = this.getSettings_();
    const last = places.length - 1;
    const length = t1 - t0;

    // Where nothing lies beyond, the sample at the other side stands in for it: the curve is then flat there, or goes on straight.
    let beyond = i1;
    let way = endingStart === ZeroSlopeEnding ? length : -length;
    if (i1 > 1) way = t0 - places[(beyond = i1 - 2)]!;
    else if (endingStart === WrapAroundEnding) way = places[last]! - places[(beyond = last - 1)]!;
    this._offsetPrev = beyond * valueSize;
    this._weightPrev = length / 2 / way;

    beyond = i1 - 1;
    way = endingEnd === ZeroSlopeEnding ? length : -length;
    if (i1 < last) way = places[(beyond = i1 + 1)]! - t1;
    else if (endingEnd === WrapAroundEnding) way = places[(beyond = 1)]! - places[0]!;
    this._offsetNext = beyond * valueSize;
    this._weightNext = length / 2 / way;
  }

  interpolate_(i1: number, t0: number, t: number, t1: number): SampleList {
    const { resultBuffer, sampleValues: values, valueSize, _offsetPrev, _weightPrev, _offsetNext, _weightNext } = this;
    const b = i1 * valueSize;
    const a = b - valueSize;
    // Charles Hermite's curve, as in run.ts.
    const s = (t - t0) / (t1 - t0);
    const second = s * s * (3 - 2 * s);
    const leave = s * (s - 1) * (s - 1);
    const arrive = s * s * (s - 1);
    for (let k = 0; k < valueSize; k++) {
      const from = values[a + k];
      const goal = values[b + k];
      const left = (goal - from) / 2 + _weightPrev * (from - values[_offsetPrev + k]);
      const right = (goal - from) / 2 + _weightNext * (values[_offsetNext + k] - goal);
      resultBuffer[k] = from + (goal - from) * second + left * leave + right * arrive;
    }
    return resultBuffer;
  }
}

/** A curve that everybody can bend: see `KeyframeTrack.settings`. Without handles it is a straight line. */
export class BezierInterpolant extends LinearInterpolant {
  inTangents?: ArrayLike<number>;
  outTangents?: ArrayLike<number>;

  override interpolate_(i1: number, t0: number, t: number, t1: number): SampleList {
    const { inTangents, outTangents, resultBuffer, sampleValues, valueSize } = this;
    if (!inTangents || !outTangents) return super.interpolate_(i1, t0, t, t1);
    const handles: Handles = { inTangents, outTangents };
    const b = i1 * valueSize;
    const a = b - valueSize;
    for (let k = 0; k < valueSize; k++) resultBuffer[k] = bezier(t, t0, t1, sampleValues[a + k], sampleValues[b + k], handles, 2 * (a + k), 2 * (b + k));
    return resultBuffer;
  }
}

/** For tracks with `InterpolateCubicSpline`, where every sample has three values: how steep it gets there, itself, and how steep it goes on. */
export class SplineInterpolant extends Interpolant {
  /** Whether the values are turns, which have to stay one unit long. */
  turns = false;

  override copySampleValue_(index: number): SampleList {
    const { resultBuffer, sampleValues, valueSize } = this;
    for (let k = 0; k < valueSize; k++) resultBuffer[k] = sampleValues[(index * 3 + 1) * valueSize + k];
    return resultBuffer;
  }
  interpolate_(i1: number, _t0: number, t: number): SampleList {
    const { parameterPositions, resultBuffer, sampleValues, turns, valueSize: size } = this;
    const values = [sampleValues as Float32Array];
    const run = { times: parameterPositions as Float32Array, clock: 0, mode: InterpolateCubicSpline, turns, size, values, handles: [], first: 0, at: 0 };
    sample(run, { moment: t, atStart: ZeroCurvatureEnding, atEnd: ZeroCurvatureEnding }, i1, resultBuffer as Float64Array);
    return resultBuffer;
  }
}

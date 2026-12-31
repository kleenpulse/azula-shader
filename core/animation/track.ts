import { InterpolateBezier, InterpolateCubicSpline, InterpolateDiscrete, InterpolateLinear, InterpolateSmooth, type InterpolationModes } from "../constants.ts";
import { NAME } from "../name.ts";
import {
  BezierInterpolant,
  CubicInterpolant,
  DiscreteInterpolant,
  LinearInterpolant,
  QuaternionLinearInterpolant,
  SplineInterpolant,
  type Interpolant,
  type SampleList,
} from "./interpolant.ts";

const ALL: readonly InterpolationModes[] = [InterpolateDiscrete, InterpolateLinear, InterpolateSmooth, InterpolateBezier, InterpolateCubicSpline];

/**
 * The handles for `InterpolateBezier`. For every value there is a pair of numbers in each list, a time and a value: the curve reaches the key
 * as if it came from the one in `inTangents`, and leaves it as if it went to the one in `outTangents`.
 */
export interface BezierSettings {
  inTangents: Float32Array;
  outTangents: Float32Array;
}

/** A track as it is written into a file. */
export interface KeyframeTrackJSON {
  name: string;
  /** What kind of thing its values are: `ValueTypeName`. */
  type: string;
  times: number[];
  values: unknown[];
  /** Left out if it is what such a track has anyway. */
  interpolation?: InterpolationModes;
  settings?: { inTangents: number[]; outTangents: number[] };
}

/**
 * How one property moves: at each of its `times`, in seconds and in their order, it has the next of its `values`. The name says
 * whose property it is: `arm.quaternion`, `face.morphTargetInfluences[smile]`, `lamp.material.opacity`.
 */
// biome-ignore lint/suspicious/noExplicitAny: what fits depends on the property
export class KeyframeTrack<TValues extends Float32Array | unknown[] = any> {
  name: string;
  times: Float32Array;
  /** All values in one list. With `InterpolateCubicSpline` each key has three: how steep it gets there, the value, how steep it goes on. */
  values: TValues;
  /** Only for `InterpolateBezier`, which draws straight lines without it. To change something, put new settings here. */
  settings?: BezierSettings;
  private interpolation: InterpolationModes;

  /** Lists that are of the right kind are used as they are. */
  constructor(name: string, times: ArrayLike<number>, values: ArrayLike<TValues[number]>, interpolation?: InterpolationModes) {
    if (!name) throw new Error(`${NAME}: a track needs a name that says what it moves.`);
    if (!times?.length) throw new Error(`${NAME}: the track "${name}" has no keys.`);
    this.name = name;
    this.times = times instanceof Float32Array ? times : Float32Array.from(times);
    this.values = this.keep(values);
    this.interpolation = this.DefaultInterpolation;
    if (interpolation !== undefined) this.setInterpolation(interpolation);
  }

  protected keep(values: ArrayLike<TValues[number]>): TValues {
    return (values instanceof Float32Array ? values : Float32Array.from(values as ArrayLike<number>)) as TValues;
  }

  /** What kind of thing its values are, in the words of three.js. */
  get ValueTypeName(): string {
    return "";
  }
  get DefaultInterpolation(): InterpolationModes {
    return InterpolateLinear;
  }
  /** What can be between two of its values. */
  protected get modes(): readonly InterpolationModes[] {
    return ALL;
  }

  getInterpolation(): InterpolationModes {
    return this.interpolation;
  }
  setInterpolation(interpolation: InterpolationModes): this {
    if (this.modes.includes(interpolation)) this.interpolation = interpolation;
    else console.warn(`${NAME}: between the keys of "${this.name}" there cannot be an interpolation of the kind ${interpolation}.`);
    return this;
  }

  /** How many values each key has. */
  getValueSize(): number {
    return this.values.length / this.times.length;
  }

  /** What its lists are made of. */
  get TimeBufferType(): Float32ArrayConstructor {
    return Float32Array;
  }
  get ValueBufferType(): Float32ArrayConstructor | ArrayConstructor {
    return Float32Array;
  }

  /** Something that says what the value is at any moment, for whoever has no mixer. It writes into `result`, if there is one. */
  createInterpolant(result?: SampleList): Interpolant {
    const { times, values, interpolation } = this;
    if (interpolation === InterpolateDiscrete) return this.InterpolantFactoryMethodDiscrete(result);
    if (interpolation === InterpolateSmooth) return this.InterpolantFactoryMethodSmooth(result);
    if (interpolation === InterpolateBezier) return this.InterpolantFactoryMethodBezier(result);
    if (interpolation === InterpolateLinear) return this.InterpolantFactoryMethodLinear(result);
    const turns = this.ValueTypeName === "quaternion";
    return Object.assign(new SplineInterpolant(times, values, this.getValueSize() / 3, result), { turns });
  }
  /** The same for one way to go from key to key, whichever the track has. */
  InterpolantFactoryMethodDiscrete(result?: SampleList): Interpolant {
    return new DiscreteInterpolant(this.times, this.values, this.getValueSize(), result);
  }
  InterpolantFactoryMethodLinear(result?: SampleList): Interpolant {
    const Kind = this.ValueTypeName === "quaternion" ? QuaternionLinearInterpolant : LinearInterpolant;
    return new Kind(this.times, this.values, this.getValueSize(), result);
  }
  InterpolantFactoryMethodSmooth(result?: SampleList): Interpolant {
    return new CubicInterpolant(this.times, this.values, this.getValueSize(), result);
  }
  InterpolantFactoryMethodBezier(result?: SampleList): Interpolant {
    return Object.assign(new BezierInterpolant(this.times, this.values, this.getValueSize(), result), this.settings);
  }

  /** Later by so many seconds. The list of times is replaced, because other tracks may have the same one. */
  shift(seconds: number): this {
    return seconds !== 0 ? this.retime((time) => time + seconds) : this;
  }
  /** Slower by so many times. */
  scale(factor: number): this {
    return factor !== 1 ? this.retime((time) => time * factor) : this;
  }
  private retime(change: (time: number) => number): this {
    this.times = this.times.map((time) => change(time));
    return this._bend((handles) => handles.map((n, i) => (i % 2 === 0 ? change(n) : n)));
  }
  /** Does the same to both lists of handles, if there are any. */
  _bend(change: (handles: Float32Array) => Float32Array): this {
    const { settings } = this;
    if (settings) this.settings = { inTangents: change(settings.inTangents), outTangents: change(settings.outTangents) };
    return this;
  }
  /** Leaves out the keys before and after. One is always kept. */
  trim(start: number, end: number): this {
    const { times } = this;
    let from = 0;
    let to = times.length;
    while (from < to && times[from]! < start) from++;
    while (to > 0 && times[to - 1]! > end) to--;
    if (from === 0 && to === times.length) return this;
    if (from >= to) from = (to = Math.max(to, 1)) - 1;
    const size = this.getValueSize();
    this.times = times.slice(from, to);
    this.values = this.values.slice(from * size, to * size) as TValues;
    return this._bend((handles) => handles.slice(2 * from * size, 2 * to * size));
  }

  /** Whether it can be played. If not, the console says why. */
  validate(): boolean {
    const { times, values } = this;
    const faults: string[] = [];
    if (!Number.isInteger(this.getValueSize())) faults.push("does not have the same number of values for each key");
    if (times.some(Number.isNaN)) faults.push("has a time that is no number");
    if (times.some((time, i) => time < times[i - 1]!)) faults.push("has a key that comes before the one in front of it");
    if ((values as unknown[]).some(Number.isNaN)) faults.push("has a value that is no number");
    for (const fault of faults) console.error(`${NAME}: the track "${this.name}" ${fault}.`, this);
    return faults.length === 0;
  }

  /** Leaves out keys that say nothing new: those with the same values as the key before and the key after, and all but one at the same time. */
  optimize(): this {
    const { times, values, interpolation } = this;
    const size = this.getValueSize();
    const last = times.length - 1;
    const isSame = (a: number, b: number) => {
      for (let k = 0; k < size; k++) if (values[a * size + k] !== values[b * size + k]) return false;
      return true;
    };
    // On a curve such a key still holds back the pieces beside it, unless it is flat there.
    const isFlat = (i: number) => {
      if (interpolation !== InterpolateCubicSpline) return interpolation !== InterpolateSmooth && interpolation !== InterpolateBezier;
      for (let k = 0; k < size; k++) if (Math.floor((3 * k) / size) !== 1 && values[i * size + k] !== 0) return false;
      return true;
    };
    const isKept = Array.from(times, (time, i) => {
      if (i === 0 || i === last) return true;
      if (time === times[i + 1] || (i === 1 && time === times[0])) return false;
      return !isSame(i, i - 1) || !isSame(i, i + 1) || !isFlat(i);
    });
    // New lists, because other tracks may have the same ones.
    this.times = times.filter((_, i) => isKept[i]);
    this.values = (values as unknown[]).filter((_, i) => isKept[Math.floor(i / size)]) as TValues;
    return this._bend((handles) => handles.filter((_, i) => isKept[Math.floor(i / size / 2)]));
  }

  static toJSON(track: KeyframeTrack): KeyframeTrackJSON {
    const { name, times, values, settings, interpolation, DefaultInterpolation, ValueTypeName: type } = track;
    const json: KeyframeTrackJSON = { name, times: Array.from(times), values: Array.from(values as unknown[]), type };
    if (interpolation !== DefaultInterpolation) json.interpolation = interpolation;
    if (settings) json.settings = { inTangents: Array.from(settings.inTangents), outTangents: Array.from(settings.outTangents) };
    return json;
  }

  clone(): this {
    const Kind = this.constructor as new (name: string, times: Float32Array, values: TValues) => this;
    const copy = new Kind(this.name, this.times.slice(), this.values.slice() as TValues).setInterpolation(this.interpolation);
    copy.settings = this.settings;
    return copy._bend((handles) => handles.slice());
  }
}

export class NumberKeyframeTrack extends KeyframeTrack<Float32Array> {
  override get ValueTypeName(): string {
    return "number";
  }
}

/** For positions and sizes, and for whole lists of numbers such as `morphTargetInfluences`. */
export class VectorKeyframeTrack extends KeyframeTrack<Float32Array> {
  override get ValueTypeName(): string {
    return "vector";
  }
}

/** As they are blended for light, not as they are written in a style sheet. */
export class ColorKeyframeTrack extends KeyframeTrack<Float32Array> {
  override get ValueTypeName(): string {
    return "color";
  }
}

/** Goes from one turn to the next at an even speed and the short way round. */
export class QuaternionKeyframeTrack extends KeyframeTrack<Float32Array> {
  override get ValueTypeName(): string {
    return "quaternion";
  }
  protected override get modes(): readonly InterpolationModes[] {
    return [InterpolateDiscrete, InterpolateLinear, InterpolateBezier, InterpolateCubicSpline];
  }
}

/** For what has nothing in between: every value holds until the next. */
abstract class SwitchKeyframeTrack<T> extends KeyframeTrack<T[]> {
  protected override keep(values: ArrayLike<T>): T[] {
    return Array.isArray(values) ? values : Array.from(values);
  }
  override get ValueBufferType(): ArrayConstructor {
    return Array;
  }
  override get DefaultInterpolation(): InterpolationModes {
    return InterpolateDiscrete;
  }
  protected override get modes(): readonly InterpolationModes[] {
    return [InterpolateDiscrete];
  }
}

export class BooleanKeyframeTrack extends SwitchKeyframeTrack<boolean> {
  override get ValueTypeName(): string {
    return "bool";
  }
}

export class StringKeyframeTrack extends SwitchKeyframeTrack<string> {
  override get ValueTypeName(): string {
    return "string";
  }
}

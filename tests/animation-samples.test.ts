/** What lies between samples, tracks and clips that are checked and made smaller, and clips as JSON. */
import { describe, expect, spyOn, test } from "bun:test";
import {
  AnimationClip,
  AnimationMixer,
  AnimationUtils,
  BooleanKeyframeTrack,
  CubicInterpolant,
  DiscreteInterpolant,
  Interpolant,
  KeyframeTrack,
  LinearInterpolant,
  NumberKeyframeTrack,
  QuaternionKeyframeTrack,
  QuaternionLinearInterpolant,
  StringKeyframeTrack,
  VectorKeyframeTrack,
} from "../core/animation/index.ts";
import {
  AdditiveAnimationBlendMode,
  InterpolateBezier,
  InterpolateCubicSpline,
  InterpolateDiscrete,
  InterpolateLinear,
  InterpolateSmooth,
  WrapAroundEnding,
  ZeroCurvatureEnding,
  ZeroSlopeEnding,
} from "../core/constants.ts";
import { Quaternion } from "../core/math/quaternion.ts";
import { Vector3 } from "../core/math/vector3.ts";
import { Object3D } from "../core/objects/object3d.ts";

const near = (numbers: readonly number[], digits = 9) => numbers.map((n) => expect.closeTo(n, digits));
const at = (interpolant: Interpolant, ...times: number[]) => times.map((t) => interpolant.evaluate(t)[0] as number);

describe("between samples", () => {
  const TIMES = [0, 1, 3];
  test("nothing changes before the first and after the last, whichever moment is asked for first", () => {
    const interpolant = new LinearInterpolant(TIMES, [5, 7, 1], 1);
    expect(at(interpolant, 9, -1, 3, 0, 0.5, 2, Number.NaN, 1)).toEqual([1, 5, 1, 5, 6, 4, 1, 7]);
  });
  test("a value holds until the next one", () => {
    expect(at(new DiscreteInterpolant(TIMES, ["a", "b", "c"], 1), 0.9, 1, 2.9, 3)).toEqual(["a", "b", "b", "c"] as never);
  });
  test("the answer is always in the same list, which can be given", () => {
    const list = new Float64Array(2);
    const interpolant = new LinearInterpolant([0, 1], [0, 10, 1, 20], 2, list);
    expect(interpolant.evaluate(0.5)).toBe(list);
    expect(Array.from(list)).toEqual([0.5, 15]);
    expect(new LinearInterpolant([0], new Float32Array(3), 3).resultBuffer).toEqual(new Float32Array(3));
  });
  test("a turn goes on at an even speed", () => {
    const turn = (angle: number) => new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), angle).toArray();
    const interpolant = new QuaternionLinearInterpolant([0, 1], [...turn(0), ...turn(2)], 4);
    expect(Array.from(interpolant.evaluate(0.25) as ArrayLike<number>)).toEqual(near(turn(0.5)));
  });
  test("a curve goes through all samples and has no corner in them", () => {
    const curve = new CubicInterpolant([0, 1, 3, 4], [0, 2, 1, 5], 1);
    expect(at(curve, 0, 1, 3, 4)).toEqual([0, 2, 1, 5]);
    for (const key of [1, 3]) {
      const [before, here, after] = at(curve, key - 1e-5, key, key + 1e-5) as [number, number, number];
      expect((here - before) / 1e-5).toBeCloseTo((after - here) / 1e-5, 2);
    }
  });
  test.each([
    ["flat", ZeroSlopeEnding, 0, 0],
    ["straight on", ZeroCurvatureEnding, 3, -1],
    ["as if it began again", WrapAroundEnding, 1, 1],
  ] as const)("a curve ends %s when it is asked to", (_, ending, first, last) => {
    const curve = new CubicInterpolant([0, 1, 2, 3], [0, 3, 1, 0], 1);
    curve.settings = { endingStart: ending, endingEnd: ending };
    const [a, b] = at(curve, 0, 1e-6) as [number, number];
    const [c, d] = at(curve, 3 - 1e-6, 3) as [number, number];
    expect([(b - a) / 1e-6, (d - c) / 1e-6]).toEqual(near([first, last], 3));
  });
  test("a class of one's own only has to say what is in between", () => {
    class Middle extends Interpolant {
      seen: number[][] = [];
      override intervalChanged_(...interval: number[]): void {
        this.seen.push(interval);
      }
      interpolate_(i1: number): typeof this.resultBuffer {
        this.resultBuffer[0] = (this.sampleValues[i1 - 1] + this.sampleValues[i1]) / 2;
        return this.resultBuffer;
      }
    }
    const middle = new Middle(TIMES, [0, 2, 8], 1);
    expect(at(middle, 0.1, 0.9, 1.5, 7)).toEqual([1, 1, 5, 8]);
    // It hears of every other pair of samples once.
    expect(middle.seen).toEqual([
      [1, 0, 1],
      [2, 1, 3],
    ]);
  });
});

describe("a track", () => {
  test("hands out something that says its value at any moment, in its own way", () => {
    const values = (mode?: 2300 | 2301 | 2302 | 2304, list = [0, 2, 6]) =>
      at(new NumberKeyframeTrack("a.b", [0, 1, 2], list, mode).createInterpolant(), 0.5, 1);
    expect(values()).toEqual([1, 2]);
    expect(values(InterpolateDiscrete)).toEqual([0, 2]);
    expect(values(InterpolateSmooth)).toEqual([0.875, 2]);
    expect(values(InterpolateCubicSpline, [0, 0, 0, 0, 2, 0, 0, 6, 0])).toEqual([1, 2]);
    const turns = new QuaternionKeyframeTrack("a.b", [0, 1], [0, 0, 0, 1, 0, 0, 1, 0]).createInterpolant();
    expect(Array.from(turns.evaluate(0.5) as ArrayLike<number>)).toEqual(near([0, 0, Math.SQRT1_2, Math.SQRT1_2], 6));
    expect(new StringKeyframeTrack("a.b", [0, 1], ["x", "y"]).createInterpolant().evaluate(0.7)[0]).toBe("x");
  });
  test("is not valid with values left over, keys out of order or something that is no number", () => {
    const error = spyOn(console, "error").mockImplementation(() => {});
    const track = (times: number[], values: number[]) => new VectorKeyframeTrack("a.b", times, values).validate();
    expect(track([0, 1, 1], [1, 2, 3, 4, 5, 6])).toBe(true);
    expect(error).not.toHaveBeenCalled();
    expect(track([0, 1], [1, 2, 3])).toBe(false);
    expect(track([1, 0], [1, 2])).toBe(false);
    expect(track([0, Number.NaN], [1, 2])).toBe(false);
    expect(track([0, 1], [1, Number.NaN])).toBe(false);
    expect(error.mock.calls.every(([message]) => String(message).includes('"a.b"'))).toBe(true);
    error.mockRestore();
  });
  test("loses the keys that say nothing new, and its lists stay as they are for others", () => {
    const times = Float32Array.from([0, 1, 2, 3, 4, 5, 6]);
    const track = new NumberKeyframeTrack("a.b", times, [0, 0, 0, 1, 1, 1, 0]).optimize();
    expect([Array.from(track.times), Array.from(track.values)]).toEqual([
      [0, 2, 3, 5, 6],
      [0, 0, 1, 1, 0],
    ]);
    expect(times).toHaveLength(7);
    expect(new BooleanKeyframeTrack("a.b", [0, 1, 2], [true, true, true]).optimize().values).toEqual([true, true]);
  });
  test("keeps all keys of a curve that would be another one without them", () => {
    expect(new NumberKeyframeTrack("a.b", [0, 1, 2, 3], [0, 0, 0, 1], InterpolateSmooth).optimize().times).toHaveLength(4);
    const spline = (steep: number) => new NumberKeyframeTrack("a.b", [0, 1, 2], [steep, 5, steep, steep, 5, steep, steep, 5, steep], InterpolateCubicSpline);
    expect(spline(1).optimize().times).toHaveLength(3);
    expect(spline(0).optimize().times).toHaveLength(2);
    expect(spline(0).optimize().values).toHaveLength(6);
  });
});

describe("a track with handles", () => {
  /** Leaves 0 flat and comes to 1 flat, twice as slowly at the end as at the beginning. */
  const track = (): NumberKeyframeTrack => {
    const bent = new NumberKeyframeTrack("thing.renderOrder", [0, 1], [0, 1], InterpolateBezier);
    bent.settings = { inTangents: Float32Array.of(-1, 0, 0.25, 1), outTangents: Float32Array.of(0.25, 0, 2, 1) };
    return bent;
  };
  /** Time and value of the curve a third and two thirds along it. */
  const THIRDS = [1 / 3, 2 / 3].map((s) => [0.75 * s * (1 - s) + s ** 3, 3 * s * s * (1 - s) + s ** 3] as const);
  test("follows the curve that they bend", () => {
    for (const [time, value] of THIRDS) expect(at(track().createInterpolant(), time)).toEqual(near([value], 5));
    expect(at(track().createInterpolant(), -1, 0, 1, 2)).toEqual([0, 0, 1, 1]);
  });
  test("is a straight line without them", () => {
    const straight = track();
    straight.settings = undefined;
    expect(at(straight.createInterpolant(), 0.25)).toEqual([0.25]);
  });
  test("is played by a mixer in the same way, also after it has got other handles", () => {
    const thing = new Object3D();
    thing.name = "thing";
    const mixer = new AnimationMixer(new Object3D().add(thing));
    const bent = track();
    mixer.clipAction(new AnimationClip("", 2, [bent])).play();
    for (const [time, value] of THIRDS) {
      mixer.setTime(time);
      expect(thing.renderOrder).toBeCloseTo(value, 5);
    }
    const flat = Float32Array.of(0, 0, 1, 0);
    bent.settings = { inTangents: flat, outTangents: flat };
    const [time] = THIRDS[1]!;
    mixer.stopAllAction();
    mixer.uncacheRoot(mixer.getRoot() as Object3D);
    mixer.clipAction(new AnimationClip("", 2, [bent])).play();
    mixer.setTime(time);
    expect(thing.renderOrder).toBeCloseTo(at(bent.createInterpolant(), time)[0]!, 5);
  });
  test("keeps them with their keys when it is moved, cut, copied, made smaller or written down", () => {
    expect(Array.from(track().shift(1).settings!.outTangents)).toEqual([1.25, 0, 3, 1]);
    expect(Array.from(track().scale(2).settings!.inTangents)).toEqual([-2, 0, 0.5, 1]);
    expect(Array.from(track().trim(0.5, 2).settings!.outTangents)).toEqual([2, 1]);
    const copy = track().clone();
    expect(copy.settings).toEqual(track().settings);
    expect(copy.settings!.inTangents).not.toBe(track().settings!.inTangents);
    expect(track().optimize().settings).toEqual(track().settings);
    const read = AnimationClip.parse(JSON.parse(JSON.stringify(new AnimationClip("", -1, [track()])))).tracks[0]!;
    expect([read.getInterpolation(), read.settings]).toEqual([InterpolateBezier, track().settings]);
    const base = AnimationUtils.makeClipAdditive(new AnimationClip("", 1, [track().shift(0)]), 30).tracks[0]!;
    expect([Array.from(base.values as Float32Array), Array.from(base.settings!.inTangents)]).toEqual([
      [-1, 0],
      [-1, -1, 0.25, 0],
    ]);
  });
});

describe("a clip", () => {
  const clip = () =>
    new AnimationClip(
      "wave",
      3,
      [
        new VectorKeyframeTrack("arm.position", [0, 1], [1, 2, 3, 4, 5, 6]),
        new QuaternionKeyframeTrack("arm.quaternion", [0, 1], [0, 0, 0, 1, 0, 0, 1, 0], InterpolateDiscrete),
        new StringKeyframeTrack("arm.name", [0], ["left"]),
      ],
      AdditiveAnimationBlendMode,
    );
  test("is the same after it has been written down and read again", () => {
    const wave = clip();
    wave.userData = { by: "hand" };
    const json = JSON.parse(JSON.stringify(wave));
    expect(json.tracks[0]).toEqual({ name: "arm.position", type: "vector", times: [0, 1], values: [1, 2, 3, 4, 5, 6] });
    expect(json.tracks[1].interpolation).toBe(InterpolateDiscrete);
    const read = AnimationClip.parse(json);
    expect([read.name, read.duration, read.uuid, read.blendMode, read.userData]).toEqual(["wave", 3, wave.uuid, AdditiveAnimationBlendMode, { by: "hand" }]);
    expect(read.tracks.map((track) => KeyframeTrack.toJSON(track))).toEqual(wave.tracks.map((track) => KeyframeTrack.toJSON(track)));
    expect(read.tracks[1]).toBeInstanceOf(QuaternionKeyframeTrack);
  });
  test("can be read key by key and in frames, and nothing is written into what it was read from", () => {
    const keys = [{ time: 0, value: [1, 2, 3] }, { time: 12 }, { time: 24, value: new Vector3(4, 5, 6) }];
    const json = { name: "", duration: -1, fps: 24, tracks: [{ name: "a.position", type: "Vector3", keys }] };
    const { duration, tracks } = AnimationClip.parse(json);
    expect([duration, Array.from(tracks[0]!.times), Array.from(tracks[0]!.values)]).toEqual([1, [0, 1], [1, 2, 3, 4, 5, 6]]);
    expect(Object.keys(json.tracks[0]!)).toEqual(["name", "type", "keys"]);
    expect(() => AnimationClip.parse({ ...json, tracks: [{ name: "a.b", type: "smell", keys }] })).toThrow("smell");
  });
  test("asks all of its tracks whether they are valid, and makes all of them smaller", () => {
    const error = spyOn(console, "error").mockImplementation(() => {});
    const wrong = clip();
    wrong.tracks[0]!.values = new Float32Array(5);
    wrong.tracks[1]!.values = new Float32Array(5);
    expect([clip().validate(), wrong.validate()]).toEqual([true, false]);
    expect(error).toHaveBeenCalledTimes(2);
    error.mockRestore();
    const still = new AnimationClip("", -1, [new NumberKeyframeTrack("a.b", [0, 1, 2], [1, 1, 1])]);
    expect(still.optimize()).toBe(still);
    expect(still.tracks[0]!.times).toHaveLength(2);
  });
});

describe("shapes of a mesh, one after the other", () => {
  const names = (...list: string[]) => list.map((name) => ({ name }));
  test("each have a frame to themselves, and the last goes over into the first", () => {
    const { tracks, duration } = AnimationClip.CreateFromMorphTargetSequence("walk", names("a", "b", "c", "d"), 2);
    expect(duration).toBe(2);
    expect(tracks.map(({ name }) => name)).toEqual(["a", "b", "c", "d"].map((name) => `.morphTargetInfluences[${name}]`));
    expect([Array.from(tracks[0]!.times), Array.from(tracks[0]!.values)]).toEqual([
      [0, 0.5, 1.5, 2],
      [1, 0, 0, 1],
    ]);
    expect([Array.from(tracks[2]!.times), Array.from(tracks[2]!.values)]).toEqual([
      [0.5, 1, 1.5],
      [0, 1, 0],
    ]);
    expect(AnimationClip.CreateFromMorphTargetSequence("walk", names("a", "b", "c", "d"), 2, true).duration).toBe(1.5);
  });
  test("are sorted into clips by what stands before their number", () => {
    const clips = AnimationClip.CreateClipsFromMorphTargetSequences(names("walk_001", "run1_001", "walk_002", "smile", "constructor1"), 24);
    expect(clips.map(({ name, tracks }) => [name, tracks.length])).toEqual([
      ["walk_", 2],
      ["run1_", 1],
      ["constructor", 1],
    ]);
  });
});
test("a smooth track ends flat in the hands of whoever asks for it", () => {
  const track = new NumberKeyframeTrack("a.b", [0, 1], [0, 1], InterpolateSmooth);
  expect(track.getInterpolation()).not.toBe(InterpolateLinear);
  const curve = track.createInterpolant(new Float64Array(1));
  curve.settings = { endingStart: ZeroSlopeEnding, endingEnd: ZeroSlopeEnding };
  expect(at(curve, 0.25, 0.75)).toEqual(near([0.15625, 0.84375]));
});

/** What a property is between two keys, and what can be done with tracks and with clips. */
import { afterAll, beforeAll, expect, spyOn, test } from "bun:test";
import type { AnimationAction } from "../core/animation/action.ts";
import { AnimationClip } from "../core/animation/clip.ts";
import { AnimationMixer } from "../core/animation/mixer.ts";
import {
  BooleanKeyframeTrack,
  ColorKeyframeTrack,
  NumberKeyframeTrack,
  QuaternionKeyframeTrack,
  StringKeyframeTrack,
  VectorKeyframeTrack,
  type KeyframeTrack,
} from "../core/animation/track.ts";
import { AnimationUtils } from "../core/animation/utils.ts";
import {
  AdditiveAnimationBlendMode,
  InterpolateCubicSpline,
  InterpolateDiscrete,
  InterpolateLinear,
  InterpolateSmooth,
  LoopOnce,
  LoopPingPong,
  LoopRepeat,
  NormalAnimationBlendMode,
} from "../core/constants.ts";
import { Color } from "../core/math/color.ts";
import { Object3D } from "../core/objects/object3d.ts";

/** The numbers in these tests were worked out with three.js r188. */
const near = (numbers: readonly number[], digits = 9) => numbers.map((n) => expect.closeTo(n, digits));
const warned = spyOn(console, "warn");
beforeAll(() => void warned.mockImplementation(() => {}));
afterAll(() => warned.mockRestore());

/** What a thing is at each of these times, going on from one to the next. */
function watch<T>(thing: object, track: KeyframeTrack, moments: number[], look: () => T, settle: (action: AnimationAction) => unknown = () => {}): T[] {
  const mixer = new AnimationMixer(thing);
  const action = mixer.clipAction(new AnimationClip("", -1, [track]));
  settle(action);
  action.play();
  return moments.map((moment) => {
    mixer.update(moment - mixer.time);
    return look();
  });
}
const levels = (track: KeyframeTrack, moments: number[], settle?: (action: AnimationAction) => unknown) => {
  const thing = { level: 7 };
  return watch(thing, track, moments, () => thing.level, settle);
};
/** Up from 0 to 10, and slowly down to 4. */
const hill = (mode?: typeof InterpolateLinear | typeof InterpolateDiscrete | typeof InterpolateSmooth) =>
  new NumberKeyframeTrack(".level", [0, 1, 3], [0, 10, 4], mode);

test("a property goes straight from one key to the next, or stays until then", () => {
  const moments = [0, 0.25, 1, 1.5, 2, 2.9];
  expect(levels(hill(), moments)).toEqual(near([0, 2.5, 10, 8.5, 7, 4.3]));
  expect(levels(hill(InterpolateDiscrete), moments)).toEqual([0, 0, 10, 10, 10, 10]);
});

const free = { zeroSlopeAtStart: false, zeroSlopeAtEnd: false };
test.each<[what: string, settle: (action: AnimationAction) => unknown, from: number, levels: number[]]>([
  // Here three.js r188 stops half as fast as it was going, although it means to come to rest as well.
  ["begins and ends level when it is played once", (a) => a.setLoop(LoopOnce), 0, [1.3984375, 4.5625, 10, 10.046875, 5.265625, 4.060125]],
  [
    "comes in and goes out straight if it is set free",
    (a) => Object.assign(a.setLoop(LoopOnce), free),
    0,
    [2.8046875, 5.8125, 10, 10.328125, 6.109375, 4.330875],
  ],
  ["begins level in the first of many rounds, and ends the way the next one begins", () => {}, 0, [1.3984375, 4.5625, 10, 9.90625, 4.84375, 3.92475]],
  ["goes through from one round to the next", () => {}, 3, [1.75, 4.875, 10, 9.90625, 4.84375, 3.92475]],
  ["ends level in the last round", (a) => a.setLoop(LoopRepeat, 2), 3, [1.75, 4.875, 10, 10.046875, 5.265625, 4.060125]],
  ["turns back level", (a) => a.setLoop(LoopPingPong), 0, [1.3984375, 4.5625, 10, 10.046875, 5.265625, 4.060125]],
])("a smooth curve %s", (_, settle, from, expected) => {
  const moments = [0.25, 0.5, 1, 1.5, 2.5, 2.9].map((moment) => from + moment);
  expect(levels(hill(InterpolateSmooth), moments, settle)).toEqual(near(expected));
});

test("a spline has a slope of its own on both sides of each key", () => {
  // How steep it gets there, the value, and how steep it goes on.
  const track = new NumberKeyframeTrack(".level", [0, 2], [99, 1, 3, -1, 5, 99], InterpolateCubicSpline);
  expect([track.getValueSize(), track.getInterpolation()]).toEqual([3, InterpolateCubicSpline]);
  expect(levels(track, [0, 0.5, 1, 2, 2.5], (a) => Object.assign(a.setLoop(LoopOnce), { clampWhenFinished: true }))).toEqual([1, 2.5625, 4, 5, 5]);
  const thing = new Object3D();
  const turns = new QuaternionKeyframeTrack(
    ".quaternion",
    [0, 1],
    [0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0.6, 0.8, 0, 0, 0, 0],
    InterpolateCubicSpline,
  );
  // Half-way between the two numbers, and made one unit long again.
  expect(watch(thing, turns, [0.5], () => thing.quaternion.toArray())).toEqual([near([0, 0, 0.316227766, 0.948683298], 7)]);
});

test.each([
  ["a straight line", InterpolateLinear],
  ["a smooth curve", InterpolateSmooth],
  ["a spline", InterpolateCubicSpline],
] as const)("%s between two values that are the same stays there to the last digit", (_, mode) => {
  // A tenth cannot be written down exactly, so parts of it would not always add up to it.
  const tenth = Math.fround(0.1);
  const key = (value: number) => (mode === InterpolateCubicSpline ? [0, value, 0] : [value]);
  const track = new NumberKeyframeTrack(".level", [0, 1, 2, 3], [tenth, tenth, tenth, 5].flatMap(key), mode);
  const moments = Array.from({ length: 50 }, (_, i) => i / 50);
  expect(new Set(levels(track, moments))).toEqual(new Set([tenth]));
});

test("a turn goes the short way round, and at an even speed", () => {
  const thing = new Object3D();
  // Three quarters of the way round to the left are one quarter to the right.
  const track = new QuaternionKeyframeTrack(".quaternion", [0, 1], [0, 0, 0, 1, 0, Math.SQRT1_2, 0, -Math.SQRT1_2]);
  const angles = watch(thing, track, [0.1, 0.5, 0.9], () => (2 * Math.atan2(thing.quaternion.y, thing.quaternion.w) * 180) / Math.PI);
  expect(angles).toEqual(near([-9, -45, -81], 5));
});

test("colours, and words, and yes and no", () => {
  const thing = { shade: new Color(1, 1, 1), word: "", open: true };
  const color = new ColorKeyframeTrack(".shade", [0, 1], [0, 0, 0, 1, 0.5, 0.25]);
  // prettier-ignore
  expect(watch(thing, color, [0, 0.5], () => thing.shade.toArray())).toEqual([[0, 0, 0], [0.5, 0.25, 0.125]]);
  const word = new StringKeyframeTrack(".word", [0, 1, 2], ["a", "b", "c"]);
  expect(watch(thing, word, [0, 0.9, 1, 1.9], () => thing.word)).toEqual(["a", "a", "b", "b"]);
  const open = new BooleanKeyframeTrack(".open", [0, 1, 2], [false, true, false]);
  expect(watch(thing, open, [0, 0.9, 1, 1.9], () => thing.open)).toEqual([false, false, true, true]);
});

test("before its first key and after its last one, a track stays as it is there", () => {
  const thing = { level: 7, other: 0 };
  const mixer = new AnimationMixer(thing);
  const tracks = [new NumberKeyframeTrack(".level", [1, 2], [3, 5]), new NumberKeyframeTrack(".other", [0, 4], [0, 4])];
  mixer.clipAction(new AnimationClip("", -1, tracks)).play();
  const seen = [0.5, 1, 1, 1].map((step) => (mixer.update(step), thing.level));
  expect(seen).toEqual([3, 4, 5, 5]);
});

test("the keys of a track can be moved, stretched and left out, without touching another one that has the same times", () => {
  const times = Float32Array.of(0, 1, 2, 3);
  const track = new VectorKeyframeTrack(".position", times, [0, 0, 1, 1, 2, 2, 3, 3]);
  const other = new NumberKeyframeTrack(".level", times, [0, 1, 2, 3]);
  expect([track.times, other.times]).toEqual([times, times]);
  expect(track.times).toBe(other.times);
  expect(track.getValueSize()).toBe(2);
  expect([...track.scale(2).shift(1).times]).toEqual([1, 3, 5, 7]);
  track.trim(2, 6);
  expect([...track.times, ...track.values]).toEqual([3, 5, 1, 1, 2, 2]);
  expect([...other.times]).toEqual([0, 1, 2, 3]);
  // The last key before a stretch without any says what it is there.
  track.trim(8, 9);
  expect([...track.times, ...track.values]).toEqual([5, 2, 2]);
});

test("a copy of a track has lists of its own", () => {
  const track = new NumberKeyframeTrack(".level", [0, 1], [2, 3], InterpolateSmooth);
  const copy = track.clone();
  expect(copy).toBeInstanceOf(NumberKeyframeTrack);
  expect([copy.name, copy.times, copy.values, copy.getInterpolation()]).toEqual([".level", track.times, track.values, InterpolateSmooth]);
  copy.values[0] = 9;
  expect(track.values[0]).toBe(2);
});

test("a track says what kind of thing it moves, and refuses what makes no sense for that", () => {
  const tracks: KeyframeTrack[] = [
    new NumberKeyframeTrack("a.b", [0], [0]),
    new VectorKeyframeTrack("a.b", [0], [0, 0, 0]),
    new ColorKeyframeTrack("a.b", [0], [0, 0, 0]),
    new QuaternionKeyframeTrack("a.b", [0], [0, 0, 0, 1]),
    new BooleanKeyframeTrack("a.b", [0], [true]),
    new StringKeyframeTrack("a.b", [0], ["x"]),
  ];
  expect(tracks.map(({ ValueTypeName }) => ValueTypeName)).toEqual(["number", "vector", "color", "quaternion", "bool", "string"]);
  const [linear, step] = [InterpolateLinear, InterpolateDiscrete];
  expect(tracks.map((track) => track.getInterpolation())).toEqual([linear, linear, linear, linear, step, step]);
  expect(tracks.map((track) => track.setInterpolation(InterpolateSmooth).getInterpolation())).toEqual([2302, 2302, 2302, linear, step, step]);
  expect(warned.mock.calls[0]).toEqual(['Azula.shader: between the keys of "a.b" there cannot be an interpolation of the kind 2302.']);
  expect(warned).toHaveBeenCalledTimes(3);
  expect(() => new NumberKeyframeTrack("", [0], [0])).toThrow("a track needs a name");
  expect(() => new NumberKeyframeTrack("a.b", [], [])).toThrow('the track "a.b" has no keys');
});

test("a clip lasts until its last key, or as long as it is told to", () => {
  const tracks = [new NumberKeyframeTrack(".a", [0, 2.5], [0, 1]), new NumberKeyframeTrack(".b", [0, 1, 4], [0, 1, 2])];
  const clip = new AnimationClip("wave", -1, tracks);
  expect([clip.name, clip.duration, clip.blendMode, new AnimationClip().duration]).toEqual(["wave", 4, NormalAnimationBlendMode, 0]);
  const short = new AnimationClip("wave", 2, tracks);
  expect(short.duration).toBe(2);
  // What is never reached can go.
  expect(short.trim().tracks.map(({ times }) => [...times])).toEqual([[0], [0, 1]]);
  expect(short.resetDuration().duration).toBe(1);
});

test("a copy of a clip has tracks of its own", () => {
  const clip = new AnimationClip("wave", 3, [new NumberKeyframeTrack(".a", [0, 2], [0, 1])], AdditiveAnimationBlendMode);
  clip.userData = { by: { hand: true } };
  const copy = clip.clone();
  expect([copy.name, copy.duration, copy.blendMode, copy.userData, copy.tracks.length]).toEqual([
    "wave",
    3,
    AdditiveAnimationBlendMode,
    { by: { hand: true } },
    1,
  ]);
  expect(copy.tracks[0]).not.toBe(clip.tracks[0]);
  expect(copy.userData.by).not.toBe(clip.userData.by);
  expect(clip.uuid).toBe(clip.uuid);
  expect(copy.uuid).not.toBe(clip.uuid);
});

test("a clip is found by its name, in a list or in what an object can do", () => {
  const [walk, run] = [new AnimationClip("walk"), new AnimationClip("run")];
  expect(AnimationClip.findByName([walk, run], "run")).toBe(run);
  expect(AnimationClip.findByName({ animations: [walk] }, "walk")).toBe(walk);
  expect(AnimationClip.findByName({ geometry: { animations: [run] } }, "run")).toBe(run);
  expect([AnimationClip.findByName([walk], "run"), AnimationClip.findByName(new Object3D(), "run")]).toEqual([null, null]);
});

test("a stretch of a clip can be a clip of its own", () => {
  const long = new AnimationClip("day", -1, [
    new NumberKeyframeTrack(".level", [0, 0.5, 1, 1.5], [0, 1, 2, 3]),
    new VectorKeyframeTrack(".position", [0.5, 1.5], [1, 2, 3, 4, 5, 6]),
    new BooleanKeyframeTrack(".open", [0, 1.5], [true, false]),
  ]);
  const noon = AnimationUtils.subclip(long, "noon", 15, 45);
  expect([noon.name, noon.duration]).toEqual(["noon", 0.5]);
  // prettier-ignore
  expect(noon.tracks.map(({ name, times, values }) => [name, ...times, ...values])).toEqual([[".level", 0, 0.5, 1, 2], [".position", 0, 1, 2, 3]]);
  expect([long.duration, long.tracks[0]!.times.length]).toEqual([1.5, 4]);
});

test("a clip can be turned into what it adds to one of its moments, or to one of another clip", () => {
  const make = () =>
    new AnimationClip("lean", -1, [
      new NumberKeyframeTrack(".level", [0, 1], [2, 4]),
      new NumberKeyframeTrack(".slope", [0, 1], [5, 1, 5, 5, 3, 5], InterpolateCubicSpline),
      new BooleanKeyframeTrack(".open", [0], [true]),
    ]);
  const values = (clip: AnimationClip) => clip.tracks.map((track) => [...track.values]);
  const lean = AnimationUtils.makeClipAdditive(make());
  expect(lean.blendMode).toBe(AdditiveAnimationBlendMode);
  // The slopes of a spline stay as they are.
  expect(values(lean)).toEqual([[0, 2], [5, 0, 5, 5, 2, 5], [true]]);
  expect(values(AnimationUtils.makeClipAdditive(make(), 15))[0]).toEqual([-1, 1]);
  expect(values(AnimationUtils.makeClipAdditive(make(), 15, undefined, 60))[0]).toEqual([-0.5, 1.5]);
  const other = new AnimationClip("rest", -1, [new NumberKeyframeTrack(".level", [0, 1], [10, 20]), new NumberKeyframeTrack(".unknown", [0], [1])]);
  expect(values(AnimationUtils.makeClipAdditive(make(), 30, other))).toEqual([[-18, -16], [5, 1, 5, 5, 3, 5], [true]]);
});

/** Several actions at once: how much each of them has to say, what is added on top, and what is left when they stop. */
import { expect, test } from "bun:test";
import { AnimationClip } from "../core/animation/clip.ts";
import { AnimationMixer } from "../core/animation/mixer.ts";
import {
  BooleanKeyframeTrack,
  NumberKeyframeTrack,
  QuaternionKeyframeTrack,
  StringKeyframeTrack,
  VectorKeyframeTrack,
  type KeyframeTrack,
} from "../core/animation/track.ts";
import { AnimationUtils } from "../core/animation/utils.ts";
import { AdditiveAnimationBlendMode } from "../core/constants.ts";
import { Object3D } from "../core/objects/object3d.ts";

/** The numbers in these tests were worked out with three.js r188. */
const near = (numbers: readonly number[]) => numbers.map((n) => expect.closeTo(n, 9));
const clip = (...tracks: KeyframeTrack[]) => new AnimationClip("", 4, tracks);
/** Says that `level` is this number, all the time. */
const hold = (level: number) => clip(new NumberKeyframeTrack(".level", [0], [level]));
const turned = (...q: number[]) => clip(new QuaternionKeyframeTrack(".quaternion", [0], q));

/** Values, and how much weight each of them has. */
type Voices = Record<number, number>;
test.each<[what: string, normal: Voices, added: Voices, level: number]>([
  ["one alone", { 10: 1 }, {}, 10],
  ["half of one, and half of what was there", { 10: 0.5 }, {}, 8.5],
  ["nothing of one", { 10: 0 }, {}, 7],
  ["more than all of one", { 10: 2 }, {}, 10],
  ["two, and a quarter of what was there", { 10: 0.25, 20: 0.5 }, {}, 14.25],
  ["two that are more than one together", { 10: 1, 20: 3 }, {}, 17.5],
  ["three, and half of what was there", { 10: 0.2, 20: 0.2, 30: 0.1 }, {}, 12.5],
  ["one with something on top", { 10: 1 }, { 3: 0.5 }, 11.5],
  ["something on top of what was there", {}, { 3: 1 }, 10],
  ["two on top of half of one", { 10: 0.5 }, { 3: 1, 4: 0.25 }, 12.5],
])("%s", (_, normal, added, level) => {
  const thing = { level: 7 };
  const mixer = new AnimationMixer(thing);
  for (const [value, weight] of Object.entries(normal)) mixer.clipAction(hold(+value)).setEffectiveWeight(weight).play();
  for (const [value, weight] of Object.entries(added)) mixer.clipAction(hold(+value), undefined, AdditiveAnimationBlendMode).setEffectiveWeight(weight).play();
  mixer.update(1);
  expect(thing.level).toBeCloseTo(level, 12);
});

test("turns are blended the short way round, one after the other", () => {
  const thing = new Object3D();
  thing.quaternion.set(0, 0, 0.6, 0.8);
  const mixer = new AnimationMixer(thing);
  const [a, b, c] = [turned(1, 0, 0, 0), turned(0, 0.6, 0, 0.8), turned(0.5, 0.5, 0.5, 0.5)].map((one) => mixer.clipAction(one));
  const next = () => (mixer.update(0.1), thing.quaternion.toArray());
  a!.setEffectiveWeight(0.25).play();
  b!.setEffectiveWeight(0.5).play();
  expect(next()).toEqual(near([0.403940278056, 0.419787067571, 0.17542933127, 0.793621851221]));
  c!.play();
  expect(next()).toEqual(near([0.518613624009, 0.527368276665, 0.295454426684, 0.604672885646]));
  // The last one takes the place of the one that stops.
  a!.stop();
  expect(next()).toEqual(near([0.354104739274, 0.574260339728, 0.354104739274, 0.647645532589]));
});

test("a clip can say no more than what it adds, and is played on top of another", () => {
  const thing = new Object3D();
  const mixer = new AnimationMixer(thing);
  const half = Math.SQRT1_2;
  const nod = clip(
    new QuaternionKeyframeTrack(".quaternion", [0, 1], [0, 0.6, 0, 0.8, half, 0, 0, half]),
    new VectorKeyframeTrack(".position", [0, 1], [1, 2, 3, 4, 6, 8]),
  );
  expect(AnimationUtils.makeClipAdditive(nod)).toBe(nod);
  mixer.clipAction(clip(new QuaternionKeyframeTrack(".quaternion", [0], [0, 0, 0.6, 0.8]), new VectorKeyframeTrack(".position", [0], [10, 10, 10]))).play();
  const action = mixer.clipAction(nod).play().setEffectiveWeight(0.5);
  const { position, quaternion } = thing;
  mixer.update(0.75);
  // The clip is made of numbers of 32 bits.
  expect(quaternion.toArray()).toEqual([0.3049394, 0, 0.7071499, 0.6379271].map((n) => expect.closeTo(n, 6)));
  expect(position.toArray()).toEqual([11.125, 11.5, 11.875]);
  action.setEffectiveWeight(1);
  mixer.update(0);
  expect(quaternion.toArray()).toEqual([0.570012, 0, 0.7218493, 0.3924537].map((n) => expect.closeTo(n, 6)));
  expect(position.toArray()).toEqual([12.25, 13, 13.75]);
});

test("a property goes back to what it was when nobody moves it any more", () => {
  const thing = new Object3D();
  thing.position.set(1, 2, 3);
  thing.quaternion.set(0, 0.6, 0, 0.8);
  const mixer = new AnimationMixer(thing);
  const a = mixer.clipAction(clip(new VectorKeyframeTrack(".position", [0], [4, 5, 6]))).play();
  const b = mixer.clipAction(clip(new VectorKeyframeTrack(".position", [0], [7, 8, 9]), new QuaternionKeyframeTrack(".quaternion", [0], [0, 0, 0, 1]))).play();
  const now = () => [...thing.position.toArray(), ...thing.quaternion.toArray()];
  mixer.update(1);
  expect(now()).toEqual([5.5, 6.5, 7.5, 0, 0, 0, 1]);
  b.stop();
  // At once what it alone has moved, and the rest with the next picture.
  expect(now()).toEqual([5.5, 6.5, 7.5, 0, 0.6, 0, 0.8]);
  mixer.update(1);
  expect(now()).toEqual([4, 5, 6, 0, 0.6, 0, 0.8]);
  a.stop();
  expect(now()).toEqual([1, 2, 3, 0, 0.6, 0, 0.8]);
  // What it is when an action begins is what it goes back to.
  thing.position.set(0, 0, 0);
  b.play();
  mixer.update(1);
  b.stop();
  expect(now()).toEqual([0, 0, 0, 0, 0.6, 0, 0.8]);
});

test("of words, and of yes and no, whoever has at least half of the weight has the last word", () => {
  const thing = { mood: "calm", awake: false };
  const mixer = new AnimationMixer(thing);
  const say = (mood: string, awake: boolean) => clip(new StringKeyframeTrack(".mood", [0], [mood]), new BooleanKeyframeTrack(".awake", [0], [awake]));
  const [glad, cross] = [mixer.clipAction(say("glad", true)).play(), mixer.clipAction(say("cross", false)).play()];
  const now = (...weights: [number, number]) => {
    [glad, cross].forEach((action, i) => action.setEffectiveWeight(weights[i]!));
    mixer.update(0.1);
    return [thing.mood, thing.awake];
  };
  expect(now(1, 0)).toEqual(["glad", true]);
  expect(now(0.7, 0.3)).toEqual(["glad", true]);
  expect(now(0.5, 0.5)).toEqual(["cross", false]);
  expect(now(0.6, 0)).toEqual(["glad", true]);
  expect(now(0.4, 0)).toEqual(["calm", false]);
  glad.stop();
  cross.stop();
  expect([thing.mood, thing.awake]).toEqual(["calm", false]);
});

/** Something with a level, which says how often it has been set. */
function counted(level: number) {
  const thing = {
    writes: 0,
    get level() {
      return level;
    },
    set level(value: number) {
      thing.writes++;
      level = value;
    },
  };
  return thing;
}

test("only what has changed is written", () => {
  const thing = counted(7);
  const mixer = new AnimationMixer(thing);
  const action = mixer.clipAction(clip(new NumberKeyframeTrack(".level", [0, 1, 2, 4], [7, 7, 9, 9]))).play();
  const writes = Array.from({ length: 8 }, () => {
    const before = thing.writes;
    mixer.update(0.5);
    return thing.writes - before;
  });
  expect(writes).toEqual([0, 0, 1, 1, 0, 0, 0, 1]);
  action.paused = true;
  mixer.update(0.5);
  expect(thing.writes).toBe(3);
});

test("what two clips agree on is left alone while one takes over from the other", () => {
  // A tenth cannot be written down exactly, so parts of it would not add up to it again.
  const tenth = Math.fround(0.1);
  const thing = counted(tenth);
  const mixer = new AnimationMixer(thing);
  const first = mixer.clipAction(hold(tenth)).play();
  const second = mixer.clipAction(clip(new NumberKeyframeTrack(".level", [0, 1, 4], [tenth, tenth, tenth]))).play();
  second.crossFadeFrom(first, 1);
  for (let i = 0; i < 70; i++) mixer.update(1 / 60);
  expect([first.enabled, second.getEffectiveWeight(), thing.writes]).toEqual([false, 1, 0]);
});

test("a property may be moved by one clip and held by another", () => {
  const thing = { a: 0, b: 0, c: 0 };
  const mixer = new AnimationMixer(thing);
  const track = (name: keyof typeof thing, ...values: number[]) => new NumberKeyframeTrack(`.${name}`, values.length > 1 ? [0, 4] : [0], values);
  mixer
    .clipAction(clip(track("a", 0, 4), track("b", 2)))
    .setEffectiveWeight(0.5)
    .play();
  const other = mixer
    .clipAction(clip(track("a", 8), track("b", 0, 8), track("c", 5)))
    .setEffectiveWeight(0.5)
    .play();
  const next = () => (mixer.update(0.5), { ...thing });
  expect(next()).toEqual({ a: 4.25, b: 1.5, c: 2.5 });
  expect(next()).toEqual({ a: 4.5, b: 2, c: 2.5 });
  expect(next()).toEqual({ a: 4.75, b: 2.5, c: 2.5 });
  const third = mixer
    .clipAction(clip(track("c", 1)))
    .setEffectiveWeight(0.5)
    .play();
  expect(next()).toEqual({ a: 5, b: 3, c: 3 });
  expect(next()).toEqual({ a: 5.25, b: 3.5, c: 3 });
  third.stop();
  other.setEffectiveWeight(0.25);
  expect(next()).toEqual({ a: expect.closeTo(3.5, 9), b: 2.5, c: 1.25 });
  expect(next()).toEqual({ a: expect.closeTo(3.75, 9), b: 2.75, c: 1.25 });
});

test("what never moves in a clip is there as well, also when another action has come and gone", () => {
  const thing = Object.assign(new Object3D(), { level: 7 });
  const mixer = new AnimationMixer(thing);
  mixer
    .clipAction(clip(new NumberKeyframeTrack(".level", [0, 4], [0, 4]), new VectorKeyframeTrack(".position", [0, 1, 4], [1, 2, 3, 1, 2, 3, 1, 2, 3])))
    .play();
  const other = mixer.clipAction(clip(new VectorKeyframeTrack(".position", [0, 4], [5, 5, 5, 5, 5, 5])));
  const next = () => (mixer.update(1), [thing.level, ...thing.position.toArray()]);
  expect(next()).toEqual([1, 1, 2, 3]);
  expect(next()).toEqual([2, 1, 2, 3]);
  other.play();
  expect(next()).toEqual([3, 3, 3.5, 4]);
  other.stop();
  expect(next()).toEqual([0, 1, 2, 3]);
});

test("one mixer can move several things, each with actions of its own", () => {
  const things = [{ level: 7 }, { level: 8 }, { level: 9 }] as const;
  const mixer = new AnimationMixer(things[0]);
  const rise = clip(new NumberKeyframeTrack(".level", [0, 4], [0, 4]));
  const actions = things.map((thing) => mixer.clipAction(rise, thing));
  actions[0]!.play();
  actions[1]!.play().time = 2;
  mixer.update(1);
  expect(things.map(({ level }) => level)).toEqual([1, 3, 9]);
  actions[0]!.stop();
  actions[2]!.play();
  mixer.update(0.5);
  expect(things.map(({ level }) => level)).toEqual([7, 3.5, 0.5]);
});

test("two tracks of one clip that move the same property meet in the middle", () => {
  const thing = { level: 7 };
  const mixer = new AnimationMixer(thing);
  mixer.clipAction(clip(new NumberKeyframeTrack(".level", [0], [2]), new NumberKeyframeTrack(".level", [0, 4], [4, 8]))).play();
  const seen = [1, 1].map((step) => (mixer.update(step), thing.level));
  expect(seen).toEqual([3.5, 4]);
});

test("a clip may get other tracks, which are played from the next start on", () => {
  const thing = { level: 7, size: 1 };
  const mixer = new AnimationMixer(thing);
  const own = hold(3);
  const action = mixer.clipAction(own).play();
  mixer.update(1);
  own.tracks.push(new NumberKeyframeTrack(".size", [0], [5]));
  own.tracks[0]!.values = Float32Array.of(4);
  action.stop().play();
  mixer.update(1);
  expect(thing).toEqual({ level: 4, size: 5 });
  // Numbers in a list that is there already are only looked at again when the clip is new to the mixer.
  own.tracks[0]!.values[0] = 6;
  mixer.uncacheClip(own);
  mixer.clipAction(own).play();
  mixer.update(1);
  expect(thing).toEqual({ level: 6, size: 5 });
  mixer.stopAllAction();
  expect(thing).toEqual({ level: 7, size: 1 });
});

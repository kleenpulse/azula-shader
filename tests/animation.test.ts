/** Actions: when a clip is played, how fast, how often and how much of it, and what a mixer tells of that. */
import { expect, test } from "bun:test";
import type { AnimationAction } from "../core/animation/action.ts";
import { AnimationClip } from "../core/animation/clip.ts";
import { AnimationMixer } from "../core/animation/mixer.ts";
import { NumberKeyframeTrack } from "../core/animation/track.ts";
import { AdditiveAnimationBlendMode, LoopOnce, LoopPingPong, LoopRepeat, NormalAnimationBlendMode } from "../core/constants.ts";

/** The numbers in these tests were worked out with three.js r188. */
const near = (numbers: readonly number[]) => numbers.map((n) => expect.closeTo(n, 9));
/** A clip in which `level` goes up evenly from 0. */
const rise = (name = "rise", seconds = 2, top = seconds * 10) => new AnimationClip(name, seconds, [new NumberKeyframeTrack(".level", [0, seconds], [0, top])]);
/** Something whose `level` is 7 as long as nobody moves it. */
function stage() {
  const thing = { level: 7 };
  return { thing, mixer: new AnimationMixer(thing) };
}

const clamped = (action: AnimationAction) => (action.clampWhenFinished = true);
test.each<[how: string, settle: (action: AnimationAction) => unknown, seen: string]>([
  ["over and over", () => {}, "7.5, 15, 2.5 loop 1, 10, 17.5, 5 loop 1, 12.5, 0 loop 1"],
  ["backwards", (a) => (a.timeScale = -1), "12.5 loop -1, 5, 17.5 loop -1, 10, 2.5, 15 loop -1, 7.5, 0"],
  ["twice", (a) => a.setLoop(LoopRepeat, 2), "7.5, 15, 2.5 loop 1, 10, 17.5, 7 finished 1, 7, 7"],
  ["twice, and stays", (a) => clamped(a.setLoop(LoopRepeat, 2)), "7.5, 15, 2.5 loop 1, 10, 17.5, 20 finished 1, 20, 20"],
  ["once", (a) => a.setLoop(LoopOnce), "7.5, 15, 7 finished 1, 7, 7, 7, 7, 7"],
  ["once, and stays", (a) => clamped(a.setLoop(LoopOnce)), "7.5, 15, 20 finished 1, 20, 20, 20, 20, 20"],
  ["once from the end", (a) => clamped(Object.assign(a.setLoop(LoopOnce), { time: 2, timeScale: -1 })), "12.5, 5, 0 finished -1, 0, 0, 0, 0, 0"],
  ["to and fro", (a) => a.setLoop(LoopPingPong), "7.5, 15, 17.5 loop 1, 10, 2.5, 5 loop 1, 12.5, 20 loop 1"],
  ["to and fro, backwards", (a) => (a.setLoop(LoopPingPong).timeScale = -1), "12.5 loop -1, 5, 2.5 loop -1, 10, 17.5, 15 loop -1, 7.5, 0"],
  // three.js shows the wrong end for one picture here, and the right one from then on.
  ["there and back", (a) => clamped(a.setLoop(LoopPingPong, 2)), "7.5, 15, 17.5 loop 1, 10, 2.5, 0 finished 1, 0, 0"],
  ["there, back and there", (a) => clamped(a.setLoop(LoopPingPong, 3)), "7.5, 15, 17.5 loop 1, 10, 2.5, 5 loop 1, 12.5, 20 finished 1"],
])("a clip is played %s", (_, settle, seen) => {
  const { thing, mixer } = stage();
  settle(mixer.clipAction(rise()).play());
  const news: string[] = [];
  mixer.addEventListener("loop", ({ loopDelta }) => news.push(`loop ${loopDelta}`));
  mixer.addEventListener("finished", ({ direction }) => news.push(`finished ${direction}`));
  expect(Array.from({ length: 8 }, () => [mixer.update(0.75) && thing.level, ...news.splice(0)].join(" ")).join(", ")).toBe(seen);
});

test("a step may go through several rounds at once", () => {
  const { thing, mixer } = stage();
  const rounds: number[] = [];
  mixer.clipAction(rise()).play();
  mixer.addEventListener("loop", ({ loopDelta }) => rounds.push(loopDelta));
  mixer.update(4.5);
  mixer.update(-8.5);
  expect([thing.level, ...rounds]).toEqual([0, 2, -4]);
});

test("an action runs as long as its time goes on, and is scheduled as long as it is not stopped", () => {
  const { mixer } = stage();
  const action = mixer.clipAction(rise("rise", 20));
  const state = (change: Partial<AnimationAction> = {}) => {
    Object.assign(action, change);
    return [action.isRunning(), action.isScheduled()];
  };
  expect(state()).toEqual([false, false]);
  action.play();
  expect(state()).toEqual([true, true]);
  expect(state({ paused: true })).toEqual([false, true]);
  expect(state({ paused: false, timeScale: 0 })).toEqual([false, true]);
  expect(state({ timeScale: 1, enabled: false })).toEqual([false, true]);
  expect(state({ enabled: true })).toEqual([true, true]);
  action.startAt(5);
  expect(state()).toEqual([false, true]);
  mixer.update(6);
  expect([...state(), action.time]).toEqual([true, true, 1]);
  action.stop();
  expect([...state(), action.time]).toEqual([false, false, 0]);
});

test("what is paused stays as it is, and what is not enabled lets go", () => {
  const { thing, mixer } = stage();
  const action = mixer.clipAction(rise()).play();
  mixer.update(1);
  action.paused = true;
  mixer.update(0.5);
  expect([thing.level, action.time, action.getEffectiveTimeScale(), action.getEffectiveWeight()]).toEqual([10, 1, 0, 1]);
  Object.assign(action, { paused: false, enabled: false });
  mixer.update(0.5);
  expect([thing.level, action.time, action.getEffectiveWeight()]).toEqual([7, 1, 0]);
  action.enabled = true;
  mixer.update(0.5);
  expect([thing.level, action.time]).toEqual([15, 1.5]);
});

test("until its time has come, an action shows its first moment", () => {
  const { thing, mixer } = stage();
  const action = mixer.clipAction(rise()).startAt(1).play();
  const seen = Array.from({ length: 4 }, () => (mixer.update(0.4), [thing.level, action.time]));
  // prettier-ignore
  expect(seen).toEqual([[0, 0], [0, 0], [2, 0.2], [6, 0.6]].map(near));
});

test("the clock of a mixer can run at another speed, stand still or be set", () => {
  const { thing, mixer } = stage();
  const [rising, waiting] = [mixer.clipAction(rise("a", 4)).play(), mixer.clipAction(rise("b"))];
  mixer.timeScale = 0.5;
  mixer.update(1);
  expect([mixer.time, rising.time, thing.level]).toEqual([0.5, 0.5, 5]);
  mixer.timeScale = 0;
  mixer.update(1);
  expect([mixer.time, thing.level]).toEqual([0.5, 5]);
  mixer.timeScale = 1;
  waiting.time = 0.25;
  expect(mixer.setTime(5)).toBe(mixer);
  // As if all of it had begun at 0. The clip is a second into its second round.
  expect([mixer.time, rising.time, thing.level, waiting.time]).toEqual([5, 1, 10, 0]);
});

test("one action takes over from another, in step with it", () => {
  const { thing, mixer } = stage();
  const [walk, run] = [mixer.clipAction(rise("walk", 2, 20)).play(), mixer.clipAction(rise("run", 1, 100)).play()];
  run.setEffectiveWeight(0);
  mixer.update(0.5);
  expect(walk.crossFadeTo(run.reset().setEffectiveWeight(1), 1, true)).toBe(run);
  const rows = Array.from({ length: 6 }, () => {
    mixer.update(0.25);
    return [thing.level, walk.getEffectiveWeight(), run.getEffectiveWeight(), walk.getEffectiveTimeScale(), run.getEffectiveTimeScale(), walk.time, run.time];
  });
  expect(rows).toEqual(
    [
      [10, 0.75, 0.25, 1.25, 0.625, 0.8125, 0.15625],
      [23.125, 0.5, 0.5, 1.5, 0.75, 1.1875, 0.34375],
      [46.25, 0.25, 0.75, 1.75, 0.875, 1.625, 0.5625],
      [81.25, 0, 1, 2, 1, 0.125, 0.8125],
      [6.25, 0, 1, 1, 1, 0.375, 0.0625],
      [31.25, 0, 1, 1, 1, 0.375, 0.3125],
    ].map(near),
  );
  expect([walk.enabled, walk.isRunning(), walk.isScheduled(), walk.timeScale, run.timeScale]).toEqual([false, false, true, 1, 1]);
});

test("a fade can be stopped half-way, and setting the weight ends it", () => {
  const { thing, mixer } = stage();
  const action = mixer
    .clipAction(rise("rise", 100, 0))
    .play()
    .fadeIn(1);
  mixer.update(0.25);
  expect([action.getEffectiveWeight(), thing.level]).toEqual([0.25, 5.25]);
  action.stopFading();
  mixer.update(0.25);
  expect(action.getEffectiveWeight()).toBe(1);
  action.fadeOut(1).setEffectiveWeight(0.5);
  mixer.update(0.75);
  expect([action.getEffectiveWeight(), thing.level]).toEqual([0.5, 3.5]);
  action.enabled = false;
  expect(action.setEffectiveWeight(1).getEffectiveWeight()).toBe(0);
});

test("an action gets faster little by little, and runs down", () => {
  const { mixer } = stage();
  const action = mixer.clipAction(rise("rise", 10)).play().warp(1, 3, 1);
  const step = () => (mixer.update(0.25), [action.time, action.getEffectiveTimeScale()]);
  // prettier-ignore
  expect(Array.from({ length: 5 }, step)).toEqual([[0.375, 1.5], [0.875, 2], [1.5, 2.5], [2.25, 3], [3, 3]].map(near));
  expect(action.timeScale).toBe(3);
  action.halt(0.5);
  // prettier-ignore
  expect(Array.from({ length: 3 }, step)).toEqual([[3.375, 1.5], [3.375, 0], [3.375, 0]].map(near));
  expect(action.paused).toBe(true);
  // To go on, it has to be told how fast.
  action.paused = false;
  action.setEffectiveTimeScale(2);
  expect(step()).toEqual(near([3.875, 2]));
});

test("an action can be made to last as long, or to be where another one is", () => {
  const { mixer } = stage();
  const [a, b] = [mixer.clipAction(rise("a", 2)).play(), mixer.clipAction(rise("b", 2)).play()];
  expect(a.setDuration(8).timeScale).toBe(0.25);
  mixer.update(1);
  expect([a.time, b.time]).toEqual([0.25, 1]);
  b.syncWith(a);
  mixer.update(1);
  expect([a.time, b.time, b.timeScale]).toEqual([0.5, 0.5, 0.25]);
});

test("a mixer has one action for a clip on an object, and another one if it is to be blended in another way", () => {
  const { thing, mixer } = stage();
  const clip = rise();
  const action = mixer.clipAction(clip);
  expect([action.getClip(), action.getMixer(), action.getRoot(), action.blendMode]).toEqual([clip, mixer, thing, NormalAnimationBlendMode]);
  expect(mixer.clipAction(clip)).toBe(action);
  expect(mixer.existingAction(clip)).toBe(action);
  const other = { level: 1 };
  expect(mixer.existingAction(clip, other)).toBeNull();
  expect(mixer.clipAction(clip, other).getRoot()).toBe(other);
  const added = mixer.clipAction(clip, undefined, AdditiveAnimationBlendMode);
  expect(added).not.toBe(action);
  expect([added.blendMode, mixer.existingAction(clip) === added]).toEqual([AdditiveAnimationBlendMode, true]);
});

test("a clip can be named if the object has a list of them", () => {
  const clip = rise("walk");
  const mixer = new AnimationMixer(Object.assign({ level: 0 }, { animations: [rise("run"), clip] }));
  expect(mixer.clipAction("walk")!.getClip()).toBe(clip);
  expect(mixer.existingAction("walk")).toBe(mixer.clipAction(clip));
  expect([mixer.clipAction("fly"), mixer.existingAction("fly"), mixer.existingAction("run")]).toEqual([null, null, null]);
});

test("what is forgotten is stopped, and can be begun again", () => {
  const { thing, mixer } = stage();
  const [a, b] = [rise("a"), rise("b")];
  const other = { level: 3 };
  const play = () => [mixer.clipAction(a).play(), mixer.clipAction(b).play(), mixer.clipAction(a, other).play()] as const;
  const known = () => [mixer.existingAction(a), mixer.existingAction(b), mixer.existingAction(a, other)].map((action) => action !== null);
  const [first] = play();
  mixer.update(1);
  mixer.uncacheClip(a);
  expect([thing.level, other.level, first.isScheduled(), ...known()]).toEqual([10, 3, false, false, true, false]);
  mixer.uncacheAction(b);
  expect([thing.level, ...known()]).toEqual([7, false, false, false]);
  play();
  mixer.update(1);
  mixer.uncacheRoot(other);
  expect([thing.level, other.level, ...known()]).toEqual([10, 3, true, true, false]);
  mixer.uncacheRoot(thing);
  expect(known()).toEqual([false, false, false]);
  // Whoever still has the action can go on with it.
  first.play();
  mixer.update(0.5);
  expect([thing.level, ...known()]).toEqual([15, true, false, false]);
});

test("stopping everything puts everything back", () => {
  const { thing, mixer } = stage();
  const actions = ["a", "b", "c"].map((name) => mixer.clipAction(rise(name)).play());
  mixer.update(1);
  expect(mixer.stopAllAction()).toBe(mixer);
  expect([thing.level, ...actions.map((action) => action.isScheduled())]).toEqual([7, false, false, false]);
  mixer.update(1);
  expect(thing.level).toBe(7);
});

test("events come when everything has been moved, so a listener may start and stop whatever it likes", () => {
  const { thing, mixer } = stage();
  const jump = mixer.clipAction(rise("jump", 1)).setLoop(LoopOnce).play();
  const walk = mixer.clipAction(rise("walk", 4));
  const seen: unknown[] = [];
  mixer.addEventListener("finished", ({ action, target }) => {
    seen.push(action, target, thing.level);
    action.stop();
    walk.play();
  });
  mixer.update(1);
  mixer.update(0.5);
  expect(seen).toEqual([jump, mixer, 7]);
  expect([thing.level, walk.time]).toEqual([5, 0.5]);
});

test("a clip that takes no time stands still, however often it is repeated", () => {
  const { thing, mixer } = stage();
  let rounds = 0;
  mixer.addEventListener("loop", () => rounds++);
  const action = mixer.clipAction(new AnimationClip("pose", -1, [new NumberKeyframeTrack(".level", [0], [3])])).play();
  mixer.update(0.5);
  mixer.update(0.5);
  expect([thing.level, action.time, rounds]).toEqual([3, 0, 0]);
});

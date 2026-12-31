/** Several things that move as one, and the two classes for whoever mixes values without a mixer. */
import { afterAll, beforeEach, expect, spyOn, test } from "bun:test";
import {
  AnimationClip,
  AnimationMixer,
  AnimationObjectGroup,
  BezierInterpolant,
  BooleanKeyframeTrack,
  CubicInterpolant,
  DiscreteInterpolant,
  LinearInterpolant,
  NumberKeyframeTrack,
  PropertyBinding,
  PropertyMixer,
  QuaternionKeyframeTrack,
  QuaternionLinearInterpolant,
  StringKeyframeTrack,
  VectorKeyframeTrack,
} from "../core/animation/index.ts";
import { MeshBasicMaterial } from "../core/materials/kinds.ts";
import { Group } from "../core/objects/group.ts";
import { Mesh } from "../core/objects/mesh.ts";
import { Object3D } from "../core/objects/object3d.ts";

const warned = spyOn(console, "warn");
beforeEach(() => void warned.mockClear().mockImplementation(() => {}));
afterAll(() => warned.mockRestore());

const things = (count: number) => Array.from({ length: count }, () => new Mesh(undefined, new MeshBasicMaterial()));
/** Goes from 0 to 10 in ten seconds. */
const walk = new AnimationClip("walk", 10, [
  new VectorKeyframeTrack(".position", [0, 10], [0, 0, 0, 10, 0, 0]),
  new QuaternionKeyframeTrack(".quaternion", [0, 10], [0, 0, 0, 1, 0, 0, 1, 0]),
  new NumberKeyframeTrack(".material.opacity", [0, 10], [1, 0]),
  new BooleanKeyframeTrack(".visible", [0, 5], [true, false]),
]);

test("one action moves everything in a group", () => {
  const all = things(3);
  const mixer = new AnimationMixer(new AnimationObjectGroup(...all));
  mixer.clipAction(walk).play();
  mixer.update(4);
  for (const { position, quaternion, material, visible } of all) {
    expect([position.x, material.opacity, visible]).toEqual([expect.closeTo(4, 5), expect.closeTo(0.6, 5), true]);
    expect(2 * Math.acos(quaternion.w)).toBeCloseTo(0.4 * Math.PI, 5);
  }
  mixer.update(2);
  expect(all.map(({ visible }) => visible)).toEqual([false, false, false]);
  mixer.stopAllAction();
  expect(all.map(({ position, visible }) => [position.x, visible])).toEqual(Array(3).fill([0, true]));
});

test("whoever joins has what the others have right away, and whoever leaves stays where it is", () => {
  const all = things(3);
  const [a, b, c] = [all[0]!, all[1]!, all[2]!];
  const group = new AnimationObjectGroup(a, b);
  const mixer = new AnimationMixer(group);
  mixer.clipAction(walk).play();
  mixer.update(6);
  group.add(c);
  // Its place is there before the next picture, and so is what does not change any more.
  expect([c.position.x, c.visible]).toEqual([expect.closeTo(6, 5), false]);
  group.remove(a);
  mixer.update(1);
  expect([a, b, c].map(({ position }) => Math.round(position.x))).toEqual([6, 7, 7]);
  expect(group.stats).toEqual({ objects: { total: 3, inUse: 2 }, bindingsPerObject: 4 });
  group.uncache(a);
  expect(group.stats.objects).toEqual({ total: 2, inUse: 2 });
  group.add(a);
  expect(Math.round(a.position.x)).toBe(7);
});

test("names of tracks are looked up in each thing of a group", () => {
  const cars = things(2).map((wheel) => new Group().add(Object.assign(wheel, { name: "wheel" })));
  const mixer = new AnimationMixer(new AnimationObjectGroup(...cars));
  mixer.clipAction(new AnimationClip("", 1, [new NumberKeyframeTrack("wheel.position[y]", [0], [3])])).play();
  mixer.update(0.5);
  expect(cars.map(({ children }) => children[0]!.position.y)).toEqual([3, 3]);
});

test("a mixer says how much there is and how much of it moves", () => {
  const mixer = new AnimationMixer(new Object3D());
  const { stats } = mixer;
  const step = mixer.clipAction(
    new AnimationClip("", 1, [new VectorKeyframeTrack(".position", [0], [1, 2, 3]), new BooleanKeyframeTrack(".visible", [0], [true])]),
  );
  expect([stats.actions.total, stats.actions.inUse, stats.bindings.total, stats.bindings.inUse]).toEqual([1, 0, 2, 0]);
  step.play();
  expect([stats.actions.inUse, stats.bindings.inUse, stats.controlInterpolants.total]).toEqual([1, 2, 0]);
  step.stop();
  expect([stats.actions.inUse, stats.bindings.inUse]).toEqual([0, 0]);
});

test("a binding reads and writes the property that a name means", () => {
  const mesh = things(1)[0]!;
  const root = new Group().add(Object.assign(mesh, { name: "arm" }));
  mesh.position.set(1, 2, 3);
  const binding = PropertyBinding.create(root, "arm.position");
  expect(binding.node).toBe(mesh);
  expect(binding.parsedPath).toMatchObject({ nodeName: "arm", propertyName: "position" });
  const list: number[] = [0, 0, 0, 0];
  binding.getValue(list, 1);
  expect(list).toEqual([0, 1, 2, 3]);
  binding.setValue([9, 8, 7, 6], 1);
  expect(mesh.position.toArray()).toEqual([8, 7, 6]);
  // Another one stands in its place by now.
  const other = Object.assign(new Object3D(), { name: "arm" });
  root.remove(mesh).add(other);
  binding.unbind();
  binding.setValue([5, 5, 5], 0);
  expect([mesh.position.x, other.position.x]).toEqual([8, 5]);
});

test("a mixer for one property weighs what comes in, and gives back what was there at first", () => {
  const mesh = things(1)[0]!;
  mesh.position.set(10, 0, 0);
  const mixer = new PropertyMixer(PropertyBinding.create(mesh, ".position"), "vector", 3);
  const say = (x: number) => mixer.buffer.fill(x, 0, 3);
  mixer.saveOriginalState();
  say(2);
  mixer.accumulate(0, 0.25);
  say(6);
  mixer.accumulate(0, 0.25);
  say(1);
  mixer.accumulateAdditive(0.5);
  mixer.apply(0);
  // Half of it is said, a half of what was there is left, and a half of 1 comes on top.
  expect(mesh.position.toArray()).toEqual([4 * 0.5 + 10 * 0.5 + 0.5, 2.5, 2.5]);
  mixer.restoreOriginalState();
  expect(mesh.position.toArray()).toEqual([10, 0, 0]);
});

test("turns are mixed the short way round, and words go to whoever has at least half of the weight", () => {
  const mesh = things(1)[0]!;
  const turns = new PropertyMixer(PropertyBinding.create(mesh, ".quaternion"), "quaternion", 4);
  turns.saveOriginalState();
  [0, 0, Math.SQRT1_2, Math.SQRT1_2].forEach((n, i) => (turns.buffer[i] = n));
  turns.accumulate(1, 0.5);
  turns.apply(1);
  expect(mesh.rotation.z).toBeCloseTo(Math.PI / 4, 10);
  const names = new PropertyMixer(PropertyBinding.create(mesh, ".name"), "string", 1);
  names.saveOriginalState();
  names.buffer[0] = "a";
  names.accumulate(0, 0.6);
  names.buffer[0] = "b";
  names.accumulate(0, 0.4);
  names.apply(0);
  expect(mesh.name).toBe("a");
});

test("a track hands out something to read it with for every way between its keys", () => {
  const track = new NumberKeyframeTrack(".x", [0, 1, 2], [0, 10, 0]);
  const at = (reader: { evaluate(time: number): ArrayLike<unknown> }, time: number) => reader.evaluate(time)[0] as number;
  const readers = [
    track.InterpolantFactoryMethodDiscrete(),
    track.InterpolantFactoryMethodLinear(),
    track.InterpolantFactoryMethodSmooth(),
    track.InterpolantFactoryMethodBezier(),
  ];
  expect(readers.map(({ constructor }) => constructor as unknown)).toEqual([DiscreteInterpolant, LinearInterpolant, CubicInterpolant, BezierInterpolant]);
  expect(readers.slice(0, 2).map((reader) => at(reader, 0.5))).toEqual([0, 5]);
  expect(new QuaternionKeyframeTrack(".q", [0], [0, 0, 0, 1]).InterpolantFactoryMethodLinear()).toBeInstanceOf(QuaternionLinearInterpolant);
  expect([track.TimeBufferType, track.ValueBufferType]).toEqual([Float32Array, Float32Array]);
  expect(new StringKeyframeTrack(".name", [0], ["a"]).ValueBufferType as unknown).toBe(Array);
});

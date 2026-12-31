/** Things in a scene: where they are, what is in what, and when their matrices are worked out again. */
import { expect, spyOn, test } from "bun:test";
import { BufferGeometry } from "../core/geometry/geometry.ts";
import { Euler } from "../core/math/euler.ts";
import { Matrix4 } from "../core/math/matrix4.ts";
import { Quaternion } from "../core/math/quaternion.ts";
import { Vector3 } from "../core/math/vector3.ts";
import { PerspectiveCamera } from "../core/objects/camera.ts";
import { Group } from "../core/objects/group.ts";
import { Layers } from "../core/objects/layers.ts";
import { SpotLight } from "../core/objects/lights.ts";
import { Mesh } from "../core/objects/mesh.ts";
import { Object3D } from "../core/objects/object3d.ts";
import { PLACE, places } from "../core/objects/places.ts";
import { Scene } from "../core/objects/scene.ts";
import { watchOf } from "../core/objects/watch.ts";

const QUARTER = Math.PI / 2;
const X = new Vector3(1, 0, 0);
const Y = new Vector3(0, 1, 0);

/** The numbers in these tests were worked out with three.js r188. */
const near = (numbers: readonly number[]) => numbers.map((n) => expect.closeTo(n, 9));
const position = (o: Object3D) => o.getWorldPosition(new Vector3()).toArray();
const direction = (o: Object3D) => o.getWorldDirection(new Vector3()).toArray();
const named = (name: string, ...inside: Object3D[]) => {
  const o = new Object3D().add(...inside);
  o.name = name;
  return o;
};

test("rotation and quaternion follow each other", () => {
  const o = new Object3D();
  o.rotation.set(-0.5, 0.25, 2, "YXZ");
  expect(o.quaternion.toArray()).toEqual(near([-0.030981201449, 0.271826861275, 0.825615993442, 0.493465859021]));
  // The same angles, one after the other in another order, are another turn.
  o.rotation.order = "ZYX";
  expect(o.quaternion.toArray()).toEqual(near([-0.234278736524, -0.141291015165, 0.825615993442, 0.493465859021]));
  o.quaternion.set(0.1, 0.2, 0.3, 0.9).normalize();
  const { x, y, z, order } = o.rotation;
  expect([x, y, z]).toEqual(near([0.339292614454, 0.321288589265, 0.698999614039]));
  expect(order).toBe("ZYX");
  // Angles stay what they were set to, however far round they go.
  o.rotation.set(4, 0, -7);
  expect([o.rotation.x, o.rotation.z]).toEqual([4, -7]);
});

/** Three things, each in the one before, that count how often their place in the world is worked out. */
function chain(auto: boolean) {
  class Counted extends Matrix4 {
    times = 0;
    override copy(m: Matrix4): this {
      this.times++;
      return super.copy(m);
    }
    override multiplyMatrices(a: Matrix4, b: Matrix4): this {
      this.times++;
      return super.multiplyMatrices(a, b);
    }
  }
  const all = [new Object3D(), new Object3D(), new Object3D()] as const;
  all[0].add(all[1].add(all[2]));
  const worlds = all.map((o) => (o.matrixWorld = new Counted()));
  for (const o of all) o.matrixAutoUpdate = auto;
  return { top: all[0], middle: all[1], end: all[2], times: () => worlds.map((m) => m.times) };
}

test.each<[what: string, auto: boolean, act: (c: ReturnType<typeof chain>) => unknown, times: number[]]>([
  ["what follows its position is worked out every time", true, (c) => c.top.updateMatrixWorld(), [1, 1, 1]],
  ["what does not, only after a change", false, (c) => c.top.updateMatrixWorld(), [0, 0, 0]],
  ["or by force", false, (c) => c.top.updateMatrixWorld(true), [1, 1, 1]],
  ["a change goes down", false, (c) => (c.middle.updateMatrix(), c.top.updateMatrixWorld()), [0, 1, 1]],
  ["the flag alone is enough", false, (c) => ((c.middle.matrixWorldNeedsUpdate = true), c.top.updateMatrixWorld()), [0, 1, 1]],
  ["one in the middle that follows", false, (c) => ((c.middle.matrixAutoUpdate = true), c.top.updateMatrixWorld()), [0, 1, 1]],
  ["one whose place in the world is set by hand", true, (c) => ((c.middle.matrixWorldAutoUpdate = false), c.top.updateMatrixWorld()), [1, 0, 1]],
  ["from the end up to the top", true, (c) => c.end.updateWorldMatrix(true, false), [1, 1, 1]],
  ["from the end up, after a change at the top", false, (c) => (c.top.updateMatrix(), c.end.updateWorldMatrix(true, false)), [1, 1, 1]],
  ["from the end up, after no change", false, (c) => c.end.updateWorldMatrix(true, false), [0, 0, 0]],
  ["the end alone", false, (c) => (c.top.updateMatrix(), c.end.updateWorldMatrix(false, false)), [0, 0, 0]],
  ["the end alone, by force", false, (c) => c.end.updateWorldMatrix(false, false, true), [0, 0, 1]],
  ["the top alone", true, (c) => c.top.updateWorldMatrix(true, false), [1, 0, 0]],
  ["from the middle down", true, (c) => c.middle.updateWorldMatrix(false, true), [0, 1, 1]],
  ["from the middle up and down", false, (c) => (c.top.updateMatrix(), c.middle.updateWorldMatrix(true, true)), [1, 1, 1]],
  ["from the top down", false, (c) => (c.top.updateMatrix(), c.top.updateWorldMatrix(false, true)), [1, 1, 1]],
  ["one alone, if nothing else is said", true, (c) => c.middle.updateWorldMatrix(), [0, 1, 0]],
  ["attaching something", true, (c) => c.middle.attach(new Object3D()), [1, 1, 0]],
  ["attaching it to something else", true, (c) => new Object3D().attach(c.end), [1, 1, 1]],
])("%s", (_, auto, act, times) => {
  const c = chain(auto);
  const answer = act(c);
  expect(c.times()).toEqual(times);
  // `updateWorldMatrix` says whether it had to do anything, so that the one below knows.
  if (typeof answer === "boolean") expect(answer).toBe(times.includes(1));
  [c.top, c.middle, c.end].forEach((o, i) => times[i] && expect(o.matrixWorldNeedsUpdate).toBe(false));
});

test.each<[what: string, ask: (o: Object3D) => unknown]>([
  ["where it is", position],
  ["where it points", direction],
  ["how it is turned", (o) => o.getWorldQuaternion(new Quaternion())],
  ["how big it is", (o) => o.getWorldScale(new Vector3())],
  ["where one of its points is", (o) => o.localToWorld(new Vector3())],
  ["what is where in it", (o) => o.worldToLocal(new Vector3())],
  ["it to look somewhere", (o) => o.lookAt(1, 2, 3)],
])("asked for %s, a thing and all above it are brought up to date, and nothing below", (_, ask) => {
  const { middle, times } = chain(true);
  ask(middle);
  expect(times()).toEqual([1, 1, 0]);
});

test("what is in something whose place in the world is set by hand goes along with it", () => {
  const { top, middle, end } = chain(true);
  middle.matrixWorldAutoUpdate = false;
  middle.matrixWorld.makeTranslation(5, 0, 0);
  end.position.x = 1;
  top.updateMatrixWorld();
  expect(end.matrixWorld.elements[12]).toBe(6);
  expect(middle.matrixWorldNeedsUpdate).toBe(false);
});

test("a matrix that is made by hand stays as it is", () => {
  const o = new Object3D();
  o.matrixAutoUpdate = false;
  o.matrix.makeTranslation(3, 0, 0);
  o.position.set(9, 9, 9);
  o.updateMatrixWorld();
  expect(position(o)).toEqual([0, 0, 0]);
  o.matrixWorldNeedsUpdate = true;
  o.updateMatrixWorld();
  expect(position(o)).toEqual([3, 0, 0]);
  expect(o.matrixWorldNeedsUpdate).toBe(false);
});

test("a thing turns about its pivot", () => {
  const door = new Object3D();
  door.position.set(5, 0, 0);
  door.pivot = new Vector3(1, 0, 0);
  door.rotation.y = QUARTER;
  door.scale.setScalar(2);
  const hinge = () => new Vector3(1, 0, 0).applyMatrix4(door.matrixWorld).toArray();
  const corner = () => new Vector3(0, 0, 0).applyMatrix4(door.matrixWorld).toArray();
  door.updateMatrixWorld();
  // The hinge is where it would be if nobody had turned the door.
  expect(hinge()).toEqual(near([6, 0, 0]));
  expect(corner()).toEqual(near([6, 0, 2]));
  // It may be moved without a word.
  door.pivot.x = 0;
  door.updateMatrixWorld();
  expect(corner()).toEqual(near([5, 0, 0]));
  const copy = door.clone();
  expect(copy.pivot).toEqual(door.pivot);
  expect(copy.pivot).not.toBe(door.pivot);
  door.pivot = null;
  door.updateMatrixWorld();
  expect(corner()).toEqual(near([5, 0, 0]));
});

test("the card hears of something that has never moved and whose matrix is made by hand", () => {
  const scene = new Scene();
  const still = new Mesh();
  still.matrixAutoUpdate = false;
  scene.add(still);
  watchOf(scene).settle();
  expect([...places.numbers.subarray(still._line * PLACE, still._line * PLACE + 12)]).toEqual([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0]);
});

test("things in things", () => {
  const top = new Group();
  const arm = new Group();
  const hand = new Object3D();
  top.position.set(1, 2, 3);
  top.rotation.set(0.3, -0.8, 1.1);
  top.scale.setScalar(2);
  arm.position.set(0, 1.5, -2);
  arm.rotation.set(-0.5, 0.25, 2, "YXZ");
  hand.position.set(0.4, -0.2, 0.9);
  hand.scale.set(1, 2, 0.5);
  top.add(arm.add(hand));

  // Nobody has called `updateMatrixWorld`: whoever asks gets an answer that is up to date.
  expect(position(hand)).toEqual(near([0.28860962632, 5.72506642735, -0.959913545179]));
  expect(hand.getWorldQuaternion(new Quaternion()).toArray()).toEqual(near([-0.512730488429, 0.077901441105, 0.841338372843, 0.152277884448]));
  expect(hand.getWorldScale(new Vector3()).toArray()).toEqual(near([2, 4, 1]));
  expect(direction(hand)).toEqual(near([-0.839034336389, 0.287237971542, 0.462077623419]));
  expect(hand.localToWorld(new Vector3(1, 2, 3)).toArray()).toEqual(near([-5.773123694919, -0.592405505831, -1.54722735878]));
  expect(hand.worldToLocal(new Vector3(1, 2, 3)).toArray()).toEqual(near([-2.235838752095, 0.792175283064, 0.162925965356]));

  top.position.x += 10;
  expect(position(hand)[0]).toBeCloseTo(10.28860962632, 9);
  expect(hand.matrixWorld.elements).toEqual(
    near([
      -0.855675568575, 0.3526991343, -1.772970005953, 0, -1.344477371749, -3.765942491054, -0.100288338953, 0, -0.839034336389, 0.287237971542, 0.462077623419,
      0, 10.28860962632, 5.72506642735, -0.959913545179, 1,
    ]),
  );
});

test("turning about its own axes or about those of its parent, moving along its own", () => {
  const o = new Object3D().rotateZ(QUARTER).translateX(2);
  expect(o.position.toArray()).toEqual(near([0, 2, 0]));
  // Its own x points up. Turned about the x of the world, up becomes forward.
  o.rotateOnWorldAxis(X, QUARTER).translateX(1);
  expect(o.position.toArray()).toEqual(near([0, 2, 1]));
  o.rotateX(0.7).translateX(1);
  expect(o.position.toArray()).toEqual(near([0, 2, 2]));
  o.quaternion.identity();
  o.position.setScalar(0);
  o.rotateY(QUARTER)
    .translateZ(3)
    .translateY(4)
    .translateOnAxis(new Vector3(0.6, 0, 0.8), 5);
  expect(o.position.toArray()).toEqual(near([7, 4, -3]));
  o.quaternion.identity();
  o.rotateOnAxis(Y, 0.3).applyQuaternion(new Quaternion().setFromAxisAngle(X, 0.4));
  expect(o.quaternion.angleTo(new Quaternion().setFromEuler(new Euler(0.4, 0.3, 0)))).toBeCloseTo(0, 6);

  const m = new Matrix4().makeRotationY(QUARTER).setPosition(1, 0, 0);
  o.setRotationFromMatrix(m);
  expect(o.rotation.y).toBeCloseTo(QUARTER, 6);
  o.position.set(0, 0, 2);
  o.applyMatrix4(m.clone().scale(new Vector3(3, 3, 3)));
  expect(o.position.toArray()).toEqual(near([7, 0, 0]));
  expect(o.scale.toArray()).toEqual(near([3, 3, 3]));
  o.setRotationFromEuler(new Euler(0, 1, 0));
  expect(o.rotation.y).toBeCloseTo(1, 9);
  o.setRotationFromAxisAngle(X, 2);
  expect(o.rotation.x).toBeCloseTo(2, 9);
  o.setRotationFromQuaternion(new Quaternion().setFromAxisAngle(Y, 0.5));
  expect(o.rotation.y).toBeCloseTo(0.5, 9);
});

test.each<[what: string, make: () => Object3D, quaternion: number[], sign: number]>([
  ["a thing turns its +z", () => new Object3D(), [0.212807724512, -0.930472802061, 0.037693775232, 0.295824975823], 1],
  ["a camera turns its −z", () => new PerspectiveCamera(), [-0.037693775232, 0.295824975823, 0.212807724512, 0.930472802061], 1],
  ["a light turns its −z", () => new SpotLight(), [-0.037693775232, 0.295824975823, 0.212807724512, 0.930472802061], -1],
])("%s to what it looks at", (_, make, quaternion, sign) => {
  const top = new Group();
  top.position.set(4, -1, 2);
  top.rotation.set(0.2, 1.3, -0.4);
  top.scale.setScalar(3);
  const o = make();
  o.position.set(1, 2, 3);
  o.up.set(0.6, 0.8, 0);
  top.add(o);
  const target = new Vector3(-5, 3, 7);
  o.lookAt(target);
  expect(o.quaternion.toArray()).toEqual(near(quaternion));
  const towards = new Vector3().subVectors(target, o.getWorldPosition(new Vector3())).setLength(sign);
  expect(direction(o)).toEqual(near(towards.toArray()));
  expect(target.toArray()).toEqual([-5, 3, 7]);
  const before = o.quaternion.clone();
  o.quaternion.identity();
  o.lookAt(-5, 3, 7);
  expect(o.quaternion.toArray()).toEqual(near(before.toArray()));
});

test("a thing is in one place at a time", () => {
  const [a, b, c, d] = [named("a"), named("b"), named("c"), named("d")];
  expect(a.add(b, c, d)).toBe(a);
  expect(a.children).toEqual([b, c, d]);
  b.add(c);
  expect(a.children).toEqual([b, d]);
  expect(c.parent).toBe(b);
  // What is not in it stays where it is.
  expect(a.remove(c)).toBe(a);
  expect(c.parent).toBe(b);
  a.remove(b, d);
  expect([a.children.length, b.parent, d.parent]).toEqual([0, null, null]);
  a.add(b).add(b);
  expect(a.children).toEqual([b]);
  expect(b.removeFromParent().parent).toBeNull();
  expect(b.removeFromParent().parent).toBeNull();
  const { children } = a.add(b, d);
  expect(a.clear()).toBe(a);
  expect(a.children).toBe(children);
  expect([children.length, b.parent, d.parent]).toEqual([0, null, null]);
});

test("what cannot be added is not, and the console says so", () => {
  const said = spyOn(console, "error").mockImplementation(() => {});
  const a = new Object3D();
  a.add(a, new BufferGeometry() as unknown as Object3D, undefined as unknown as Object3D);
  const lines = said.mock.calls.length;
  said.mockRestore();
  expect([lines, a.children.length, a.parent]).toEqual([3, 0, null]);
});

test("attached, it changes its parent but not its place", () => {
  const [from, to, o] = [new Group(), new Group(), new Object3D()];
  from.position.set(1, 2, 3);
  from.rotation.set(0.3, -0.8, 1.1);
  from.scale.setScalar(2);
  to.position.set(-4, 0, 1);
  to.rotation.set(1, 0.5, 0);
  to.scale.setScalar(0.5);
  o.position.set(0.5, 1, -1);
  o.rotation.set(0.1, 0.2, 0.3);
  const inside = new Object3D();
  inside.position.set(1, 1, 1);
  from.add(o.add(inside));
  const before = [...position(o), ...o.localToWorld(inside.position.clone()).toArray()];
  expect(to.attach(o)).toBe(to);
  expect([from.children.length, to.children[0], o.parent]).toEqual([0, o, to]);
  expect(o.position.toArray()).toEqual(near([13.07845701114, 5.254570663189, -0.958637108871]));
  expect(o.quaternion.toArray()).toEqual(near([-0.623211223278, -0.12840024562, 0.486651648571, 0.598574407278]));
  expect(o.scale.toArray()).toEqual(near([4, 4, 4]));
  expect([o, inside].flatMap((one) => new Vector3().setFromMatrixPosition(one.matrixWorld).toArray())).toEqual(near(before));
});

test("walking through a tree", () => {
  const last = named("last");
  const hidden = named("hidden", named("in it"));
  hidden.visible = false;
  const tree = named("tree", named("first", hidden, last), named("second", named("last")));
  const walk = (how: "traverse" | "traverseVisible" | "traverseAncestors", from = tree) => {
    const names: string[] = [];
    from[how]((o) => names.push(o.name));
    return names;
  };
  expect(walk("traverse")).toEqual(["tree", "first", "hidden", "in it", "last", "second", "last"]);
  expect(walk("traverseVisible")).toEqual(["tree", "first", "last", "second", "last"]);
  expect(walk("traverseVisible", hidden)).toEqual([]);
  expect(walk("traverseAncestors", last)).toEqual(["first", "tree"]);
  expect(tree.getObjectByName("last")).toBe(last);
  expect(tree.getObjectByName("tree")).toBe(tree);
  expect(tree.getObjectByName("nobody")).toBeUndefined();
});

test("everything has a number and a name of its own", () => {
  const all = Array.from({ length: 50 }, () => new Object3D());
  expect(new Set(all.map((o) => o.uuid)).size).toBe(50);
  expect(all[0]!.uuid).toBe(all[0]!.uuid);
  all.forEach((o, i) => expect(o.id).toBe(all[0]!.id + i));
});

test("whoever keeps something for it on the graphics card hears that it is no longer needed", () => {
  const o = new Object3D();
  const heard: unknown[] = [];
  o.addEventListener("dispose", ({ target }) => heard.push(target));
  o.dispose();
  expect(heard).toEqual([o]);
});

test("layers", () => {
  const l = new Layers();
  const camera = new Layers();
  expect([l.mask, l.test(camera)]).toEqual([1, true]);
  l.set(2);
  expect([l.mask, l.isEnabled(2), l.isEnabled(0), l.test(camera)]).toEqual([4, true, false, false]);
  l.enable(0);
  expect([l.mask, l.test(camera)]).toEqual([5, true]);
  l.toggle(2);
  l.toggle(1);
  expect(l.mask).toBe(3);
  l.disable(0);
  expect(l.mask).toBe(2);
  // The last of the 32, where a sign gets in the way.
  l.set(31);
  expect([l.isEnabled(31), l.isEnabled(30)]).toEqual([true, false]);
  l.enableAll();
  expect(Array.from({ length: 32 }, (_, i) => l.isEnabled(i)).every(Boolean)).toBe(true);
  l.disableAll();
  expect(l.mask).toBe(0);
});

test("what a thing keeps for itself has a name that nobody else would choose", () => {
  // A class of somebody else's may well say `this.line = new Line()`. That must not take away the place of the thing.
  const open =
    "position scale quaternion rotation isObject3D id type name parent children up userData isMesh morphTargetInfluences morphTargetDictionary".split(" ");
  const names = Object.getOwnPropertyNames(new Mesh()).filter((name) => !name.startsWith("_"));
  expect(names.filter((name) => !open.includes(name))).toEqual([]);
  class Marked extends Object3D {
    line = new Object3D();
    clips = "mine";
    heard = "mine";
  }
  const [marked, inside] = [new Marked(), new Object3D()];
  marked.add(marked.line.add(inside));
  marked.position.x = 3;
  marked.line.position.y = 2;
  expect(inside.getWorldPosition(new Vector3()).toArray()).toEqual([3, 2, 0]);
  expect([marked.animations, marked.clips]).toEqual([[], "mine"]);
});

/** Things that carry others and move again and again: the engine remembers the way through them, and has to notice whatever changes it. */
import { expect, test } from "bun:test";
import { BoxGeometry } from "../core/geometry/solid.ts";
import { MeshBasicMaterial } from "../core/materials/kinds.ts";
import { Matrix4 } from "../core/math/matrix4.ts";
import { Vector3 } from "../core/math/vector3.ts";
import { Bone } from "../core/objects/bone.ts";
import { Group } from "../core/objects/group.ts";
import { Mesh } from "../core/objects/mesh.ts";
import { Object3D } from "../core/objects/object3d.ts";
import { positionOf, worldOf } from "../core/objects/place.ts";
import { Scene } from "../core/objects/scene.ts";
import { Skeleton } from "../core/objects/skeleton.ts";
import { watchOf } from "../core/objects/watch.ts";
import { Walk } from "../core/objects/walk.ts";
import { dice } from "./gpu/alike.ts";

const box = new BoxGeometry();
const paint = new MeshBasicMaterial();

/** Where something is, worked out from the start and with no memory. */
function truth(object: Object3D): Matrix4 {
  const own = object.matrixAutoUpdate ? new Matrix4().compose(object.position, object.quaternion, object.scale) : object.matrix.clone();
  return object.parent ? own.premultiply(truth(object.parent)) : own;
}
/** The largest mistake in where the engine believes everything to be. It must not make anybody ask for a matrix. */
function mistake(top: Object3D): number {
  let most = 0;
  const at = new Vector3();
  top.traverse((object) => {
    const { elements } = truth(object);
    worldOf(object).elements.forEach((e, i) => (most = Math.max(most, Math.abs(e - elements[i]!))));
    positionOf(object, at)
      .toArray()
      .forEach((e, i) => (most = Math.max(most, Math.abs(e - elements[12 + i]!))));
  });
  return most;
}

/** A chain of groups, each inside the one before it, with a mesh at every joint. */
function chain(length: number): Group[] {
  const all = Array.from({ length }, () => new Group());
  all.forEach((group, i) => {
    group.position.set(1, 0.5, 0);
    const mesh = new Mesh(box, paint);
    mesh.position.y = 2;
    group.add(mesh);
    if (i) all[i - 1]!.add(group);
  });
  return all;
}

test("whoever moves again and again has a way through all that is in it, and goes the same way as long as it is good", () => {
  const joints = chain(5);
  const scene = new Scene().add(joints[0]!);
  const watch = watchOf(scene);
  const ways = new Set<unknown>();
  for (let i = 0; i < 6; i++) {
    joints[0]!.rotation.z = i;
    joints[3]!.position.x = i;
    watch.settle();
    expect(mistake(scene)).toBeLessThan(1e-5);
    ways.add(joints[0]!._walk);
  }
  const way = joints[0]!._walk as Walk;
  expect([way instanceof Walk, way.isGood]).toEqual([true, true]);
  // Nothing yet, then only a note, and then the same way every time.
  expect(ways.size).toBe(3);
  // Nobody had to be given a matrix for that.
  scene.traverse((object) => expect([object._matrix, object._matrixWorld]).toEqual([null, null]));
});

test.each([
  ["something comes", (joints: Group[]) => joints[2]!.add(new Mesh(box, paint))],
  ["something with others in it comes", (joints: Group[]) => joints[4]!.add(chain(3)[0]!)],
  ["something goes", (joints: Group[]) => joints[2]!.remove(joints[3]!)],
  ["everything goes", (joints: Group[]) => joints[2]!.clear()],
  ["something goes elsewhere", (joints: Group[]) => joints[0]!.add(joints[3]!)],
  ["something comes by hand", (joints: Group[]) => joints[3]!.children.push(Object.assign(new Mesh(box, paint), { parent: joints[3]! }))],
  ["something goes by hand", (joints: Group[]) => (joints[3]!.children.pop()!.parent = null)],
  ["somebody asks for a matrix", (joints: Group[]) => void joints[2]!.matrixWorld],
  ["somebody fills a matrix", (joints: Group[]) => (Object.assign(joints[2]!, { matrixAutoUpdate: false }), joints[2]!.matrix.makeTranslation(0, 9, 0))],
  ["somebody works out a matrix", (joints: Group[]) => joints[1]!.updateMatrix()],
  [
    "something comes, and somebody brings it up to date before the picture",
    (joints: Group[]) => (joints[2]!.add(new Mesh(box, paint), new Group().add(new Mesh(box, paint))), joints[2]!.updateMatrixWorld()),
  ],
  [
    "something goes and comes back somewhere else, and is up to date again",
    (joints: Group[]) => (joints[3]!.removeFromParent(), joints[3]!.updateMatrixWorld(), joints[1]!.add(joints[3]!), joints[1]!.updateMatrixWorld()),
  ],
])("a way that is remembered is given up when %s", (_, change) => {
  const joints = chain(5);
  const scene = new Scene().add(joints[0]!);
  const watch = watchOf(scene);
  const move = (i: number) => {
    joints[0]!.rotation.set(i, i / 2, i / 3);
    joints[2]!.scale.setScalar(1 + (i % 3));
    watch.settle();
    expect(mistake(scene)).toBeLessThan(1e-5);
  };
  for (let i = 0; i < 4; i++) move(i);
  const before = joints[0]!._walk;
  change(joints);
  for (let i = 4; i < 9; i++) move(i);
  expect(joints[0]!._walk).toBeInstanceOf(Walk);
  expect(joints[0]!._walk).not.toBe(before);
});

test("a parent that squeezes everything towards a point is not taken for a simple one", () => {
  const joints = chain(4);
  const scene = new Scene().add(joints[0]!);
  const watch = watchOf(scene);
  for (let i = 0; i < 12; i++) {
    joints[0]!.position.x = i;
    if (i === 5) {
      joints[1]!.matrixAutoUpdate = false;
      joints[1]!.matrix.set(1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0.01, 1);
    }
    if (i === 9) joints[1]!.matrixAutoUpdate = true;
    watch.settle();
    expect(mistake(scene)).toBeLessThan(1e-5);
  }
});

test("a thing with a mind of its own is asked at its turn, and what is in it follows", () => {
  /** Always looks the same way, whatever it is in. */
  class Needle extends Object3D {
    told: boolean[] = [];
    override updateMatrixWorld(force?: boolean): void {
      this.told.push(force ?? false);
      super.updateMatrixWorld(force);
    }
  }
  const joints = chain(3);
  const needle = new Needle();
  const tip = new Mesh(box, paint);
  tip.position.x = 4;
  joints[1]!.add(needle.add(tip));
  const scene = new Scene().add(joints[0]!);
  const watch = watchOf(scene);
  for (let i = 0; i < 6; i++) {
    joints[0]!.rotation.y = i;
    watch.settle();
    expect(mistake(scene)).toBeLessThan(1e-5);
  }
  needle.told.length = 0;
  joints[0]!.rotation.y = 9;
  watch.settle();
  // Once because what it is in has moved, and once because nobody can know whether it wants to move by itself.
  expect(needle.told).toEqual([true, false]);
  expect(mistake(scene)).toBeLessThan(1e-5);
});

test.each(Array.from({ length: 30 }, (_, seed) => seed))("a tree that keeps moving and changing is always where it should be (%i)", (seed) => {
  const roll = dice(seed);
  const some = <T>(list: readonly T[]): T => list[Math.floor(roll() * list.length)]!;
  const make = (): Object3D => some([() => new Group(), () => new Bone(), () => new Mesh(box, paint)])();
  const scene = new Scene();
  const all: Object3D[] = [scene];
  const within = (object: Object3D, other: Object3D | null): boolean => other !== null && (object === other || within(object, other.parent));
  const put = (object: Object3D) => {
    const free = all.filter((other) => other === scene || (other.parent && !within(object, other)));
    some(free).add(object);
  };
  for (let i = 0; i < 40; i++) {
    const object = make();
    object.position.set(roll(), roll(), roll());
    put(object);
    all.push(object);
  }
  const watch = watchOf(scene);
  // The same few move all the time.
  const movers = all.filter((object) => object !== scene && object.children.length > 0).slice(0, 6);
  for (let step = 0; step < 80; step++) {
    for (const object of movers) object.rotation.set(roll() * 6, roll() * 6, roll() * 6);
    const what = roll();
    const whom = some(all.slice(1));
    if (what < 0.06) put(whom);
    else if (what < 0.1) whom.removeFromParent();
    else if (what < 0.13) void whom.matrixWorld;
    else if (what < 0.3) whom.position.x = roll();
    else if (what < 0.33) whom.scale.set(roll(), roll(), -roll());
    else if (what < 0.35) scene.updateMatrixWorld();
    else if (what < 0.37) whom.updateMatrixWorld();
    if (roll() < 0.9) watch.settle();
    else scene.updateMatrixWorld();
    expect(mistake(scene)).toBeLessThan(1e-5);
  }
});

test("a copy is where the first one was, until somebody looks", () => {
  const [hip, knee] = [new Bone(), new Bone()];
  const leg = new Group().add(hip.add(knee));
  leg.position.x = 5;
  knee.position.y = -1;
  leg.updateMatrixWorld();
  const copy = leg.clone();
  const [other] = copy.children[0]!.children;
  expect(worldOf(other!).elements.slice(12, 15)).toEqual([5, -1, 0]);
  // So a skeleton can be made of it at once.
  expect(new Vector3().setFromMatrixPosition(new Skeleton([other as Bone]).boneInverses[0]!).distanceTo(new Vector3(-5, 1, 0))).toBe(0);
  copy.position.x = 7;
  copy.updateMatrixWorld();
  expect(worldOf(other!).elements.slice(12, 15)).toEqual([7, -1, 0]);
  expect(worldOf(knee).elements.slice(12, 15)).toEqual([5, -1, 0]);
});

test("the watch rests when it has looked at everybody, and does not begin again to pass the time", () => {
  const things = Array.from({ length: 3 }, () => new Mesh(box, paint));
  const watch = watchOf(new Scene().add(...things));
  let looks = 0;
  Object.defineProperty(things[1]!, "_watch", { get: () => (looks++, watch) });
  for (let i = 0; i < 50; i++) watch.settle();
  // A chain of effects draws dozens of scenes with one single thing for every picture, and each of them comes past here.
  expect(looks).toBeGreaterThan(40);
  expect(looks).toBeLessThan(110);
});

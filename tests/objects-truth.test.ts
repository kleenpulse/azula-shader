/** Small worlds in which anything may happen between two pictures. After each of them the list that the card reads has to hold the truth. */
import { expect, test } from "bun:test";
import { BufferGeometry } from "../core/geometry/geometry.ts";
import { MeshBasicMaterial } from "../core/materials/kinds.ts";
import { Matrix4 } from "../core/math/matrix4.ts";
import { Vector3 } from "../core/math/vector3.ts";
import { Group } from "../core/objects/group.ts";
import { Mesh } from "../core/objects/mesh.ts";
import { Object3D } from "../core/objects/object3d.ts";
import { DRAWN, PLACE, places, WORLD } from "../core/objects/places.ts";
import { Scene } from "../core/objects/scene.ts";
import { watchOf } from "../core/objects/watch.ts";
import { dice } from "./gpu/alike.ts";

/** While other programs work hard, five seconds are not enough. */
const PATIENCE = 60_000;
const shape = new BufferGeometry();
const paint = new MeshBasicMaterial();
const mesh = () => new Mesh(shape, paint);
/** What the renderer does about places before each picture. */
const picture = (scene: Scene) => watchOf(scene).settle();

/** The three axes of a thing and its position, as they stand in the list. */
function listed({ _line: line }: Object3D): number[] {
  if (line < 0) return [NaN];
  if ((places.flags[line]! & DRAWN) === 0) return Array.from(places.worlds.subarray(line * WORLD, line * WORLD + WORLD));
  const n = places.numbers.subarray(line * PLACE, line * PLACE + PLACE);
  return [0, 1, 2, 4, 5, 6, 8, 9, 10].map((i) => n[i]!).concat([0, 1, 2].map((i) => n[3 + i * 4]! + n[12 + i]!));
}
/** The largest mistake in the list, next to places that are worked out with no memory from what the things say themselves. */
function mistake(object: Object3D, above = new Matrix4()): number {
  const own = object.matrixAutoUpdate ? new Matrix4().compose(object.position, object.quaternion, object.scale) : object.matrix;
  const { elements } = object.matrixWorldAutoUpdate ? new Matrix4().multiplyMatrices(above, own) : object.matrixWorld;
  const off = listed(object).map((n, i) => Math.abs(n - elements[i + ((i / 3) | 0)]!));
  const most = Math.max(...off.map((n) => (Number.isNaN(n) ? Infinity : n)));
  return Math.max(most, ...object.children.map((child) => mistake(child, new Matrix4().fromArray(elements))));
}

test("three things that have been put into one another in a circle, one after the other, do not send anybody round for ever", () => {
  const scene = new Scene();
  const [one, two, three, four, shelf] = [mesh(), mesh(), mesh(), mesh(), new Object3D()];
  scene.add(one, two);
  one.add(three);
  picture(scene);
  one.add(four);
  shelf.add(three);
  three.add(two);
  one.rotation.x = 1;
  two.add(one);
  two.updateMatrixWorld();
  picture(scene);
  scene.add(shelf);
  picture(scene);
  expect(mistake(scene)).toBeLessThan(1e-6);
});

test("what is moved and then left to itself is drawn where it was put", () => {
  const scene = new Scene();
  const thing = mesh();
  scene.add(thing);
  picture(scene);
  thing.position.set(7, 1, 5);
  thing.matrixAutoUpdate = false;
  picture(scene);
  expect(listed(thing).slice(9)).toEqual([7, 1, 5]);
  expect(thing.matrixWorld.elements.slice(12, 15)).toEqual([7, 1, 5]);
  // From now on it says for itself where it is.
  thing.position.set(0, 0, 0);
  picture(scene);
  expect(listed(thing).slice(9)).toEqual([7, 1, 5]);
});

test("a thing in a mesh in a mesh, after somebody has asked for the matrix of the outer one", () => {
  const scene = new Scene();
  const [outer, inner, thing] = [mesh(), mesh(), new Object3D()];
  scene.add(outer, thing);
  outer.add(inner);
  outer.position.y = 2;
  inner.position.set(6, 0, 4);
  picture(scene);
  inner.add(thing);
  expect(outer.matrix.elements[13]).toBe(2);
  picture(scene);
  expect(listed(thing).slice(9)).toEqual([6, 2, 4]);
});

test("whoever is pushed into a list of children by hand is noticed, also as the first one", () => {
  const scene = new Scene();
  const [first, second, stranger] = [mesh(), mesh(), new Object3D()];
  picture(scene);
  const push = (into: Object3D, thing: Object3D) => {
    into.children.push(thing);
    thing.parent = into;
  };
  push(scene, first);
  picture(scene);
  first.position.x = 3;
  push(first, second);
  picture(scene);
  expect(listed(second).slice(9)).toEqual([3, 0, 0]);
  // Carried out of the scene, into something that stands elsewhere. The place of the scene is none of its business.
  first.children.length = 0;
  stranger.matrix.makeTranslation(9, 9, 9);
  push(stranger, second);
  second.position.x = 1;
  scene.position.y = 5;
  picture(scene);
  expect(mistake(scene)).toBeLessThan(1e-6);
  expect(listed(first).slice(9)).toEqual([3, 5, 0]);
});

type Step = (o: Object3D, p: Object3D, a: number, b: number, c: number) => unknown;
const isIn = (what: Object3D, where: Object3D): boolean => what === where || (where.parent !== null && isIn(what, where.parent));
const mayGo = (o: Object3D, p: Object3D): boolean => !(o as Scene).isScene && !isIn(o, p);

const STEPS: Step[] = [
  (o, _, a, b, c) => o.position.set(a, b, c),
  (o, _, a, b, c) => o.position.set(a, b, c),
  (o, _, a, b, c) => o.rotation.set(a / 5, b / 5, c / 5),
  (o, _, a, b) => o.scale.set(1 + Math.abs(a) / 10, 1 + Math.abs(b) / 10, 1),
  (o, _, a) => (o.matrixAutoUpdate = a > 3),
  (o, _, a, b, c) => o.matrixAutoUpdate || o.matrix.makeTranslation(a, b, c),
  (o, p) => mayGo(o, p) && p.add(o),
  (o, p) => mayGo(o, p) && p.add(o),
  (o, p) => mayGo(o, p) && p.attach(o),
  (o) => o.removeFromParent(),
  (o, _, a) => a > 6 && o.clear(),
  (o) => o.updateMatrix(),
  (o, _, a) => o.updateMatrixWorld(a > 0),
  (o, _, a, b) => o.updateWorldMatrix(a > 0, b > 0),
  (o, _, a) => (o as Scene).isScene || (o.matrixWorldAutoUpdate = a > 0),
  (o, _, a, b, c) => o.matrixWorldAutoUpdate || o.matrixWorld.makeTranslation(a, b, c),
  (o, _, a, b, c) => o.applyMatrix4(new Matrix4().makeTranslation(a, b, c)),
  (o, _, a, b, c) => o.lookAt(a, b, c + 0.5),
  (o) => o.getWorldPosition(new Vector3()),
  (o) => o.matrix,
  (o) => o.matrixWorld,
];
const BY_HAND: Step[] = [
  (o, p) => {
    if (o.parent || !mayGo(o, p)) return;
    p.children.push(o);
    o.parent = p;
  },
  (o) => {
    if (!o.parent) return;
    o.parent.children = o.parent.children.filter((child) => child !== o);
    o.parent = null;
  },
];

/** The first pictures in which something is not where it should be, for so many worlds. */
function wrong(worlds: number, steps: readonly Step[], seed: number): string[] {
  const found: string[] = [];
  for (let world = 0; world < worlds; world++) {
    const roll = dice(seed + world);
    const some = () => Math.round(roll() * 20 - 10);
    const scene = new Scene();
    const all: Object3D[] = [scene, new Group(), mesh(), new Object3D(), mesh(), new Group(), mesh(), mesh()];
    scene.add(all[1]!, all[2]!, all[3]!);
    const one = () => all[Math.floor(roll() * all.length)]!;
    for (let i = 0; i < 80; i++) {
      if (roll() > 0.12) steps[Math.floor(roll() * steps.length)]!(one(), one(), some(), some(), some());
      else {
        picture(scene);
        const off = mistake(scene);
        if (off < 1e-3) continue;
        found.push(`world ${seed + world}, step ${i}: ${off} off`);
        break;
      }
    }
  }
  return found;
}

test(
  "whatever happens to them between two pictures, all things are drawn where they say they are",
  () => {
    expect(wrong(2500, STEPS, 1)).toEqual([]);
  },
  PATIENCE,
);

test(
  "the same with lists of children that are changed by hand",
  () => {
    expect(wrong(2500, [...STEPS, ...BY_HAND], 1)).toEqual([]);
  },
  PATIENCE,
);

/** A tree of things, shaken at random: whatever has happened to it, everything is where its parents put it. */
import { expect, test } from "bun:test";
import { Matrix4 } from "../core/math/matrix4.ts";
import { Vector3 } from "../core/math/vector3.ts";
import { Object3D } from "../core/objects/object3d.ts";

let seed = 20261226;
/** Numbers that look like chance and are the same in every run. */
const chance = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
const some = () => (chance() - 0.5) * 8;

/** Its place in the world by the book: its own matrix, then those of its parents, one after the other. */
function book(o: Object3D): Matrix4 {
  const m = new Matrix4().compose(o.position, o.quaternion, o.scale);
  return o.parent ? m.premultiply(book(o.parent)) : m;
}
/** The largest difference between two matrices, next to the largest number in them. */
const apart = (a: Matrix4, b: Matrix4) => Math.max(...a.elements.map((n, i) => Math.abs(n - b.elements[i]!))) / Math.max(1, ...a.elements.map(Math.abs));

test("a tree shaken at random", () => {
  const all = Array.from({ length: 24 }, () => new Object3D());
  const pick = () => all[Math.floor(chance() * all.length)]!;
  const holds = (o: Object3D, what: Object3D) => {
    let found = o === what;
    what.traverseAncestors((above) => void (found ||= above === o));
    return found;
  };
  const shake: ((a: Object3D, b: Object3D) => unknown)[] = [
    (a) => a.position.set(some(), some(), some()),
    (a) => a.rotation.set(some(), some(), some()),
    (a) => a.scale.setScalar(0.5 + chance()),
    (a) => a.rotateX(some()).rotateY(some()).translateZ(some()),
    (a) => a.updateMatrixWorld(),
    (a) => a.removeFromParent(),
    (a, b) => holds(b, a) || a.add(b),
    (a, b) => {
      if (holds(b, a)) return;
      const before = book(b);
      a.attach(b);
      expect(b.parent).toBe(a);
      expect(apart(book(b), before)).toBeLessThan(1e-7);
      // Or sizes that make up for each other would grow without end.
      b.scale.setScalar(1);
    },
    (a) => {
      const target = new Vector3(some(), some(), some());
      a.lookAt(target);
      const towards = target.sub(a.getWorldPosition(new Vector3())).normalize();
      expect(a.getWorldDirection(new Vector3()).distanceTo(towards)).toBeLessThan(1e-12);
    },
  ];
  for (let step = 0; step < 4000; step++) {
    shake[Math.floor(chance() * shake.length)]!(pick(), pick());
    const o = pick();
    o.updateWorldMatrix(true, false);
    expect(apart(o.matrixWorld, book(o))).toBeLessThan(1e-12);
    if (step % 100) continue;
    for (const top of all) if (!top.parent) top.updateMatrixWorld();
    for (const each of all) expect(apart(each.matrixWorld, book(each))).toBeLessThan(1e-12);
  }
  // Nobody is in two places, and nobody has got lost.
  const seen: Object3D[] = [];
  for (const top of all) if (!top.parent) top.traverse((o) => seen.push(o));
  expect(new Set(seen).size).toBe(24);
  expect(seen.length).toBe(24);
});

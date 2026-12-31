import type { BufferAttribute, InterleavedBufferAttribute } from "../geometry/attribute.ts";
import { versionOf } from "../geometry/twins.ts";
import type { InstancedMesh } from "../objects/instancedmesh.ts";
import { places } from "../objects/places.ts";
import type { AnyMaterial } from "./coats.ts";
import type { Crowd } from "./crowd.ts";

const numbers = new WeakMap<object, number>();
let count = 0;
/** A number for each object, for those that have none of their own. */
const numberOf = (o: object): number => {
  let n = numbers.get(o);
  if (n === undefined) numbers.set(o, (n = ++count));
  return n;
};
export const same = (a: readonly number[], b: readonly number[]): boolean => {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
};

let facts: number[] = [];
const add = (a: BufferAttribute | InterleavedBufferAttribute | null | undefined): void => {
  if (a) facts.push(numberOf("data" in a ? a.data : a), versionOf(a));
  else facts.push(0);
};

/**
 * Looks at everything but where things are that decides what their shadows look like: their shapes, and the holes in them. Each crowd
 * remembers when that last was not what it had been.
 */
export function look(casters: readonly Crowd[], cut: boolean): void {
  const now = places.look();
  for (const crowd of casters) {
    const { geometry, drawn, group, alone, objects, count } = crowd;
    facts.length = 0;
    facts.push(geometry.drawRange.start, geometry.drawRange.count);
    add(geometry.attributes.position);
    add(geometry.index);
    if (group) facts.push(group.start, group.count);
    for (let i = 0; i < (crowd.mixed ? count : 1); i++) {
      const { version, map, alphaMap, alphaTest, clippingPlanes, clipIntersection } = drawn[i] as AnyMaterial;
      facts.push(version, alphaTest);
      if (cut && clippingPlanes)
        for (const { normal, constant } of clippingPlanes) facts.push(Number(clipIntersection), normal.x, normal.y, normal.z, constant);
      if (map) facts.push(map.id, map.version, ...map.matrix.elements);
      if (alphaMap) facts.push(alphaMap.id, alphaMap.version, ...alphaMap.matrix.elements);
    }
    let known = true;
    if (alone) {
      const copies = objects[0] as InstancedMesh;
      if (copies.isInstancedMesh && !copies.customDepthMaterial) {
        facts.push(copies.count);
        add(copies.instanceMatrix);
      }
      // Nobody but its owner knows when a shader of one's own has something new to show.
      else known = false;
    }
    if (known && same(facts, crowd.facts)) continue;
    crowd.changed = now;
    crowd.stir();
    const old = crowd.facts;
    crowd.facts = facts;
    facts = old;
  }
}

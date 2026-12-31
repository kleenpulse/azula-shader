import type { BufferGeometry } from "../geometry/geometry.ts";

/** Whatever can take on the other shapes of its geometry. A mesh does the same by itself. */
export interface Morphing {
  geometry: BufferGeometry;
  morphTargetInfluences?: number[];
  morphTargetDictionary?: Record<string, number>;
}

/** Begins again with nothing of any shape. */
export function beginShapes(object: Morphing): void {
  const [shapes] = Object.values(object.geometry.morphAttributes);
  object.morphTargetInfluences = shapes?.map(() => 0);
  object.morphTargetDictionary = shapes && Object.fromEntries(shapes.map(({ name }, i) => [name || String(i), i]));
}

/** As much of every shape as somebody else has. */
export function copyShapes(from: Morphing, to: Morphing): void {
  to.morphTargetInfluences = from.morphTargetInfluences?.slice();
  to.morphTargetDictionary = from.morphTargetDictionary && { ...from.morphTargetDictionary };
}

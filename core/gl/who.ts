import type { Material } from "../materials/material.ts";
import type { BatchedMesh } from "../objects/batchedmesh.ts";
import type { Group } from "../objects/group.ts";
import type { Light } from "../objects/lights.ts";
import type { Mesh } from "../objects/mesh.ts";
import type { Object3D } from "../objects/object3d.ts";
import type { SkinnedMesh } from "../objects/skinnedmesh.ts";
import type { AnyDrawable } from "./crowd.ts";

// What a thing in a scene is.

export function isDrawable(object: Object3D): object is AnyDrawable {
  const o = object as { isMesh?: boolean; isLine?: boolean; isPoints?: boolean; isSprite?: boolean };
  return o.isMesh === true || o.isLine === true || o.isPoints === true || o.isSprite === true;
}
/** A mesh by name only: what is drawn are the things in it. */
export const isBatch = (object: Object3D): boolean => (object as BatchedMesh).isBatchedMesh === true;
export const isGroup = (object: Object3D): boolean => (object as Group).isGroup === true;
export const isLight = (object: Object3D): object is Light => (object as Light).isLight === true;
/** Whether only the edges of its triangles are to be seen. */
export const isWired = (object: AnyDrawable, material: Material): boolean =>
  (material as { wireframe?: boolean }).wireframe === true && (object as Mesh).isMesh === true;
/** A mesh with bones that its points can hang on. */
export function isSkinned(object: object): object is SkinnedMesh {
  const { isSkinnedMesh, skeleton, geometry } = object as Partial<SkinnedMesh>;
  return isSkinnedMesh === true && skeleton!.bones.length > 0 && geometry!.attributes.skinIndex !== undefined && geometry!.attributes.skinWeight !== undefined;
}

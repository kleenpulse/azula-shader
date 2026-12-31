import type { Bone } from "./bone.ts";
import type { Object3D } from "./object3d.ts";
import { Skeleton } from "./skeleton.ts";
import type { SkinnedMesh } from "./skinnedmesh.ts";

/** For everything in a model, the same thing in a copy of it. */
export type Twins = Map<Object3D, Object3D>;

export function pair(source: Object3D, copy: Object3D, twins: Twins = new Map()): Twins {
  twins.set(source, copy);
  source.children.forEach((child, i) => {
    const twin = copy.children[i];
    if (twin) pair(child, twin, twins);
  });
  return twins;
}

/** Hangs copied meshes on copied bones. Those that shared a skeleton share one again, and a bone that was not copied stays in it. */
export function reskin(twins: Twins): void {
  const skeletons = new Map<Skeleton, Skeleton>();
  for (const [source, copy] of twins) {
    const { isSkinnedMesh, skeleton } = source as SkinnedMesh;
    if (!isSkinnedMesh) continue;
    let own = skeletons.get(skeleton);
    if (!own) {
      const bones = skeleton.bones.map((bone) => (twins.get(bone) as Bone | undefined) ?? bone);
      own = bones.every((bone, i) => bone === skeleton.bones[i]) ? skeleton : new Skeleton(bones, skeleton.boneInverses);
      skeletons.set(skeleton, own);
    }
    (copy as SkinnedMesh).skeleton = own;
  }
}

/** To find the ball around a skin, every point has to be asked where its bones take it. Copies take over what is already known. */
function surround(source: Object3D): void {
  source.updateWorldMatrix(true, true);
  source.traverse((object) => {
    const mesh = object as SkinnedMesh;
    if (mesh.isSkinnedMesh && !mesh.boundingSphere && mesh.geometry.hasAttribute("position") && mesh.geometry.hasAttribute("skinIndex"))
      mesh.computeBoundingSphere();
  });
}

/**
 * A copy of a model that moves by itself. After `clone` alone, the skinned meshes in the copy would still hang on the bones of the
 * first one. Geometries and materials are shared.
 */
export function cloneSkinned<T extends Object3D>(source: T): T {
  surround(source);
  const copy = source.clone();
  reskin(pair(source, copy));
  return copy;
}

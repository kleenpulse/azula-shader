import { Object3D } from "./object3d.ts";

/**
 * A joint of a `Skeleton`. The skin that hangs on it goes where it goes. Skeletons hold on to its `matrixWorld`: whoever fills it by
 * hand, without `matrixWorldAutoUpdate`, changes the numbers in it and does not put another matrix in its place.
 */
export class Bone extends Object3D {
  readonly isBone = true;
  override readonly type: string = "Bone";
}

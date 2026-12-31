import { Object3D } from "./object3d.ts";

/** Holds several things together, so that they can be moved, turned and hidden as one. */
export class Group extends Object3D {
  readonly isGroup = true;
  override readonly type: string = "Group";
}

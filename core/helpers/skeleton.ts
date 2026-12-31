import type { ColorRepresentation } from "../math/color.ts";
import { Matrix4 } from "../math/matrix4.ts";
import { Vector3 } from "../math/vector3.ts";
import type { Bone } from "../objects/bone.ts";
import type { Object3D } from "../objects/object3d.ts";
import { positionOf, worldOf } from "../objects/place.ts";
import { ink, shape, Strokes } from "./strokes.ts";

const isBone = (object: Object3D | null): object is Bone => object !== null && "isBone" in object;

function bonesOf(object: Object3D): Bone[] {
  const bones: Bone[] = [];
  object.traverse((thing) => {
    if (isBone(thing)) bones.push(thing);
  });
  return bones;
}

/** The bones in an object, as lines from each to the one that it hangs on. They are drawn over everything else, and move with it. */
export class SkeletonHelper extends Strokes {
  readonly isSkeletonHelper = true;
  override readonly type: string = "SkeletonHelper";
  readonly root: Object3D;
  readonly bones: Bone[];

  constructor(object: Object3D) {
    const bones = bonesOf(object);
    const none = bones.flatMap(({ parent }) => (isBone(parent) ? [0, 0, 0, 0, 0, 0] : []));
    super(shape(none, none), ink({ vertexColors: true, depthTest: false, depthWrite: false, transparent: true }));
    this.root = object;
    this.bones = bones;
    this.matrix = object.matrixWorld;
    this.matrixAutoUpdate = false;
    this.setColors(0x0000ff, 0x00ff00);
  }

  /** The first colour is for the bone itself, the second for the end where it hangs. */
  setColors(color1: ColorRepresentation, color2: ColorRepresentation): this {
    const { count } = this.geometry.getAttribute("color");
    for (let i = 0; i < count; i += 2) {
      this.paint(i, 1, color1);
      this.paint(i + 1, 1, color2);
    }
    return this;
  }

  override updateMatrixWorld(force?: boolean): void {
    const position = this.geometry.getAttribute("position");
    let moved = false;
    let i = 0;
    const put = ({ x, y, z }: Vector3) => {
      const [a, b, c] = [Math.fround(x), Math.fround(y), Math.fround(z)];
      if (position.getX(i) !== a || position.getY(i) !== b || position.getZ(i) !== c) {
        position.setXYZ(i, a, b, c);
        moved = true;
      }
      i++;
    };
    this.root.updateWorldMatrix(true, false);
    inside.copy(worldOf(this.root)).invert();
    for (const bone of this.bones) {
      const { parent } = bone;
      // The renderer may only come to a bone after this, so it is asked here where it is. A parent always stands before its children.
      if (!isBone(parent)) bone.updateWorldMatrix(true, false);
      else {
        bone.updateWorldMatrix(false, false);
        put(positionOf(bone, place).applyMatrix4(inside));
        put(positionOf(parent, place).applyMatrix4(inside));
      }
    }
    if (moved) {
      position.needsUpdate = true;
      this.geometry.computeBoundingSphere();
    }
    super.updateMatrixWorld(force);
  }

  override clone(recursive?: boolean): this {
    return new (this.constructor as new (object: Object3D) => this)(this.root).copy(this, recursive);
  }
}

const inside = new Matrix4();
const place = new Vector3();

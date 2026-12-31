import type { BufferGeometry } from "../geometry/geometry.ts";
import { Box3 } from "../math/box3.ts";
import type { ColorRepresentation } from "../math/color.ts";
import { Vector3 } from "../math/vector3.ts";
import type { Object3D } from "../objects/object3d.ts";
import { ink, shape, Strokes } from "./strokes.ts";

/** The corners of a box from −1 to 1, and its twelve edges. */
const CORNERS = [1, 1, 1, -1, 1, 1, -1, -1, 1, 1, -1, 1, 1, 1, -1, -1, 1, -1, -1, -1, -1, 1, -1, -1];
const EDGES = [0, 1, 1, 2, 2, 3, 3, 0, 4, 5, 5, 6, 6, 7, 7, 4, 0, 4, 1, 5, 2, 6, 3, 7];
const frame = (): BufferGeometry => shape(CORNERS).setIndex(EDGES);

/** The box round an object and all that is in it. Add it to the scene, and call `update` when the object has moved. */
export class BoxHelper extends Strokes {
  override readonly type: string = "BoxHelper";
  object: Object3D | undefined;

  constructor(object?: Object3D, color: ColorRepresentation = 0xffff00) {
    super(frame(), ink({ color }));
    this.object = object;
    this.update();
  }

  /** Something without a size leaves the box as it was. */
  update(): void {
    if (!this.object || box.setFromObject(this.object).isEmpty()) return;
    const { min, max } = box;
    const position = this.geometry.getAttribute("position");
    for (let i = 0; i < 8; i++) {
      const [x, y, z] = [0, 1, 2].map((axis) => CORNERS[i * 3 + axis]! > 0);
      position.setXYZ(i, x ? max.x : min.x, y ? max.y : min.y, z ? max.z : min.z);
    }
    position.needsUpdate = true;
    this.geometry.computeBoundingSphere();
  }

  setFromObject(object: Object3D): this {
    this.object = object;
    this.update();
    return this;
  }

  override copy(source: BoxHelper, recursive?: boolean): this {
    super.copy(source, recursive);
    this.object = source.object;
    return this;
  }
}

/** A `Box3` as it is at every moment. While that is empty, it stays where it was. */
export class Box3Helper extends Strokes {
  override readonly type: string = "Box3Helper";
  box: Box3;

  constructor(box: Box3, color: ColorRepresentation = 0xffff00) {
    super(frame(), ink({ color }));
    this.box = box;
  }

  override updateMatrixWorld(force?: boolean): void {
    if (this.box.isEmpty()) return;
    this.position.copy(this.box.getCenter(scratch));
    this.scale.copy(this.box.getSize(scratch).multiplyScalar(0.5));
    super.updateMatrixWorld(force);
  }

  override clone(recursive?: boolean): this {
    return new (this.constructor as new (box: Box3) => this)(this.box).copy(this, recursive);
  }
}

const box = new Box3();
const scratch = new Vector3();

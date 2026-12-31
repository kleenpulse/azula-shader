import type { BufferGeometry } from "../geometry/geometry.ts";
import { MeshBasicMaterial, type LineBasicMaterial } from "../materials/kinds.ts";
import type { ColorRepresentation } from "../math/color.ts";
import { Matrix4 } from "../math/matrix4.ts";
import type { Plane } from "../math/plane.ts";
import { Quaternion } from "../math/quaternion.ts";
import { Vector3 } from "../math/vector3.ts";
import { Line } from "../objects/line.ts";
import { Mesh } from "../objects/mesh.ts";
import { ink, shape } from "./strokes.ts";

/** A piece of a `Plane` as it is at every moment: a square with a cross, seen from its front only, round the point nearest to the origin. */
export class PlaneHelper extends Line<BufferGeometry, LineBasicMaterial> {
  override readonly type: string = "PlaneHelper";
  plane: Plane;
  size: number;
  private readonly pane: Mesh<BufferGeometry, MeshBasicMaterial>;

  constructor(plane: Plane, size = 1, color: ColorRepresentation = 0xffff00) {
    super(shape([1, -1, 0, -1, 1, 0, -1, -1, 0, 1, 1, 0, -1, 1, 0, -1, -1, 0, 1, -1, 0, 1, 1, 0]), ink({ color }));
    this.plane = plane;
    this.size = size;
    this.pane = new Mesh(
      shape([1, 1, 0, -1, 1, 0, -1, -1, 0, 1, 1, 0, -1, -1, 0, 1, -1, 0]),
      new MeshBasicMaterial({ color, opacity: 0.2, transparent: true, depthWrite: false, toneMapped: false }),
    );
    this.add(this.pane);
  }

  override updateMatrixWorld(force?: boolean): void {
    const { normal, constant } = this.plane;
    // Worked out on the side first: what comes out the same as before is no change, and costs nothing.
    this.quaternion.copy(turn.setFromRotationMatrix(matrix.lookAt(normal, ORIGIN, this.up)));
    this.position.copy(place.copy(normal).multiplyScalar(-constant / normal.lengthSq()));
    this.scale.set(this.size / 2, this.size / 2, 1);
    super.updateMatrixWorld(force);
  }

  override clone(): this {
    return new (this.constructor as new (plane: Plane, size: number) => this)(this.plane, this.size).copy(this);
  }

  override copy(source: PlaneHelper): this {
    super.copy(source, false);
    this.pane.copy(source.pane);
    this.plane = source.plane;
    this.size = source.size;
    return this;
  }

  override dispose(): void {
    super.dispose();
    for (const { geometry, material } of [this, this.pane]) {
      geometry.dispose();
      material.dispose();
    }
  }
}

const ORIGIN = new Vector3();
const place = new Vector3();
const turn = new Quaternion();
const matrix = new Matrix4();

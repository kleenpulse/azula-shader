import type { BufferGeometry } from "../geometry/geometry.ts";
import { ConeGeometry } from "../geometry/round.ts";
import { MeshBasicMaterial, type LineBasicMaterial } from "../materials/kinds.ts";
import type { ColorRepresentation } from "../math/color.ts";
import { Vector3, type Vector3Like } from "../math/vector3.ts";
import { Line } from "../objects/line.ts";
import { Mesh } from "../objects/mesh.ts";
import { Object3D } from "../objects/object3d.ts";
import { ink, shape } from "./strokes.ts";

/** One unit up, for all arrows. The tip of the head is at 0. */
let shapes: { shaft: BufferGeometry; head: BufferGeometry } | undefined;
const makeShapes = () => ({ shaft: shape([0, 0, 0, 0, 1, 0]), head: new ConeGeometry(0.5, 1, 5, 1).translate(0, -0.5, 0) });

/** A direction, or a force: where it begins, where it points, and how much of it there is. */
export class ArrowHelper extends Object3D {
  override readonly type: string = "ArrowHelper";
  readonly line: Line<BufferGeometry, LineBasicMaterial>;
  readonly cone: Mesh<BufferGeometry, MeshBasicMaterial>;

  constructor(
    dir: Vector3Like = FORWARD,
    origin: Vector3Like = ORIGIN,
    length = 1,
    color: ColorRepresentation = 0xffff00,
    headLength = length * 0.2,
    headWidth = headLength * 0.2,
  ) {
    super();
    const { shaft, head } = (shapes ??= makeShapes());
    this.line = new Line(shaft, ink({ color }));
    this.cone = new Mesh(head, new MeshBasicMaterial({ color, toneMapped: false }));
    this.add(this.line, this.cone);
    this.position.copy(origin);
    this.setDirection(dir);
    this.setLength(length, headLength, headWidth);
  }

  setDirection(dir: Vector3Like): void {
    const { x, y, z } = way.copy(dir).normalize();
    // To turn it upside down there are many ways, and this is the one that is taken.
    if (x === 0 && z === 0 && y < 0) this.quaternion.set(1, 0, 0, 0);
    else this.quaternion.setFromUnitVectors(UP, way);
  }

  /** Its head is part of the length. An arrow shorter than its head is all head. */
  setLength(length: number, headLength = length * 0.2, headWidth = headLength * 0.2): void {
    this.line.scale.set(1, Math.max(0.0001, length - headLength), 1);
    this.cone.scale.set(headWidth, headLength, headWidth);
    this.cone.position.y = length;
  }

  setColor(color: ColorRepresentation): void {
    this.line.material.color.set(color);
    this.cone.material.color.set(color);
  }

  override copy(source: ArrowHelper): this {
    super.copy(source, false);
    this.line.copy(source.line);
    this.cone.copy(source.cone);
    return this;
  }

  override dispose(): void {
    super.dispose();
    for (const { geometry, material } of [this.line, this.cone]) {
      geometry.dispose();
      material.dispose();
    }
  }
}

const ORIGIN = new Vector3();
const FORWARD = new Vector3(0, 0, 1);
const UP = new Vector3(0, 1, 0);
const way = new Vector3();

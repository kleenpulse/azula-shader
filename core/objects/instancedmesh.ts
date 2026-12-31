import { brought } from "../brought.ts";
import { InstancedBufferAttribute } from "../geometry/attribute.ts";
import type { BufferGeometry } from "../geometry/geometry.ts";
import { Box3 } from "../math/box3.ts";
import type { Color } from "../math/color.ts";
import { Matrix4 } from "../math/matrix4.ts";
import { Sphere } from "../math/sphere.ts";
import type { Materials } from "./drawable.ts";
import { Mesh } from "./mesh.ts";
import type { Intersection, Raycaster } from "./raycaster.ts";

const place = new Matrix4();
const box = new Box3();
const ball = new Sphere();

/** The same mesh many times over, each in a place of its own, all drawn in one go. */
export class InstancedMesh<TGeometry extends BufferGeometry = BufferGeometry, TMaterial extends Materials = Materials> extends Mesh<TGeometry, TMaterial> {
  readonly isInstancedMesh = true;
  /** Where each of them is, as seen from the mesh. After `setMatrixAt`, set its `needsUpdate`. */
  instanceMatrix: InstancedBufferAttribute;
  /** What the colour of each is multiplied with. Not there until the first `setColorAt`. After that, set its `needsUpdate`. */
  instanceColor: InstancedBufferAttribute | null = null;
  /** How many of them are drawn, beginning with the first. No more than the mesh was made for. */
  count: number;
  /** Around all of them. The ball is made when the renderer needs it, and then kept: set it to null after moving them far. */
  boundingBox: Box3 | null = null;
  boundingSphere: Sphere | null = null;

  /** All of them begin at the place of the mesh itself. Only `clone` leaves `count` out, and fills it in afterwards. */
  constructor(geometry: TGeometry | undefined, material: TMaterial | undefined, count = 0) {
    super(geometry, material);
    this.count = count;
    this.instanceMatrix = new InstancedBufferAttribute(new Float32Array(count * 16), 16);
    place.identity();
    for (let i = 0; i < count; i++) this.setMatrixAt(i, place);
  }

  getMatrixAt(index: number, matrix: Matrix4): Matrix4 {
    return matrix.fromArray(this.instanceMatrix.array, index * 16);
  }
  setMatrixAt(index: number, matrix: Matrix4): this {
    matrix.toArray(this.instanceMatrix.array, index * 16);
    return this;
  }

  getColorAt(index: number, color: Color): Color {
    return this.instanceColor ? color.fromArray(this.instanceColor.array, index * 3) : color.setRGB(1, 1, 1);
  }
  setColorAt(index: number, color: Color): this {
    this.instanceColor ??= new InstancedBufferAttribute(new Float32Array(this.instanceMatrix.count * 3).fill(1), 3);
    color.toArray(this.instanceColor.array, index * 3);
    return this;
  }

  computeBoundingBox(): void {
    const { geometry } = this;
    if (!geometry.boundingBox) geometry.computeBoundingBox();
    const all = (this.boundingBox ??= new Box3()).makeEmpty();
    for (let i = 0; i < this.count; i++) all.union(box.copy(geometry.boundingBox!).applyMatrix4(this.getMatrixAt(i, place)));
  }
  computeBoundingSphere(): void {
    const { geometry } = this;
    if (!geometry.boundingSphere) geometry.computeBoundingSphere();
    const all = (this.boundingSphere ??= new Sphere()).makeEmpty();
    for (let i = 0; i < this.count; i++) all.union(ball.copy(geometry.boundingSphere!).applyMatrix4(this.getMatrixAt(i, place)));
  }

  /** The `instanceId` of a hit says which of them it is. */
  override raycast(raycaster: Raycaster, hits: Intersection[]): void {
    brought.pickCopies!(this, raycaster, hits);
  }

  override copy(source: InstancedMesh, recursive?: boolean): this {
    super.copy(source, recursive);
    this.instanceMatrix.copy(source.instanceMatrix);
    this.instanceColor = source.instanceColor?.clone() ?? null;
    this.count = source.count;
    this.boundingBox = source.boundingBox?.clone() ?? null;
    this.boundingSphere = source.boundingSphere?.clone() ?? null;
    return this;
  }
}

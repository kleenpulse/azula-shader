import { brought } from "../brought.ts";
import { AttachedBindMode, type BindMode } from "../constants.ts";
import type { BufferGeometry } from "../geometry/geometry.ts";
import { skins, type Skin } from "../gl/skins.ts";
import { Box3 } from "../math/box3.ts";
import { Matrix4 } from "../math/matrix4.ts";
import { Sphere } from "../math/sphere.ts";
import type { Vector2 } from "../math/vector2.ts";
import { Vector3 } from "../math/vector3.ts";
import { Vector4 } from "../math/vector4.ts";
import type { Materials } from "./drawable.ts";
import { Mesh } from "./mesh.ts";
import { worldOf } from "./place.ts";
import { places, WORLD } from "./places.ts";
import { Skeleton } from "./skeleton.ts";

// Scratch space, so that asking for one point after the other leaves no garbage behind.
const point = new Vector3();
const weights = new Vector4();
const home = new Vector4();
const way = new Vector4();

/**
 * A mesh whose points follow the bones of a skeleton. The attribute `skinIndex` says for every point which four bones it hangs on,
 * and `skinWeight` how much on each of them.
 */
export class SkinnedMesh<TGeometry extends BufferGeometry = BufferGeometry, TMaterial extends Materials = Materials> extends Mesh<TGeometry, TMaterial> {
  readonly isSkinnedMesh = true;
  override readonly type: string = "SkinnedMesh";
  private _skeleton = new Skeleton();
  /** Attached, the skin is where its bones are. Detached, the place of the mesh is added to that. */
  bindMode: BindMode = AttachedBindMode;
  /** Where the mesh was when the skin was laid around the bones. */
  bindMatrix = new Matrix4();
  private readonly _back = new Matrix4();
  /** What the renderers know of it. */
  _skin: Skin | null = null;
  /** Around the skin as the bones held it when they were computed. The ball is made when the renderer needs it, and then kept. */
  boundingBox: Box3 | null = null;
  boundingSphere: Sphere | null = null;

  /** Its points are asked for one by one, and all of them go by where it was when everything was last brought up to date. */
  override get _kept(): boolean {
    return true;
  }

  /** Set by `bind`. Until then it has no bones. */
  get skeleton(): Skeleton {
    return this._skeleton;
  }
  set skeleton(skeleton: Skeleton) {
    if (skeleton === this._skeleton) return;
    this._skeleton = skeleton;
    this._stir();
  }

  /** Bones say where they are in the world. This takes them back to where they are as seen from the mesh. It is worked out anew every time. */
  get bindMatrixInverse(): Matrix4 {
    return this._back.copy(this.bindMode === AttachedBindMode ? worldOf(this) : this.bindMatrix).invert();
  }

  /** Hangs the skin on the bones of a skeleton. Without `bindMatrix`, the mesh and the bones are where they belong at this moment. */
  bind(skeleton: Skeleton, bindMatrix?: Matrix4): void {
    this.skeleton = skeleton;
    if (!bindMatrix) {
      this.updateMatrixWorld(true);
      skeleton.calculateInverses();
    }
    this.bindMatrix.copy(bindMatrix ?? worldOf(this));
  }

  /** Puts the bones back where they belong. */
  pose(): void {
    this.skeleton.pose();
  }

  /** Makes the four weights of every point add up to 1. A point that hangs on nothing is given to the first of its bones. */
  normalizeSkinWeights(): void {
    const attribute = this.geometry.getAttribute("skinWeight");
    for (let i = 0; i < attribute.count; i++) {
      const { x, y, z, w } = weights.fromBufferAttribute(attribute, i);
      const all = Math.abs(x) + Math.abs(y) + Math.abs(z) + Math.abs(w);
      if (all > 0) weights.multiplyScalar(1 / all);
      else weights.set(1, 0, 0, 0);
      attribute.setXYZW(i, weights.x, weights.y, weights.z, weights.w);
    }
    attribute.needsUpdate = true;
  }

  /** Moves `target` the way the bones move the point with this number. With a `w` of 0 it is a direction and is only turned. */
  applyBoneTransform<T extends Vector3 | Vector4>(index: number, target: T): T {
    const { bones, boneInverses } = this.skeleton;
    if (!bones.length) return target;
    const { skinIndex, skinWeight } = this.geometry.attributes;
    const { x, y, z, w } = home.copy(target).applyMatrix4(this.bindMatrix);
    let sx = 0;
    let sy = 0;
    let sz = 0;
    for (let i = 0; i < 4; i++) {
      const weight = skinWeight!.getComponent(index, i);
      if (weight === 0) continue;
      const joint = skinIndex!.getComponent(index, i);
      const bone = bones[joint];
      if (!bone) continue;
      const line = places.of(bone);
      // Somebody may have filled this by hand.
      if (bone._matrixWorld !== null) places.keep(line, bone._matrixWorld.elements);
      // First as seen from the bone, then to where the bone is now.
      const a = boneInverses[joint]!.elements;
      const { worlds: b } = places;
      const at = line * WORLD;
      const bx = a[0] * x + a[4] * y + a[8] * z + a[12] * w;
      const by = a[1] * x + a[5] * y + a[9] * z + a[13] * w;
      const bz = a[2] * x + a[6] * y + a[10] * z + a[14] * w;
      sx += (b[at]! * bx + b[at + 3]! * by + b[at + 6]! * bz + b[at + 9]! * w) * weight;
      sy += (b[at + 1]! * bx + b[at + 4]! * by + b[at + 7]! * bz + b[at + 10]! * w) * weight;
      sz += (b[at + 2]! * bx + b[at + 5]! * by + b[at + 8]! * bz + b[at + 11]! * w) * weight;
    }
    home.set(sx, sy, sz, w).applyMatrix4(this.bindMatrixInverse);
    target.x = home.x;
    target.y = home.y;
    target.z = home.z;
    if ("w" in target) target.w = home.w;
    return target;
  }

  /** The same with all that the bones do to it. */
  override getVertexPosition(index: number, target: Vector3): Vector3 {
    return this.applyBoneTransform(index, super.getVertexPosition(index, target));
  }

  override getVertexAttribute<T extends Vector2 | Vector3 | Vector4>(name: string, index: number, target: T): T {
    super.getVertexAttribute(name, index, target);
    if (name === "position") return this.applyBoneTransform(index, target as Vector3) as T;
    if (name !== "normal" && name !== "tangent") return target;
    // The bones turn a direction, but they do not move it.
    const to = target as Vector3;
    const { x, y, z } = this.applyBoneTransform(index, way.set(to.x, to.y, to.z, 0));
    return Object.assign(target, { x, y, z });
  }

  /** Goes by where the bones are now. */
  computeBoundingBox(): void {
    const { count } = this.geometry.getAttribute("position");
    const box = (this.boundingBox ??= new Box3()).makeEmpty();
    for (let i = 0; i < count; i++) box.expandByPoint(this.getVertexPosition(i, point));
  }
  computeBoundingSphere(): void {
    const { count } = this.geometry.getAttribute("position");
    const ball = (this.boundingSphere ??= new Sphere()).makeEmpty();
    for (let i = 0; i < count; i++) ball.expandByPoint(this.getVertexPosition(i, point));
  }

  /** The copy hangs on the same bones. `cloneSkinned` copies a model together with its bones. */
  override copy(source: SkinnedMesh, recursive?: boolean): this {
    super.copy(source, recursive);
    this.skeleton = source.skeleton;
    this.bindMode = source.bindMode;
    this.bindMatrix.copy(source.bindMatrix);
    this.boundingBox = source.boundingBox?.clone() ?? null;
    this.boundingSphere = source.boundingSphere?.clone() ?? null;
    return this;
  }
}

brought.skins = skins;

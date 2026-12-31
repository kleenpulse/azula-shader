import type { BufferAttribute, InterleavedBufferAttribute } from "../geometry/attribute.ts";
import type { BufferGeometry } from "../geometry/geometry.ts";
import type { Object3D } from "../objects/object3d.ts";
import { worldOf } from "../objects/place.ts";
import type { Matrix4 } from "./matrix4.ts";
import type { Plane } from "./plane.ts";
import type { Sphere } from "./sphere.ts";
import { Vector3, type Vector3Like } from "./vector3.ts";

/** What an object may have that can be put in a box. */
interface Solid extends Object3D {
  geometry?: BufferGeometry;
  /** A box over all copies, on an `InstancedMesh`. */
  boundingBox?: Box3 | null;
  computeBoundingBox?(): void;
}

/** A box along the axes, from its lowest corner to its highest. Empty until something is put in. */
export class Box3 {
  min: Vector3;
  max: Vector3;

  constructor(min = new Vector3(Infinity, Infinity, Infinity), max = new Vector3(-Infinity, -Infinity, -Infinity)) {
    this.min = min;
    this.max = max;
  }

  get isBox3(): true {
    return true;
  }

  set(min: Vector3Like, max: Vector3Like): this {
    this.min.copy(min);
    this.max.copy(max);
    return this;
  }

  /** Around points that lie one after the other in a list, three numbers each. */
  setFromArray(array: ArrayLike<number>): this {
    this.makeEmpty();
    for (let i = 0; i < array.length; i += 3) this.expandByPoint(scratch.fromArray(array, i));
    return this;
  }

  setFromBufferAttribute(attribute: BufferAttribute | InterleavedBufferAttribute): this {
    this.makeEmpty();
    for (let i = 0; i < attribute.count; i++) this.expandByPoint(scratch.fromBufferAttribute(attribute, i));
    return this;
  }

  setFromPoints(points: readonly Vector3Like[]): this {
    this.makeEmpty();
    for (const point of points) this.expandByPoint(point);
    return this;
  }

  setFromCenterAndSize(center: Vector3Like, size: Vector3Like): this {
    scratch.copy(size).multiplyScalar(0.5);
    this.min.copy(center).sub(scratch);
    this.max.copy(center).add(scratch);
    return this;
  }

  /** The box around an object and everything in it, where it stands in the world. */
  setFromObject(object: Object3D, precise = false): this {
    return this.makeEmpty().expandByObject(object, precise);
  }

  clone(): this {
    return new (this.constructor as new () => this)().copy(this);
  }

  copy(box: Box3): this {
    return this.set(box.min, box.max);
  }

  toJSON(): { min: number[]; max: number[] } {
    return { min: this.min.toArray(), max: this.max.toArray() };
  }
  fromJSON(json: { min: number[]; max: number[] }): this {
    this.min.fromArray(json.min);
    this.max.fromArray(json.max);
    return this;
  }

  makeEmpty(): this {
    this.min.setScalar(Infinity);
    this.max.setScalar(-Infinity);
    return this;
  }

  isEmpty(): boolean {
    return this.max.x < this.min.x || this.max.y < this.min.y || this.max.z < this.min.z;
  }

  getCenter(target: Vector3): Vector3 {
    return this.isEmpty() ? target.set(0, 0, 0) : target.addVectors(this.min, this.max).multiplyScalar(0.5);
  }

  getSize(target: Vector3): Vector3 {
    return this.isEmpty() ? target.set(0, 0, 0) : target.subVectors(this.max, this.min);
  }

  expandByPoint(point: Vector3Like): this {
    this.min.min(point);
    this.max.max(point);
    return this;
  }

  expandByVector(vector: Vector3Like): this {
    this.min.sub(vector);
    this.max.add(vector);
    return this;
  }

  expandByScalar(scalar: number): this {
    this.min.addScalar(-scalar);
    this.max.addScalar(scalar);
    return this;
  }

  /**
   * Takes in an object and everything in it. The box around a turned box is larger than it has to be; `precise` goes through every single
   * point instead (but not on an `InstancedMesh`, whose copies would each need it).
   */
  expandByObject(object: Object3D, precise = false): this {
    const { geometry, boundingBox } = object as Solid;
    object.updateWorldMatrix(false, false);
    if (geometry) {
      const position = geometry.getAttribute("position");
      if (precise && position && boundingBox === undefined) {
        for (let i = 0; i < position.count; i++) this.expandByPoint(scratch.fromBufferAttribute(position, i).applyMatrix4(worldOf(object)));
      } else {
        const holder = boundingBox === undefined ? geometry : (object as Solid);
        if (!holder.boundingBox) holder.computeBoundingBox?.();
        if (holder.boundingBox) this.union(around.copy(holder.boundingBox).applyMatrix4(worldOf(object)));
      }
    }
    for (const child of object.children) this.expandByObject(child, precise);
    return this;
  }

  containsPoint(point: Vector3Like): boolean {
    const { min, max } = this;
    return point.x >= min.x && point.x <= max.x && point.y >= min.y && point.y <= max.y && point.z >= min.z && point.z <= max.z;
  }

  containsBox(box: Box3): boolean {
    const { min, max } = this;
    return min.x <= box.min.x && box.max.x <= max.x && min.y <= box.min.y && box.max.y <= max.y && min.z <= box.min.z && box.max.z <= max.z;
  }

  /** Where a point is between the two corners: from (0, 0, 0) in the lowest to (1, 1, 1) in the highest. */
  getParameter(point: Vector3Like, target: Vector3): Vector3 {
    const { min, max } = this;
    return target.set((point.x - min.x) / (max.x - min.x), (point.y - min.y) / (max.y - min.y), (point.z - min.z) / (max.z - min.z));
  }

  intersectsBox(box: Box3): boolean {
    const { min, max } = this;
    return box.max.x >= min.x && box.min.x <= max.x && box.max.y >= min.y && box.min.y <= max.y && box.max.z >= min.z && box.min.z <= max.z;
  }

  intersectsSphere(sphere: Sphere): boolean {
    return !sphere.isEmpty() && this.clampPoint(sphere.center, scratch).distanceToSquared(sphere.center) <= sphere.radius * sphere.radius;
  }

  intersectsPlane(plane: Plane): boolean {
    const { min, max } = this;
    const { x, y, z } = plane.normal;
    // The corners that lie farthest back and farthest forward, seen along the normal.
    const back = x * (x > 0 ? min.x : max.x) + y * (y > 0 ? min.y : max.y) + z * (z > 0 ? min.z : max.z);
    const front = x * (x > 0 ? max.x : min.x) + y * (y > 0 ? max.y : min.y) + z * (z > 0 ? max.z : min.z);
    return back <= -plane.constant && front >= -plane.constant;
  }

  /**
   * They are apart if there is a gap between them when they are seen along some line, and thirteen lines are enough to know: the axes,
   * those at right angles to an axis and an edge, and the normal. Tomas Akenine-Möller, "Fast 3D Triangle-Box Overlap Testing".
   */
  intersectsTriangle(triangle: { readonly a: Vector3Like; readonly b: Vector3Like; readonly c: Vector3Like }): boolean {
    if (this.isEmpty()) return false;
    half.subVectors(this.max, this.getCenter(scratch));
    pa.subVectors(triangle.a, scratch);
    pb.subVectors(triangle.b, scratch);
    pc.subVectors(triangle.c, scratch);
    if (isGap(1, 0, 0) || isGap(0, 1, 0) || isGap(0, 0, 1)) return false;
    ab.subVectors(pb, pa);
    bc.subVectors(pc, pb);
    ca.subVectors(pa, pc);
    for (const { x, y, z } of edges) if (isGap(0, -z, y) || isGap(z, 0, -x) || isGap(-y, x, 0)) return false;
    const { x, y, z } = ab.cross(bc);
    return !isGap(x, y, z);
  }

  clampPoint(point: Vector3Like, target: Vector3): Vector3 {
    return target.copy(point).clamp(this.min, this.max);
  }

  distanceToPoint(point: Vector3Like): number {
    return this.clampPoint(point, scratch).distanceTo(point);
  }

  getBoundingSphere(target: Sphere): Sphere {
    if (this.isEmpty()) return target.makeEmpty();
    this.getCenter(target.center);
    target.radius = this.getSize(scratch).length() * 0.5;
    return target;
  }

  /** What both have in common. */
  intersect(box: Box3): this {
    this.min.max(box.min);
    this.max.min(box.max);
    return this.isEmpty() ? this.makeEmpty() : this;
  }

  /** What holds both. */
  union(box: Box3): this {
    this.min.min(box.min);
    this.max.max(box.max);
    return this;
  }

  /** The box along the axes around this box once it has been moved, turned or stretched. */
  applyMatrix4(m: Matrix4): this {
    if (this.isEmpty()) return this;
    corners.copy(this);
    this.makeEmpty();
    const { min, max } = corners;
    for (let i = 0; i < 8; i++) {
      this.expandByPoint(scratch.set(i & 4 ? max.x : min.x, i & 2 ? max.y : min.y, i & 1 ? max.z : min.z).applyMatrix4(m));
    }
    return this;
  }

  translate(offset: Vector3Like): this {
    this.min.add(offset);
    this.max.add(offset);
    return this;
  }

  equals(box: Box3): boolean {
    return box.min.equals(this.min) && box.max.equals(this.max);
  }
}

const scratch = new Vector3();
const around = new Box3();
const corners = new Box3();

/** For a box and a triangle: half the size of the box, the corners as seen from its middle, and the edges between them. */
const half = new Vector3();
const pa = new Vector3();
const pb = new Vector3();
const pc = new Vector3();
const ab = new Vector3();
const bc = new Vector3();
const ca = new Vector3();
const edges = [ab, bc, ca];

/** Whether there is room between the two along a direction. */
function isGap(x: number, y: number, z: number): boolean {
  const reach = half.x * Math.abs(x) + half.y * Math.abs(y) + half.z * Math.abs(z);
  const a = pa.x * x + pa.y * y + pa.z * z;
  const b = pb.x * x + pb.y * y + pb.z * z;
  const c = pc.x * x + pc.y * y + pc.z * z;
  return Math.min(a, b, c) > reach || Math.max(a, b, c) < -reach;
}

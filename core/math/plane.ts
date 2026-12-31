import type { Box3 } from "./box3.ts";
import { Matrix3 } from "./matrix3.ts";
import type { Matrix4 } from "./matrix4.ts";
import type { Sphere } from "./sphere.ts";
import { Vector3, type Vector3Like } from "./vector3.ts";

/** A flat cut through all of space. `normal` points to its front, `constant` is how far the origin lies in front of it. */
export class Plane {
  // Only declared: fields would begin as undefined, and Chrome stays slow at writing numbers into those.
  declare normal: Vector3;
  declare constant: number;

  constructor(normal = new Vector3(1, 0, 0), constant = 0) {
    this.normal = normal;
    this.constant = constant;
  }

  get isPlane(): true {
    return true;
  }

  set(normal: Vector3Like, constant: number): this {
    this.normal.copy(normal);
    this.constant = constant;
    return this;
  }

  setComponents(x: number, y: number, z: number, w: number): this {
    this.normal.set(x, y, z);
    this.constant = w;
    return this;
  }

  setFromNormalAndCoplanarPoint(normal: Vector3Like, point: Vector3Like): this {
    this.normal.copy(normal);
    this.constant = -this.normal.dot(point);
    return this;
  }

  /** Through three points. Its front is where they run counterclockwise. */
  setFromCoplanarPoints(a: Vector3Like, b: Vector3Like, c: Vector3Like): this {
    const normal = scratch.subVectors(c, b).cross(other.subVectors(a, b)).normalize();
    return this.setFromNormalAndCoplanarPoint(normal, a);
  }

  clone(): this {
    return new (this.constructor as new () => this)().copy(this);
  }

  copy(plane: Plane): this {
    return this.set(plane.normal, plane.constant);
  }

  toJSON(): { normal: number[]; constant: number } {
    return { normal: this.normal.toArray(), constant: this.constant };
  }
  fromJSON(json: { normal: number[]; constant: number }): this {
    this.normal.fromArray(json.normal);
    this.constant = json.constant;
    return this;
  }

  /** Makes the normal one unit long without moving the plane. */
  normalize(): this {
    const s = 1 / this.normal.length();
    this.normal.multiplyScalar(s);
    this.constant *= s;
    return this;
  }

  /** The same plane with its front at the back. */
  negate(): this {
    this.normal.negate();
    this.constant *= -1;
    return this;
  }

  /** Positive in front, negative behind. */
  distanceToPoint(point: Vector3Like): number {
    return this.normal.dot(point) + this.constant;
  }

  /** From the skin of a ball: negative as soon as any of it is behind. */
  distanceToSphere(sphere: Sphere): number {
    return this.distanceToPoint(sphere.center) - sphere.radius;
  }

  projectPoint(point: Vector3Like, target: Vector3): Vector3 {
    const distance = this.distanceToPoint(point);
    return target.copy(point).addScaledVector(this.normal, -distance);
  }

  /** Where a line goes through it, or null. Without `clampToLine` the line goes on for ever beyond both of its ends. */
  intersectLine({ start, end }: { readonly start: Vector3Like; readonly end: Vector3Like }, target: Vector3, clampToLine = true): Vector3 | null {
    const way = other.subVectors(end, start);
    const slope = this.normal.dot(way);
    const distance = this.distanceToPoint(start);
    // Side by side with the plane, a line lies in it as a whole or not at all.
    if (slope === 0) return distance === 0 ? target.copy(start) : null;
    const t = -distance / slope;
    return clampToLine && (t < 0 || t > 1) ? null : target.copy(start).addScaledVector(way, t);
  }

  /** Whether its two ends are on different sides. To touch the plane is not enough. */
  intersectsLine({ start, end }: { readonly start: Vector3Like; readonly end: Vector3Like }): boolean {
    const from = this.distanceToPoint(start);
    const to = this.distanceToPoint(end);
    return (from < 0 && to > 0) || (from > 0 && to < 0);
  }

  intersectsBox(box: Box3): boolean {
    return box.intersectsPlane(this);
  }

  intersectsSphere(sphere: Sphere): boolean {
    return sphere.intersectsPlane(this);
  }

  /** Some point on it: the one nearest to the origin. */
  coplanarPoint(target: Vector3): Vector3 {
    return target.copy(this.normal).multiplyScalar(-this.constant);
  }

  applyMatrix4(m: Matrix4, normalMatrix = scratchMatrix.getNormalMatrix(m)): this {
    const point = this.coplanarPoint(scratch).applyMatrix4(m);
    this.normal.applyMatrix3(normalMatrix).normalize();
    this.constant = -point.dot(this.normal);
    return this;
  }

  translate(offset: Vector3Like): this {
    this.constant -= this.normal.dot(offset);
    return this;
  }

  equals(plane: Plane): boolean {
    return plane.normal.equals(this.normal) && plane.constant === this.constant;
  }
}

const scratch = new Vector3();
const other = new Vector3();
const scratchMatrix = new Matrix3();

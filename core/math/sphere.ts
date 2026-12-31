import { Box3 } from "./box3.ts";
import type { Matrix4 } from "./matrix4.ts";
import type { Plane } from "./plane.ts";
import { Vector3, type Vector3Like } from "./vector3.ts";

/** A ball. Empty as long as its radius is negative. */
export class Sphere {
  // Only declared: fields would begin as undefined, and Chrome stays slow at writing numbers into those.
  declare center: Vector3;
  declare radius: number;

  constructor(center = new Vector3(), radius = -1) {
    this.center = center;
    this.radius = radius;
  }

  get isSphere(): true {
    return true;
  }

  set(center: Vector3Like, radius: number): this {
    this.center.copy(center);
    this.radius = radius;
    return this;
  }

  /** The ball around the middle of the points' box (or around a centre of your own) that just holds them all. */
  setFromPoints(points: readonly Vector3Like[], center?: Vector3Like): this {
    if (center) this.center.copy(center);
    else box.setFromPoints(points).getCenter(this.center);
    let farthest = 0;
    for (const point of points) farthest = Math.max(farthest, this.center.distanceToSquared(point));
    this.radius = Math.sqrt(farthest);
    return this;
  }

  clone(): this {
    return new (this.constructor as new () => this)().copy(this);
  }

  copy(sphere: Sphere): this {
    return this.set(sphere.center, sphere.radius);
  }

  toJSON(): { radius: number; center: number[] } {
    return { radius: this.radius, center: this.center.toArray() };
  }
  fromJSON(json: { radius: number; center: number[] }): this {
    this.center.fromArray(json.center);
    this.radius = json.radius;
    return this;
  }

  isEmpty(): boolean {
    return this.radius < 0;
  }

  makeEmpty(): this {
    this.center.set(0, 0, 0);
    this.radius = -1;
    return this;
  }

  containsPoint(point: Vector3Like): boolean {
    return this.radius >= 0 && this.center.distanceToSquared(point) <= this.radius * this.radius;
  }

  /** From its skin, negative inside. */
  distanceToPoint(point: Vector3Like): number {
    return this.center.distanceTo(point) - this.radius;
  }

  intersectsSphere(sphere: Sphere): boolean {
    if (this.isEmpty() || sphere.isEmpty()) return false;
    const reach = this.radius + sphere.radius;
    return sphere.center.distanceToSquared(this.center) <= reach * reach;
  }

  intersectsBox(box: Box3): boolean {
    return box.intersectsSphere(this);
  }

  intersectsPlane(plane: Plane): boolean {
    return Math.abs(plane.distanceToPoint(this.center)) <= this.radius;
  }

  /** The point itself, or where it would be if it were pulled straight in to the skin. */
  clampPoint(point: Vector3Like, target: Vector3): Vector3 {
    const inside = this.center.distanceToSquared(point) <= this.radius * this.radius;
    target.copy(point);
    return inside ? target : target.sub(this.center).normalize().multiplyScalar(this.radius).add(this.center);
  }

  getBoundingBox(target: Box3): Box3 {
    return this.isEmpty() ? target.makeEmpty() : target.set(this.center, this.center).expandByScalar(this.radius);
  }

  /** Where it is stretched unevenly it grows as much as the longest side: too large rather than too small. */
  applyMatrix4(m: Matrix4): this {
    this.center.applyMatrix4(m);
    this.radius *= m.getMaxScaleOnAxis();
    return this;
  }

  translate(offset: Vector3Like): this {
    this.center.add(offset);
    return this;
  }

  /** The smallest ball that holds this one and a point. */
  expandByPoint(point: Vector3Like): this {
    if (this.isEmpty()) return this.set(point, 0);
    way.subVectors(point, this.center);
    const lengthSq = way.lengthSq();
    if (lengthSq > this.radius * this.radius) {
      const length = Math.sqrt(lengthSq);
      const missing = (length - this.radius) * 0.5;
      this.center.addScaledVector(way, missing / length);
      this.radius += missing;
    }
    return this;
  }

  union(sphere: Sphere): this {
    if (sphere.isEmpty()) return this;
    if (this.isEmpty()) return this.copy(sphere);
    if (this.center.equals(sphere.center)) {
      this.radius = Math.max(this.radius, sphere.radius);
      return this;
    }
    // The two points of the other ball that lie farthest apart on the line through both centres.
    reach.subVectors(sphere.center, this.center).setLength(sphere.radius);
    this.expandByPoint(far.addVectors(sphere.center, reach));
    return this.expandByPoint(far.subVectors(sphere.center, reach));
  }

  equals(sphere: Sphere): boolean {
    return sphere.center.equals(this.center) && sphere.radius === this.radius;
  }
}

const box = new Box3();
const way = new Vector3();
const reach = new Vector3();
const far = new Vector3();

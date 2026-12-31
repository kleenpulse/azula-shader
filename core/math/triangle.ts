import type { BufferAttribute, InterleavedBufferAttribute } from "../geometry/attribute.ts";
import type { Box3 } from "./box3.ts";
import { clamp } from "./mathutils.ts";
import type { Plane } from "./plane.ts";
import { Vector3, type Vector3Like } from "./vector3.ts";
import { Vector4 } from "./vector4.ts";

/** What can be blended from three others: a `Vector2`, `Vector3` or `Vector4`. */
interface Blend<T, From = T> {
  setScalar(scalar: number): T;
  addScaledVector(v: From, s: number): T;
}

/** Three corners. Its front is where they run counterclockwise. */
export class Triangle {
  a: Vector3;
  b: Vector3;
  c: Vector3;

  constructor(a = new Vector3(), b = new Vector3(), c = new Vector3()) {
    this.a = a;
    this.b = b;
    this.c = c;
  }

  /** One unit long, or 0 where the corners lie on a line. */
  static getNormal(a: Vector3Like, b: Vector3Like, c: Vector3Like, target: Vector3): Vector3 {
    target.subVectors(c, b).cross(v0.subVectors(a, b));
    const lengthSq = target.lengthSq();
    return lengthSq > 0 ? target.multiplyScalar(1 / Math.sqrt(lengthSq)) : target.set(0, 0, 0);
  }

  /** How much of each corner there is in a point: three shares that add up to 1. Null where the corners lie on a line. */
  static getBarycoord(point: Vector3Like, a: Vector3Like, b: Vector3Like, c: Vector3Like, target: Vector3): Vector3 | null {
    v0.subVectors(c, a);
    v1.subVectors(b, a);
    v2.subVectors(point, a);
    const d00 = v0.dot(v0);
    const d01 = v0.dot(v1);
    const d02 = v0.dot(v2);
    const d11 = v1.dot(v1);
    const d12 = v1.dot(v2);
    const area = d00 * d11 - d01 * d01;
    if (area === 0) {
      target.set(0, 0, 0);
      return null;
    }
    const s = 1 / area;
    const u = (d11 * d02 - d01 * d12) * s;
    const v = (d00 * d12 - d01 * d02) * s;
    return target.set(1 - u - v, v, u);
  }

  /** Whether a point lies within it, seen straight from above. */
  static containsPoint(point: Vector3Like, a: Vector3Like, b: Vector3Like, c: Vector3Like): boolean {
    return Triangle.getBarycoord(point, a, b, c, shares) !== null && shares.x >= 0 && shares.y >= 0 && shares.x + shares.y <= 1;
  }

  /** What there is at a point when `v1`, `v2` and `v3` are at the corners. Null, and all zeros, where those lie on a line. */
  static getInterpolation<T extends Blend<T>>(point: Vector3Like, p1: Vector3Like, p2: Vector3Like, p3: Vector3Like, v1: T, v2: T, v3: T, target: T): T | null {
    const inside = Triangle.getBarycoord(point, p1, p2, p3, shares) !== null;
    target.setScalar(0);
    return inside ? target.addScaledVector(v1, shares.x).addScaledVector(v2, shares.y).addScaledVector(v3, shares.z) : null;
  }

  /** The same for three points of a geometry, given how much of each there is: see `getBarycoord`. */
  static getInterpolatedAttribute<T extends Blend<T, Vector4>>(
    attr: BufferAttribute | InterleavedBufferAttribute,
    i1: number,
    i2: number,
    i3: number,
    barycoord: Vector3Like,
    target: T,
  ): T {
    return target
      .setScalar(0)
      .addScaledVector(item.fromBufferAttribute(attr, i1), barycoord.x)
      .addScaledVector(item.fromBufferAttribute(attr, i2), barycoord.y)
      .addScaledVector(item.fromBufferAttribute(attr, i3), barycoord.z);
  }

  /** Whether somebody who looks in a direction sees its front. */
  static isFrontFacing(a: Vector3Like, b: Vector3Like, c: Vector3Like, direction: Vector3Like): boolean {
    return v0.subVectors(c, b).cross(v1.subVectors(a, b)).dot(direction) < 0;
  }

  set(a: Vector3Like, b: Vector3Like, c: Vector3Like): this {
    this.a.copy(a);
    this.b.copy(b);
    this.c.copy(c);
    return this;
  }

  setFromPointsAndIndices(points: readonly Vector3Like[], i0: number, i1: number, i2: number): this {
    return this.set(points[i0]!, points[i1]!, points[i2]!);
  }

  setFromAttributeAndIndices(attribute: BufferAttribute | InterleavedBufferAttribute, i0: number, i1: number, i2: number): this {
    this.a.fromBufferAttribute(attribute, i0);
    this.b.fromBufferAttribute(attribute, i1);
    this.c.fromBufferAttribute(attribute, i2);
    return this;
  }

  clone(): this {
    return new (this.constructor as new () => this)().copy(this);
  }

  copy(triangle: Triangle): this {
    return this.set(triangle.a, triangle.b, triangle.c);
  }

  getArea(): number {
    return v0.subVectors(this.c, this.b).cross(v1.subVectors(this.a, this.b)).length() * 0.5;
  }

  getMidpoint(target: Vector3): Vector3 {
    return target
      .addVectors(this.a, this.b)
      .add(this.c)
      .multiplyScalar(1 / 3);
  }

  getNormal(target: Vector3): Vector3 {
    return Triangle.getNormal(this.a, this.b, this.c, target);
  }

  getPlane(target: Plane): Plane {
    return target.setFromCoplanarPoints(this.a, this.b, this.c);
  }

  getBarycoord(point: Vector3Like, target: Vector3): Vector3 | null {
    return Triangle.getBarycoord(point, this.a, this.b, this.c, target);
  }

  containsPoint(point: Vector3Like): boolean {
    return Triangle.containsPoint(point, this.a, this.b, this.c);
  }

  getInterpolation<T extends Blend<T>>(point: Vector3Like, v1: T, v2: T, v3: T, target: T): T | null {
    return Triangle.getInterpolation(point, this.a, this.b, this.c, v1, v2, v3, target);
  }

  isFrontFacing(direction: Vector3Like): boolean {
    return Triangle.isFrontFacing(this.a, this.b, this.c, direction);
  }

  intersectsBox(box: Box3): boolean {
    return box.intersectsTriangle(this);
  }

  /** The point of it that is nearest to another. */
  closestPointToPoint(p: Vector3Like, target: Vector3): Vector3 {
    const { a, b, c } = this;
    onEdge(p, a, b, nearest);
    compare(p, onEdge(p, b, c, next));
    compare(p, onEdge(p, c, a, next));
    // Straight below or above it is nearer still. Where the corners lie on a line, the edges are all there is.
    if (this.containsPoint(p)) compare(p, next.copy(a).multiplyScalar(shares.x).addScaledVector(b, shares.y).addScaledVector(c, shares.z));
    return target.copy(nearest);
  }

  equals(triangle: Triangle): boolean {
    return triangle.a.equals(this.a) && triangle.b.equals(this.b) && triangle.c.equals(this.c);
  }
}

const v0 = new Vector3();
const v1 = new Vector3();
const v2 = new Vector3();
const shares = new Vector3();
const item = new Vector4();
const nearest = new Vector3();
const next = new Vector3();

/** The nearest point to `p` on the straight line between two others. */
function onEdge(p: Vector3Like, from: Vector3Like, to: Vector3Like, target: Vector3): Vector3 {
  v0.subVectors(to, from);
  const share = clamp(v1.subVectors(p, from).dot(v0) / (v0.lengthSq() || 1), 0, 1);
  return share === 1 ? target.copy(to) : target.copy(from).addScaledVector(v0, share);
}

/** Keeps the nearer one of two points. */
function compare(p: Vector3Like, other: Vector3): void {
  if (other.distanceToSquared(p) < nearest.distanceToSquared(p)) nearest.copy(other);
}

import type { Box3 } from "./box3.ts";
import { clamp } from "./mathutils.ts";
import type { Matrix4 } from "./matrix4.ts";
import type { Plane } from "./plane.ts";
import type { Sphere } from "./sphere.ts";
import { Vector3, type Vector3Like } from "./vector3.ts";

/** A line that begins somewhere and runs on for ever. `direction` has to be one unit long. */
export class Ray {
  origin: Vector3;
  direction: Vector3;

  constructor(origin = new Vector3(), direction = new Vector3(0, 0, -1)) {
    this.origin = origin;
    this.direction = direction;
  }

  set(origin: Vector3Like, direction: Vector3Like): this {
    this.origin.copy(origin);
    this.direction.copy(direction);
    return this;
  }

  clone(): this {
    return new (this.constructor as new () => this)().copy(this);
  }

  copy(ray: Ray): this {
    return this.set(ray.origin, ray.direction);
  }

  /** The point at a distance `t` from its beginning. */
  at(t: number, target: Vector3): Vector3 {
    return target.copy(this.origin).addScaledVector(this.direction, t);
  }

  lookAt(point: Vector3Like): this {
    this.direction.copy(point).sub(this.origin).normalize();
    return this;
  }

  /** Lets it begin at a distance `t` from where it began. */
  recast(t: number): this {
    this.origin.addScaledVector(this.direction, t);
    return this;
  }

  closestPointToPoint(point: Vector3Like, target: Vector3): Vector3 {
    const along = target.subVectors(point, this.origin).dot(this.direction);
    return along < 0 ? target.copy(this.origin) : this.at(along, target);
  }

  distanceToPoint(point: Vector3Like): number {
    return Math.sqrt(this.distanceSqToPoint(point));
  }

  distanceSqToPoint(point: Vector3Like): number {
    return this.closestPointToPoint(point, scratch).distanceToSquared(point);
  }

  /**
   * How far it stays away from the straight line between two points, squared. Where the two come closest is written into the last two
   * vectors, if there are any. Christer Ericson, "Real-Time Collision Detection", 5.1.9.
   */
  distanceSqToSegment(v0: Vector3Like, v1: Vector3Like, optionalPointOnRay?: Vector3 | null, optionalPointOnSegment?: Vector3 | null): number {
    const { origin, direction } = this;
    middle.addVectors(v0, v1).multiplyScalar(0.5);
    along.subVectors(v1, v0);
    const half = along.length() / 2;
    along.normalize();
    way.subVectors(origin, middle);
    const nearest = way.dot(along);
    // As long as the sine of the angle between the two. Next to 1, the cosine could not tell a small angle from none.
    across.crossVectors(direction, along);
    const turned = across.lengthSq();
    // Side by side they are equally close everywhere. Then the end counts that is farther along the ray.
    let place = direction.dot(along) < 0 ? -half : half;
    if (turned > 1e-28) place = clamp(across.dot(way.crossVectors(direction, way)) / turned, -half, half);
    onSegment.copy(middle).addScaledVector(along, place);
    const distance = way.subVectors(onSegment, origin).dot(direction);
    // That is behind the ray, so what counts is where the ray begins.
    if (distance < 0) onSegment.copy(middle).addScaledVector(along, clamp(nearest, -half, half));
    this.at(Math.max(0, distance), way);
    optionalPointOnRay?.copy(way);
    optionalPointOnSegment?.copy(onSegment);
    return way.distanceToSquared(onSegment);
  }

  /** Where it first goes through the skin of a ball, or null. */
  intersectSphere(sphere: Sphere, target: Vector3): Vector3 | null {
    if (sphere.isEmpty()) return null;
    scratch.subVectors(sphere.center, this.origin);
    const nearest = scratch.dot(this.direction);
    const missSq = scratch.dot(scratch) - nearest * nearest;
    const radiusSq = sphere.radius * sphere.radius;
    if (missSq > radiusSq) return null;
    const half = Math.sqrt(radiusSq - missSq);
    const enters = nearest - half;
    const leaves = nearest + half;
    if (leaves < 0) return null;
    // From the inside it only ever comes out.
    return this.at(enters < 0 ? leaves : enters, target);
  }

  intersectsSphere(sphere: Sphere): boolean {
    return !sphere.isEmpty() && this.distanceSqToPoint(sphere.center) <= sphere.radius * sphere.radius;
  }

  /** How far it is to the plane along the ray, or null if it never gets there. */
  distanceToPlane(plane: Plane): number | null {
    const slope = plane.normal.dot(this.direction);
    if (slope === 0) return plane.distanceToPoint(this.origin) === 0 ? 0 : null;
    const t = -plane.distanceToPoint(this.origin) / slope;
    return t >= 0 ? t : null;
  }

  intersectPlane(plane: Plane, target: Vector3): Vector3 | null {
    const t = this.distanceToPlane(plane);
    return t === null ? null : this.at(t, target);
  }

  intersectsPlane(plane: Plane): boolean {
    const distance = plane.distanceToPoint(this.origin);
    return distance === 0 || plane.normal.dot(this.direction) * distance < 0;
  }

  /** Where it goes into a box, or comes out of it when it begins inside, or null. */
  intersectBox(box: Box3, target: Vector3): Vector3 | null {
    const { origin, direction } = this;
    const { min, max } = box;
    // The box is what three pairs of planes have in common: the ray is in it from the last way in to the first way out.
    let enters = NaN;
    let leaves = NaN;
    for (const axis of AXES) {
      const s = 1 / direction[axis];
      const near = ((s >= 0 ? min[axis] : max[axis]) - origin[axis]) * s;
      const far = ((s >= 0 ? max[axis] : min[axis]) - origin[axis]) * s;
      if (enters > far || near > leaves) return null;
      // 0 / 0 on the way, for a ray that runs within one of the planes, says nothing: any other number is better.
      if (near > enters || Number.isNaN(enters)) enters = near;
      if (far < leaves || Number.isNaN(leaves)) leaves = far;
    }
    return leaves < 0 ? null : this.at(enters >= 0 ? enters : leaves, target);
  }

  intersectsBox(box: Box3): boolean {
    return this.intersectBox(box, scratch) !== null;
  }

  /**
   * Where it goes through a triangle, or null. With `backfaceCulling`, only if that is seen from its front.
   * Sven Woop, Carsten Benthin and Ingo Wald, "Watertight Ray/Triangle Intersection": where two triangles share an edge, no ray slips
   * through between them.
   */
  intersectTriangle(a: Vector3Like, b: Vector3Like, c: Vector3Like, backfaceCulling: boolean, target: Vector3): Vector3 | null {
    const { origin: o, direction: d } = this;
    const [x, y, z] = [Math.abs(d.x), Math.abs(d.y), Math.abs(d.z)];
    // The axis that it follows most, and the other two in the order in which a triangle still faces the same way.
    const most = x >= y && x >= z ? 0 : y >= z ? 1 : 2;
    const kz = AXES[most]!;
    const kx = AXES[(most + (d[kz] < 0 ? 2 : 1)) % 3]!;
    const ky = AXES[(most + (d[kz] < 0 ? 1 : 2)) % 3]!;
    const sx = d[kx] / d[kz];
    const sy = d[ky] / d[kz];
    const az = a[kz] - o[kz];
    const bz = b[kz] - o[kz];
    const cz = c[kz] - o[kz];
    // How far each corner lies beside the ray.
    const ax = a[kx] - o[kx] - sx * az;
    const ay = a[ky] - o[ky] - sy * az;
    const bx = b[kx] - o[kx] - sx * bz;
    const by = b[ky] - o[ky] - sy * bz;
    const cx = c[kx] - o[kx] - sx * cz;
    const cy = c[ky] - o[ky] - sy * cz;
    // On which side of each edge the ray goes by: always the same one if it goes through.
    const u = cx * by - cy * bx;
    const v = ax * cy - ay * cx;
    const w = bx * ay - by * ax;
    if ((u < 0 || v < 0 || w < 0) && (backfaceCulling || u > 0 || v > 0 || w > 0)) return null;
    const t = (u * az + v * bz + w * cz) / ((u + v + w) * d[kz]);
    if (!(t >= 0)) return null;
    this.at(t, way);
    // A ray that runs along a triangle, not through it, divides next to nothing by next to nothing, and that can be anything.
    for (const k of AXES) if (strays(way[k] - o[k], a[k] - o[k], b[k] - o[k], c[k] - o[k])) return null;
    return target.copy(way);
  }

  applyMatrix4(m: Matrix4): this {
    this.origin.applyMatrix4(m);
    this.direction.transformDirection(m);
    return this;
  }

  equals(ray: Ray): boolean {
    return ray.origin.equals(this.origin) && ray.direction.equals(this.direction);
  }
}

const AXES = ["x", "y", "z"] as const;
const scratch = new Vector3();
const middle = new Vector3();
const along = new Vector3();
const across = new Vector3();
const way = new Vector3();
const onSegment = new Vector3();

/** Whether a place lies farther away from three others, along one axis, than can be put down to rounding. */
function strays(place: number, a: number, b: number, c: number): boolean {
  const low = Math.min(a, b, c);
  const high = Math.max(a, b, c);
  const slack = 1e-8 * Math.max(-low, high);
  return !(place >= low - slack && place <= high + slack);
}

import { clamp } from "./mathutils.ts";
import type { Matrix4 } from "./matrix4.ts";
import { Vector3, type Vector3Like } from "./vector3.ts";

/** Below this, the square of a length counts as none. */
const TINY = 1e-16;

/** A straight line from one point to another. */
export class Line3 {
  start: Vector3;
  end: Vector3;

  constructor(start = new Vector3(), end = new Vector3()) {
    this.start = start;
    this.end = end;
  }

  set(start: Vector3Like, end: Vector3Like): this {
    this.start.copy(start);
    this.end.copy(end);
    return this;
  }

  clone(): this {
    return new (this.constructor as new () => this)().copy(this);
  }

  copy(line: Line3): this {
    return this.set(line.start, line.end);
  }

  getCenter(target: Vector3): Vector3 {
    return target.addVectors(this.start, this.end).multiplyScalar(0.5);
  }

  /** From the start to the end. */
  delta(target: Vector3): Vector3 {
    return target.subVectors(this.end, this.start);
  }

  /** How long it is, squared. */
  distanceSq(): number {
    return this.start.distanceToSquared(this.end);
  }

  distance(): number {
    return this.start.distanceTo(this.end);
  }

  /** A point on it: 0 is the start, 1 the end. */
  at(t: number, target: Vector3): Vector3 {
    return this.delta(target).multiplyScalar(t).add(this.start);
  }

  /** Where on the line a point is nearest to another one, as `at` counts it. If it is clamped, the line ends at its ends. */
  closestPointToPointParameter(point: Vector3Like, clampToLine = false): number {
    const lengthSq = this.delta(along).lengthSq();
    if (lengthSq === 0) return 0;
    const t = along.dot(between.subVectors(point, this.start)) / lengthSq;
    return clampToLine ? clamp(t, 0, 1) : t;
  }

  closestPointToPoint(point: Vector3Like, clampToLine: boolean, target: Vector3): Vector3 {
    return this.at(this.closestPointToPointParameter(point, clampToLine), target);
  }

  /**
   * How close two lines come to each other, squared, and where: `c1` is the point on this one, `c2` the one on the other.
   * From Christer Ericson, Real-Time Collision Detection, 5.1.9.
   */
  distanceSqToLine3(line: Line3, c1 = here, c2 = there): number {
    const a = this.delta(along).lengthSq();
    const e = line.delta(other).lengthSq();
    between.subVectors(this.start, line.start);
    const c = along.dot(between);
    const f = other.dot(between);
    let s = 0;
    let t = 0;
    if (a > TINY && e > TINY) {
      // Where the two would meet if they went on for ever. Lines that run side by side are equally close everywhere.
      const b = along.dot(other);
      const apart = a * e - b * b;
      if (apart !== 0) s = clamp((b * f - c * e) / apart, 0, 1);
      t = (b * s + f) / e;
      // Beyond the end of the other line its end is the nearest, and this one has to be asked again from there.
      if (t < 0) s = clamp(-c / a, 0, 1);
      else if (t > 1) s = clamp((b - c) / a, 0, 1);
      t = clamp(t, 0, 1);
    } else if (e > TINY) t = clamp(f / e, 0, 1);
    else if (a > TINY) s = clamp(-c / a, 0, 1);
    c1.copy(this.start).addScaledVector(along, s);
    c2.copy(line.start).addScaledVector(other, t);
    return c1.distanceToSquared(c2);
  }

  applyMatrix4(m: Matrix4): this {
    this.start.applyMatrix4(m);
    this.end.applyMatrix4(m);
    return this;
  }

  equals(line: Line3): boolean {
    return line.start.equals(this.start) && line.end.equals(this.end);
  }
}

const along = new Vector3();
const other = new Vector3();
const between = new Vector3();
const here = new Vector3();
const there = new Vector3();

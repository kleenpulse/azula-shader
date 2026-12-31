import { clamp } from "../math/mathutils.ts";
import { Matrix4 } from "../math/matrix4.ts";
import type { Vector2Like } from "../math/vector2.ts";
import { Vector3 } from "../math/vector3.ts";
import type { Plain } from "../stock.ts";
import { readCurve, writeCurve } from "./curvejson.ts";

/** What a curve does with its points. `Vector2` and `Vector3` can do it, so a curve lies in the plane or in space. */
export interface CurvePoint extends Vector2Like {
  clone(): this;
  copy(v: Vector2Like): this;
  add(v: Vector2Like): this;
  sub(v: Vector2Like): this;
  multiplyScalar(s: number): this;
  addScaledVector(v: Vector2Like, s: number): this;
  normalize(): this;
  distanceTo(v: Vector2Like): number;
  equals(v: Vector2Like): boolean;
}

/** How far to either side of a point the direction of the curve is measured. */
const STEP = 0.0001;

/** A line that is followed from t = 0 to t = 1. */
export abstract class Curve<TVector extends CurvePoint> {
  readonly type: string = "Curve";
  /** The number of straight pieces its length is measured with. */
  arcLengthDivisions = 200;
  /** Say so after moving one of its points: its length is measured again. */
  needsUpdate = false;
  /** What `getLengths` has found, until something changes. */
  cacheArcLengths: number[] | null = null;

  /** Equal steps of `t` are quick to find, but not equally long. */
  abstract getPoint(t: number, optionalTarget?: TVector): TVector;
  /** The point after the share `u` of the length. */
  getPointAt(u: number, optionalTarget?: TVector): TVector {
    return this.getPoint(this.getUtoTmapping(u), optionalTarget);
  }

  getPoints(divisions = 5): TVector[] {
    return Array.from({ length: divisions + 1 }, (_, i) => this.getPoint(i / divisions));
  }
  /** Points that lie equally far apart along the curve. */
  getSpacedPoints(divisions = 5): TVector[] {
    return Array.from({ length: divisions + 1 }, (_, i) => this.getPointAt(i / divisions));
  }

  getLength(): number {
    return this.getLengths().at(-1)!;
  }
  /** How long the curve is up to each of its pieces. The first number is 0, the last one the whole length. */
  getLengths(divisions = this.arcLengthDivisions): number[] {
    if (this.cacheArcLengths?.length === divisions + 1 && !this.needsUpdate) return this.cacheArcLengths;
    this.needsUpdate = false;
    this.cacheArcLengths = [0];
    let last = this.getPoint(0);
    let sum = 0;
    for (let i = 1; i <= divisions; i++) {
      const next = this.getPoint(i / divisions);
      sum += next.distanceTo(last);
      this.cacheArcLengths.push(sum);
      last = next;
    }
    return this.cacheArcLengths;
  }
  updateArcLengths(): void {
    this.needsUpdate = true;
    this.getLengths();
  }

  /** From a share of the length, or from a `distance` along the curve, to the `t` of the same point. */
  getUtoTmapping(u: number, distance: number | null = null): number {
    const lengths = this.getLengths();
    const pieces = lengths.length - 1;
    const wanted = distance || u * lengths[pieces]!;
    let low = 0;
    let high = pieces;
    while (low <= high) {
      const middle = Math.floor((low + high) / 2);
      const off = lengths[middle]! - wanted;
      if (off === 0) return middle / pieces;
      if (off < 0) low = middle + 1;
      else high = middle - 1;
    }
    const before = lengths[high]!;
    return (high + (wanted - before) / (lengths[high + 1]! - before)) / pieces;
  }

  /** The direction in which the curve goes on, one unit long. */
  getTangent(t: number, optionalTarget?: TVector): TVector {
    const from = this.getPoint(Math.max(t - STEP, 0));
    const to = this.getPoint(Math.min(t + STEP, 1));
    return (optionalTarget ?? to.clone()).copy(to).sub(from).normalize();
  }
  getTangentAt(u: number, optionalTarget?: TVector): TVector {
    return this.getTangent(this.getUtoTmapping(u), optionalTarget);
  }

  /**
   * Three directions at right angles to each other for places at equal distances along a curve in space. From one place to the next
   * they turn no more than the curve itself does, so a tube that is built on them is not twisted.
   */
  computeFrenetFrames(segments: number, closed = false): { tangents: Vector3[]; normals: Vector3[]; binormals: Vector3[] } {
    const turn = new Matrix4();
    const axis = new Vector3();
    const tangents = Array.from({ length: segments + 1 }, (_, i) => this.getTangentAt(i / segments) as CurvePoint as Vector3);

    // The first normal lies between the curve and the axis of the world that it follows least.
    const first = tangents[0]!;
    const [x, y, z] = [Math.abs(first.x), Math.abs(first.y), Math.abs(first.z)];
    if (z <= x && z <= y) axis.set(0, 0, 1);
    else if (y <= x) axis.set(0, 1, 0);
    else axis.set(1, 0, 0);
    axis.crossVectors(first, axis).normalize();
    const normals = [new Vector3().crossVectors(first, axis)];
    for (let i = 1; i <= segments; i++) {
      const normal = normals[i - 1]!.clone();
      const angle = Math.acos(clamp(tangents[i - 1]!.dot(tangents[i]!), -1, 1));
      axis.crossVectors(tangents[i - 1]!, tangents[i]!);
      if (axis.length() > Number.EPSILON) normal.applyMatrix4(turn.makeRotationAxis(axis.normalize(), angle));
      normals.push(normal);
    }

    if (closed) {
      // The end has to meet the beginning. What is missing for that is shared out along the whole curve.
      const last = normals[segments]!;
      const missing = Math.acos(clamp(normals[0]!.dot(last), -1, 1)) / segments;
      const step = first.dot(axis.crossVectors(normals[0]!, last)) > 0 ? -missing : missing;
      for (let i = 1; i <= segments; i++) normals[i]!.applyMatrix4(turn.makeRotationAxis(tangents[i]!, step * i));
    }
    return { tangents, normals, binormals: normals.map((normal, i) => new Vector3().crossVectors(tangents[i]!, normal)) };
  }

  clone(): this {
    return new (this.constructor as new () => this)().copy(this);
  }
  copy(source: Curve<TVector>): this {
    this.arcLengthDivisions = source.arcLengthDivisions;
    this.cacheArcLengths = null;
    return this;
  }

  /** As plain data, for a file. */
  toJSON(): Plain {
    return writeCurve(this);
  }
  /** Takes over what `toJSON` has written. */
  fromJSON(json: Plain): this {
    readCurve(this, json);
    return this;
  }
}

import { Vector2 } from "../math/vector2.ts";
import { Vector3 } from "../math/vector3.ts";
import { Curve, type CurvePoint } from "./curve.ts";

abstract class Line<TVector extends CurvePoint> extends Curve<TVector> {
  v1: TVector;
  v2: TVector;

  constructor(v1: TVector, v2: TVector) {
    super();
    this.v1 = v1;
    this.v2 = v2;
  }

  getPoint(t: number, optionalTarget: TVector = this.v1.clone()): TVector {
    optionalTarget.copy(this.v2);
    return t === 1 ? optionalTarget : optionalTarget.sub(this.v1).multiplyScalar(t).add(this.v1);
  }
  /** On a straight line equal steps are equally long, so nothing has to be measured. */
  override getPointAt(u: number, optionalTarget?: TVector): TVector {
    return this.getPoint(u, optionalTarget);
  }
  override getTangent(_t: number, optionalTarget: TVector = this.v1.clone()): TVector {
    return optionalTarget.copy(this.v2).sub(this.v1).normalize();
  }
  override getTangentAt(u: number, optionalTarget?: TVector): TVector {
    return this.getTangent(u, optionalTarget);
  }

  override copy(source: Line<TVector>): this {
    this.v1.copy(source.v1);
    this.v2.copy(source.v2);
    return super.copy(source);
  }
}

export class LineCurve extends Line<Vector2> {
  readonly isLineCurve = true;
  override readonly type = "LineCurve";
  constructor(v1 = new Vector2(), v2 = new Vector2()) {
    super(v1, v2);
  }
}

export class LineCurve3 extends Line<Vector3> {
  readonly isLineCurve3 = true;
  override readonly type = "LineCurve3";
  constructor(v1 = new Vector3(), v2 = new Vector3()) {
    super(v1, v2);
  }
}

/** Leaves `v0` in the direction of `v1` and arrives at `v2` from there. */
abstract class QuadraticBezier<TVector extends CurvePoint> extends Curve<TVector> {
  v0: TVector;
  v1: TVector;
  v2: TVector;

  constructor(v0: TVector, v1: TVector, v2: TVector) {
    super();
    this.v0 = v0;
    this.v1 = v1;
    this.v2 = v2;
  }

  getPoint(t: number, optionalTarget: TVector = this.v0.clone()): TVector {
    const k = 1 - t;
    return optionalTarget
      .copy(this.v0)
      .multiplyScalar(k * k)
      .addScaledVector(this.v1, 2 * k * t)
      .addScaledVector(this.v2, t * t);
  }

  override copy(source: QuadraticBezier<TVector>): this {
    this.v0.copy(source.v0);
    this.v1.copy(source.v1);
    this.v2.copy(source.v2);
    return super.copy(source);
  }
}

export class QuadraticBezierCurve extends QuadraticBezier<Vector2> {
  readonly isQuadraticBezierCurve = true;
  override readonly type = "QuadraticBezierCurve";
  constructor(v0 = new Vector2(), v1 = new Vector2(), v2 = new Vector2()) {
    super(v0, v1, v2);
  }
}

export class QuadraticBezierCurve3 extends QuadraticBezier<Vector3> {
  readonly isQuadraticBezierCurve3 = true;
  override readonly type = "QuadraticBezierCurve3";
  constructor(v0 = new Vector3(), v1 = new Vector3(), v2 = new Vector3()) {
    super(v0, v1, v2);
  }
}

/** Leaves `v0` in the direction of `v1` and arrives at `v3` from that of `v2`. */
abstract class CubicBezier<TVector extends CurvePoint> extends Curve<TVector> {
  v0: TVector;
  v1: TVector;
  v2: TVector;
  v3: TVector;

  constructor(v0: TVector, v1: TVector, v2: TVector, v3: TVector) {
    super();
    this.v0 = v0;
    this.v1 = v1;
    this.v2 = v2;
    this.v3 = v3;
  }

  getPoint(t: number, optionalTarget: TVector = this.v0.clone()): TVector {
    const k = 1 - t;
    return optionalTarget
      .copy(this.v0)
      .multiplyScalar(k * k * k)
      .addScaledVector(this.v1, 3 * k * k * t)
      .addScaledVector(this.v2, 3 * k * t * t)
      .addScaledVector(this.v3, t * t * t);
  }

  override copy(source: CubicBezier<TVector>): this {
    this.v0.copy(source.v0);
    this.v1.copy(source.v1);
    this.v2.copy(source.v2);
    this.v3.copy(source.v3);
    return super.copy(source);
  }
}

export class CubicBezierCurve extends CubicBezier<Vector2> {
  readonly isCubicBezierCurve = true;
  override readonly type = "CubicBezierCurve";
  constructor(v0 = new Vector2(), v1 = new Vector2(), v2 = new Vector2(), v3 = new Vector2()) {
    super(v0, v1, v2, v3);
  }
}

export class CubicBezierCurve3 extends CubicBezier<Vector3> {
  readonly isCubicBezierCurve3 = true;
  override readonly type = "CubicBezierCurve3";
  constructor(v0 = new Vector3(), v1 = new Vector3(), v2 = new Vector3(), v3 = new Vector3()) {
    super(v0, v1, v2, v3);
  }
}

/** One coordinate of a line from `b` to `c` that sets off with the slope `s` and arrives with the slope `e`. */
const bend = (b: number, c: number, s: number, e: number, t: number) =>
  b + s * t + (-3 * b + 3 * c - 2 * s - e) * (t * t) + (2 * b - 2 * c + s + e) * (t * t * t);

/** The slope at the second of three points that lie `ab` and `bc` apart. */
const slope = (a: number, b: number, c: number, ab: number, bc: number) => (b - a) / ab - (c - a) / (ab + bc) + (c - b) / bc;

/** The same line where it passes four points and the slopes come from their neighbours. */
const pass = (a: number, b: number, c: number, d: number, ab: number, bc: number, cd: number, t: number) =>
  bend(b, c, slope(a, b, c, ab, bc) * bc, slope(b, c, d, bc, cd) * bc, t);

export type CatmullRomCurve3CurveType = "centripetal" | "chordal" | "catmullrom";

const before = new Vector3();
const after = new Vector3();

/**
 * A smooth line through all of its points. "centripetal" never forms loops, however unevenly the points lie; "chordal" swings out
 * further; "catmullrom" does not care how far the points lie apart and obeys `tension`.
 */
export class CatmullRomCurve3 extends Curve<Vector3> {
  readonly isCatmullRomCurve3 = true;
  override readonly type = "CatmullRomCurve3";
  points: Vector3[];
  closed: boolean;
  curveType: CatmullRomCurve3CurveType;
  tension: number;

  constructor(points: Vector3[] = [], closed = false, curveType: CatmullRomCurve3CurveType = "centripetal", tension = 0.5) {
    super();
    this.points = points;
    this.closed = closed;
    this.curveType = curveType;
    this.tension = tension;
  }

  getPoint(t: number, optionalTarget = new Vector3()): Vector3 {
    const { points, closed, tension } = this;
    const { length } = points;
    // The curve is on its way from the point `i` to the next one.
    const place = (length - (closed ? 0 : 1)) * t;
    let i = Math.floor(place);
    let way = place - i;
    if (closed) i += i > 0 ? 0 : (Math.floor(Math.abs(i) / length) + 1) * length;
    else if (way === 0 && i === length - 1) {
      i--;
      way = 1;
    }
    const b = points[i % length]!;
    const c = points[(i + 1) % length]!;
    // Beyond an open end the line goes on as straight as it came.
    const a = closed || i > 0 ? points[(i - 1) % length]! : before.subVectors(points[0]!, points[1]!).add(points[0]!);
    const d = closed || i + 2 < length ? points[(i + 2) % length]! : after.subVectors(points[length - 1]!, points[length - 2]!).add(points[length - 1]!);

    if (this.curveType === "catmullrom")
      return optionalTarget.set(
        bend(b.x, c.x, tension * (c.x - a.x), tension * (d.x - b.x), way),
        bend(b.y, c.y, tension * (c.y - a.y), tension * (d.y - b.y), way),
        bend(b.z, c.z, tension * (c.z - a.z), tension * (d.z - b.z), way),
      );
    const power = this.curveType === "chordal" ? 0.5 : 0.25;
    // Two points at the same place would lie no time apart.
    let bc = b.distanceToSquared(c) ** power;
    if (bc < 1e-4) bc = 1;
    let ab = a.distanceToSquared(b) ** power;
    if (ab < 1e-4) ab = bc;
    let cd = c.distanceToSquared(d) ** power;
    if (cd < 1e-4) cd = bc;
    return optionalTarget.set(pass(a.x, b.x, c.x, d.x, ab, bc, cd, way), pass(a.y, b.y, c.y, d.y, ab, bc, cd, way), pass(a.z, b.z, c.z, d.z, ab, bc, cd, way));
  }

  override copy(source: CatmullRomCurve3): this {
    this.points = source.points.map((p) => p.clone());
    this.closed = source.closed;
    this.curveType = source.curveType;
    this.tension = source.tension;
    return super.copy(source);
  }
}

/** A smooth line through all of its points in the plane. */
export class SplineCurve extends Curve<Vector2> {
  readonly isSplineCurve = true;
  override readonly type = "SplineCurve";
  points: Vector2[];

  constructor(points: Vector2[] = []) {
    super();
    this.points = points;
  }

  getPoint(t: number, optionalTarget = new Vector2()): Vector2 {
    const { points } = this;
    const last = points.length - 1;
    const place = last * t;
    const i = Math.floor(place);
    const way = place - i;
    const a = points[Math.max(i - 1, 0)]!;
    const b = points[i]!;
    const c = points[Math.min(i + 1, last)]!;
    const d = points[Math.min(i + 2, last)]!;
    return optionalTarget.set(spline(a.x, b.x, c.x, d.x, way), spline(a.y, b.y, c.y, d.y, way));
  }

  override copy(source: SplineCurve): this {
    this.points = source.points.map((p) => p.clone());
    return super.copy(source);
  }
}

/** `bend` with slopes half as steep as the line between the neighbours, summed up from the other end, which rounds differently. */
const spline = (a: number, b: number, c: number, d: number, t: number) => {
  const s = (c - a) * 0.5;
  const e = (d - b) * 0.5;
  return (2 * b - 2 * c + s + e) * (t * t * t) + (-3 * b + 3 * c - 2 * s - e) * (t * t) + s * t + b;
};

const TURN = Math.PI * 2;

/** An ellipse round (aX, aY), or a part of one, turned by `aRotation`. */
export class EllipseCurve extends Curve<Vector2> {
  readonly isEllipseCurve = true;
  override readonly type: string = "EllipseCurve";
  aX: number;
  aY: number;
  xRadius: number;
  yRadius: number;
  aStartAngle: number;
  aEndAngle: number;
  aClockwise: boolean;
  aRotation: number;

  constructor(aX = 0, aY = 0, xRadius = 1, yRadius = 1, aStartAngle = 0, aEndAngle = TURN, aClockwise = false, aRotation = 0) {
    super();
    this.aX = aX;
    this.aY = aY;
    this.xRadius = xRadius;
    this.yRadius = yRadius;
    this.aStartAngle = aStartAngle;
    this.aEndAngle = aEndAngle;
    this.aClockwise = aClockwise;
    this.aRotation = aRotation;
  }

  getPoint(t: number, optionalTarget = new Vector2()): Vector2 {
    // How far it goes round: up to one turn, and back instead of on when it runs clockwise.
    let sweep = this.aEndAngle - this.aStartAngle;
    const still = Math.abs(sweep) < Number.EPSILON;
    while (sweep < 0) sweep += TURN;
    while (sweep > TURN) sweep -= TURN;
    if (sweep < Number.EPSILON) sweep = still ? 0 : TURN;
    if (this.aClockwise && !still) sweep = sweep === TURN ? -TURN : sweep - TURN;

    const angle = this.aStartAngle + t * sweep;
    optionalTarget.set(this.aX + this.xRadius * Math.cos(angle), this.aY + this.yRadius * Math.sin(angle));
    if (this.aRotation === 0) return optionalTarget;
    const cos = Math.cos(this.aRotation);
    const sin = Math.sin(this.aRotation);
    const x = optionalTarget.x - this.aX;
    const y = optionalTarget.y - this.aY;
    return optionalTarget.set(x * cos - y * sin + this.aX, x * sin + y * cos + this.aY);
  }

  override copy(source: EllipseCurve): this {
    this.aX = source.aX;
    this.aY = source.aY;
    this.xRadius = source.xRadius;
    this.yRadius = source.yRadius;
    this.aStartAngle = source.aStartAngle;
    this.aEndAngle = source.aEndAngle;
    this.aClockwise = source.aClockwise;
    this.aRotation = source.aRotation;
    return super.copy(source);
  }
}

/** An ellipse with only one radius. */
export class ArcCurve extends EllipseCurve {
  readonly isArcCurve = true;
  override readonly type = "ArcCurve";
  constructor(aX?: number, aY?: number, aRadius?: number, aStartAngle?: number, aEndAngle?: number, aClockwise?: boolean) {
    super(aX, aY, aRadius, aRadius, aStartAngle, aEndAngle, aClockwise);
  }
}

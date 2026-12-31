import { generateUUID } from "../math/mathutils.ts";
import { Vector2, type Vector2Like } from "../math/vector2.ts";
import { Vector3 } from "../math/vector3.ts";
import { NAME } from "../name.ts";
import type { Plain } from "../stock.ts";
import { Curve, type CurvePoint } from "./curve.ts";
import { CubicBezierCurve, EllipseCurve, LineCurve, LineCurve3, QuadraticBezierCurve, SplineCurve } from "./curves.ts";
import * as curves from "./curves.ts";

/** Makes a curve from what its `toJSON` has written. */
export function curveFrom(json: Plain): Curve<CurvePoint> {
  const known: Record<string, unknown> = { ...curves, CurvePath, Path, Shape };
  const Kind = known[json.type] as (new () => Curve<CurvePoint>) | undefined;
  if (!Kind) throw new Error(`${NAME}: nobody knows a curve called "${json.type}".`);
  return new Kind().fromJSON(json);
}

/** Several curves, one after the other. */
export class CurvePath<TVector extends CurvePoint> extends Curve<TVector> {
  override readonly type: string = "CurvePath";
  curves: Curve<TVector>[] = [];
  /** Whether a list of its points ends with the first one. */
  autoClose = false;
  /** What `getCurveLengths` has found, until something changes. */
  cacheLengths: number[] | null = null;

  add(curve: Curve<TVector>): void {
    this.curves.push(curve);
  }
  /** Goes back to where it began, on a straight line, unless it is there already. */
  closePath(): this {
    const start: CurvePoint = this.curves[0]!.getPoint(0);
    const end: CurvePoint = this.curves.at(-1)!.getPoint(1);
    const back = start instanceof Vector3 ? new LineCurve3(end as Vector3, start) : new LineCurve(end as Vector2, start as Vector2);
    if (!start.equals(end)) this.add(back as unknown as Curve<TVector>);
    return this;
  }

  /** Here `t` is a share of the whole length already. */
  getPoint(t: number, optionalTarget?: TVector): TVector {
    const way = Math.min(t, 1) * this.getLength();
    const sums = this.getCurveLengths();
    const i = sums.findIndex((sum) => sum >= way);
    const curve = this.curves[i]!;
    const length = curve.getLength();
    return curve.getPointAt(length === 0 ? 0 : 1 - (sums[i]! - way) / length, optionalTarget);
  }

  override getLength(): number {
    return this.getCurveLengths().at(-1) ?? 0;
  }
  /** How long it is up to the end of each of its curves. */
  getCurveLengths(): number[] {
    if (this.cacheLengths?.length === this.curves.length) return this.cacheLengths;
    let sum = 0;
    this.cacheLengths = this.curves.map((curve) => (sum += curve.getLength()));
    return this.cacheLengths;
  }
  override updateArcLengths(): void {
    this.needsUpdate = true;
    this.cacheLengths = null;
    this.getCurveLengths();
  }

  override getSpacedPoints(divisions = 40): TVector[] {
    // Equal steps of `t` are equally long here, so nothing is left to do for `getPointAt`.
    const points = super.getPoints(divisions);
    if (this.autoClose) points.push(points[0]!);
    return points;
  }
  /** Bent curves get `divisions` pieces each, ellipses twice as many, splines as many between two of their points, straight lines one. */
  override getPoints(divisions = 12): TVector[] {
    const points: TVector[] = [];
    for (const curve of this.curves as Curve<CurvePoint>[]) {
      let pieces = divisions;
      if (curve instanceof EllipseCurve) pieces = divisions * 2;
      else if (curve instanceof LineCurve || curve instanceof LineCurve3) pieces = 1;
      else if (curve instanceof SplineCurve) pieces = divisions * curve.points.length;
      // Where one curve ends and the next one begins there is one point, not two.
      for (const point of curve.getPoints(pieces) as TVector[]) if (!points.at(-1)?.equals(point)) points.push(point);
    }
    if (this.autoClose && points.length > 1 && !points.at(-1)!.equals(points[0]!)) points.push(points[0]!);
    return points;
  }

  override copy(source: CurvePath<TVector>): this {
    this.curves = source.curves.map((curve) => curve.clone());
    this.autoClose = source.autoClose;
    this.cacheLengths = null;
    return super.copy(source);
  }

  override fromJSON(json: Plain): this {
    this.curves = json.curves.map(curveFrom);
    this.cacheLengths = null;
    return super.fromJSON(json);
  }
}

/** Drawn with a pen in the plane, like a path on a canvas. */
export class Path extends CurvePath<Vector2> {
  override readonly type: string = "Path";
  /** Where the pen is. */
  currentPoint = new Vector2();

  constructor(points?: readonly Vector2Like[]) {
    super();
    if (points) this.setFromPoints(points);
  }

  /** Straight lines from one point to the next. */
  setFromPoints(points: readonly Vector2Like[]): this {
    points.forEach(({ x, y }, i) => (i ? this.lineTo(x, y) : this.moveTo(x, y)));
    return this;
  }
  moveTo(x: number, y: number): this {
    this.currentPoint.set(x, y);
    return this;
  }
  lineTo(x: number, y: number): this {
    return this.draw(new LineCurve(this.currentPoint.clone(), new Vector2(x, y)));
  }
  quadraticCurveTo(aCPx: number, aCPy: number, aX: number, aY: number): this {
    return this.draw(new QuadraticBezierCurve(this.currentPoint.clone(), new Vector2(aCPx, aCPy), new Vector2(aX, aY)));
  }
  bezierCurveTo(aCP1x: number, aCP1y: number, aCP2x: number, aCP2y: number, aX: number, aY: number): this {
    return this.draw(new CubicBezierCurve(this.currentPoint.clone(), new Vector2(aCP1x, aCP1y), new Vector2(aCP2x, aCP2y), new Vector2(aX, aY)));
  }
  splineThru(pts: Vector2[]): this {
    return this.draw(new SplineCurve([this.currentPoint.clone(), ...pts]));
  }

  /** `arc` and `ellipse` count from where the pen is, `absarc` and `absellipse` from the origin. */
  arc(aX = 0, aY = 0, aRadius?: number, aStartAngle?: number, aEndAngle?: number, aClockwise?: boolean): this {
    return this.ellipse(aX, aY, aRadius, aRadius, aStartAngle, aEndAngle, aClockwise);
  }
  absarc(aX?: number, aY?: number, aRadius?: number, aStartAngle?: number, aEndAngle?: number, aClockwise?: boolean): this {
    return this.absellipse(aX, aY, aRadius, aRadius, aStartAngle, aEndAngle, aClockwise);
  }
  ellipse(aX = 0, aY = 0, xRadius?: number, yRadius?: number, aStartAngle?: number, aEndAngle?: number, aClockwise?: boolean, aRotation?: number): this {
    const { x, y } = this.currentPoint;
    return this.absellipse(aX + x, aY + y, xRadius, yRadius, aStartAngle, aEndAngle, aClockwise, aRotation);
  }
  absellipse(
    aX?: number,
    aY?: number,
    xRadius?: number,
    yRadius?: number,
    aStartAngle?: number,
    aEndAngle?: number,
    aClockwise?: boolean,
    aRotation?: number,
  ): this {
    const curve = new EllipseCurve(aX, aY, xRadius, yRadius, aStartAngle, aEndAngle, aClockwise, aRotation);
    const start = curve.getPoint(0);
    if (this.curves.length > 0 && !start.equals(this.currentPoint)) this.lineTo(start.x, start.y);
    return this.draw(curve);
  }

  private draw(curve: Curve<Vector2>): this {
    this.add(curve);
    curve.getPoint(1, this.currentPoint);
    return this;
  }

  override copy(source: Path): this {
    this.currentPoint.copy(source.currentPoint);
    return super.copy(source);
  }
}

/** An outline with holes in it, to be filled or pulled out into a body. */
export class Shape extends Path {
  override readonly type = "Shape";
  holes: Path[] = [];
  private ownUuid: string | undefined = undefined;

  /** A name that nothing else has, made when it is asked for the first time. */
  get uuid(): string {
    return (this.ownUuid ??= generateUUID());
  }
  set uuid(uuid: string) {
    this.ownUuid = uuid;
  }

  getPointsHoles(divisions?: number): Vector2[][] {
    return this.holes.map((hole) => hole.getPoints(divisions));
  }
  extractPoints(divisions?: number): { shape: Vector2[]; holes: Vector2[][] } {
    return { shape: this.getPoints(divisions), holes: this.getPointsHoles(divisions) };
  }

  override copy(source: Shape): this {
    this.holes = source.holes.map((hole) => hole.clone());
    return super.copy(source);
  }

  override fromJSON(json: Plain): this {
    this.holes = json.holes.map((hole: Plain) => new Path().fromJSON(hole));
    return super.fromJSON(json);
  }
}

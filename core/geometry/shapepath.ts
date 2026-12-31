import { Box2 } from "../math/box2.ts";
import { Color } from "../math/color.ts";
import { Vector2, type Vector2Like } from "../math/vector2.ts";
import { NAME } from "../name.ts";
import { Path, Shape } from "./path.ts";
import { area } from "./triangulate.ts";

/** One of the outlines, and what those around it make of it. */
interface Outline {
  path: Path;
  points: Vector2[];
  box: Box2;
  size: number;
  /** A place inside it. */
  place: Vector2;
  /** How many outlines run round that place: one to the left counts up, one to the right counts down. */
  turns: number;
  /** The closest one around it that is an edge as well. */
  around?: Outline;
  /** Whether it has colour on one side only. */
  isEdge: boolean;
  /** What it is the outside of. A hole has none. */
  shape?: Shape;
}

/** Several outlines that are filled together, as in a letter or in a `<path>` of SVG. Which of them are holes is for `toShapes` to find out. */
export class ShapePath {
  readonly type: string = "ShapePath";
  color = new Color();
  subPaths: Path[] = [];
  /** The one that is being drawn. It begins with `moveTo`. */
  currentPath: Path | null = null;
  /** `toShapes` fills by the rule in `userData.style.fillRule`: "nonzero", or "evenodd". */
  userData: Record<string, unknown> = {};

  /** Begins another outline. */
  moveTo(x: number, y: number): this {
    this.currentPath = new Path().moveTo(x, y);
    this.subPaths.push(this.currentPath);
    return this;
  }
  lineTo(x: number, y: number): this {
    this.currentPath!.lineTo(x, y);
    return this;
  }
  quadraticCurveTo(aCPx: number, aCPy: number, aX: number, aY: number): this {
    this.currentPath!.quadraticCurveTo(aCPx, aCPy, aX, aY);
    return this;
  }
  bezierCurveTo(aCP1x: number, aCP1y: number, aCP2x: number, aCP2y: number, aX: number, aY: number): this {
    this.currentPath!.bezierCurveTo(aCP1x, aCP1y, aCP2x, aCP2y, aX, aY);
    return this;
  }
  splineThru(pts: Vector2[]): this {
    this.currentPath!.splineThru(pts);
    return this;
  }

  /**
   * One shape for everything that is filled and hangs together, with its holes in it. What is filled inside a hole is a shape of its own.
   * The outlines are gone through from the largest to the smallest, as `reorientPaths` in paper.js does it (Lehni and Puckett).
   */
  toShapes(): Shape[] {
    const rule = (this.userData.style as { fillRule?: string } | undefined)?.fillRule || "nonzero";
    if (rule !== "nonzero" && rule !== "evenodd") console.warn(`${NAME}: there is no rule "${rule}" to fill a path by, so it is "nonzero".`);
    const isFull = (turns: number): boolean => (rule === "evenodd" ? turns % 2 !== 0 : turns !== 0);

    const outlines = this.subPaths.flatMap(measure).sort((a, b) => b.size - a.size);
    const shapes: Shape[] = [];
    outlines.forEach((outline, i) => {
      const next = outlines.slice(0, i).findLast(({ box, points }) => box.containsBox(outline.box) && isInside(outline.place, points));
      const outside = next?.turns ?? 0;
      outline.turns += outside;
      outline.isEdge = isFull(outline.turns) !== isFull(outside);
      outline.around = next?.isEdge ? next : next?.around;
      if (!outline.isEdge) return;
      const { around, path } = outline;
      if (around?.shape) around.shape.holes.push(sharing(new Path(), path));
      else shapes.push((outline.shape = sharing(new Shape(), path)));
    });
    return shapes;
  }
}

/** Nothing for an outline that has no inside. */
function measure(path: Path): Outline[] {
  const points = path.getPoints();
  const size = points.length < 3 ? 0 : area(points);
  if (size === 0) return [];
  const box = new Box2().setFromPoints(points);
  return [{ path, points, box, size: Math.abs(size), place: placeInside(points, box), turns: size < 0 ? -1 : 1, isEdge: false }];
}

function sharing<T extends Path>(to: T, { curves }: Path): T {
  to.curves = curves;
  return to;
}

/** Where an outline crosses a height, from left to right. */
function crossings(points: readonly Vector2Like[], y: number): number[] {
  const found: number[] = [];
  let b = points.at(-1)!;
  for (const a of points) {
    if (a.y > y !== b.y > y) found.push(((b.x - a.x) * (y - a.y)) / (b.y - a.y) + a.x);
    b = a;
  }
  return found.sort((a, b) => a - b);
}

/** Whether an odd number of its sides lie to the right of the place. */
function isInside({ x, y }: Vector2Like, points: readonly Vector2Like[]): boolean {
  return crossings(points, y).filter((side) => x < side).length % 2 === 1;
}

/** The middle of the outline, or, if that is outside, of the first piece at the same height that is not. */
function placeInside(points: readonly Vector2[], box: Box2): Vector2 {
  const place = box.getCenter(new Vector2());
  if (isInside(place, points)) return place;
  const [left, right] = crossings(points, place.y);
  if (right !== undefined) place.x = (left! + right) / 2;
  return place;
}

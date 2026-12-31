import type { Vector2Like } from "../math/vector2.ts";
import { area, triangulate } from "./triangulate.ts";

export class ShapeUtils {
  /** Positive when the outline runs counterclockwise. */
  static area(contour: readonly Vector2Like[]): number {
    return area(contour);
  }

  static isClockWise(pts: readonly Vector2Like[]): boolean {
    return area(pts) < 0;
  }

  /**
   * Fills an outline with triangles, around its holes. They are given by the numbers of their points, those of the outline first,
   * then those of the holes. A last point that is the same as the first one is taken off its list.
   */
  static triangulateShape(contour: Vector2Like[], holes: Vector2Like[][]): number[][] {
    for (const ring of [contour, ...holes]) {
      const end = ring.at(-1)!;
      if (ring.length > 2 && end.x === ring[0]!.x && end.y === ring[0]!.y) ring.pop();
    }
    const flat = triangulate(contour, holes);
    return Array.from({ length: flat.length / 3 }, (_, i) => flat.slice(i * 3, i * 3 + 3));
  }
}

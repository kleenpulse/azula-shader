import { Color, type ColorRepresentation } from "../math/color.ts";
import { ink, shape, Strokes } from "./strokes.ts";

/** A floor of squares, `size` wide. The two lines through its middle have the first colour, all others the second. */
export class GridHelper extends Strokes {
  override readonly type: string = "GridHelper";

  constructor(size = 10, divisions = 10, color1: ColorRepresentation = 0x444444, color2: ColorRepresentation = 0x888888) {
    const [middle, others] = [new Color(color1).toArray(), new Color(color2).toArray()];
    const half = size / 2;
    const points: number[] = [];
    const colours: number[] = [];
    for (let i = 0; i <= divisions; i++) {
      const at = (i * size) / divisions - half;
      points.push(-half, 0, at, half, 0, at, at, 0, -half, at, 0, half);
      const colour = i * 2 === divisions ? middle : others;
      colours.push(...colour, ...colour, ...colour, ...colour);
    }
    super(shape(points, colours), ink({ vertexColors: true }));
  }
}

/** A floor like a target: `rings` round its middle, cut into `sectors`. The two colours take turns. */
export class PolarGridHelper extends Strokes {
  override readonly type: string = "PolarGridHelper";

  /** A ring is made of so many `divisions`. */
  constructor(radius = 10, sectors = 16, rings = 8, divisions = 64, color1: ColorRepresentation = 0x444444, color2: ColorRepresentation = 0x888888) {
    const inks = [new Color(color2).toArray(), new Color(color1).toArray()];
    const points: number[] = [];
    const colours: number[] = [];
    const draw = (turn: number, r: number, ring: number) => {
      const angle = turn * 2 * Math.PI;
      points.push(Math.sin(angle) * r, 0, Math.cos(angle) * r);
      colours.push(...inks[ring % 2]!);
    };
    if (sectors > 1)
      for (let i = 0; i < sectors; i++) {
        draw(0, 0, i);
        draw(i / sectors, radius, i);
      }
    for (let ring = 0; ring < rings; ring++)
      for (let i = 0; i < divisions; i++) {
        const r = radius - (radius / rings) * ring;
        draw(i / divisions, r, ring);
        draw((i + 1) / divisions, r, ring);
      }
    super(shape(points, colours), ink({ vertexColors: true }));
  }
}

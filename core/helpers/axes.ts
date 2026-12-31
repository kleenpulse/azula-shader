import type { ColorRepresentation } from "../math/color.ts";
import { ink, shape, Strokes } from "./strokes.ts";

/** Shows which way is which: x is red, y is green, z is blue. */
export class AxesHelper extends Strokes {
  override readonly type: string = "AxesHelper";

  constructor(size = 1) {
    super(
      shape([0, 0, 0, size, 0, 0, 0, 0, 0, 0, size, 0, 0, 0, 0, 0, 0, size], [1, 0, 0, 1, 0.6, 0, 0, 1, 0, 0.6, 1, 0, 0, 0, 1, 0, 0.6, 1]),
      ink({ vertexColors: true }),
    );
  }

  setColors(xAxisColor: ColorRepresentation, yAxisColor: ColorRepresentation, zAxisColor: ColorRepresentation): this {
    [xAxisColor, yAxisColor, zAxisColor].forEach((color, axis) => this.paint(axis * 2, 2, color));
    return this;
  }
}

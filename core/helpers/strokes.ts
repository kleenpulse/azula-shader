import { Float32BufferAttribute } from "../geometry/attribute.ts";
import { BufferGeometry } from "../geometry/geometry.ts";
import { LineBasicMaterial, type LineBasicMaterialParameters } from "../materials/kinds.ts";
import { Color, type ColorRepresentation } from "../math/color.ts";
import { LineSegments } from "../objects/line.ts";

/** Points for lines, three numbers for each, and three more for its colour if every point has its own. */
export function shape(points: number[], colours?: number[]): BufferGeometry {
  const geometry = new BufferGeometry().setAttribute("position", new Float32BufferAttribute(points, 3));
  return colours ? geometry.setAttribute("color", new Float32BufferAttribute(colours, 3)) : geometry;
}

/** No film curve changes the colours of a helper: red shall be red. */
export const ink = (look: LineBasicMaterialParameters): LineBasicMaterial => new LineBasicMaterial({ toneMapped: false, ...look });

/** Lines for whoever builds a scene, to see what cannot be seen. The geometry and the material are its own. */
export class Strokes extends LineSegments<BufferGeometry, LineBasicMaterial> {
  /** Gives so many points in a row the same colour. */
  protected paint(first: number, count: number, representation: ColorRepresentation): void {
    const { r, g, b } = colour.set(representation);
    const colours = this.geometry.getAttribute("color");
    for (let i = first; i < first + count; i++) colours.setXYZ(i, r, g, b);
    colours.needsUpdate = true;
  }

  override dispose(): void {
    super.dispose();
    this.geometry.dispose();
    this.material.dispose();
  }
}

const colour = new Color();

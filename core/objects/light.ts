import { Color, type ColorRepresentation } from "../math/color.ts";
import { Object3D } from "./object3d.ts";

/** What every light has. Turning a light does nothing: one that has a direction shines from its position to its `target`. */
export abstract class Light extends Object3D {
  readonly isLight = true;
  override readonly type: string = "Light";
  color: Color;
  intensity: number;

  constructor(color?: ColorRepresentation, intensity = 1) {
    super();
    this.color = new Color(color);
    this.intensity = intensity;
  }

  override copy(source: Light, recursive?: boolean): this {
    super.copy(source, recursive);
    this.color.copy(source.color);
    this.intensity = source.intensity;
    return this;
  }
}

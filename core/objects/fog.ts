import { Color, type ColorRepresentation } from "../math/color.ts";
import type { Plain } from "../stock.ts";

/** Lets things fade into one colour, evenly from the distance `near` until nothing is left of them at `far`. */
export class Fog {
  readonly isFog = true;
  name = "";
  color: Color;
  near: number;
  far: number;

  constructor(color: ColorRepresentation, near = 1, far = 1000) {
    this.color = new Color(color);
    this.near = near;
    this.far = far;
  }

  clone(): Fog {
    return new Fog(this.color, this.near, this.far);
  }
  toJSON(): Plain {
    return { type: "Fog", name: this.name, color: this.color.getHex(), near: this.near, far: this.far };
  }
}

/** Fog the way air makes it: clear close by, and thicker the faster the farther away. */
export class FogExp2 {
  readonly isFogExp2 = true;
  name = "";
  color: Color;
  density: number;

  constructor(color: ColorRepresentation, density = 0.00025) {
    this.color = new Color(color);
    this.density = density;
  }

  clone(): FogExp2 {
    return new FogExp2(this.color, this.density);
  }
  toJSON(): Plain {
    return { type: "FogExp2", name: this.name, color: this.color.getHex(), density: this.density };
  }
}

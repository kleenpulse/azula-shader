import { brought } from "../brought.ts";
import type { ColorRepresentation } from "../math/color.ts";
import { areas, lobeTable } from "../shaders/areas.ts";
import { ShaderChunk } from "../shaders/chunk.ts";
import { Light } from "./light.ts";

/**
 * A rectangle that glows, like a window or a screen: it shines to where its −z axis points, so `lookAt` aims it. Standard and physical
 * materials are lit by all of it and mirror it as a rectangle. It throws no shadow and cannot be seen by itself.
 */
export class RectAreaLight extends Light {
  readonly isRectAreaLight = true;
  override readonly type: string = "RectAreaLight";
  /** In the units of the world, whatever the scale. */
  width: number;
  height: number;

  /** `intensity` is in nits: candela for every square metre. */
  constructor(color?: ColorRepresentation, intensity?: number, width = 10, height = 10) {
    super(color, intensity);
    this.width = width;
    this.height = height;
  }

  /** The same strength in lumen. */
  get power(): number {
    return this.intensity * this.width * this.height * Math.PI;
  }
  set power(power: number) {
    this.intensity = power / (this.width * this.height * Math.PI);
  }

  override copy(source: RectAreaLight, recursive?: boolean): this {
    super.copy(source, recursive);
    this.width = source.width;
    this.height = source.height;
    return this;
  }
}

Object.assign(ShaderChunk, areas);
brought.lobeTable = lobeTable;

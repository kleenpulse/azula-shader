import type { Material } from "../materials/material.ts";
import type { Color } from "../math/color.ts";
import { Euler } from "../math/euler.ts";
import { Texture } from "../textures/texture.ts";
import type { Fog, FogExp2 } from "./fog.ts";
import { Object3D } from "./object3d.ts";

/** Everything that is drawn together, and what surrounds it. */
export class Scene extends Object3D {
  readonly isScene = true;
  override readonly type: string = "Scene";
  /**
   * What is seen where nothing is: a colour, a picture that fills the view, or one of the whole world round (six pictures, or one with
   * `EquirectangularReflectionMapping`). Without it, whatever the renderer clears with.
   */
  background: Color | Texture | null = null;
  /** How far a picture of the world round is out of focus, 0…1. */
  backgroundBlurriness = 0;
  backgroundIntensity = 1;
  backgroundRotation = new Euler();
  /** What lights things from all around, made by `PMREMGenerator`. A material's own `envMap` goes before it. */
  environment: Texture | null = null;
  environmentIntensity = 1;
  environmentRotation = new Euler();
  fog: Fog | FogExp2 | null = null;
  /** Draws everything with this one material, except for materials with `allowOverride = false`. */
  overrideMaterial: Material | null = null;

  override copy(source: Scene, recursive?: boolean): this {
    super.copy(source, recursive);
    // Pictures are shared, because a copy of one that the graphics card has drawn itself would be empty.
    this.background = source.background instanceof Texture ? source.background : (source.background?.clone() ?? null);
    this.backgroundBlurriness = source.backgroundBlurriness;
    this.backgroundIntensity = source.backgroundIntensity;
    this.backgroundRotation.copy(source.backgroundRotation);
    this.environment = source.environment;
    this.environmentIntensity = source.environmentIntensity;
    this.environmentRotation.copy(source.environmentRotation);
    this.fog = source.fog?.clone() ?? null;
    this.overrideMaterial = source.overrideMaterial?.clone() ?? null;
    return this;
  }
}

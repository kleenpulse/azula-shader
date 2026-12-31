import { brought } from "../brought.ts";
import { tilesOf } from "../gl/tiles.ts";
import type { ColorRepresentation } from "../math/color.ts";
import { ShaderChunk } from "../shaders/chunk.ts";
import { tiles } from "../shaders/tiles.ts";
import { PerspectiveCamera } from "./camera.ts";
import { Light } from "./light.ts";
import { LightShadow } from "./lightshadow.ts";
import { worldOf } from "./place.ts";

/**
 * Sees everything around its light, from `near` of its camera to where the light ends, or to `far` if it does not. All lamps have their
 * shadows on one map, so `map` stays empty here. How many points of it a lamp gets depends on how large its light is in the picture.
 * `mapSize` is the most, for each of the six directions. The larger the `radius`, the fewer they are: that is what makes a shadow soft.
 */
export class PointLightShadow extends LightShadow<PerspectiveCamera> {
  readonly isPointLightShadow = true;

  constructor() {
    super(new PerspectiveCamera(90, 1, 0.5, 500));
  }

  override updateMatrices(light: Light): void {
    const { camera } = this;
    const far = (light as PointLight).distance || camera.far;
    if (far !== camera.far) {
      camera.far = far;
      camera.updateProjectionMatrix();
    }
    camera.position.setFromMatrixPosition(worldOf(light));
    camera.updateMatrixWorld();
  }
}

/** A bare bulb: light from one point in all directions. With `castShadow` it throws shadows in all directions, and so may hundreds of them. */
export class PointLight extends Light {
  readonly isPointLight = true;
  override readonly type: string = "PointLight";
  /** Where its light ends. 0 means nowhere. */
  distance: number;
  /** How fast the light grows weaker on its way. 2 is what real light does, 0 is not at all. */
  decay: number;
  private _shadow: PointLightShadow | null = null;

  /** `intensity` is in candela. */
  constructor(color?: ColorRepresentation, intensity?: number, distance = 0, decay = 2) {
    super(color, intensity);
    this.distance = distance;
    this.decay = decay;
  }

  /** The same strength in lumen. */
  get power(): number {
    return this.intensity * 4 * Math.PI;
  }
  set power(power: number) {
    this.intensity = power / (4 * Math.PI);
  }

  /** Made when somebody asks for it, because most lamps throw none. */
  get shadow(): PointLightShadow {
    return (this._shadow ??= new PointLightShadow());
  }
  set shadow(shadow: PointLightShadow) {
    this._shadow = shadow;
  }

  override copy(source: PointLight, recursive?: boolean): this {
    super.copy(source, recursive);
    this.distance = source.distance;
    this.decay = source.decay;
    this._shadow = source._shadow && source._shadow.clone();
    return this;
  }

  override dispose(): void {
    super.dispose();
    this._shadow?.dispose();
  }
}

Object.assign(ShaderChunk, tiles);
brought.tilesOf = tilesOf;

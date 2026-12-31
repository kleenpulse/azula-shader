import { Color, type ColorRepresentation } from "../math/color.ts";
import { SphericalHarmonics3 } from "../math/harmonics.ts";
import { RAD2DEG } from "../math/mathutils.ts";
import type { Texture } from "../textures/texture.ts";
import { PerspectiveCamera } from "./camera.ts";
import { Light } from "./light.ts";
import { DirectionalLightShadow, LightShadow } from "./lightshadow.ts";
import { Object3D } from "./object3d.ts";
export { RectAreaLight } from "./arealight.ts";
export { PointLight, PointLightShadow } from "./pointlight.ts";
export { DirectionalLightShadow, Light, LightShadow };

/** The same light from everywhere. */
export class AmbientLight extends Light {
  readonly isAmbientLight = true;
  override readonly type: string = "AmbientLight";
}

/** A wide sky, and what the ground throws back: `color` falls on what faces up, `groundColor` on what faces down. */
export class HemisphereLight extends Light {
  readonly isHemisphereLight = true;
  override readonly type: string = "HemisphereLight";
  groundColor: Color;

  constructor(skyColor?: ColorRepresentation, groundColor?: ColorRepresentation, intensity?: number) {
    super(skyColor, intensity);
    this.groundColor = new Color(groundColor);
    this.position.copy(Object3D.DEFAULT_UP);
    this.updateMatrix();
  }

  override copy(source: HemisphereLight, recursive?: boolean): this {
    super.copy(source, recursive);
    this.groundColor.copy(source.groundColor);
    return this;
  }
}

/** What light arrives in one place from all around, as nine colours: see `SphericalHarmonics3`. The whole scene is lit as if it stood there. */
export class LightProbe extends Light {
  readonly isLightProbe = true;
  override readonly type: string = "LightProbe";
  sh: SphericalHarmonics3;

  constructor(sh = new SphericalHarmonics3(), intensity?: number) {
    super(undefined, intensity);
    this.sh = sh;
  }

  override copy(source: LightProbe, recursive?: boolean): this {
    super.copy(source, recursive);
    this.sh.copy(source.sh);
    return this;
  }
}

/** The sun: equally strong everywhere, and from the same direction, which is that from `target` to `position`. */
export class DirectionalLight extends Light {
  readonly isDirectionalLight = true;
  override readonly type: string = "DirectionalLight";
  /** Where it shines to. Unless it stays in the middle of the world, it has to be in the scene as well. */
  target = new Object3D();
  shadow = new DirectionalLightShadow();

  constructor(color?: ColorRepresentation, intensity?: number) {
    super(color, intensity);
    this.position.copy(Object3D.DEFAULT_UP);
    this.updateMatrix();
  }

  override copy(source: DirectionalLight, recursive?: boolean): this {
    super.copy(source, recursive);
    this.target = source.target.clone();
    this.shadow = source.shadow.clone();
    return this;
  }

  override dispose(): void {
    super.dispose();
    this.shadow.dispose();
  }
}

/** Sees the cone of its light: the angle of its camera follows the light, and so does `far` if the light has a `distance`. */
export class SpotLightShadow extends LightShadow<PerspectiveCamera> {
  readonly isSpotLightShadow = true;
  /** How much of the cone it sees. With less than 1 the shadow is finer, and only in the middle. */
  focus = 1;
  /** How many times as wide as high it is, on top of what `mapSize` says. For a `map` that is not square. */
  aspect = 1;

  constructor() {
    super(new PerspectiveCamera(50, 1, 0.5, 500));
  }

  override updateMatrices(light: Light): void {
    const { camera, mapSize } = this;
    const { angle, distance } = light as SpotLight;
    const fov = RAD2DEG * 2 * angle * this.focus;
    const aspect = (mapSize.width / mapSize.height) * this.aspect;
    const far = distance || camera.far;
    if (fov !== camera.fov || aspect !== camera.aspect || far !== camera.far) {
      camera.fov = fov;
      camera.aspect = aspect;
      camera.far = far;
      camera.updateProjectionMatrix();
    }
    super.updateMatrices(light);
  }

  override copy(source: SpotLightShadow): this {
    super.copy(source);
    this.focus = source.focus;
    this.aspect = source.aspect;
    return this;
  }
}

/** A lamp with a shade: a cone of light from `position` to `target`. */
export class SpotLight extends Light {
  readonly isSpotLight = true;
  override readonly type: string = "SpotLight";
  /** Where it shines to. Unless it stays in the middle of the world, it has to be in the scene as well. */
  target = new Object3D();
  /** Where its light ends. 0 means nowhere. */
  distance: number;
  /** From the middle of the cone to its edge, in radians. No more than a quarter of a turn. */
  angle: number;
  /** How much of the cone its soft edge takes, from 0 to 1. */
  penumbra: number;
  /** How fast the light grows weaker on its way. 2 is what real light does, 0 is not at all. */
  decay: number;
  /** A picture that the light goes through, like a slide or a coloured window. It fills the square around the cone. */
  map: Texture | null = null;
  shadow = new SpotLightShadow();

  /** `intensity` is in candela. */
  constructor(color?: ColorRepresentation, intensity?: number, distance = 0, angle = Math.PI / 3, penumbra = 0, decay = 2) {
    super(color, intensity);
    this.distance = distance;
    this.angle = angle;
    this.penumbra = penumbra;
    this.decay = decay;
    this.position.copy(Object3D.DEFAULT_UP);
    this.updateMatrix();
  }

  /** The same strength in lumen. */
  get power(): number {
    return this.intensity * Math.PI;
  }
  set power(power: number) {
    this.intensity = power / Math.PI;
  }

  override copy(source: SpotLight, recursive?: boolean): this {
    super.copy(source, recursive);
    this.distance = source.distance;
    this.angle = source.angle;
    this.penumbra = source.penumbra;
    this.decay = source.decay;
    this.map = source.map;
    this.target = source.target.clone();
    this.shadow = source.shadow.clone();
    return this;
  }

  override dispose(): void {
    super.dispose();
    this.shadow.dispose();
  }
}

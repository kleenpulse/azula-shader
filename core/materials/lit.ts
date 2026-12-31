import { MultiplyOperation, TangentSpaceNormalMap, type Combine, type NormalMapType } from "../constants.ts";
import { SRGBToLinear, type Color, type ColorRepresentation } from "../math/color.ts";
import { Euler } from "../math/euler.ts";
import type { Vector2 } from "../math/vector2.ts";
import type { Texture } from "../textures/texture.ts";
import { BUMPS, COLOUR, GLOW, SHINE, tells } from "./settings.ts";
import { Relief, Tint } from "./tint.ts";
import { Wired, type WiredParameters } from "./wired.ts";

// What is only declared in these classes is kept under the name with a dash in front: see settings.ts.

/** What bends and lifts a surface. */
export interface BentParameters extends WiredParameters {
  normalMap?: Texture | null;
  normalMapType?: NormalMapType;
  normalScale?: Vector2;
  bumpMap?: Texture | null;
  bumpScale?: number;
  displacementMap?: Texture | null;
  displacementScale?: number;
  displacementBias?: number;
  flatShading?: boolean;
}

/** A surface on which it matters which way it looks. */
export abstract class Bent extends Wired {
  static {
    // prettier-ignore
    tells(
      this, "normalMap", "normalMapType", "normalScale", "bumpMap", "bumpScale", "displacementMap", "displacementScale", "displacementBias", "flatShading",
    );
  }

  declare normalMap: Texture | null;
  protected _normalMap: Texture | null = null;
  /** What its colours mean: how the surface is bent, or which way the thing itself looks. */
  declare normalMapType: NormalMapType;
  protected _normalMapType: NormalMapType = TangentSpaceNormalMap;
  declare normalScale: Vector2;
  protected _normalScale: Vector2 = new Relief(this, BUMPS, 1, 1);
  /** How high each point is, from black to white. A normal map takes its place. */
  declare bumpMap: Texture | null;
  protected _bumpMap: Texture | null = null;
  declare bumpScale: number;
  protected _bumpScale = 1;
  /** The same, but the points of the shape really go there. So it needs enough of them. */
  declare displacementMap: Texture | null;
  protected _displacementMap: Texture | null = null;
  declare displacementScale: number;
  protected _displacementScale = 1;
  declare displacementBias: number;
  protected _displacementBias = 0;
  declare flatShading: boolean;
  protected _flatShading = false;
}

/** What every surface that is lit has in common. */
export interface LitParameters extends BentParameters {
  color?: ColorRepresentation;
  map?: Texture | null;
  alphaMap?: Texture | null;
  aoMap?: Texture | null;
  aoMapIntensity?: number;
  lightMap?: Texture | null;
  lightMapIntensity?: number;
  emissive?: ColorRepresentation;
  emissiveIntensity?: number;
  emissiveMap?: Texture | null;
  fog?: boolean;
}

abstract class Lit extends Bent {
  static {
    // prettier-ignore
    tells(
      this, "color", "map", "alphaMap", "aoMap", "aoMapIntensity", "lightMap", "lightMapIntensity", "emissive", "emissiveIntensity", "emissiveMap", "fog",
    );
  }

  declare color: Color;
  protected _color: Color = new Tint(this, COLOUR, 1);
  declare map: Texture | null;
  protected _map: Texture | null = null;
  declare alphaMap: Texture | null;
  protected _alphaMap: Texture | null = null;
  declare aoMap: Texture | null;
  protected _aoMap: Texture | null = null;
  declare aoMapIntensity: number;
  protected _aoMapIntensity = 1;
  /** Light that has been worked out beforehand. */
  declare lightMap: Texture | null;
  protected _lightMap: Texture | null = null;
  declare lightMapIntensity: number;
  protected _lightMapIntensity = 1;
  declare emissive: Color;
  protected _emissive: Color = new Tint(this, GLOW, 0);
  declare emissiveIntensity: number;
  protected _emissiveIntensity = 1;
  declare emissiveMap: Texture | null;
  protected _emissiveMap: Texture | null = null;
  declare fog: boolean;
  protected _fog = true;
}

/** What a surface mirrors, unless it is `scene.environment`. */
export interface EnvironmentParameters {
  envMap?: Texture | null;
  envMapRotation?: Euler;
  envMapIntensity?: number;
}
/** How it is laid over the colour of a surface that knows nothing of roughness, and how much of it. */
export interface MirrorParameters extends EnvironmentParameters {
  specularMap?: Texture | null;
  combine?: Combine;
  reflectivity?: number;
  refractionRatio?: number;
}

abstract class Mirroring extends Lit {
  static {
    tells(this, "envMap", "specularMap", "combine");
  }

  /** What it mirrors, on top of all light. Left at null, `scene.environment` lights it. */
  declare envMap: Texture | null;
  protected _envMap: Texture | null = null;
  envMapRotation = new Euler();
  envMapIntensity = 1;
  /** How much each place of it mirrors, from black to white. */
  declare specularMap: Texture | null;
  protected _specularMap: Texture | null = null;
  declare combine: Combine;
  protected _combine: Combine = MultiplyOperation;
  reflectivity = 1;
  /** For an `envMap` that is seen through the surface: how much slower light is behind it. */
  refractionRatio = 0.98;
}

export interface MeshLambertMaterialParameters extends LitParameters, MirrorParameters {}

/** Something quite dull: cloth, leaves, plaster. The cheapest material that takes light. */
export class MeshLambertMaterial extends Mirroring {
  static {
    tells(this);
  }

  readonly isMeshLambertMaterial = true;
  override readonly type = "MeshLambertMaterial";

  constructor(parameters?: MeshLambertMaterialParameters) {
    super();
    this.setValues(parameters);
  }
}

/** So much of each colour is in 0x111111. */
const DIM = SRGBToLinear(0x11 / 0xff);

export interface MeshPhongMaterialParameters extends LitParameters, MirrorParameters {
  specular?: ColorRepresentation;
  shininess?: number;
}

/** The same with a highlight: plastic and varnish, as they were drawn before anybody asked how rough things are. */
export class MeshPhongMaterial extends Mirroring {
  static {
    tells(this, "specular", "shininess");
  }

  readonly isMeshPhongMaterial = true;
  override readonly type = "MeshPhongMaterial";
  /** The colour of the highlight. It begins as 0x111111. */
  declare specular: Color;
  protected _specular: Color = new Tint(this, SHINE, DIM);
  /** The higher, the smaller and brighter the highlight. */
  declare shininess: number;
  protected _shininess = 30;

  constructor(parameters?: MeshPhongMaterialParameters) {
    super();
    this.setValues(parameters);
  }
}

export interface MeshToonMaterialParameters extends LitParameters {
  gradientMap?: Texture | null;
}

/** Lit in a few steps, as in a drawn film. */
export class MeshToonMaterial extends Lit {
  static {
    tells(this, "gradientMap");
  }

  readonly isMeshToonMaterial = true;
  override readonly type = "MeshToonMaterial";
  override defines: Record<string, unknown> = { TOON: "" };
  /** The steps, from dark on the left to bright on the right. Give it `NearestFilter`, or they run into each other. Without one there are two. */
  declare gradientMap: Texture | null;
  protected _gradientMap: Texture | null = null;

  constructor(parameters?: MeshToonMaterialParameters) {
    super();
    this.setValues(parameters);
  }
}

export interface MeshStandardMaterialParameters extends LitParameters, EnvironmentParameters {
  roughness?: number;
  metalness?: number;
  roughnessMap?: Texture | null;
  metalnessMap?: Texture | null;
}

/** Almost everything in the world: how rough it is, and whether it is metal. */
export class MeshStandardMaterial extends Lit {
  static {
    tells(this, "roughness", "metalness", "roughnessMap", "metalnessMap", "envMap");
  }

  readonly isMeshStandardMaterial = true;
  override readonly type: string = "MeshStandardMaterial";
  override defines: Record<string, unknown> = { STANDARD: "" };
  declare roughness: number;
  protected _roughness = 1;
  declare metalness: number;
  protected _metalness = 0;
  declare roughnessMap: Texture | null;
  protected _roughnessMap: Texture | null = null;
  declare metalnessMap: Texture | null;
  protected _metalnessMap: Texture | null = null;
  /** What it mirrors. Left at null, `scene.environment`. */
  declare envMap: Texture | null;
  protected _envMap: Texture | null = null;
  envMapRotation = new Euler();
  envMapIntensity = 1;

  constructor(parameters?: MeshStandardMaterialParameters) {
    super();
    this.setValues(parameters);
  }
}

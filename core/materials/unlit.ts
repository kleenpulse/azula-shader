import { BasicDepthPacking, MultiplyOperation, type Combine, type DepthPackingStrategies } from "../constants.ts";
import type { Color, ColorRepresentation } from "../math/color.ts";
import { Euler } from "../math/euler.ts";
import type { Texture } from "../textures/texture.ts";
import { Bent, type BentParameters, type MirrorParameters } from "./lit.ts";
import { Material, type MaterialParameters } from "./material.ts";
import { COLOUR, tells } from "./settings.ts";
import { Tint } from "./tint.ts";
import { Wired, type WiredParameters } from "./wired.ts";

// What is only declared in these classes is kept under the name with a dash in front: see settings.ts.

export interface MeshBasicMaterialParameters extends WiredParameters, MirrorParameters {
  color?: ColorRepresentation;
  map?: Texture | null;
  alphaMap?: Texture | null;
  aoMap?: Texture | null;
  aoMapIntensity?: number;
  lightMap?: Texture | null;
  lightMapIntensity?: number;
  fog?: boolean;
}

/** One flat colour that no light touches: for lamps, screens, and things that only hide others. */
export class MeshBasicMaterial extends Wired {
  static {
    tells(this, "color", "map", "alphaMap", "aoMap", "aoMapIntensity", "lightMap", "lightMapIntensity", "envMap", "specularMap", "combine", "fog");
  }

  readonly isMeshBasicMaterial = true;
  override readonly type = "MeshBasicMaterial";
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
  /** Light that has been painted on it. It has no other. */
  declare lightMap: Texture | null;
  protected _lightMap: Texture | null = null;
  declare lightMapIntensity: number;
  protected _lightMapIntensity = 1;
  /** What it mirrors. */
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
  declare fog: boolean;
  protected _fog = true;

  constructor(parameters?: MeshBasicMaterialParameters) {
    super();
    this.setValues(parameters);
  }
}

export interface MeshNormalMaterialParameters extends BentParameters {}

/** Shows which way a surface looks: to the right is red, up is green, towards the eye is blue. */
export class MeshNormalMaterial extends Bent {
  static {
    tells(this);
  }

  readonly isMeshNormalMaterial = true;
  override readonly type = "MeshNormalMaterial";

  constructor(parameters?: MeshNormalMaterialParameters) {
    super();
    this.setValues(parameters);
  }
}

export interface MeshMatcapMaterialParameters extends BentParameters {
  color?: ColorRepresentation;
  matcap?: Texture | null;
  map?: Texture | null;
  alphaMap?: Texture | null;
  fog?: boolean;
}

/** Lit by nothing but a picture of a painted ball, from which every place takes the colour that looks the same way. */
export class MeshMatcapMaterial extends Bent {
  static {
    tells(this, "color", "matcap", "map", "alphaMap", "fog");
  }

  readonly isMeshMatcapMaterial = true;
  override readonly type = "MeshMatcapMaterial";
  override defines: Record<string, unknown> = { MATCAP: "" };
  declare color: Color;
  protected _color: Color = new Tint(this, COLOUR, 1);
  declare matcap: Texture | null;
  protected _matcap: Texture | null = null;
  declare map: Texture | null;
  protected _map: Texture | null = null;
  declare alphaMap: Texture | null;
  protected _alphaMap: Texture | null = null;
  declare fog: boolean;
  protected _fog = true;

  constructor(parameters?: MeshMatcapMaterialParameters) {
    super();
    this.setValues(parameters);
  }
}

export interface ShadowMaterialParameters extends MaterialParameters {
  color?: ColorRepresentation;
  fog?: boolean;
}

/** Shows only the shadows that fall on it: for a floor that is a photograph, or the page behind the picture. */
export class ShadowMaterial extends Material {
  static {
    tells(this, "color", "fog");
  }

  readonly isShadowMaterial = true;
  override readonly type = "ShadowMaterial";
  declare color: Color;
  protected _color: Color = new Tint(this, COLOUR, 0);
  protected override _transparent = true;
  declare fog: boolean;
  protected _fog = true;

  constructor(parameters?: ShadowMaterialParameters) {
    super();
    this.setValues(parameters);
  }
}

export interface MeshDepthMaterialParameters extends WiredParameters {
  depthPacking?: DepthPackingStrategies;
  map?: Texture | null;
  alphaMap?: Texture | null;
  displacementMap?: Texture | null;
  displacementScale?: number;
  displacementBias?: number;
}

/** Writes only how far away things are. Shadows are drawn with it; give a mesh its own as `customDepthMaterial` when its shader moves its points. */
export class MeshDepthMaterial extends Wired {
  static {
    tells(this, "map", "alphaMap", "displacementMap", "displacementScale", "displacementBias");
  }

  readonly isMeshDepthMaterial = true;
  override readonly type: string = "MeshDepthMaterial";
  declare map: Texture | null;
  protected _map: Texture | null = null;
  declare alphaMap: Texture | null;
  protected _alphaMap: Texture | null = null;
  declare displacementMap: Texture | null;
  protected _displacementMap: Texture | null = null;
  declare displacementScale: number;
  protected _displacementScale = 1;
  declare displacementBias: number;
  protected _displacementBias = 0;

  constructor(parameters?: MeshDepthMaterialParameters) {
    super();
    this.setValues(parameters);
  }

  /** How a distance becomes a colour: as a grey, or packed into two, three or four channels, which keeps far more of it. */
  get depthPacking(): DepthPackingStrategies {
    return (this.defines?.DEPTH_PACKING as DepthPackingStrategies | undefined) ?? BasicDepthPacking;
  }
  set depthPacking(packing: DepthPackingStrategies) {
    if (packing === this.depthPacking) return;
    this.defines = packing === BasicDepthPacking ? undefined : { DEPTH_PACKING: packing };
    this.needsUpdate = true;
  }
}

/**
 * For `customDistanceMaterial`, which is only kept here: the shadow of a lamp is drawn with `customDepthMaterial`, like any other. This one
 * does for that too.
 */
export class MeshDistanceMaterial extends MeshDepthMaterial {
  readonly isMeshDistanceMaterial = true;
  override readonly type = "MeshDistanceMaterial";
}

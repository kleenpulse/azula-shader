import type { Color, ColorRepresentation } from "../math/color.ts";
import type { Texture } from "../textures/texture.ts";
import { Material, type MaterialParameters } from "./material.ts";
import { COLOUR, tells } from "./settings.ts";
import { Tint } from "./tint.ts";

// Points, sprites and lines. What is only declared in these classes is kept under the name with a dash in front: see settings.ts.

export interface PointsMaterialParameters extends MaterialParameters {
  color?: ColorRepresentation;
  map?: Texture | null;
  alphaMap?: Texture | null;
  size?: number;
  sizeAttenuation?: boolean;
  fog?: boolean;
}

export class PointsMaterial extends Material {
  static {
    tells(this, "color", "map", "alphaMap", "sizeAttenuation", "fog");
  }

  readonly isPointsMaterial = true;
  override readonly type = "PointsMaterial";
  declare color: Color;
  protected _color: Color = new Tint(this, COLOUR, 1);
  declare map: Texture | null;
  protected _map: Texture | null = null;
  declare alphaMap: Texture | null;
  protected _alphaMap: Texture | null = null;
  size = 1;
  /** Whether points grow smaller with distance. */
  declare sizeAttenuation: boolean;
  protected _sizeAttenuation = true;
  declare fog: boolean;
  protected _fog = true;

  constructor(parameters?: PointsMaterialParameters) {
    super();
    this.setValues(parameters);
  }
}

export interface SpriteMaterialParameters extends MaterialParameters {
  color?: ColorRepresentation;
  map?: Texture | null;
  alphaMap?: Texture | null;
  rotation?: number;
  sizeAttenuation?: boolean;
  fog?: boolean;
}

/** A picture that always looks at the camera: sparks, smoke, a name over a head. */
export class SpriteMaterial extends Material {
  static {
    tells(this, "color", "map", "alphaMap", "rotation", "sizeAttenuation", "fog");
  }

  readonly isSpriteMaterial = true;
  override readonly type = "SpriteMaterial";
  declare color: Color;
  protected _color: Color = new Tint(this, COLOUR, 1);
  declare map: Texture | null;
  protected _map: Texture | null = null;
  declare alphaMap: Texture | null;
  protected _alphaMap: Texture | null = null;
  /** How far it is turned to the left, in radians. */
  declare rotation: number;
  protected _rotation = 0;
  /** Whether it grows smaller with distance. */
  declare sizeAttenuation: boolean;
  protected _sizeAttenuation = true;
  protected override _transparent = true;
  declare fog: boolean;
  protected _fog = true;

  constructor(parameters?: SpriteMaterialParameters) {
    super();
    this.setValues(parameters);
  }
}

export interface LineBasicMaterialParameters extends MaterialParameters {
  color?: ColorRepresentation;
  linewidth?: number;
  linecap?: CanvasLineCap;
  linejoin?: CanvasLineJoin;
  fog?: boolean;
}

/** Lines one pixel wide: a graphics card draws no others. For thicker ones use a tube or a ribbon. */
export class LineBasicMaterial extends Material {
  static {
    tells(this, "color", "map", "fog");
    // They stand here once for all, because hardly anybody ever sets them.
    Object.assign(this.prototype, { linewidth: 1, linecap: "round", linejoin: "round" });
  }

  readonly isLineBasicMaterial = true;
  override readonly type: string = "LineBasicMaterial";
  declare color: Color;
  protected _color: Color = new Tint(this, COLOUR, 1);
  declare map: Texture | null;
  protected _map: Texture | null = null;
  /** Without effect, like the two below. */
  declare linewidth: number;
  declare linecap: CanvasLineCap;
  declare linejoin: CanvasLineJoin;
  declare fog: boolean;
  protected _fog = true;

  constructor(parameters?: LineBasicMaterialParameters) {
    super();
    this.setValues(parameters);
  }
}

export interface LineDashedMaterialParameters extends LineBasicMaterialParameters {
  scale?: number;
  dashSize?: number;
  gapSize?: number;
}

/** The same with gaps. A line has to be asked first how long it is: `line.computeLineDistances()`. */
export class LineDashedMaterial extends LineBasicMaterial {
  static {
    tells(this, "scale", "dashSize", "gapSize");
  }

  readonly isLineDashedMaterial = true;
  override readonly type = "LineDashedMaterial";
  /** How many dashes there are on the same way: with 2 twice as many. */
  declare scale: number;
  protected _scale = 1;
  declare dashSize: number;
  protected _dashSize = 3;
  declare gapSize: number;
  protected _gapSize = 1;

  constructor(parameters?: LineDashedMaterialParameters) {
    super();
    this.setValues(parameters);
  }
}

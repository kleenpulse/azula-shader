import { Color, type ColorRepresentation } from "../math/color.ts";
import { clamp } from "../math/mathutils.ts";
import type { Vector2 } from "../math/vector2.ts";
import type { Texture } from "../textures/texture.ts";
import { MeshStandardMaterial, type MeshStandardMaterialParameters } from "./lit.ts";
import { FILM, SHEEN, SHINE, tells } from "./settings.ts";
import { Relief, Tint } from "./tint.ts";

// What is only declared in this class is kept under the name with a dash in front: see settings.ts.

export interface MeshPhysicalMaterialParameters extends MeshStandardMaterialParameters {
  ior?: number;
  specularIntensity?: number;
  specularColor?: ColorRepresentation;
  specularIntensityMap?: Texture | null;
  specularColorMap?: Texture | null;
  reflectivity?: number;
  clearcoat?: number;
  clearcoatMap?: Texture | null;
  clearcoatRoughness?: number;
  clearcoatRoughnessMap?: Texture | null;
  clearcoatNormalMap?: Texture | null;
  clearcoatNormalScale?: Vector2;
  sheen?: number;
  sheenColor?: ColorRepresentation;
  sheenColorMap?: Texture | null;
  sheenRoughness?: number;
  sheenRoughnessMap?: Texture | null;
  iridescence?: number;
  iridescenceMap?: Texture | null;
  iridescenceIOR?: number;
  iridescenceThicknessMinimum?: number;
  iridescenceThicknessMaximum?: number;
  iridescenceThicknessRange?: [number, number];
  iridescenceThicknessMap?: Texture | null;
  anisotropy?: number;
  anisotropyRotation?: number;
  anisotropyMap?: Texture | null;
  transmission?: number;
  transmissionMap?: Texture | null;
  thickness?: number;
  thicknessMap?: Texture | null;
  attenuationDistance?: number;
  attenuationColor?: ColorRepresentation;
  dispersion?: number;
  diffuseRoughness?: number;
  diffuseRoughnessMap?: Texture | null;
  retroreflectivity?: number;
}

/**
 * The same with whatever else can lie on a surface: a clear coat (lacquer, glaze, a wet skin), fuzz (velvet), a film as thin as that of a soap
 * bubble, and the lines of brushed metal. It can be glass or water, through which one sees what is behind it, its paint can be as rough as clay,
 * it can shine back into a lamp as road signs do, and it has a say in how strongly it mirrors.
 */
export class MeshPhysicalMaterial extends MeshStandardMaterial {
  static {
    tells(this, "ior", "specularIntensity", "specularColor", "specularIntensityMap", "specularColorMap");
    tells(this, "clearcoat", "clearcoatMap", "clearcoatRoughness", "clearcoatRoughnessMap", "clearcoatNormalMap", "clearcoatNormalScale");
    tells(this, "sheen", "sheenColor", "sheenColorMap", "sheenRoughness", "sheenRoughnessMap");
    tells(this, "iridescence", "iridescenceMap", "iridescenceIOR", "iridescenceThicknessMinimum", "iridescenceThicknessMaximum", "iridescenceThicknessMap");
    tells(this, "anisotropy", "anisotropyRotation", "anisotropyMap");
    tells(this, "transmission", "transmissionMap", "thicknessMap", "dispersion");
    tells(this, "diffuseRoughness", "diffuseRoughnessMap", "retroreflectivity");
  }

  readonly isMeshPhysicalMaterial = true;
  override readonly type = "MeshPhysicalMaterial";
  override defines: Record<string, unknown> = { STANDARD: "", PHYSICAL: "" };
  declare ior: number;
  protected _ior = 1.5;
  declare specularIntensity: number;
  protected _specularIntensity = 1;
  declare specularColor: Color;
  protected _specularColor: Color = new Tint(this, SHINE, 1);
  /** How strongly it mirrors at each place: this one is read in alpha, the other one is a colour. */
  declare specularIntensityMap: Texture | null;
  protected _specularIntensityMap: Texture | null = null;
  declare specularColorMap: Texture | null;
  protected _specularColorMap: Texture | null = null;
  declare clearcoat: number;
  protected _clearcoat = 0;
  /** Read in red. */
  declare clearcoatMap: Texture | null;
  protected _clearcoatMap: Texture | null = null;
  declare clearcoatRoughness: number;
  protected _clearcoatRoughness = 0;
  /** Read in green. */
  declare clearcoatRoughnessMap: Texture | null;
  protected _clearcoatRoughnessMap: Texture | null = null;
  /** The bumps of the coat. Without it, it lies smoothly over those of the surface. */
  declare clearcoatNormalMap: Texture | null;
  protected _clearcoatNormalMap: Texture | null = null;
  declare clearcoatNormalScale: Vector2;
  protected _clearcoatNormalScale: Vector2 = new Relief(this, FILM, 1, 1);
  /** How much fuzz there is. Its colour is black at first, and then nothing can be seen of it. */
  declare sheen: number;
  protected _sheen = 0;
  declare sheenColor: Color;
  protected _sheenColor: Color = new Tint(this, SHEEN, 0);
  declare sheenColorMap: Texture | null;
  protected _sheenColorMap: Texture | null = null;
  declare sheenRoughness: number;
  protected _sheenRoughness = 1;
  /** Read in alpha. */
  declare sheenRoughnessMap: Texture | null;
  protected _sheenRoughnessMap: Texture | null = null;
  /** How much of the surface has a film on it that shines in all colours. */
  declare iridescence: number;
  protected _iridescence = 0;
  /** Read in red. */
  declare iridescenceMap: Texture | null;
  protected _iridescenceMap: Texture | null = null;
  declare iridescenceIOR: number;
  protected _iridescenceIOR = 1.3;
  /** How thick the film is, in nanometres. The map goes from one to the other in green, and without one it is as thick as it can be. */
  declare iridescenceThicknessMinimum: number;
  protected _iridescenceThicknessMinimum = 100;
  declare iridescenceThicknessMaximum: number;
  protected _iridescenceThicknessMaximum = 400;
  declare iridescenceThicknessMap: Texture | null;
  protected _iridescenceThicknessMap: Texture | null = null;
  /** How strongly it is brushed, and in which direction: along the coordinates of its pictures, turned by so much. */
  declare anisotropy: number;
  protected _anisotropy = 0;
  declare anisotropyRotation: number;
  protected _anisotropyRotation = 0;
  /** The direction in red and green, and how strong it is in blue. */
  declare anisotropyMap: Texture | null;
  protected _anisotropyMap: Texture | null = null;
  /**
   * How much light goes through it instead of being scattered by its paint. Unlike with `opacity`, glass still shines and mirrors. Everything
   * solid that is behind it is seen bent, and blurred by how rough it is, but not what one can see through itself.
   */
  declare transmission: number;
  protected _transmission = 0;
  /** Read in red. */
  declare transmissionMap: Texture | null;
  protected _transmissionMap: Texture | null = null;
  /** How far light travels through it, in the measures of the thing. With 0 it is a thin pane, which bends nothing. */
  thickness = 0;
  /** Read in green. */
  declare thicknessMap: Texture | null;
  protected _thicknessMap: Texture | null = null;
  /** After so long a way in it, white light has this colour. */
  attenuationDistance = Infinity;
  attenuationColor = new Color(1, 1, 1);
  /** How far it draws the colours apart, as a prism does. */
  declare dispersion: number;
  protected _dispersion = 0;
  /**
   * How rough the paint is, as against `roughness`, which is about what the surface mirrors. Clay, plaster, dust and the moon have rough paint:
   * lit from where one stands, they look flat, and as bright at the edge as in the middle.
   */
  declare diffuseRoughness: number;
  protected _diffuseRoughness = 0;
  /** Read in red. */
  declare diffuseRoughnessMap: Texture | null;
  protected _diffuseRoughnessMap: Texture | null = null;
  /** How much of what it would mirror goes back to where it came from: road signs, cat's eyes, the strips on a jacket. */
  declare retroreflectivity: number;
  protected _retroreflectivity = 0;

  constructor(parameters?: MeshPhysicalMaterialParameters) {
    super();
    this.setValues(parameters);
  }

  /** How strongly it mirrors when one looks straight at it, from 0 to 1. This is another way to say `ior`. */
  get reflectivity(): number {
    return clamp((2.5 * (this.ior - 1)) / (this.ior + 1), 0, 1);
  }
  set reflectivity(share: number) {
    this.ior = (1 + 0.4 * share) / (1 - 0.4 * share);
  }
  /** Both ends of how thick the film is, as older code has them. */
  get iridescenceThicknessRange(): [number, number] {
    return [this.iridescenceThicknessMinimum, this.iridescenceThicknessMaximum];
  }
  set iridescenceThicknessRange([thinnest, thickest]: [number, number]) {
    this.iridescenceThicknessMinimum = thinnest;
    this.iridescenceThicknessMaximum = thickest;
  }
}

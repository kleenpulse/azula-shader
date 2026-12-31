import type { ColorSpace, Combine, GLSLVersion, ToneMapping } from "../constants.ts";
import type { SELDOM } from "../shaders/maps.ts";

/** The name of the attribute a map is read with, or false when there is no such map. */
export type MapUv = false | "uv" | "uv1" | "uv2" | "uv3";

/** A picture that few surfaces have. */
export type SeldomMap = (typeof SELDOM)[number];

/** What most surfaces do not have. Whatever is missing here is not there. */
export interface Extras extends Partial<Record<SeldomMap, MapUv>> {
  /** Pictures that are not read with coordinates: of a painted ball, and of the steps in which light falls. */
  matcap?: boolean;
  gradientMap?: boolean;
  /** The normal map says which way the thing itself looks, and not how the surface is bent. */
  objectSpace?: boolean;
  /** How what a surface mirrors is put together with its own colour. */
  combine?: Combine;
  /** Fuzz, a thin film that shines in all colours, and lines as in brushed metal. */
  sheen?: boolean;
  iridescence?: boolean;
  anisotropy?: boolean;
  /** Light goes through it, and may be drawn apart into its colours. */
  transmission?: boolean;
  dispersion?: boolean;
  /** Its paint is rough itself, as clay is, and it sends light back to where it came from, as road signs do. */
  diffuseRoughness?: boolean;
  retroreflectivity?: boolean;
  /** How many planes cut it, and how many of them only cut away what lies behind all of those. */
  planes?: number;
  crossed?: number;
  /** Where it is only half there, chance decides which points of it are drawn. */
  hashed?: boolean;
  /** Its colours are shaken a little, so that nobody sees steps in them. */
  dithering?: boolean;
  /** Its depth is written as a logarithm. */
  logDepth?: boolean;
  /** Each of many things looks up a colour of its own as well. */
  tinted?: boolean;
}

/** Everything that decides which shader is built. Two surfaces with the same answers here share one program. */
export interface Variant extends Extras {
  /** Shown when a shader does not compile. */
  name: string;
  /** `RawShaderMaterial`: only the version line and the defines are put in front. */
  raw: boolean;
  glslVersion: GLSLVersion | null;
  /** The material's own `#define`s. A value of `false` leaves one out. */
  defines: Record<string, unknown> | undefined;

  map: MapUv;
  alphaMap: MapUv;
  aoMap: MapUv;
  emissiveMap: MapUv;
  normalMap: MapUv;
  roughnessMap: MapUv;
  metalnessMap: MapUv;
  /** How many copies there are of the surroundings, each blurrier than the one before. 0 without surroundings. */
  envMap: number;
  /** One picture of the surroundings, mirrored on top of everything else or seen through the surface like through glass. */
  mirror?: false | "reflection" | "refraction";
  /** It has blurred copies as well, which nobody wants here. */
  sharp?: boolean;
  clearcoat: boolean;

  /** What the geometry brings along. */
  normals: boolean;
  tangents: boolean;
  vertexColors: boolean;
  vertexAlphas: boolean;
  instancing: boolean;
  instancingColor: boolean;
  /** Many things are drawn in one go, and each looks up in a table where it is. */
  crowd: boolean;
  /** They also differ in the numbers of their materials, and look those up as well. */
  coated: boolean;
  /** The card draws many shapes with one order, so each looks up first where the things of its shape begin. */
  shapes: boolean;
  /** They are drawn into tiles of one large map, each of which is a camera of its own. And whether the card can cut them off at the edge. */
  tiles: boolean;
  clips: boolean;
  /** Its points hang on bones, and each looks up where those are. */
  skinning: boolean;
  /** It takes on other shapes, which may have other normals. */
  morphing: boolean;
  morphNormals: boolean;

  flatShading: boolean;
  doubleSided: boolean;
  /** Only the far side is drawn, so its normals are turned round. */
  flipSided: boolean;
  fog: false | "linear" | "exp2";
  alphaTest: boolean;
  alphaToCoverage: boolean;
  /** Nothing behind it can be seen through it: the alpha that is written is 1. */
  opaque: boolean;
  premultipliedAlpha: boolean;
  /** Points: smaller with distance, and whether a picture on them is read with a matrix of its own. */
  sizeAttenuation: boolean;
  pointsUvs: boolean;

  /** Whether any light throws a shadow in this scene, and whether the bare stair-step lookup is wanted instead of the soft one. */
  shadows: boolean;
  hardShadows: boolean;
  dirLights: number;
  dirLightShadows: number;
  /** Some of these shadows follow the camera and have several maps: see `Cascades`. */
  cascades?: boolean;
  spotLights: number;
  spotLightShadows: number;
  /** How many of them throw a picture, and how many of those a shadow as well. */
  spotLightMaps?: number;
  spotLightShadowsWithMaps?: number;
  pointLights: number;
  hemiLights: number;
  areaLights?: number;
  /** Whether something says what light arrives from all around. */
  probes?: boolean;
  /** Whether there are lamps that stand in tables, and whether any of those throws a shadow. How many makes no difference. */
  lamps: boolean;
  lampShadows: boolean;

  toneMapping: ToneMapping;
  outputColorSpace: ColorSpace;
}

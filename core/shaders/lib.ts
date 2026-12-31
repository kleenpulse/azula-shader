import type { IUniform } from "../materials/material.ts";
import { Color } from "../math/color.ts";
import { LAMBERT_FRAGMENT, LIT_VERTEX, PHONG_FRAGMENT, PHYSICAL_FRAGMENT, TOON_FRAGMENT } from "./lit.ts";
import {
  DASHED_FRAGMENT,
  DASHED_VERTEX,
  DEPTH_FRAGMENT,
  DEPTH_VERTEX,
  MATCAP_FRAGMENT,
  NORMAL_FRAGMENT,
  PLAIN_FRAGMENT,
  PLAIN_VERTEX,
  SHADOW_FRAGMENT,
} from "./unlit.ts";
import { skies } from "./skies.ts";
import { POINTS_FRAGMENT, POINTS_VERTEX, SPRITE_VERTEX } from "./specks.ts";
import { UniformsLib } from "./uniforms.ts";

export interface ShaderLibShader {
  uniforms: Record<string, IUniform>;
  vertexShader: string;
  fragmentShader: string;
}

/** Which shaders there are. */
export type ShaderName =
  | "basic"
  | "lambert"
  | "phong"
  | "toon"
  | "standard"
  | "physical"
  | "normal"
  | "matcap"
  | "shadow"
  | "depth"
  | "points"
  | "dashed"
  | "sprite"
  | "background"
  | "backgroundCube"
  | "cube"
  | "equirect";

const { common, envmap, specularmap, aomap, lightmap, emissivemap, bumpmap, normalmap, displacementmap } = UniformsLib;
const { gradientmap, roughnessmap, metalnessmap, fog, points } = UniformsLib;
const { specularmaps, clearcoat, sheen, iridescence, anisotropy, transmission, paint } = UniformsLib;
/** What bends and lifts a surface. */
const relief = { ...bumpmap, ...normalmap, ...displacementmap };
const plain = { ...common, ...specularmap, ...envmap, ...aomap, ...lightmap, ...fog };
const dull = { ...plain, ...emissivemap, ...relief, emissive: { value: new Color(0x000000) } };
const standard = {
  ...dull,
  ...roughnessmap,
  ...metalnessmap,
  roughness: { value: 1 },
  metalness: { value: 0 },
  dfgLUT: { value: null },
};

/**
 * The two shaders of each built-in material, still with their `#include` lines, and the values they start with. The lights are
 * not among those values: they belong to a scene and not to a material, and the renderer hands them over itself.
 */
export const ShaderLib: Record<ShaderName, ShaderLibShader> = {
  basic: { uniforms: plain, vertexShader: PLAIN_VERTEX, fragmentShader: PLAIN_FRAGMENT },
  lambert: { uniforms: dull, vertexShader: `#define LAMBERT${LIT_VERTEX}`, fragmentShader: LAMBERT_FRAGMENT },
  phong: {
    uniforms: { ...dull, specular: { value: new Color(0x111111) }, shininess: { value: 30 } },
    vertexShader: `#define PHONG${LIT_VERTEX}`,
    fragmentShader: PHONG_FRAGMENT,
  },
  toon: { uniforms: { ...dull, ...gradientmap }, vertexShader: LIT_VERTEX, fragmentShader: TOON_FRAGMENT },
  standard: { uniforms: standard, vertexShader: LIT_VERTEX, fragmentShader: PHYSICAL_FRAGMENT },
  physical: {
    uniforms: {
      ...standard,
      ior: { value: 1.5 },
      specularIntensity: { value: 1 },
      specularColor: { value: new Color(1, 1, 1) },
      ...specularmaps,
      ...clearcoat,
      ...sheen,
      ...iridescence,
      ...anisotropy,
      ...transmission,
      ...paint,
      retroreflectivity: { value: 0 },
    },
    vertexShader: LIT_VERTEX,
    fragmentShader: PHYSICAL_FRAGMENT,
  },
  normal: { uniforms: { ...common, ...relief }, vertexShader: LIT_VERTEX, fragmentShader: NORMAL_FRAGMENT },
  matcap: { uniforms: { ...common, ...relief, ...fog, matcap: { value: null } }, vertexShader: LIT_VERTEX, fragmentShader: MATCAP_FRAGMENT },
  shadow: { uniforms: { ...fog, color: { value: new Color(0x000000) }, opacity: { value: 1 } }, vertexShader: LIT_VERTEX, fragmentShader: SHADOW_FRAGMENT },
  depth: { uniforms: { ...common, ...displacementmap }, vertexShader: DEPTH_VERTEX, fragmentShader: DEPTH_FRAGMENT },
  points: { uniforms: { ...points, ...fog }, vertexShader: POINTS_VERTEX, fragmentShader: POINTS_FRAGMENT },
  dashed: {
    uniforms: { ...common, ...fog, scale: { value: 1 }, dashSize: { value: 3 }, totalSize: { value: 4 } },
    vertexShader: DASHED_VERTEX,
    fragmentShader: DASHED_FRAGMENT,
  },
  sprite: { uniforms: { ...plain, rotation: { value: 0 } }, vertexShader: SPRITE_VERTEX, fragmentShader: PLAIN_FRAGMENT },
  ...skies,
};

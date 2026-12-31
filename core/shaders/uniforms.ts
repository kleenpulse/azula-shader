import type { IUniform } from "../materials/material.ts";
import { Color } from "../math/color.ts";
import { Matrix3 } from "../math/matrix3.ts";
import { Vector2 } from "../math/vector2.ts";
import { Vector3 } from "../math/vector3.ts";
import { Vector4 } from "../math/vector4.ts";
import type { Texture } from "../textures/texture.ts";

type Uniforms = Record<string, IUniform>;

const picture = (): IUniform<Texture | null> => ({ value: null });
const matrix = (): IUniform<Matrix3> => ({ value: new Matrix3() });
const list = (): IUniform<unknown[]> => ({ value: [] });

/** The values that the built-in shaders read, in groups, each with what it is as long as nobody has set it. */
export const UniformsLib = {
  common: {
    diffuse: { value: new Color(0xffffff) },
    opacity: { value: 1 },
    map: picture(),
    mapTransform: matrix(),
    alphaMap: picture(),
    alphaMapTransform: matrix(),
    alphaTest: { value: 0 },
  },
  envmap: {
    envMap: picture(),
    envMapRotation: matrix(),
    envMapIntensity: { value: 1 },
    reflectivity: { value: 1 },
    refractionRatio: { value: 0.98 },
  },
  specularmap: {
    specularMap: picture(),
    specularMapTransform: matrix(),
  },
  lightmap: {
    lightMap: picture(),
    lightMapIntensity: { value: 1 },
    lightMapTransform: matrix(),
  },
  bumpmap: {
    bumpMap: picture(),
    bumpMapTransform: matrix(),
    bumpScale: { value: 1 },
  },
  displacementmap: {
    displacementMap: picture(),
    displacementMapTransform: matrix(),
    displacementScale: { value: 1 },
    displacementBias: { value: 0 },
  },
  gradientmap: {
    gradientMap: picture(),
  },
  aomap: {
    aoMap: picture(),
    aoMapIntensity: { value: 1 },
    aoMapTransform: matrix(),
  },
  emissivemap: {
    emissiveMap: picture(),
    emissiveMapTransform: matrix(),
  },
  normalmap: {
    normalMap: picture(),
    normalMapTransform: matrix(),
    normalScale: { value: new Vector2(1, 1) },
  },
  metalnessmap: {
    metalnessMap: picture(),
    metalnessMapTransform: matrix(),
  },
  roughnessmap: {
    roughnessMap: picture(),
    roughnessMapTransform: matrix(),
  },
  specularmaps: {
    specularColorMap: picture(),
    specularColorMapTransform: matrix(),
    specularIntensityMap: picture(),
    specularIntensityMapTransform: matrix(),
  },
  clearcoat: {
    clearcoat: { value: 0 },
    clearcoatMap: picture(),
    clearcoatMapTransform: matrix(),
    clearcoatRoughness: { value: 0 },
    clearcoatRoughnessMap: picture(),
    clearcoatRoughnessMapTransform: matrix(),
    clearcoatNormalMap: picture(),
    clearcoatNormalMapTransform: matrix(),
    clearcoatNormalScale: { value: new Vector2(1, 1) },
  },
  sheen: {
    sheenColor: { value: new Color(0x000000) },
    sheenColorMap: picture(),
    sheenColorMapTransform: matrix(),
    sheenRoughness: { value: 1 },
    sheenRoughnessMap: picture(),
    sheenRoughnessMapTransform: matrix(),
  },
  iridescence: {
    iridescence: { value: 0 },
    iridescenceMap: picture(),
    iridescenceMapTransform: matrix(),
    iridescenceIOR: { value: 1.3 },
    iridescenceThicknessMinimum: { value: 100 },
    iridescenceThicknessMaximum: { value: 400 },
    iridescenceThicknessMap: picture(),
    iridescenceThicknessMapTransform: matrix(),
  },
  anisotropy: {
    anisotropyVector: { value: new Vector2() },
    anisotropyMap: picture(),
    anisotropyMapTransform: matrix(),
  },
  paint: {
    diffuseRoughness: { value: 0 },
    diffuseRoughnessMap: picture(),
    diffuseRoughnessMapTransform: matrix(),
  },
  transmission: {
    transmission: { value: 0 },
    transmissionMap: picture(),
    transmissionMapTransform: matrix(),
    /** Everything solid as it is seen from here. */
    transmissionSamplerMap: picture(),
    thickness: { value: 0 },
    thicknessMap: picture(),
    thicknessMapTransform: matrix(),
    attenuationDistance: { value: Infinity },
    attenuationColor: { value: new Color(0xffffff) },
    dispersion: { value: 0 },
  },
  fog: {
    fogDensity: { value: 0.00025 },
    fogNear: { value: 1 },
    fogFar: { value: 2000 },
    fogColor: { value: new Color(0xffffff) },
  },
  /** One entry for each light, those with a shadow first: a list of shadows or matrices goes with the first lights of its kind. */
  lights: {
    ambientLightColor: list(),
    directionalLights: list(),
    directionalLightShadows: list(),
    directionalShadowMap: list(),
    directionalShadowMatrix: list(),
    sunSizes: list(),
    sunPlaces: list(),
    spotLights: list(),
    spotLightShadows: list(),
    spotShadowMap: list(),
    spotLightMatrix: list(),
    spotLightMap: list(),
    pointLights: list(),
    hemisphereLights: list(),
    rectAreaLights: list(),
    lobeTable: picture(),
    lightProbe: list(),
    /** The lamps that are in tables: how to get from a place to its cell. See `Lamps`. */
    lampView: { value: new Vector4() },
    lampDepth: { value: new Vector3() },
    lampCells: { value: new Vector4() },
  },
  points: {
    diffuse: { value: new Color(0xffffff) },
    opacity: { value: 1 },
    size: { value: 1 },
    scale: { value: 1 },
    map: picture(),
    alphaMap: picture(),
    alphaTest: { value: 0 },
    uvTransform: matrix(),
  },
} satisfies Record<string, Uniforms>;

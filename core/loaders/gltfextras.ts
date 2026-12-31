import { NoColorSpace, SRGBColorSpace, type ColorSpace } from "../constants.ts";
import type { MeshPhysicalMaterial } from "../materials/kinds.ts";
import { Color } from "../math/color.ts";
import type { Texture } from "../textures/texture.ts";
import type { MapJson, MaterialJson } from "./gltfjson.ts";

/**
 * Which setting it is, and what it is if the file does not say: a number, or a colour. What a picture holds stands there by the name of a
 * colour space.
 */
type Rule = [setting: keyof MeshPhysicalMaterial, otherwise: number | [r: number, g: number, b: number] | ColorSpace];

/** What each extension can say about a surface. What it leaves out is as glTF has it, which is not always how a new material begins. */
const RULES: Record<string, Record<string, Rule>> = {
  EXT_materials_bump: {
    bumpFactor: ["bumpScale", 1],
    bumpTexture: ["bumpMap", NoColorSpace],
  },
  KHR_materials_anisotropy: {
    anisotropyStrength: ["anisotropy", 0],
    anisotropyRotation: ["anisotropyRotation", 0],
    anisotropyTexture: ["anisotropyMap", NoColorSpace],
  },
  KHR_materials_clearcoat: {
    clearcoatFactor: ["clearcoat", 0],
    clearcoatTexture: ["clearcoatMap", NoColorSpace],
    clearcoatRoughnessFactor: ["clearcoatRoughness", 0],
    clearcoatRoughnessTexture: ["clearcoatRoughnessMap", NoColorSpace],
    clearcoatNormalTexture: ["clearcoatNormalMap", NoColorSpace],
  },
  KHR_materials_diffuse_roughness: {
    diffuseRoughnessFactor: ["diffuseRoughness", 0],
    diffuseRoughnessTexture: ["diffuseRoughnessMap", NoColorSpace],
  },
  KHR_materials_dispersion: {
    dispersion: ["dispersion", 0],
  },
  KHR_materials_ior: {
    ior: ["ior", 1.5],
  },
  KHR_materials_iridescence: {
    iridescenceFactor: ["iridescence", 0],
    iridescenceTexture: ["iridescenceMap", NoColorSpace],
    iridescenceIor: ["iridescenceIOR", 1.3],
    iridescenceThicknessMinimum: ["iridescenceThicknessMinimum", 100],
    iridescenceThicknessMaximum: ["iridescenceThicknessMaximum", 400],
    iridescenceThicknessTexture: ["iridescenceThicknessMap", NoColorSpace],
  },
  KHR_materials_sheen: {
    sheenColorFactor: ["sheenColor", [0, 0, 0]],
    sheenColorTexture: ["sheenColorMap", SRGBColorSpace],
    sheenRoughnessFactor: ["sheenRoughness", 0],
    sheenRoughnessTexture: ["sheenRoughnessMap", NoColorSpace],
  },
  KHR_materials_specular: {
    specularFactor: ["specularIntensity", 1],
    specularTexture: ["specularIntensityMap", NoColorSpace],
    specularColorFactor: ["specularColor", [1, 1, 1]],
    specularColorTexture: ["specularColorMap", SRGBColorSpace],
  },
  KHR_materials_transmission: {
    transmissionFactor: ["transmission", 0],
    transmissionTexture: ["transmissionMap", NoColorSpace],
  },
  KHR_materials_volume: {
    thicknessFactor: ["thickness", 0],
    thicknessTexture: ["thicknessMap", NoColorSpace],
    attenuationDistance: ["attenuationDistance", Infinity],
    attenuationColor: ["attenuationColor", [1, 1, 1]],
  },
};

/**
 * What all of these extensions say about one surface, for a `MeshPhysicalMaterial`. Null if there are none of them. `map` makes the textures,
 * and `skipped` gets the names of pictures that no material here has a place for.
 */
export async function readExtras(
  { extensions = {} }: MaterialJson,
  map: (def: MapJson | undefined, colorSpace: ColorSpace) => Promise<Texture | null>,
  skipped: Set<string>,
): Promise<object | null> {
  const settings: Partial<Record<keyof MeshPhysicalMaterial, unknown>> = {};
  const named = Object.keys(RULES).filter((name) => extensions[name]);
  const read = named.flatMap((name) => {
    const said = extensions[name]!;
    for (const key of Object.keys(said)) if (key.endsWith("Texture") && !RULES[name]![key]) skipped.add(key);
    return Object.entries(RULES[name]!).map(async ([key, [setting, otherwise]]) => {
      if (typeof otherwise === "string") settings[setting] = await map(said[key] as MapJson | undefined, otherwise);
      else if (typeof otherwise === "number") settings[setting] = said[key] ?? otherwise;
      else settings[setting] = new Color(...((said[key] as typeof otherwise | undefined) ?? otherwise));
    });
  });
  await Promise.all(read);
  if (extensions.KHR_materials_sheen) settings.sheen = 1;
  // 0 stands for something that mirrors equally well from every angle,
  if (settings.ior === 0) settings.ior = 1000;
  // and here for a thing that light goes through as far as it likes.
  if (settings.attenuationDistance === 0) settings.attenuationDistance = Infinity;
  return named.length ? settings : null;
}

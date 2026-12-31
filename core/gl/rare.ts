import { BackSide, ObjectSpaceNormalMap, type Side } from "../constants.ts";
import type { IUniform } from "../materials/material.ts";
import type { Stored } from "../materials/settings.ts";
import type { Color } from "../math/color.ts";
import type { Vector2 } from "../math/vector2.ts";
import { SELDOM } from "../shaders/maps.ts";
import { mind, type Texture } from "../textures/texture.ts";
import type { Coat } from "./coats.ts";
import type { AnyMaterial } from "./library.ts";
import type { Extras, SeldomMap } from "./variant.ts";

/** What few materials have, as far as another shader is needed for it. All that have the same share one of these. */
export interface Rare {
  readonly number: number;
  readonly maps: readonly SeldomMap[];
  readonly extras: Extras;
  /** It has more numbers than there is room for in the table. */
  readonly alone: boolean;
}

export const UVS = ["uv", "uv1", "uv2", "uv3"] as const;
/** The names of the pictures, and under which each is kept: see settings.ts. */
const PICTURES = SELDOM.map((name) => [name, `_${name}`] as const);
const TRANSFORMS = Object.fromEntries(SELDOM.map((name) => [name, `${name}Transform`])) as Record<SeldomMap, string>;
const known = new Map<string, Rare>();

/** Whether there is anything of it. Nearly always there is not, and that is all that has to be found out. */
const isRare = (m: Stored): boolean =>
  !!(
    m._lightMap ||
    m._bumpMap ||
    m._displacementMap ||
    m._specularMap ||
    m._gradientMap ||
    m._matcap ||
    (m._normalMapType && m._normalMap) ||
    (m._envMap && m._combine) ||
    (m._sheen !== undefined && isFine(m))
  );
/** The same for what only a physical material can have. */
const isFine = (m: Stored): boolean =>
  !!(
    m._sheen! > 0 ||
    m._iridescence! > 0 ||
    m._anisotropy! > 0 ||
    m._transmission! > 0 ||
    m._diffuseRoughness! > 0 ||
    m._retroreflectivity! > 0 ||
    m._specularColorMap ||
    m._specularIntensityMap ||
    (m._clearcoat! > 0 && (m._clearcoatMap || m._clearcoatRoughnessMap || m._clearcoatNormalMap))
  );
/** Pictures that nobody looks at as long as there is nothing of what they are for. */
const NEEDS = {
  clearcoatMap: "_clearcoat",
  clearcoatRoughnessMap: "_clearcoat",
  clearcoatNormalMap: "_clearcoat",
  sheenColorMap: "_sheen",
  sheenRoughnessMap: "_sheen",
  iridescenceMap: "_iridescence",
  iridescenceThicknessMap: "_iridescence",
  anisotropyMap: "_anisotropy",
  transmissionMap: "_transmission",
  thicknessMap: "_transmission",
  diffuseRoughnessMap: "_diffuseRoughness",
} as const satisfies Partial<Record<SeldomMap, keyof Stored>>;

/** Looks for whatever is rare about a material, and says whether that is something else than before. */
export function seek(coat: Coat, m: Stored): boolean {
  if (!isRare(m)) {
    if (coat.rare === null) return false;
    coat.rare = null;
    coat.rareIds = "";
    coat.mute = false;
    return true;
  }
  const extras: Extras = {};
  const maps: SeldomMap[] = [];
  let key = "";
  let ids = "";
  let mute = false;
  const found = (picture: Texture): void => {
    ids += `${picture.id} `;
    if (!mind(picture)) mute = true;
  };
  for (const [name, field] of PICTURES) {
    const picture = m[field];
    if (!picture || (name in NEEDS && !(m[NEEDS[name as keyof typeof NEEDS]]! > 0))) continue;
    // How high its neighbours are cannot be seen on a line.
    if (name === "bumpMap" && m._wireframe) continue;
    maps.push(name);
    extras[name] = UVS[picture.channel & 3]!;
    key += `${name}${picture.channel} `;
    found(picture);
  }
  for (const name of ["matcap", "gradientMap"] as const) {
    const picture = m[`_${name}`];
    if (!picture) continue;
    extras[name] = true;
    key += `${name} `;
    found(picture);
  }
  if (m._normalMap && m._normalMapType === ObjectSpaceNormalMap) {
    extras.objectSpace = true;
    key += "object ";
  }
  if (m._envMap && m._combine) {
    extras.combine = m._combine;
    key += `combine${m._combine} `;
  }
  for (const name of ["sheen", "iridescence", "anisotropy", "transmission", "dispersion", "diffuseRoughness", "retroreflectivity"] as const) {
    if (!(m[`_${name}`]! > 0)) continue;
    // Colours are drawn apart only by what they go through.
    if (name === "dispersion" && !extras.transmission) continue;
    extras[name] = true;
    key += `${name} `;
  }
  let rare = known.get(key);
  if (!rare) {
    // A film fills a place in the table that the bumps of a coat share with the lines of brushed metal, or else with rough paint and cat's eyes.
    const { transmission, iridescence, anisotropy, diffuseRoughness, retroreflectivity, clearcoatNormalMap } = extras;
    const rough = !!(diffuseRoughness || retroreflectivity);
    const alone = !!(transmission || (iridescence && (anisotropy || rough || clearcoatNormalMap)) || (anisotropy && rough));
    known.set(key, (rare = { number: known.size + 1, maps, extras, alone }));
  }
  coat.mute = mute;
  if (coat.rare === rare && coat.rareIds === ids) return false;
  coat.rare = rare;
  coat.rareIds = ids;
  return true;
}

type Values = Record<string, IUniform>;
const set = (values: Values, name: string, value: unknown): void => {
  const uniform = values[name];
  if (uniform) uniform.value = value;
};

/** Writes it into the values that a shader reads. */
export function fillRare(values: Values, m: AnyMaterial, { maps, extras }: Rare, side: Side): void {
  for (const name of maps) {
    const map = m[name]!;
    if (map.matrixAutoUpdate) map.updateMatrix();
    set(values, name, map);
    set(values, TRANSFORMS[name], map.matrix);
  }
  if (extras.matcap) set(values, "matcap", m.matcap);
  if (extras.gradientMap) set(values, "gradientMap", m.gradientMap);
  set(values, "lightMapIntensity", m.lightMapIntensity);
  // Seen from behind, bumps are hollows.
  if (extras.bumpMap) set(values, "bumpScale", side === BackSide ? -m.bumpScale! : m.bumpScale);
  set(values, "displacementScale", m.displacementScale);
  set(values, "displacementBias", m.displacementBias);
  if (!m.isMeshPhysicalMaterial) return;
  if (extras.clearcoatNormalMap) {
    const scale = (values.clearcoatNormalScale!.value as Vector2).copy(m.clearcoatNormalScale!);
    if (side === BackSide) scale.negate();
  }
  if (extras.sheen) {
    (values.sheenColor!.value as Color).copy(m.sheenColor!).multiplyScalar(m.sheen!);
    set(values, "sheenRoughness", m.sheenRoughness);
  }
  if (extras.iridescence) {
    set(values, "iridescence", m.iridescence);
    set(values, "iridescenceIOR", m.iridescenceIOR);
    set(values, "iridescenceThicknessMinimum", m.iridescenceThicknessMinimum);
    set(values, "iridescenceThicknessMaximum", m.iridescenceThicknessMaximum);
  }
  if (extras.anisotropy) {
    const [strong, way] = [m.anisotropy!, m.anisotropyRotation!];
    (values.anisotropyVector!.value as Vector2).set(strong * Math.cos(way), strong * Math.sin(way));
  }
  if (extras.diffuseRoughness) set(values, "diffuseRoughness", m.diffuseRoughness);
  if (extras.retroreflectivity) set(values, "retroreflectivity", m.retroreflectivity);
  if (extras.transmission) {
    for (const name of ["transmission", "thickness", "attenuationDistance", "dispersion"] as const) set(values, name, m[name]);
    (values.attenuationColor!.value as Color).copy(m.attenuationColor!);
  }
}

/** The numbers of kinds that few things are made of. */
export function fillKind(values: Values, m: AnyMaterial): void {
  if (m.isMeshPhongMaterial) {
    (values.specular!.value as Color).copy(m.specular!);
    // The power of nothing is not known for a highlight without an edge.
    set(values, "shininess", Math.max(m.shininess!, 1e-4));
  } else if (m.isLineDashedMaterial) {
    set(values, "scale", m.scale);
    set(values, "dashSize", m.dashSize);
    set(values, "totalSize", m.dashSize! + m.gapSize!);
  }
}

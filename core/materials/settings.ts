/**
 * Every setting that decides how things are put together for drawing, or that stands in the table of all materials. A renderer looks at a
 * material once and then only again when it hears of a change. So each of these is kept in a field with a dash in front, and in the place
 * of the plain field stands a pair of functions that says so. What is not in here is read whenever something is drawn.
 */
import type {
  LineDashedMaterial,
  MeshLambertMaterial,
  MeshMatcapMaterial,
  MeshPhongMaterial,
  MeshPhysicalMaterial,
  MeshToonMaterial,
  SpriteMaterial,
} from "./kinds.ts";
import type { Material } from "./material.ts";

type Known = Material &
  Partial<
    Omit<MeshPhysicalMaterial, keyof Material> &
      Pick<SpriteMaterial, "sizeAttenuation" | "rotation"> &
      Pick<MeshLambertMaterial, "specularMap" | "combine"> &
      Pick<MeshPhongMaterial, "specular" | "shininess"> &
      Pick<MeshToonMaterial, "gradientMap"> &
      Pick<MeshMatcapMaterial, "matcap"> &
      Pick<LineDashedMaterial, "scale" | "dashSize" | "gapSize">
  >;
/** Any material at all, under the names of these fields. What a kind does not have is undefined. */
export type Stored = { [K in keyof Known as `_${K}`]: Known[K] };

/** The numbers stand in the table in groups of four. When one of them changes, only its group is written again. */
export const COLOUR = 0;
export const GLOW = 1;
export const METAL = 2;
export const BUMPS = 3;
export const SHINE = 4;
export const RELIEF = 5;
export const SHEEN = 6;
export const FILM = 7;

/** With another number in here, something is new about some materials and nobody can say which. So all of them are looked at again. */
export const rumours = { turn: 0 };

// Each of them is written out, because Chrome learns for every function by itself what it meets there. It would find out about one that
// all of them share that it meets everything, and stay slow.
// prettier-ignore
const settings: Record<string, unknown> & ThisType<Stored & Pick<Material, "_stir" | "_touch">> = {
  get blending() { return this._blending; }, set blending(v) { if (v !== this._blending) { this._blending = v; this._stir(); } },
  get side() { return this._side; }, set side(v) { if (v !== this._side) { this._side = v; this._stir(); } },
  get vertexColors() { return this._vertexColors; }, set vertexColors(v) { if (v !== this._vertexColors) { this._vertexColors = v; this._stir(); } },
  get opacity() { return this._opacity; }, set opacity(v) { if (v !== this._opacity) { this._opacity = v; this._touch(COLOUR); } },
  get transparent() { return this._transparent; }, set transparent(v) { if (v !== this._transparent) { this._transparent = v; this._stir(); } },
  get depthFunc() { return this._depthFunc; }, set depthFunc(v) { if (v !== this._depthFunc) { this._depthFunc = v; this._stir(); } },
  get depthTest() { return this._depthTest; }, set depthTest(v) { if (v !== this._depthTest) { this._depthTest = v; this._stir(); } },
  get depthWrite() { return this._depthWrite; }, set depthWrite(v) { if (v !== this._depthWrite) { this._depthWrite = v; this._stir(); } },
  get colorWrite() { return this._colorWrite; }, set colorWrite(v) { if (v !== this._colorWrite) { this._colorWrite = v; this._stir(); } },
  get shadowSide() { return this._shadowSide; }, set shadowSide(v) { if (v !== this._shadowSide) { this._shadowSide = v; this._stir(); } },
  get polygonOffset() { return this._polygonOffset; }, set polygonOffset(v) { if (v !== this._polygonOffset) { this._polygonOffset = v; this._stir(); } },
  get stencilWrite() { return this._stencilWrite; }, set stencilWrite(v) { if (v !== this._stencilWrite) { this._stencilWrite = v; this._stir(); } },
  get alphaTest() { return this._alphaTest; }, set alphaTest(v) { if (v !== this._alphaTest) { this._alphaTest = v; this._stir(); } },
  get alphaToCoverage() { return this._alphaToCoverage; }, set alphaToCoverage(v) { if (v !== this._alphaToCoverage) { this._alphaToCoverage = v; this._stir(); } },
  get alphaHash() { return this._alphaHash; }, set alphaHash(v) { if (v !== this._alphaHash) { this._alphaHash = v; this._stir(); } },
  get dithering() { return this._dithering; }, set dithering(v) { if (v !== this._dithering) { this._dithering = v; this._stir(); } },
  get clippingPlanes() { return this._clippingPlanes; }, set clippingPlanes(v) { if (v !== this._clippingPlanes) { this._clippingPlanes = v; this._stir(); } },
  get clipIntersection() { return this._clipIntersection; }, set clipIntersection(v) { if (v !== this._clipIntersection) { this._clipIntersection = v; this._stir(); } },
  get clipShadows() { return this._clipShadows; }, set clipShadows(v) { if (v !== this._clipShadows) { this._clipShadows = v; this._stir(); } },
  get premultipliedAlpha() { return this._premultipliedAlpha; }, set premultipliedAlpha(v) { if (v !== this._premultipliedAlpha) { this._premultipliedAlpha = v; this._stir(); } },
  get forceSinglePass() { return this._forceSinglePass; }, set forceSinglePass(v) { if (v !== this._forceSinglePass) { this._forceSinglePass = v; this._stir(); } },
  get allowOverride() { return this._allowOverride; }, set allowOverride(v) { if (v !== this._allowOverride) { this._allowOverride = v; this._stir(); } },
  get visible() { return this._visible; }, set visible(v) { if (v !== this._visible) { this._visible = v; this._stir(); } },
  get toneMapped() { return this._toneMapped; }, set toneMapped(v) { if (v !== this._toneMapped) { this._toneMapped = v; this._stir(); } },
  get version() { return this._version; }, set version(v) { if (v !== this._version) { this._version = v; this._stir(); } },
  get onBeforeRender() { return this._onBeforeRender; }, set onBeforeRender(v) { if (v !== this._onBeforeRender) { this._onBeforeRender = v; this._stir(); } },

  get color() { return this._color; }, set color(v) { if (v !== this._color) { this._color = v; this._stir(); } },
  get map() { return this._map; }, set map(v) { if (v !== this._map) { this._map = v; this._stir(); } },
  get alphaMap() { return this._alphaMap; }, set alphaMap(v) { if (v !== this._alphaMap) { this._alphaMap = v; this._stir(); } },
  get aoMap() { return this._aoMap; }, set aoMap(v) { if (v !== this._aoMap) { this._aoMap = v; this._stir(); } },
  get aoMapIntensity() { return this._aoMapIntensity; }, set aoMapIntensity(v) { if (v !== this._aoMapIntensity) { this._aoMapIntensity = v; this._touch(METAL); } },
  get emissive() { return this._emissive; }, set emissive(v) { if (v !== this._emissive) { this._emissive = v; this._stir(); } },
  get emissiveIntensity() { return this._emissiveIntensity; }, set emissiveIntensity(v) { if (v !== this._emissiveIntensity) { this._emissiveIntensity = v; this._touch(GLOW); } },
  get emissiveMap() { return this._emissiveMap; }, set emissiveMap(v) { if (v !== this._emissiveMap) { this._emissiveMap = v; this._stir(); } },
  get normalMap() { return this._normalMap; }, set normalMap(v) { if (v !== this._normalMap) { this._normalMap = v; this._stir(); } },
  get normalScale() { return this._normalScale; }, set normalScale(v) { if (v !== this._normalScale) { this._normalScale = v; this._stir(); } },
  get envMap() { return this._envMap; }, set envMap(v) { if (v !== this._envMap) { this._envMap = v; this._stir(); } },
  get wireframe() { return this._wireframe; }, set wireframe(v) { if (v !== this._wireframe) { this._wireframe = v; this._stir(); } },
  get flatShading() { return this._flatShading; }, set flatShading(v) { if (v !== this._flatShading) { this._flatShading = v; this._stir(); } },
  get fog() { return this._fog; }, set fog(v) { if (v !== this._fog) { this._fog = v; this._stir(); } },
  get roughness() { return this._roughness; }, set roughness(v) { if (v !== this._roughness) { this._roughness = v; this._touch(GLOW); } },
  get metalness() { return this._metalness; }, set metalness(v) { if (v !== this._metalness) { this._metalness = v; this._touch(METAL); } },
  get roughnessMap() { return this._roughnessMap; }, set roughnessMap(v) { if (v !== this._roughnessMap) { this._roughnessMap = v; this._stir(); } },
  get metalnessMap() { return this._metalnessMap; }, set metalnessMap(v) { if (v !== this._metalnessMap) { this._metalnessMap = v; this._stir(); } },
  get ior() { return this._ior; }, set ior(v) { if (v !== this._ior) { this._ior = v; this._touch(BUMPS); } },
  get specularIntensity() { return this._specularIntensity; }, set specularIntensity(v) { if (v !== this._specularIntensity) { this._specularIntensity = v; this._touch(SHINE); } },
  get specularColor() { return this._specularColor; }, set specularColor(v) { if (v !== this._specularColor) { this._specularColor = v; this._stir(); } },
  get clearcoat() { return this._clearcoat; }, set clearcoat(v) { if (v !== this._clearcoat) { this._clearcoat = v; this._stir(); } },
  get clearcoatRoughness() { return this._clearcoatRoughness; }, set clearcoatRoughness(v) { if (v !== this._clearcoatRoughness) { this._clearcoatRoughness = v; this._touch(BUMPS); } },
  get sizeAttenuation() { return this._sizeAttenuation; }, set sizeAttenuation(v) { if (v !== this._sizeAttenuation) { this._sizeAttenuation = v; this._stir(); } },
  get rotation() { return this._rotation; }, set rotation(v) { if (v !== this._rotation) { this._rotation = v; this._touch(METAL); } },

  get lightMap() { return this._lightMap; }, set lightMap(v) { if (v !== this._lightMap) { this._lightMap = v; this._stir(); } },
  get lightMapIntensity() { return this._lightMapIntensity; }, set lightMapIntensity(v) { if (v !== this._lightMapIntensity) { this._lightMapIntensity = v; this._touch(RELIEF); } },
  get bumpMap() { return this._bumpMap; }, set bumpMap(v) { if (v !== this._bumpMap) { this._bumpMap = v; this._stir(); } },
  get bumpScale() { return this._bumpScale; }, set bumpScale(v) { if (v !== this._bumpScale) { this._bumpScale = v; this._touch(RELIEF); } },
  get displacementMap() { return this._displacementMap; }, set displacementMap(v) { if (v !== this._displacementMap) { this._displacementMap = v; this._stir(); } },
  get displacementScale() { return this._displacementScale; }, set displacementScale(v) { if (v !== this._displacementScale) { this._displacementScale = v; this._stir(); } },
  get displacementBias() { return this._displacementBias; }, set displacementBias(v) { if (v !== this._displacementBias) { this._displacementBias = v; this._stir(); } },
  get normalMapType() { return this._normalMapType; }, set normalMapType(v) { if (v !== this._normalMapType) { this._normalMapType = v; this._stir(); } },
  get specularMap() { return this._specularMap; }, set specularMap(v) { if (v !== this._specularMap) { this._specularMap = v; this._stir(); } },
  get combine() { return this._combine; }, set combine(v) { if (v !== this._combine) { this._combine = v; this._stir(); } },
  get specular() { return this._specular; }, set specular(v) { if (v !== this._specular) { this._specular = v; this._stir(); } },
  get shininess() { return this._shininess; }, set shininess(v) { if (v !== this._shininess) { this._shininess = v; this._touch(SHINE); } },
  get gradientMap() { return this._gradientMap; }, set gradientMap(v) { if (v !== this._gradientMap) { this._gradientMap = v; this._stir(); } },
  get matcap() { return this._matcap; }, set matcap(v) { if (v !== this._matcap) { this._matcap = v; this._stir(); } },
  get scale() { return this._scale; }, set scale(v) { if (v !== this._scale) { this._scale = v; this._touch(RELIEF); } },
  get dashSize() { return this._dashSize; }, set dashSize(v) { if (v !== this._dashSize) { this._dashSize = v; this._touch(RELIEF); } },
  get gapSize() { return this._gapSize; }, set gapSize(v) { if (v !== this._gapSize) { this._gapSize = v; this._touch(RELIEF); } },

  get specularColorMap() { return this._specularColorMap; }, set specularColorMap(v) { if (v !== this._specularColorMap) { this._specularColorMap = v; this._stir(); } },
  get specularIntensityMap() { return this._specularIntensityMap; }, set specularIntensityMap(v) { if (v !== this._specularIntensityMap) { this._specularIntensityMap = v; this._stir(); } },
  get clearcoatMap() { return this._clearcoatMap; }, set clearcoatMap(v) { if (v !== this._clearcoatMap) { this._clearcoatMap = v; this._stir(); } },
  get clearcoatRoughnessMap() { return this._clearcoatRoughnessMap; }, set clearcoatRoughnessMap(v) { if (v !== this._clearcoatRoughnessMap) { this._clearcoatRoughnessMap = v; this._stir(); } },
  get clearcoatNormalMap() { return this._clearcoatNormalMap; }, set clearcoatNormalMap(v) { if (v !== this._clearcoatNormalMap) { this._clearcoatNormalMap = v; this._stir(); } },
  get clearcoatNormalScale() { return this._clearcoatNormalScale; }, set clearcoatNormalScale(v) { if (v !== this._clearcoatNormalScale) { this._clearcoatNormalScale = v; this._stir(); } },
  get sheen() { return this._sheen; }, set sheen(v) { if (v !== this._sheen) { this._sheen = v; this._stir(); } },
  get sheenColor() { return this._sheenColor; }, set sheenColor(v) { if (v !== this._sheenColor) { this._sheenColor = v; this._stir(); } },
  get sheenColorMap() { return this._sheenColorMap; }, set sheenColorMap(v) { if (v !== this._sheenColorMap) { this._sheenColorMap = v; this._stir(); } },
  get sheenRoughness() { return this._sheenRoughness; }, set sheenRoughness(v) { if (v !== this._sheenRoughness) { this._sheenRoughness = v; this._touch(SHEEN); } },
  get sheenRoughnessMap() { return this._sheenRoughnessMap; }, set sheenRoughnessMap(v) { if (v !== this._sheenRoughnessMap) { this._sheenRoughnessMap = v; this._stir(); } },
  get iridescence() { return this._iridescence; }, set iridescence(v) { if (v !== this._iridescence) { this._iridescence = v; this._stir(); } },
  get iridescenceIOR() { return this._iridescenceIOR; }, set iridescenceIOR(v) { if (v !== this._iridescenceIOR) { this._iridescenceIOR = v; this._touch(FILM); } },
  get iridescenceThicknessMinimum() { return this._iridescenceThicknessMinimum; }, set iridescenceThicknessMinimum(v) { if (v !== this._iridescenceThicknessMinimum) { this._iridescenceThicknessMinimum = v; this._touch(FILM); } },
  get iridescenceThicknessMaximum() { return this._iridescenceThicknessMaximum; }, set iridescenceThicknessMaximum(v) { if (v !== this._iridescenceThicknessMaximum) { this._iridescenceThicknessMaximum = v; this._touch(FILM); } },
  get iridescenceMap() { return this._iridescenceMap; }, set iridescenceMap(v) { if (v !== this._iridescenceMap) { this._iridescenceMap = v; this._stir(); } },
  get iridescenceThicknessMap() { return this._iridescenceThicknessMap; }, set iridescenceThicknessMap(v) { if (v !== this._iridescenceThicknessMap) { this._iridescenceThicknessMap = v; this._stir(); } },
  get anisotropy() { return this._anisotropy; }, set anisotropy(v) { if (v !== this._anisotropy) { this._anisotropy = v; this._stir(); } },
  get anisotropyRotation() { return this._anisotropyRotation; }, set anisotropyRotation(v) { if (v !== this._anisotropyRotation) { this._anisotropyRotation = v; this._touch(FILM); } },
  get transmission() { return this._transmission; }, set transmission(v) { if (v !== this._transmission) { this._transmission = v; this._stir(); } },
  get transmissionMap() { return this._transmissionMap; }, set transmissionMap(v) { if (v !== this._transmissionMap) { this._transmissionMap = v; this._stir(); } },
  get thicknessMap() { return this._thicknessMap; }, set thicknessMap(v) { if (v !== this._thicknessMap) { this._thicknessMap = v; this._stir(); } },
  get dispersion() { return this._dispersion; }, set dispersion(v) { if (v !== this._dispersion) { this._dispersion = v; this._stir(); } },
  get diffuseRoughness() { return this._diffuseRoughness; }, set diffuseRoughness(v) { if (v !== this._diffuseRoughness) { this._diffuseRoughness = v; this._stir(); } },
  get diffuseRoughnessMap() { return this._diffuseRoughnessMap; }, set diffuseRoughnessMap(v) { if (v !== this._diffuseRoughnessMap) { this._diffuseRoughnessMap = v; this._stir(); } },
  get retroreflectivity() { return this._retroreflectivity; }, set retroreflectivity(v) { if (v !== this._retroreflectivity) { this._retroreflectivity = v; this._stir(); } },
  get anisotropyMap() { return this._anisotropyMap; }, set anisotropyMap(v) { if (v !== this._anisotropyMap) { this._anisotropyMap = v; this._stir(); } },
};

/** The names of the fields by the names that everybody uses. */
const fields = new Map(Object.keys(settings).map((name) => [name, `_${name}`]));
type Kind<T extends Material = Material> = { readonly prototype: T };
/** Our own kinds, by their prototypes. Nothing in those stands in the place of a setting but what is written here. */
const ours = new Map<unknown, { Kind: Kind; /** How many fields a new one has. */ size: number }>();

/** From now on materials of this kind say so when one of these settings is changed. */
export function tells<T extends Material>(Kind: Kind<T>, ...settled: (keyof T & string)[]): void {
  ours.set(Kind.prototype, { Kind, size: 0 });
  for (const name of settled) Object.defineProperty(Kind.prototype, name, Object.getOwnPropertyDescriptor(settings, name)!);
}

const namesOf = Object.getOwnPropertyNames;
/** Whether something else stands in the place of a setting, such as a field of a class that extends one of ours. Nobody hears when that is changed. */
export function isOdd(material: Material): boolean {
  let holder = Object.getPrototypeOf(material);
  const names = namesOf(material);
  const kind = ours.get(holder);
  if (kind) {
    kind.size ||= namesOf(new (kind.Kind as unknown as new () => Material)()).length;
    // Nobody has added anything. To count them takes far less time than to look at each.
    if (names.length === kind.size) return false;
  }
  const isTaken = (name: string): boolean => fields.has(name);
  if (names.some(isTaken)) return true;
  for (; holder && !ours.has(holder); holder = Object.getPrototypeOf(holder)) if (namesOf(holder).some(isTaken)) return true;
  return !holder;
}
/** Under which name a setting can be written without a word, which is shorter. Only a class of our own is known to have nothing else in mind. */
export const fieldOf = (material: Material): ((name: string) => string) => (ours.has(Object.getPrototypeOf(material)) ? direct : same);
const direct = (name: string): string => fields.get(name) ?? name;
const same = (name: string): string => name;

/** What such a material says when it is asked by the names that everybody uses. */
export function ask(material: Material): Stored {
  const said: Record<string, unknown> = {};
  for (const [name, field] of fields) said[field] = material[name as keyof Material];
  return said as unknown as Stored;
}

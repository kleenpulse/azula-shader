import { Color } from "../math/color.ts";
import { Matrix3 } from "../math/matrix3.ts";
import { Matrix4 } from "../math/matrix4.ts";
import { Plane } from "../math/plane.ts";
import { Vector2 } from "../math/vector2.ts";
import { Vector3 } from "../math/vector3.ts";
import { Vector4 } from "../math/vector4.ts";
import { about, isAlone, lists, openStock, remembered, type Meta, type Plain, type Stock } from "../stock.ts";
import type { Texture } from "../textures/texture.ts";
import type { IUniform, Material } from "./material.ts";
import type { ShaderMaterial } from "./shader.ts";

const words = (list: string): string[] => list.trim().split(/\s+/);

/**
 * Numbers, words and yes and no, which are written as they are. A material that has no such setting says nothing about it. Three.js only
 * writes how much something mirrors, and that is the same for everything beyond an `ior` of 2.33. So a diamond is none any more there.
 */
const PLAIN = words(`
  blending side shadowSide vertexColors opacity transparent blendSrc blendDst blendEquation blendSrcAlpha blendDstAlpha blendEquationAlpha blendAlpha
  depthFunc depthTest depthWrite colorWrite clipIntersection clipShadows
  stencilWriteMask stencilFunc stencilRef stencilFuncMask stencilFail stencilZFail stencilZPass stencilWrite
  polygonOffset polygonOffsetFactor polygonOffsetUnits dithering alphaTest alphaHash alphaToCoverage premultipliedAlpha forceSinglePass allowOverride
  visible toneMapped name
  roughness metalness sheen sheenRoughness emissiveIntensity specularIntensity shininess clearcoat clearcoatRoughness diffuseRoughness dispersion
  retroreflectivity iridescence iridescenceIOR iridescenceThicknessMinimum iridescenceThicknessMaximum anisotropy anisotropyRotation
  envMapIntensity reflectivity ior refractionRatio transmission thickness attenuationDistance size sizeAttenuation rotation depthPacking
  linewidth linecap linejoin dashSize gapSize scale wireframe wireframeLinewidth wireframeLinecap wireframeLinejoin flatShading fog
`);
const COLORS = words("blendColor color sheenColor emissive specular specularColor attenuationColor");
/** Pictures, and what only means something together with them. */
const MAPS: Record<string, string[]> = {
  ...Object.fromEntries(
    words(`
      map matcap alphaMap roughnessMap metalnessMap emissiveMap specularMap specularIntensityMap specularColorMap gradientMap transmissionMap thicknessMap
      diffuseRoughnessMap clearcoatMap clearcoatRoughnessMap sheenColorMap sheenRoughnessMap iridescenceMap iridescenceThicknessMap anisotropyMap
    `).map((name) => [name, []]),
  ),
  lightMap: ["lightMapIntensity"],
  aoMap: ["aoMapIntensity"],
  bumpMap: ["bumpScale"],
  normalMap: ["normalMapType", "normalScale"],
  displacementMap: ["displacementScale", "displacementBias"],
  clearcoatNormalMap: ["clearcoatNormalScale"],
  envMap: ["combine"],
};
/** The values of a shader, by the letters that three.js has for their kinds. */
const KINDS: [letters: string, flag: string, make: () => { fromArray(numbers: number[]): unknown }][] = [
  ["v2", "isVector2", () => new Vector2()],
  ["v3", "isVector3", () => new Vector3()],
  ["v4", "isVector4", () => new Vector4()],
  ["m3", "isMatrix3", () => new Matrix3()],
  ["m4", "isMatrix4", () => new Matrix4()],
];

/** Written by itself, a material brings its pictures along. In a scene they go into the stock. */
export function writeMaterial(material: Material, meta?: Meta): Plain {
  const stock = isAlone(meta) ? openStock() : meta;
  const mine = material as unknown as Plain;
  const json: Plain = { metadata: about("Material"), uuid: material.uuid, type: material.type };
  const write = (name: string): void => {
    const value = mine[name];
    if (value !== undefined) json[name] = value?.toArray?.() ?? value;
  };
  for (const name of PLAIN) if (name in mine) write(name);
  for (const name of COLORS) if (mine[name]?.isColor) json[name] = mine[name].getHex();
  for (const [name, more] of Object.entries(MAPS)) {
    if (!mine[name]?.isTexture) continue;
    json[name] = mine[name].toJSON(stock).uuid;
    for (const other of more) if (other in mine) write(other);
  }
  if ("envMapRotation" in mine) write("envMapRotation");
  // Only this engine keeps it.
  if (material.precision) json.precision = material.precision;
  if (material.clippingPlanes?.length) json.clippingPlanes = material.clippingPlanes.map((plane) => plane.toJSON());
  Object.assign(json, remembered(material.userData));
  if ("isShaderMaterial" in material) writeShader(material as ShaderMaterial, json, stock);
  return isAlone(meta) ? Object.assign(json, lists({ textures: stock.textures, images: stock.images })) : json;
}

function writeShader(material: ShaderMaterial, json: Plain, stock: Stock): void {
  const { glslVersion, uniforms, defines, vertexShader, fragmentShader, lights } = material;
  const { clipping = false, extensions = {} } = material as ShaderMaterial & { clipping?: boolean; extensions?: Record<string, boolean> };
  Object.assign(json, { glslVersion, vertexShader, fragmentShader, lights, clipping });
  json.uniforms = Object.fromEntries(Object.entries(uniforms).map(([name, { value }]) => [name, writeValue(value, stock)]));
  if (Object.keys(defines).length) json.defines = { ...defines };
  const used = Object.entries(extensions).filter(([, yes]) => yes === true);
  if (used.length) json.extensions = Object.fromEntries(used);
}
function writeValue(value: Plain | null | undefined, stock: Stock): Plain {
  if (value?.isTexture) return { type: "t", value: value.toJSON(stock).uuid };
  if (value?.isColor) return { type: "c", value: value.getHex() };
  const kind = value && KINDS.find(([, flag]) => value[flag]);
  if (kind) return { type: kind[0], value: value.toArray() };
  if (Array.isArray(value) && typeof value[0] === "object") return { value: value.map((one) => writeValue(one, stock)), type: "list" };
  if (ArrayBuffer.isView(value)) return { value: Array.from(value as unknown as number[]) };
  return { value };
}

/** Takes over what `writeMaterial` or three.js has written. `textures` has the pictures by their uuids. */
export function readMaterial(material: Material, json: Plain, textures: Record<string, Texture> = {}): void {
  const mine = material as unknown as Plain;
  if (json.uuid !== undefined) mine.uuid = json.uuid;
  const read = (name: string): void => {
    const value = json[name];
    if (value === undefined || !(name in mine)) return;
    const now = mine[name];
    if (now?.isVector2) now.fromArray(Array.isArray(value) ? value : [value, value]);
    else mine[name] = value;
  };
  for (const name of PLAIN) read(name);
  for (const name of COLORS) if (json[name] !== undefined) mine[name]?.setHex(json[name]);
  for (const [name, more] of Object.entries(MAPS)) {
    if (json[name] !== undefined && name in mine) mine[name] = textures[json[name]] ?? null;
    more.forEach(read);
  }
  if (json.envMapRotation) mine.envMapRotation?.fromArray(json.envMapRotation);
  // Files that are older say it in other words, and JSON has none for what never ends.
  if (typeof json.vertexColors === "number") mine.vertexColors = json.vertexColors > 0;
  if (json.attenuationDistance === null && "attenuationDistance" in mine) mine.attenuationDistance = Infinity;
  if (json.iridescenceThicknessRange && "iridescence" in mine)
    [mine.iridescenceThicknessMinimum, mine.iridescenceThicknessMaximum] = json.iridescenceThicknessRange;
  if (json.precision) material.precision = json.precision;
  if (json.clippingPlanes) material.clippingPlanes = json.clippingPlanes.map((plane: Plain) => new Plane().fromJSON(plane as ReturnType<Plane["toJSON"]>));
  if (json.userData) material.userData = structuredClone(json.userData);
  if ("isShaderMaterial" in material) readShader(material as ShaderMaterial, json, textures);
}

function readShader(material: ShaderMaterial, json: Plain, textures: Record<string, Texture>): void {
  const mine = material as unknown as Plain;
  for (const [name, uniform] of Object.entries((json.uniforms ?? {}) as Record<string, Plain>))
    material.uniforms[name] = { value: readValue(uniform, textures) };
  if (json.defines) material.defines = { ...json.defines };
  for (const name of ["vertexShader", "fragmentShader", "glslVersion", "lights", "clipping"])
    if (json[name] !== undefined && (name in mine || json[name])) mine[name] = json[name];
  if (json.extensions) mine.extensions = { ...mine.extensions, ...json.extensions };
}
function readValue({ type, value }: Plain, textures: Record<string, Texture>): IUniform["value"] {
  if (type === "t") return textures[value] ?? null;
  if (type === "c") return new Color().setHex(value);
  if (type === "list") return value.map((one: Plain) => readValue(one, textures));
  const kind = KINDS.find(([letters]) => letters === type);
  return kind ? kind[2]().fromArray(value) : value;
}

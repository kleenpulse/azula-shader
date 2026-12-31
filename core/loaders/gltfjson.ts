// What stands in a glTF file, as far as it is read here (https://registry.khronos.org/glTF/specs/2.0/glTF-2.0.html).
// Everything lies in lists, and things name each other by their place in those lists.

interface Thing {
  name?: string;
  /** Whatever the maker of the file wanted to say. It ends up in `userData`. */
  extras?: unknown;
}

export interface GLTFAsset {
  version: string;
  minVersion?: string;
  generator?: string;
  copyright?: string;
  extras?: unknown;
}

interface SceneJson extends Thing {
  nodes?: number[];
  extensions?: Record<string, unknown>;
}

interface NodeJson extends Thing {
  children?: number[];
  mesh?: number;
  skin?: number;
  /** How much of each morph target. This goes before what the mesh says. */
  weights?: number[];
  camera?: number;
  matrix?: number[];
  translation?: number[];
  rotation?: number[];
  scale?: number[];
  extensions?: { KHR_lights_punctual?: { light: number }; EXT_mesh_gpu_instancing?: { attributes?: Record<string, number> } } & Record<string, unknown>;
}

export interface MeshJson extends Thing {
  primitives: PrimitiveJson[];
  weights?: number[];
  extensions?: Record<string, unknown>;
}

/** Where a mesh lies that is packed with Draco, and the number that each attribute has in there. */
export interface DracoJson {
  bufferView: number;
  attributes: Record<string, number>;
}

export interface PrimitiveJson extends Thing {
  attributes: Record<string, number>;
  indices?: number;
  material?: number;
  mode?: number;
  /** How far each attribute moves for each of the other shapes that the points can take on. */
  targets?: Record<string, number>[];
  extensions?: { KHR_draco_mesh_compression?: DracoJson } & Record<string, unknown>;
}

interface SkinJson extends Thing {
  /** The nodes that are bones, in the order in which the points name them. */
  joints: number[];
  inverseBindMatrices?: number;
}

interface AnimationJson extends Thing {
  /** Which curve moves what. */
  channels: { sampler: number; target: { node?: number; path: string } }[];
  /** The curves: at which times, which values, and what is in between. */
  samplers: { input: number; output: number; interpolation?: string }[];
}

export interface CameraJson extends Thing {
  type: string;
  perspective?: { yfov: number; aspectRatio?: number; znear: number; zfar?: number };
  orthographic?: { xmag: number; ymag: number; znear: number; zfar: number };
}

export interface LightJson extends Thing {
  type: string;
  color?: [number, number, number];
  intensity?: number;
  range?: number;
  spot?: { innerConeAngle?: number; outerConeAngle?: number };
}

export interface AccessorJson extends Thing {
  type: "SCALAR" | "VEC2" | "VEC3" | "VEC4" | "MAT2" | "MAT3" | "MAT4";
  componentType: number;
  count: number;
  bufferView?: number;
  byteOffset?: number;
  normalized?: boolean;
  min?: number[];
  max?: number[];
  sparse?: {
    count: number;
    indices: { bufferView: number; byteOffset?: number; componentType: number };
    values: { bufferView: number; byteOffset?: number };
  };
}

/** Points or triangles that have been packed small. */
interface PackedJson {
  buffer: number;
  byteOffset?: number;
  byteLength: number;
  byteStride: number;
  count: number;
  mode: string;
  filter?: string;
}

interface ViewJson extends Thing {
  buffer: number;
  byteOffset?: number;
  byteLength: number;
  byteStride?: number;
  extensions?: { EXT_meshopt_compression?: PackedJson; KHR_meshopt_compression?: PackedJson };
}

interface ImageJson extends Thing {
  uri?: string;
  bufferView?: number;
  mimeType?: string;
}

export interface TextureJson extends Thing {
  source?: number;
  sampler?: number;
  /** The same picture in another form. */
  extensions?: { KHR_texture_basisu?: { source: number }; EXT_texture_webp?: { source: number }; EXT_texture_avif?: { source: number } };
}

interface SamplerJson extends Thing {
  magFilter?: number;
  minFilter?: number;
  wrapS?: number;
  wrapT?: number;
}

/** A texture as a material names it. */
export interface MapJson {
  index: number;
  texCoord?: number;
  extensions?: { KHR_texture_transform?: { offset?: number[]; rotation?: number; scale?: number[]; texCoord?: number } };
}

export interface MaterialJson extends Thing {
  pbrMetallicRoughness?: {
    baseColorFactor?: [number, number, number, number];
    baseColorTexture?: MapJson;
    metallicFactor?: number;
    roughnessFactor?: number;
    metallicRoughnessTexture?: MapJson;
  };
  normalTexture?: MapJson & { scale?: number };
  occlusionTexture?: MapJson & { strength?: number };
  emissiveFactor?: [number, number, number];
  emissiveTexture?: MapJson;
  alphaMode?: string;
  alphaCutoff?: number;
  doubleSided?: boolean;
  /** What is in them stands in gltfextras.ts. */
  extensions?: Record<string, Record<string, unknown>>;
}

export interface Json {
  asset?: GLTFAsset;
  extensionsUsed?: string[];
  extensionsRequired?: string[];
  scene?: number;
  scenes?: SceneJson[];
  nodes?: NodeJson[];
  meshes?: MeshJson[];
  cameras?: CameraJson[];
  accessors?: AccessorJson[];
  bufferViews?: ViewJson[];
  buffers?: { uri?: string; byteLength: number }[];
  materials?: MaterialJson[];
  textures?: TextureJson[];
  images?: ImageJson[];
  samplers?: SamplerJson[];
  skins?: SkinJson[];
  animations?: AnimationJson[];
  extensions?: { KHR_lights_punctual?: { lights?: LightJson[] } };
}

/** The extensions that are read here. */
const KNOWN = new Set([
  "EXT_materials_bump",
  "EXT_mesh_gpu_instancing",
  "EXT_meshopt_compression",
  "EXT_texture_avif",
  "EXT_texture_webp",
  "KHR_draco_mesh_compression",
  "KHR_lights_punctual",
  "KHR_materials_anisotropy",
  "KHR_materials_clearcoat",
  "KHR_materials_diffuse_roughness",
  "KHR_materials_dispersion",
  "KHR_materials_emissive_strength",
  "KHR_materials_ior",
  "KHR_materials_iridescence",
  "KHR_materials_sheen",
  "KHR_materials_specular",
  "KHR_materials_transmission",
  "KHR_materials_unlit",
  "KHR_materials_volume",
  "KHR_mesh_quantization",
  "KHR_meshopt_compression",
  "KHR_texture_basisu",
  "KHR_texture_transform",
]);
const foreign = (names: string[] = []) => names.filter((name) => !KNOWN.has(name));

/** The first four bytes of a .glb file, "glTF", and what the parts of it are called: "JSON" and "BIN". */
const GLTF = 0x46546c67;
const JSON_PART = 0x4e4f534a;
const BIN_PART = 0x004e4942;

/** Takes a .glb file apart. A .gltf file is all text, and its numbers lie in files of their own. */
function unpack(file: ArrayBuffer): { text: string; body?: Uint8Array<ArrayBuffer> } {
  const decoder = new TextDecoder();
  const view = new DataView(file);
  if (file.byteLength < 12 || view.getUint32(0, true) !== GLTF) return { text: decoder.decode(file) };
  if (view.getUint32(4, true) !== 2) throw new Error("this file is not of version 2 of glTF, and no other is read here.");
  let text = "";
  let body: Uint8Array<ArrayBuffer> | undefined;
  for (let at = 12, end = Math.min(view.getUint32(8, true), file.byteLength); at < end;) {
    const part = new Uint8Array(file, at + 8, view.getUint32(at, true));
    const kind = view.getUint32(at + 4, true);
    if (kind === JSON_PART) text = decoder.decode(part);
    else if (kind === BIN_PART) body = part;
    at += 8 + part.length;
  }
  return { text, body };
}

/** What a file says, the numbers that came with it, and what in it will not be read. */
export function unwrap(file: ArrayBuffer | string): { json: Json; body?: Uint8Array<ArrayBuffer>; skipped: Set<string> } {
  const { text, body } = typeof file === "string" ? { text: file } : unpack(file);
  const json: Json = JSON.parse(text);
  if (!(parseFloat(json.asset?.version ?? "") >= 2)) throw new Error("this file is not of version 2 of glTF, and no other is read here.");
  const needed = foreign(json.extensionsRequired);
  if (needed.length) throw new Error(`this glTF file cannot be shown without ${needed.join(" and ")}, which is not read here.`);
  return { json, body, skipped: new Set(foreign(json.extensionsUsed)) };
}

/** An entry of one of the lists. */
export function pick<T>(list: T[] | undefined, index: number, what: string): T {
  const found = list?.[index];
  if (!found) throw new Error(`this glTF file names ${what} ${index}, but has none.`);
  return found;
}

/** Keeps what the maker of a file added to a thing: words of their own, and extensions that are not read here. */
export function note(on: { userData: Record<string, unknown> }, { extras, extensions }: { extras?: unknown; extensions?: object }): void {
  if (typeof extras === "object") Object.assign(on.userData, extras);
  for (const [name, value] of Object.entries(extensions ?? {})) {
    if (!KNOWN.has(name)) on.userData.gltfExtensions = { ...(on.userData.gltfExtensions as object), [name]: value };
  }
}

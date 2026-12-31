// Meshes that are packed with Draco, and pictures in KTX2 files. What unpacks them is large, and few pages need it, so it does not come with
// the engine. Whoever has such files brings it along.
import { LinearSRGBColorSpace, type PixelFormat, type TextureDataType } from "../constants.ts";
import { BufferAttribute, InterleavedBuffer, InterleavedBufferAttribute, type TypedArray } from "../geometry/attribute.ts";
import { CompressedTexture } from "../textures/compressed.ts";
import { Texture, type MipLevel } from "../textures/texture.ts";
import { KINDS, type Attribute } from "./gltfdata.ts";
import type { AccessorJson, Json, PrimitiveJson } from "./gltfjson.ts";
import type { OnErrorCallback } from "./read.ts";

const DRACO = "KHR_draco_mesh_compression";
const BASIS = "KHR_texture_basisu";

/** The numbers of an attribute: `itemSize` of them for each point, one point after the other, or with `data` one every `stride` numbers. */
interface Numbers {
  array: TypedArray;
  itemSize: number;
  data?: { stride: number };
  offset?: number;
}
/** What has come out of a packed mesh. A `BufferGeometry` is one. */
interface UnpackedMesh {
  /** The three corners of every triangle. */
  index: { array: TypedArray } | null;
  attributes: Record<string, Numbers>;
}

/** Unpacks meshes that are packed with Draco. The `DRACOLoader` of three.js does, just as it is. */
export interface DracoReader {
  /** Called as soon as it is known that there will be something to unpack. */
  preload?(): unknown;
  /**
   * Unpacks one mesh. The bytes are for this call alone, so they can be handed on to a worker. `ids` has the attributes that are wanted, each
   * with its number in the packed mesh, and `arrays` says what they shall become, such as "Float32Array". It has to be there: only the types
   * that others have written for three.js forget it, and theirs shall fit as well.
   */
  decodeDracoFile?(
    file: ArrayBuffer,
    onLoad: (mesh: UnpackedMesh) => void,
    ids: Record<string, number>,
    arrays: Record<string, string>,
    colorSpace: string,
    onError: OnErrorCallback,
  ): unknown;
}

/** What has come out of a KTX2 file: a picture in all its sizes, as the graphics card takes it. A `CompressedTexture` is one. */
interface UnpackedPicture {
  image: { width: number; height: number };
  mipmaps: Texture["mipmaps"];
  format: PixelFormat;
  type: TextureDataType;
}

/** Reads pictures in KTX2 files. The `KTX2Loader` of three.js does, just as it is, after its `detectSupport`. */
export interface KTX2Reader {
  load(url: string, onLoad: (picture: UnpackedPicture) => void, onProgress: undefined, onError: OnErrorCallback): unknown;
  /** The same for a file that is here already. Without this, such a file gets an address for as long as it is read. */
  parse?(file: ArrayBuffer, onLoad: (picture: UnpackedPicture) => void, onError: OnErrorCallback): unknown;
}

/** What somebody has brought along for files of these two kinds. */
export interface Brought {
  draco: DracoReader | null;
  ktx2: KTX2Reader | null;
}

/** Looks whether everything is there that a file cannot do without, and has it get ready. */
export function prepare({ extensionsUsed = [], extensionsRequired = [], meshes = [], accessors = [] }: Json, { draco, ktx2 }: Brought): void {
  const lacks = (name: string, loader: string) =>
    new Error(`this glTF file cannot be shown without ${name}: hand the loader a ${loader} with set${loader} before you load it.`);
  if (extensionsUsed.includes(DRACO)) draco?.preload?.();
  // Some files do not say that they need it, and yet have nothing beside a packed mesh.
  const bare = ({ attributes, extensions }: PrimitiveJson) => extensions?.[DRACO] && accessors[attributes.POSITION!]?.bufferView === undefined;
  if (!draco && (extensionsRequired.includes(DRACO) || meshes.some(({ primitives }) => primitives.some(bare)))) throw lacks(DRACO, "DRACOLoader");
  if (!ktx2 && extensionsRequired.includes(BASIS)) throw lacks(BASIS, "KTX2Loader");
}

/** Waits for somebody who calls back. Some call back only when all went well, and otherwise break the promise that they have given. */
const answer = <T>(ask: (done: (found: T) => void, fail: OnErrorCallback) => unknown) =>
  new Promise<T>((done, fail) => void Promise.resolve(ask(done, fail)).catch(fail));

/** What went wrong, in an `Error` or in what a worker sends instead of one. */
const reasonOf = (why: unknown) => (why as Error | null)?.message ?? (why as { error?: string } | null)?.error ?? String(why);

/** It may be an attribute of another engine, so only its numbers are taken. */
const own = ({ array, itemSize, data, offset = 0 }: Numbers, normalized?: boolean): Attribute =>
  data
    ? new InterleavedBufferAttribute(new InterleavedBuffer(array, data.stride), itemSize, offset, normalized)
    : new BufferAttribute(array, itemSize, normalized);

/** An attribute that is wanted from a packed mesh: its name here, its number in there, and what the file says about it. */
export interface Wanted {
  name: string;
  id: number;
  accessor: AccessorJson;
}

export async function unpackMesh(
  reader: DracoReader,
  file: ArrayBuffer,
  wanted: Wanted[],
): Promise<{ index: BufferAttribute | null; attributes: Record<string, Attribute> }> {
  const ids = Object.fromEntries(wanted.map(({ name, id }) => [name, id]));
  const arrays = Object.fromEntries(wanted.map(({ name, accessor }) => [name, KINDS[accessor.componentType]?.name ?? "Float32Array"]));
  const { index, attributes } = await answer<UnpackedMesh>((done, fail) =>
    // Another primitive may lie in the same bytes, and these are gone once a worker has them.
    reader.decodeDracoFile!(file.slice(0), done, ids, arrays, LinearSRGBColorSpace, fail),
  ).catch((why) => {
    throw new Error(`a mesh in this glTF file cannot be unpacked. ${reasonOf(why)}`, { cause: why });
  });
  const found = wanted.filter(({ name }) => attributes[name]).map(({ name, accessor }) => [name, own(attributes[name]!, accessor.normalized)]);
  return { index: index && new BufferAttribute(index.array, 1), attributes: Object.fromEntries(found) };
}

/** Reads a picture that is at an address, or one that is here already. */
export async function readKTX2(reader: KTX2Reader, file: string | ArrayBuffer): Promise<Texture> {
  let lent = "";
  const found = await answer<UnpackedPicture>((done, fail) => {
    if (typeof file === "string") return reader.load(file, done, undefined, fail);
    // Here, too, the bytes are gone once a worker has them, and a second picture may lie in the same ones.
    if (reader.parse) return reader.parse(file.slice(0), done, fail);
    lent = URL.createObjectURL(new Blob([file], { type: "image/ktx2" }));
    return reader.load(lent, done, undefined, fail);
  }).finally(() => {
    if (lent) URL.revokeObjectURL(lent);
  });
  // Like the numbers of a mesh, it may be of another engine.
  const { mipmaps, image, format, type } = found;
  return found instanceof Texture ? found : new CompressedTexture(mipmaps as MipLevel[], image.width, image.height, format, type);
}

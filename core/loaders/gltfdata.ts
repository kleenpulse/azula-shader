import { BufferAttribute, InterleavedBuffer, InterleavedBufferAttribute, type TypedArray } from "../geometry/attribute.ts";
import type { Texture } from "../textures/texture.ts";
import { pick, type Json } from "./gltfjson.ts";
import type { Brought } from "./gltfpacked.ts";
import type { MeshoptCoding } from "./meshopt.ts";

/** Makes something once for each key and hands out the same thing after that. The key is the first argument if nothing else is said. */
export function once<A extends unknown[], T>(make: (...args: A) => T, key: (...args: A) => unknown = (...args) => args[0]): (...args: A) => T {
  const made = new Map<unknown, T>();
  return (...args) => {
    const k = key(...args);
    if (!made.has(k)) made.set(k, make(...args));
    return made.get(k)!;
  };
}

interface Kind {
  readonly name: string;
  new (length: number): TypedArray;
  new (from: ArrayBuffer, offset?: number, length?: number): TypedArray;
  BYTES_PER_ELEMENT: number;
}
export const KINDS: Record<number, Kind> = { 5120: Int8Array, 5121: Uint8Array, 5122: Int16Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array };
const SIZES = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT2: 4, MAT3: 9, MAT4: 16 };

export type Attribute = BufferAttribute | InterleavedBufferAttribute;

/** All that does not lie in the glTF file itself: the other files that it names, and what unpacks its parts. */
export interface Outside extends Brought {
  bytes(name: string): Promise<ArrayBuffer>;
  /** A picture as it is in its file, or the texture that another loader has made of it. */
  picture(name: string): Promise<Blob | Texture>;
  /** Where such a file is, for somebody who fetches it without help. */
  address(name: string): string;
  meshopt: MeshoptCoding;
}

/** The numbers of a file, fetched and unpacked when they are asked for. */
export interface Data {
  /** A stretch of bytes, in memory of its own. */
  view(index: number): Promise<ArrayBuffer>;
  /** The same with a meaning: so many points, so many numbers each. */
  accessor(index: number): Promise<Attribute>;
}

export function createData(json: Json, body: Uint8Array<ArrayBuffer> | undefined, outside: Outside): Data {
  const buffer = once(async (index: number): Promise<Uint8Array<ArrayBuffer>> => {
    const { uri } = pick(json.buffers, index, "buffer");
    if (uri !== undefined) return new Uint8Array(await outside.bytes(uri));
    if (index > 0 || !body) throw new Error(`this glTF file does not say where buffer ${index} is.`);
    return body;
  });

  const view = once(async (index: number): Promise<ArrayBuffer> => {
    const def = pick(json.bufferViews, index, "bufferView");
    const packed = def.extensions?.EXT_meshopt_compression ?? def.extensions?.KHR_meshopt_compression;
    const { byteOffset = 0, byteLength, byteStride = 1 } = packed ?? def;
    const bytes = (await buffer((packed ?? def).buffer)).subarray(byteOffset, byteOffset + byteLength);
    if (packed) {
      const out = new Uint8Array(packed.count * byteStride);
      await outside.meshopt.ready;
      outside.meshopt.decodeGltfBuffer(out, packed.count, byteStride, bytes, packed.mode, packed.filter);
      return out.buffer;
    }
    // Where attributes take turns, the last point may go without the gap behind it. It gets one, so that all points are alike.
    const out = new Uint8Array(Math.ceil(byteLength / byteStride) * byteStride);
    out.set(bytes);
    return out.buffer;
  });

  /** Attributes that take turns, point by point. Those of the same points share what goes to the graphics card. */
  const woven = once(
    (bytes: ArrayBuffer, _view: number, kind: number, stride: number, first: number, count: number) => {
      const Kind = KINDS[kind]!;
      const numbers = stride / Kind.BYTES_PER_ELEMENT;
      return new InterleavedBuffer(new Kind(bytes, first * stride, count * numbers), numbers);
    },
    (_bytes, ...rest) => rest.join(),
  );

  const accessor = once(async (index: number): Promise<Attribute> => {
    const { type, componentType, count, bufferView, byteOffset = 0, normalized, sparse } = pick(json.accessors, index, "accessor");
    const Kind = KINDS[componentType];
    const size = SIZES[type];
    if (!Kind || !size) throw new Error(`this glTF file has numbers that do not exist: ${type} of ${componentType}.`);
    const bytes = Kind.BYTES_PER_ELEMENT;
    let out: Attribute;
    if (bufferView === undefined) out = new BufferAttribute(new Kind(count * size), size, normalized);
    else {
      const from = await view(bufferView);
      const stride = json.bufferViews![bufferView]!.byteStride ?? 0;
      if (!stride || stride === size * bytes) out = new BufferAttribute(new Kind(from, byteOffset, count * size), size, normalized);
      else {
        const first = Math.floor(byteOffset / stride);
        out = new InterleavedBufferAttribute(woven(from, bufferView, componentType, stride, first, count), size, (byteOffset % stride) / bytes, normalized);
      }
    }
    if (!sparse) return out;

    // Only some of the points are told, and take the place of those that are there. Others may use those, so they are copied first.
    const [places, values] = await Promise.all([view(sparse.indices.bufferView), view(sparse.values.bufferView)]);
    const points = new KINDS[sparse.indices.componentType]!(places, sparse.indices.byteOffset, sparse.count);
    const numbers = new Kind(values, sparse.values.byteOffset, sparse.count * size);
    const own = out.clone();
    points.forEach((point, i) => own.array.set(numbers.subarray(i * size, (i + 1) * size), point * size));
    return own;
  });

  return { view, accessor };
}

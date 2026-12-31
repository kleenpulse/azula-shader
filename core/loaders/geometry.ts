import {
  BufferAttribute,
  InstancedBufferAttribute,
  InstancedInterleavedBuffer,
  InterleavedBuffer,
  InterleavedBufferAttribute,
  type TypedArray,
} from "../geometry/attribute.ts";
import { BufferGeometry, InstancedBufferGeometry } from "../geometry/geometry.ts";
import { fromHalfFloat } from "../math/datautils.ts";
import { Sphere } from "../math/sphere.ts";
import { NAME } from "../name.ts";
import type { Plain } from "../stock.ts";
import { Loader, type OnErrorCallback, type OnProgressCallback } from "./loader.ts";
import { readJSON } from "./readjson.ts";

const Halves = (globalThis as { Float16Array?: Float32ArrayConstructor }).Float16Array;
// prettier-ignore
const ARRAYS = {
  Int8Array, Uint8Array, Uint8ClampedArray, Int16Array, Uint16Array, Int32Array, Uint32Array, Float32Array, Float64Array, Float16Array: Halves ?? Float32Array,
};

/** Makes an array of the kind that a file names. A browser that has none for fractions of 16 bits gets the same numbers with 32. */
export function arrayFrom(type: string, numbers: ArrayLike<number> | ArrayBuffer, length?: number): TypedArray {
  const Kind = ARRAYS[type as keyof typeof ARRAYS] as (new (from: ArrayLike<number> | ArrayBuffer, at?: number, length?: number) => TypedArray) | undefined;
  if (!Kind) throw new Error(`${NAME}: there is no array called "${type}".`);
  if (type === "Float16Array" && !Halves && numbers instanceof ArrayBuffer) return Float32Array.from(new Uint16Array(numbers, 0, length), fromHalfFloat);
  return length === undefined ? new Kind(numbers) : new Kind(numbers, 0, length);
}

/** Makes an attribute from what its `toJSON` has written. `buffers` has the interleaved ones by their uuids. */
export function attributeFrom(json: Plain, buffers: Record<string, InterleavedBuffer> = {}): BufferAttribute | InterleavedBufferAttribute {
  const { itemSize, normalized } = json;
  if (json.isInterleavedBufferAttribute) {
    const attribute = new InterleavedBufferAttribute(buffers[json.data]!, itemSize, json.offset, normalized);
    attribute.name = json.name ?? "";
    return attribute;
  }
  const array = arrayFrom(json.type, json.array);
  const attribute = json.isInstancedBufferAttribute
    ? new InstancedBufferAttribute(array, itemSize, normalized, json.meshPerAttribute)
    : new BufferAttribute(array, itemSize, normalized);
  attribute.name = json.name ?? "";
  if (json.usage !== undefined) attribute.usage = json.usage;
  if (json.gpuType !== undefined) attribute.gpuType = json.gpuType;
  return attribute;
}

function buffersFrom({ interleavedBuffers = {}, arrayBuffers = {} }: Plain): Record<string, InterleavedBuffer> {
  // Two of them may look at the same numbers.
  const arrays = new Map<string, TypedArray>();
  const made = Object.values(interleavedBuffers as Record<string, Plain>).map((json) => {
    const { uuid, buffer: key, type, stride, usage, length } = json;
    if (!arrays.has(key)) arrays.set(key, arrayFrom(type, new Uint32Array(arrayBuffers[key]).buffer, length));
    const array = arrays.get(key)!;
    const buffer = json.isInstancedInterleavedBuffer
      ? new InstancedInterleavedBuffer(array, stride, json.meshPerAttribute)
      : new InterleavedBuffer(array, stride);
    buffer.uuid = uuid;
    if (usage !== undefined) buffer.usage = usage;
    return [uuid, buffer] as const;
  });
  return Object.fromEntries(made);
}

/** Reads geometries that are written point by point. Those that only say what they were made with are read by an `ObjectLoader`. */
export class BufferGeometryLoader extends Loader<BufferGeometry> {
  load(url: string, onLoad?: (geometry: BufferGeometry) => void, onProgress?: OnProgressCallback, onError?: OnErrorCallback): void {
    readJSON(this, url, (json: Plain) => this.parse(json), onLoad, onProgress, onError);
  }

  parse(json: Plain): BufferGeometry {
    const { data } = json;
    if (!data?.attributes) throw new Error(`${NAME}: this is no geometry that is written point by point.`);
    const geometry = json.isInstancedBufferGeometry ? new InstancedBufferGeometry() : new BufferGeometry();
    // JSON has no word for what never ends.
    if (geometry instanceof InstancedBufferGeometry) geometry.instanceCount = json.instanceCount ?? Infinity;
    const buffers = buffersFrom(data);
    if (data.index) geometry.setIndex(new BufferAttribute(arrayFrom(data.index.type, data.index.array), 1));
    for (const [name, attribute] of Object.entries(data.attributes as Record<string, Plain>)) geometry.setAttribute(name, attributeFrom(attribute, buffers));
    for (const [name, shapes] of Object.entries((data.morphAttributes ?? {}) as Record<string, Plain[]>))
      geometry.morphAttributes[name] = shapes.map((shape) => attributeFrom(shape, buffers));
    geometry.morphTargetsRelative = Boolean(data.morphTargetsRelative);
    // The other two are what they were called in older files.
    for (const { start, count, materialIndex } of data.groups ?? data.drawcalls ?? data.offsets ?? [])
      geometry.addGroup(start, count ?? Infinity, materialIndex);
    limit(geometry, data);
    return remember(geometry, json);
  }
}

/** How much of it is drawn and how far it reaches, if a file says so. JSON has no word for what never ends. */
export function limit<T extends BufferGeometry>(geometry: T, { drawRange, boundingSphere }: Plain): T {
  if (drawRange) geometry.setDrawRange(drawRange.start, drawRange.count ?? Infinity);
  if (!boundingSphere) return geometry;
  geometry.boundingSphere = new Sphere().fromJSON(boundingSphere);
  if ((boundingSphere.radius ?? Number.MAX_VALUE) >= Number.MAX_VALUE) geometry.boundingSphere.radius = Infinity;
  return geometry;
}

/** Gives something back its name and what somebody wanted to remember about it. */
export function remember<T extends { uuid: string; name: string; userData: Record<string, unknown> }>(thing: T, { uuid, name, userData }: Plain): T {
  if (uuid !== undefined) thing.uuid = uuid;
  if (name !== undefined) thing.name = name;
  if (userData !== undefined) thing.userData = structuredClone(userData);
  return thing;
}

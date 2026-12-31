import { about, once, remembered, type Plain, type Stock } from "../stock.ts";
import type { BufferAttribute, InterleavedBuffer, InterleavedBufferAttribute, TypedArray } from "./attribute.ts";
import type { BufferGeometry, GeometryGroup } from "./geometry.ts";
import type { Shape } from "./path.ts";

type AnyAttribute = BufferAttribute | InterleavedBufferAttribute;

/**
 * Given the `data` of a geometry, an interleaved attribute only says where in its buffer it is, and leaves the buffer there. Without
 * it, it is written as an attribute with an array of its own.
 */
export function writeAttribute(attribute: AnyAttribute, data?: Plain): Plain {
  const { itemSize, normalized, name } = attribute;
  if ("data" in attribute) {
    if (!data) return writeAttribute(attribute.clone());
    const { uuid } = attribute.data;
    data.interleavedBuffers ??= {};
    data.interleavedBuffers[uuid] ??= writeBuffer(attribute.data, data);
    return { isInterleavedBufferAttribute: true, itemSize, data: uuid, offset: attribute.offset, normalized };
  }
  const { array, usage, gpuType } = attribute;
  const json: Plain = { itemSize, type: array.constructor.name, array: Array.from(array), normalized, name, usage, gpuType };
  if ("meshPerAttribute" in attribute) Object.assign(json, { meshPerAttribute: attribute.meshPerAttribute, isInstancedBufferAttribute: true });
  return json;
}

const names = new WeakMap<TypedArray, string>();

export function writeBuffer(buffer: InterleavedBuffer, data: Plain): Plain {
  const { uuid, array, stride, usage } = buffer;
  let key = names.get(array);
  if (!key) names.set(array, (key = uuid));
  data.arrayBuffers ??= {};
  // Four bytes at a time. What is missing at the end is filled up, and `length` says how long it was, which three.js cannot do.
  const bytes = new Uint8Array(Math.ceil(array.byteLength / 4) * 4);
  bytes.set(new Uint8Array(array.buffer, array.byteOffset, array.byteLength));
  data.arrayBuffers[key] ??= Array.from(new Uint32Array(bytes.buffer));
  const json: Plain = { uuid, buffer: key, type: array.constructor.name, stride, usage };
  if (bytes.length !== array.byteLength) json.length = array.length;
  if ("meshPerAttribute" in buffer) Object.assign(json, { isInstancedInterleavedBuffer: true, meshPerAttribute: buffer.meshPerAttribute });
  return json;
}

type Remade = (json: Plain, shapes: Record<string, Shape>) => BufferGeometry;
interface Made extends BufferGeometry {
  parameters?: Plain;
}
const listOf = (shapes: Shape | Shape[]): Shape[] => (Array.isArray(shapes) ? shapes : [shapes]);

/** What a geometry was made with, in the words of three.js: shapes by their uuids, and curves as data. */
function recipe({ type, parameters }: Made): Plain {
  const { shapes, path, options, vertices, indices, ...sizes } = parameters!;
  if (type === "PolyhedronGeometry") Object.assign(sizes, { vertices, indices });
  if (shapes) sizes.shapes = listOf(shapes).map(({ uuid }) => uuid);
  if (path) sizes.path = path.toJSON();
  if (options) sizes.options = { ...options, ...(options.extrudePath && { extrudePath: options.extrudePath.toJSON() }) };
  return sizes;
}
/** Curves that consist of others can be written by three.js, but not read. */
const isWinding = ({ path, options }: Plain): boolean => Boolean((path ?? options?.extrudePath)?.curves);

const alike = (a: ArrayLike<number>, b: ArrayLike<number>): boolean => {
  if (a.length !== b.length || a.constructor !== b.constructor) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i] && !(Number.isNaN(a[i]) && Number.isNaN(b[i]))) return false;
  return true;
};
/** One group of everything is the same as none. A single shape has none, and the same shape in a list has one. */
const partsOf = ({ groups, index, attributes }: BufferGeometry): GeometryGroup[] => {
  const [only] = groups;
  const isAll = groups.length === 1 && !only!.start && !only!.materialIndex && only!.count === (index ?? attributes.position)?.count;
  return isAll ? [] : groups;
};
/** Whether two of them have the same points in the same order. */
function isSame(a: BufferGeometry, b: BufferGeometry): boolean {
  const theirs = Object.entries(b.attributes);
  if (Object.values(a.morphAttributes).some(({ length }) => length > 0) || Object.keys(a.attributes).length !== theirs.length) return false;
  if (!a.index !== !b.index || (a.index && !alike(a.index.array, b.index!.array))) return false;
  if (JSON.stringify(partsOf(a)) !== JSON.stringify(partsOf(b))) return false;
  return theirs.every(([name, { array, itemSize, normalized }]) => {
    const mine = a.attributes[name];
    return mine && !("data" in mine) && mine.itemSize === itemSize && mine.normalized === normalized && alike(mine.array, array);
  });
}

/** How much of it is drawn and how far it reaches, as far as somebody has said so by hand. Three.js forgets both next to a short form. */
function limits({ drawRange, boundingSphere }: BufferGeometry, again?: BufferGeometry): Plain {
  const json: Plain = {};
  if (drawRange.start !== 0 || drawRange.count !== Infinity) json.drawRange = { ...drawRange };
  if (!boundingSphere) return json;
  again?.computeBoundingSphere();
  const { center, radius } = again?.boundingSphere ?? {};
  if (center && Math.abs(radius! - boundingSphere.radius) + center.distanceTo(boundingSphere.center) < 1e-6 * (1 + radius!)) return json;
  // For something that is to be drawn wherever it is, the ball is endless. JSON has no word for that, and three.js takes a null for 0.
  json.boundingSphere = { ...boundingSphere.toJSON(), radius: Math.min(boundingSphere.radius, Number.MAX_VALUE) };
  return json;
}

/**
 * The short form: only what it was made with. It will do if the same comes of it again, so whoever has moved a point by hand gets all of
 * them written, which three.js forgets. What only this engine can make is written point by point as well.
 */
function shortForm(geometry: Made): Plain | null {
  const { fromJSON } = geometry.constructor as { fromJSON?: Remade };
  const { parameters } = geometry;
  if (!parameters || !fromJSON || geometry.type === "RoundedBoxGeometry" || isWinding(parameters)) return null;
  try {
    const json = recipe(geometry);
    const shapes = Object.fromEntries((parameters.shapes ? listOf(parameters.shapes) : []).map((shape) => [shape.uuid, shape]));
    // As it will come out of the file, where functions and the like are gone.
    const again = fromJSON.call(geometry.constructor, JSON.parse(JSON.stringify(json)), shapes);
    return isSame(geometry, again) ? { type: again.type, ...json, ...limits(geometry, again) } : null;
  } catch {
    return null;
  }
}

function longForm(geometry: BufferGeometry): Plain {
  const { index, attributes, morphAttributes, morphTargetsRelative, groups } = geometry;
  const data: Plain = { attributes: {} };
  if (index) data.index = { type: index.array.constructor.name, array: Array.from(index.array) };
  for (const [name, attribute] of Object.entries(attributes)) data.attributes[name] = attribute.toJSON(data);
  const shapes = Object.entries(morphAttributes).filter(([, all]) => all.length > 0);
  if (shapes.length) {
    data.morphAttributes = Object.fromEntries(shapes.map(([name, all]) => [name, all.map((shape) => shape.toJSON(data))]));
    data.morphTargetsRelative = morphTargetsRelative;
  }
  if (groups.length) data.groups = groups.map((group) => ({ ...group }));
  return Object.assign(data, limits(geometry));
}

/** The shapes that it was made with go into the stock, where there is one. */
export function writeGeometry(geometry: BufferGeometry, stock?: Stock): Plain {
  const { uuid, name, userData } = geometry;
  const json: Plain = { metadata: about("BufferGeometry"), uuid, type: "BufferGeometry", name, ...remembered(userData) };
  if ("isInstancedBufferGeometry" in geometry) {
    const { instanceCount } = geometry as { instanceCount?: number };
    Object.assign(json, { type: "InstancedBufferGeometry", instanceCount, isInstancedBufferGeometry: true });
  }
  const short = shortForm(geometry);
  if (!short) return Object.assign(json, { data: longForm(geometry) });
  const { shapes } = (geometry as Made).parameters!;
  if (stock && shapes) for (const shape of listOf(shapes)) once(stock.shapes, shape, () => shape.toJSON());
  return Object.assign(json, short);
}

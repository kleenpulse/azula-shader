import { Vector3 } from "../math/vector3.ts";
import { NAME } from "../name.ts";
import { BufferAttribute, InterleavedBufferAttribute, Uint16BufferAttribute, Uint32BufferAttribute, type TypedArray } from "./attribute.ts";
import { gather } from "./gather.ts";
import { BufferGeometry } from "./geometry.ts";

type Attribute = BufferAttribute | InterleavedBufferAttribute;

/** One attribute after the other in a single one. They have to be of the same kind. */
export function mergeAttributes(attributes: Attribute[]): BufferAttribute {
  const parts = attributes.map((a) => (a instanceof InterleavedBufferAttribute ? a.clone() : a));
  const [first] = parts;
  if (!first) throw new Error(`${NAME}: there are no attributes to merge.`);
  const same = (key: "itemSize" | "normalized" | "gpuType") => parts.every((a) => a[key] === first[key]);
  if (!same("itemSize") || !same("normalized") || !same("gpuType") || parts.some((a) => a.array.constructor !== first.array.constructor))
    throw new Error(`${NAME}: only attributes with the same kind of array, itemSize, normalized and gpuType can be merged.`);

  const array = new (first.array.constructor as new (length: number) => TypedArray)(parts.reduce((sum, a) => sum + a.array.length, 0));
  let at = 0;
  for (const part of parts) {
    array.set(part.array, at);
    at += part.array.length;
  }
  const merged = new BufferAttribute(array, first.itemSize, first.normalized);
  merged.gpuType = first.gpuType;
  return merged;
}

/** Many geometries in one, which is drawn at one go. They need the same attributes, and all of them an index or none. */
export function mergeGeometries(geometries: BufferGeometry[], useGroups = false): BufferGeometry {
  const merged = new BufferGeometry();
  const [first] = geometries;
  if (!first) throw new Error(`${NAME}: there are no geometries to merge.`);
  const names = Object.keys(first.attributes);
  const index: number[] = [];
  let points = 0;
  let start = 0;
  geometries.forEach((geometry, i) => {
    const has = Object.keys(geometry.attributes);
    if (has.length !== names.length || !names.every((name) => geometry.hasAttribute(name)))
      throw new Error(`${NAME}: cannot merge geometry ${i} with the attributes ${has.join(", ")} into one with ${names.join(", ")}.`);
    if (!geometry.index !== !first.index) throw new Error(`${NAME}: cannot merge geometry ${i}. Either all of them have an index, or none.`);
    const count = geometry.getAttribute("position").count;
    if (geometry.index) for (let k = 0; k < geometry.index.count; k++) index.push(geometry.index.getX(k) + points);
    if (useGroups) merged.addGroup(start, geometry.index?.count ?? count, i);
    points += count;
    start += geometry.index?.count ?? count;
  });
  if (first.index) merged.setIndex(index);
  for (const name of names) merged.setAttribute(name, mergeAttributes(geometries.map((geometry) => geometry.getAttribute(name))));
  return merged;
}

/** Equal rows of `width` numbers get the same number, counted up from 0 in the order in which they turn up. */
function numberRows(rows: Float64Array, width: number): { numbers: Uint32Array; count: number } {
  const length = rows.length / width;
  const numbers = new Uint32Array(length);
  const firsts = new Uint32Array(length);
  // Every row has a place in the table that follows from its values, or the next free one after it. 0 is free, 1 is the number 0.
  let size = 1;
  while (size < length * 2) size *= 2;
  const table = new Uint32Array(size);
  let count = 0;
  const equal = (a: number, b: number) => {
    for (let k = 0; k < width; k++) if (rows[a * width + k] !== rows[b * width + k]) return false;
    return true;
  };
  for (let row = 0; row < length; row++) {
    let place = 0;
    for (let k = row * width; k < (row + 1) * width; k++) {
      place = Math.imul(place ^ rows[k]!, 0x9e3779b1);
      place ^= place >>> 15;
    }
    place &= size - 1;
    while (table[place] && !equal(firsts[table[place]! - 1]!, row)) place = (place + 1) & (size - 1);
    if (!table[place]) {
      firsts[count] = row;
      table[place] = ++count;
    }
    numbers[row] = table[place]! - 1;
  }
  return { numbers, count };
}

/** Points that differ by less than the tolerance in all of their attributes become one, and triangles share it by an index. */
export function mergeVertices(geometry: BufferGeometry, tolerance = 1e-4): BufferGeometry {
  const { index } = geometry;
  // Two points are only the same if they are so in every shape that they can take on.
  const attributes = [...Object.values(geometry.attributes), ...Object.values(geometry.morphAttributes).flat()];
  const count = attributes[0]?.count ?? 0;
  const width = attributes.reduce((sum, attribute) => sum + attribute.itemSize, 0);
  const step = Math.max(tolerance, Number.EPSILON);
  const scale = 10 ** Math.log10(1 / step);
  const half = step * 0.5 * scale;
  const rows = new Float64Array(count * width);
  let column = 0;
  for (const attribute of attributes)
    for (let k = 0; k < attribute.itemSize; k++, column++)
      for (let i = 0; i < count; i++) {
        const value = Math.trunc(attribute.getComponent(i, k) * scale + half);
        // What is not a number is equal to nothing, not even to itself. One half is like it, but like nothing else here.
        rows[i * width + column] = Number.isNaN(value) ? 0.5 : value;
      }

  // The points are counted again in the order in which the triangles use them.
  const { numbers, count: different } = numberRows(rows, width);
  const place = new Int32Array(different).fill(-1);
  const kept: number[] = [];
  const order = new Uint32Array(index?.count ?? count);
  for (let i = 0; i < order.length; i++) {
    const from = index ? index.getX(i) : i;
    const number = numbers[from]!;
    if (place[number] === -1) place[number] = kept.push(from) - 1;
    order[i] = place[number]!;
  }
  const merged = geometry.clone();
  for (const [name, attribute] of Object.entries(geometry.attributes)) merged.setAttribute(name, gather(attribute, kept));
  for (const [name, targets] of Object.entries(geometry.morphAttributes)) merged.morphAttributes[name] = targets.map((target) => gather(target, kept));
  return merged.setIndex(kept.length > 65535 ? new Uint32BufferAttribute(order, 1) : new Uint16BufferAttribute(order, 1));
}

/**
 * Smooth normals where two triangles meet at less than `creaseAngle`, and an edge where they meet at more. Every triangle gets
 * points of its own. A geometry without an index is changed itself.
 */
export function toCreasedNormals(geometry: BufferGeometry, creaseAngle = Math.PI / 3, tolerance = 1e-4): BufferGeometry {
  const out = geometry.index ? geometry.toNonIndexed() : geometry;
  const position = out.getAttribute("position");
  const { count } = position;
  const scale = (1 + 1e-10) / Math.max(tolerance, Number.EPSILON);
  const rows = new Float64Array(count * 3);
  for (let i = 0; i < count; i++) for (let k = 0; k < 3; k++) rows[i * 3 + k] = Math.trunc(position.getComponent(i, k) * scale);
  const { numbers, count: places } = numberRows(rows, 3);

  // The direction of every triangle.
  const faces = new Float64Array(count);
  const a = new Vector3();
  const b = new Vector3();
  const n = new Vector3();
  for (let i = 0; i < count; i += 3) {
    b.fromBufferAttribute(position, i + 1);
    a.fromBufferAttribute(position, i).sub(b);
    n.fromBufferAttribute(position, i + 2)
      .sub(b)
      .cross(a)
      .normalize()
      .toArray(faces, i);
  }

  // The triangles at each place, all in one list: those of place p are found from starts[p] to starts[p + 1]. While it is filled,
  // starts[p + 1] is where the next one of p goes.
  const starts = new Uint32Array(places + 2);
  const around = new Uint32Array(count);
  for (const place of numbers) starts[place + 2]!++;
  for (let p = 2; p < starts.length; p++) starts[p]! += starts[p - 1]!;
  numbers.forEach((place, i) => (around[starts[place + 1]!++] = i - (i % 3)));

  const crease = Math.cos(creaseAngle);
  const normals = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    const own = i - (i % 3);
    n.set(0, 0, 0);
    a.fromArray(faces, own);
    for (let k = starts[numbers[i]!]!; k < starts[numbers[i]! + 1]!; k++) if (a.dot(b.fromArray(faces, around[k]!)) > crease) n.add(b);
    n.normalize().toArray(normals, i * 3);
  }
  return out.setAttribute("normal", new BufferAttribute(normals, 3));
}

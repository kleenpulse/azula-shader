import { BufferAttribute, type TypedArray } from "../geometry/attribute.ts";
import { BufferGeometry } from "../geometry/geometry.ts";

/** Which part of the long arrays a shape has. So many points and corners are set aside for it, and so many of them it uses. */
export interface BatchedGeometryRange {
  vertexStart: number;
  vertexCount: number;
  reservedVertexCount: number;
  /** All three are −1 without an index. */
  indexStart: number;
  indexCount: number;
  reservedIndexCount: number;
  /** What is drawn: corners of the index if there is one, and points if not. */
  start: number;
  count: number;
}

/** One shape of a batch. Things that have it keep the geometry, which is a copy, so that the one it was made from can be used again. */
export interface Shape {
  range: BatchedGeometryRange;
  geometry: BufferGeometry;
  active: boolean;
}

/** All shapes of a `BatchedMesh` by their numbers, and where each of them would stand in arrays that have one after the other. */
export class Shapes {
  readonly list: Shape[] = [];
  nextVertex = 0;
  nextIndex = 0;
  /** The first one ever says which arrays all of them have. */
  first: BufferGeometry | null = null;
  private joined: BufferGeometry | null = null;

  constructor(
    public maxVertices: number,
    public maxIndices: number,
  ) {}

  of(id: number): Shape {
    const shape = this.list[id];
    if (!shape?.active) throw new Error(`The BatchedMesh has no geometry ${id}: it was never added, or it has been deleted.`);
    return shape;
  }

  add(source: BufferGeometry, points = -1, corners = -1): number {
    const geometry = this.take(source);
    const { index } = geometry;
    const range: BatchedGeometryRange = {
      vertexStart: this.nextVertex,
      vertexCount: 0,
      reservedVertexCount: points < 0 ? geometry.attributes.position!.count : points,
      indexStart: index ? this.nextIndex : -1,
      indexCount: -1,
      reservedIndexCount: !index ? -1 : corners < 0 ? index.count : corners,
      start: 0,
      count: 0,
    };
    const lastVertex = range.vertexStart + range.reservedVertexCount;
    const lastIndex = index ? range.indexStart + range.reservedIndexCount : 0;
    if (lastVertex > this.maxVertices || lastIndex > this.maxIndices)
      throw new Error("The BatchedMesh has no room left for this geometry. Make room with setGeometrySize, or with optimize if some have been deleted.");
    fit(range, geometry);
    const free = this.list.findIndex(({ active }) => !active);
    const id = free < 0 ? this.list.length : free;
    this.list[id] = { range, geometry, active: true };
    this.nextVertex = lastVertex;
    if (index) this.nextIndex = lastIndex;
    this.joined = null;
    return id;
  }
  /** Puts another one in the place of a shape. */
  put(id: number, source: BufferGeometry): BufferGeometry {
    const shape = this.of(id);
    const geometry = this.take(source);
    fit(shape.range, geometry);
    shape.geometry.dispose();
    this.joined = null;
    return (shape.geometry = geometry);
  }
  drop(id: number): void {
    const shape = this.of(id);
    shape.active = false;
    shape.geometry.dispose();
    this.joined = null;
  }

  /** A copy with the arrays that all of them have. */
  private take(source: BufferGeometry): BufferGeometry {
    const { first } = this;
    if (first && !source.index !== !first.index) throw new Error("Either all geometries of a BatchedMesh have an index, or none of them.");
    const copy = new BufferGeometry();
    for (const name of Object.keys((first ?? source).attributes)) {
      const attribute = source.attributes[name];
      const model = first?.attributes[name] ?? attribute;
      if (!attribute) throw new Error(`All geometries of a BatchedMesh need the same attributes as the first one, but this one has no "${name}".`);
      if (attribute.itemSize !== model!.itemSize || attribute.normalized !== model!.normalized)
        throw new Error(`The attribute "${name}" has another itemSize here, or another normalized, than in the first geometry of the BatchedMesh.`);
      copy.setAttribute(name, attribute.clone() as BufferAttribute);
    }
    if (source.index) copy.setIndex(source.index.clone());
    copy.boundingBox = source.boundingBox?.clone() ?? null;
    copy.boundingSphere = source.boundingSphere?.clone() ?? null;
    this.first ??= copy;
    return copy;
  }

  /** Closes the gaps that deleted ones have left. */
  optimize(): void {
    this.nextVertex = this.nextIndex = 0;
    for (const { range } of this.list.filter(({ active }) => active).sort((a, b) => a.range.vertexStart - b.range.vertexStart)) {
      range.vertexStart = this.nextVertex;
      this.nextVertex += range.reservedVertexCount;
      if (range.indexStart >= 0) {
        range.indexStart = this.nextIndex;
        this.nextIndex += range.reservedIndexCount;
      }
      range.start = range.indexStart < 0 ? range.vertexStart : range.indexStart;
    }
    this.joined = null;
  }
  resize(maxVertices: number, maxIndices: number): void {
    for (const { range, active } of this.list) {
      if (!active) continue;
      if (range.vertexStart + range.reservedVertexCount > maxVertices || (range.indexStart >= 0 && range.indexStart + range.reservedIndexCount > maxIndices))
        throw new Error("The BatchedMesh cannot be made so small: some of its geometries stand behind that.");
    }
    this.maxVertices = maxVertices;
    this.maxIndices = maxIndices;
    this.joined = null;
  }

  /** All of them in long arrays, one after the other. */
  get all(): BufferGeometry {
    if (this.joined) return this.joined;
    const all = (this.joined = new BufferGeometry());
    const there = this.list.filter(({ active }) => active);
    for (const [name, { array, itemSize, normalized }] of Object.entries(this.first?.attributes ?? {})) {
      const long = new BufferAttribute(new (array.constructor as new (length: number) => TypedArray)(this.maxVertices * itemSize), itemSize, normalized);
      for (const { range, geometry } of there) {
        const own = geometry.attributes[name]!;
        const at = range.vertexStart;
        if (own.array.constructor === array.constructor) long.array.set(own.array as never, at * itemSize);
        else for (let i = 0; i < own.count; i++) for (let c = 0; c < itemSize; c++) long.setComponent(at + i, c, own.getComponent(i, c));
      }
      all.setAttribute(name, long);
    }
    if (this.first?.index) {
      const long = this.maxVertices > 65535 ? new Uint32Array(this.maxIndices) : new Uint16Array(this.maxIndices);
      for (const { range, geometry } of there) {
        const { vertexStart, indexStart, reservedIndexCount } = range;
        // What is set aside and not used are triangles that nobody sees.
        long.fill(vertexStart, indexStart, indexStart + reservedIndexCount);
        for (let i = 0; i < geometry.index!.count; i++) long[indexStart + i] = vertexStart + geometry.index!.getX(i);
      }
      all.setIndex(new BufferAttribute(long, 1));
    }
    // It was never on the card itself.
    all.addEventListener("dispose", () => this.dispose());
    return all;
  }

  clone(): Shapes {
    const copy = new Shapes(this.maxVertices, this.maxIndices);
    copy.nextVertex = this.nextVertex;
    copy.nextIndex = this.nextIndex;
    // Each has its own, because one of the two may let go of them.
    for (const { range, geometry, active } of this.list) copy.list.push({ range: { ...range }, geometry: geometry.clone(), active });
    copy.first = this.first;
    return copy;
  }

  /** Lets go of what the card has of them. */
  dispose(): void {
    for (const { geometry } of this.list) geometry.dispose();
  }
}

/** Notes how much of its part a shape uses. */
function fit(range: BatchedGeometryRange, { attributes, index }: BufferGeometry): void {
  const points = attributes.position!.count;
  const corners = index ? index.count : -1;
  if (points > range.reservedVertexCount || corners > range.reservedIndexCount)
    throw new Error("This geometry is larger than what has been set aside for it in the BatchedMesh: see the last two arguments of addGeometry.");
  range.vertexCount = points;
  range.indexCount = corners;
  range.start = index ? range.indexStart : range.vertexStart;
  range.count = index ? corners : points;
}

import { FloatType } from "../constants.ts";
import { BufferAttribute, type InterleavedBufferAttribute, type TypedArray } from "../geometry/attribute.ts";
import { BufferGeometry } from "../geometry/geometry.ts";
import { familyOf, twins, type Family } from "../geometry/twins.ts";
import type { State } from "./state.ts";

type GL = WebGL2RenderingContext;
type Attribute = BufferAttribute | InterleavedBufferAttribute;
/** Hands an array on the card to whoever wires arrays to shaders. */
export type Adopt = (page: BufferGeometry, attribute: BufferAttribute, buffer: WebGLBuffer) => void;

/** A shape with more points or corners than this keeps its arrays to itself. With so many, one more call makes no difference. */
const POINTS = 1 << 16;
const CORNERS = 1 << 18;
/** There is room for so many points in one page, and for so many corners. */
const PAGE = 1 << 20;
const PAGE_CORNERS = 1 << 22;

/** Hands out stretches of a long list, and takes them back. */
export class Room {
  /** Everything from here on has never been handed out, or has come back. */
  end = 0;
  private readonly holes: { start: number; length: number }[] = [];

  constructor(private readonly most: number) {}

  /** Where so many places are free, one after the other, or -1. */
  take(length: number): number {
    const { holes } = this;
    const at = holes.findIndex((hole) => hole.length >= length);
    if (at >= 0) {
      const hole = holes[at]!;
      const { start } = hole;
      hole.start += length;
      hole.length -= length;
      if (hole.length === 0) holes.splice(at, 1);
      return start;
    }
    if (this.end + length > this.most) return -1;
    this.end += length;
    return this.end - length;
  }

  give(start: number, length: number): void {
    const { holes } = this;
    let at = holes.findIndex((hole) => hole.start > start);
    if (at < 0) at = holes.length;
    holes.splice(at, 0, { start, length });
    for (const i of [at + 1, at]) {
      const [left, right] = [holes[i - 1], holes[i]];
      if (!left || !right || left.start + left.length !== right.start) continue;
      left.length += right.length;
      holes.splice(i, 1);
    }
    const last = holes.at(-1)!;
    if (last.start + last.length !== this.end) return;
    this.end = last.start;
    holes.pop();
  }
}

/** Where one shape stands. */
interface Lot {
  /** Nobody is kept alive by standing here. */
  readonly family: WeakRef<Family>;
  readonly page: Page;
  readonly point: number;
  readonly points: number;
  readonly corner: number;
  readonly corners: number;
  /** The numbers of what can be drawn of it: all of it, and then each of its groups. */
  readonly pieces: number[];
}

/** One long array on the card. */
class Column {
  private buffer: WebGLBuffer | null = null;
  private room = 0;
  private readonly wide: number;

  constructor(
    private readonly gl: GL,
    private readonly target: number,
    /** An attribute with nothing in it, which says what kind of numbers these are. */
    readonly pattern: BufferAttribute,
  ) {
    this.wide = pattern.itemSize * pattern.array.BYTES_PER_ELEMENT;
  }

  /** Makes room for so many items. What is there already stays. The answer is a new buffer, if one was needed. */
  open(count: number): WebGLBuffer | null {
    if (count <= this.room) return null;
    const { gl, target, wide } = this;
    const room = Math.max(count, this.room * 2);
    const buffer = gl.createBuffer()!;
    gl.bindBuffer(target, buffer);
    gl.bufferData(target, room * wide, gl.STATIC_DRAW);
    if (this.buffer) {
      gl.bindBuffer(gl.COPY_READ_BUFFER, this.buffer);
      gl.copyBufferSubData(gl.COPY_READ_BUFFER, target, 0, 0, this.room * wide);
    }
    this.room = room;
    return (this.buffer = buffer);
  }
  write(at: number, numbers: TypedArray): void {
    const { gl, target } = this;
    gl.bindBuffer(target, this.buffer);
    gl.bufferSubData(target, at * this.wide, numbers);
  }
}

/** Copies the numbers of an attribute, one item after the other, even if they are mixed with others where they come from. */
function pour(a: Attribute, into: TypedArray, at: number, count: number): void {
  const { array, itemSize } = a;
  if (!("data" in a)) {
    into.set(array.length === count * itemSize ? array : array.subarray(0, count * itemSize), at);
    return;
  }
  const { stride } = a.data;
  for (let i = 0; i < count; i++) for (let k = 0; k < itemSize; k++) into[at + i * itemSize + k] = array[i * stride + a.offset + k]!;
}

/** Long arrays in which shapes stand side by side that have the same attributes. */
class Page {
  /** Looks like one very large shape, so that shaders can be wired to it. */
  readonly shape = new BufferGeometry();
  readonly points = new Room(PAGE);
  readonly corners = new Room(PAGE_CORNERS);
  readonly lots = new Set<Lot>();
  /** Those that are not on the card yet. */
  private fresh: Lot[] = [];
  private readonly columns: [name: string, Column][] = [];
  private readonly index: Column;

  constructor(
    gl: GL,
    readonly number: number,
    names: readonly string[],
    { attributes }: BufferGeometry,
  ) {
    for (const name of names) {
      const { array, itemSize, normalized, gpuType } = attributes[name] as BufferAttribute;
      const pattern = new BufferAttribute(new (array.constructor as new (length: number) => TypedArray)(0), itemSize, normalized);
      pattern.gpuType = gpuType ?? FloatType;
      this.shape.setAttribute(name, pattern);
      this.columns.push([name, new Column(gl, gl.ARRAY_BUFFER, pattern)]);
    }
    this.shape.setIndex(new BufferAttribute(new Uint32Array(0), 1));
    this.index = new Column(gl, gl.ELEMENT_ARRAY_BUFFER, this.shape.index!);
  }

  take(family: Family, points: number, corners: number): Lot | null {
    const point = this.points.take(points);
    if (point < 0) return null;
    const corner = this.corners.take(corners);
    if (corner < 0) {
      this.points.give(point, points);
      return null;
    }
    const lot: Lot = { family: new WeakRef(family), page: this, point, points, corner, corners, pieces: [] };
    this.lots.add(lot);
    this.fresh.push(lot);
    return lot;
  }
  give(lot: Lot): void {
    this.lots.delete(lot);
    this.points.give(lot.point, lot.points);
    this.corners.give(lot.corner, lot.corners);
    const at = this.fresh.indexOf(lot);
    if (at >= 0) this.fresh.splice(at, 1);
  }

  send(state: State, adopt: Adopt): void {
    // Which list of corners is read belongs to the wiring that is on. Taking it off keeps it as it is.
    state.arrays(null);
    const all: [Column, Room][] = [[this.index, this.corners], ...this.columns.map(([, column]): [Column, Room] => [column, this.points])];
    for (const [column, { end }] of all) {
      const buffer = column.open(end);
      if (buffer) adopt(this.shape, column.pattern, buffer);
    }
    const { fresh } = this;
    this.fresh = [];
    // Whatever stands next to each other goes there in one go.
    for (let i = 0; i < fresh.length;) {
      const first = i++;
      while (i < fresh.length && isNext(fresh[i - 1]!, fresh[i]!)) i++;
      this.write(fresh.slice(first, i));
    }
  }

  private write(row: readonly Lot[]): void {
    const first = row[0]!;
    const last = row.at(-1)!;
    const shapes = row.map((lot) => lot.family.deref()?.elder);
    for (const [name, column] of this.columns) {
      const { array, itemSize } = column.pattern;
      const all = new (array.constructor as new (length: number) => TypedArray)((last.point + last.points - first.point) * itemSize);
      row.forEach((lot, i) => {
        const from = shapes[i]?.attributes[name];
        if (from) pour(from, all, (lot.point - first.point) * itemSize, lot.points);
      });
      column.write(first.point, all);
    }
    const all = new Uint32Array(last.corner + last.corners - first.corner);
    row.forEach(({ point, corner, corners }, i) => {
      const array = shapes[i]?.index?.array;
      const to = corner - first.corner;
      if (array) for (let k = 0; k < corners; k++) all[to + k] = array[k]! + point;
      else for (let k = 0; k < corners; k++) all[to + k] = k + point;
    });
    this.index.write(first.corner, all);
  }
}
const isNext = (a: Lot, b: Lot): boolean => a.point + a.points === b.point && a.corner + a.corners === b.corner;

/**
 * All shapes that nobody changes stand side by side in a few long arrays on the card. To go from one array to another is what makes
 * drawing many shapes slow, so that thousands of different ones can now be drawn in one go. Shapes that are alike stand here only once.
 */
export class Stock {
  /** For every piece, which is a shape or one of its groups: how many corners it has, and where they begin, in bytes. */
  counts = new Int32Array(64);
  starts = new Int32Array(64);
  /** Which of the groups it is, or -1 for all of a shape. */
  parts = new Int32Array(64);
  /** How many points its shape has. */
  points = new Int32Array(64);
  /** The ball around its shape: its middle and its radius. */
  balls = new Float64Array(64 * 4);
  /** There is no number above this one. */
  pieces = 0;
  /** Another picture is being drawn, so nobody may lose their place. */
  busy = false;

  private readonly homes: (Page | null)[] = [];
  private readonly free: number[] = [];
  private readonly lots = new WeakMap<Family, Lot | null>();
  /** Those that have the same attributes. */
  private readonly pages = new Map<string, Page[]>();
  private readonly fresh = new Set<Page>();
  private opened = 0;

  constructor(
    private readonly gl: GL,
    private readonly state: State,
    private readonly adopt: Adopt,
  ) {}

  /** How many shapes stand here that somebody still needs. */
  get size(): number {
    let size = 0;
    for (const pages of this.pages.values()) for (const { lots } of pages) for (const { family } of lots) if ((family.deref()?.living ?? 0) > 0) size++;
    return size;
  }

  /** The number of a shape, or of one of its groups. Below zero if it has to be drawn from arrays of its own. */
  find(shape: BufferGeometry, part: number): number {
    const family = familyOf(shape);
    if (!family) return -1;
    let lot = this.lots.get(family);
    if (lot === undefined) this.lots.set(family, (lot = this.place(family)));
    return lot ? (lot.pieces[part + 1] ?? this.cut(family, lot, part)) : -1;
  }
  /** Whether a shape is still what stands here under this number. */
  holds(shape: BufferGeometry, piece: number): boolean {
    const family = familyOf(shape);
    return family !== null && this.lots.get(family)?.pieces.includes(piece) === true;
  }
  /** The page in which a piece stands. */
  pageOf(piece: number): { readonly shape: BufferGeometry; readonly number: number } {
    return this.homes[piece]!;
  }

  /** Brings everything to the card that has come since the last time. */
  send(): void {
    for (const page of this.fresh) page.send(this.state, this.adopt);
    this.fresh.clear();
  }

  private place(family: Family): Lot | null {
    const shape = family.elder!;
    const { index, attributes } = shape;
    const points = attributes.position!.count;
    const corners = index?.count ?? points;
    if (!Number.isInteger(points) || points < 1 || points > POINTS || corners < 1 || corners > CORNERS) return null;
    const names = Object.keys(attributes).sort();
    let kind = "";
    for (const name of names) {
      const a = attributes[name] as BufferAttribute;
      if (a.count !== points) return null;
      kind += `${name}:${a.itemSize}:${a.array.constructor.name}:${a.normalized}:${a.gpuType}|`;
    }
    let near = this.pages.get(kind);
    if (!near) this.pages.set(kind, (near = []));
    const take = (): Lot | null => {
      for (const page of near) {
        const lot = page.take(family, points, corners);
        if (lot) return lot;
      }
      return null;
    };
    let lot = take() ?? (this.sweep(near) ? take() : null);
    if (!lot) {
      near.push(new Page(this.gl, this.opened++, names, shape));
      lot = take()!;
    }
    this.fresh.add(lot.page);
    return lot;
  }

  /** Clears away the shapes that nobody needs any more. Says whether there were any. */
  private sweep(pages: readonly Page[]): boolean {
    if (this.busy) return false;
    let swept = false;
    for (const page of pages)
      for (const lot of page.lots) {
        const family = lot.family.deref();
        if (family && family.living > 0) continue;
        page.give(lot);
        lot.pieces.forEach((piece) => {
          this.homes[piece] = null;
          this.free.push(piece);
        });
        if (family) this.lots.delete(family);
        swept = true;
      }
    // Whoever is still drawn, although it has been thrown away, has to look for a new place.
    if (swept) twins.turn++;
    return swept;
  }

  /** Gives a number to a shape, or to one of its groups. */
  private cut({ start, count, cuts, ball }: Family, lot: Lot, part: number): number {
    const piece = this.free.pop() ?? this.pieces++;
    if (piece >= this.counts.length) this.grow();
    let from = Math.max(start, 0);
    let to = Math.min(start + count, lot.corners);
    if (part >= 0) {
      from = Math.max(from, cuts[part * 2]!);
      to = Math.min(to, cuts[part * 2]! + cuts[part * 2 + 1]!);
    }
    this.counts[piece] = Math.max(to - from, 0);
    this.starts[piece] = (lot.corner + from) * 4;
    this.parts[piece] = part;
    this.points[piece] = lot.points;
    this.balls.set(ball, piece * 4);
    this.homes[piece] = lot.page;
    return (lot.pieces[part + 1] = piece);
  }
  private grow(): void {
    const more = <T extends Int32Array | Float64Array>(old: T): T => {
      const list = new (old.constructor as new (length: number) => T)(old.length * 2);
      list.set(old);
      return list;
    };
    this.counts = more(this.counts);
    this.starts = more(this.starts);
    this.parts = more(this.parts);
    this.points = more(this.points);
    this.balls = more(this.balls);
  }
}

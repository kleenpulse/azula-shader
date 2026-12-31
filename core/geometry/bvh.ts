import { getNormalizationScale } from "../math/mathutils.ts";
import type { Ray } from "../math/ray.ts";
import type { BufferAttribute, InterleavedBufferAttribute, TypedArray } from "./attribute.ts";
import type { BufferGeometry } from "./geometry.ts";

/** Up to so many triangles are tried one by one: finding the way through boxes would take no less time. */
const FEW = 48;
/** Neighbours in the list of triangles may share a box from the beginning, but no more than this. */
const TOGETHER = 8;
/** So few are not worth more boxes, wherever in the list they stand. */
const ALONE = 4;
/** Opening a box takes about as long as trying so many triangles. */
const OPENING = 2;
/** Where a large box is best cut in two is judged by about so many of the bundles in it. */
const SAMPLE = 1024;
/** Cuts are tried at the borders of so many slices. */
const SLICES = 16;
/** Below so many levels, boxes are only cut into halves. So there are never more than `WAITING` of them left to visit. */
const DEEP = 60;
const WAITING = 96;
/** Building takes about as long as so many rays that try every triangle. */
const WORTH = 10;

/** The numbers of an attribute, straight from its array. Asking the attribute for each of them would take ten times as long. */
export class Numbers {
  private array: TypedArray = new Float32Array(0);
  private stride = 0;
  private offset = 0;
  /** What stands for 1 in a normalized array, or 0 where the numbers mean what they say. */
  private one = 0;

  from(attribute: BufferAttribute | InterleavedBufferAttribute): this {
    const shared = "data" in attribute;
    this.array = attribute.array;
    this.stride = shared ? attribute.data.stride : attribute.itemSize;
    this.offset = shared ? attribute.offset : 0;
    this.one = (attribute.normalized && getNormalizationScale(attribute.array)) || 0;
    return this;
  }
  at(index: number, component: number): number {
    const value = this.array[index * this.stride + this.offset + component]!;
    return this.one === 0 ? value : Math.max(value / this.one, -1);
  }
}

/** Makes a box as small as nothing. It is six numbers in a row: the lowest corner, then the highest. */
function empty(boxes: Float32Array, at: number): void {
  boxes[at] = boxes[at + 1] = boxes[at + 2] = Infinity;
  boxes[at + 3] = boxes[at + 4] = boxes[at + 5] = -Infinity;
}
/** Makes a box large enough for another one too. What is not a number changes nothing. */
function include(boxes: Float32Array, at: number, others: Float32Array, k: number): void {
  if (others[k]! < boxes[at]!) boxes[at] = others[k]!;
  if (others[k + 1]! < boxes[at + 1]!) boxes[at + 1] = others[k + 1]!;
  if (others[k + 2]! < boxes[at + 2]!) boxes[at + 2] = others[k + 2]!;
  if (others[k + 3]! > boxes[at + 3]!) boxes[at + 3] = others[k + 3]!;
  if (others[k + 4]! > boxes[at + 4]!) boxes[at + 4] = others[k + 4]!;
  if (others[k + 5]! > boxes[at + 5]!) boxes[at + 5] = others[k + 5]!;
}
/** Half the skin of a box that holds two others. The larger the skin, the more rays go through the box. */
function skin(boxes: Float32Array, a: number, b = a): number {
  const x = Math.max(boxes[a + 3]!, boxes[b + 3]!) - Math.min(boxes[a]!, boxes[b]!);
  const y = Math.max(boxes[a + 4]!, boxes[b + 4]!) - Math.min(boxes[a + 1]!, boxes[b + 1]!);
  const z = Math.max(boxes[a + 5]!, boxes[b + 5]!) - Math.min(boxes[a + 2]!, boxes[b + 2]!);
  return x * y + y * z + z * x;
}

/** Triangles that stay together while the tree is built. The numbers of those in bundle `i` go from `starts[i]` up to `starts[i + 1]`. */
interface Bundles {
  count: number;
  boxes: Float32Array;
  starts: Uint32Array;
}

/** Triangles that follow each other in the list mostly lie side by side. As long as that is so they go into the same bundle. */
function bundle({ index, attributes }: BufferGeometry, first: number, count: number): Bundles {
  const position = new Numbers().from(attributes.position!);
  const corners = index?.array;
  const boxes = new Float32Array(count * 6);
  const starts = new Uint32Array(count + 1);
  let bundles = 0;
  let size = TOGETHER;
  let area = 0;
  for (let i = 0; i < count; i++) {
    const corner = first + i * 3;
    const a = corners ? corners[corner]! : corner;
    const b = corners ? corners[corner + 1]! : corner + 1;
    const c = corners ? corners[corner + 2]! : corner + 2;
    const at = bundles * 6;
    for (let k = 0; k < 3; k++) {
      const p = position.at(a, k);
      const q = position.at(b, k);
      const r = position.at(c, k);
      boxes[at + k] = Math.min(p, q, r);
      boxes[at + k + 3] = Math.max(p, q, r);
    }
    const alone = skin(boxes, at);
    if (size < TOGETHER) {
      // It costs a ray less to try one more triangle every time than to open one more box for it.
      const together = skin(boxes, at - 6, at);
      if (together * (size + 1 - OPENING) <= area * size + alone) {
        include(boxes, at - 6, boxes, at);
        area = together;
        size++;
        continue;
      }
    }
    starts[bundles++] = i;
    area = alone;
    size = 1;
  }
  starts[bundles] = count;
  return { count: bundles, boxes, starts };
}

// Scratch space for building.
const slices = new Float32Array(SLICES * 6);
const sizes = new Float64Array(SLICES);
const costs = new Float64Array(SLICES);
const side = new Float32Array(6);
const lows = new Float64Array(3);
const highs = new Float64Array(3);

/** Where to cut a box so that rays have the least to do afterwards: along which axis, and at twice which number. */
function cut({ boxes, starts }: Bundles, order: Uint32Array, from: number, to: number): { axis: number; at: number } | null {
  const step = Math.floor((to - from) / SAMPLE) + 1;
  lows.fill(Infinity);
  highs.fill(-Infinity);
  for (let i = from; i < to; i += step) {
    const at = order[i]! * 6;
    for (let k = 0; k < 3; k++) {
      const middle = boxes[at + k]! + boxes[at + k + 3]!;
      if (middle < lows[k]!) lows[k] = middle;
      if (middle > highs[k]!) highs[k] = middle;
    }
  }
  const x = highs[0]! - lows[0]!;
  const y = highs[1]! - lows[1]!;
  const z = highs[2]! - lows[2]!;
  const axis = x >= y && x >= z ? 0 : y >= z ? 1 : 2;
  const low = lows[axis]!;
  // Most boxes are small, and a few slices are enough for them.
  const n = to - from < 16 ? 4 : to - from < 64 ? 8 : SLICES;
  const scale = (n * 0.999999) / (highs[axis]! - low);

  for (let i = 0; i < n; i++) {
    empty(slices, i * 6);
    sizes[i] = 0;
  }
  for (let i = from; i < to; i += step) {
    const b = order[i]!;
    const slice = ((boxes[b * 6 + axis]! + boxes[b * 6 + axis + 3]! - low) * scale) | 0;
    include(slices, slice * 6, boxes, b * 6);
    sizes[slice]! += starts[b + 1]! - starts[b]!;
  }

  // What is behind every cut, and then the same for what is in front of it.
  empty(side, 0);
  for (let i = n - 1, size = 0; i > 0; i--) {
    include(side, 0, slices, i * 6);
    size += sizes[i]!;
    costs[i] = size && size * skin(side, 0);
  }
  empty(side, 0);
  let best = Infinity;
  let at = 0;
  for (let i = 1, size = 0; i < n; i++) {
    include(side, 0, slices, i * 6 - 6);
    size += sizes[i - 1]!;
    const cost = size * skin(side, 0) + costs[i]!;
    if (cost >= best) continue;
    best = cost;
    at = i;
  }
  return at ? { axis, at: low + at / scale } : null;
}

/** The boxes that a ray has still to visit. */
const waiting = new Uint32Array(WAITING);

/**
 * Boxes within boxes around the triangles of a geometry. A ray that misses a box misses all that is in it, so of a million triangles
 * it has to try a few dozen. Where boxes are cut in two: Ingo Wald, "On fast Construction of SAH-based Bounding Volume Hierarchies".
 */
export class TriangleTree {
  private boxes: Float32Array;
  /**
   * Two numbers for every box: where in `triangles` those in it begin, and how many they are. A box that has been cut says instead
   * where its two halves are, the lower one first, and along which axis it was cut: 0, −1 or −2.
   */
  private inside: Int32Array;
  private triangles: Uint32Array;
  private made = 1;
  private placed = 0;

  /** For `count` triangles. The corner `first` belongs to the one with the number 0. */
  constructor(
    geometry: BufferGeometry,
    readonly first: number,
    count: number,
  ) {
    const bundles = bundle(geometry, first, count);
    this.boxes = new Float32Array(bundles.count * 12);
    this.inside = new Int32Array(bundles.count * 4);
    this.triangles = new Uint32Array(count);
    const order = new Uint32Array(bundles.count);
    empty(this.boxes, 0);
    for (let i = 0; i < bundles.count; i++) {
      order[i] = i;
      include(this.boxes, 0, bundles.boxes, i * 6);
    }
    this.fill(0, bundles, order, 0, bundles.count, 0);
    this.boxes = this.boxes.slice(0, this.made * 6);
    this.inside = this.inside.slice(0, this.made * 2);
  }

  /** Puts bundles into a box, or into two halves of it. */
  private fill(box: number, bundles: Bundles, order: Uint32Array, from: number, to: number, depth: number): void {
    const { boxes, inside, triangles } = this;
    let size = 0;
    if (to - from <= ALONE) for (let i = from; i < to; i++) size += bundles.starts[order[i]! + 1]! - bundles.starts[order[i]!]!;
    if (to - from === 1 || (size > 0 && size <= ALONE)) {
      inside[box * 2] = this.placed;
      inside[box * 2 + 1] = size;
      for (let i = from; i < to; i++) for (let t = bundles.starts[order[i]!]!; t < bundles.starts[order[i]! + 1]!; t++) triangles[this.placed++] = t;
      return;
    }

    const lower = this.made;
    this.made += 2;
    const where = depth < DEEP ? cut(bundles, order, from, to) : null;
    const axis = where ? where.axis : 0;
    const at = where ? where.at : NaN;
    empty(boxes, lower * 6);
    empty(boxes, lower * 6 + 6);
    let middle = from;
    let last = to - 1;
    while (middle <= last) {
      const b = order[middle]!;
      const k = b * 6;
      if (bundles.boxes[k + axis]! + bundles.boxes[k + axis + 3]! < at) {
        include(boxes, lower * 6, bundles.boxes, k);
        middle++;
      } else {
        include(boxes, lower * 6 + 6, bundles.boxes, k);
        order[middle] = order[last]!;
        order[last--] = b;
      }
    }
    // Where all lie on top of each other no cut parts them, and any half is as good as the other.
    if (middle === from || middle === to) {
      middle = (from + to) >> 1;
      empty(boxes, lower * 6);
      empty(boxes, lower * 6 + 6);
      for (let i = from; i < to; i++) include(boxes, (i < middle ? lower : lower + 1) * 6, bundles.boxes, order[i]! * 6);
    }
    inside[box * 2] = lower;
    inside[box * 2 + 1] = -axis;
    this.fill(lower, bundles, order, from, middle, depth + 1);
    this.fill(lower + 1, bundles, order, middle, to, depth + 1);
  }

  /**
   * Shows `look` every triangle that a ray may meet between two distances, near ones first, and some more. `look` gives back the
   * distance from which on nothing matters any longer.
   */
  cast({ origin, direction }: Ray, from: number, to: number, look: (triangle: number) => number): void {
    const { boxes, inside, triangles } = this;
    const sx = 1 / direction.x;
    const sy = 1 / direction.y;
    const sz = 1 / direction.z;
    // Which of the six numbers of a box a ray in this direction comes to first, and which last.
    const x0 = sx < 0 ? 3 : 0;
    const y0 = sy < 0 ? 4 : 1;
    const z0 = sz < 0 ? 5 : 2;
    const x1 = 3 - x0;
    const y1 = 5 - y0;
    const z1 = 7 - z0;
    // Every box counts as a little larger than it is: by more than all that is lost to rounding, here and where triangles are tried.
    const mx = margin(boxes, 0, origin.x) * (sx < 0 ? -1 : 1);
    const my = margin(boxes, 1, origin.y) * (sy < 0 ? -1 : 1);
    const mz = margin(boxes, 2, origin.z) * (sz < 0 ? -1 : 1);
    const ax = origin.x + mx;
    const ay = origin.y + my;
    const az = origin.z + mz;
    const bx = origin.x - mx;
    const by = origin.y - my;
    const bz = origin.z - mz;
    let left = 0;
    let box = 0;
    for (;;) {
      const at = box * 6;
      let enters = from;
      let leaves = to;
      // 0 / 0 on the way, for a ray that runs within a side of the box, is neither more nor less than anything.
      let t = (boxes[at + x0]! - ax) * sx;
      if (t > enters) enters = t;
      t = (boxes[at + y0]! - ay) * sy;
      if (t > enters) enters = t;
      t = (boxes[at + z0]! - az) * sz;
      if (t > enters) enters = t;
      t = (boxes[at + x1]! - bx) * sx;
      if (t < leaves) leaves = t;
      t = (boxes[at + y1]! - by) * sy;
      if (t < leaves) leaves = t;
      t = (boxes[at + z1]! - bz) * sz;
      if (t < leaves) leaves = t;
      if (enters <= leaves) {
        const first = inside[box * 2]!;
        const size = inside[box * 2 + 1]!;
        if (size <= 0) {
          const upper = (size === 0 ? sx : size === -1 ? sy : sz) < 0 ? 1 : 0;
          waiting[left++] = first + 1 - upper;
          box = first + upper;
          continue;
        }
        for (let i = first; i < first + size; i++) to = look(triangles[i]!);
      }
      if (left === 0) return;
      box = waiting[--left]!;
    }
  }
}

/** Numbers of 32 bits are right to 6e-8 of their size. */
const margin = (boxes: Float32Array, axis: number, from: number) => 1e-7 * Math.max(-boxes[axis]!, boxes[axis + 3]!) + 2e-8 * Math.abs(from);

/** What a tree is made from. When any of it is another one, the tree is of no use any more. */
interface Planted {
  position: BufferAttribute | InterleavedBufferAttribute;
  index: BufferAttribute | null;
  moved: number;
  turned: number;
  start: number;
  count: number;
  tree: TriangleTree | null;
  /** How many rays have asked for it, and how many of them have to do without. */
  rays: number;
  patience: number;
}

/** Goes when the geometry goes. */
const planted = new WeakMap<BufferGeometry, Planted>();

/**
 * The tree of a geometry, for the triangles in its `drawRange`. It is made for the first ray, and again after the points, the index or
 * the range have changed. Null where a ray should rather try all triangles: they are few, or they change for every picture.
 */
export function treeOf(geometry: BufferGeometry, atOnce = false): TriangleTree | null {
  const { index, drawRange } = geometry;
  const { position } = geometry.attributes;
  if (!position) return null;
  const start = Math.max(0, drawRange.start);
  const count = Math.ceil((Math.min((index ?? position).count, drawRange.start + drawRange.count) - start) / 3);
  if (!(count > FEW)) return null;
  const moved = "data" in position ? position.data.version : position.version;
  const turned = index ? index.version : 0;
  let own = planted.get(geometry);
  if (own?.position !== position || own.index !== index || own.moved !== moved || own.turned !== turned || own.start !== start || own.count !== count) {
    // The first tree is made at once. Points that move again after a few rays will do so again, and then a tree would not be worth it.
    own = { position, index, moved, turned, start, count, tree: null, rays: 0, patience: !own || own.rays >= WORTH ? 0 : WORTH };
    planted.set(geometry, own);
  }
  if (++own.rays > own.patience || atOnce) own.tree ??= new TriangleTree(geometry, start, count);
  return own.tree;
}

/**
 * Makes the tree for picking ahead of time. Otherwise the first ray that comes near a mesh waits for it: about half a second for a
 * million triangles.
 */
export function computeBoundsTree(geometry: BufferGeometry): void {
  treeOf(geometry, true);
}

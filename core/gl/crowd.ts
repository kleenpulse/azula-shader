import { brought } from "../brought.ts";
import type { Side } from "../constants.ts";
import type { BufferGeometry, GeometryGroup } from "../geometry/geometry.ts";
import { wiresOf } from "../geometry/wires.ts";
import type { Material } from "../materials/material.ts";
import type { Drawable, Materials } from "../objects/drawable.ts";
import type { InstancedMesh } from "../objects/instancedmesh.ts";
import type { LineLoop, LineSegments } from "../objects/line.ts";
import type { Mesh } from "../objects/mesh.ts";
import { MIRRORED as TURNED, PLACE, places } from "../objects/places.ts";
import type { Points } from "../objects/points.ts";
import type { SkinnedMesh } from "../objects/skinnedmesh.ts";
import type { Sprite } from "../objects/sprite.ts";
import type { Stirs } from "./stirs.ts";
import type { Stock } from "./stock.ts";
import { isSkinned } from "./who.ts";

export type AnyDrawable = Drawable<BufferGeometry, Materials>;

/** What has to be the same for all that are drawn in one go. */
export interface Bond {
  /** The kind of material (see `Coat.kind`). */
  kind: number;
  /** The long arrays in which their shapes stand, or else the arrays of the one shape they all have, and which part of it is drawn. */
  shape: number;
  part: number;
  /** From which side it is seen, whether shadows fall on it, and how its points are joined: see `mannerOf`. */
  manner: number;
  /** The `renderOrder` of the group they are in, and their own. */
  order: number;
  renderOrder: number;
  /** For what throws a shadow: the layers it is on. */
  layers: number;
}

const MIRRORED = 1 << 2;
const RECEIVES = 1 << 3;
/** Drawn even if the camera looks past it. */
const ALWAYS = 1 << 4;
/** Not to be seen, but to be drawn into shadows. */
const CASTS = 1 << 5;
/** Its points hang on bones. */
const SKINNED = 1 << 6;
/** Of its triangles only the edges are drawn. */
const WIRED = 1 << 7;
/** It has a colour of its own: see `Tints`. */
const TINTED = 1 << 8;
const MODE = 9;

const isSprite = (object: AnyDrawable): object is Sprite => (object as Sprite).isSprite === true;
/** One that is as large in the picture however far away it is: nobody can say how large it is in the world. */
const isEndless = (object: AnyDrawable): boolean => isSprite(object) && !object.material.sizeAttenuation;
/** Points, separate lines, a closed line, an open one, or triangles, in the numbers of WebGL. */
function modeOf(object: AnyDrawable, wired: boolean): number {
  if (wired) return 1;
  if ((object as Mesh).isMesh || isSprite(object)) return 4;
  if ((object as Points).isPoints) return 0;
  return (object as LineSegments).isLineSegments ? 1 : (object as LineLoop).isLineLoop ? 2 : 3;
}
/** `mark` is what `Places` says about it. */
export const mannerOf = (object: AnyDrawable, side: Side, mark: number, casts: boolean, wired: boolean): number =>
  side |
  // A sprite cannot be seen from behind.
  (mark & TURNED && !isSprite(object) ? MIRRORED : 0) |
  (!casts && object.receiveShadow ? RECEIVES : 0) |
  (object.frustumCulled && !isEndless(object) ? 0 : ALWAYS) |
  (casts ? CASTS : 0) |
  (isSkinned(object) ? SKINNED : 0) |
  (wired ? WIRED : 0) |
  (!casts && object._tinted ? TINTED : 0) |
  (modeOf(object, wired) << MODE);
/** What is drawn of its shape. */
export const shapeOf = ({ geometry }: AnyDrawable, manner: number): BufferGeometry => ((manner & WIRED) !== 0 ? wiresOf(geometry) : geometry);

/** How inexact the numbers in `balls` may be, for something so far away. */
const ROUGH = 2 ** -23;

/**
 * Things that can be drawn in one go: their shapes stand side by side on the card, or they all have the same one, and their surfaces
 * differ only in a few numbers. A scene may be built from thousands of single meshes, and they still find together here. Something that
 * has to be drawn by itself is a crowd of one. Who is in it stays from picture to picture, until the roster hears of a change.
 */
export class Crowd implements Bond {
  readonly kind: number;
  readonly shape: number;
  readonly part: number;
  readonly manner: number;
  readonly order: number;
  readonly renderOrder: number;
  readonly layers: number;

  readonly group: GeometryGroup | null;
  count = 0;
  /** Whether there have ever been several, and several materials among them. It stays so, because another shader is needed then. */
  many = false;
  mixed = false;
  /** The things are not all made of the same material, even if they are drawn with the same one. */
  motley = false;
  /** Not all of them have the same shape. */
  varied = false;
  /** It is alone for no other reason than that one sees through it to its own far side, which has to be drawn first. */
  twice = false;
  /** Its number in the list of all crowds. */
  at = -1;

  readonly objects: AnyDrawable[] = [];
  /** What each of them is made of, and what it is drawn with, which is not always the same. */
  readonly materials: Material[] = [];
  readonly drawn: Material[] = [];
  /** For each of them the lines where its place and what it is drawn with are written, its shape in the stock, and its seat in the roster. */
  lines = new Uint32Array(1);
  coats = new Uint32Array(1);
  pieces = new Uint32Array(1);
  seats = new Int32Array(1);
  /** The line of what they are drawn with, if that is the same for all. */
  row = -1;
  /** The balls around them in the world. The fourth number is the radius below zero, or as far below as can be for what is always drawn. */
  balls = new Float32Array(4);
  /** Until when it knows of everything that has moved, and when that last was one of its own. */
  until = 0;
  stirred = 0;
  /** For what throws a shadow: everything but places that decides how it looks (see `look`), and when that was last something else. */
  facts: number[] = [];
  changed = 0;
  /** Whom it tells where something has changed. */
  stirs: Stirs | null = null;
  /** What `Places` has to say about all of them. */
  private readonly mark: number;
  // The ball around the shape, if it is the same for all.
  private x = NaN;
  private y = NaN;
  private z = NaN;
  private radius = NaN;

  constructor(
    bond: Bond,
    readonly id: number,
    /** What their shapes stand in, or the one shape that they all have. */
    readonly geometry: BufferGeometry,
    readonly stock: Stock | null,
    /** Must be drawn by itself: it wants to be called, or it has copies of its own. Then it is asked for every picture where it is. */
    readonly alone: boolean,
    mark: number,
  ) {
    this.kind = bond.kind;
    this.shape = bond.shape;
    this.part = bond.part;
    this.manner = bond.manner;
    this.order = bond.order;
    this.renderOrder = bond.renderOrder;
    this.layers = bond.layers;
    this.group = bond.part < 0 ? null : geometry.groups[bond.part]!;
    this.mark = mark;
    if (!alone && !stock) this.measure();
  }

  /** What they are drawn with. If it is mixed, that of the first. */
  get material(): Material {
    return this.drawn[0]!;
  }
  get side(): Side {
    return (this.manner & 3) as Side;
  }
  get mirrored(): boolean {
    return (this.manner & MIRRORED) !== 0;
  }
  get receives(): boolean {
    return (this.manner & RECEIVES) !== 0;
  }
  get casts(): boolean {
    return (this.manner & CASTS) !== 0;
  }
  get skinned(): boolean {
    return (this.manner & SKINNED) !== 0;
  }
  get wired(): boolean {
    return (this.manner & WIRED) !== 0;
  }
  get tinted(): boolean {
    return (this.manner & TINTED) !== 0;
  }
  get mode(): number {
    return this.manner >> MODE;
  }

  is(b: Bond): boolean {
    return (
      this.kind === b.kind &&
      this.shape === b.shape &&
      this.part === b.part &&
      this.manner === b.manner &&
      this.order === b.order &&
      this.renderOrder === b.renderOrder &&
      this.layers === b.layers
    );
  }

  /** Which part of its shape is drawn of one of them, or -1 for all of it. */
  partOf(n: number): number {
    return this.stock ? this.stock.parts[this.pieces[n]!]! : this.part;
  }

  /** Takes in another thing. `line` and `coat` are where its place and what it is drawn with are written, `piece` is its shape in the stock. */
  join(object: AnyDrawable, own: Material, drawn: Material, line: number, coat: number, piece: number, seat: number): void {
    const n = this.count++;
    if (n === this.lines.length) this.grow();
    if (n > 0) {
      this.many = true;
      if (own !== this.materials[0]) this.motley = true;
      if (drawn !== this.drawn[0]) this.mixed = true;
      if (this.stock && piece !== this.pieces[0]) this.varied = true;
    }
    this.objects[n] = object;
    this.materials[n] = own;
    this.drawn[n] = drawn;
    this.lines[n] = line;
    this.coats[n] = coat;
    this.pieces[n] = piece;
    this.seats[n] = seat;
    if (this.alone) return;
    this.place(n);
    this.stirs?.add(this.balls, n * 4);
  }

  /** Lets one go. The last one takes over its number: the answer is the seat of that one, or -1 if it was the last itself. */
  leave(n: number): number {
    const { objects, materials, drawn, lines, coats, pieces, seats, balls } = this;
    this.stirs?.add(balls, n * 4);
    const last = --this.count;
    const object = objects.pop()!;
    const material = materials.pop()!;
    const drawnWith = drawn.pop()!;
    if (n === last) return -1;
    objects[n] = object;
    materials[n] = material;
    drawn[n] = drawnWith;
    lines[n] = lines[last]!;
    coats[n] = coats[last]!;
    pieces[n] = pieces[last]!;
    seats[n] = seats[last]!;
    balls.copyWithin(n * 4, last * 4, last * 4 + 4);
    return seats[n]!;
  }

  private grow(): void {
    const { length } = this.lines;
    const more = <T extends Uint32Array | Int32Array | Float32Array>(old: T): T => {
      const list = new (old.constructor as new (length: number) => T)(old.length * (length < 8 ? 8 : 2));
      list.set(old);
      return list;
    };
    this.lines = more(this.lines);
    this.coats = more(this.coats);
    this.pieces = more(this.pieces);
    this.seats = more(this.seats);
    this.balls = more(this.balls);
  }

  /** Finds out how large the shape is. Says whether that is something new. */
  private measure(): boolean {
    const { geometry } = this;
    if (geometry.boundingSphere === null) geometry.computeBoundingSphere();
    const { center, radius } = geometry.boundingSphere!;
    if (center.x === this.x && center.y === this.y && center.z === this.z && radius === this.radius) return false;
    this.x = center.x;
    this.y = center.y;
    this.z = center.z;
    this.radius = radius;
    return true;
  }

  /** Looks where they are now. Whoever is not the same way round as the others any more ends up in `out`. */
  follow(now: number, out: AnyDrawable[]): void {
    const { until, count, lines, mark, stirs, balls } = this;
    const all = !this.alone && !this.stock && this.measure();
    this.until = now;
    if (places.newest <= until && !all) return;
    const { moved, marks } = places;
    for (let i = 0; i < count; i++) {
      const line = lines[i]!;
      if (moved[line]! <= until && !all) continue;
      this.stirred = now;
      if (marks[line] !== mark) out.push(this.objects[i]!);
      else if (this.alone) this.stir();
      else {
        stirs?.add(balls, i * 4);
        this.place(i);
        stirs?.add(balls, i * 4);
      }
    }
  }

  /** Something about them is new that is not their place: says where in the world they are, and for one that is alone where it was before. */
  stir(): void {
    const { stirs, balls, count, alone } = this;
    if (!stirs) return;
    for (let i = 0; i < count; i++) stirs.add(balls, i * 4);
    if (!alone) return;
    this.round();
    stirs.add(this.balls, 0);
  }

  /** Something that is alone has to be asked how large it is: its owner may have made it larger without a word. */
  round(): void {
    const { geometry } = this;
    const object = this.objects[0]!;
    if (this.skinned) return this.place(0);
    // An instanced mesh has a ball of its own, round all of its copies.
    const holder = (object as InstancedMesh).isInstancedMesh ? (object as InstancedMesh) : geometry;
    if (!holder.boundingSphere) holder.computeBoundingSphere();
    const { center, radius } = holder.boundingSphere!;
    this.x = center.x;
    this.y = center.y;
    this.z = center.z;
    this.radius = radius;
    this.place(0);
  }

  private place(i: number): void {
    const { numbers: n, sizes } = places;
    const { stock } = this;
    if (this.skinned) {
      // Its bones know better than its shape where it is.
      const [x, y, z, radius] = brought.skins!.ballOf(this.objects[i] as SkinnedMesh) as unknown as [number, number, number, number];
      return this.surround(i, x, y, z, radius);
    }
    let { x: a, y: b, z: c, radius } = this;
    if (stock) {
      const { balls: shapes } = stock;
      const from = this.pieces[i]! * 4;
      a = shapes[from]!;
      b = shapes[from + 1]!;
      c = shapes[from + 2]!;
      radius = shapes[from + 3]!;
    }
    const line = this.lines[i]!;
    const at = line * PLACE;
    const x = n[at]! * a + n[at + 4]! * b + n[at + 8]! * c + n[at + 3]!;
    const y = n[at + 1]! * a + n[at + 5]! * b + n[at + 9]! * c + n[at + 7]!;
    const z = n[at + 2]! * a + n[at + 6]! * b + n[at + 10]! * c + n[at + 11]!;
    this.surround(i, x, y, z, radius * sizes[line]!);
  }
  private surround(i: number, x: number, y: number, z: number, radius: number): void {
    const { balls } = this;
    const to = i * 4;
    const far = -(radius + (Math.abs(x) + Math.abs(y) + Math.abs(z)) * ROUGH);
    balls[to] = x;
    balls[to + 1] = y;
    balls[to + 2] = z;
    // Whatever has no size that one could name is drawn as well.
    balls[to + 3] = far <= 0 && !(this.manner & ALWAYS) ? far : -Infinity;
  }
}

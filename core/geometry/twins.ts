/**
 * Finds shapes that are alike, number for number. Whoever builds a scene out of parts that know nothing of each other makes a new box for
 * every box there is, and a graphics card needs only one of them.
 */
import { StaticDrawUsage } from "../constants.ts";
import type { BufferAttribute, InterleavedBuffer, InterleavedBufferAttribute, TypedArray } from "./attribute.ts";
import type { BufferGeometry, GeometryGroup } from "./geometry.ts";

type Attribute = BufferAttribute | InterleavedBufferAttribute;

const sourceOf = (a: Attribute): BufferAttribute | InterleavedBuffer => ("data" in a ? a.data : a);
/** The number that goes up when somebody has changed the numbers. */
export const versionOf = (a: Attribute): number => sourceOf(a).version;

/** What an attribute does once it is on the card, unless somebody wants to hear of it. */
export const nothing = (): void => {};

/** `turn` is another number whenever some shape may not be what it was. */
export const twins = { turn: 0 };
const tell = (): void => void twins.turn++;
/** From now on whoever changes these numbers is heard. */
export const listen = (a: Attribute): void => void (sourceOf(a)._told = tell);

/** Shapes that are alike, and what is the same for all of them. */
export class Family {
  /** One of them whose arrays can be read. */
  elder: BufferGeometry | null;
  /** How many of them have not been thrown away. */
  living = 0;
  /** For which `turn` it was made sure that the elder is still what it was. */
  checked = twins.turn;
  /** The part that is drawn, and the start and the count of every group. */
  readonly start: number;
  readonly count: number;
  readonly cuts: readonly number[];
  /** The ball around it: its middle and its radius. `given`: somebody has said how large it is, and it may not be what one would measure. */
  readonly ball: readonly [x: number, y: number, z: number, radius: number];
  readonly given: boolean;

  constructor(elder: BufferGeometry) {
    const { drawRange, groups, boundingSphere } = elder;
    this.elder = elder;
    this.start = drawRange.start;
    this.count = drawRange.count;
    this.cuts = groups.flatMap(({ start, count }) => [start, count]);
    this.given = boundingSphere !== null;
    if (!boundingSphere) elder.computeBoundingSphere();
    const { center, radius } = elder.boundingSphere!;
    this.ball = [center.x, center.y, center.z, radius];
  }
}

/** What is known about one shape. */
export class Twin {
  /** Null for a shape that has changed since it was first drawn. It is drawn by itself for good, because it may well change again. */
  family: Family | null = null;
  /** Its arrays when it was compared with others, and their versions added up. */
  readonly parts: Attribute[] = [];
  versions = 0;
  /** It has been thrown away, and has not been drawn since. */
  gone = false;
}

/** All families, by a number that comes out the same for shapes that are alike. */
const families = new Map<number, WeakRef<Family>[]>();
let limit = 1024;
/** So many different shapes may share such a number. That any two do is chance already. */
const CROWDED = 8;
/** So many numbers of every array go into it. */
const SAMPLES = 12;

let sum = 0;
const fraction = new Float32Array(1);
const bits = new Uint32Array(fraction.buffer);
function mix(n: number): void {
  fraction[0] = n;
  sum = Math.imul(sum ^ bits[0]!, 0x9e3779b1);
  sum ^= sum >>> 15;
}

/** Takes down one array of a shape. False if it is likely to change, or belongs to something that is drawn in another way. */
function note(twin: Twin, a: Attribute): boolean {
  const from = sourceOf(a);
  const { array, usage, onUploadCallback } = from;
  if (!array || usage !== StaticDrawUsage || onUploadCallback !== nothing || "meshPerAttribute" in from) return false;
  twin.parts.push(a);
  twin.versions += from.version;
  const { length } = array;
  mix(length);
  mix(a.itemSize);
  // With such a step x, y and z all have their turn.
  let step = Math.floor(length / SAMPLES) | 1;
  if (step % 3 === 0) step += 2;
  for (let i = 0; i < length; i += step) mix(array[i]!);
  return true;
}

function sameNumbers(a: TypedArray, b: TypedArray): boolean {
  if (a === b) return true;
  if (!a || !b || a.length !== b.length || a.constructor !== b.constructor) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}
function sameArray(a: Attribute | null | undefined, b: Attribute | null | undefined): boolean {
  if (!a || !b) return !a && !b;
  if (a.itemSize !== b.itemSize || a.count !== b.count || a.normalized !== b.normalized) return false;
  if ((a as BufferAttribute).gpuType !== (b as BufferAttribute).gpuType) return false;
  const [from, other] = [sourceOf(a), sourceOf(b)];
  if ((a as InterleavedBufferAttribute).offset !== (b as InterleavedBufferAttribute).offset) return false;
  if ((from as InterleavedBuffer).stride !== (other as InterleavedBuffer).stride) return false;
  return sameNumbers(from.array, other.array);
}
function sameCuts(groups: readonly GeometryGroup[], cuts: readonly number[]): boolean {
  if (groups.length * 2 !== cuts.length) return false;
  for (let i = 0; i < groups.length; i++) if (groups[i]!.start !== cuts[i * 2] || groups[i]!.count !== cuts[i * 2 + 1]) return false;
  return true;
}
function sameBall({ boundingSphere }: BufferGeometry, { ball }: Family): boolean {
  if (boundingSphere === null) return true;
  const { center, radius } = boundingSphere;
  return center.x === ball[0] && center.y === ball[1] && center.z === ball[2] && radius === ball[3];
}

/** Whether a shape is what it was. */
function isStill(shape: BufferGeometry, twin: Twin, family: Family): boolean {
  const { index, attributes, drawRange, groups } = shape;
  const { parts } = twin;
  let i = 0;
  let versions = 0;
  if (index !== null) {
    if (parts[i++] !== index) return false;
    versions += index.version;
  }
  for (const name in attributes) {
    const a = attributes[name]!;
    if (parts[i++] !== a) return false;
    versions += versionOf(a);
  }
  if (i !== parts.length || versions !== twin.versions) return false;
  return drawRange.start === family.start && drawRange.count === family.count && sameCuts(groups, family.cuts) && sameBall(shape, family);
}

/** Whether a new shape belongs to a family. */
function belongs(shape: BufferGeometry, family: Family): boolean {
  const { elder } = family;
  if (elder === null) return false;
  if (!isStill(elder, elder._twin!, family)) {
    leave(elder, elder._twin!, family);
    return false;
  }
  if (shape.drawRange.start !== family.start || shape.drawRange.count !== family.count) return false;
  if (!sameCuts(shape.groups, family.cuts) || !sameArray(shape.index, elder.index)) return false;
  let count = 0;
  for (const name in shape.attributes) {
    count++;
    if (!sameArray(shape.attributes[name], elder.attributes[name])) return false;
  }
  for (const _ in elder.attributes) count--;
  if (count !== 0) return false;
  if (family.given && shape.boundingSphere === null) shape.computeBoundingSphere();
  return sameBall(shape, family);
}

/** Looks at a shape for the first time. */
function meet(shape: BufferGeometry): Twin {
  const twin = new Twin();
  const { index, attributes, drawRange, groups, morphAttributes } = shape;
  sum = 0;
  let still = attributes.position !== undefined && !("isInstancedBufferGeometry" in shape);
  for (const _ in morphAttributes) still = false;
  if (still && index !== null) still = note(twin, index);
  for (const name in attributes) still &&= note(twin, attributes[name]!);
  if (!still) {
    twin.parts.length = 0;
    return twin;
  }
  mix(drawRange.start);
  mix(drawRange.count);
  mix(groups.length);
  twin.family = find(shape, sum);
  twin.family.living++;
  twin.parts.forEach(listen);
  return twin;
}

function find(shape: BufferGeometry, number: number): Family {
  const near = families.get(number);
  if (near)
    for (const known of near) {
      const family = known.deref();
      if (family && belongs(shape, family)) return family;
    }
  const family = new Family(shape);
  const alive = near?.filter((known) => known.deref()) ?? [];
  if (alive.length < CROWDED) alive.push(new WeakRef(family));
  families.set(number, alive);
  if (families.size > limit) sweep();
  return family;
}
/** Forgets the families that nobody belongs to any more. */
function sweep(): void {
  for (const [number, near] of families) if (!near.some((known) => known.deref())) families.delete(number);
  limit = Math.max(1024, families.size * 2);
}

function leave(shape: BufferGeometry, twin: Twin, family: Family): void {
  twin.family = null;
  twin.parts.length = 0;
  if (!twin.gone) family.living--;
  if (family.elder === shape) family.elder = null;
  tell();
}

/** Which others a shape is like. Null if it has to be drawn by itself, because it has changed or is likely to. */
export function familyOf(shape: BufferGeometry): Family | null {
  const twin = (shape._twin ??= meet(shape));
  const { family } = twin;
  if (family === null) return null;
  if (!isStill(shape, twin, family)) {
    leave(shape, twin, family);
    return null;
  }
  if (twin.gone) {
    twin.gone = false;
    family.living++;
  }
  if (family.checked !== twins.turn) {
    const { elder } = family;
    if (elder !== null && elder !== shape && !isStill(elder, elder._twin!, family)) leave(elder, elder._twin!, family);
    family.checked = twins.turn;
  }
  family.elder ??= shape;
  return family;
}

/** Somebody has changed a shape. Whoever draws it has to look at it again. */
export function stir({ _twin, _wires }: BufferGeometry): void {
  if (_twin?.family || _wires) tell();
}

/** Somebody has thrown a shape away. */
export function discard({ _twin }: BufferGeometry): void {
  if (!_twin?.family || _twin.gone) return;
  _twin.gone = true;
  _twin.family.living--;
}

import { Matrix4 } from "../math/matrix4.ts";
import type { Vector3 } from "../math/vector3.ts";
import type { Object3D } from "./object3d.ts";
import { DRAWN, LIMB, PLACE, PLAIN, places, QUEUED, SQUEEZED, STALE, STALE_WORLD, WORLD } from "./places.ts";

const now = new Matrix4();
const world = new Matrix4();
const outer = new Matrix4();

/** Whether its matrix is looked at every time: once it has been drawn, or if anything that it is in follows its position. */
const looked = (object: Object3D): boolean => object._watch !== null || (object.parent !== null && (object.parent.matrixAutoUpdate || looked(object.parent)));

/** Whether the list knows where something is, and need not be told. */
const isKept = (line: number): boolean => (places.flags[line]! & (DRAWN | LIMB)) !== DRAWN;

// Whoever is asked next is nearly always in the same, so the last one is remembered.
let last: Object3D | null = null;
let lastMade = NaN;

/** Sees to it that the list knows where something is that others are in. `made` is the number of its place. */
export function lay(parent: Object3D, line: number, made: number): void {
  // Somebody may have changed this by hand.
  if (parent._matrixWorld !== null) places.keep(line, parent._matrixWorld.elements);
  else if (!isKept(line) && (parent !== last || made !== lastMade)) {
    // Nothing has been in it until now.
    places.keep(line, derived(parent, now).elements);
    last = parent;
    lastMade = made;
  }
}
/** The matrix of something that others are in. Good until the next one is asked for. */
function matrixOf(parent: Object3D): Matrix4 {
  if (parent._matrixWorld !== null) return parent._matrixWorld;
  const line = places.of(parent);
  lay(parent, line, madeOf(parent, line));
  places.read(line, outer);
  return outer;
}

/** The number of the place of whatever others are in. If that is made by hand, nobody knows when it changes. */
export const madeOf = (parent: Object3D, line: number): number => (parent.matrixWorldAutoUpdate ? places.made[line]! : NaN);

/** Brings one object up to date, given that its parent is. Says whether its place in the world was made again. */
export function place(object: Object3D, force: boolean): boolean {
  const { parent } = object;
  const line = places.of(object);
  let from = -1;
  let above = 0;
  // Somebody has taken it out by hand, and may put it back in the same way.
  if (parent === null) {
    if (object._watch !== null && object._watch.top !== object) object._watch = null;
  } else {
    if (object._watch !== parent._watch) {
      if (parent._watch !== null) parent._watch.take(object);
      else object._watch = null;
      places.flags[line]! &= ~QUEUED;
    }
    from = places.of(parent);
    above = madeOf(parent, from);
  }
  places.parents[line] = from;
  if ((places.flags[line]! & (PLAIN | LIMB)) === 0 && object._isSimple()) {
    if (object.children.length === 0 && !object._kept) places.flags[line]! |= PLAIN;
    // What is in it wants to know where it is, and perhaps nobody has written that down so far.
    else places.flags[line]! |= isKept(line) ? LIMB : LIMB | STALE;
  }
  const flags = places.flags[line]!;
  const fresh = places.under[line] === above;
  if ((flags & (PLAIN | LIMB)) !== 0 && (from < 0 || (places.marks[from]! & SQUEEZED) === 0)) {
    if (!force && fresh && (flags & (STALE | STALE_WORLD)) === 0) return false;
    if (parent !== null) lay(parent, from, above);
    places.derive(line, from, above);
    return true;
  }

  if (!object.matrixAutoUpdate) {
    // Somebody else fills the matrix, and may do so without a word.
    const { matrix } = object;
    if (
      !force &&
      (flags & STALE_WORLD) === 0 &&
      looked(object) &&
      !(parent ? now.multiplyMatrices(matrixOf(parent), matrix) : matrix).equals(object.matrixWorld)
    )
      places.flags[line]! |= STALE_WORLD;
  } else if ((flags & STALE) !== 0 || object.pivot !== null) {
    // Whoever has asked for this need not be told of it.
    places.flags[line]! |= QUEUED;
    object.updateMatrix();
    if ((flags & QUEUED) === 0) places.flags[line]! &= ~QUEUED;
  }
  // The parent may have moved for the sake of somebody else, who then took no notice of this one.
  else if (!fresh) places.flags[line]! |= STALE_WORLD;

  const again = force || (places.flags[line]! & STALE_WORLD) !== 0;
  places.flags[line]! &= ~STALE_WORLD;
  if (!object.matrixWorldAutoUpdate) places.write(line, object.matrixWorld.elements);
  else if (again) {
    const { matrix, matrixWorld } = object;
    if (parent !== null) matrixWorld.multiplyMatrices(matrixOf(parent), matrix);
    else matrixWorld.copy(matrix);
    places.write(line, matrixWorld.elements);
    places.settle(line, above);
  }
  // Nobody has ever moved it, so there is nothing to work out. But the list has yet to hear where that is.
  else if (places.made[line] === 0) places.write(line, object.matrixWorld.elements);
  return again;
}

/**
 * Where something is in the world, without making it keep a matrix of its own from now on. Good until somebody asks for the next one.
 * Its parents have to be up to date, as they are after `updateWorldMatrix` or once a scene has been drawn.
 */
export function worldOf(object: Object3D): Matrix4 {
  if (object._matrixWorld !== null) return object._matrixWorld;
  return derived(object, world);
}

/** Only its position. Goes by what is written in the list, which is quicker. */
export function positionOf({ _line: line }: Object3D, into: Vector3): Vector3 {
  if (line < 0) return into.set(0, 0, 0);
  if (isKept(line)) {
    const { worlds } = places;
    const at = line * WORLD + 9;
    return into.set(worlds[at]!, worlds[at + 1]!, worlds[at + 2]!);
  }
  const { numbers: n } = places;
  const at = line * PLACE;
  // Nobody has ever looked where it is.
  if (Number.isNaN(n[at])) return into.set(0, 0, 0);
  return into.set(n[at + 3]! + n[at + 12]!, n[at + 7]! + n[at + 13]!, n[at + 11]! + n[at + 14]!);
}

/** The matrix that something is to keep from now on. */
export function worldFor(object: Object3D): Matrix4 {
  const { _line: line, parent } = object;
  // The card may have an older one, if something has moved since the last picture. Once this is here, nobody could tell any more.
  if (line >= 0 && !isKept(line) && places.made[line]! > 0) {
    const isBehind = (places.flags[line]! & STALE) !== 0 || places.under[line] !== (parent ? madeOf(parent, places.of(parent)) : 0);
    if (isBehind) places.flags[line]! |= STALE_WORLD;
  }
  return derived(object, new Matrix4());
}

/** The matrix that something would have in the world if it had always kept one. */
export function derived(object: Object3D, into: Matrix4): Matrix4 {
  const { _line: line, parent, position, quaternion, scale } = object;
  if (line < 0) return into.identity();
  if (isKept(line)) {
    places.read(line, into);
    return into;
  }
  // Nobody has ever looked where it is.
  if (places.made[line] === 0) return into.identity();
  // The parent first: to work out where that is takes the same scratch space.
  const above = parent && matrixOf(parent);
  into.compose(position, quaternion, scale);
  return above ? into.premultiply(above) : into;
}

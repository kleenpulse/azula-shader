import type { Object3D } from "./object3d.ts";
import { lay, madeOf } from "./place.ts";
import { LIMB, PLAIN, places, SQUEEZED, STALE, STALE_WORLD } from "./places.ts";

/**
 * The way through everything that is in something, parents before children, as their lines in the list of places. A figure with a
 * hundred bones moves for every picture, but what it is made of stays the same. With this one need not go to any of the bones to find
 * out where they are: they lie far apart in memory, and to go there takes longer than all the sums.
 */
export class Walk {
  /** Below zero stands one that has a mind of its own, or whose matrices somebody has asked for. All that is in it is its own affair. */
  private readonly lines: Int32Array;
  private readonly others: Object3D[] = [];
  /** How often anything has happened to them that has to do with who is in whom. */
  private readonly events: number;

  constructor(private readonly top: Object3D) {
    const lines: number[] = [];
    const visit = (object: Object3D): void => {
      for (const child of object.children) {
        const { _line: line } = child;
        if (isListed(child, object)) {
          lines.push(line);
          visit(child);
        } else lines.push(-this.others.push(child));
      }
    };
    visit(top);
    this.lines = Int32Array.from(lines);
    this.events = this.count();
  }

  private count(): number {
    const { lines, others } = this;
    const { events } = places;
    let sum = events[this.top._line]!;
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i]!;
      sum += events[line < 0 ? others[-line - 1]!._line : line]!;
    }
    return sum;
  }
  /** Whether everybody is still where they were. */
  get isGood(): boolean {
    return this.count() === this.events;
  }

  go(moved: boolean): void {
    const { top, lines, others } = this;
    const { _watch, _line: first } = top;
    const above = madeOf(top, first);
    lay(top, first, above);
    let { flags, parents, under, made } = places;
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i]!;
      if (line < 0) {
        const other = others[-line - 1]!;
        if (_watch !== null && other._isRestless()) _watch.mind(other);
        other.updateMatrixWorld(other._line < 0 || under[other._line] !== made[parents[other._line]!]);
        // It may have asked for more lines than there were.
        ({ flags, parents, under, made } = places);
        continue;
      }
      const from = parents[line]!;
      const its = from === first ? above : made[from]!;
      if (under[line] !== its || (flags[line]! & (STALE | STALE_WORLD)) !== 0 || (moved && from === first)) places.derive(line, from, its);
    }
  }
}

/** Something has moved once, with others in it. If it does so again, it is worth it to remember the way. */
export const LATER: unique symbol = Symbol();

/** Whether the list knows all there is to know about something, and what it is in. */
const isListed = ({ _line: line, _watch }: Object3D, parent: Object3D): boolean =>
  line >= 0 && (places.flags[line]! & (PLAIN | LIMB)) !== 0 && places.parents[line] === parent._line && _watch === parent._watch;

/** Brings everything up to date that is in something, given that the thing itself is. `moved` says whether its place was made again. */
export function sweep(object: Object3D, moved: boolean): void {
  const { children, _watch, _walk, _line: from } = object;
  if (children.length === 0) return;
  const bent = (places.marks[from]! & SQUEEZED) !== 0;
  if (_walk instanceof Walk) {
    if (!bent && _walk.isGood) {
      _walk.go(moved);
      return;
    }
    object._walk = LATER;
  }
  const above = madeOf(object, from);
  let laid = false;
  for (let i = 0; i < children.length; i++) {
    const child = children[i]!;
    if (bent || !isListed(child, object)) {
      if (_watch !== null && child._isRestless()) _watch.mind(child);
      child.updateMatrixWorld(moved);
      continue;
    }
    // Nobody but the list has to know of these, so there is no need to ask the thing itself.
    const { _line: line } = child;
    const flag = places.flags[line]!;
    const again = moved || (flag & (STALE | STALE_WORLD)) !== 0 || places.under[line] !== above;
    if (again) {
      if (!laid) lay(object, from, above);
      laid = true;
      places.derive(line, from, above);
    }
    if ((flag & LIMB) !== 0) sweep(child, again);
  }
}

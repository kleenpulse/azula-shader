import { Matrix4 } from "../math/matrix4.ts";
import { Object3D } from "./object3d.ts";
import { place, worldOf } from "./place.ts";
import { LIMB, places, STALE, STALE_WORLD } from "./places.ts";

// What is known about each thing: whether it is there at all, whether it is to be seen, and whether it has just been put somewhere else.
export const THERE = 1;
export const SEEN = 2;
const MOVED = 4;

const now = new Matrix4();

/**
 * Where the things of a batch stand. All that matters about them is in long lists, so that thousands can be moved without going to any of
 * them. Whoever goes through a scene does not come in here: for them the batch is one thing.
 */
export class Hall extends Object3D {
  readonly isHall = true;
  /** Where each of them is as seen from the batch, in sixteen numbers. */
  matrices = new Float64Array(0);
  /** Its line in the list of all places, the number of its shape, and the facts. */
  lines = new Int32Array(0);
  shapes = new Int32Array(0);
  facts = new Uint8Array(0);
  private moved = new Int32Array(0);
  private count = 0;

  /** Makes room for so many. Those that do not fit any more are forgotten. */
  resize(most: number): void {
    const fit = <T extends Float64Array | Int32Array | Uint8Array>(old: T, each = 1): T => {
      const list = new (old.constructor as new (length: number) => T)(most * each);
      list.set(old.subarray(0, list.length));
      return list;
    };
    this.matrices = fit(this.matrices, 16);
    this.lines = fit(this.lines);
    this.shapes = fit(this.shapes);
    this.facts = fit(this.facts);
    this.moved = fit(this.moved);
  }

  isThere(id: number): boolean {
    return (this.facts[id]! & THERE) !== 0;
  }
  put(id: number, matrix: Matrix4): void {
    matrix.toArray(this.matrices, id * 16);
    if ((this.facts[id]! & MOVED) !== 0) return;
    this.facts[id]! |= MOVED;
    this.moved[this.count++] = id;
  }

  /** Writes down where those are in the world that have moved, or all of them if the batch has. It is asked before every picture. */
  override updateMatrixWorld(force = false): void {
    const all = place(this, force);
    const { moved, facts, lines, matrices } = this;
    const count = all ? this.children.length : this.count;
    if (count > 0) {
      const world = worldOf(this);
      for (let i = 0; i < count; i++) {
        const id = all ? i : moved[i]!;
        if ((facts[id]! & THERE) === 0) continue;
        const line = lines[id]!;
        places.write(line, now.fromArray(matrices, id * 16).premultiply(world).elements);
        // The list knows it exactly, as if others were in it.
        places.flags[line] = (places.flags[line]! & ~(STALE | STALE_WORLD)) | LIMB;
      }
    }
    for (let i = 0; i < this.count; i++) facts[moved[i]!]! &= ~MOVED;
    this.count = 0;
  }
  override updateWorldMatrix(updateParents = false, _updateChildren = false, force = false): boolean {
    if (updateParents) this.parent?.updateWorldMatrix(true, false);
    this.updateMatrixWorld(force);
    return true;
  }

  override traverse(): void {}
  override traverseVisible(): void {}
  override getObjectByProperty(): undefined {}
  override raycast(): boolean {
    return false;
  }
}

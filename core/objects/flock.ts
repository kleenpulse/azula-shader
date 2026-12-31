import type { BufferGeometry } from "../geometry/geometry.ts";
import type { Ray } from "../math/ray.ts";
import { usual } from "./aim.ts";
import type { Mesh } from "./mesh.ts";
import type { Object3D } from "./object3d.ts";
import { DRAWN, LIMB, PLACE, PLAIN, places, WORLD } from "./places.ts";

/** From so many things on it pays to remember something about them. */
export const MANY = 64;
/** Instead of the line of a thing: it has a mind of its own, so it is asked every time. */
const ASKED = -2;

/**
 * A long list of things that rays are sent through. A ray misses nearly all of them, and to go to each of them only to find that out
 * takes longer than all the rest, because they lie far apart in memory. So what it takes is kept here, one number after the other: the
 * line of each in the list of all places, and the ball around it. Whatever is left out is missed for certain.
 */
class Flock {
  private readonly members: Object3D[] = [];
  private lines = new Int32Array(MANY);
  /** What its line said about its shape when it was looked at, and the number of its geometry here. */
  private versions = new Uint32Array(MANY);
  private kinds = new Uint32Array(MANY);
  /** The ball around each of them in the world: its middle, and how far it reaches with a little to spare. */
  private balls = new Float32Array(MANY * 4);
  /** All of these are right, except for what has moved since then. */
  private until = 0;
  private readonly geometries = new Map<BufferGeometry, number>();
  /** The same for the geometries, as they are by themselves. */
  private forms = new Float64Array(MANY * 4);

  /** Calls back for whatever the ray may meet, in their order. */
  sift(objects: readonly Object3D[], ray: Ray, visit: (object: Object3D) => void): void {
    const since = this.begin(objects.length) ? this.until : 0;
    const now = places.look();
    for (let i = this.next(objects, ray, 0, since); i < objects.length; i = this.next(objects, ray, i + 1, since)) visit(objects[i]!);
    this.until = now;
  }

  /** Says whether the balls are still good. */
  private begin(count: number): boolean {
    const { members, geometries } = this;
    // Most of these are no longer there.
    if (geometries.size > count + MANY) {
      geometries.clear();
      members.length = 0;
    }
    if (members.length > count) members.length = count;
    if (this.lines.length < count) {
      const longer = <T extends Int32Array | Uint32Array | Float32Array>(old: T, each = 1): T => {
        const more = new (old.constructor as new (length: number) => T)(count * 2 * each);
        more.set(old);
        return more;
      };
      this.lines = longer(this.lines);
      this.versions = longer(this.versions);
      this.kinds = longer(this.kinds);
      this.balls = longer(this.balls, 4);
    }
    // Anybody may have given a geometry another ball in the meantime.
    let good = true;
    for (const [geometry, kind] of geometries) if (this.measure(geometry, kind)) good = false;
    return good;
  }

  /** Says whether it is not what it was before. */
  private measure(geometry: BufferGeometry, kind: number): boolean {
    if (this.forms.length < kind * 4 + 4) {
      const more = new Float64Array(kind * 8 + 8);
      more.set(this.forms);
      this.forms = more;
    }
    const { forms } = this;
    const at = kind * 4;
    // Nobody knows how far it reaches, so it is never left out.
    if (!geometry.attributes.position) return !Number.isNaN((forms[at + 3] = NaN));
    if (!geometry.boundingSphere) geometry.computeBoundingSphere();
    const { center, radius } = geometry.boundingSphere!;
    const { x, y, z } = center;
    const reach = Math.abs(radius) * (1 + 1e-4) + 1e-6 * center.length();
    if (forms[at] === x && forms[at + 1] === y && forms[at + 2] === z && forms[at + 3] === reach) return false;
    forms[at] = x;
    forms[at + 1] = y;
    forms[at + 2] = z;
    forms[at + 3] = reach;
    return true;
  }

  /** Writes down what has to be known about one of them. */
  private meet(i: number, object: Object3D): void {
    this.members[i] = object;
    const { _line: line } = object;
    this.lines[i] = object.raycast === usual ? line : ASKED;
    if (line < 0 || object.raycast !== usual) return;
    this.versions[i] = places.shapes[line]!;
    const { geometry } = object as Mesh;
    let kind = this.geometries.get(geometry);
    if (kind === undefined) {
      this.geometries.set(geometry, (kind = this.geometries.size));
      this.measure(geometry, kind);
    }
    this.kinds[i] = kind;
    this.stand(i, line);
  }

  /** Works out where the ball around one of them is in the world. */
  private stand(i: number, line: number): void {
    const { forms, balls } = this;
    const { numbers: n, worlds: w } = places;
    const at = this.kinds[i]! * 4;
    const x = forms[at]!;
    const y = forms[at + 1]!;
    const z = forms[at + 2]!;
    let cx: number;
    let cy: number;
    let cz: number;
    let size: number;
    if ((places.flags[line]! & (DRAWN | LIMB)) === DRAWN) {
      const p = line * PLACE;
      cx = n[p]! * x + n[p + 4]! * y + n[p + 8]! * z + n[p + 3]! + n[p + 12]!;
      cy = n[p + 1]! * x + n[p + 5]! * y + n[p + 9]! * z + n[p + 7]! + n[p + 13]!;
      cz = n[p + 2]! * x + n[p + 6]! * y + n[p + 10]! * z + n[p + 11]! + n[p + 14]!;
      size = places.sizes[line]!;
    } else {
      const p = line * WORLD;
      cx = w[p]! * x + w[p + 3]! * y + w[p + 6]! * z + w[p + 9]!;
      cy = w[p + 1]! * x + w[p + 4]! * y + w[p + 7]! * z + w[p + 10]!;
      cz = w[p + 2]! * x + w[p + 5]! * y + w[p + 8]! * z + w[p + 11]!;
      const a = w[p]! ** 2 + w[p + 1]! ** 2 + w[p + 2]! ** 2;
      const b = w[p + 3]! ** 2 + w[p + 4]! ** 2 + w[p + 5]! ** 2;
      const c = w[p + 6]! ** 2 + w[p + 7]! ** 2 + w[p + 8]! ** 2;
      size = Math.sqrt(Math.max(a, b, c));
    }
    balls[i * 4] = cx;
    balls[i * 4 + 1] = cy;
    balls[i * 4 + 2] = cz;
    // Far from the middle of the world these numbers are coarse. The thing itself is asked with exact ones in the end.
    balls[i * 4 + 3] = forms[at + 3]! * size + 3e-7 * (Math.abs(cx) + Math.abs(cy) + Math.abs(cz));
  }

  /** The number of the first from `i` on that cannot be left out. */
  private next(objects: readonly Object3D[], { origin, direction }: Ray, i: number, since: number): number {
    const { members, lines, versions, balls } = this;
    const { flags, shapes, moved } = places;
    const { x: ox, y: oy, z: oz } = origin;
    const { x: dx, y: dy, z: dz } = direction;
    for (; i < objects.length; i++) {
      // For `===` a browser first looks at both of them to see what they are, and to go there is just what has to be avoided.
      if (!Object.is(members[i], objects[i])) this.meet(i, objects[i]!);
      let line = lines[i]!;
      if (line === ASKED) return i;
      if (line < 0 || shapes[line] !== versions[i]) {
        this.meet(i, objects[i]!);
        line = lines[i]!;
        if (line < 0) return i;
      }
      // Something is in it, or somebody has a hand in its matrix.
      if ((flags[line]! & PLAIN) === 0) return i;
      if (moved[line]! > since) this.stand(i, line);
      const x = balls[i * 4]! - ox;
      const y = balls[i * 4 + 1]! - oy;
      const z = balls[i * 4 + 2]! - oz;
      const reach = balls[i * 4 + 3]!;
      const away = x * x + y * y + z * z;
      const along = x * dx + y * dy + z * dz;
      // What is not a number is never larger, so it is not left out.
      if (!(away - (along > 0 ? along * along : 0) > reach * reach + away * 1e-9)) return i;
    }
    return i;
  }
}

/** By the list itself. The computer may throw away what is remembered about it whenever it needs the room, so nothing is kept alive by it. */
const flocks = new WeakMap<readonly Object3D[], WeakRef<Flock>>();

/** Calls back for all in a list that a ray may meet. */
export function sift(objects: readonly Object3D[], ray: Ray, visit: (object: Object3D) => void): void {
  if (objects.length < MANY) {
    for (let i = 0; i < objects.length; i++) visit(objects[i]!);
    return;
  }
  let flock = flocks.get(objects)?.deref();
  if (!flock) flocks.set(objects, new WeakRef((flock = new Flock())));
  flock.sift(objects, ray, visit);
}

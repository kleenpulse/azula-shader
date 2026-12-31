import type { Camera } from "./camera.ts";
import type { LOD } from "./lod.ts";
import type { Object3D } from "./object3d.ts";
import { lay, madeOf, place } from "./place.ts";
import { LIMB, NOBODY, PLAIN, places, QUEUED, SQUEEZED, STALE, STALE_WORLD } from "./places.ts";
import { LATER, Walk } from "./walk.ts";

/** Somebody who has a list of what is in a tree, and only wants to hear what is new. */
export interface Reader {
  /** The number of the first piece of news they have not heard, and for which picture they last listened. */
  heard: number;
  last: number;
  /** Nobody has asked them for long. They let go of everything, and begin again if they are ever needed. */
  rest(): void;
}

/** So much news is kept. Whoever has missed more has to look at everything again. */
const MOST = 1 << 16;
/** After so many pictures, whoever has not listened is no longer waited for. */
const PATIENCE = 1000;
const NOTHING: readonly Object3D[] = [];
/** So many lists of children are looked at for every picture, to see whether somebody has changed them by hand, and so many of the children. */
const LOOKS = 512;
const GLANCES = 256;
/** So far up is looked for something that has moved. */
const DEEP = 1000;

/** Whether the list of places believes that a thing is in something else. It would know if somebody had used `add`. */
const isElsewhere = ({ _line: line }: Object3D, { _line: parent }: Object3D): boolean =>
  line >= 0 && places.parents[line] !== parent && places.parents[line] !== NOBODY;

/**
 * Hears of everything that happens in one tree of things, so that a renderer need not go through all of them for every picture and
 * ask each one whether it has changed. A thousand things that nobody has touched cost it nothing.
 */
export class Watch {
  /** Whoever has moved, and with it all that is in it. */
  private moved: Object3D[] = [];
  /** Their lines in the list of places. For most of them that is all one has to know. */
  private lines = new Int32Array(64);
  private settled = 0;
  /** These have a mind of their own: they work out their matrices themselves, or somebody else does. They are asked every time. */
  private readonly restless = new Set<Object3D>();
  /** These look different from afar. */
  private readonly lods = new Set<LOD>();
  /** Whoever has come, gone, or is to be drawn in another way, one after the other. The first of them has this number. */
  private readonly news: Object3D[] = [];
  private first = 0;
  private readonly readers = new Set<Reader>();
  private picture = 0;
  /** Everything that has others in it, and where the counting goes on. */
  private readonly parents = new Set<Object3D>();
  /** In these somebody has changed the list of children by hand. Then it is not enough to ask a thing whose child it is. */
  readonly changed = new Set<Object3D>();
  private round = this.parents.values();
  private readonly patrol = this.walk();

  constructor(readonly top: Object3D) {
    this.takeAll(top);
    this.move(top);
  }

  /** Something is to be drawn in another way, and perhaps all that is in it. */
  tell(object: Object3D): void {
    const { news, readers } = this;
    if (readers.size > 0 && news.length < MOST) news.push(object);
    else this.lose();
  }
  /** What a reader has not heard yet. Null if they have to look at everything. */
  since(reader: Reader): readonly Object3D[] | null {
    const { news, first, readers } = this;
    const known = readers.has(reader) && reader.heard >= first;
    const from = reader.heard - first;
    readers.add(reader);
    reader.heard = first + news.length;
    reader.last = this.picture;
    if (!known) return null;
    return from === news.length ? NOTHING : news.slice(from);
  }

  /** Watches over it from now on. */
  take(object: Object3D): void {
    if (object._watch === this) return;
    object._watch = this;
    const { length } = object.children;
    if (length > 0) this.count(object);
    // Somebody has changed this list by hand while nobody was looking.
    if (object._brood === length) return;
    object._brood = length;
    object._busy();
  }
  /** And over all that is in it, however it has come in there. */
  private takeAll(object: Object3D): void {
    this.take(object);
    const { children, _line: line } = object;
    const isPlain = line >= 0 && (places.flags[line]! & PLAIN) !== 0;
    if (object._brood !== children.length || (isPlain && children.length > 0)) {
      object._brood = children.length;
      object._busy();
    }
    for (let i = 0; i < children.length; i++) this.takeAll(children[i]!);
  }
  welcome(object: Object3D): void {
    this.take(object);
    this.move(object);
    this.tell(object);
  }
  /** Somebody leaves, with all that is in it. */
  dismiss(object: Object3D): void {
    object._watch = null;
    if (object._line >= 0) places.flags[object._line]! &= ~QUEUED;
    this.tell(object);
    // Nobody will count them any more, and somebody may have been taken out of it by hand.
    if (object.children.length !== object._brood) this.lose();
    for (const child of object.children) this.dismiss(child);
  }
  move(object: Object3D): void {
    const line = places.of(object);
    const n = this.moved.push(object);
    if (n > this.lines.length) {
      const more = new Int32Array(n * 2);
      more.set(this.lines);
      this.lines = more;
    }
    this.lines[n - 1] = line;
    places.flags[line]! |= QUEUED;
  }
  mind(object: Object3D): void {
    this.restless.add(object);
  }

  /** It has others in it from now on. */
  count(object: Object3D): void {
    this.parents.add(object);
    if ((object as LOD).isLOD) this.lods.add(object as LOD);
  }
  /**
   * Most people use `add` and `remove`, but some empty the list of children or put something in it themselves. A few lists are looked at
   * for every picture, which are all of them unless the scene is very large.
   */
  private recount(): void {
    const { parents, top } = this;
    if (top.children.length !== top._brood) this.disturb(top);
    for (let looks = Math.min(LOOKS, parents.size); looks > 0; looks--) {
      let object = this.round.next().value;
      if (!object) object = (this.round = parents.values()).next().value;
      if (!object) return;
      const { children } = object;
      const { length } = children;
      // Nobody is in it any more, or it is somewhere else itself.
      if (object._watch !== this || (length === 0 && object._brood === 0)) parents.delete(object);
      // If one has gone and another one has come, it is still the same number. But the one that has come is not known here.
      else if (length !== object._brood || children[length - 1]!._watch !== this) this.disturb(object);
    }
    for (let i = 0; i < GLANCES; i++) {
      const object = this.patrol.next().value;
      if (object) this.disturb(object);
      // Everybody has been looked at. A pass of an effect is one single thing, and there are many of them in a picture.
      else if (object === undefined) return;
    }
  }
  /**
   * Goes past all children, one after the other and without end. The answer is what a stranger is in, if there is one, or a child that has
   * been given or has lost some of its own by hand, and nothing at all after the last.
   */
  private *walk(): Generator<Object3D | null | undefined, never> {
    for (;;) {
      for (const object of this.parents)
        for (let i = 0; i < object.children.length && object._watch === this; i++) {
          const child = object.children[i]!;
          yield child._watch !== this || isElsewhere(child, object) ? object : child._brood !== child.children.length ? child : null;
        }
      yield undefined;
    }
  }
  /** Somebody has changed this list of children by hand. */
  private disturb(object: Object3D): void {
    this.count(object);
    object._brood = object.children.length;
    this.changed.add(object);
    object._busy();
    object.matrixWorldNeedsUpdate = true;
    // Whoever has come in this way does not know it.
    for (const child of object.children) {
      if (child._watch !== this) this.welcome(child);
      else if (isElsewhere(child, object)) child._busy();
    }
    this.lose();
  }
  /** Nobody can say any more what is new. Everybody has to look at everything again. */
  private lose(): void {
    this.first += this.news.length + 1;
    this.news.length = 0;
  }

  /** Brings everything up to date that has moved. Once for every picture. */
  settle(): void {
    this.recount();
    this.forget();
    this.settled = 0;
    this.go();
    for (const object of this.restless) {
      if (object._watch === this && object._isRestless()) object.updateMatrixWorld();
      else this.restless.delete(object);
    }
    // Those may have moved others.
    this.go();
    this.drift();
    this.rest();
  }
  /** Has everything that looks different from afar find out how far away this camera is. */
  view(camera: Camera): void {
    for (const object of this.lods) {
      if (object._watch !== this) this.lods.delete(object);
      else if (object.autoUpdate && object.layers.test(camera.layers)) object.update(camera);
    }
  }
  /** First whatever has others in it, or a mind of its own. */
  private go(): void {
    const { moved } = this;
    for (; this.settled < moved.length; this.settled++) {
      const line = this.lines[this.settled]!;
      const flag = places.flags[line]!;
      if ((flag & PLAIN) !== 0 || ((flag & LIMB) !== 0 && this.isCarried(line))) continue;
      const object = moved[this.settled]!;
      if (object._watch !== this) continue;
      let above = object.parent;
      while (above !== null && !above._queued) above = above.parent;
      // Else it goes along with what is above it.
      if (above !== null) continue;
      if (object._isRestless()) this.restless.add(object);
      const again = object._walk === LATER;
      object._walk ??= LATER;
      object.updateMatrixWorld();
      if (again && object.children.length > 0) object._walk = new Walk(object);
    }
  }
  /** Whether something that it is in has moved as well, as far as the list of places can tell. If in doubt, it is worked out once too often. */
  private isCarried(line: number): boolean {
    const { flags, parents } = places;
    let above = parents[line]!;
    // Whoever changes parents by hand can make a circle of them.
    for (let steps = 0; above >= 0 && steps < DEEP; steps++) {
      if ((flags[above]! & QUEUED) !== 0) return true;
      above = parents[above]!;
    }
    return false;
  }
  /** Then all that is nothing but a thing in a place. One need not even go to the thing for that. */
  private drift(): void {
    const { moved, lines } = this;
    let { flags, parents, marks } = places;
    let from = -2;
    let above = 0;
    for (let i = 0; i < moved.length; i++) {
      const line = lines[i]!;
      const flag = flags[line]!;
      if ((flag & PLAIN) === 0 || (flag & (STALE | STALE_WORLD)) === 0) continue;
      if (parents[line] !== from) {
        from = parents[line]!;
        const { parent } = moved[i]!;
        // Somebody has carried it to another one by hand. Where that is must not be taken for where the first one is.
        if (parent && parent._line !== from) {
          moved[i]!.updateMatrixWorld();
          ({ flags, parents, marks } = places);
          from = -2;
          continue;
        }
        above = parent ? madeOf(parent, from) : 0;
        if (parent) lay(parent, from, above);
      }
      if (from >= 0 && (marks[from]! & SQUEEZED) !== 0) place(moved[i]!, false);
      else places.derive(line, from, above);
    }
  }
  private rest(): void {
    const { moved, lines } = this;
    const { flags } = places;
    let left = 0;
    for (let i = 0; i < moved.length; i++) {
      const line = lines[i]!;
      const flag = flags[line]!;
      if ((flag & PLAIN) === 0 && ((flag & LIMB) === 0 || (flag & (STALE | STALE_WORLD)) !== 0)) {
        const object = moved[i]!;
        if (object._watch !== this) continue;
        // Somebody may have moved it again in the meantime. That is for the next picture.
        if (((flags[line]! & STALE) !== 0 && object.matrixAutoUpdate) || (flags[line]! & STALE_WORLD) !== 0) {
          lines[left] = line;
          moved[left++] = object;
          continue;
        }
      }
      flags[line]! &= ~QUEUED;
    }
    moved.length = left;
  }

  /** Somebody else has already worked out where everything is, and has not said what of it is new. */
  accept(object = this.top): void {
    if (object === this.top) {
      this.recount();
      this.forget();
      for (const { _line: line } of this.moved) places.flags[line]! &= ~QUEUED;
      this.moved.length = 0;
    }
    this.take(object);
    places.write(places.of(object), object.matrixWorld.elements);
    for (const child of object.children) this.accept(child);
  }

  /** Throws away what everybody has heard. */
  private forget(): void {
    const { news, readers } = this;
    this.picture++;
    let least = this.first + news.length;
    for (const reader of readers) {
      if (this.picture - reader.last > PATIENCE) {
        readers.delete(reader);
        reader.rest();
      } else if (reader.heard < least) least = Math.max(reader.heard, this.first);
    }
    if (least === this.first) return;
    news.splice(0, least - this.first);
    this.first = least;
  }
}

/** Who watches over a thing: whoever watches over all that it is part of. */
export function watchOf(object: Object3D): Watch {
  let top = object;
  while (top.parent !== null) top = top.parent;
  return top._watch ?? new Watch(top);
}

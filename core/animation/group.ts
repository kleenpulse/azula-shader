import { generateUUID } from "../math/mathutils.ts";
import { createFinder, findProperty, type Property, type TrackPath, type Turnable } from "./property.ts";

/** Something that a mixer can read and write: one property of one thing, or the same one of several. */
export interface Goal extends Pick<Property, "read" | "write" | "asTurn"> {
  /** Nobody moves it any more. */
  rest?(): void;
}

/** The same property of all things in a group. It is read from the first of them and written to all. */
export class SharedProperty implements Goal {
  private readonly known = new Map<object, Property>();
  /** Those of the things that are in use, in the order of the group. */
  private properties: Property[] = [];
  private turns: Turnable[] | null = null;
  /** What was written last, and how much of it. Whoever joins later begins with that. */
  private said: unknown[] = [];
  private isTurn = false;

  constructor(
    private readonly path: TrackPath,
    private readonly name: string,
    things: readonly object[],
  ) {
    this._arrange(things);
  }

  /** Others are in use from now on. */
  _arrange(things: readonly object[]): void {
    const { known, path, name, said } = this;
    const before = new Set(this.properties);
    this.properties = things.map((thing) => {
      let property = known.get(thing);
      if (!property) known.set(thing, (property = findProperty(createFinder(thing), path, name)));
      if (said.length && !before.has(property)) {
        if (this.isTurn) property.asTurn().set(...(said as [number, number, number, number]));
        else property.write(said, 0, said.length);
      }
      return property;
    });
    this.turns &&= this.properties.map((property) => property.asTurn());
  }
  _forget(thing: object): void {
    this.known.delete(thing);
  }

  read(to: ArrayLike<unknown>, at: number, size: number): void {
    this.properties[0]?.read(to, at, size);
  }
  write(from: ArrayLike<unknown>, at: number, size: number): void {
    const { properties, said } = this;
    said.length = size;
    for (let i = 0; i < size; i++) said[i] = from[at + i];
    for (let i = 0; i < properties.length; i++) properties[i]!.write(from, at, size);
  }
  /** Whoever joins while nothing plays stays as it is. */
  rest(): void {
    this.said = [];
  }
  asTurn(): Turnable {
    this.turns = this.properties.map((property) => property.asTurn());
    return {
      set: (x, y, z, w) => {
        this.isTurn = true;
        this.said = [x, y, z, w];
        for (const turn of this.turns!) turn.set(x, y, z, w);
      },
    };
  }
}

/**
 * Several things that move as one. Hand it to an `AnimationMixer` in the place of the object: one action then plays on all of them. What
 * a track moves has to be there in each. They may come and go while it plays. Whoever joins has what the others have right away, which
 * in three.js is so only for what is moving at that moment.
 */
export class AnimationObjectGroup {
  readonly isAnimationObjectGroup = true;
  /** All that it knows, and whether they are in use. */
  private readonly things = new Map<object, boolean>();
  private readonly properties = new Map<string, SharedProperty>();
  private ownUuid?: string;

  constructor(...things: object[]) {
    for (const thing of things) this.things.set(thing, true);
  }

  /** A name that nothing else has, made when it is asked for the first time. */
  get uuid(): string {
    return (this.ownUuid ??= generateUUID());
  }
  set uuid(uuid: string) {
    this.ownUuid = uuid;
  }

  /** How many things it knows, how many of them are in use, and how many properties of each are moved. */
  get stats(): { objects: { total: number; inUse: number }; bindingsPerObject: number } {
    return { objects: { total: this.things.size, inUse: this.inUse().length }, bindingsPerObject: this.properties.size };
  }

  add(...things: object[]): void {
    // Whoever comes back stands at the end, like somebody new.
    for (const thing of things) if (!this.things.get(thing)) this.things.delete(thing);
    this.change(things, (thing) => this.things.set(thing, true));
  }
  /** They stay as they are at that moment. The group remembers where to find what it moves, for the case that they come back. */
  remove(...things: object[]): void {
    this.change(things, (thing) => this.things.has(thing) && this.things.set(thing, false));
  }
  /** Removes them and remembers nothing. */
  uncache(...things: object[]): void {
    this.change(things, (thing) => {
      this.things.delete(thing);
      for (const property of this.properties.values()) property._forget(thing);
    });
  }

  private inUse(): object[] {
    return Array.from(this.things)
      .filter(([, used]) => used)
      .map(([thing]) => thing);
  }
  private change(things: readonly object[], how: (thing: object) => void): void {
    things.forEach(how);
    const used = this.inUse();
    for (const property of this.properties.values()) property._arrange(used);
  }

  /** For the mixer: the property that a track means, in all of them. */
  _share(path: TrackPath, name: string): SharedProperty {
    let property = this.properties.get(name);
    if (!property) this.properties.set(name, (property = new SharedProperty(path, name, this.inUse())));
    return property;
  }
}

/** Finds what the tracks of a clip mean, below one object or in all things of a group. */
export function goalsOf(root: object): (path: TrackPath, name: string) => Goal {
  if (root instanceof AnimationObjectGroup) return (path, name) => root._share(path, name);
  const find = createFinder(root);
  return (path, name) => findProperty(find, path, name);
}

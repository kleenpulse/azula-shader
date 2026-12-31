import type { Euler } from "../math/euler.ts";
import type { Vector3 } from "../math/vector3.ts";
import { NAME } from "../name.ts";
import type { Material } from "../materials/material.ts";
import type { Object3D } from "../objects/object3d.ts";
import type { Skeleton } from "../objects/skeleton.ts";
import type { Texture } from "../textures/texture.ts";

/** What the name of a track says. In `hero.material[1].opacity`, that is `hero`, `material`, `1` and `opacity`. */
export interface TrackPath {
  nodeName?: string;
  /** Something that belongs to the node, and which of several. */
  objectName?: string;
  objectIndex?: string;
  propertyName: string;
  /** One number of the property alone. */
  propertyIndex?: string;
}

/** Folders are allowed in front and mean nothing. The name of a node may have dots in it. */
const PATH = /^(?:[^[\].:/]+[:/])*([^[\]:/]+)?(?:\.([^[\].:/]+)\[(.+)\])?\.([^[\].:/]+)(?:\[(.+)\])?$/;
/** What can stand between the node and the property without being part of the node's name. */
const BELONGINGS = new Set(["material", "materials", "bones", "map"]);
/** Whoever may write to these could change every object there is. */
const FORBIDDEN = new Set(["__proto__", "constructor", "prototype"]);
const UUID = /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i;

export function parseTrackName(name: string): TrackPath {
  const found = PATH.exec(name);
  if (!found) throw new Error(`${NAME}: the name of a track says whose property it is, as in "arm.quaternion". "${name}" does not.`);
  let [, nodeName, objectName] = found;
  const dot = nodeName?.lastIndexOf(".") ?? -1;
  if (dot >= 0 && BELONGINGS.has(nodeName!.slice(dot + 1))) {
    objectName = nodeName!.slice(dot + 1);
    nodeName = nodeName!.slice(0, dot);
  }
  return { nodeName, objectName, objectIndex: found[3], propertyName: found[4]!, propertyIndex: found[5] };
}

/** The same name without blanks and signs that mean something in the name of a track. */
export const sanitizeNodeName = (name: string): string => name.replace(/\s/g, "_").replace(/[[\].:/]/g, "");

/**
 * Finds things by their names: the root itself if there is none, then the bones of its skeleton, then what is in it, from the top down.
 * All names are written down at the first question, so that a clip with a hundred tracks does not begin a hundred searches.
 */
export function createFinder(root: object): (name: string | undefined) => object | null {
  const top = root as Partial<Object3D> & { skeleton?: Skeleton };
  let known: Map<string, object> | undefined;
  let withIds = false;
  const learn = (key: "name" | "uuid") => {
    for (const child of top.children ?? []) child.traverse((object) => known!.has(object[key]) || known!.set(object[key], object));
  };
  return (name) => {
    if (!name || name === "." || name === top.name) return root;
    if (!known) {
      known = new Map();
      for (const bone of top.skeleton?.bones ?? []) if (bone && !known.has(bone.name)) known.set(bone.name, bone);
      learn("name");
    }
    const found = known.get(name);
    if (found || withIds || !UUID.test(name)) return found ?? null;
    // Only for things that have no name, because every object gets its number when it is asked for it.
    if (name === top.uuid) return root;
    withIds = true;
    learn("uuid");
    return known.get(name) ?? null;
  };
}

export const findNode = (root: object, name: string | undefined): object | null => createFinder(root)(name);

type Holder = Record<string | number, unknown>;
interface Listed {
  fromArray(array: ArrayLike<unknown>, offset?: number): unknown;
  toArray(array: unknown[], offset?: number): unknown;
}

/** Something that a turn can be written to. */
export interface Turnable {
  set(x: number, y: number, z: number, w: number): unknown;
}

const NOTHING = 0;
const ONE = 1;
const LIST = 2;
const THREE = 3;
const OWN = 4;

/** One property of one thing. It is read from lists of numbers and written back to them. */
export class Property {
  readonly value: unknown;
  private readonly how: number;

  constructor(
    private readonly holder: Holder,
    private readonly key: string | number,
  ) {
    const value = (this.value = holder[key]) as Partial<Listed & Vector3 & Euler> | undefined;
    if (value === undefined) this.how = NOTHING;
    else if (value?.isVector3 || value?.isEuler) this.how = THREE;
    else if (value?.fromArray && value.toArray) this.how = OWN;
    else this.how = Array.isArray(value) || ArrayBuffer.isView(value) ? LIST : ONE;
  }

  read(to: ArrayLike<unknown>, at: number, size: number): void {
    const { how, value } = this;
    const out = to as unknown[];
    if (how === ONE) out[at] = this.holder[this.key];
    else if (how === LIST) for (let i = 0; i < Math.min(size, (value as unknown[]).length); i++) out[at + i] = (value as unknown[])[i];
    else if (how === OWN) (value as Listed).toArray(out, at);
    else if (how === THREE) {
      const { x, y, z } = value as Vector3;
      out[at] = x;
      out[at + 1] = y;
      out[at + 2] = z;
    }
  }

  /** For turns: the quaternion itself, so that nobody stands in between. */
  asTurn(): Turnable {
    const quaternion = this.value as (Turnable & { isQuaternion?: boolean }) | undefined;
    return quaternion?.isQuaternion ? quaternion : { set: (...turn) => this.write(turn, 0, 4) };
  }

  write(from: ArrayLike<unknown>, at: number, size: number): void {
    const { how, value } = this;
    if (how === THREE) (value as Vector3).set(from[at] as number, from[at + 1] as number, from[at + 2] as number);
    else if (how === LIST) for (let i = 0; i < Math.min(size, (value as unknown[]).length); i++) (value as unknown[])[i] = from[at + i];
    else if (how === ONE) this.holder[this.key] = from[at];
    else if (how === OWN) {
      (value as Listed).fromArray(from, at);
      // Whoever changes a matrix by hand has to say so.
      if ("isMatrix4" in (value as object) && "matrixWorldNeedsUpdate" in this.holder) this.holder.matrixWorldNeedsUpdate = true;
    }
  }
}

/** What a track writes to if there is nothing of its name. */
const NOBODY = new Property({}, "");

/** What stands between a node and a property: its material, a bone of its skeleton, or whatever else it has under that name. */
function belonging(node: object, name: string, index: string | undefined): Holder | undefined {
  const { skeleton, material, map } = node as { skeleton?: Skeleton; material?: Material | Material[]; map?: Texture };
  let owned = (node as Holder)[name];
  let place: string | number | undefined = index;
  if (name === "materials") owned = Array.isArray(material) ? material : undefined;
  else if (name === "map") owned = map ?? (material as { map?: Texture } | undefined)?.map;
  else if (name === "bones") {
    owned = skeleton?.bones;
    const named = skeleton?.bones.findIndex((bone) => bone?.name === index) ?? -1;
    if (named >= 0) place = named;
  }
  return (place === undefined ? owned : (owned as Holder | undefined)?.[place]) as Holder | undefined;
}

/** Finds the property that a track means. If there is none, the console says so, and what the track says goes nowhere. */
export function findProperty(find: (name: string | undefined) => object | null, path: TrackPath, track: string): Property {
  const lost = (why: string) => {
    console.warn(`${NAME}: the track "${track}" moves nothing, because ${why}.`);
    return NOBODY;
  };
  const { nodeName, objectName, objectIndex, propertyName, propertyIndex } = path;
  for (const name of [objectName, objectIndex, propertyName, propertyIndex]) if (name && FORBIDDEN.has(name)) return lost(`"${name}" must not be changed`);

  const node = find(nodeName);
  if (!node) return lost(`there is no "${nodeName}"`);
  const holder = objectName ? belonging(node, objectName, objectIndex) : (node as Holder);
  if (!holder) return lost(`"${nodeName ?? ""}" has no ${objectName}${objectIndex === undefined ? "" : `[${objectIndex}]`}`);
  const value = holder[propertyName];
  if (value === undefined || value === null) return lost(`what it names has no ${propertyName}`);
  if (propertyIndex === undefined) return new Property(holder, propertyName);
  const { morphTargetDictionary: shapes } = holder as { morphTargetDictionary?: Record<string, number> };
  const place = (propertyName === "morphTargetInfluences" ? shapes?.[propertyIndex] : undefined) ?? propertyIndex;
  if ((value as Holder)[place] === undefined) return lost(`${propertyName} has no "${propertyIndex}"`);
  return new Property(value as Holder, Number.isNaN(Number(place)) ? place : Number(place));
}

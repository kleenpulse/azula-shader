import { AttachedBindMode } from "../constants.ts";
import type { BufferGeometry } from "../geometry/geometry.ts";
import { versionOf } from "../geometry/twins.ts";
import { Matrix4 } from "../math/matrix4.ts";
import { worldOf } from "../objects/place.ts";
import { PLACE, places, WORLD } from "../objects/places.ts";
import type { Skeleton } from "../objects/skeleton.ts";
import type { SkinnedMesh } from "../objects/skinnedmesh.ts";
import { Room } from "./stock.ts";
import { BONES, LINE } from "./table.ts";

/** So many numbers say what one bone does: the rows of a matrix, without the last one, which is the same for all. */
const BONE = 12;
const WIDE = LINE * 4;
/** There is room for so many bones. */
const MOST = BONES * 4096;

/** Where the points of a geometry are that hang on each bone: the middle of a ball around them, and its radius. Below zero if there are none. */
interface Reach {
  balls: Float64Array;
  /** How far each of its other shapes moves a point at most. */
  shapes: number[];
  versions: number[];
  /** For which picture it was made sure that nobody has bent the geometry since. */
  picture: number;
}
interface Stretch {
  first: number;
  count: number;
}
/** What is known of one skin. */
export interface Skin {
  /** Which bones in the list are its own. */
  readonly stretch: Stretch;
  /** The ball around it in the world, as its bones hold it now. */
  readonly ball: Float64Array;
  // What all that was worked out from.
  skeleton: Skeleton | null;
  version: number;
  until: number;
  attached: boolean;
  readonly bind: Float64Array;
  home: boolean;
  reach: Reach | null;
  more: number;
}

const m = new Matrix4();
/** What moves a detached skin once more, and what one bone does. */
const front = new Float64Array(WORLD);
const now = new Float64Array(WORLD);
/** For a bone that is missing. */
const NOWHERE = Float64Array.of(1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0);
/** The balls around the points of every bone in the world. Used again for every skin. */
let around = new Float64Array(64 * 4);

/** Two places one after the other, first the second and then the first. Each is written as three axes and a position. */
function multiply(p: Float64Array, i: number, q: Float64Array, k: number, to: Float64Array): void {
  // prettier-ignore
  const a = p[i]!, b = p[i + 1]!, c = p[i + 2]!, d = p[i + 3]!, e = p[i + 4]!, f = p[i + 5]!, g = p[i + 6]!, h = p[i + 7]!, j = p[i + 8]!;
  // prettier-ignore
  const ax = q[k]!, ay = q[k + 1]!, az = q[k + 2]!, bx = q[k + 3]!, by = q[k + 4]!, bz = q[k + 5]!,
    cx = q[k + 6]!, cy = q[k + 7]!, cz = q[k + 8]!, x = q[k + 9]!, y = q[k + 10]!, z = q[k + 11]!;
  const tx = p[i + 9]!;
  const ty = p[i + 10]!;
  const tz = p[i + 11]!;
  to[0] = a * ax + d * ay + g * az;
  to[1] = b * ax + e * ay + h * az;
  to[2] = c * ax + f * ay + j * az;
  to[3] = a * bx + d * by + g * bz;
  to[4] = b * bx + e * by + h * bz;
  to[5] = c * bx + f * by + j * bz;
  to[6] = a * cx + d * cy + g * cz;
  to[7] = b * cx + e * cy + h * cz;
  to[8] = c * cx + f * cy + j * cz;
  to[9] = a * x + d * y + g * z + tx;
  to[10] = b * x + e * y + h * z + ty;
  to[11] = c * x + f * y + j * z + tz;
}

/**
 * What the bones of every skin do, in one long list that the shaders read. For each bone it says where a point of the geometry goes
 * in the world, as seen from the middle of the mesh. So for a shader a skin is nothing but a thing with a place of its own for every
 * point, and a crowd of people who all move in another way can be drawn in one go.
 */
export class Skins {
  numbers = new Float32Array(WIDE);
  /** When each line of it was written, as `Places` counts. */
  rows = new Float64Array(1);
  private readonly room = new Room(MOST);
  private picture = 0;
  private readonly gone = new FinalizationRegistry<Stretch>(({ first, count }) => count && this.room.give(first, count));

  /** How many bones there are. */
  get count(): number {
    return this.room.end;
  }

  /** The ball around a skin in the world: its middle and its radius. */
  ballOf(mesh: SkinnedMesh): Float64Array {
    return (mesh._skin ?? this.follow(mesh)).ball;
  }
  /** Another picture begins. */
  begin(): void {
    this.picture++;
  }

  /** Looks where the bones of a mesh are now. Whoever looks at places hears of it as if the mesh had moved. */
  follow(mesh: SkinnedMesh): Skin {
    const { skeleton, geometry, morphTargetInfluences } = mesh;
    const line = places.of(mesh);
    skeleton.update();
    const skin = (mesh._skin ??= this.welcome(mesh));
    const attached = mesh.bindMode === AttachedBindMode;
    const reach = reachOf(geometry, this.picture);
    let more = 0;
    if (morphTargetInfluences) for (let i = 0; i < reach.shapes.length; i++) more += Math.abs(morphTargetInfluences[i] ?? 0) * reach.shapes[i]!;
    let same = skin.skeleton === skeleton && skin.version === skeleton.version && places.moved[line]! <= skin.until;
    same = same && skin.attached === attached && skin.reach === reach && skin.more === more;
    const { elements } = mesh.bindMatrix;
    for (let i = 0; i < WORLD; i++) {
      const value = elements[i + ((i / 3) | 0)]!;
      if (skin.bind[i] === value) continue;
      skin.bind[i] = value;
      same = false;
    }
    if (same) return skin;
    skin.skeleton = skeleton;
    skin.version = skeleton.version;
    skin.attached = attached;
    skin.reach = reach;
    skin.more = more;
    skin.home = skin.bind.every((value, i) => value === NOWHERE[i]);
    this.write(mesh, skin, line);
    places.note(line, skin.stretch.first);
    places.touch(line);
    skin.until = places.look();
    return skin;
  }

  private welcome(mesh: SkinnedMesh): Skin {
    const stretch = { first: 0, count: 0 };
    // It must not hold on to the mesh, or that would never be gone.
    this.gone.register(mesh, stretch);
    const [ball, bind] = [new Float64Array(4), new Float64Array(WORLD)];
    return { stretch, ball, skeleton: null, version: -1, until: 0, attached: true, bind, home: false, reach: null, more: 0 };
  }

  private write(mesh: SkinnedMesh, { stretch, attached, home, bind, ball, reach, more }: Skin, line: number): void {
    const { _lines, _backs } = mesh.skeleton;
    const count = _lines.length;
    if (count !== stretch.count) this.settle(stretch, count);
    const { numbers: n, worlds } = places;
    const middle = line * PLACE;
    const x = n[middle + 3]! + n[middle + 12]!;
    const y = n[middle + 7]! + n[middle + 13]!;
    const z = n[middle + 11]! + n[middle + 14]!;
    if (!attached) {
      // Then the bones are not in the world but where the mesh was bound.
      const { elements } = m.copy(mesh.bindMatrix).invert().premultiply(worldOf(mesh));
      for (let i = 0; i < WORLD; i++) front[i] = elements[i + ((i / 3) | 0)]!;
    }
    if (around.length < count * 4) around = new Float64Array(count * 8);

    const { numbers } = this;
    const { balls } = reach!;
    // prettier-ignore
    let left = Infinity, right = -Infinity, low = Infinity, high = -Infinity, near = Infinity, far = -Infinity;
    let across = stretch.first % BONES;
    let at = Math.floor(stretch.first / BONES) * WIDE + across * BONE;
    for (let i = 0; i < count; i++) {
      const joint = _lines[i]!;
      multiply(joint < 0 ? NOWHERE : worlds, joint < 0 ? 0 : joint * WORLD, _backs, i * WORLD, now);
      if (!home) multiply(now, 0, bind, 0, now);
      if (!attached) multiply(front, 0, now, 0, now);
      // prettier-ignore
      const ax = now[0]!, ay = now[1]!, az = now[2]!, bx = now[3]!, by = now[4]!, bz = now[5]!,
        cx = now[6]!, cy = now[7]!, cz = now[8]!, tx = now[9]! - x, ty = now[10]! - y, tz = now[11]! - z;
      numbers[at] = ax;
      numbers[at + 1] = bx;
      numbers[at + 2] = cx;
      numbers[at + 3] = tx;
      numbers[at + 4] = ay;
      numbers[at + 5] = by;
      numbers[at + 6] = cy;
      numbers[at + 7] = ty;
      numbers[at + 8] = az;
      numbers[at + 9] = bz;
      numbers[at + 10] = cz;
      numbers[at + 11] = tz;
      at += BONE;
      if (++across === BONES) {
        across = 0;
        at += WIDE - BONES * BONE;
      }

      const own = i * 4;
      const radius = own < balls.length ? balls[own + 3]! : -1;
      around[own + 3] = radius;
      if (radius < 0) continue;
      const u = balls[own]!;
      const v = balls[own + 1]!;
      const w = balls[own + 2]!;
      const px = ax * u + bx * v + cx * w + tx;
      const py = ay * u + by * v + cy * w + ty;
      const pz = az * u + bz * v + cz * w + tz;
      const a = ax * ax + ay * ay + az * az;
      const b = bx * bx + by * by + bz * bz;
      const c = cx * cx + cy * cy + cz * cz;
      const r = (radius + more) * Math.sqrt(a > b ? (a > c ? a : c) : b > c ? b : c);
      around[own] = px;
      around[own + 1] = py;
      around[own + 2] = pz;
      around[own + 3] = r;
      if (px - r < left) left = px - r;
      if (px + r > right) right = px + r;
      if (py - r < low) low = py - r;
      if (py + r > high) high = py + r;
      if (pz - r < near) near = pz - r;
      if (pz + r > far) far = pz + r;
    }
    const when = places.look();
    for (let row = Math.floor(stretch.first / BONES); row * BONES < stretch.first + count; row++) this.rows[row] = when;

    // Every point lies between the places where its bones would have it, so one ball around all of theirs is enough.
    const u = left > right ? 0 : (left + right) / 2;
    const v = left > right ? 0 : (low + high) / 2;
    const w = left > right ? 0 : (near + far) / 2;
    let radius = 0;
    for (let i = 0; i < count * 4; i += 4) {
      const r = around[i + 3]!;
      if (r < 0) continue;
      const a = around[i]! - u;
      const b = around[i + 1]! - v;
      const c = around[i + 2]! - w;
      const reaches = Math.sqrt(a * a + b * b + c * c) + r;
      if (reaches > radius) radius = reaches;
    }
    ball[0] = u + x;
    ball[1] = v + y;
    ball[2] = w + z;
    ball[3] = radius;
  }

  /** Finds a place for so many bones. */
  private settle(stretch: Stretch, count: number): void {
    const { room } = this;
    if (stretch.count) room.give(stretch.first, stretch.count);
    stretch.first = Math.max(room.take(count), 0);
    stretch.count = count;
    const lines = Math.ceil(room.end / BONES);
    if (lines <= this.rows.length) return;
    const more = Math.max(lines, this.rows.length * 2);
    const { numbers, rows } = this;
    this.numbers = new Float32Array(more * WIDE);
    this.numbers.set(numbers);
    this.rows = new Float64Array(more);
    this.rows.set(rows);
  }
}

/** All renderers share them, as they share the places. */
export const skins = new Skins();

const reaches = new WeakMap<BufferGeometry, Reach>();

/** Looks once which points hang on which bone. */
function reachOf(geometry: BufferGeometry, picture: number): Reach {
  const known = reaches.get(geometry);
  if (known?.picture === picture) return known;
  const { position, skinIndex, skinWeight } = geometry.attributes;
  const others = geometry.morphAttributes.position ?? [];
  const versions = [position, skinIndex, skinWeight, ...others].map((a) => (a ? versionOf(a) : 0));
  if (known && known.versions.length === versions.length && known.versions.every((v, i) => v === versions[i])) {
    known.picture = picture;
    return known;
  }
  const boxes: number[] = [];
  const each = (visit: (bone: number, x: number, y: number, z: number) => void): void => {
    if (!position || !skinIndex || !skinWeight) return;
    for (let i = 0; i < position.count; i++) {
      const [x, y, z] = [position.getX(i), position.getY(i), position.getZ(i)];
      for (let k = 0; k < skinIndex.itemSize; k++) if (skinWeight.getComponent(i, k) !== 0) visit(skinIndex.getComponent(i, k), x, y, z);
    }
  };
  each((bone, x, y, z) => {
    const at = bone * 6;
    while (boxes.length <= at) boxes.push(Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity);
    [x, y, z].forEach((c, i) => {
      boxes[at + i] = Math.min(boxes[at + i]!, c);
      boxes[at + 3 + i] = Math.max(boxes[at + 3 + i]!, c);
    });
  });
  const balls = new Float64Array((boxes.length / 6) * 4).fill(-1);
  for (let bone = 0; bone * 4 < balls.length; bone++) for (let i = 0; i < 3; i++) balls[bone * 4 + i] = (boxes[bone * 6 + i]! + boxes[bone * 6 + 3 + i]!) / 2;
  each((bone, x, y, z) => {
    const at = bone * 4;
    balls[at + 3] = Math.max(balls[at + 3]!, Math.hypot(x - balls[at]!, y - balls[at + 1]!, z - balls[at + 2]!));
  });
  const shapes = others.map((shape) => {
    let most = 0;
    for (let i = 0; i < shape.count; i++) {
      const [x, y, z] = geometry.morphTargetsRelative ? [0, 0, 0] : [position!.getX(i), position!.getY(i), position!.getZ(i)];
      most = Math.max(most, Math.hypot(shape.getX(i) - x, shape.getY(i) - y, shape.getZ(i) - z));
    }
    return most;
  });
  const reach = { balls, shapes, versions, picture };
  reaches.set(geometry, reach);
  return reach;
}

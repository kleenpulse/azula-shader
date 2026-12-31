import { BackSide, DoubleSide, FrontSide, type Side } from "../constants.ts";
import { BufferAttribute, type TypedArray } from "../geometry/attribute.ts";
import { Numbers, treeOf } from "../geometry/bvh.ts";
import type { BufferGeometry, GeometryGroup } from "../geometry/geometry.ts";
import { Matrix4 } from "../math/matrix4.ts";
import { Ray } from "../math/ray.ts";
import { Sphere } from "../math/sphere.ts";
import { Triangle } from "../math/triangle.ts";
import { Vector2 } from "../math/vector2.ts";
import { Vector3 } from "../math/vector3.ts";
import { Vector4 } from "../math/vector4.ts";
import type { Materials } from "./drawable.ts";
import type { InstancedMesh } from "./instancedmesh.ts";
import type { Mesh } from "./mesh.ts";
import { worldOf } from "./place.ts";
import type { Intersection, Raycaster } from "./raycaster.ts";
import type { SkinnedMesh } from "./skinnedmesh.ts";

// All that follows is about the one mesh that is being searched, and is used again for the next.

/** Where the mesh is in the world, and the way back. */
const world = new Matrix4();
const home = new Matrix4();
/** Where all copies of it are together. */
const base = new Matrix4();
/** The ray as seen from the mesh, and where it begins in the world. */
const ray = new Ray();
const eye = new Vector3();
/** The axis that this ray follows most, and the other two in the order in which a triangle still faces the same way. */
let kx = 0;
let ky = 1;
let kz = 2;
/** Where it begins, and which way it goes, along these axes. */
let ox = 0;
let oy = 0;
let oz = 0;
let dx = 0;
let dy = 0;
let dz = 1;
/** How far it gets along the other two for every step along the first, and how many steps make one along the first. */
let sx = 0;
let sy = 0;
let sz = 1;

const points = new Numbers();
let corners: TypedArray | null = null;
/** The corner with which the first triangle of its tree begins. */
let first = 0;

/** What has one material: the triangles whose first corner lies between two numbers. */
interface Part {
  start: number;
  end: number;
  side: Side;
  materialIndex: number;
}
const parts: Part[] = [];
let used = 0;
const WHOLE: GeometryGroup[] = [{ start: 0, count: Infinity }];

/** Only these distances count, and only the nearest hit if `single`: the nearest so far is at `best`. */
let near = 0;
let far = 0;
let single = false;
let best = 0;
/** The triangles that are hit. Sorted, they are in the order in which they are drawn. */
const found: number[] = [];
const PART = 2 ** 32;
const ascending = (a: number, b: number) => a - b;

/** So far does the ray get in the world while it goes one unit in the mesh, and so much may be lost to rounding on the way. */
let speed = 1;
let room = 0;

const ball = new Sphere();
const spot = new Vector3();
const place = new Vector3();
const va = new Vector3();
const vb = new Vector3();
const vc = new Vector3();
const value = new Vector4();
const shift = new Vector4();
const other = new Vector4();

/** A distance in the world as one in the mesh. Rather too far than too near. */
const within = (distance: number) => ((distance + room) / speed) * (1 + 1e-7);

/** Whether a place on the ray is farther away from a triangle, along one axis, than can be put down to rounding. */
function strays(a: number, b: number, c: number, axis: number, from: number, way: number): boolean {
  const p = points.at(a, axis) - from;
  const q = points.at(b, axis) - from;
  const r = points.at(c, axis) - from;
  const low = Math.min(p, q, r);
  const high = Math.max(p, q, r);
  const slack = 1e-8 * Math.max(-low, high);
  return !(way >= low - slack && way <= high + slack);
}

/**
 * How far along the ray a triangle is met, or −1. Seen from a side that is not drawn, it is not there.
 * Sven Woop, Carsten Benthin and Ingo Wald, "Watertight Ray/Triangle Intersection": where two triangles share an edge, no ray slips
 * through between them.
 */
function strike(corner: number, side: Side): number {
  const from = corners ? corners[corner]! : corner;
  const b = corners ? corners[corner + 1]! : corner + 1;
  const to = corners ? corners[corner + 2]! : corner + 2;
  const a = side === BackSide ? to : from;
  const c = side === BackSide ? from : to;
  const az = points.at(a, kz) - oz;
  const bz = points.at(b, kz) - oz;
  const cz = points.at(c, kz) - oz;
  // How far each corner lies beside the ray.
  const ax = points.at(a, kx) - ox - sx * az;
  const ay = points.at(a, ky) - oy - sy * az;
  const bx = points.at(b, kx) - ox - sx * bz;
  const by = points.at(b, ky) - oy - sy * bz;
  const cx = points.at(c, kx) - ox - sx * cz;
  const cy = points.at(c, ky) - oy - sy * cz;
  // On which side of each edge the ray goes by: always the same one if it goes through.
  const u = cx * by - cy * bx;
  const v = ax * cy - ay * cx;
  const w = bx * ay - by * ax;
  if ((u < 0 || v < 0 || w < 0) && (side !== DoubleSide || u > 0 || v > 0 || w > 0)) return -1;
  const all = u + v + w;
  if (all === 0) return -1;
  const t = (sz * (u * az + v * bz + w * cz)) / all;
  // A ray that runs along a triangle, not through it, divides next to nothing by next to nothing, and that can be anything.
  if (!(t >= 0) || strays(a, b, c, kx, ox, t * dx) || strays(a, b, c, ky, oy, t * dy) || strays(a, b, c, kz, oz, t * dz)) return -1;
  return t;
}

/** How far away a place on the ray is in the world. It is left in `spot` as seen from the mesh, and in `place` as seen from the world. */
function measure(t: number): number {
  return eye.distanceTo(place.copy(ray.at(t, spot)).applyMatrix4(world));
}

function attempt(part: number, corner: number): void {
  const t = strike(corner, parts[part]!.side);
  if (t < 0) return;
  const distance = measure(t);
  if (distance < near || distance > far) return;
  const key = part * PART + corner;
  if (!single) found.push(key);
  else if (distance < best || (distance === best && key < (found[0] ?? 0))) {
    best = distance;
    found[0] = key;
  }
}

/** For the tree: tries a triangle, and says how far to look for others. */
function look(triangle: number): number {
  const corner = first + triangle * 3;
  for (let i = 0; i < used; i++) if (corner >= parts[i]!.start && corner < parts[i]!.end) attempt(i, corner);
  return within(single ? Math.min(far, best) : far);
}

/** One part for a mesh with one material, otherwise one for each group. */
function divide({ index, attributes, groups, drawRange }: BufferGeometry, material: Materials): void {
  const several = Array.isArray(material);
  const { count } = index ?? attributes.position!;
  used = 0;
  for (const group of several ? groups : WHOLE) {
    const { materialIndex = 0 } = group;
    const own = several ? material[materialIndex] : material;
    const start = Math.max(group.start, drawRange.start);
    const end = Math.min(count, group.start + group.count, drawRange.start + drawRange.count);
    if (!own || start >= end) continue;
    const part = (parts[used++] ??= { start, end, side: FrontSide, materialIndex });
    part.start = start;
    part.end = end;
    part.side = own.side;
    part.materialIndex = materialIndex;
  }
}

/** Where the points of a mesh are that its shapes or its bones have moved. */
const bent = new BufferAttribute(new Float64Array(0), 3);
function bend(mesh: Mesh, count: number): BufferAttribute {
  if (bent.array.length < count * 3) bent.array = new Float64Array(count * 3);
  for (let i = 0; i < count; i++) mesh.getVertexPosition(i, spot).toArray(bent.array, i * 3);
  // An index may name points that are not there.
  bent.array.fill(NaN, count * 3);
  return bent;
}

/** What an attribute says about a point, with all that the other shapes of the mesh and its bones do to it. Is left in `value`. */
function tell(mesh: Mesh, name: string, index: number): Vector4 {
  const { geometry, morphTargetInfluences: influences } = mesh;
  const shapes = geometry.morphAttributes[name];
  value.fromBufferAttribute(geometry.attributes[name]!, index);
  if (shapes && influences) {
    shift.set(0, 0, 0, 0);
    for (let i = 0; i < shapes.length; i++) {
      if (!influences[i]) continue;
      other.fromBufferAttribute(shapes[i]!, index);
      shift.addScaledVector(geometry.morphTargetsRelative ? other : other.sub(value), influences[i]!);
    }
    value.add(shift);
  }
  if (name !== "normal" || !("isSkinnedMesh" in mesh)) return value;
  value.w = 0;
  return (mesh as SkinnedMesh).applyBoneTransform(index, value);
}

/** The same for a place in a triangle, given how much of each corner there is in it. */
function mix<T extends Vector2 | Vector3>(mesh: Mesh, name: string, { a, b, c }: { a: number; b: number; c: number }, share: Vector3, target: T): T {
  target.addScaledVector(tell(mesh, name, a), share.x);
  target.addScaledVector(tell(mesh, name, b), share.y);
  target.addScaledVector(tell(mesh, name, c), share.z);
  return target;
}

function describe(mesh: Mesh, { side, materialIndex }: Part, corner: number): Intersection {
  const { uv, uv1, normal } = mesh.geometry.attributes;
  const distance = measure(strike(corner, side));
  const a = corners ? corners[corner]! : corner;
  const b = corners ? corners[corner + 1]! : corner + 1;
  const c = corners ? corners[corner + 2]! : corner + 2;
  va.set(points.at(a, 0), points.at(a, 1), points.at(a, 2));
  vb.set(points.at(b, 0), points.at(b, 1), points.at(b, 2));
  vc.set(points.at(c, 0), points.at(c, 1), points.at(c, 2));
  const face = { a, b, c, normal: Triangle.getNormal(va, vb, vc, new Vector3()), materialIndex };
  const barycoord = new Vector3();
  Triangle.getBarycoord(spot, va, vb, vc, barycoord);
  const hit: Intersection = { distance, point: place.clone(), object: mesh, face, faceIndex: Math.floor(corner / 3), barycoord };
  if (uv) hit.uv = mix(mesh, "uv", face, barycoord, new Vector2());
  if (uv1) hit.uv1 = mix(mesh, "uv1", face, barycoord, new Vector2());
  if (normal) {
    hit.normal = mix(mesh, "normal", face, barycoord, new Vector3());
    // Towards the one who looks, also from behind.
    if (hit.normal.dot(ray.direction) > 0) hit.normal.negate();
  }
  return hit;
}

/**
 * Whether the ray goes by the ball around a mesh for certain: by more than can be put down to rounding. That is so for most meshes in a
 * scene, and then nothing else has to be worked out.
 */
function passes({ center, radius }: Sphere, { origin, direction }: Ray, from: number): boolean {
  const { x, y, z } = center;
  const e = world.elements;
  if (e[3] * x + e[7] * y + e[11] * z + e[15] !== 1) return false;
  // From where the ray begins to count to the middle of the ball.
  const cx = e[0] * x + e[4] * y + e[8] * z + e[12] - origin.x - from * direction.x;
  const cy = e[1] * x + e[5] * y + e[9] * z + e[13] - origin.y - from * direction.y;
  const cz = e[2] * x + e[6] * y + e[10] * z + e[14] - origin.z - from * direction.z;
  const away = cx * cx + cy * cy + cz * cz;
  const along = Math.max(0, cx * direction.x + cy * direction.y + cz * direction.z);
  return away - along * along > (radius * world.getMaxScaleOnAxis()) ** 2 * (1 + 1e-6) + away * 1e-9;
}

/** Whether the ray gets into the ball around the mesh, not too near and not too far. */
function approach(sphere: Sphere, sight: Ray, skinned: boolean): boolean {
  if (passes(sphere, sight, skinned ? 0 : near)) return false;
  ball.copy(sphere).applyMatrix4(world);
  // The skin may have been moved since its ball was made, so the distance says nothing.
  if (skinned) return sight.intersectsSphere(ball);
  ray.copy(sight).at(near, ray.origin);
  if (ball.containsPoint(ray.origin)) return true;
  if (!ray.intersectSphere(ball, spot)) return false;
  const gap = ray.origin.distanceToSquared(spot);
  // One point that is not a number makes such a ball. Then all triangles are asked, because the others may still be hit.
  return !(gap > (far - near) ** 2 || near + Math.sqrt(gap) > best * (1 + 1e-9));
}

/** Adds what the ray meets on a mesh that stands at `world`. */
function search(mesh: Mesh, raycaster: Raycaster, hits: Intersection[]): void {
  const { geometry, material } = mesh;
  const { index, morphAttributes } = geometry;
  const { position } = geometry.attributes;
  if (!position || material === undefined) return;
  const skinned = "isSkinnedMesh" in mesh;
  const bounds = skinned ? (mesh as SkinnedMesh) : geometry;
  if (!bounds.boundingSphere) bounds.computeBoundingSphere();
  if (!approach(bounds.boundingSphere!, raycaster.ray, skinned)) return;

  ray.copy(raycaster.ray).applyMatrix4(home.copy(world).invert());
  if (bounds.boundingBox && !ray.intersectsBox(bounds.boundingBox)) return;
  const { origin, direction } = ray;
  speed = value.set(direction.x, direction.y, direction.z, 0).applyMatrix4(world).length();
  // Something that is squeezed flat has no way back into it.
  if (!(speed > 0)) return;
  eye.copy(raycaster.ray.origin);
  room = 1e-9 * (eye.length() + place.setFromMatrixPosition(world).length());
  room += place.copy(origin).applyMatrix4(world).distanceTo(eye);

  const x = Math.abs(direction.x);
  const y = Math.abs(direction.y);
  const z = Math.abs(direction.z);
  kz = x >= y && x >= z ? 0 : y >= z ? 1 : 2;
  const turned = direction.getComponent(kz) < 0;
  kx = (kz + (turned ? 2 : 1)) % 3;
  ky = (kz + (turned ? 1 : 2)) % 3;
  ox = origin.getComponent(kx);
  oy = origin.getComponent(ky);
  oz = origin.getComponent(kz);
  dx = direction.getComponent(kx);
  dy = direction.getComponent(ky);
  dz = direction.getComponent(kz);
  sx = dx / dz;
  sy = dy / dz;
  sz = 1 / dz;

  divide(geometry, material);
  if (!used) return;
  const moved = skinned || (morphAttributes.position?.length && mesh.morphTargetInfluences?.some(Boolean));
  points.from(moved ? bend(mesh, position.count) : position);
  corners = index ? index.array : null;
  found.length = 0;
  let tree = moved ? null : treeOf(geometry);
  if (tree) ({ first } = tree);
  // A group may begin in the middle of what is one triangle for the tree.
  for (let i = 0; i < used; i++) if ((parts[i]!.start - first) % 3) tree = null;
  if (tree) tree.cast(ray, Math.max(0, ((near - room) / speed) * (1 - 1e-7)), within(Math.min(far, best)), look);
  else for (let i = 0; i < used; i++) for (let corner = parts[i]!.start; corner < parts[i]!.end; corner += 3) attempt(i, corner);
  found.sort(ascending);
  for (let i = 0; i < found.length; i++) hits.push(describe(mesh, parts[Math.floor(found[i]! / PART)]!, found[i]! % PART));

  // The last ray must not keep a model alive that is gone.
  points.from(bent);
  corners = null;
}

function begin(raycaster: Raycaster): void {
  ({ near, far, firstHitOnly: single } = raycaster);
  best = Infinity;
}

/** Adds to `hits` where the ray meets a mesh. */
export function pickMesh(mesh: Mesh, raycaster: Raycaster, hits: Intersection[]): void {
  begin(raycaster);
  world.copy(worldOf(mesh));
  search(mesh, raycaster, hits);
}

/** The same for all copies of an `InstancedMesh`. With `firstHitOnly` it is the nearest of all of them. */
export function pickCopies(mesh: InstancedMesh, raycaster: Raycaster, hits: Intersection[]): void {
  if (!mesh.boundingSphere) mesh.computeBoundingSphere();
  if (!raycaster.ray.intersectsSphere(ball.copy(mesh.boundingSphere!).applyMatrix4(base.copy(worldOf(mesh))))) return;
  begin(raycaster);
  const before = hits.length;
  for (let i = 0; i < mesh.count; i++) {
    const from = hits.length;
    mesh.getMatrixAt(i, world).premultiply(base);
    search(mesh, raycaster, hits);
    for (let k = from; k < hits.length; k++) hits[k]!.instanceId = i;
    // Only what is nearer than all before it has been added.
    if (single && from > before && hits.length > from) hits[before] = hits.pop()!;
  }
}

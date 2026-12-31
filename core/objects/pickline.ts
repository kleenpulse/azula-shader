import { Matrix4 } from "../math/matrix4.ts";
import { Ray } from "../math/ray.ts";
import { Sphere } from "../math/sphere.ts";
import { Vector3 } from "../math/vector3.ts";
import type { Line } from "./line.ts";
import { worldOf } from "./place.ts";
import type { Points } from "./points.ts";
import type { Intersection, Raycaster } from "./raycaster.ts";

const ball = new Sphere();
/** Where the line or the points are in the world, and the way back. */
const world = new Matrix4();
const home = new Matrix4();
/** The ray as seen from what is being searched. */
const ray = new Ray();
const from = new Vector3();
const to = new Vector3();
const onRay = new Vector3();
const onLine = new Vector3();

/** Whether the ray comes near enough to the ball around something to look closer. */
function approach(object: Line | Points, raycaster: Raycaster, threshold: number): boolean {
  const { geometry } = object;
  if (!geometry.boundingSphere) geometry.computeBoundingSphere();
  ball.copy(geometry.boundingSphere!).applyMatrix4(world.copy(worldOf(object)));
  ball.radius += threshold;
  if (!geometry.attributes.position || !raycaster.ray.intersectsSphere(ball)) return false;
  ray.copy(raycaster.ray).applyMatrix4(home.copy(world).invert());
  return true;
}

/** Adds to `hits` where the ray passes close by a line: once for every piece of it. */
export function pickLine(line: Line, raycaster: Raycaster, hits: Intersection[]): void {
  const { threshold } = raycaster.params.Line;
  if (!approach(line, raycaster, threshold)) return;
  const { geometry } = line;
  const { index, drawRange } = geometry;
  const position = geometry.attributes.position!;
  const close = (threshold / world.getMaxScaleOnAxis()) ** 2;
  const start = Math.max(0, drawRange.start);
  const end = Math.min((index ?? position).count, drawRange.start + drawRange.count);
  const step = "isLineSegments" in line ? 2 : 1;
  const last = "isLineLoop" in line ? end : end - 1;
  for (let i = start; i < last; i += step) {
    const next = i + 1 < end ? i + 1 : start;
    from.fromBufferAttribute(position, index ? index.getX(i) : i);
    to.fromBufferAttribute(position, index ? index.getX(next) : next);
    if (!(ray.distanceSqToSegment(from, to, onRay, onLine) <= close)) continue;
    const distance = raycaster.ray.origin.distanceTo(onRay.applyMatrix4(world));
    if (distance < raycaster.near || distance > raycaster.far) continue;
    const point = onLine.clone().applyMatrix4(world);
    hits.push({ distance, point, object: line, index: i, face: null, faceIndex: null, barycoord: null });
  }
}

/** Adds to `hits` which points the ray passes close by. */
export function pickPoints(points: Points, raycaster: Raycaster, hits: Intersection[]): void {
  const { threshold } = raycaster.params.Points;
  if (!approach(points, raycaster, threshold)) return;
  const { geometry } = points;
  const { index, drawRange } = geometry;
  const position = geometry.attributes.position!;
  const close = (threshold / world.getMaxScaleOnAxis()) ** 2;
  const end = Math.min((index ?? position).count, drawRange.start + drawRange.count);
  for (let i = Math.max(0, drawRange.start); i < end; i++) {
    const n = index ? index.getX(i) : i;
    const apart = ray.distanceSqToPoint(from.fromBufferAttribute(position, n));
    if (!(apart < close)) continue;
    const distance = raycaster.ray.origin.distanceTo(ray.closestPointToPoint(from, onRay).applyMatrix4(world));
    if (distance < raycaster.near || distance > raycaster.far) continue;
    hits.push({ distance, distanceToRay: Math.sqrt(apart), point: onRay.clone(), object: points, index: n, face: null, faceIndex: null, barycoord: null });
  }
}

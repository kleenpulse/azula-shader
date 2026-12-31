import type { BufferAttribute, InterleavedBufferAttribute } from "../geometry/attribute.ts";
import type { BufferGeometry } from "../geometry/geometry.ts";
import { versionOf } from "../geometry/twins.ts";
import { Vector3 } from "../math/vector3.ts";

/** Whoever has more points than this is not worth the search. */
const FEW = 64;
const start = new Vector3();
const side = new Vector3();
const other = new Vector3();
const up = new Vector3();
const face = new Vector3();

interface Known {
  points: BufferAttribute | InterleavedBufferAttribute;
  version: number;
  flat: boolean;
}
const known = new WeakMap<BufferGeometry, Known>();

/** Whether all of its triangles lie in one plane and look the same way, so that one never sees two of them behind one another. */
export function isFlat(geometry: BufferGeometry): boolean {
  const points = geometry.attributes.position;
  if (!points || points.count < 3 || points.count > FEW || geometry.morphAttributes.position) return false;
  const version = versionOf(points);
  const last = known.get(geometry);
  if (last?.points === points && last.version === version) return last.flat;
  const flat = look(geometry, points);
  known.set(geometry, { points, version, flat });
  return flat;
}

function look({ index }: BufferGeometry, points: BufferAttribute | InterleavedBufferAttribute): boolean {
  const { count } = index ?? points;
  const corner = (i: number, into: Vector3): Vector3 => into.fromBufferAttribute(points, index ? index.getX(i) : i);
  up.set(0, 0, 0);
  corner(0, start);
  for (let i = 0; i + 2 < count; i += 3) {
    corner(i, face);
    side.copy(corner(i + 1, side)).sub(face);
    other.copy(corner(i + 2, other)).sub(face);
    const away = Math.abs(face.sub(start).dot(up));
    side.cross(other);
    const area = side.length();
    if (area === 0) continue;
    if (up.lengthSq() === 0) up.copy(side).divideScalar(area);
    // As flat as numbers of 32 bits can say it.
    else if (away > 1e-5 * Math.sqrt(area) || side.dot(up) < 0.99999 * area) return false;
  }
  return up.lengthSq() > 0;
}

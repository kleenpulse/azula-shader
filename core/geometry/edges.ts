import { DEG2RAD } from "../math/mathutils.ts";
import { Triangle } from "../math/triangle.ts";
import { Vector3 } from "../math/vector3.ts";
import { Float32BufferAttribute } from "./attribute.ts";
import { BufferGeometry } from "./geometry.ts";

/** More points than any geometry has: with it, two of their numbers become one. */
const MANY = 2 ** 26;

/** Gives every place a number. Points at the same place get the same one, whatever they are called in the geometry. */
function counter(): (x: number, y: number, z: number) => number {
  const known = new Map<string, number>();
  return (x, y, z) => {
    const place = `${x},${y},${z}`;
    let number = known.get(place);
    if (number === undefined) known.set(place, (number = known.size));
    return number;
  };
}

/** A line between two points of a geometry, by their numbers in it. */
type Edge = [from: number, to: number];

const [a, b, c] = [new Vector3(), new Vector3(), new Vector3()];
const normal = new Vector3();

function draw(geometry: BufferGeometry, from: BufferGeometry, edges: Edge[]): void {
  const position = from.getAttribute("position");
  const points = edges.flat().flatMap((i) => [position.getX(i), position.getY(i), position.getZ(i)]);
  geometry.setAttribute("position", new Float32BufferAttribute(points, 3));
}

/**
 * The edges of a shape, for `LineSegments`: wherever two surfaces meet at more than so many degrees, and wherever one ends. Flat ground
 * stays free of lines, however many triangles it is made of.
 */
export class EdgesGeometry extends BufferGeometry {
  override readonly type: string = "EdgesGeometry";
  readonly parameters: { readonly geometry: BufferGeometry | null; readonly thresholdAngle: number };

  constructor(geometry: BufferGeometry | null = null, thresholdAngle = 1) {
    super();
    this.parameters = { geometry, thresholdAngle };
    if (!geometry) return;
    const { index } = geometry;
    const position = geometry.getAttribute("position");
    const flat = Math.cos(DEG2RAD * thresholdAngle);
    // Points that are a hair's breadth apart count as one, because many shapes are not closed any better than that.
    const placeOf = counter();
    const number = ({ x, y, z }: Vector3) => placeOf(Math.round(x * 1e4), Math.round(y * 1e4), Math.round(z * 1e4));
    const edges: Edge[] = [];
    /** What still waits for a second triangle, by the places at its ends. Null once that has come. */
    const waiting = new Map<number, { edge: Edge; normal: Vector3 } | null>();
    const count = index?.count ?? position.count;
    for (let i = 0; i + 2 < count; i += 3) {
      const corners = index ? [index.getX(i), index.getX(i + 1), index.getX(i + 2)] : [i, i + 1, i + 2];
      const places = [a, b, c].map((corner, k) => number(corner.fromBufferAttribute(position, corners[k]!)));
      if (new Set(places).size < 3) continue;
      Triangle.getNormal(a, b, c, normal);
      for (let k = 0; k < 3; k++) {
        const next = (k + 1) % 3;
        const edge: Edge = [corners[k]!, corners[next]!];
        const there = places[k]! * MANY + places[next]!;
        const back = places[next]! * MANY + places[k]!;
        // A neighbour goes along the same edge the other way round.
        const neighbour = waiting.get(back);
        if (neighbour) {
          if (normal.dot(neighbour.normal) <= flat) edges.push(edge);
          waiting.set(back, null);
        } else if (!waiting.has(there)) waiting.set(there, { edge, normal: normal.clone() });
      }
    }
    for (const alone of waiting.values()) if (alone) edges.push(alone.edge);
    draw(this, geometry, edges);
  }
}

/** All lines of all triangles, for `LineSegments`, and each of them once. If a geometry has groups, only what is in them. */
export class WireframeGeometry extends BufferGeometry {
  override readonly type: string = "WireframeGeometry";
  readonly parameters: { readonly geometry: BufferGeometry | null };

  constructor(geometry: BufferGeometry | null = null) {
    super();
    this.parameters = { geometry };
    if (!geometry) return;
    const { index, groups } = geometry;
    const position = geometry.getAttribute("position");
    const placeOf = counter();
    const number = (i: number) => placeOf(position.getX(i), position.getY(i), position.getZ(i));
    const edges: Edge[] = [];
    const drawn = new Set<number>();
    const parts = index && groups.length ? groups : [{ start: 0, count: index?.count ?? position.count }];
    for (const { start, count } of parts)
      for (let i = start; i + 2 < start + count; i += 3)
        for (let k = 0; k < 3; k++) {
          const next = i + ((k + 1) % 3);
          const edge: Edge = index ? [index.getX(i + k), index.getX(next)] : [i + k, next];
          const [one, other] = [number(edge[0]), number(edge[1])];
          const key = Math.min(one, other) * MANY + Math.max(one, other);
          if (drawn.has(key)) continue;
          drawn.add(key);
          edges.push(edge);
        }
    draw(this, geometry, edges);
  }
}

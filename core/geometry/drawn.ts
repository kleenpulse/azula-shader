import { Vector2 } from "../math/vector2.ts";
import { Vector3 } from "../math/vector3.ts";
import type { Plain } from "../stock.ts";
import { Float32BufferAttribute } from "./attribute.ts";
import { fields, fill, type Sizes } from "./build.ts";
import type { Curve } from "./curve.ts";
import { CatmullRomCurve3, QuadraticBezierCurve3 } from "./curves.ts";
import { BufferGeometry } from "./geometry.ts";
import { curveFrom, Shape } from "./path.ts";
import { ShapeUtils } from "./shapeutils.ts";

/** A tube along a curve in space. */
export class TubeGeometry extends BufferGeometry {
  override readonly type = "TubeGeometry";
  readonly parameters: Sizes<"tubularSegments" | "radius" | "radialSegments"> & { readonly path: Curve<Vector3>; readonly closed: boolean };
  /** The directions along the tube and across it, one of each for every ring of points. */
  tangents: Vector3[];
  normals: Vector3[];
  binormals: Vector3[];

  /** Makes it again from what `toJSON` has written. */
  static fromJSON({ path, tubularSegments, radius, radialSegments, closed }: Plain): TubeGeometry {
    return new TubeGeometry(curveFrom(path) as Curve<Vector3>, tubularSegments, radius, radialSegments, closed);
  }

  constructor(
    path: Curve<Vector3> = new QuadraticBezierCurve3(new Vector3(-1, -1, 0), new Vector3(-1, 1, 0), new Vector3(1, 1, 0)),
    tubularSegments = 64,
    radius = 1,
    radialSegments = 8,
    closed = false,
  ) {
    super();
    this.parameters = { path, tubularSegments, radius, radialSegments, closed };
    const frames = path.computeFrenetFrames(tubularSegments, closed);
    this.tangents = frames.tangents;
    this.normals = frames.normals;
    this.binormals = frames.binormals;
    const positions: number[] = [];
    const normals: number[] = [];
    const uvs: number[] = [];
    const middle = new Vector3();
    const n = new Vector3();
    for (let row = 0; row <= tubularSegments; row++) {
      // The last ring of a closed tube is the first one again, but it has the other end of the picture.
      const at = closed && row === tubularSegments ? 0 : row;
      path.getPointAt(at / tubularSegments, middle);
      for (let column = 0; column <= radialSegments; column++) {
        const angle = (column / radialSegments) * Math.PI * 2;
        n.copy(this.normals[at]!).multiplyScalar(-Math.cos(angle)).addScaledVector(this.binormals[at]!, Math.sin(angle)).normalize();
        positions.push(middle.x + radius * n.x, middle.y + radius * n.y, middle.z + radius * n.z);
        normals.push(n.x, n.y, n.z);
        uvs.push(row / tubularSegments, column / radialSegments);
      }
    }
    fill(this, fields(tubularSegments, radialSegments), positions, normals, uvs);
  }

  override copy(source: TubeGeometry): this {
    this.tangents = source.tangents;
    this.normals = source.normals;
    this.binormals = source.binormals;
    return super.copy(source);
  }
}

/** The points of a shape. The outline runs clockwise and every hole the other way, however they were drawn. */
function pointsOf(shape: Shape, curveSegments: number): { outline: Vector2[]; holes: Vector2[][] } {
  const { shape: outline, holes } = shape.extractPoints(curveSegments);
  if (!ShapeUtils.isClockWise(outline)) outline.reverse();
  for (const hole of holes) if (ShapeUtils.isClockWise(hole)) hole.reverse();
  return { outline, holes };
}

/** Finds the shapes that a file names by their uuids. */
const shapesOf = (names: string[], known: Record<string, Shape>): Shape | Shape[] =>
  names.length === 1 ? known[names[0]!]! : names.map((name) => known[name]!);

/** A flat shape that looks towards +z. Each of several shapes has a group of its own. */
export class ShapeGeometry extends BufferGeometry {
  override readonly type = "ShapeGeometry";
  readonly parameters: Sizes<"curveSegments"> & { readonly shapes: Shape | Shape[] };

  static fromJSON({ shapes, curveSegments }: Plain, known: Record<string, Shape>): ShapeGeometry {
    return new ShapeGeometry(shapesOf(shapes, known), curveSegments);
  }

  constructor(shapes: Shape | Shape[] = new Shape([new Vector2(0, 0.5), new Vector2(-0.5, -0.5), new Vector2(0.5, -0.5)]), curveSegments = 12) {
    super();
    this.parameters = { shapes, curveSegments };
    const index: number[] = [];
    const positions: number[] = [];
    const normals: number[] = [];
    const uvs: number[] = [];
    [shapes].flat().forEach((shape, i) => {
      const start = index.length;
      const first = positions.length / 3;
      const { outline, holes } = pointsOf(shape, curveSegments);
      for (const [a, b, c] of ShapeUtils.triangulateShape(outline, holes)) index.push(first + a!, first + b!, first + c!);
      for (const { x, y } of [outline, ...holes].flat()) {
        positions.push(x, y, 0);
        normals.push(0, 0, 1);
        uvs.push(x, y);
      }
      if (Array.isArray(shapes)) this.addGroup(start, index.length - start, i);
    });
    fill(this, index, positions, normals, uvs);
  }
}

export interface ExtrudeGeometryOptions {
  /** The number of straight pieces for every curve of the outline. */
  curveSegments?: number | undefined;
  /** The number of layers between the front and the back. */
  steps?: number | undefined;
  depth?: number | undefined;
  /** Whether the edges are rounded off. That makes the body larger, by `bevelThickness` at each end and by `bevelSize` all around. */
  bevelEnabled?: boolean | undefined;
  bevelThickness?: number | undefined;
  bevelSize?: number | undefined;
  /** How far from the outline the rounding begins. */
  bevelOffset?: number | undefined;
  bevelSegments?: number | undefined;
  /** Goes along this curve instead of straight on to z = `depth`. Its edges are never rounded off. */
  extrudePath?: Curve<Vector3> | undefined;
}

/** A body with the outline of a shape. Its two ends are group 0, its sides group 1. Every triangle has points of its own. */
export class ExtrudeGeometry extends BufferGeometry {
  override readonly type = "ExtrudeGeometry";
  readonly parameters: { readonly shapes: Shape | Shape[]; readonly options: ExtrudeGeometryOptions };

  static fromJSON({ shapes, options }: Plain, known: Record<string, Shape>): ExtrudeGeometry {
    const extrudePath = options.extrudePath && (curveFrom(options.extrudePath) as Curve<Vector3>);
    return new ExtrudeGeometry(shapesOf(shapes, known), { ...options, extrudePath });
  }

  constructor(
    shapes: Shape | Shape[] = new Shape([new Vector2(0.5, 0.5), new Vector2(-0.5, 0.5), new Vector2(-0.5, -0.5), new Vector2(0.5, -0.5)]),
    options: ExtrudeGeometryOptions = {},
  ) {
    super();
    this.parameters = { shapes, options };
    const positions: number[] = [];
    const uvs: number[] = [];
    for (const shape of [shapes].flat()) {
      const start = positions.length / 3;
      const { layers, triangles, rings } = layersOf(shape, options);
      const last = layers.length - 1;
      const add = (p: Vector3, u: number, v: number) => {
        positions.push(p.x, p.y, p.z);
        uvs.push(u, v);
      };

      for (const triangle of triangles)
        for (const i of triangle.toReversed()) {
          const p = layers[0]![i]!;
          add(p, p.x, p.y);
        }
      for (const triangle of triangles)
        for (const i of triangle) {
          const p = layers[last]![i]!;
          add(p, p.x, p.y);
        }
      const ends = positions.length / 3;
      this.addGroup(start, ends - start, 0);

      let first = 0;
      for (const { length } of rings) {
        for (let i = length - 1; i >= 0; i--)
          for (let layer = 0; layer < last; layer++) {
            const next = first + ((i + length - 1) % length);
            const a = layers[layer]![first + i]!;
            const b = layers[layer]![next]!;
            const c = layers[layer + 1]![next]!;
            const d = layers[layer + 1]![first + i]!;
            // The picture runs along x or along y, whichever the wall follows more.
            const along = Math.abs(a.y - b.y) < Math.abs(a.x - b.x) ? "x" : "y";
            for (const p of [a, b, d, b, c, d]) add(p, p[along], 1 - p.z);
          }
        first += length;
      }
      this.addGroup(ends, positions.length / 3 - ends, 1);
    }
    this.setAttribute("position", new Float32BufferAttribute(positions, 3)).setAttribute("uv", new Float32BufferAttribute(uvs, 2));
    this.computeVertexNormals();
  }
}

/** The points of the outline and its holes in every layer from the front to the back, and the triangles that fill one of them. */
function layersOf(shape: Shape, options: ExtrudeGeometryOptions): { layers: Vector3[][]; triangles: number[][]; rings: Vector2[][] } {
  const { curveSegments = 12, steps = 1, depth = 1, extrudePath, bevelThickness = 0.2, bevelSize = bevelThickness - 0.1, bevelOffset = 0 } = options;
  const bevelled = (options.bevelEnabled ?? true) && !extrudePath;
  const bevelSegments = bevelled ? (options.bevelSegments ?? 3) : 0;
  const { outline, holes } = pointsOf(shape, curveSegments);
  const rings = [outline, ...holes].map(distinct);
  const points = rings.flat();
  const outwards = bevelled ? rings.flatMap((ring) => ring.map((p, i) => outward(p, ring.at(i - 1)!, ring[(i + 1) % ring.length]!))) : [];
  const moved = (by: number) => (bevelled ? points.map((p, i) => p.clone().addScaledVector(outwards[i]!, by)) : points);
  const layer = (by: number, z: number) => moved(by).map((p) => new Vector3(p.x, p.y, z));

  /** The rounded edge: a quarter of an ellipse, from the end of the body to where its straight side begins. */
  const edge = Array.from({ length: bevelSegments }, (_, i) => {
    const angle = ((i / bevelSegments) * Math.PI) / 2;
    return { by: bevelSize * Math.sin(angle) + bevelOffset, z: bevelThickness * Math.cos(angle) };
  });
  const middle: Vector3[][] = [];
  if (extrudePath) {
    const { normals, binormals } = extrudePath.computeFrenetFrames(steps, extrudePath instanceof CatmullRomCurve3 && extrudePath.closed);
    extrudePath.getSpacedPoints(steps).forEach((at, i) => {
      middle.push(points.map((p) => at.clone().addScaledVector(normals[i]!, p.x).addScaledVector(binormals[i]!, p.y)));
    });
  } else for (let i = 0; i <= steps; i++) middle.push(layer(bevelSize + bevelOffset, (depth / steps) * i));

  // A rounded end can be a little smaller or larger than the outline that was drawn.
  let first = 0;
  const end = bevelSegments ? moved(bevelOffset) : points;
  const [fillable, ...gaps] = rings.map(({ length }) => end.slice(first, (first += length)));
  return {
    layers: [...edge.map(({ by, z }) => layer(by, -z)), ...middle, ...edge.toReversed().map(({ by, z }) => layer(by, depth + z))],
    triangles: ShapeUtils.triangulateShape(fillable!, gaps),
    rings,
  };
}

/** Leaves out points that lie on the one before them, as the last one often does on the first. */
function distinct(ring: Vector2[]): Vector2[] {
  const apart = (p: Vector2, q: Vector2) => {
    const size = Math.max(Math.abs(p.x), Math.abs(p.y), Math.abs(q.x), Math.abs(q.y));
    return p.distanceToSquared(q) > 1e-10 * 1e-10 * size * size;
  };
  const kept: Vector2[] = [];
  for (const p of ring) if (!kept.length || apart(p, kept.at(-1)!)) kept.push(p);
  if (kept.length && !apart(kept[0]!, kept.at(-1)!)) kept.shift();
  return kept;
}

/** The way a corner goes when the lines before and after it both move outwards by 1. */
function outward(p: Vector2, before: Vector2, after: Vector2): Vector2 {
  const ax = p.x - before.x;
  const ay = p.y - before.y;
  const bx = after.x - p.x;
  const by = after.y - p.y;
  const bend = ax * by - ay * bx;
  if (Math.abs(bend) <= Number.EPSILON) {
    const onwards = Math.abs(ax) > Number.EPSILON ? bx * Math.sign(ax) > Number.EPSILON : Math.sign(ay) === Math.sign(by);
    const length = Math.sqrt((ax * ax + ay * ay) / (onwards ? 1 : 2));
    // A thorn, where the line comes back the way it went, grows longer instead of thicker.
    return onwards ? new Vector2(-ay / length, ax / length) : new Vector2(ax / length, ay / length);
  }
  // Both lines move, and the corner goes to where they cross then.
  const a = Math.sqrt(ax * ax + ay * ay);
  const b = Math.sqrt(bx * bx + by * by);
  const x = before.x - ay / a;
  const y = before.y + ax / a;
  const way = ((after.x - by / b - x) * by - (after.y + bx / b - y) * bx) / bend;
  const outX = x + ax * way - p.x;
  const outY = y + ay * way - p.y;
  // At a sharp corner that is far away. √2 is as far as the corner of a square goes.
  const excess = Math.sqrt(Math.max((outX * outX + outY * outY) / 2, 1));
  return new Vector2(outX / excess, outY / excess);
}

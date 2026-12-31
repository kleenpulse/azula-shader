import { Vector3 } from "../math/vector3.ts";
import type { Plain } from "../stock.ts";
import { Float32BufferAttribute } from "./attribute.ts";
import { fields, fill, type Sizes } from "./build.ts";
import { BufferGeometry } from "./geometry.ts";

/**
 * The sides of a box in the order +x, −x, +y, −y, +z, −z. For each of them: the axis along which its picture runs from left to
 * right, the one along which it runs from top to bottom, the one it looks along, and for each of the three whether it goes up (1)
 * or down (−1) that axis.
 */
const SIDES = [
  [2, 1, 0, -1, -1, 1],
  [2, 1, 0, 1, -1, -1],
  [0, 2, 1, 1, 1, 1],
  [0, 2, 1, 1, -1, -1],
  [0, 1, 2, 1, -1, 1],
  [0, 1, 2, -1, -1, -1],
] as const;

/** Every side has points, a picture and a group of its own. */
export class BoxGeometry extends BufferGeometry {
  override readonly type: string = "BoxGeometry";
  readonly parameters: Sizes<"width" | "height" | "depth" | "widthSegments" | "heightSegments" | "depthSegments">;

  /** Makes it again from what `toJSON` has written. */
  static fromJSON({ width, height, depth, widthSegments, heightSegments, depthSegments }: Plain): BoxGeometry {
    return new BoxGeometry(width, height, depth, widthSegments, heightSegments, depthSegments);
  }

  constructor(width = 1, height = 1, depth = 1, widthSegments = 1, heightSegments = 1, depthSegments = 1) {
    super();
    this.parameters = { width, height, depth, widthSegments, heightSegments, depthSegments };
    const size = [width, height, depth] as const;
    const segments = [Math.floor(widthSegments), Math.floor(heightSegments), Math.floor(depthSegments)] as const;
    const index: number[] = [];
    const positions: number[] = [];
    const normals: number[] = [];
    const uvs: number[] = [];
    SIDES.forEach(([across, down, out, right, below, ahead], side) => {
      const columns = segments[across];
      const rows = segments[down];
      const first = positions.length / 3;
      const start = index.length;
      const p: [number, number, number] = [0, 0, 0];
      const n: [number, number, number] = [0, 0, 0];
      p[out] = (ahead * size[out]) / 2;
      n[out] = p[out] > 0 ? 1 : -1;
      for (let row = 0; row <= rows; row++)
        for (let column = 0; column <= columns; column++) {
          p[across] = (column * (size[across] / columns) - size[across] / 2) * right;
          p[down] = (row * (size[down] / rows) - size[down] / 2) * below;
          positions.push(p[0], p[1], p[2]);
          normals.push(n[0], n[1], n[2]);
          uvs.push(column / columns, 1 - row / rows);
        }
      fields(rows, columns, first, index);
      this.addGroup(start, index.length - start, side);
    });
    fill(this, index, positions, normals, uvs);
  }
}

/** A box with round edges and corners. Every triangle has points of its own. */
export class RoundedBoxGeometry extends BoxGeometry {
  override readonly type: string = "RoundedBoxGeometry";
  override readonly parameters: BoxGeometry["parameters"] & Sizes<"segments" | "radius">;

  static fromJSON({ width, height, depth, segments, radius }: Plain): RoundedBoxGeometry {
    return new RoundedBoxGeometry(width, height, depth, segments, radius);
  }

  constructor(width = 1, height = 1, depth = 1, segments = 2, radius = 0.1) {
    // An odd number, so that a flat field stays between the bent ones.
    const n = segments * 2 + 1;
    super(1, 1, 1, n, n, n);
    const r = Math.min(width / 2, height / 2, depth / 2, radius);
    this.parameters = { width, height, depth, segments, radius: r, widthSegments: n, heightSegments: n, depthSegments: n };
    if (n === 1) return;

    this.attributes = this.toNonIndexed().attributes;
    this.index = null;
    const position = this.getAttribute("position");
    const normal = this.getAttribute("normal");
    const uv = this.getAttribute("uv");
    const size = [width, height, depth] as const;
    const { sign } = Math;
    const p = new Vector3();
    const bent = new Vector3();
    const front = new Vector3();
    const lean = new Vector3();
    /** How far across the picture of a side a point lies: `bent` says how far round the edge, seen along the `other` axis. */
    const share = (axis: 0 | 1 | 2, other: 0 | 1 | 2) => {
      const arc = (2 * Math.PI * r) / 4;
      const flat = Math.max(size[axis] - 2 * r, 0);
      const edge = (0.5 * arc) / (arc + flat);
      lean.copy(bent).setComponent(other, 0).normalize();
      const t = 1 - lean.angleTo(front) / (Math.PI / 4);
      return sign(lean.getComponent(axis)) === 1 ? t * edge : flat / (arc + flat) + edge + edge * (1 - t);
    };
    for (let i = 0; i < position.count; i++) {
      const [across, down, out, right, below, ahead] = SIDES[Math.floor((i * 6) / position.count)]!;
      p.fromBufferAttribute(position, i);
      bent.set(p.x - sign(p.x) * (0.5 / n), p.y - sign(p.y) * (0.5 / n), p.z - sign(p.z) * (0.5 / n)).normalize();
      position.setXYZ(i, (width / 2 - r) * sign(p.x) + bent.x * r, (height / 2 - r) * sign(p.y) + bent.y * r, (depth / 2 - r) * sign(p.z) + bent.z * r);
      normal.setXYZ(i, bent.x, bent.y, bent.z);
      front.set(0, 0, 0).setComponent(out, ahead);
      uv.setXY(i, right > 0 ? 1 - share(across, down) : share(across, down), below < 0 ? 1 - share(down, across) : share(down, across));
    }
  }
}

/** Where a point lies on a map of the world: its angle round the y axis, how far across the map that is (0…1), and how far up (0…1). */
const round = (p: Vector3) => Math.atan2(p.z, -p.x);
const across = (angle: number) => angle / 2 / Math.PI + 0.5;
const up = (p: Vector3) => 1 - (Math.atan2(-p.y, Math.sqrt(p.x * p.x + p.z * p.z)) / Math.PI + 0.5);

/**
 * A body with flat faces, given by its corners and by three numbers of corners for every triangle. With `detail` each triangle is
 * cut into (detail + 1)² smaller ones whose points are moved out to one distance from the middle, so that it grows round. Every
 * triangle has points of its own.
 */
export class PolyhedronGeometry extends BufferGeometry {
  override readonly type: string = "PolyhedronGeometry";
  readonly parameters: Sizes<"radius" | "detail"> & { readonly vertices: number[]; readonly indices: number[] };

  static fromJSON({ vertices, indices, radius, detail }: Plain): PolyhedronGeometry {
    return new PolyhedronGeometry(vertices, indices, radius, detail);
  }

  constructor(vertices: number[] = [], indices: number[] = [], radius = 1, detail = 0) {
    super();
    this.parameters = { vertices, indices, radius, detail };
    const positions: number[] = [];
    const uvs: number[] = [];

    const middle = new Vector3();
    const triangle = (...corners: [Vector3, Vector3, Vector3]) => {
      const [a, b, c] = corners;
      const angle = round(middle.copy(a).add(b).add(c).divideScalar(3));
      const us = corners.map((p) => {
        // A pole lies on every meridian, so it takes the one through the middle of the triangle.
        if (p.x === 0 && p.z === 0) return across(angle);
        const u = across(round(p));
        return u === 1 && angle < 0 ? 0 : u;
      });
      // Where the picture begins and ends, a triangle would show all of it backwards. Its left part goes on beyond the right edge instead.
      const torn = Math.max(...us) > 0.9 && Math.min(...us) < 0.1;
      corners.forEach((p, i) => {
        positions.push(p.x, p.y, p.z);
        uvs.push(torn && us[i]! < 0.2 ? us[i]! + 1 : us[i]!, up(p));
      });
    };

    const steps = detail + 1;
    for (let i = 0; i < indices.length; i += 3) {
      const corner = (k: number) => new Vector3().fromArray(vertices, indices[i + k]! * 3);
      // Rows of points, from the side between the first two corners up to the third, each shorter by one than the row before.
      const rows = Array.from({ length: steps + 1 }, (_, row) => {
        const from = corner(0).lerp(corner(2), row / steps);
        const to = corner(1).lerp(corner(2), row / steps);
        const line = row === steps ? [from] : Array.from({ length: steps - row + 1 }, (_, k) => from.clone().lerp(to, k / (steps - row)));
        return line.map((p) => p.normalize().multiplyScalar(radius));
      });
      for (let row = 0; row < steps; row++) {
        const low = rows[row]!;
        const high = rows[row + 1]!;
        for (let k = 0; k < steps - row; k++) {
          triangle(low[k + 1]!, high[k]!, low[k]!);
          if (k + 1 < steps - row) triangle(low[k + 1]!, high[k + 1]!, high[k]!);
        }
      }
    }

    this.setAttribute("position", new Float32BufferAttribute(positions, 3))
      .setAttribute("normal", new Float32BufferAttribute(positions, 3))
      .setAttribute("uv", new Float32BufferAttribute(uvs, 2));
    if (detail) this.normalizeNormals();
    else this.computeVertexNormals();
  }
}

export class TetrahedronGeometry extends PolyhedronGeometry {
  override readonly type: string = "TetrahedronGeometry";

  static fromJSON({ radius, detail }: Plain): TetrahedronGeometry {
    return new TetrahedronGeometry(radius, detail);
  }

  constructor(radius = 1, detail = 0) {
    super([1, 1, 1, -1, -1, 1, -1, 1, -1, 1, -1, -1], [2, 1, 0, 0, 3, 2, 1, 3, 0, 2, 3, 1], radius, detail);
  }
}

export class OctahedronGeometry extends PolyhedronGeometry {
  override readonly type: string = "OctahedronGeometry";

  static fromJSON({ radius, detail }: Plain): OctahedronGeometry {
    return new OctahedronGeometry(radius, detail);
  }

  constructor(radius = 1, detail = 0) {
    super([1, 0, 0, -1, 0, 0, 0, 1, 0, 0, -1, 0, 0, 0, 1, 0, 0, -1], [0, 2, 4, 0, 4, 3, 0, 3, 5, 0, 5, 2, 1, 2, 5, 1, 5, 3, 1, 3, 4, 1, 4, 2], radius, detail);
  }
}

/** The roundest of them, with twenty triangles of one size: the best start for a ball without poles. */
export class IcosahedronGeometry extends PolyhedronGeometry {
  override readonly type: string = "IcosahedronGeometry";

  static fromJSON({ radius, detail }: Plain): IcosahedronGeometry {
    return new IcosahedronGeometry(radius, detail);
  }

  constructor(radius = 1, detail = 0) {
    const t = (1 + Math.sqrt(5)) / 2;
    super(
      [-1, t, 0, 1, t, 0, -1, -t, 0, 1, -t, 0, 0, -1, t, 0, 1, t, 0, -1, -t, 0, 1, -t, t, 0, -1, t, 0, 1, -t, 0, -1, -t, 0, 1],
      [
        [0, 11, 5, 0, 5, 1, 0, 1, 7, 0, 7, 10, 0, 10, 11],
        [1, 5, 9, 5, 11, 4, 11, 10, 2, 10, 7, 6, 7, 1, 8],
        [3, 9, 4, 3, 4, 2, 3, 2, 6, 3, 6, 8, 3, 8, 9],
        [4, 9, 5, 2, 4, 11, 6, 2, 10, 8, 6, 7, 9, 8, 1],
      ].flat(),
      radius,
      detail,
    );
  }
}

export class DodecahedronGeometry extends PolyhedronGeometry {
  override readonly type: string = "DodecahedronGeometry";

  static fromJSON({ radius, detail }: Plain): DodecahedronGeometry {
    return new DodecahedronGeometry(radius, detail);
  }

  constructor(radius = 1, detail = 0) {
    const t = (1 + Math.sqrt(5)) / 2;
    const r = 1 / t;
    super(
      [
        [-1, -1, -1, -1, -1, 1, -1, 1, -1, -1, 1, 1, 1, -1, -1, 1, -1, 1, 1, 1, -1, 1, 1, 1],
        [0, -r, -t, 0, -r, t, 0, r, -t, 0, r, t],
        [-r, -t, 0, -r, t, 0, r, -t, 0, r, t, 0],
        [-t, 0, -r, t, 0, -r, -t, 0, r, t, 0, r],
      ].flat(),
      // Three triangles for each of its twelve faces.
      [
        [3, 11, 7, 3, 7, 15, 3, 15, 13],
        [7, 19, 17, 7, 17, 6, 7, 6, 15],
        [17, 4, 8, 17, 8, 10, 17, 10, 6],
        [8, 0, 16, 8, 16, 2, 8, 2, 10],
        [0, 12, 1, 0, 1, 18, 0, 18, 16],
        [6, 10, 2, 6, 2, 13, 6, 13, 15],
        [2, 16, 18, 2, 18, 3, 2, 3, 13],
        [18, 1, 9, 18, 9, 11, 18, 11, 3],
        [4, 14, 12, 4, 12, 0, 4, 0, 8],
        [11, 9, 5, 11, 5, 19, 11, 19, 7],
        [19, 5, 14, 19, 14, 4, 19, 4, 17],
        [1, 12, 14, 1, 14, 5, 1, 5, 9],
      ].flat(),
      radius,
      detail,
    );
  }
}

import { clamp } from "../math/mathutils.ts";
import { Vector2 } from "../math/vector2.ts";
import { Vector3 } from "../math/vector3.ts";
import type { Plain } from "../stock.ts";
import { fields, fill, type Sizes } from "./build.ts";
import { Float32BufferAttribute } from "./attribute.ts";
import { BufferGeometry } from "./geometry.ts";

/** A ball, or the part of one between two meridians (`phi`) and two parallels (`theta`, from the top). */
export class SphereGeometry extends BufferGeometry {
  override readonly type: string = "SphereGeometry";
  readonly parameters: Sizes<"radius" | "widthSegments" | "heightSegments" | "phiStart" | "phiLength" | "thetaStart" | "thetaLength">;

  /** Makes it again from what `toJSON` has written. */
  static fromJSON({ radius, widthSegments, heightSegments, phiStart, phiLength, thetaStart, thetaLength }: Plain): SphereGeometry {
    return new SphereGeometry(radius, widthSegments, heightSegments, phiStart, phiLength, thetaStart, thetaLength);
  }

  constructor(radius = 1, widthSegments = 32, heightSegments = 16, phiStart = 0, phiLength = Math.PI * 2, thetaStart = 0, thetaLength = Math.PI) {
    super();
    this.parameters = { radius, widthSegments, heightSegments, phiStart, phiLength, thetaStart, thetaLength };
    const columns = Math.max(3, Math.floor(widthSegments));
    const rows = Math.max(2, Math.floor(heightSegments));
    const toTop = thetaStart === 0;
    const toBottom = Math.min(thetaStart + thetaLength, Math.PI) === Math.PI;
    const index: number[] = [];
    const positions: number[] = [];
    const normals: number[] = [];
    const uvs: number[] = [];
    const p = new Vector3();
    for (let row = 0; row <= rows; row++) {
      const v = row / rows;
      const y = radius * Math.cos(thetaStart + v * thetaLength);
      const ring = Math.sqrt(radius * radius - y * y);
      // At a pole every triangle has a point of its own, which lies over the middle of it in the picture.
      const shift = row === 0 && toTop ? 0.5 / columns : row === rows && toBottom ? -0.5 / columns : 0;
      for (let column = 0; column <= columns; column++) {
        const u = column / columns;
        const phi = phiStart + u * phiLength;
        p.set(-ring * Math.cos(phi), y, ring * Math.sin(phi));
        positions.push(p.x, p.y, p.z);
        p.normalize();
        normals.push(p.x, p.y, p.z);
        uvs.push(u + shift, 1 - v);
        if (row === rows || column === columns) continue;
        const b = row * (columns + 1) + column;
        const c = b + columns + 1;
        if (row !== 0 || thetaStart > 0) index.push(b + 1, b, c + 1);
        if (row !== rows - 1 || !toBottom) index.push(b, c, c + 1);
      }
    }
    fill(this, index, positions, normals, uvs);
  }
}

/** Upright round the y axis. The side, the top and the bottom are groups 0, 1 and 2. */
export class CylinderGeometry extends BufferGeometry {
  override readonly type: string = "CylinderGeometry";
  readonly parameters: Sizes<"radiusTop" | "radiusBottom" | "height" | "radialSegments" | "heightSegments" | "thetaStart" | "thetaLength"> & {
    readonly openEnded: boolean;
  };

  static fromJSON({ radiusTop, radiusBottom, height, radialSegments, heightSegments, openEnded, thetaStart, thetaLength }: Plain): CylinderGeometry {
    return new CylinderGeometry(radiusTop, radiusBottom, height, radialSegments, heightSegments, openEnded, thetaStart, thetaLength);
  }

  constructor(
    radiusTop = 1,
    radiusBottom = 1,
    height = 1,
    radialSegments = 32,
    heightSegments = 1,
    openEnded = false,
    thetaStart = 0,
    thetaLength = Math.PI * 2,
  ) {
    super();
    this.parameters = { radiusTop, radiusBottom, height, radialSegments, heightSegments, openEnded, thetaStart, thetaLength };
    const columns = Math.floor(radialSegments);
    const rows = Math.floor(heightSegments);
    const index: number[] = [];
    const positions: number[] = [];
    const normals: number[] = [];
    const uvs: number[] = [];

    const n = new Vector3();
    for (let row = 0; row <= rows; row++) {
      const v = row / rows;
      const radius = v * (radiusBottom - radiusTop) + radiusTop;
      for (let column = 0; column <= columns; column++) {
        const u = column / columns;
        const sin = Math.sin(u * thetaLength + thetaStart);
        const cos = Math.cos(u * thetaLength + thetaStart);
        positions.push(radius * sin, -v * height + height / 2, radius * cos);
        n.set(sin, (radiusBottom - radiusTop) / height, cos).normalize();
        normals.push(n.x, n.y, n.z);
        uvs.push(u, 1 - v);
      }
    }
    for (let column = 0; column < columns; column++)
      for (let row = 0; row < rows; row++) {
        const a = row * (columns + 1) + column;
        const b = a + columns + 1;
        if (radiusTop > 0 || row !== 0) index.push(a, b, a + 1);
        if (radiusBottom > 0 || row !== rows - 1) index.push(b, b + 1, a + 1);
      }
    this.addGroup(0, index.length, 0);

    const lid = (radius: number, up: 1 | -1) => {
      const centre = positions.length / 3;
      const rim = centre + columns;
      const start = index.length;
      for (let i = 0; i < columns; i++) {
        positions.push(0, (height / 2) * up, 0);
        normals.push(0, up, 0);
        uvs.push(0.5, 0.5);
      }
      for (let i = 0; i <= columns; i++) {
        const sin = Math.sin((i / columns) * thetaLength + thetaStart);
        const cos = Math.cos((i / columns) * thetaLength + thetaStart);
        positions.push(radius * sin, (height / 2) * up, radius * cos);
        normals.push(0, up, 0);
        uvs.push(cos * 0.5 + 0.5, sin * 0.5 * up + 0.5);
      }
      for (let i = 0; i < columns; i++) index.push(up > 0 ? rim + i : rim + i + 1, up > 0 ? rim + i + 1 : rim + i, centre + i);
      this.addGroup(start, index.length - start, up > 0 ? 1 : 2);
    };
    if (!openEnded && radiusTop > 0) lid(radiusTop, 1);
    if (!openEnded && radiusBottom > 0) lid(radiusBottom, -1);
    fill(this, index, positions, normals, uvs);
  }
}

/** A cylinder whose top is a point. */
export class ConeGeometry extends CylinderGeometry {
  override readonly type: string = "ConeGeometry";
  override readonly parameters: CylinderGeometry["parameters"] & { readonly radius: number };

  static fromJSON({ radius, height, radialSegments, heightSegments, openEnded, thetaStart, thetaLength }: Plain): ConeGeometry {
    return new ConeGeometry(radius, height, radialSegments, heightSegments, openEnded, thetaStart, thetaLength);
  }

  constructor(radius = 1, height = 1, radialSegments = 32, heightSegments = 1, openEnded = false, thetaStart = 0, thetaLength = Math.PI * 2) {
    super(0, radius, height, radialSegments, heightSegments, openEnded, thetaStart, thetaLength);
    this.parameters = { radius, radiusTop: 0, radiusBottom: radius, height, radialSegments, heightSegments, openEnded, thetaStart, thetaLength };
  }
}

/** A tube bent into a ring in the x and y plane. `radius` reaches to the middle of the tube. */
export class TorusGeometry extends BufferGeometry {
  override readonly type: string = "TorusGeometry";
  readonly parameters: Sizes<"radius" | "tube" | "radialSegments" | "tubularSegments" | "arc" | "thetaStart" | "thetaLength">;

  static fromJSON({ radius, tube, radialSegments, tubularSegments, arc, thetaStart, thetaLength }: Plain): TorusGeometry {
    return new TorusGeometry(radius, tube, radialSegments, tubularSegments, arc, thetaStart, thetaLength);
  }

  constructor(radius = 1, tube = 0.4, radialSegments = 12, tubularSegments = 48, arc = Math.PI * 2, thetaStart = 0, thetaLength = Math.PI * 2) {
    super();
    this.parameters = { radius, tube, radialSegments, tubularSegments, arc, thetaStart, thetaLength };
    const rows = Math.floor(radialSegments);
    const columns = Math.floor(tubularSegments);
    const index: number[] = [];
    const positions: number[] = [];
    const normals: number[] = [];
    const uvs: number[] = [];
    const n = new Vector3();
    for (let row = 0; row <= rows; row++) {
      const v = thetaStart + (row / rows) * thetaLength;
      for (let column = 0; column <= columns; column++) {
        const u = (column / columns) * arc;
        const x = (radius + tube * Math.cos(v)) * Math.cos(u);
        const y = (radius + tube * Math.cos(v)) * Math.sin(u);
        const z = tube * Math.sin(v);
        positions.push(x, y, z);
        n.set(x - radius * Math.cos(u), y - radius * Math.sin(u), z).normalize();
        normals.push(n.x, n.y, n.z);
        uvs.push(column / columns, row / rows);
        if (row === 0 || column === 0) continue;
        const d = row * (columns + 1) + column;
        const c = d - columns - 1;
        index.push(d - 1, c - 1, d, c - 1, c, d);
      }
    }
    fill(this, index, positions, normals, uvs);
  }
}

/** A tube that winds `p` times round its axis and `q` times through the ring while it does so. */
export class TorusKnotGeometry extends BufferGeometry {
  override readonly type: string = "TorusKnotGeometry";
  readonly parameters: Sizes<"radius" | "tube" | "tubularSegments" | "radialSegments" | "p" | "q">;

  static fromJSON({ radius, tube, tubularSegments, radialSegments, p, q }: Plain): TorusKnotGeometry {
    return new TorusKnotGeometry(radius, tube, tubularSegments, radialSegments, p, q);
  }

  constructor(radius = 1, tube = 0.4, tubularSegments = 64, radialSegments = 8, p = 2, q = 3) {
    super();
    this.parameters = { radius, tube, tubularSegments, radialSegments, p, q };
    const rows = Math.floor(tubularSegments);
    const columns = Math.floor(radialSegments);
    const positions: number[] = [];
    const normals: number[] = [];
    const uvs: number[] = [];

    const place = (u: number, into: Vector3) => {
      const through = (q / p) * u;
      const out = radius * (2 + Math.cos(through));
      return into.set(out * 0.5 * Math.cos(u), out * Math.sin(u) * 0.5, radius * Math.sin(through) * 0.5);
    };
    const here = new Vector3();
    const ahead = new Vector3();
    const along = new Vector3();
    const normal = new Vector3();
    const binormal = new Vector3();
    const at = new Vector3();
    for (let row = 0; row <= rows; row++) {
      const u = (row / rows) * p * Math.PI * 2;
      place(u, here);
      place(u + 0.01, ahead);
      along.subVectors(ahead, here);
      normal.addVectors(ahead, here);
      binormal.crossVectors(along, normal);
      normal.crossVectors(binormal, along).normalize();
      binormal.normalize();
      for (let column = 0; column <= columns; column++) {
        const v = (column / columns) * Math.PI * 2;
        const x = -tube * Math.cos(v);
        const y = tube * Math.sin(v);
        at.set(here.x + (x * normal.x + y * binormal.x), here.y + (x * normal.y + y * binormal.y), here.z + (x * normal.z + y * binormal.z));
        positions.push(at.x, at.y, at.z);
        at.sub(here).normalize();
        normals.push(at.x, at.y, at.z);
        uvs.push(row / rows, column / columns);
      }
    }
    fill(this, fields(rows, columns), positions, normals, uvs);
  }
}

/** Turned on a lathe: an outline of distance from the axis (x) and height (y), taken round the y axis. */
export class LatheGeometry extends BufferGeometry {
  override readonly type: string = "LatheGeometry";
  readonly parameters: Sizes<"segments" | "phiStart" | "phiLength"> & { readonly points: Vector2[] };

  static fromJSON({ points, segments, phiStart, phiLength }: Plain): LatheGeometry {
    return new LatheGeometry(
      points.map(({ x, y }: Vector2) => new Vector2(x, y)),
      segments,
      phiStart,
      phiLength,
    );
  }

  constructor(points: Vector2[] = [new Vector2(0, -0.5), new Vector2(0.5, 0), new Vector2(0, 0.5)], segments = 12, phiStart = 0, phiLength = Math.PI * 2) {
    super();
    this.parameters = { points, segments, phiStart, phiLength };
    const columns = Math.floor(segments);
    const last = points.length - 1;
    const index: number[] = [];
    const positions: number[] = [];
    const normals: number[] = [];
    const uvs: number[] = [];

    // The normals of the outline itself: those of the two lines that meet at a point, added up. A longer line counts for more.
    const outline: Vector3[] = [];
    const before = new Vector3();
    for (let i = 0; i < last; i++) {
      const line = new Vector3(points[i + 1]!.y - points[i]!.y, -(points[i + 1]!.x - points[i]!.x), 0);
      outline.push((i ? line.clone().add(before) : line.clone()).normalize());
      before.copy(line);
    }
    outline.push(before.normalize());

    for (let column = 0; column <= columns; column++) {
      const phi = phiStart + column * (1 / columns) * clamp(phiLength, 0, Math.PI * 2);
      const sin = Math.sin(phi);
      const cos = Math.cos(phi);
      points.forEach((p, i) => {
        const n = outline[i]!;
        positions.push(p.x * sin, p.y, p.x * cos);
        normals.push(n.x * sin, n.y, n.x * cos);
        uvs.push(column / columns, i / last);
        if (column === columns || i === last) return;
        const a = column * points.length + i;
        const b = a + points.length;
        index.push(a, b, a + 1, b + 1, a + 1, b);
      });
    }
    this.setIndex(index)
      .setAttribute("position", new Float32BufferAttribute(positions, 3))
      .setAttribute("uv", new Float32BufferAttribute(uvs, 2))
      .setAttribute("normal", new Float32BufferAttribute(normals, 3));
  }
}

/** Upright round the y axis, with half a ball at each end. `height` is that of the straight part between them. */
export class CapsuleGeometry extends BufferGeometry {
  override readonly type: string = "CapsuleGeometry";
  readonly parameters: Sizes<"radius" | "height" | "capSegments" | "radialSegments" | "heightSegments">;

  static fromJSON({ radius, height, capSegments, radialSegments, heightSegments }: Plain): CapsuleGeometry {
    return new CapsuleGeometry(radius, height, capSegments, radialSegments, heightSegments);
  }

  constructor(radius = 1, height = 1, capSegments = 4, radialSegments = 8, heightSegments = 1) {
    super();
    this.parameters = { radius, height, capSegments, radialSegments, heightSegments };
    const long = Math.max(0, height);
    const bend = Math.max(1, Math.floor(capSegments));
    const columns = Math.max(3, Math.floor(radialSegments));
    const straight = Math.max(1, Math.floor(heightSegments));
    const rows = bend * 2 + straight;
    const arc = (Math.PI / 2) * radius;
    const index: number[] = [];
    const positions: number[] = [];
    const normals: number[] = [];
    const uvs: number[] = [];
    const n = new Vector3();
    for (let row = 0; row <= rows; row++) {
      // From the bottom up: height, distance from the axis, how steep the normal is, and the way covered so far.
      let y: number;
      let ring = radius;
      let rise = 0;
      let way: number;
      if (row <= bend) {
        const angle = ((row / bend) * Math.PI) / 2;
        y = -long / 2 - radius * Math.cos(angle);
        ring = radius * Math.sin(angle);
        rise = -radius * Math.cos(angle);
        way = (row / bend) * arc;
      } else if (row <= bend + straight) {
        const t = (row - bend) / straight;
        y = -long / 2 + t * long;
        way = arc + t * long;
      } else {
        const t = (row - bend - straight) / bend;
        const angle = (t * Math.PI) / 2;
        y = long / 2 + radius * Math.sin(angle);
        ring = radius * Math.cos(angle);
        rise = radius * Math.sin(angle);
        way = arc + long + t * arc;
      }
      const v = clamp(way / (2 * arc + long), 0, 1);
      const shift = row === 0 ? -0.5 / columns : row === rows ? 0.5 / columns : 0;
      for (let column = 0; column <= columns; column++) {
        const u = column / columns;
        const sin = Math.sin(u * Math.PI * 2);
        const cos = Math.cos(u * Math.PI * 2);
        positions.push(-ring * cos, y, ring * sin);
        n.set(-ring * cos, rise, ring * sin).normalize();
        normals.push(n.x, n.y, n.z);
        uvs.push(u + shift, v);
      }
      if (row > 0)
        for (let column = 0; column < columns; column++) {
          const a = (row - 1) * (columns + 1) + column;
          const b = a + columns + 1;
          index.push(a, a + 1, b, a + 1, b + 1, b);
        }
    }
    fill(this, index, positions, normals, uvs);
  }
}

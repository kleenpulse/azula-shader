import type { Plain } from "../stock.ts";
import { fields, fill, type Sizes } from "./build.ts";
import { BufferGeometry } from "./geometry.ts";

/** A rectangle that looks towards +z. */
export class PlaneGeometry extends BufferGeometry {
  override readonly type: string = "PlaneGeometry";
  readonly parameters: Sizes<"width" | "height" | "widthSegments" | "heightSegments">;

  /** Makes it again from what `toJSON` has written. */
  static fromJSON({ width, height, widthSegments, heightSegments }: Plain): PlaneGeometry {
    return new PlaneGeometry(width, height, widthSegments, heightSegments);
  }

  constructor(width = 1, height = 1, widthSegments = 1, heightSegments = 1) {
    super();
    this.parameters = { width, height, widthSegments, heightSegments };
    const columns = Math.floor(widthSegments);
    const rows = Math.floor(heightSegments);
    const positions: number[] = [];
    const normals: number[] = [];
    const uvs: number[] = [];
    for (let row = 0; row <= rows; row++)
      for (let column = 0; column <= columns; column++) {
        positions.push(column * (width / columns) - width / 2, -(row * (height / rows) - height / 2), 0);
        normals.push(0, 0, 1);
        uvs.push(column / columns, 1 - row / rows);
      }
    fill(this, fields(rows, columns), positions, normals, uvs);
  }
}

/** A disc that looks towards +z, or a slice of one. */
export class CircleGeometry extends BufferGeometry {
  override readonly type: string = "CircleGeometry";
  readonly parameters: Sizes<"radius" | "segments" | "thetaStart" | "thetaLength">;

  static fromJSON({ radius, segments, thetaStart, thetaLength }: Plain): CircleGeometry {
    return new CircleGeometry(radius, segments, thetaStart, thetaLength);
  }

  constructor(radius = 1, segments = 32, thetaStart = 0, thetaLength = Math.PI * 2) {
    super();
    this.parameters = { radius, segments, thetaStart, thetaLength };
    const slices = Math.max(3, segments);
    const index: number[] = [];
    const positions = [0, 0, 0];
    const normals = [0, 0, 1];
    const uvs = [0.5, 0.5];
    for (let i = 0; i <= slices; i++) {
      const angle = thetaStart + (i / slices) * thetaLength;
      const x = radius * Math.cos(angle);
      const y = radius * Math.sin(angle);
      positions.push(x, y, 0);
      normals.push(0, 0, 1);
      uvs.push((x / radius + 1) / 2, (y / radius + 1) / 2);
    }
    for (let i = 1; i <= slices; i++) index.push(i, i + 1, 0);
    fill(this, index, positions, normals, uvs);
  }
}

/** A disc with a round hole in it. Its picture is laid over the whole disc. */
export class RingGeometry extends BufferGeometry {
  override readonly type: string = "RingGeometry";
  readonly parameters: Sizes<"innerRadius" | "outerRadius" | "thetaSegments" | "phiSegments" | "thetaStart" | "thetaLength">;

  static fromJSON({ innerRadius, outerRadius, thetaSegments, phiSegments, thetaStart, thetaLength }: Plain): RingGeometry {
    return new RingGeometry(innerRadius, outerRadius, thetaSegments, phiSegments, thetaStart, thetaLength);
  }

  constructor(innerRadius = 0.5, outerRadius = 1, thetaSegments = 32, phiSegments = 1, thetaStart = 0, thetaLength = Math.PI * 2) {
    super();
    this.parameters = { innerRadius, outerRadius, thetaSegments, phiSegments, thetaStart, thetaLength };
    const columns = Math.max(3, thetaSegments);
    const rows = Math.max(1, phiSegments);
    const positions: number[] = [];
    const normals: number[] = [];
    const uvs: number[] = [];
    let radius = innerRadius;
    for (let row = 0; row <= rows; row++) {
      for (let column = 0; column <= columns; column++) {
        const angle = thetaStart + (column / columns) * thetaLength;
        const x = radius * Math.cos(angle);
        const y = radius * Math.sin(angle);
        positions.push(x, y, 0);
        normals.push(0, 0, 1);
        uvs.push((x / outerRadius + 1) / 2, (y / outerRadius + 1) / 2);
      }
      radius += (outerRadius - innerRadius) / rows;
    }
    fill(this, fields(rows, columns), positions, normals, uvs);
  }
}

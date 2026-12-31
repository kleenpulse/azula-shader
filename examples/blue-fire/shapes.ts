import {
  BoxGeometry,
  CylinderGeometry,
  IcosahedronGeometry,
  LatheGeometry,
  mergeGeometries,
  mergeVertices,
  Vector2,
  type BufferGeometry,
} from "../../index.ts";

const turned = (points: [number, number][], segments: number) =>
  new LatheGeometry(
    points.map(([r, y]) => new Vector2(r, y)),
    segments,
  );

/** Part of a circle, for profiles: from angle `a` to `b` in degrees, round (x, y). */
const arc = (x: number, y: number, r: number, a: number, b: number, steps = 8): [number, number][] =>
  Array.from({ length: steps + 1 }, (_, i) => {
    const t = ((a + ((b - a) * i) / steps) * Math.PI) / 180;
    return [x + Math.cos(t) * r, y + Math.sin(t) * r];
  });

/** A fluted column, nine metres high. It grows thinner towards the top, but not evenly, as the old ones do. */
export function columnShape(): BufferGeometry {
  const FLUTES = 20;
  const shaft = new CylinderGeometry(1, 1, 8.2, FLUTES * 8, 8, true).translate(0, 4.8, 0);
  const at = shaft.attributes.position!;
  for (let i = 0; i < at.count; i++) {
    const high = (at.getY(i) - 0.7) / 8.2;
    const angle = Math.atan2(at.getX(i), at.getZ(i));
    // −1…1 across one flute, with a narrow edge left standing between two of them.
    const across = ((((angle / (2 * Math.PI)) * FLUTES) % 1) + 1) % 1;
    const u = Math.min(1, Math.abs(across - 0.5) * 2.25);
    const r = 0.47 * (1 - 0.17 * high ** 1.6) - 0.042 * Math.sqrt(1 - u * u);
    at.setX(i, Math.sin(angle) * r).setZ(i, Math.cos(angle) * r);
  }
  shaft.computeVertexNormals();
  const foot = turned(
    [
      [0.68, 0.22],
      ...arc(0.6, 0.32, 0.1, -90, 90),
      [0.555, 0.43],
      ...arc(0.62, 0.5, 0.07, -120, -240, 6),
      [0.55, 0.57],
      ...arc(0.52, 0.63, 0.055, -90, 90),
      [0.46, 0.7],
    ],
    72,
  );
  const plinth = new BoxGeometry(1.42, 0.22, 1.42).translate(0, 0.11, 0);
  return mergeGeometries([shaft, foot, plinth]);
}

/** A bowl on a turned stem. The radius of its mouth is 1 and its rim lies at a height of 0. */
export function bowlShape(): BufferGeometry {
  const outside = Array.from({ length: 22 }, (_, i): [number, number] => {
    const t = (i / 21) * Math.PI * 0.5;
    return [0.13 + 0.87 * Math.sin(t) ** 0.9, -0.5 * Math.cos(t) - 0.03];
  });
  const inside = Array.from({ length: 14 }, (_, i): [number, number] => {
    const t = (1 - i / 13) * Math.PI * 0.5;
    return [0.95 * Math.sin(t), -0.42 * Math.cos(t) - 0.02];
  });
  return turned(
    [
      [0.62, -1.86],
      [0.62, -1.8],
      ...arc(0.56, -1.74, 0.06, -60, 90, 6),
      [0.4, -1.63],
      [0.22, -1.5],
      [0.135, -1.3],
      ...arc(0.13, -1.13, 0.085, -80, 80, 8),
      [0.1, -0.98],
      [0.095, -0.78],
      ...arc(0.12, -0.66, 0.07, -80, 80, 8),
      ...outside,
      ...arc(1.0, 0.015, 0.045, -40, 200, 10),
      ...inside,
    ],
    96,
  );
}

/** One lump of charcoal, broken and not round at all. */
export function lumpShape(): BufferGeometry {
  // Without its texture coordinates, which nobody reads, the corners of its faces can be welded together.
  const lump = mergeVertices(new IcosahedronGeometry(1, 3).deleteAttribute("uv").deleteAttribute("normal"));
  const at = lump.attributes.position!;
  for (let i = 0; i < at.count; i++) {
    const [x, y, z] = [at.getX(i), at.getY(i), at.getZ(i)];
    const dent =
      0.8 +
      0.16 * Math.sin(x * 4.1 + z * 2.3) +
      0.13 * Math.sin(y * 5.3 - x * 3.1) +
      0.09 * Math.sin(z * 7.7 + y * 4.9) -
      0.07 * Math.abs(Math.sin(x * 9.1 + y * 6.7 - z * 3.3));
    at.setXYZ(i, x * dent, y * dent * 0.78, z * dent * 1.2);
  }
  lump.computeVertexNormals();
  return lump;
}

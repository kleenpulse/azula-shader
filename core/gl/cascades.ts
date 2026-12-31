import { Matrix4 } from "../math/matrix4.ts";
import type { Vector2 } from "../math/vector2.ts";
import { Vector3 } from "../math/vector3.ts";
import { Vector4 } from "../math/vector4.ts";
import { OrthographicCamera, type Camera } from "../objects/camera.ts";
import type { DirectionalLightShadow } from "../objects/lights.ts";

/** The shaders have room for so many maps of one sun. */
export const MOST = 4;
/** A map can lie at so many places within its own width. So as long as nothing moves, it is not drawn again for every step of whoever looks. */
const STEPS = 16;
/** So many of its points are kept free at every edge, for what is blurred across it. */
const RIM = 12;
/** How the maps share what is seen: evenly with 0, and with 1 so that each reaches so many times as far as the one before. */
const UNEVEN = 0.8;

const CORNERS = [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const; // prettier-ignore
const starts = CORNERS.map(() => new Vector3());
const ways = CORNERS.map(() => new Vector3());
const front = CORNERS.map(() => new Vector3());
const back = CORNERS.map(() => new Vector3());
const nearest = new Vector3();
const farthest = new Vector3();
const middle = new Vector3();
const axes = [new Vector3(), new Vector3(), new Vector3()] as const;
const sizing = new Matrix4();
const viewer = new Vector3();

/** The same length, or a little more. Whatever is worked out a little differently each time comes out as one and the same number. */
const tidy = (length: number): number => {
  const unit = 2 ** Math.floor(Math.log2(length)) / 64;
  return Math.ceil(length / unit - 1e-6) * unit;
};
const spread = (corners: readonly Vector3[], from: Vector3): number => Math.max(...corners.map((corner) => corner.distanceTo(from)));

/** Everything between two distances from the camera lies in this ball. However the camera is turned, it stays as large. */
function ball(from: number, to: number, first: number): number {
  for (const [corners, distance, center] of [
    [front, from, nearest],
    [back, to, farthest],
  ] as const) {
    center.set(0, 0, 0);
    corners.forEach((corner, i) => center.addScaledVector(corner.copy(starts[i]!).addScaledVector(ways[i]!, distance - first), 0.25));
  }
  const [small, large, apart] = [spread(front, nearest), spread(back, farthest), nearest.distanceTo(farthest)];
  // As far from the corners in front as from those at the back, if there is such a point between them.
  const at = apart > 0 ? (apart * apart + large * large - small * small) / (2 * apart * apart) : 0;
  middle.lerpVectors(nearest, farthest, Math.min(Math.max(at, 0), 1));
  return Math.max(spread(front, middle), spread(back, middle));
}

/**
 * The maps of a sun that follows whoever looks. Zhang, Sun, Xu and Lun, "Parallel-Split Shadow Maps for Large-scale Virtual Environments"
 * (2006), and Valient, "Stable Rendering of Cascaded Shadow Maps" (ShaderX6, 2008): what is seen is cut into slices, and each gets a map that is
 * as large as a ball around it. So a map never changes its size, and it only ever moves by whole points, or its edges would crawl.
 */
export class Cascades {
  /** What each of the maps sees. All of them look along the light, and what is equally far away in one is so in all. */
  readonly cameras: OrthographicCamera[] = [];
  /** How many there are, how wide the first of them is, how deep all of them are, and up to where between its middle and its edge each may be used. */
  readonly sizes = new Vector4();
  /**
   * For each of them where on it the camera is, how many times as wide the first one is, and how far down the camera is. `shadow.matrix` counts
   * from the camera, in widths of the first map and in depths: multiplied by the third number and with the first two added this is a place on the map.
   */
  readonly places = new Float32Array(MOST * 4);

  /** `shadow` already looks the right way, and each map has so many points across. */
  fit(shadow: DirectionalLightShadow, camera: Camera, points: number): void {
    const { near = 0.1, far = Infinity } = camera as Camera & { near?: number; far?: number };
    const { matrixWorld, projectionMatrixInverse } = camera;
    CORNERS.forEach(([x, y], i) => {
      starts[i]!.set(x, y, -1).applyMatrix4(projectionMatrixInverse);
      // So far along each edge of what is seen, one is one farther away.
      const way = ways[i]!.set(x, y, 0).applyMatrix4(projectionMatrixInverse).sub(starts[i]!);
      way.divideScalar(-way.z);
    });
    const count = Math.min(Math.max(Math.ceil(shadow.cascades), 1), MOST);
    const end = Math.max(Math.min(shadow.distance, far), near + 1e-6);
    const least = Math.max(near, end / 1000);
    const cut = (i: number): number => {
      const [even, grown] = [near + ((end - near) * i) / count, least * (end / least) ** (i / count)];
      return i === 0 ? near : even + (grown - even) * UNEVEN;
    };
    const size = matrixWorld.getMaxScaleOnAxis();
    const free = Math.min(RIM, points / 8) / points;
    /** Half as wide as a map has to be that holds such a ball, wherever between two of its places the middle of that is. */
    const half = (radius: number): number => tidy(radius * size) / (1 - 1 / STEPS - 2 * free);
    const sun = shadow.camera.matrixWorld;
    sun.extractBasis(...axes);
    const [right, up, towards] = axes;
    const place = (axis: Vector3, half: number): number => {
      const step = (2 * half) / STEPS;
      return Math.round(axis.dot(middle) / step) * step;
    };

    // All of them begin and end at the same distance from the sun. Then one number says how far away something is, whichever map it is looked up in.
    const whole = half(ball(near, end, near));
    middle.applyMatrix4(matrixWorld);
    const top = place(towards, whole) + whole + shadow.camera.far;
    const deep = 2 * whole + shadow.camera.far;
    viewer.setFromMatrixPosition(matrixWorld);
    const [viewerX, viewerY, viewerZ] = [right.dot(viewer), up.dot(viewer), towards.dot(viewer)];
    let wide = 0;
    this.cameras.length = Math.min(this.cameras.length, count);
    for (let i = 0; i < count; i++) {
      const own = (this.cameras[i] ??= new OrthographicCamera());
      const width = half(ball(cut(i), cut(i + 1), near));
      middle.applyMatrix4(matrixWorld);
      const [across, along] = [place(right, width), place(up, width)];
      if (i === 0) wide = width;
      Object.assign(own, { left: -width, right: width, top: width, bottom: -width, near: 0, far: deep });
      own.updateProjectionMatrix();
      own.quaternion.setFromRotationMatrix(sun);
      own.position.set(0, 0, 0).addScaledVector(right, across).addScaledVector(up, along).addScaledVector(towards, top);
      own.updateMatrixWorld();
      this.places.set([(viewerX - across) / (2 * width) + 0.5, (viewerY - along) / (2 * width) + 0.5, wide / width, (top - viewerZ) / deep], i * 4);
    }
    this.sizes.set(count, 2 * wide, deep, 1 - 2 * free);
    const [flat, down] = [1 / (2 * wide), -1 / deep];
    shadow.matrix
      .makeBasis(right, up, towards)
      .transpose()
      .setPosition(-viewerX, -viewerY, -viewerZ)
      .premultiply(sizing.makeScale(flat, flat, down));
  }

  /** Where the map with this number is on the picture that holds all of them side by side, in points. */
  static tile(i: number, { x, y }: Vector2, into: Vector4): Vector4 {
    return into.set((i & 1) * x, (i >> 1) * y, x, y);
  }
}

const all = new WeakMap<DirectionalLightShadow, Cascades>();
/** Those of a shadow, which are asked for by whoever draws them and by whoever tells the shaders about them. */
export function cascadesOf(shadow: DirectionalLightShadow): Cascades {
  let own = all.get(shadow);
  if (!own) all.set(shadow, (own = new Cascades()));
  return own;
}

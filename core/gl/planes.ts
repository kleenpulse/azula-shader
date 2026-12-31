import { Plane } from "../math/plane.ts";
import { Matrix3 } from "../math/matrix3.ts";
import type { Camera } from "../objects/camera.ts";
import type { AnyMaterial } from "./library.ts";

/** What cuts things off in one picture. */
export interface Cutters {
  /** The planes that cut everything, and whether those of single materials count. */
  readonly planes: readonly Plane[];
  readonly local: boolean;
}

/** There will never be so many planes. */
const MOST = 1024;
const scratch = new Plane();
const turn = new Matrix3();

/**
 * In one number how many planes cut a surface, and how many of those only cut away what lies behind all of them. A shader of one's own has
 * to say that it knows them.
 */
export function cutsOf({ planes, local }: Cutters, m: AnyMaterial): number {
  if (m.isShaderMaterial === true && m.clipping !== true) return 0;
  const own = local && m.clippingPlanes ? m.clippingPlanes.length : 0;
  return (planes.length + own) * MOST + (m.clipIntersection ? own : 0);
}
export const planesIn = (cuts: number): number => Math.floor(cuts / MOST);
export const crossedIn = (cuts: number): number => cuts % MOST;

/** Writes them down for a shader as this camera sees them. Without a camera they are where they are in the world. */
export function writePlanes({ planes, local }: Cutters, { clippingPlanes }: AnyMaterial, camera: Camera | null): Float32Array {
  const all = local && clippingPlanes ? [...planes, ...clippingPlanes] : planes;
  const into = new Float32Array(all.length * 4);
  if (camera) turn.getNormalMatrix(camera.matrixWorldInverse);
  for (let i = 0; i < all.length; i++) {
    const plane = scratch.copy(all[i]!);
    if (camera) plane.applyMatrix4(camera.matrixWorldInverse, turn);
    plane.normal.toArray(into, i * 4);
    into[i * 4 + 3] = plane.constant;
  }
  return into;
}

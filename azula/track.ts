import { PerspectiveCamera, Vector3 } from "../core/index.ts";
import { clamp, inOut, wander } from "./ease.ts";
import type { Timeline } from "./timeline.ts";
import type { Frame } from "./types.ts";

/**
 * A camera move, written as a few keys. Each key is pinned to a share of a beat's move, so changing
 * how long a move takes never breaks the shot.
 */
export interface Key {
  /** Beat whose move this key belongs to, and the share of that move (0 leaves the last stop, 1 is the stop). */
  beat: string;
  at: number;
  pos: [number, number, number];
  look: [number, number, number];
  /** Vertical field of view in degrees. */
  fov?: number;
  /** Lean of the horizon, in degrees. */
  roll?: number;
  /** What is in focus: distance in world units. Left out, it is the distance to `look`. */
  focus?: number;
  aperture?: number;
  /** The camera comes to rest here. Put it on every stop. */
  hold?: boolean;
}

export interface Shot {
  pos: Vector3;
  look: Vector3;
  fov: number;
  roll: number;
  focus: number;
  aperture: number;
}

interface Row {
  t: number;
  v: number[];
  m: number[];
  hold: boolean;
}

export class CameraTrack {
  private rows: Row[];
  private out: Shot = { pos: new Vector3(), look: new Vector3(), fov: 35, roll: 0, focus: 10, aperture: 0 };

  constructor(timeline: Timeline, keys: Key[]) {
    let fov = 35;
    let roll = 0;
    let aperture = 0;
    this.rows = keys.map((k) => {
      fov = k.fov ?? fov;
      roll = k.roll ?? roll;
      aperture = k.aperture ?? aperture;
      const focus = k.focus ?? Math.hypot(k.pos[0] - k.look[0], k.pos[1] - k.look[1], k.pos[2] - k.look[2]);
      return { t: timeline.at(k.beat, k.at), v: [...k.pos, ...k.look, fov, roll, Math.log(Math.max(focus, 1e-4)), aperture], m: [], hold: k.hold ?? false };
    });
    this.rows.sort((a, b) => a.t - b.t);
    this.rows.forEach((r, i) => {
      const a = this.rows[i - 1];
      const b = this.rows[i + 1];
      r.m = r.v.map((v, c) => {
        if (r.hold || !a || !b || b.t === a.t) return 0;
        // A tangent that never overshoots its neighbours.
        const d0 = (v - a.v[c]!) / Math.max(r.t - a.t, 1e-4);
        const d1 = (b.v[c]! - v) / Math.max(b.t - r.t, 1e-4);
        if (d0 * d1 <= 0) return 0;
        const m = (b.v[c]! - a.v[c]!) / (b.t - a.t);
        return Math.sign(m) * Math.min(Math.abs(m), 3 * Math.abs(d0), 3 * Math.abs(d1));
      });
    });
  }

  at(T: number): Shot {
    const { rows, out } = this;
    let i = 0;
    while (i < rows.length - 2 && T >= rows[i + 1]!.t) i++;
    const a = rows[i]!;
    const b = rows[Math.min(i + 1, rows.length - 1)]!;
    const d = Math.max(b.t - a.t, 1e-4);
    const u = clamp((T - a.t) / d);
    const g = (c: number) => {
      if (a === b) return a.v[c]!;
      if (a.hold && b.hold) return a.v[c]! + (b.v[c]! - a.v[c]!) * inOut(u);
      const u2 = u * u;
      const u3 = u2 * u;
      return (2 * u3 - 3 * u2 + 1) * a.v[c]! + (u3 - 2 * u2 + u) * a.m[c]! * d + (3 * u2 - 2 * u3) * b.v[c]! + (u3 - u2) * b.m[c]! * d;
    };
    out.pos.set(g(0), g(1), g(2));
    out.look.set(g(3), g(4), g(5));
    out.fov = g(6);
    out.roll = g(7);
    out.focus = Math.exp(g(8));
    out.aperture = Math.max(0, g(9));
    return out;
  }
}

const right = new Vector3();
const up = new Vector3();
const dir = new Vector3();
const UP = new Vector3(0, 1, 0);

/**
 * Points a camera along a shot, adds the small drift of a hand-held camera and a lean toward the pointer,
 * and widens the lens on narrow screens so the subject stays in frame.
 */
export function aim(camera: PerspectiveCamera, shot: Shot, f: Frame, opts: { drift?: number; lean?: number; up?: Vector3 } = {}): void {
  const { drift = 1, lean = 1 } = opts;
  const worldUp = opts.up ?? UP;
  const dist = shot.pos.distanceTo(shot.look);
  dir.subVectors(shot.look, shot.pos).normalize();
  right.crossVectors(dir, worldUp);
  // Looking straight down, "up" and "ahead" are the same line: use north as up instead.
  if (right.lengthSq() < 1e-5) right.set(1, 0, 0);
  right.normalize();
  up.crossVectors(right, dir);
  const dx = (wander(f.life * 0.23, 1) * 0.004 * drift + f.pointer.sx * 0.018 * lean) * dist;
  const dy = (wander(f.life * 0.19, 2) * 0.003 * drift + f.pointer.sy * 0.011 * lean) * dist;
  camera.position.copy(shot.pos).addScaledVector(right, dx).addScaledVector(up, dy);
  camera.up.copy(up);
  camera.lookAt(shot.look);
  camera.rotateZ((shot.roll * Math.PI) / 180 + wander(f.life * 0.17, 3) * 0.0012 * drift);
  const wide = 16 / 9;
  const half = Math.tan((shot.fov * Math.PI) / 360);
  camera.fov = (Math.atan(f.aspect < wide ? half * Math.min(1.9, wide / f.aspect) : half) * 360) / Math.PI;
  camera.aspect = f.aspect;
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld(true);
}

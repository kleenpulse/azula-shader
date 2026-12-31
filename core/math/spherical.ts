import { clamp } from "./mathutils.ts";
import type { Vector3Like } from "./vector3.ts";

/** A place on a ball, as on a globe: how far from its centre, how far down from the pole, and how far round. Angles are in radians. */
export class Spherical {
  radius: number;
  /** From straight up (0) to straight down (π). */
  phi: number;
  /** Round the y axis, from +z (0) over +x to −z (π). */
  theta: number;

  constructor(radius = 1, phi = 0, theta = 0) {
    this.radius = radius;
    this.phi = phi;
    this.theta = theta;
  }

  set(radius: number, phi: number, theta: number): this {
    this.radius = radius;
    this.phi = phi;
    this.theta = theta;
    return this;
  }

  clone(): this {
    return new (this.constructor as new () => this)().copy(this);
  }

  copy(from: Spherical): this {
    return this.set(from.radius, from.phi, from.theta);
  }

  /** Keeps a little away from both poles: a camera that looks down from exactly there does not know which way is up. */
  makeSafe(): this {
    this.phi = clamp(this.phi, 1e-6, Math.PI - 1e-6);
    return this;
  }

  setFromVector3(v: Vector3Like): this {
    return this.setFromCartesianCoords(v.x, v.y, v.z);
  }

  setFromCartesianCoords(x: number, y: number, z: number): this {
    const radius = Math.sqrt(x * x + y * y + z * z);
    return radius === 0 ? this.set(0, 0, 0) : this.set(radius, Math.acos(clamp(y / radius, -1, 1)), Math.atan2(x, z));
  }
}

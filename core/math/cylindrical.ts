import type { Vector3Like } from "./vector3.ts";

/** A place round a column: how far from its middle, how far round, and how high. The angle is in radians. */
export class Cylindrical {
  radius: number;
  /** Round the y axis, from +z (0) over +x to −z (π). */
  theta: number;
  y: number;

  constructor(radius = 1, theta = 0, y = 0) {
    this.radius = radius;
    this.theta = theta;
    this.y = y;
  }

  set(radius: number, theta: number, y: number): this {
    this.radius = radius;
    this.theta = theta;
    this.y = y;
    return this;
  }

  clone(): this {
    return new (this.constructor as new () => this)().copy(this);
  }

  copy(from: Cylindrical): this {
    return this.set(from.radius, from.theta, from.y);
  }

  setFromVector3(v: Vector3Like): this {
    return this.setFromCartesianCoords(v.x, v.y, v.z);
  }

  setFromCartesianCoords(x: number, y: number, z: number): this {
    return this.set(Math.sqrt(x * x + z * z), Math.atan2(x, z), y);
  }
}

import { Vector3, type Vector3Like } from "./vector3.ts";

/** How much each of the nine waves counts for the light that comes from one direction. */
const SEEN = [0.282095, 0.488603, 1.092548, 0.315392, 0.546274] as const;

/**
 * The light that comes from all around, in nine colours: the first is the same on every side, the next three say from which side more of it
 * comes, the last five how it changes in between. Too coarse for a reflection, but all that a matt surface can show of its surroundings.
 *
 * Ramamoorthi and Hanrahan, "An Efficient Representation for Irradiance Environment Maps" (SIGGRAPH 2001).
 */
export class SphericalHarmonics3 {
  coefficients: Vector3[] = Array.from({ length: 9 }, () => new Vector3());

  get isSphericalHarmonics3(): true {
    return true;
  }

  /** Takes the numbers of nine vectors. */
  set(coefficients: readonly Vector3Like[]): this {
    return this.each((mine, i) => mine.copy(coefficients[i]!));
  }
  zero(): this {
    return this.each((mine) => mine.set(0, 0, 0));
  }

  /** The light that comes from a direction, which has to have the length 1. */
  getAt(normal: Vector3Like, target: Vector3): Vector3 {
    SphericalHarmonics3.getBasisAt(normal, waves);
    return this.sum(target);
  }

  /** The light that falls on a surface from its whole half of the sky. `normal` is where the surface looks, and has the length 1. */
  getIrradianceAt(normal: Vector3Like, target: Vector3): Vector3 {
    const { x, y, z } = normal;
    waves[0] = 0.886227;
    waves[1] = 2 * 0.511664 * y;
    waves[2] = 2 * 0.511664 * z;
    waves[3] = 2 * 0.511664 * x;
    waves[4] = 2 * 0.429043 * x * y;
    waves[5] = 2 * 0.429043 * y * z;
    waves[6] = 0.743125 * z * z - 0.247708;
    waves[7] = 2 * 0.429043 * x * z;
    waves[8] = 0.429043 * (x * x - y * y);
    return this.sum(target);
  }

  add(sh: SphericalHarmonics3): this {
    return this.each((mine, i) => mine.add(sh.coefficients[i]!));
  }
  addScaledSH(sh: SphericalHarmonics3, s: number): this {
    return this.each((mine, i) => mine.addScaledVector(sh.coefficients[i]!, s));
  }
  scale(s: number): this {
    return this.each((mine) => mine.multiplyScalar(s));
  }
  lerp(sh: SphericalHarmonics3, alpha: number): this {
    return this.each((mine, i) => mine.lerp(sh.coefficients[i]!, alpha));
  }

  equals(sh: SphericalHarmonics3): boolean {
    return this.coefficients.every((mine, i) => mine.equals(sh.coefficients[i]!));
  }
  copy(sh: SphericalHarmonics3): this {
    return this.set(sh.coefficients);
  }
  clone(): this {
    return new (this.constructor as new () => this)().copy(this);
  }

  fromArray(array: ArrayLike<number>, offset = 0): this {
    return this.each((mine, i) => mine.fromArray(array, offset + i * 3));
  }
  toArray(array?: number[], offset?: number): number[];
  toArray(array: ArrayLike<number>, offset?: number): ArrayLike<number>;
  toArray(array: ArrayLike<number> = [], offset = 0): ArrayLike<number> {
    this.each((mine, i) => mine.toArray(array, offset + i * 3));
    return array;
  }

  /** How much each of the nine counts in a direction of the length 1. */
  static getBasisAt(normal: Vector3Like, shBasis: number[]): void {
    const { x, y, z } = normal;
    shBasis[0] = SEEN[0];
    shBasis[1] = SEEN[1] * y;
    shBasis[2] = SEEN[1] * z;
    shBasis[3] = SEEN[1] * x;
    shBasis[4] = SEEN[2] * x * y;
    shBasis[5] = SEEN[2] * y * z;
    shBasis[6] = SEEN[3] * (3 * z * z - 1);
    shBasis[7] = SEEN[2] * x * z;
    shBasis[8] = SEEN[4] * (x * x - y * y);
  }

  private each(change: (mine: Vector3, i: number) => unknown): this {
    this.coefficients.forEach(change);
    return this;
  }
  /** Each of the nine colours as often as `waves` says. */
  private sum(target: Vector3): Vector3 {
    target.set(0, 0, 0);
    this.coefficients.forEach((colour, i) => target.addScaledVector(colour, waves[i]!));
    return target;
  }
}

const waves: number[] = [];

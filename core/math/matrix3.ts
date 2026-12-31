import type { Matrix4 } from "./matrix4.ts";
import type { Vector2Like } from "./vector2.ts";
import type { Vector3 } from "./vector3.ts";

export type Matrix3Tuple = [number, number, number, number, number, number, number, number, number];

/** Nine numbers: how something is turned and stretched in space, or turned, stretched and moved in a picture. */
export class Matrix3 {
  /** Column by column, as WebGL wants them. `set` and the constructor take them row by row, as they are written on paper. */
  elements: Matrix3Tuple = [1, 0, 0, 0, 1, 0, 0, 0, 1];

  constructor();
  // prettier-ignore
  constructor(
    n11: number, n12: number, n13: number,
    n21: number, n22: number, n23: number,
    n31: number, n32: number, n33: number,
  );
  constructor(...rows: number[]) {
    if (rows.length > 0) this.set(...(rows as Matrix3Tuple));
  }

  get isMatrix3(): true {
    return true;
  }

  // prettier-ignore
  set(
    n11: number, n12: number, n13: number,
    n21: number, n22: number, n23: number,
    n31: number, n32: number, n33: number,
  ): this {
    const e = this.elements;
    e[0] = n11; e[3] = n12; e[6] = n13;
    e[1] = n21; e[4] = n22; e[7] = n23;
    e[2] = n31; e[5] = n32; e[8] = n33;
    return this;
  }

  identity(): this {
    return this.set(1, 0, 0, 0, 1, 0, 0, 0, 1);
  }

  clone(): this {
    return new (this.constructor as new () => this)().copy(this);
  }

  copy(m: Matrix3): this {
    return this.fromArray(m.elements);
  }

  /** Its three columns: what becomes of x, y and z. */
  extractBasis(xAxis: Vector3, yAxis: Vector3, zAxis: Vector3): this {
    xAxis.setFromMatrix3Column(this, 0);
    yAxis.setFromMatrix3Column(this, 1);
    zAxis.setFromMatrix3Column(this, 2);
    return this;
  }

  setFromMatrix4(m: Matrix4): this {
    const e = m.elements;
    return this.set(e[0], e[4], e[8], e[1], e[5], e[9], e[2], e[6], e[10]);
  }

  /** First `m`, then what was here. */
  multiply(m: Matrix3): this {
    return this.multiplyMatrices(this, m);
  }

  /** First what was here, then `m`. */
  premultiply(m: Matrix3): this {
    return this.multiplyMatrices(m, this);
  }

  multiplyMatrices(a: Matrix3, b: Matrix3): this {
    const e = a.elements;
    // prettier-ignore
    const a11 = e[0], a12 = e[3], a13 = e[6],
      a21 = e[1], a22 = e[4], a23 = e[7],
      a31 = e[2], a32 = e[5], a33 = e[8];
    const from = b.elements;
    const to = this.elements;
    // Each column is read before it is written, so `a` and `b` may be this matrix itself.
    for (let c = 0; c < 9; c += 3) {
      const x = from[c]!;
      const y = from[c + 1]!;
      const z = from[c + 2]!;
      to[c] = a11 * x + a12 * y + a13 * z;
      to[c + 1] = a21 * x + a22 * y + a23 * z;
      to[c + 2] = a31 * x + a32 * y + a33 * z;
    }
    return this;
  }

  multiplyScalar(s: number): this {
    for (let i = 0; i < 9; i++) this.elements[i]! *= s;
    return this;
  }

  determinant(): number {
    const e = this.elements;
    // prettier-ignore
    const n11 = e[0], n12 = e[3], n13 = e[6],
      n21 = e[1], n22 = e[4], n23 = e[7],
      n31 = e[2], n32 = e[5], n33 = e[8];
    return n11 * n22 * n33 - n11 * n32 * n23 - n21 * n12 * n33 + n21 * n32 * n13 + n31 * n12 * n23 - n31 * n22 * n13;
  }

  /** The way back. All zeros where there is none, because everything has been squashed flat. */
  invert(): this {
    const e = this.elements;
    // prettier-ignore
    const n11 = e[0], n12 = e[3], n13 = e[6],
      n21 = e[1], n22 = e[4], n23 = e[7],
      n31 = e[2], n32 = e[5], n33 = e[8];
    const t11 = n33 * n22 - n32 * n23;
    const t12 = n32 * n13 - n33 * n12;
    const t13 = n23 * n12 - n22 * n13;
    const determinant = n11 * t11 + n21 * t12 + n31 * t13;
    if (determinant === 0) return this.set(0, 0, 0, 0, 0, 0, 0, 0, 0);
    const s = 1 / determinant;
    // prettier-ignore
    return this.set(
      t11 * s, t12 * s, t13 * s,
      (n31 * n23 - n33 * n21) * s, (n33 * n11 - n31 * n13) * s, (n21 * n13 - n23 * n11) * s,
      (n32 * n21 - n31 * n22) * s, (n31 * n12 - n32 * n11) * s, (n22 * n11 - n21 * n12) * s,
    );
  }

  transpose(): this {
    const e = this.elements;
    return this.set(e[0], e[1], e[2], e[3], e[4], e[5], e[6], e[7], e[8]);
  }

  /** Writes it down row by row, and stays as it is. */
  transposeIntoArray(r: number[] | Float32Array): this {
    for (let i = 0; i < 9; i++) r[i] = this.elements[(i % 3) * 3 + Math.floor(i / 3)]!;
    return this;
  }

  /** What normals have to be multiplied with, so that they still stand upright on a surface that has been stretched unevenly. */
  getNormalMatrix(m: Matrix4): this {
    return this.setFromMatrix4(m).invert().transpose();
  }

  /** How a picture lies on a surface: moved by (tx, ty), repeated (sx, sy) times, turned about (cx, cy). */
  setUvTransform(tx: number, ty: number, sx: number, sy: number, rotation: number, cx: number, cy: number): this {
    const c = Math.cos(rotation);
    const s = Math.sin(rotation);
    // prettier-ignore
    return this.set(
      sx * c, sx * s, -sx * (c * cx + s * cy) + cx + tx,
      -sy * s, sy * c, -sy * (-s * cx + c * cy) + cy + ty,
      0, 0, 1,
    );
  }

  /** These three come after what the matrix does already. */
  scale(sx: number, sy: number): this {
    return this.premultiply(step.makeScale(sx, sy));
  }

  /** Clockwise, unlike `makeRotation`. */
  rotate(theta: number): this {
    return this.premultiply(step.makeRotation(-theta));
  }

  translate(tx: number, ty: number): this {
    return this.premultiply(step.makeTranslation(tx, ty));
  }

  makeTranslation(v: Vector2Like): this;
  makeTranslation(x: number, y: number): this;
  makeTranslation(x: number | Vector2Like, y = 0): this {
    return typeof x === "number" ? this.set(1, 0, x, 0, 1, y, 0, 0, 1) : this.makeTranslation(x.x, x.y);
  }

  /** Counterclockwise. */
  makeRotation(theta: number): this {
    const c = Math.cos(theta);
    const s = Math.sin(theta);
    return this.set(c, -s, 0, s, c, 0, 0, 0, 1);
  }

  makeScale(x: number, y: number): this {
    return this.set(x, 0, 0, 0, y, 0, 0, 0, 1);
  }

  equals(m: Matrix3): boolean {
    for (let i = 0; i < 9; i++) if (this.elements[i] !== m.elements[i]) return false;
    return true;
  }

  fromArray(array: ArrayLike<number>, offset = 0): this {
    for (let i = 0; i < 9; i++) this.elements[i] = array[offset + i]!;
    return this;
  }

  toArray<T extends ArrayLike<number> = Matrix3Tuple>(array: T = [] as unknown as T, offset = 0): T {
    const to = array as unknown as number[];
    for (let i = 0; i < 9; i++) to[offset + i] = this.elements[i]!;
    return array;
  }
}

const step = new Matrix3();

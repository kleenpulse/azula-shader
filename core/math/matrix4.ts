import type { Euler } from "./euler.ts";
import { invert } from "./inverse.ts";
import type { Matrix3 } from "./matrix3.ts";
import { ORDERS } from "./orders.ts";
import type { Quaternion, QuaternionLike } from "./quaternion.ts";
import { Vector3, type Vector3Like } from "./vector3.ts";

export type Matrix4Tuple = [number, number, number, number, number, number, number, number, number, number, number, number, number, number, number, number];

/** Sixteen numbers: where something is, how it is turned and stretched, or how a camera sees it. */
export class Matrix4 {
  /** Column by column, as WebGL wants them. `set` and the constructor take them row by row, as they are written on paper. */
  elements: Matrix4Tuple = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];

  constructor();
  // prettier-ignore
  constructor(
    n11: number, n12: number, n13: number, n14: number,
    n21: number, n22: number, n23: number, n24: number,
    n31: number, n32: number, n33: number, n34: number,
    n41: number, n42: number, n43: number, n44: number,
  );
  constructor(...rows: number[]) {
    if (rows.length > 0) this.set(...(rows as Matrix4Tuple));
  }

  get isMatrix4(): true {
    return true;
  }

  // prettier-ignore
  set(
    n11: number, n12: number, n13: number, n14: number,
    n21: number, n22: number, n23: number, n24: number,
    n31: number, n32: number, n33: number, n34: number,
    n41: number, n42: number, n43: number, n44: number,
  ): this {
    const e = this.elements;
    e[0] = n11; e[4] = n12; e[8] = n13; e[12] = n14;
    e[1] = n21; e[5] = n22; e[9] = n23; e[13] = n24;
    e[2] = n31; e[6] = n32; e[10] = n33; e[14] = n34;
    e[3] = n41; e[7] = n42; e[11] = n43; e[15] = n44;
    return this;
  }

  identity(): this {
    return this.set(1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1);
  }

  clone(): Matrix4 {
    return new Matrix4().copy(this);
  }

  copy(m: Matrix4): this {
    const e = m.elements;
    return this.set(e[0], e[4], e[8], e[12], e[1], e[5], e[9], e[13], e[2], e[6], e[10], e[14], e[3], e[7], e[11], e[15]);
  }

  /** Turned and stretched as `m` does it, and not moved. */
  setFromMatrix3(m: Matrix3): this {
    const e = m.elements;
    return this.set(e[0], e[3], e[6], 0, e[1], e[4], e[7], 0, e[2], e[5], e[8], 0, 0, 0, 0, 1);
  }

  copyPosition(m: Matrix4): this {
    return this.setPosition(m.elements[12], m.elements[13], m.elements[14]);
  }

  /** The three axes, as long as the matrix stretches them. Where it squashes everything flat: those of the world. */
  extractBasis(xAxis: Vector3, yAxis: Vector3, zAxis: Vector3): this {
    const from = this.determinantAffine() === 0 ? WORLD : this;
    xAxis.setFromMatrixColumn(from, 0);
    yAxis.setFromMatrixColumn(from, 1);
    zAxis.setFromMatrixColumn(from, 2);
    return this;
  }

  makeBasis(xAxis: Vector3Like, yAxis: Vector3Like, zAxis: Vector3Like): this {
    return this.set(xAxis.x, yAxis.x, zAxis.x, 0, xAxis.y, yAxis.y, zAxis.y, 0, xAxis.z, yAxis.z, zAxis.z, 0, 0, 0, 0, 1);
  }

  /** Takes over how `m` is turned, without where it is and how it is stretched. */
  extractRotation(m: Matrix4): this {
    if (m.determinantAffine() === 0) return this.identity();
    const e = m.elements;
    const x = 1 / axisX.setFromMatrixColumn(m, 0).length();
    const y = 1 / axisX.setFromMatrixColumn(m, 1).length();
    const z = 1 / axisX.setFromMatrixColumn(m, 2).length();
    return this.set(e[0] * x, e[4] * y, e[8] * z, 0, e[1] * x, e[5] * y, e[9] * z, 0, e[2] * x, e[6] * y, e[10] * z, 0, 0, 0, 0, 1);
  }

  makeRotationFromEuler(euler: Euler): this {
    const { i, j, k, sign } = ORDERS[euler.order];
    cos[0] = Math.cos(euler.x);
    cos[1] = Math.cos(euler.y);
    cos[2] = Math.cos(euler.z);
    sin[0] = Math.sin(euler.x);
    sin[1] = Math.sin(euler.y);
    sin[2] = Math.sin(euler.z);
    // prettier-ignore
    const ci = cos[i]!, cj = cos[j]!, ck = cos[k]!,
      si = sin[i]!, sj = sin[j]!, sk = sin[k]!;
    const e = this.identity().elements;
    // The product of the three turns, written out. The number in row r and column c is e[c * 4 + r].
    e[i * 4 + i] = cj * ck;
    e[j * 4 + i] = -sign * (cj * sk);
    e[k * 4 + i] = sign * sj;
    e[i * 4 + j] = sign * (ci * sk) + si * ck * sj;
    e[j * 4 + j] = ci * ck - sign * (si * sk * sj);
    e[k * 4 + j] = -sign * (si * cj);
    e[i * 4 + k] = si * sk - sign * (ci * ck * sj);
    e[j * 4 + k] = sign * (si * ck) + ci * sk * sj;
    e[k * 4 + k] = ci * cj;
    return this;
  }

  makeRotationFromQuaternion(q: QuaternionLike): this {
    return this.compose(ZERO, q, ONE);
  }

  /** Turns z away from the target, as a camera is turned: it looks along its own −z. Only the turn is written, the rest stays. */
  lookAt(eye: Vector3Like, target: Vector3Like, up: Vector3Like): this {
    axisZ.subVectors(eye, target);
    if (axisZ.lengthSq() === 0) axisZ.z = 1;
    axisZ.normalize();
    axisX.crossVectors(up, axisZ);
    if (axisX.lengthSq() === 0) {
      // Straight up or straight down there is no left and right, so it looks past the target by a hair.
      if (Math.abs(up.z) === 1) axisZ.x += 0.0001;
      else axisZ.z += 0.0001;
      axisZ.normalize();
      axisX.crossVectors(up, axisZ);
    }
    axisX.normalize();
    axisY.crossVectors(axisZ, axisX);
    axisX.toArray(this.elements, 0);
    axisY.toArray(this.elements, 4);
    axisZ.toArray(this.elements, 8);
    return this;
  }

  /** First `m`, then what was here. */
  multiply(m: Matrix4): this {
    return this.multiplyMatrices(this, m);
  }

  /** First what was here, then `m`. */
  premultiply(m: Matrix4): this {
    return this.multiplyMatrices(m, this);
  }

  multiplyMatrices(a: Matrix4, b: Matrix4): this {
    const e = a.elements;
    // prettier-ignore
    const a11 = e[0], a12 = e[4], a13 = e[8], a14 = e[12],
      a21 = e[1], a22 = e[5], a23 = e[9], a24 = e[13],
      a31 = e[2], a32 = e[6], a33 = e[10], a34 = e[14],
      a41 = e[3], a42 = e[7], a43 = e[11], a44 = e[15];
    const from = b.elements;
    const to = this.elements;
    // Each column is read before it is written, so `a` and `b` may be this matrix itself.
    for (let c = 0; c < 16; c += 4) {
      // prettier-ignore
      const x = from[c]!, y = from[c + 1]!, z = from[c + 2]!, w = from[c + 3]!;
      to[c] = a11 * x + a12 * y + a13 * z + a14 * w;
      to[c + 1] = a21 * x + a22 * y + a23 * z + a24 * w;
      to[c + 2] = a31 * x + a32 * y + a33 * z + a34 * w;
      to[c + 3] = a41 * x + a42 * y + a43 * z + a44 * w;
    }
    return this;
  }

  multiplyScalar(s: number): this {
    for (let i = 0; i < 16; i++) this.elements[i]! *= s;
    return this;
  }

  determinant(): number {
    const e = this.elements;
    // prettier-ignore
    const n11 = e[0], n12 = e[4], n13 = e[8], n14 = e[12],
      n21 = e[1], n22 = e[5], n23 = e[9], n24 = e[13],
      n31 = e[2], n32 = e[6], n33 = e[10], n34 = e[14],
      n41 = e[3], n42 = e[7], n43 = e[11], n44 = e[15];
    // prettier-ignore
    const t11 = n23 * n34 - n24 * n33, t12 = n22 * n34 - n24 * n32, t13 = n22 * n33 - n23 * n32,
      t21 = n21 * n34 - n24 * n31, t22 = n21 * n33 - n23 * n31, t23 = n21 * n32 - n22 * n31;
    return (
      n11 * (n42 * t11 - n43 * t12 + n44 * t13) -
      n12 * (n41 * t11 - n43 * t21 + n44 * t22) +
      n13 * (n41 * t12 - n42 * t21 + n44 * t23) -
      n14 * (n41 * t13 - n42 * t22 + n43 * t23)
    );
  }

  /** The same where the last row is 0, 0, 0, 1: how much larger things become, negative where they are turned inside out. */
  determinantAffine(): number {
    const e = this.elements;
    const x = e[5] * e[10] - e[9] * e[6];
    const y = e[1] * e[10] - e[9] * e[2];
    const z = e[1] * e[6] - e[5] * e[2];
    return e[0] * x - e[4] * y + e[8] * z;
  }

  transpose(): this {
    const e = this.elements;
    return this.set(e[0], e[1], e[2], e[3], e[4], e[5], e[6], e[7], e[8], e[9], e[10], e[11], e[12], e[13], e[14], e[15]);
  }

  setPosition(v: Vector3Like): this;
  setPosition(x: number, y: number, z: number): this;
  setPosition(x: number | Vector3Like, y = 0, z = 0): this {
    if (typeof x !== "number") return this.setPosition(x.x, x.y, x.z);
    this.elements[12] = x;
    this.elements[13] = y;
    this.elements[14] = z;
    return this;
  }

  /** The way back. All zeros where there is none, because everything has been squashed flat. */
  invert(): this {
    invert(this.elements);
    return this;
  }

  /** Stretches along the axes it already has. */
  scale(v: Vector3Like): this {
    const e = this.elements;
    for (let row = 0; row < 4; row++) {
      e[row]! *= v.x;
      e[row + 4]! *= v.y;
      e[row + 8]! *= v.z;
    }
    return this;
  }

  /** The longest of its axes: how much the radius of a ball around something has to grow. */
  getMaxScaleOnAxis(): number {
    const e = this.elements;
    const x = e[0] * e[0] + e[1] * e[1] + e[2] * e[2];
    const y = e[4] * e[4] + e[5] * e[5] + e[6] * e[6];
    const z = e[8] * e[8] + e[9] * e[9] + e[10] * e[10];
    return Math.sqrt(Math.max(x, y, z));
  }

  makeTranslation(v: Vector3Like): this;
  makeTranslation(x: number, y: number, z: number): this;
  makeTranslation(x: number | Vector3Like, y = 0, z = 0): this {
    if (typeof x !== "number") return this.makeTranslation(x.x, x.y, x.z);
    return this.set(1, 0, 0, x, 0, 1, 0, y, 0, 0, 1, z, 0, 0, 0, 1);
  }

  makeRotationX(theta: number): this {
    const c = Math.cos(theta);
    const s = Math.sin(theta);
    return this.set(1, 0, 0, 0, 0, c, -s, 0, 0, s, c, 0, 0, 0, 0, 1);
  }

  makeRotationY(theta: number): this {
    const c = Math.cos(theta);
    const s = Math.sin(theta);
    return this.set(c, 0, s, 0, 0, 1, 0, 0, -s, 0, c, 0, 0, 0, 0, 1);
  }

  makeRotationZ(theta: number): this {
    const c = Math.cos(theta);
    const s = Math.sin(theta);
    return this.set(c, -s, 0, 0, s, c, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1);
  }

  /** A turn about an axis, which has to be one unit long. */
  makeRotationAxis(axis: Vector3Like, angle: number): this {
    const { x, y, z } = axis;
    const c = Math.cos(angle);
    const s = Math.sin(angle);
    const t = 1 - c;
    const tx = t * x;
    const ty = t * y;
    // prettier-ignore
    return this.set(
      tx * x + c, tx * y - s * z, tx * z + s * y, 0,
      tx * y + s * z, ty * y + c, ty * z - s * x, 0,
      tx * z - s * y, ty * z + s * x, t * z * z + c, 0,
      0, 0, 0, 1,
    );
  }

  makeScale(x: number, y: number, z: number): this {
    return this.set(x, 0, 0, 0, 0, y, 0, 0, 0, 0, z, 0, 0, 0, 0, 1);
  }

  /** Slants things: `xy` is how far y grows with every step along x, and so on. */
  makeShear(xy: number, xz: number, yx: number, yz: number, zx: number, zy: number): this {
    return this.set(1, yx, zx, 0, xy, 1, zy, 0, xz, yz, 1, 0, 0, 0, 0, 1);
  }

  /** Stretched first, then turned, then put in its place. */
  compose(position: Vector3Like, quaternion: QuaternionLike, scale: Vector3Like): this {
    const { x, y, z, w } = quaternion;
    // prettier-ignore
    const x2 = x + x, y2 = y + y, z2 = z + z,
      xx = x * x2, xy = x * y2, xz = x * z2,
      yy = y * y2, yz = y * z2, zz = z * z2,
      wx = w * x2, wy = w * y2, wz = w * z2;
    const { x: sx, y: sy, z: sz } = scale;
    // prettier-ignore
    return this.set(
      (1 - (yy + zz)) * sx, (xy - wz) * sy, (xz + wy) * sz, position.x,
      (xy + wz) * sx, (1 - (xx + zz)) * sy, (yz - wx) * sz, position.y,
      (xz - wy) * sx, (yz + wx) * sy, (1 - (xx + yy)) * sz, position.z,
      0, 0, 0, 1,
    );
  }

  /** Takes it apart again. What is slanted does not come apart into these three. */
  decompose(position: Vector3, quaternion: Quaternion, scale: Vector3): this {
    position.setFromMatrixPosition(this);
    const determinant = this.determinantAffine();
    if (determinant === 0) {
      scale.set(1, 1, 1);
      quaternion.identity();
      return this;
    }
    scale.setFromMatrixScale(this);
    // Turned inside out: one of the three lengths has to be negative, and which one makes no difference.
    if (determinant < 0) scale.x = -scale.x;
    quaternion.setFromRotationMatrix(straight.copy(this).scale(axisX.set(1 / scale.x, 1 / scale.y, 1 / scale.z)));
    return this;
  }

  /** What a camera sees between the four sides, `near` and `far`, with things growing smaller in the distance. */
  makePerspective(left: number, right: number, top: number, bottom: number, near: number, far: number): this {
    const width = right - left;
    const height = top - bottom;
    const depth = far - near;
    // prettier-ignore
    return this.set(
      (2 * near) / width, 0, (right + left) / width, 0,
      0, (2 * near) / height, (top + bottom) / height, 0,
      0, 0, -(far + near) / depth, (-2 * far * near) / depth,
      0, 0, -1, 0,
    );
  }

  /** The same, with things staying the same size however far away they are. */
  makeOrthographic(left: number, right: number, top: number, bottom: number, near: number, far: number): this {
    const width = right - left;
    const height = top - bottom;
    const depth = far - near;
    // prettier-ignore
    return this.set(
      2 / width, 0, 0, -(right + left) / width,
      0, 2 / height, 0, -(top + bottom) / height,
      0, 0, -2 / depth, -(far + near) / depth,
      0, 0, 0, 1,
    );
  }

  equals(m: Matrix4): boolean {
    for (let i = 0; i < 16; i++) if (this.elements[i] !== m.elements[i]) return false;
    return true;
  }

  fromArray(array: ArrayLike<number>, offset = 0): this {
    for (let i = 0; i < 16; i++) this.elements[i] = array[offset + i]!;
    return this;
  }

  toArray<T extends ArrayLike<number> = Matrix4Tuple>(array: T = [] as unknown as T, offset = 0): T {
    const to = array as unknown as number[];
    for (let i = 0; i < 16; i++) to[offset + i] = this.elements[i]!;
    return array;
  }
}

const ZERO: Vector3Like = { x: 0, y: 0, z: 0 };
const ONE: Vector3Like = { x: 1, y: 1, z: 1 };
const WORLD = new Matrix4();
const cos = [0, 0, 0];
const sin = [0, 0, 0];
const axisX = new Vector3();
const axisY = new Vector3();
const axisZ = new Vector3();
const straight = new Matrix4();

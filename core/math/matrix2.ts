/** Four numbers for a `mat2` in a shader. They are given row by row and kept column by column, as WebGL wants them. */
export class Matrix2 {
  elements: number[] = [1, 0, 0, 1];

  constructor();
  constructor(n11: number, n12: number, n21: number, n22: number);
  constructor(n11?: number, n12?: number, n21?: number, n22?: number) {
    if (n11 !== undefined) this.set(n11, n12!, n21!, n22!);
  }

  get isMatrix2(): true {
    return true;
  }

  set(n11: number, n12: number, n21: number, n22: number): this {
    return this.fromArray([n11, n21, n12, n22]);
  }

  identity(): this {
    return this.set(1, 0, 0, 1);
  }

  clone(): Matrix2 {
    return new Matrix2().copy(this);
  }

  copy(m: Matrix2): this {
    return this.fromArray(m.elements);
  }

  /** Four numbers column by column. */
  fromArray(array: ArrayLike<number>, offset = 0): this {
    for (let i = 0; i < 4; i++) this.elements[i] = array[offset + i]!;
    return this;
  }
}

/**
 * Hands out squares of one large square: halves of its side, quarters, eighths and so on. The squares of one size are numbered along a
 * curve that always fills one larger square before it goes on to the next (Morton, 1966). So the four parts of number n are 4n to 4n + 3.
 */
export class Squares {
  /** For each size the numbers of those that are free. A larger one that is free is not in the list of its parts. */
  private readonly free: Set<number>[];
  /** How much of the large square is taken. */
  taken = 0;

  /** The smallest are `2 ** levels` times smaller than the large one. */
  constructor(readonly levels: number) {
    this.free = Array.from({ length: levels + 1 }, () => new Set<number>());
    this.free[0]!.add(0);
  }

  /** One that is `2 ** level` times smaller than the large one, or -1 if there is none left. */
  take(level: number): number {
    const n = this.cut(level);
    if (n >= 0) this.taken += 4 ** -level;
    return n;
  }
  private cut(level: number): number {
    const free = this.free[level]!;
    for (const n of free) {
      free.delete(n);
      return n;
    }
    const larger = level > 0 ? this.cut(level - 1) : -1;
    if (larger < 0) return -1;
    for (let i = 1; i < 4; i++) free.add(larger * 4 + i);
    return larger * 4;
  }

  /** Takes one back. Four parts of a larger one that are all free are one again. */
  give(level: number, n: number): void {
    this.taken -= 4 ** -level;
    for (; level > 0; level--) {
      const free = this.free[level]!;
      const first = n - (n % 4);
      free.add(n);
      if (!(free.has(first) && free.has(first + 1) && free.has(first + 2) && free.has(first + 3))) return;
      for (let i = 0; i < 4; i++) free.delete(first + i);
      n = first / 4;
    }
    this.free[0]!.add(0);
  }
}

/** Every second bit of a number: how far along the curve is how far across. */
const half = (n: number): number => {
  let sum = 0;
  for (let i = 0; n > 0; i++, n >>= 2) sum |= (n & 1) << i;
  return sum;
};

/** The place and the size of a square in one number, as the shaders read it: 7 bits for the column, 7 for the row, then the size. */
export const codeOf = (level: number, n: number): number => half(n) | (half(n >> 1) << 7) | (level << 14);

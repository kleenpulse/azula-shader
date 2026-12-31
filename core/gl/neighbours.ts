/** As many heads of lists as there are, whichever cells they belong to. */
const HEADS = 4096;

const headOf = (x: number, y: number, z: number): number => ((Math.imul(x, 73856093) ^ Math.imul(y, 19349663) ^ Math.imul(z, 83492791)) >>> 7) & (HEADS - 1);

/**
 * Says who of many balls may be near a point, without asking all of them. They are put into the cells of a grid by where their middles
 * are, and each cell is found by a number that is mixed from its place: Teschner and others, "Optimized Spatial Hashing for Collision
 * Detection of Deformable Objects" (2003). Balls are as crowds keep them: the fourth number is the radius below zero.
 */
export class Neighbours {
  /** Whoever was found by the last question. It may be too many, but nobody is missing and nobody is in it twice. */
  found = new Uint32Array(256);

  private readonly heads = new Int32Array(HEADS);
  /** Who comes next in the same list, and the cell of each. */
  private next = new Int32Array(256);
  private cells = new Int32Array(256 * 3);
  /** These are larger than a cell, and could be anywhere. */
  private large = new Uint32Array(16);
  private many = 0;
  private side = 1;
  /** How far one that is in a cell can reach out of it. */
  private most = 0;

  /** Sorts them in. The best `side` for a cell is how far around a point one is going to ask. */
  sort(balls: ArrayLike<number>, count: number, side: number): void {
    if (count > this.next.length) {
      this.next = new Int32Array(count * 2);
      this.cells = new Int32Array(count * 6);
      this.found = new Uint32Array(count * 2);
    }
    const { heads, next, cells } = this;
    heads.fill(-1);
    this.side = side;
    this.many = this.most = 0;
    for (let i = 0; i < count; i++) {
      const radius = -balls[i * 4 + 3]!;
      const x = Math.floor(balls[i * 4]! / side);
      const y = Math.floor(balls[i * 4 + 1]! / side);
      const z = Math.floor(balls[i * 4 + 2]! / side);
      // Whoever is too far out for a number of 32 bits is asked every time as well.
      if (!(radius <= side / 2 && Math.abs(x) + Math.abs(y) + Math.abs(z) < 2 ** 30)) {
        if (this.many === this.large.length) {
          const more = new Uint32Array(this.many * 4);
          more.set(this.large);
          this.large = more;
        }
        this.large[this.many++] = i;
        continue;
      }
      if (radius > this.most) this.most = radius;
      const head = headOf(x, y, z);
      next[i] = heads[head]!;
      heads[head] = i;
      cells[i * 3] = x;
      cells[i * 3 + 1] = y;
      cells[i * 3 + 2] = z;
    }
  }

  /** Puts everybody into `found` who may be less than `reach` away from a point, and says how many they are. */
  near(x: number, y: number, z: number, reach: number): number {
    const { heads, next, cells, large, many, side, found } = this;
    let n = 0;
    for (; n < many; n++) found[n] = large[n]!;
    const far = reach + this.most;
    const right = Math.floor((x + far) / side);
    const top = Math.floor((y + far) / side);
    const back = Math.floor((z + far) / side);
    for (let cx = Math.floor((x - far) / side); cx <= right; cx++)
      for (let cy = Math.floor((y - far) / side); cy <= top; cy++)
        for (let cz = Math.floor((z - far) / side); cz <= back; cz++)
          for (let i = heads[headOf(cx, cy, cz)]!; i >= 0; i = next[i]!)
            if (cells[i * 3] === cx && cells[i * 3 + 1] === cy && cells[i * 3 + 2] === cz) found[n++] = i;
    return n;
  }
}

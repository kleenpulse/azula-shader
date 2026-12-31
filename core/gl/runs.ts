/**
 * The shapes that are drawn, one after the other: how many corners each of them has, where those begin, how many things have this shape,
 * and where these things begin in the list of all that are drawn. A card wants to be told in just this form.
 */
export class Runs {
  count = 0;
  corners = new Int32Array(64);
  starts = new Int32Array(64);
  times = new Int32Array(64);
  firsts = new Int32Array(64);

  /** Begins another shape. So far nothing has it. The answer is its number. */
  add(corners: number, start: number, first: number): number {
    const n = this.count++;
    if (n === this.corners.length) this.grow();
    this.corners[n] = corners;
    this.starts[n] = start;
    this.times[n] = 0;
    this.firsts[n] = first;
    return n;
  }

  private grow(): void {
    const more = (old: Int32Array<ArrayBuffer>): Int32Array<ArrayBuffer> => {
      const list = new Int32Array(old.length * 2);
      list.set(old);
      return list;
    };
    this.corners = more(this.corners);
    this.starts = more(this.starts);
    this.times = more(this.times);
    this.firsts = more(this.firsts);
  }
}

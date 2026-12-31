import type { Crowd } from "./crowd.ts";

/**
 * Who is where: for each thing, by its line in the list of places, the crowds it is in and its number in each of them. A thing can be
 * in several, because each of its parts has a material of its own, and because its shadow is drawn as well.
 */
export class Seats {
  /** The first seat of each line, and after each seat the next one of the same thing. Below zero there is none. */
  private first = new Int32Array(0);
  private next = new Int32Array(64);
  private numbers = new Int32Array(64);
  private readonly crowds: (Crowd | null)[] = [];
  private free = -1;

  has(line: number): boolean {
    return line < this.first.length && this.first[line]! >= 0;
  }

  /** A seat for the one that is about to join a crowd. */
  take(line: number, crowd: Crowd): number {
    if (line >= this.first.length) this.first = this.more(this.first, line + 1, -1);
    let seat = this.free;
    if (seat >= 0) this.free = this.next[seat]!;
    else {
      seat = this.crowds.length;
      if (seat === this.next.length) {
        this.next = this.more(this.next, seat + 1);
        this.numbers = this.more(this.numbers, seat + 1);
      }
    }
    this.crowds[seat] = crowd;
    this.numbers[seat] = crowd.count;
    this.next[seat] = this.first[line]!;
    this.first[line] = seat;
    return seat;
  }

  /** A thing leaves all of its crowds. `left` is called for each of them. */
  leave(line: number, left: (crowd: Crowd) => void): void {
    let seat = this.first[line]!;
    this.first[line] = -1;
    while (seat >= 0) {
      const after = this.next[seat]!;
      const crowd = this.crowds[seat]!;
      const n = this.numbers[seat]!;
      const other = crowd.leave(n);
      if (other >= 0) this.numbers[other] = n;
      this.crowds[seat] = null;
      this.next[seat] = this.free;
      this.free = seat;
      left(crowd);
      seat = after;
    }
  }

  clear(): void {
    this.first.fill(-1);
    this.crowds.length = 0;
    this.free = -1;
  }

  private more(old: Int32Array<ArrayBuffer>, least: number, with_ = 0): Int32Array<ArrayBuffer> {
    const list = new Int32Array(Math.max(old.length * 2, least, 64)).fill(with_);
    list.set(old);
    return list;
  }
}

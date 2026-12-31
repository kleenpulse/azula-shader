import type { AnyDrawable, Crowd } from "./crowd.ts";
import { Runs } from "./runs.ts";
import type { Table } from "./table.ts";

/** Some of a crowd that are drawn in one go, and one of them with its number in the crowd. */
export interface Stroke {
  crowd: Crowd;
  object: AnyDrawable;
  member: number;
  /** Where they begin in the list of all that are drawn, and how many they are. After them it says where each shape begins. */
  first: number;
  count: number;
  /** Their shapes: where those begin in `runs`, and how many they are. */
  runs: Runs;
  run: number;
  shapes: number;
  /** For everything in the list its number in its crowd. */
  who: Uint32Array;
  /** How near the nearest is. */
  near: number;
}

/** The second number of an entry is the line of a material, and in the bits from here on the number of a tile: see `Tiles`. */
export const TILE = 18;
/** What is below that. A material without a line in the table has -1 there, and that would hide the tile. */
const LINES = (1 << TILE) - 1;

/** For every shape in the stock: when it was last met, and which of the runs it is. */
let met = new Uint32Array(64);
let slots = new Uint32Array(64);
let mark = 0;

/** Writes down who is drawn: for each the lines of its place and of its material, one shape after the other, and behind them where each shape begins. */
export class Ledger {
  /** How many entries there are. */
  total = 0;
  readonly runs = new Runs();
  private who = new Uint32Array(1024);
  private readonly pool: Stroke[] = [];
  private used = 0;

  /** Makes sure that so many more fit in. Each of them may have a shape of its own. */
  room(list: Table<Uint32Array>, count: number): Uint32Array {
    const most = this.total + count * 2;
    if (most > this.who.length) {
      const more = new Uint32Array(most * 2);
      more.set(this.who);
      this.who = more;
    }
    return list.room(most * 2);
  }
  put(to: Uint32Array, at: number, { lines, coats }: Crowd, member: number): void {
    to[at * 2] = lines[member]!;
    to[at * 2 + 1] = coats[member]!;
    this.who[at] = member;
  }
  begin(crowd: Crowd, member: number, near: number): Stroke {
    const { runs, who, total } = this;
    const s = (this.pool[this.used++] ??= { crowd, object: undefined!, member, first: 0, count: 0, runs, run: 0, shapes: 0, who, near: 0 });
    s.crowd = crowd;
    s.object = crowd.objects[member]!;
    s.member = member;
    s.first = total;
    s.count = 0;
    s.run = runs.count;
    s.who = who;
    s.near = near;
    return s;
  }
  /** Begins another shape, which is that of one of the crowd. Where it has arrays of its own, they are looked up when it is drawn. */
  shape({ stock, pieces }: Crowd, member: number, first: number): number {
    const piece = pieces[member]!;
    return stock ? this.runs.add(stock.counts[piece]!, stock.starts[piece]!, first) : this.runs.add(0, 0, first);
  }
  /** Everybody is in it. Now it is written down behind them where each shape begins. */
  close(to: Uint32Array, stroke: Stroke): void {
    const { runs, total } = this;
    stroke.shapes = runs.count - stroke.run;
    for (let i = 0; i < stroke.shapes; i++) {
      to[(total + i) * 2] = runs.firsts[stroke.run + i]!;
      to[(total + i) * 2 + 1] = 0;
    }
    this.total += stroke.shapes;
  }

  /** A stroke with some of a crowd, in this order as far as their shapes allow. With `tiles` each of them also gets the number of a tile. */
  write(list: Table<Uint32Array>, crowd: Crowd, order: Uint32Array, count: number, near: number, tiles: Uint32Array | null = null): Stroke {
    const to = this.room(list, count);
    const { runs, total } = this;
    const { pieces, stock, varied } = crowd;
    const stroke = this.begin(crowd, order[0]!, near);
    stroke.count = count;
    if (!varied) {
      runs.times[this.shape(crowd, order[0]!, total)] = count;
      for (let k = 0; k < count; k++) this.put(to, total + k, crowd, order[k]!);
      if (tiles) for (let k = 0; k < count; k++) to[(total + k) * 2 + 1] = (to[(total + k) * 2 + 1]! & LINES) | (tiles[k]! << TILE);
    } else {
      if (stock!.pieces > met.length) {
        met = new Uint32Array(stock!.pieces * 2);
        slots = new Uint32Array(stock!.pieces * 2);
      }
      mark++;
      // Whichever shape turns up first is drawn first, so that the nearest still come first.
      for (let k = 0; k < count; k++) {
        const piece = pieces[order[k]!]!;
        if (met[piece] !== mark) {
          met[piece] = mark;
          slots[piece] = this.shape(crowd, order[k]!, 0);
        }
        runs.times[slots[piece]!]!++;
      }
      let at = total;
      for (let r = stroke.run; r < runs.count; r++) {
        runs.firsts[r] = at;
        at += runs.times[r]!;
        runs.times[r] = 0;
      }
      const { firsts, times } = runs;
      for (let k = 0; k < count; k++) {
        const member = order[k]!;
        const r = slots[pieces[member]!]!;
        const at = firsts[r]! + times[r]!++;
        this.put(to, at, crowd, member);
        if (tiles) to[at * 2 + 1] = (to[at * 2 + 1]! & LINES) | (tiles[k]! << TILE);
      }
    }
    this.total += count;
    this.close(to, stroke);
    return stroke;
  }

  /** Lets go of everything, so that a scene that is gone is not kept alive by a list. */
  empty(): void {
    for (let i = 0; i < this.used; i++) this.pool[i]!.crowd = this.pool[i]!.object = undefined!;
    this.used = this.total = this.runs.count = 0;
  }
}

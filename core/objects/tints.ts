import { places } from "./places.ts";

/** So many stand in one line of the table on the card. */
export const TINTS = 1024;

/**
 * Colours that things have of their own although they share a material with others. For each line in the list of places there are four
 * numbers here, with which the colour of the material is multiplied. Only those of things that have such a colour are ever read.
 */
class Tints {
  numbers = new Float32Array(TINTS * 4);
  /** When each row was written. */
  rows = new Float64Array(1);
  /** One more than the last line that has a colour. */
  count = 0;

  set(line: number, r: number, g: number, b: number, a: number): void {
    if (line >= this.rows.length * TINTS) this.grow(Math.floor(line / TINTS) + 1);
    const { numbers } = this;
    const at = line * 4;
    numbers[at] = r;
    numbers[at + 1] = g;
    numbers[at + 2] = b;
    numbers[at + 3] = a;
    if (line >= this.count) this.count = line + 1;
    this.rows[Math.floor(line / TINTS)] = places.look();
  }

  private grow(least: number): void {
    const { numbers, rows } = this;
    const more = Math.max(least, rows.length * 2);
    this.numbers = new Float32Array(more * TINTS * 4);
    this.numbers.set(numbers);
    this.rows = new Float64Array(more);
    this.rows.set(rows);
  }
}

/** All renderers share them, as they share the places. */
export const tints = new Tints();

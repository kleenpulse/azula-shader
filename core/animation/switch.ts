import type { Goal } from "./group.ts";

const word: unknown[] = [undefined];

/** A property with nothing in between, such as a word or a yes and no. Whoever has at least half of the weight decides. */
export class Switch {
  /** How many tracks move it, and how many of those are playing. */
  tracks = 0;
  users = 0;
  private before: unknown;
  private last: unknown;
  private now: unknown;
  private weight = 0;
  private added: unknown;
  private extra = 0;

  constructor(private readonly property: Goal) {}

  start(): void {
    if (this.users++ > 0) return;
    this.property.read(word, 0, 1);
    this.before = this.last = word[0];
  }
  stop(): void {
    if (--this.users > 0) return;
    this.write(this.before);
    this.property.rest?.();
  }

  /** One more action has something to say about it. */
  take(value: unknown, weight: number, additive: boolean): void {
    if (additive) {
      if (this.extra === 0) this.added = this.before;
      if (weight >= 0.5) this.added = value;
      this.extra += weight;
      return;
    }
    if (this.weight === 0 || weight / (this.weight + weight) >= 0.5) this.now = value;
    this.weight += weight;
  }

  /** All have spoken. */
  settle(): void {
    if (!this.users) return;
    const value = this.extra > 0 ? this.added : this.weight > 0.5 ? this.now : this.before;
    this.weight = this.extra = 0;
    if (value === this.last) return;
    this.last = value;
    this.write(value);
  }

  private write(value: unknown): void {
    word[0] = value;
    this.property.write(word, 0, 1);
  }
}

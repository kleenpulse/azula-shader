/** Something that has layers, and has to hear when they change. */
interface Layered {
  _relayered(): void;
}

/** Which of 32 layers something belongs to. A camera sees what shares a layer with it. Everything begins on layer 0. */
export class Layers {
  private bits = 1;
  #owner: Layered | null = null;
  /** Somebody may hand the same layers to several things. */
  #others: Layered[] | null = null;

  /** One bit for each layer. */
  get mask(): number {
    return this.bits;
  }
  set mask(bits: number) {
    if (bits === this.bits) return;
    this.bits = bits;
    this.#owner?._relayered();
    if (this.#others) for (const other of this.#others) other._relayered();
  }
  /** For `JSON.stringify`. */
  toJSON() {
    return { mask: this.bits };
  }
  _tell(thing: Layered): this {
    if (this.#owner === null) this.#owner = thing;
    else if (this.#owner !== thing) (this.#others ??= []).push(thing);
    return this;
  }

  /** Puts it on this layer and on no other. */
  set(layer: number): void {
    this.mask = (1 << layer) >>> 0;
  }

  enable(layer: number): void {
    this.mask |= 1 << layer;
  }

  enableAll(): void {
    this.mask = -1;
  }

  toggle(layer: number): void {
    this.mask ^= 1 << layer;
  }

  disable(layer: number): void {
    this.mask &= ~(1 << layer);
  }

  disableAll(): void {
    this.mask = 0;
  }

  /** Whether the two share a layer. */
  test(layers: Layers): boolean {
    return (this.mask & layers.mask) !== 0;
  }

  isEnabled(layer: number): boolean {
    return (this.mask & (1 << layer)) !== 0;
  }
}

import { Euler } from "../math/euler.ts";
import { Quaternion } from "../math/quaternion.ts";
import { ANGLES, OWN, places, QUATERNION } from "./places.ts";
import type { Watched } from "./watched.ts";

/** Where in the list of places the numbers of a turn are: behind those of the position and the scale. */
const TURN = 6;

/** How a thing is turned, as angles. When they change, its quaternion follows, but that is only worked out when somebody asks for it. */
export class Angles extends Euler {
  readonly #of: Watched;
  readonly #other: Quaternion;

  constructor(of: Watched, other: Quaternion) {
    super();
    this.#of = of;
    this.#other = other;
  }

  override _changed(): void {
    super._changed();
    this.#other._follow(this);
    const { _line: line } = this.#of;
    if (line >= 0 && this._write(line)) this.#of._touch();
  }

  /** Writes it into the list of places, and says whether it is another turn than before. */
  _write(line: number): boolean {
    // Hardly anybody uses another order, so the list only knows this one.
    if (this.order !== "XYZ") return write(line, this.#other);
    const { own, turns } = places;
    const { x, y, z } = this;
    const at = line * OWN + TURN;
    if (turns[line] === ANGLES && own[at] === x && own[at + 1] === y && own[at + 2] === z) return false;
    turns[line] = ANGLES;
    own[at] = x;
    own[at + 1] = y;
    own[at + 2] = z;
    return true;
  }

  /** What is copied from it belongs to nobody. */
  override clone(): this {
    return new Euler(this.x, this.y, this.z, this.order) as this;
  }
}

/** The same as four numbers. When they change, the angles follow. */
export class Turn extends Quaternion {
  readonly #of: Watched;
  #other: Euler | null = null;

  constructor(of: Watched) {
    super();
    this.#of = of;
  }
  _pair(other: Euler): void {
    this.#other = other;
  }

  override _changed(): void {
    super._changed();
    this.#other!._follow(this);
    const { _line: line } = this.#of;
    if (line >= 0 && this._write(line)) this.#of._touch();
  }
  _write(line: number): boolean {
    return write(line, this);
  }

  override clone(): this {
    return new Quaternion(this.x, this.y, this.z, this.w) as this;
  }
}

function write(line: number, { x, y, z, w }: Quaternion): boolean {
  const { own, turns } = places;
  const at = line * OWN + TURN;
  if (turns[line] === QUATERNION && own[at] === x && own[at + 1] === y && own[at + 2] === z && own[at + 3] === w) return false;
  turns[line] = QUATERNION;
  own[at] = x;
  own[at + 1] = y;
  own[at + 2] = z;
  own[at + 3] = w;
  return true;
}

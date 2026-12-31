import { Vector3 } from "../math/vector3.ts";
import { places } from "./places.ts";
import type { Watched } from "./watched.ts";

/** Where a thing is, or how large. It is a vector like any other, but it stands in the list of places as well, and the thing hears of every change. */
export class Spot extends Vector3 {
  declare _x: number;
  declare _y: number;
  declare _z: number;
  readonly #of: Watched;
  /** Where in the list its three numbers are. Below zero as long as the thing has no line there. */
  #at = -1;

  constructor(of: Watched, x = 0, y = 0, z = 0) {
    super(x, y, z);
    this.#of = of;
  }

  /** From now on its numbers stand in the list as well. */
  _settle(at: number): void {
    this.#at = at;
    places.own[at] = this._x;
    places.own[at + 1] = this._y;
    places.own[at + 2] = this._z;
  }
  _changed(i: number, value: number): void {
    // The vector is filled in before it belongs to anybody.
    if (!(#at in this) || this.#at < 0) return;
    places.own[this.#at + i] = value;
    this.#of._touch();
  }

  /** What is copied from it belongs to nobody. */
  override clone(): this {
    return new Vector3(this._x, this._y, this._z) as this;
  }
  toJSON(): { x: number; y: number; z: number } {
    return { x: this._x, y: this._y, z: this._z };
  }
}

// Written down here and not in the class, because there they could not take the place of plain fields.
Object.defineProperties(Spot.prototype, {
  x: {
    get(this: Spot) {
      return this._x;
    },
    set(this: Spot, value: number) {
      if (value === this._x) return;
      this._x = value;
      this._changed(0, value);
    },
  },
  y: {
    get(this: Spot) {
      return this._y;
    },
    set(this: Spot, value: number) {
      if (value === this._y) return;
      this._y = value;
      this._changed(1, value);
    },
  },
  z: {
    get(this: Spot) {
      return this._z;
    },
    set(this: Spot, value: number) {
      if (value === this._z) return;
      this._z = value;
      this._changed(2, value);
    },
  },
});

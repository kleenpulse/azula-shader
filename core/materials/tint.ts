import { LinearSRGBColorSpace } from "../constants.ts";
import { Color } from "../math/color.ts";
import { Vector2, type Vector2Like } from "../math/vector2.ts";
import type { Material } from "./material.ts";
import { rumours } from "./settings.ts";

/** A colour of a surface. It is one like any other, but the material hears of every change. */
export class Tint extends Color {
  declare _r: number;
  declare _g: number;
  declare _b: number;
  readonly #of: Material;
  readonly #group: number;

  /** Begins as grey: `light` is how much there is of each colour. `group` is where it stands in the table: see settings.ts. */
  constructor(of: Material, group: number, light: number) {
    super();
    this._r = light;
    this._g = light;
    this._b = light;
    this.#of = of;
    this.#group = group;
  }

  /** Whether this material hears of it, and knows what it is for. Another one may have it as well, but hears nothing. */
  _tells(material: Material, group: number): boolean {
    return #of in this && this.#of === material && this.#group === group;
  }
  _changed(): void {
    if (#of in this) this.#of._touch(this.#group);
    // Somebody has wrapped it into something else, and from there it cannot be seen whose it is.
    else rumours.turn++;
  }

  /** Says it once for all three, and not at all if they are what they were. */
  override setRGB(r: number, g: number, b: number, colorSpace: string = LinearSRGBColorSpace): this {
    if (colorSpace !== LinearSRGBColorSpace) return super.setRGB(r, g, b, colorSpace);
    if (r === this._r && g === this._g && b === this._b) return this;
    this._r = r;
    this._g = g;
    this._b = b;
    this._changed();
    return this;
  }

  /** What is copied from it belongs to nobody. */
  override clone(): this {
    return new Color(this._r, this._g, this._b) as this;
  }
}

/** The same for two numbers: how deep the bumps of a surface are. */
export class Relief extends Vector2 {
  declare _x: number;
  declare _y: number;
  readonly #of: Material;
  readonly #group: number;

  constructor(of: Material, group: number, x: number, y: number) {
    super();
    this._x = x;
    this._y = y;
    this.#of = of;
    this.#group = group;
  }

  _tells(material: Material, group: number): boolean {
    return #of in this && this.#of === material && this.#group === group;
  }
  _changed(): void {
    if (#of in this) this.#of._touch(this.#group);
    else rumours.turn++;
  }

  override clone(): this {
    return new Vector2(this._x, this._y) as this;
  }
  toJSON(): Vector2Like {
    return { x: this._x, y: this._y };
  }
}

const put = <T extends object>(on: T, accessors: ThisType<T>): void => void Object.defineProperties(on, Object.getOwnPropertyDescriptors(accessors));
// Written down here and not in the classes, because there they could not take the place of plain fields. The numbers are those that a new
// colour and a new vector begin with. So nothing is another one yet when the class above writes them.
// prettier-ignore
put(Tint.prototype, {
  _r: 1, _g: 1, _b: 1,
  get r() { return this._r; }, set r(v) { if (v !== this._r) { this._r = v; this._changed(); } },
  get g() { return this._g; }, set g(v) { if (v !== this._g) { this._g = v; this._changed(); } },
  get b() { return this._b; }, set b(v) { if (v !== this._b) { this._b = v; this._changed(); } },
});
// prettier-ignore
put(Relief.prototype, {
  _x: 0, _y: 0,
  get x() { return this._x; }, set x(v) { if (v !== this._x) { this._x = v; this._changed(); } },
  get y() { return this._y; }, set y(v) { if (v !== this._y) { this._y = v; this._changed(); } },
});

import { LinearSRGBColorSpace, SRGBColorSpace } from "../constants.ts";
import type { BufferAttribute, InterleavedBufferAttribute } from "../geometry/attribute.ts";
import { NAME } from "../name.ts";
import { ColorManagement, LinearToSRGB, SRGBToLinear } from "./colormanagement.ts";
import { NAMES } from "./colornames.ts";
import { clamp, euclideanModulo, lerp } from "./mathutils.ts";
import type { Matrix3 } from "./matrix3.ts";
import type { Vector3Like } from "./vector3.ts";

export { LinearToSRGB, SRGBToLinear } from "./colormanagement.ts";

/** A colour, `0xrrggbb`, or what CSS writes: a name, `#rgb`, `#rrggbb`, `rgb(…)`, `hsl(…)`. */
export type ColorRepresentation = Color | string | number;

export interface RGB {
  r: number;
  g: number;
  b: number;
}

/** Hue, saturation and lightness, each 0…1. */
export interface HSL {
  h: number;
  s: number;
  l: number;
}

// The ways to write a colour as a call: three whole numbers, three percentages, or an angle and two percentages. An alpha may follow.
const AMOUNT = String.raw`(?:\d+(?:\.\d+)?|\.\d+)`;
const END = String.raw`\s*(?:,\s*${AMOUNT}\s*)?\)`;
const BYTES = new RegExp(String.raw`^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)${END}`);
const SHARES = new RegExp(String.raw`^rgba?\(\s*(${AMOUNT})%\s*,\s*(${AMOUNT})%\s*,\s*(${AMOUNT})%${END}`);
const HUE = new RegExp(String.raw`^hsla?\(\s*([+-]?${AMOUNT})\s*,\s*(${AMOUNT})%\s*,\s*(${AMOUNT})%${END}`);

function numbers(call: RegExp, style: string): [number, number, number] | undefined {
  return call.exec(style)?.slice(1).map(Number) as [number, number, number] | undefined;
}

/**
 * An amount of red, green and blue light. Shaders add and multiply light, so that is what `r`, `g` and `b` hold (linear sRGB, and they may
 * be more than 1). Hex numbers and CSS strings mean what they mean everywhere else, and are converted on the way in and out.
 */
export class Color {
  static NAMES = NAMES;

  // Only declared, as in Vector2.
  declare r: number;
  declare g: number;
  declare b: number;

  constructor(color?: ColorRepresentation);
  constructor(r: number, g: number, b: number);
  constructor(r?: ColorRepresentation, g?: number, b?: number) {
    this.r = 1;
    this.g = 1;
    this.b = 1;
    if (r !== undefined) this.set(r as number, g!, b!);
  }

  get isColor(): true {
    return true;
  }

  set(...args: [color: ColorRepresentation] | [r: number, g: number, b: number]): this;
  set(first: ColorRepresentation, g?: number, b?: number): this {
    if (g !== undefined || b !== undefined) return this.setRGB(first as number, g!, b!);
    if (typeof first === "number") return this.setHex(first);
    if (typeof first === "string") return this.setStyle(first);
    return first ? this.copy(first) : this;
  }

  setScalar(scalar: number): this {
    return this.setRGB(scalar, scalar, scalar);
  }

  setHex(hex: number, colorSpace: string = SRGBColorSpace): this {
    const whole = Math.floor(hex);
    return this.take(((whole >> 16) & 255) / 255, ((whole >> 8) & 255) / 255, (whole & 255) / 255, colorSpace);
  }

  setRGB(r: number, g: number, b: number, colorSpace: string = LinearSRGBColorSpace): this {
    if (colorSpace !== LinearSRGBColorSpace) return this.take(r, g, b, colorSpace);
    this.r = r;
    this.g = g;
    this.b = b;
    return this;
  }

  /** Makes light of the numbers of any colour space. */
  private take(r: number, g: number, b: number, colorSpace: string): this {
    if (colorSpace === LinearSRGBColorSpace || !ColorManagement.enabled) return this.setRGB(r, g, b);
    if (colorSpace === SRGBColorSpace) return this.setRGB(SRGBToLinear(r), SRGBToLinear(g), SRGBToLinear(b));
    return this.copy(ColorManagement.colorSpaceToWorking({ r, g, b }, colorSpace));
  }

  setHSL(h: number, s: number, l: number, colorSpace: string = LinearSRGBColorSpace): this {
    const hue = euclideanModulo(h, 1);
    const saturation = clamp(s, 0, 1);
    const lightness = clamp(l, 0, 1);
    if (saturation === 0) return this.take(lightness, lightness, lightness, colorSpace);
    const high = lightness <= 0.5 ? lightness * (1 + saturation) : lightness + saturation - lightness * saturation;
    const low = 2 * lightness - high;
    return this.take(channel(low, high, hue + 1 / 3), channel(low, high, hue), channel(low, high, hue - 1 / 3), colorSpace);
  }

  /** Reads a colour as CSS writes it. An alpha is left out, and what is not a colour changes nothing. */
  setStyle(style: string, colorSpace: string = SRGBColorSpace): this {
    const digits = /^#([\da-f]{3}|[\da-f]{6})$/i.exec(style)?.[1];
    if (digits) return this.setHex(Number.parseInt(digits.length === 3 ? digits.replace(/./g, "$&$&") : digits, 16), colorSpace);

    const bytes = numbers(BYTES, style);
    const rgb = bytes ?? numbers(SHARES, style);
    const most = bytes ? 255 : 100;
    if (rgb) return this.take(Math.min(rgb[0] / most, 1), Math.min(rgb[1] / most, 1), Math.min(rgb[2] / most, 1), colorSpace);
    const hsl = numbers(HUE, style);
    if (hsl) return this.setHSL(hsl[0] / 360, hsl[1] / 100, hsl[2] / 100, colorSpace);
    return this.setColorName(style, colorSpace);
  }

  /** One of the names in `Color.NAMES`. */
  setColorName(style: string, colorSpace: string = SRGBColorSpace): this {
    const hex = (NAMES as Record<string, unknown>)[style.toLowerCase()];
    if (typeof hex === "number") return this.setHex(hex, colorSpace);
    console.warn(`${NAME}: "${style}" is not a colour.`);
    return this;
  }

  clone(): this {
    return new (this.constructor as new (r: number, g: number, b: number) => this)(this.r, this.g, this.b);
  }

  copy(color: Readonly<RGB>): this {
    return this.setRGB(color.r, color.g, color.b);
  }

  copySRGBToLinear(color: Readonly<RGB>): this {
    return this.setRGB(SRGBToLinear(color.r), SRGBToLinear(color.g), SRGBToLinear(color.b));
  }

  copyLinearToSRGB(color: Readonly<RGB>): this {
    return this.setRGB(LinearToSRGB(color.r), LinearToSRGB(color.g), LinearToSRGB(color.b));
  }

  convertSRGBToLinear(): this {
    return this.copySRGBToLinear(this);
  }

  convertLinearToSRGB(): this {
    return this.copyLinearToSRGB(this);
  }

  getHex(colorSpace: string = SRGBColorSpace): number {
    const { r, g, b } = this.getRGB(scratch, colorSpace);
    return byte(r) * 65536 + byte(g) * 256 + byte(b);
  }

  /** Six digits without the #. */
  getHexString(colorSpace: string = SRGBColorSpace): string {
    return this.getHex(colorSpace).toString(16).padStart(6, "0");
  }

  getHSL(target: HSL, colorSpace: string = LinearSRGBColorSpace): HSL {
    const { r, g, b } = this.getRGB(scratch, colorSpace);
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    const span = max - min;
    target.l = (min + max) / 2;
    if (span === 0) {
      target.h = 0;
      target.s = 0;
      return target;
    }
    target.s = target.l <= 0.5 ? span / (max + min) : span / (2 - max - min);
    if (max === r) target.h = ((g - b) / span + (g < b ? 6 : 0)) / 6;
    else if (max === g) target.h = ((b - r) / span + 2) / 6;
    else target.h = ((r - g) / span + 4) / 6;
    return target;
  }

  getRGB<T extends RGB>(target: T, colorSpace: string = LinearSRGBColorSpace): T {
    const srgb = colorSpace === SRGBColorSpace && ColorManagement.enabled;
    target.r = srgb ? LinearToSRGB(this.r) : this.r;
    target.g = srgb ? LinearToSRGB(this.g) : this.g;
    target.b = srgb ? LinearToSRGB(this.b) : this.b;
    return srgb || colorSpace === LinearSRGBColorSpace ? target : ColorManagement.workingToColorSpace(target, colorSpace);
  }

  /** As CSS writes it. */
  getStyle(colorSpace: string = SRGBColorSpace): string {
    const { r, g, b } = this.getRGB(scratch, colorSpace);
    if (colorSpace !== SRGBColorSpace) return `color(${colorSpace} ${r.toFixed(3)} ${g.toFixed(3)} ${b.toFixed(3)})`;
    return `rgb(${Math.round(r * 255)},${Math.round(g * 255)},${Math.round(b * 255)})`;
  }

  /** Changes hue, saturation and lightness by so much. */
  offsetHSL(h: number, s: number, l: number): this {
    this.getHSL(mine);
    return this.setHSL(mine.h + h, mine.s + s, mine.l + l);
  }

  add(color: Readonly<RGB>): this {
    return this.setRGB(this.r + color.r, this.g + color.g, this.b + color.b);
  }

  addColors(a: Readonly<RGB>, b: Readonly<RGB>): this {
    return this.setRGB(a.r + b.r, a.g + b.g, a.b + b.b);
  }

  addScalar(s: number): this {
    return this.setRGB(this.r + s, this.g + s, this.b + s);
  }

  /** Never goes below no light at all. */
  sub(color: Readonly<RGB>): this {
    return this.setRGB(Math.max(0, this.r - color.r), Math.max(0, this.g - color.g), Math.max(0, this.b - color.b));
  }

  multiply(color: Readonly<RGB>): this {
    return this.setRGB(this.r * color.r, this.g * color.g, this.b * color.b);
  }

  multiplyScalar(s: number): this {
    return this.setRGB(this.r * s, this.g * s, this.b * s);
  }

  lerp(color: Readonly<RGB>, alpha: number): this {
    return this.lerpColors(this, color, alpha);
  }

  lerpColors(a: Readonly<RGB>, b: Readonly<RGB>, alpha: number): this {
    return this.setRGB(a.r + (b.r - a.r) * alpha, a.g + (b.g - a.g) * alpha, a.b + (b.b - a.b) * alpha);
  }

  /** Goes from one hue to the other through all that lie between them, and not through grey. */
  lerpHSL(color: Color, alpha: number): this {
    this.getHSL(mine);
    color.getHSL(yours);
    return this.setHSL(lerp(mine.h, yours.h, alpha), lerp(mine.s, yours.s, alpha), lerp(mine.l, yours.l, alpha));
  }

  setFromVector3(v: Vector3Like): this {
    return this.setRGB(v.x, v.y, v.z);
  }

  applyMatrix3(m: Matrix3): this {
    const { r, g, b } = this;
    const e = m.elements;
    return this.setRGB(e[0] * r + e[3] * g + e[6] * b, e[1] * r + e[4] * g + e[7] * b, e[2] * r + e[5] * g + e[8] * b);
  }

  equals(color: Readonly<RGB>): boolean {
    return color.r === this.r && color.g === this.g && color.b === this.b;
  }

  fromArray(array: ArrayLike<number>, offset = 0): this {
    return this.setRGB(array[offset]!, array[offset + 1]!, array[offset + 2]!);
  }

  toArray(array?: number[], offset?: number): number[];
  toArray(array: ArrayLike<number>, offset?: number): ArrayLike<number>;
  toArray(array: ArrayLike<number> = [], offset = 0): ArrayLike<number> {
    const to = array as number[];
    to[offset] = this.r;
    to[offset + 1] = this.g;
    to[offset + 2] = this.b;
    return array;
  }

  /** For `JSON.stringify`: the number that one would write in code. */
  toJSON(): number {
    return this.getHex();
  }

  /** For `...`, which wants the numbers one by one. */
  *[Symbol.iterator](): Generator<number, void> {
    yield* this.toArray();
  }

  fromBufferAttribute(attribute: BufferAttribute | InterleavedBufferAttribute, index: number): this {
    return this.setRGB(attribute.getX(index), attribute.getY(index), attribute.getZ(index));
  }
}

/** How much of one channel there is at a hue, `at` a third of the way round for red and back for blue. */
function channel(low: number, high: number, at: number): number {
  const t = at < 0 ? at + 1 : at > 1 ? at - 1 : at;
  if (t < 1 / 6) return low + (high - low) * 6 * t;
  if (t < 1 / 2) return high;
  if (t < 2 / 3) return low + (high - low) * 6 * (2 / 3 - t);
  return low;
}

const byte = (light: number): number => Math.round(clamp(light * 255, 0, 255));

const scratch: RGB = { r: 0, g: 0, b: 0 };
const mine: HSL = { h: 0, s: 0, l: 0 };
const yours: HSL = { h: 0, s: 0, l: 0 };

import { type ColorSpaceTransfer, LinearSRGBColorSpace, LinearTransfer, SRGBColorSpace, SRGBTransfer } from "../constants.ts";
import { NAME } from "../name.ts";
import type { RGB } from "./color.ts";
import { Matrix3 } from "./matrix3.ts";
import type { Vector3 } from "./vector3.ts";

/** What there is to know about a colour space. */
export interface ColorSpaceDefinition {
  /** Where its red, its green and its blue lie among all colours that can be seen: x and y of each (CIE 1931). */
  primaries: readonly number[];
  /** Where its white lies. */
  whitePoint: readonly number[];
  transfer: ColorSpaceTransfer;
  /** From light in this space to the XYZ of the CIE, and back. */
  toXYZ: Matrix3;
  fromXYZ: Matrix3;
  /** How bright each of the three looks. */
  luminanceCoefficients: readonly number[];
  workingColorSpaceConfig?: { unpackColorSpace: string };
  outputColorSpaceConfig?: { drawingBufferColorSpace: string; toneMappingMode?: "extended" | "standard" };
}

/** From the numbers in a picture file to amounts of light. */
export function SRGBToLinear(c: number): number {
  return c < 0.04045 ? c * 0.0773993808 : (c * 0.9478672986 + 0.0521327014) ** 2.4;
}

export function LinearToSRGB(c: number): number {
  return c < 0.0031308 ? c * 12.92 : 1.055 * c ** 0.41666 - 0.055;
}

const PRIMARIES = [0.64, 0.33, 0.3, 0.6, 0.15, 0.06];
const DAYLIGHT = [0.3127, 0.329];
const BRIGHTNESS = [0.2126, 0.7152, 0.0722];
// prettier-ignore
const TO_XYZ = new Matrix3(
  0.4123908, 0.3575843, 0.1804808,
  0.212639, 0.7151687, 0.0721923,
  0.0193308, 0.1191948, 0.9505322,
);
// prettier-ignore
const FROM_XYZ = new Matrix3(
  3.2409699, -1.5373832, -0.4986108,
  -0.9692436, 1.8759675, 0.0415551,
  0.0556301, -0.203977, 1.0569715,
);

const srgb: ColorSpaceDefinition = {
  primaries: PRIMARIES,
  whitePoint: DAYLIGHT,
  transfer: SRGBTransfer,
  toXYZ: TO_XYZ,
  fromXYZ: FROM_XYZ,
  luminanceCoefficients: BRIGHTNESS,
  outputColorSpaceConfig: { drawingBufferColorSpace: SRGBColorSpace },
};

/**
 * How colours get from one space into another. Colours in here are light in linear sRGB, and shaders reckon in it, so that is the working
 * colour space and stays it. Other spaces can be made known with `define`, and `Color` can then read and write them.
 */
export const ColorManagement = {
  /** When false, no colour is converted when it is set or read: every number stays what it is. */
  enabled: true,

  spaces: {
    [LinearSRGBColorSpace]: { ...srgb, transfer: LinearTransfer, workingColorSpaceConfig: { unpackColorSpace: SRGBColorSpace } },
    [SRGBColorSpace]: srgb,
  } as Record<string, ColorSpaceDefinition>,

  get workingColorSpace(): string {
    return LinearSRGBColorSpace;
  },
  set workingColorSpace(space: string) {
    if (space !== LinearSRGBColorSpace) console.warn(`${NAME}: the shaders reckon in linear sRGB, so the working colour space cannot be "${space}".`);
  },

  /** Changes the colour itself. A space without a name says nothing about the colour, so then it stays as it is. */
  convert<T extends RGB>(color: T, from: string, to: string): T {
    if (!this.enabled || from === to || !from || !to) return color;
    const source = known(from);
    const target = known(to);
    if (source.transfer === SRGBTransfer) bend(color, SRGBToLinear);
    if (source.primaries !== target.primaries) {
      mix(color, source.toXYZ);
      mix(color, target.fromXYZ);
    }
    if (target.transfer === SRGBTransfer) bend(color, LinearToSRGB);
    return color;
  },
  workingToColorSpace<T extends RGB>(color: T, to: string): T {
    return this.convert(color, this.workingColorSpace, to);
  },
  colorSpaceToWorking<T extends RGB>(color: T, from: string): T {
    return this.convert(color, from, this.workingColorSpace);
  },

  getPrimaries(space: string): readonly number[] {
    return known(space).primaries;
  },
  getTransfer(space: string): ColorSpaceTransfer {
    return space ? known(space).transfer : LinearTransfer;
  },
  /** Whether a picture in this space may be brighter than white: "extended", or "standard" when not. */
  getToneMappingMode(space: string): "extended" | "standard" {
    return known(space).outputColorSpaceConfig?.toneMappingMode ?? "standard";
  },
  getLuminanceCoefficients(target: Vector3, space: string = LinearSRGBColorSpace): Vector3 {
    return target.fromArray(known(space).luminanceCoefficients);
  },

  define(spaces: Record<string, ColorSpaceDefinition>): void {
    Object.assign(this.spaces, spaces);
  },
};

function known(space: string): ColorSpaceDefinition {
  const found = ColorManagement.spaces[space];
  if (!found) throw new Error(`${NAME}: nobody has said what the colour space "${space}" is. ColorManagement.define does.`);
  return found;
}

function bend(color: RGB, curve: (c: number) => number): void {
  color.r = curve(color.r);
  color.g = curve(color.g);
  color.b = curve(color.b);
}

function mix(color: RGB, { elements: e }: Matrix3): void {
  const { r, g, b } = color;
  color.r = e[0] * r + e[3] * g + e[6] * b;
  color.g = e[1] * r + e[4] * g + e[7] * b;
  color.b = e[2] * r + e[5] * g + e[8] * b;
}

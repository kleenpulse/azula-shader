import {
  AlphaFormat,
  ByteType,
  DepthStencilFormat,
  FloatType,
  HalfFloatType,
  IntType,
  RedFormat,
  RedIntegerFormat,
  RGBAFormat,
  RGBAIntegerFormat,
  RGBFormat,
  RGBIntegerFormat,
  RGFormat,
  RGIntegerFormat,
  ShortType,
  SRGBColorSpace,
  UnsignedByteType,
  UnsignedInt101111Type,
  UnsignedInt248Type,
  UnsignedInt5999Type,
  UnsignedIntType,
  UnsignedShort4444Type,
  UnsignedShort5551Type,
  UnsignedShortType,
} from "../constants.ts";
import type { Texture } from "../textures/texture.ts";

type GL = WebGL2RenderingContext;
type Name = keyof GL & Uppercase<string>;

const TYPES: Record<number, Name> = {
  [UnsignedByteType]: "UNSIGNED_BYTE",
  [ByteType]: "BYTE",
  [ShortType]: "SHORT",
  [UnsignedShortType]: "UNSIGNED_SHORT",
  [IntType]: "INT",
  [UnsignedIntType]: "UNSIGNED_INT",
  [FloatType]: "FLOAT",
  [HalfFloatType]: "HALF_FLOAT",
  [UnsignedInt248Type]: "UNSIGNED_INT_24_8",
  [UnsignedInt5999Type]: "UNSIGNED_INT_5_9_9_9_REV",
  [UnsignedInt101111Type]: "UNSIGNED_INT_10F_11F_11F_REV",
  [UnsignedShort4444Type]: "UNSIGNED_SHORT_4_4_4_4",
  [UnsignedShort5551Type]: "UNSIGNED_SHORT_5_5_5_1",
};

const whole = (channels: string) => ({
  [UnsignedByteType]: `${channels}8UI`,
  [UnsignedShortType]: `${channels}16UI`,
  [UnsignedIntType]: `${channels}32UI`,
  [ByteType]: `${channels}8I`,
  [ShortType]: `${channels}16I`,
  [IntType]: `${channels}32I`,
});
const real = (channels: string) => ({ [UnsignedByteType]: `${channels}8`, [HalfFloatType]: `${channels}16F`, [FloatType]: `${channels}32F` });

/** What a format is called when it is handed over, and how it is kept, by the type of its numbers. */
const FORMATS: Record<number, [Name, Record<number, string>]> = {
  [RedFormat]: ["RED", real("R")],
  [RGFormat]: ["RG", real("RG")],
  [RGBFormat]: ["RGB", { ...real("RGB"), [UnsignedInt5999Type]: "RGB9_E5", [UnsignedInt101111Type]: "R11F_G11F_B10F" }],
  [RGBAFormat]: ["RGBA", { ...real("RGBA"), [UnsignedShort4444Type]: "RGBA4", [UnsignedShort5551Type]: "RGB5_A1" }],
  [AlphaFormat]: ["ALPHA", { [UnsignedByteType]: "ALPHA" }],
  [RedIntegerFormat]: ["RED_INTEGER", whole("R")],
  [RGIntegerFormat]: ["RG_INTEGER", whole("RG")],
  [RGBIntegerFormat]: ["RGB_INTEGER", whole("RGB")],
  [RGBAIntegerFormat]: ["RGBA_INTEGER", whole("RGBA")],
};

/** Whole numbers of 16 bits that a shader reads as shares of one: `normalized`. With a sign they go down to -1. Not every card has them. */
const SHARES: Record<number, Record<number, number>> = {
  [UnsignedShortType]: { [RedFormat]: 0x822a, [RGFormat]: 0x822c, [RGBFormat]: 0x8054, [RGBAFormat]: 0x805b },
  [ShortType]: { [RedFormat]: 0x8f98, [RGFormat]: 0x8f99, [RGBFormat]: 0x8f9a, [RGBAFormat]: 0x8f9b },
};

export interface PixelLayout {
  /** How the card keeps it. */
  internal: number;
  /** How the numbers lie in memory when they are handed over. */
  format: number;
  type: number;
}

/** What has been worked out already, by format and type. The numbers are the same on every card. */
const layouts = new Map<number, PixelLayout>();

export function pixelLayout(gl: GL, texture: Texture): PixelLayout {
  if (texture.internalFormat || texture.normalized) return layoutOf(gl, texture);
  const key = (texture.type * 0x10000 + texture.format) * 2 + (texture.colorSpace === SRGBColorSpace ? 1 : 0);
  let layout = layouts.get(key);
  if (layout === undefined) layouts.set(key, (layout = layoutOf(gl, texture)));
  return layout;
}
function layoutOf(gl: GL, texture: Texture): PixelLayout {
  const type = TYPES[texture.type];
  const format = FORMATS[texture.format];
  let internal = texture.internalFormat ?? format?.[1][texture.type];
  if (internal === "RGBA8" && texture.colorSpace === SRGBColorSpace) internal = "SRGB8_ALPHA8";
  const shares = texture.normalized && gl.getExtension("EXT_texture_norm16") ? SHARES[texture.type]?.[texture.format] : undefined;
  const sized = internal ? (gl[internal as Name] as number | undefined) : shares;
  if (!type || !format || !sized)
    throw new Error(
      `No picture can be kept as format ${texture.format} with type ${texture.type}${texture.internalFormat ? ` (${texture.internalFormat})` : ""}.`,
    );
  return { internal: sized, format: gl[format[0]] as number, type: gl[type] as number };
}

/** How distances are kept. `kind` is the type of a depth texture, or null where nobody reads them afterwards. */
export function depthLayout(gl: GL, kind: number | null, stencil: boolean): number {
  if (stencil) return kind === FloatType ? gl.DEPTH32F_STENCIL8 : gl.DEPTH24_STENCIL8;
  return kind === FloatType ? gl.DEPTH_COMPONENT32F : kind === UnsignedShortType ? gl.DEPTH_COMPONENT16 : gl.DEPTH_COMPONENT24;
}

export const withStencil = (format: number): boolean => format === DepthStencilFormat;

const WHOLE: readonly number[] = [RedIntegerFormat, RGIntegerFormat, RGBIntegerFormat, RGBAIntegerFormat];
export const isWhole = (format: number): boolean => WHOLE.includes(format);

const WRAP = [0x2901, 0x812f, 0x8370];
const FILTER = [0x2600, 0x2700, 0x2702, 0x2601, 0x2701, 0x2703];

/** The numbers of the constants run on without a gap, so each finds its counterpart by its place. */
export const wrapping = (of: number): number => WRAP[of - 1000]!;
export const filter = (of: number): number => FILTER[of - 1003]!;

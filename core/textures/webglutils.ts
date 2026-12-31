import {
  AlphaFormat,
  ByteType,
  DepthFormat,
  DepthStencilFormat,
  FloatType,
  HalfFloatType,
  IntType,
  NoColorSpace,
  RedFormat,
  RedIntegerFormat,
  RGBAFormat,
  RGBAIntegerFormat,
  RGBFormat,
  RGBIntegerFormat,
  RGFormat,
  RGIntegerFormat,
  ShortType,
  SRGBTransfer,
  UnsignedByteType,
  UnsignedInt101111Type,
  UnsignedInt248Type,
  UnsignedInt5999Type,
  UnsignedIntType,
  UnsignedShort4444Type,
  UnsignedShort5551Type,
  UnsignedShortType,
  type ColorSpace,
} from "../constants.ts";
import {
  R11_EAC_Format,
  RED_RGTC1_Format,
  RGB_ETC1_Format,
  RGB_ETC2_Format,
  RGB_PVRTC_4BPPV1_Format,
  RGB_S3TC_DXT1_Format,
  RGBA_ASTC_4x4_Format,
  RGBA_ASTC_12x12_Format,
  RGBA_BPTC_Format,
  RGBA_ETC2_EAC_Format,
  RGBA_PVRTC_2BPPV1_Format,
  RGBA_S3TC_DXT5_Format,
  RGB_BPTC_UNSIGNED_Format,
  SIGNED_RED_GREEN_RGTC2_Format,
} from "../formats.ts";
import { ColorManagement } from "../math/colormanagement.ts";

type GL = WebGL2RenderingContext;

const NAMES: Record<number, keyof GL & Uppercase<string>> = {
  [UnsignedByteType]: "UNSIGNED_BYTE",
  [ByteType]: "BYTE",
  [ShortType]: "SHORT",
  [UnsignedShortType]: "UNSIGNED_SHORT",
  [IntType]: "INT",
  [UnsignedIntType]: "UNSIGNED_INT",
  [FloatType]: "FLOAT",
  [HalfFloatType]: "HALF_FLOAT",
  [UnsignedShort4444Type]: "UNSIGNED_SHORT_4_4_4_4",
  [UnsignedShort5551Type]: "UNSIGNED_SHORT_5_5_5_1",
  [UnsignedInt248Type]: "UNSIGNED_INT_24_8",
  [UnsignedInt5999Type]: "UNSIGNED_INT_5_9_9_9_REV",
  [UnsignedInt101111Type]: "UNSIGNED_INT_10F_11F_11F_REV",
  [AlphaFormat]: "ALPHA",
  [RGBFormat]: "RGB",
  [RGBAFormat]: "RGBA",
  [DepthFormat]: "DEPTH_COMPONENT",
  [DepthStencilFormat]: "DEPTH_STENCIL",
  [RedFormat]: "RED",
  [RedIntegerFormat]: "RED_INTEGER",
  [RGFormat]: "RG",
  [RGIntegerFormat]: "RG_INTEGER",
  [RGBIntegerFormat]: "RGB_INTEGER",
  [RGBAIntegerFormat]: "RGBA_INTEGER",
};

/** A family of packed formats: the first and the last number of it, and the extension that knows them. The numbers are those of WebGL already. */
interface Family {
  first: number;
  last: number;
  extension: string;
  /** Where another extension knows them with colours as they are on a screen, and what they are called with those. */
  onScreen?: string;
  screened?(format: number): number;
}
const FAMILIES: Family[] = [
  {
    first: RGB_S3TC_DXT1_Format,
    last: RGBA_S3TC_DXT5_Format,
    extension: "WEBGL_compressed_texture_s3tc",
    onScreen: "WEBGL_compressed_texture_s3tc_srgb",
    screened: (format) => 0x8c4c + format - RGB_S3TC_DXT1_Format,
  },
  { first: RGB_PVRTC_4BPPV1_Format, last: RGBA_PVRTC_2BPPV1_Format, extension: "WEBGL_compressed_texture_pvrtc" },
  {
    first: R11_EAC_Format,
    last: RGBA_ETC2_EAC_Format,
    extension: "WEBGL_compressed_texture_etc",
    screened: (format) => (format >= RGB_ETC2_Format ? format + 1 : format),
  },
  { first: RGBA_ASTC_4x4_Format, last: RGBA_ASTC_12x12_Format, extension: "WEBGL_compressed_texture_astc", screened: (format) => format + 0x20 },
  {
    first: RGBA_BPTC_Format,
    last: RGB_BPTC_UNSIGNED_Format,
    extension: "EXT_texture_compression_bptc",
    screened: (format) => (format === RGBA_BPTC_Format ? format + 1 : format),
  },
  { first: RED_RGTC1_Format, last: SIGNED_RED_GREEN_RGTC2_Format, extension: "EXT_texture_compression_rgtc" },
];

/** Finds the numbers that WebGL has for the constants of this engine. For code that talks to the graphics card by itself. */
export class WebGLUtils {
  constructor(
    private readonly gl: GL,
    private readonly extensions: { get(name: string): unknown },
  ) {}

  /** The number for a format or a type of numbers, or null if this graphics card does not have it. */
  convert(constant: number, colorSpace: ColorSpace = NoColorSpace): number | null {
    const name = NAMES[constant];
    if (name) return this.gl[name] as number;
    // Newer cards read the older of the two as one of the newer.
    const format = constant === RGB_ETC1_Format ? RGB_ETC2_Format : constant;
    const family = FAMILIES.find(({ first, last }) => format >= first && format <= last);
    if (!family) return (this.gl as unknown as Record<number, number | undefined>)[constant] ?? null;
    const onScreen = ColorManagement.getTransfer(colorSpace) === SRGBTransfer;
    if (!this.extensions.get((onScreen && family.onScreen) || family.extension)) return null;
    return onScreen && family.screened ? family.screened(format) : format;
  }
}

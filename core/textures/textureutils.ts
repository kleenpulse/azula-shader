import {
  AlphaFormat,
  ByteType,
  DepthFormat,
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
  UnsignedByteType,
  UnsignedInt101111Type,
  UnsignedInt248Type,
  UnsignedInt5999Type,
  UnsignedIntType,
  UnsignedShort4444Type,
  UnsignedShort5551Type,
  UnsignedShortType,
} from "../constants.ts";
import * as packed from "../formats.ts";
import { NAME } from "../name.ts";
import type { Texture } from "./texture.ts";

/** How many numbers there are to a pixel. */
const CHANNELS: Record<number, number> = {
  [AlphaFormat]: 1,
  [RedFormat]: 1,
  [RedIntegerFormat]: 1,
  [DepthFormat]: 1,
  [DepthStencilFormat]: 1,
  [RGFormat]: 2,
  [RGIntegerFormat]: 2,
  [RGBFormat]: 3,
  [RGBIntegerFormat]: 3,
  [RGBAFormat]: 4,
  [RGBAIntegerFormat]: 4,
};
/** How many bytes a number takes. */
const BYTES: Record<number, number> = {
  [UnsignedByteType]: 1,
  [ByteType]: 1,
  [UnsignedShortType]: 2,
  [ShortType]: 2,
  [HalfFloatType]: 2,
  [UnsignedIntType]: 4,
  [IntType]: 4,
  [FloatType]: 4,
};
/** How many bytes a pixel takes where all its numbers share them. */
const TOGETHER: Record<number, number> = {
  [UnsignedShort4444Type]: 2,
  [UnsignedShort5551Type]: 2,
  [UnsignedInt5999Type]: 4,
  [UnsignedInt101111Type]: 4,
  [UnsignedInt248Type]: 4,
};

/** Packed pictures are made of blocks: how wide and how high one is, how many bytes it takes, and how many there are at least each way. */
type Block = [wide: number, high: number, bytes: number, atLeastWide?: number, atLeastHigh?: number];
const HALF: Block = [4, 4, 8];
const FULL: Block = [4, 4, 16];
const BLOCKS: Record<number, Block> = {
  [packed.RGB_S3TC_DXT1_Format]: HALF,
  [packed.RGBA_S3TC_DXT1_Format]: HALF,
  [packed.RGBA_S3TC_DXT3_Format]: FULL,
  [packed.RGBA_S3TC_DXT5_Format]: FULL,
  [packed.RGB_PVRTC_2BPPV1_Format]: [8, 4, 8, 2, 2],
  [packed.RGBA_PVRTC_2BPPV1_Format]: [8, 4, 8, 2, 2],
  [packed.RGB_PVRTC_4BPPV1_Format]: [4, 4, 8, 2, 2],
  [packed.RGBA_PVRTC_4BPPV1_Format]: [4, 4, 8, 2, 2],
  [packed.RGB_ETC1_Format]: HALF,
  [packed.RGB_ETC2_Format]: HALF,
  [packed.R11_EAC_Format]: HALF,
  [packed.SIGNED_R11_EAC_Format]: HALF,
  [packed.RGBA_ETC2_EAC_Format]: FULL,
  [packed.RG11_EAC_Format]: FULL,
  [packed.SIGNED_RG11_EAC_Format]: FULL,
  [packed.RGBA_ASTC_4x4_Format]: FULL,
  [packed.RGBA_ASTC_5x4_Format]: [5, 4, 16],
  [packed.RGBA_ASTC_5x5_Format]: [5, 5, 16],
  [packed.RGBA_ASTC_6x5_Format]: [6, 5, 16],
  [packed.RGBA_ASTC_6x6_Format]: [6, 6, 16],
  [packed.RGBA_ASTC_8x5_Format]: [8, 5, 16],
  [packed.RGBA_ASTC_8x6_Format]: [8, 6, 16],
  [packed.RGBA_ASTC_8x8_Format]: [8, 8, 16],
  [packed.RGBA_ASTC_10x5_Format]: [10, 5, 16],
  [packed.RGBA_ASTC_10x6_Format]: [10, 6, 16],
  [packed.RGBA_ASTC_10x8_Format]: [10, 8, 16],
  [packed.RGBA_ASTC_10x10_Format]: [10, 10, 16],
  [packed.RGBA_ASTC_12x10_Format]: [12, 10, 16],
  [packed.RGBA_ASTC_12x12_Format]: [12, 12, 16],
  [packed.RGBA_BPTC_Format]: FULL,
  [packed.RGB_BPTC_SIGNED_Format]: FULL,
  [packed.RGB_BPTC_UNSIGNED_Format]: FULL,
  [packed.RED_RGTC1_Format]: HALF,
  [packed.SIGNED_RED_RGTC1_Format]: HALF,
  [packed.RED_GREEN_RGTC2_Format]: FULL,
  [packed.SIGNED_RED_GREEN_RGTC2_Format]: FULL,
};

/** Lays a picture on a surface so many times each way, with its middle in the middle. */
function lay<T extends Texture>(texture: T, x: number, y: number): T {
  texture.repeat.set(x, y);
  texture.offset.set((1 - x) / 2, (1 - y) / 2);
  return texture;
}
/** How wide the picture is for its height. Like a square as long as nobody knows. */
const shapeOf = ({ image }: Texture): number => (image?.width ? image.width / image.height : 1);

/** Helpers for pictures: how they lie on a surface, and how many bytes they take. */
export class TextureUtils {
  /** Shows all of a picture on a surface that is so many times as wide as high. Room is left at two sides, where its edge is repeated. */
  static contain<T extends Texture>(texture: T, aspect: number): T {
    const shape = shapeOf(texture);
    return shape > aspect ? lay(texture, 1, shape / aspect) : lay(texture, aspect / shape, 1);
  }
  /** Fills the surface with a picture. What does not fit is cut off at two sides. */
  static cover<T extends Texture>(texture: T, aspect: number): T {
    const shape = shapeOf(texture);
    return shape > aspect ? lay(texture, aspect / shape, 1) : lay(texture, 1, shape / aspect);
  }
  /** Stretches the picture over the surface. */
  static fill<T extends Texture>(texture: T): T {
    return lay(texture, 1, 1);
  }

  /**
   * How many bytes a picture of this size takes. For packed ones the type does not matter. It counts the numbers of `AlphaFormat` by their
   * type, which three.js does not, and knows the depth formats and `RGBIntegerFormat` as well.
   */
  static getByteLength(width: number, height: number, format: number, type: number = UnsignedByteType): number {
    const block = BLOCKS[format];
    if (block) {
      const [wide, high, bytes, atLeastWide = 0, atLeastHigh = 0] = block;
      return Math.max(Math.ceil(width / wide), atLeastWide) * Math.max(Math.ceil(height / high), atLeastHigh) * bytes;
    }
    const channels = CHANNELS[format];
    const pixel = TOGETHER[type] ?? channels! * BYTES[type]!;
    if (!channels || !pixel) throw new Error(`${NAME}: nobody knows how many bytes format ${format} takes with type ${type}.`);
    return width * height * pixel;
  }
}

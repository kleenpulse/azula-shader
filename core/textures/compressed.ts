import {
  ClampToEdgeWrapping,
  CubeReflectionMapping,
  type ColorSpace,
  type MagnificationTextureFilter,
  type Mapping,
  type MinificationTextureFilter,
  type PixelFormat,
  type TextureDataType,
  type Wrapping,
} from "../constants.ts";
import { Texture, type MipLevel } from "./texture.ts";

interface Size {
  width: number;
  height: number;
}
/** One side of a packed sky, with its smaller copies. */
export interface CompressedSide extends Size {
  mipmaps: MipLevel[];
  format?: PixelFormat;
}

/**
 * A picture that stays packed on the graphics card, where it takes a quarter of the room or less. Its smaller copies cannot be made there:
 * they have to be in `mipmaps`, behind the picture itself. `format` says how it is packed, and not every card can read every format.
 */
export class CompressedTexture<TImage = Size> extends Texture<TImage> {
  readonly isCompressedTexture = true;

  constructor(
    mipmaps: MipLevel[] = [],
    width = 0,
    height = 0,
    format?: PixelFormat,
    type?: TextureDataType,
    mapping?: Mapping,
    wrapS?: Wrapping,
    wrapT?: Wrapping,
    magFilter?: MagnificationTextureFilter,
    minFilter?: MinificationTextureFilter,
    anisotropy?: number,
    colorSpace?: ColorSpace,
  ) {
    super({ width, height } as TImage, mapping, wrapS, wrapT, magFilter, minFilter, format, type, anisotropy, colorSpace);
    this.mipmaps = mipmaps;
    // What is packed cannot be turned over.
    this.flipY = false;
    this.generateMipmaps = false;
  }

  /** It is a sky as soon as its `image` is a list of six sides. */
  get isCubeTexture(): boolean {
    return Array.isArray(this.image);
  }
  get images(): CompressedSide[] {
    return this.isCubeTexture ? (this.image as CompressedSide[]) : [];
  }
}

/** A stack of packed pictures of one size. Each of the `mipmaps` holds one size of all of them, one behind the other. */
export class CompressedArrayTexture extends CompressedTexture<Size & { depth: number }> {
  readonly isCompressedArrayTexture = true;
  wrapR: Wrapping = ClampToEdgeWrapping;
  /** What `addLayerUpdate` has said. */
  readonly layerUpdates = new Set<number>();

  constructor(mipmaps?: MipLevel[], width?: number, height?: number, depth = 1, format?: PixelFormat, type?: TextureDataType) {
    super(mipmaps, width, height, format, type);
    this.image.depth = depth;
  }

  /** Says which layers have changed. The renderer sends all of them anyway. */
  addLayerUpdate(layer: number): void {
    this.layerUpdates.add(layer);
  }
  clearLayerUpdates(): void {
    this.layerUpdates.clear();
  }

  override copy(from: CompressedArrayTexture): this {
    super.copy(from);
    this.wrapR = from.wrapR;
    return this;
  }
}

/** Six packed pictures that make a sky, in the order +x, −x, +y, −y, +z, −z. */
export class CompressedCubeTexture extends CompressedTexture<CompressedSide[]> {
  readonly isCompressedCubeTexture = true;

  constructor(images: CompressedSide[] = [], format?: PixelFormat, type?: TextureDataType) {
    super(undefined, 0, 0, format, type, CubeReflectionMapping);
    this.image = images;
  }
}

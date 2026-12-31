import {
  ClampToEdgeWrapping,
  CubeReflectionMapping,
  LinearFilter,
  LinearMipmapLinearFilter,
  UVMapping,
  type ColorSpace,
  type MagnificationTextureFilter,
  type MinificationTextureFilter,
  type PixelFormat,
  type TextureDataType,
  type Wrapping,
} from "../constants.ts";
import { CompressedTexture, type CompressedSide } from "../textures/compressed.ts";
import { DataTexture, type DataImage } from "../textures/kinds.ts";
import type { MipLevel } from "../textures/texture.ts";
import { Loader } from "./loader.ts";
import { count, make, type OnErrorCallback, type OnProgressCallback } from "./read.ts";

/** What a parser has found in a file: a picture in numbers, and the settings that a texture of it needs. */
export interface TextureData {
  width?: number;
  height?: number;
  data?: ArrayBufferView | null;
  /** The three above as one. */
  image?: DataImage;
  format?: PixelFormat;
  type?: TextureDataType;
  colorSpace?: ColorSpace;
  wrapS?: Wrapping;
  wrapT?: Wrapping;
  magFilter?: MagnificationTextureFilter;
  minFilter?: MinificationTextureFilter;
  anisotropy?: number;
  flipY?: boolean;
  generateMipmaps?: boolean;
  /** Smaller copies, the full size first, and how many sizes there are. */
  mipmaps?: MipLevel[];
  mipmapCount?: number;
}

/** Without a word about it, a picture is read smoothly and ends at its edges. */
function dress(texture: DataTexture, file: TextureData): DataTexture {
  const { image, data, width = 1, height = 1, mipmaps, mipmapCount } = file;
  if (image) texture.image = image;
  else if (data) texture.image = { data, width, height };
  texture.wrapS = file.wrapS ?? ClampToEdgeWrapping;
  texture.wrapT = file.wrapT ?? ClampToEdgeWrapping;
  texture.magFilter = file.magFilter ?? LinearFilter;
  texture.minFilter = file.minFilter ?? LinearFilter;
  texture.anisotropy = file.anisotropy ?? 1;
  texture.colorSpace = file.colorSpace ?? texture.colorSpace;
  texture.flipY = file.flipY ?? texture.flipY;
  texture.format = file.format ?? texture.format;
  texture.type = file.type ?? texture.type;
  texture.generateMipmaps = file.generateMipmaps ?? texture.generateMipmaps;
  if (mipmaps) {
    texture.mipmaps = mipmaps;
    texture.minFilter = LinearMipmapLinearFilter;
  }
  if (mipmapCount === 1) texture.minFilter = LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

/** For pictures that a browser cannot read. A loader of your own only needs a `parse` that finds the numbers in the file. */
export abstract class DataTextureLoader<TFile extends TextureData = TextureData> extends Loader<DataTexture> {
  abstract parse(file: ArrayBuffer): TFile;

  /** The texture is there at once, and empty until the file has arrived. */
  load(url: string, onLoad?: (texture: DataTexture, file: TFile) => void, onProgress?: OnProgressCallback, onError?: OnErrorCallback): DataTexture {
    const texture = new DataTexture();
    const address = this.manager.resolveURL(this.path + url);
    const arrived = (file: TFile) => {
      dress(texture, file);
      onLoad?.(texture, file);
    };
    make(address, (file) => this.parse(file), onProgress, this._request()).then(...count(this.manager, address, arrived, onError));
    return texture;
  }

  /** The same for a file that is here already. */
  createDataTexture(file: ArrayBuffer): DataTexture {
    return dress(new DataTexture(), this.parse(file));
  }
}

/** What a parser has found in a file of packed pictures. In a sky, all sizes of the first side come first, then those of the second. */
export interface CompressedData {
  width: number;
  height: number;
  format: PixelFormat;
  mipmaps: MipLevel[];
  mipmapCount: number;
  isCubemap?: boolean;
}

/** For pictures that stay packed on the graphics card. A loader of your own only needs a `parse`. Six addresses make a sky. */
export abstract class CompressedTextureLoader extends Loader<CompressedTexture, string | readonly string[]> {
  abstract parse(file: ArrayBuffer, loadMipmaps: boolean): CompressedData;

  load(
    url: string | readonly string[],
    onLoad?: (texture: CompressedTexture) => void,
    onProgress?: OnProgressCallback,
    onError?: OnErrorCallback,
  ): CompressedTexture {
    const texture = new CompressedTexture();
    const finish = ({ format, mipmapCount }: CompressedData, sides?: CompressedSide[]) => {
      if (sides) {
        (texture as CompressedTexture<unknown>).image = sides;
        if (texture.mapping === UVMapping) texture.mapping = CubeReflectionMapping;
      }
      if (mipmapCount === 1) texture.minFilter = LinearFilter;
      texture.format = format;
      texture.needsUpdate = true;
      onLoad?.(texture);
    };
    const take = (name: string, arrived: (file: CompressedData) => void) => {
      const address = this.manager.resolveURL(this.path + name);
      make(address, (file) => this.parse(file, true), onProgress, this._request()).then(...count(this.manager, address, arrived, onError));
    };
    if (typeof url !== "string") {
      const sides: CompressedSide[] = [];
      let missing = 6;
      url.forEach((name, side) =>
        take(name, (file) => {
          const { width, height, format, mipmaps } = file;
          sides[side] = { width, height, format, mipmaps };
          if (--missing === 0) finish(file, sides);
        }),
      );
      return texture;
    }
    take(url, (file) => {
      const { width, height, format, mipmaps, mipmapCount: sizes, isCubemap } = file;
      if (isCubemap) {
        const side = (_: unknown, k: number) => ({ width, height, format, mipmaps: mipmaps.slice(k * sizes, (k + 1) * sizes) });
        finish(file, Array.from({ length: mipmaps.length / sizes }, side));
        return;
      }
      texture.image = { width, height };
      texture.mipmaps = mipmaps;
      finish(file);
    });
    return texture;
  }
}

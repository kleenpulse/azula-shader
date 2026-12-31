import { SRGBColorSpace } from "../constants.ts";
import { CubeTexture } from "../textures/kinds.ts";
import { Texture } from "../textures/texture.ts";
import { Cache } from "./cache.ts";
import { Loader } from "./loader.ts";
import { count, read, type OnErrorCallback, type OnProgressCallback } from "./read.ts";

/** A picture as an element of the page. It is there at once, and empty until `onLoad`. How far it has come, a browser does not say. */
export class ImageLoader extends Loader<HTMLImageElement> {
  load(url: string, onLoad?: (image: HTMLImageElement) => void, _onProgress?: OnProgressCallback, onError?: OnErrorCallback): HTMLImageElement {
    const { manager, crossOrigin } = this;
    const address = manager.resolveURL(this.path + url);
    const key = `image:${address}`;
    const [done, failed] = count(manager, address, onLoad, onError);
    const missing = () => {
      Cache.remove(key);
      failed(new Error(`${address} cannot be loaded.`));
    };
    const kept = Cache.get(key) as HTMLImageElement | undefined;
    if (kept?.complete) {
      queueMicrotask(() => done(kept));
      return kept;
    }
    if (kept) {
      kept.addEventListener("load", () => done(kept), { once: true });
      kept.addEventListener("error", missing, { once: true });
      return kept;
    }
    const image = new Image();
    image.onload = () => done(image);
    image.onerror = missing;
    // A picture from another server may only be drawn when it was asked for in this way.
    if (crossOrigin !== undefined && !address.startsWith("data:")) image.crossOrigin = crossOrigin as "anonymous";
    image.fetchPriority = this.priority;
    Cache.add(key, image);
    image.src = address;
    return image;
  }
}

/** Pictures that are unpacked beside the page, which goes on moving meanwhile. They keep the numbers of their file. */
export class ImageBitmapLoader extends Loader<ImageBitmap> {
  readonly isImageBitmapLoader = true;
  options: ImageBitmapOptions = { premultiplyAlpha: "none" };

  setOptions(options: ImageBitmapOptions): this {
    this.options = options;
    return this;
  }

  load(url: string, onLoad?: (image: ImageBitmap) => void, onProgress?: OnProgressCallback, onError?: OnErrorCallback): void {
    const address = this.manager.resolveURL(this.path + url);
    read(address, "blob", this._request(), onProgress)
      .then((blob) => createImageBitmap(blob, { ...this.options, colorSpaceConversion: "none" }))
      .then(...count(this.manager, address, onLoad, onError));
  }
}

/** Any picture that a page can show. The texture is there at once, and empty until the picture has arrived. */
export class TextureLoader extends Loader<Texture<HTMLImageElement>> {
  load(
    url: string,
    onLoad?: (texture: Texture<HTMLImageElement>) => void,
    onProgress?: OnProgressCallback,
    onError?: OnErrorCallback,
  ): Texture<HTMLImageElement> {
    const texture = new Texture<HTMLImageElement>();
    const arrived = (image: HTMLImageElement) => {
      texture.image = image;
      texture.needsUpdate = true;
      onLoad?.(texture);
    };
    this._instruct(new ImageLoader(this.manager)).load(url, arrived, onProgress, onError);
    return texture;
  }
}

/** Six pictures that make a sky, in the order +x, −x, +y, −y, +z, −z. The texture stays empty until all of them are there. */
export class CubeTextureLoader extends Loader<CubeTexture, readonly string[]> {
  load(urls: readonly string[], onLoad?: (texture: CubeTexture) => void, onProgress?: OnProgressCallback, onError?: OnErrorCallback): CubeTexture {
    const texture = new CubeTexture();
    texture.colorSpace = SRGBColorSpace;
    const loader = this._instruct(new ImageLoader(this.manager));
    const sides: HTMLImageElement[] = [];
    let missing = 6;
    urls.forEach((url, side) => {
      const arrived = (image: HTMLImageElement) => {
        sides[side] = image;
        if (--missing) return;
        texture.images = sides;
        texture.needsUpdate = true;
        onLoad?.(texture);
      };
      loader.load(url, arrived, onProgress, onError);
    });
    return texture;
  }
}

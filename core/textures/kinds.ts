import {
  ClampToEdgeWrapping,
  CubeReflectionMapping,
  DepthFormat,
  LinearFilter,
  NearestFilter,
  UnsignedIntType,
  UVMapping,
  type ColorSpace,
  type DepthTexturePixelFormat,
  type MagnificationTextureFilter,
  type Mapping,
  type MinificationTextureFilter,
  type PixelFormat,
  type TextureComparisonFunction,
  type TextureDataType,
  type Wrapping,
} from "../constants.ts";
import { Texture } from "./texture.ts";

export interface DataImage {
  data: ArrayBufferView | null;
  width: number;
  height: number;
}
export interface VolumeImage extends DataImage {
  depth: number;
}

/** A picture made of numbers. */
export class DataTexture extends Texture<DataImage> {
  readonly isDataTexture = true;

  constructor(
    data: ArrayBufferView | null = null,
    width = 1,
    height = 1,
    format?: PixelFormat,
    type?: TextureDataType,
    mapping?: Mapping,
    wrapS?: Wrapping,
    wrapT?: Wrapping,
    magFilter: MagnificationTextureFilter = NearestFilter,
    minFilter: MinificationTextureFilter = NearestFilter,
    anisotropy?: number,
    colorSpace?: ColorSpace,
  ) {
    super({ data, width, height }, mapping, wrapS, wrapT, magFilter, minFilter, format, type, anisotropy, colorSpace);
    this.generateMipmaps = false;
    this.flipY = false;
    this.unpackAlignment = 1;
  }
}

/** A block of numbers, read with three coordinates. */
export class Data3DTexture extends Texture<VolumeImage> {
  readonly isData3DTexture = true;
  wrapR: Wrapping = ClampToEdgeWrapping;

  constructor(data: ArrayBufferView | null = null, width = 1, height = 1, depth = 1) {
    super({ data, width, height, depth }, UVMapping, ClampToEdgeWrapping, ClampToEdgeWrapping, NearestFilter, NearestFilter);
    this.generateMipmaps = false;
    this.flipY = false;
    this.unpackAlignment = 1;
  }

  override copy(from: Data3DTexture): this {
    super.copy(from);
    this.wrapR = from.wrapR;
    return this;
  }
}

/** A stack of pictures of one size, read with a whole number as the third coordinate. */
export class DataArrayTexture extends Texture<VolumeImage> {
  readonly isDataArrayTexture = true;
  wrapR: Wrapping = ClampToEdgeWrapping;
  /** What `addLayerUpdate` has said. */
  readonly layerUpdates = new Set<number>();

  constructor(data: ArrayBufferView | null = null, width = 1, height = 1, depth = 1) {
    super({ data, width, height, depth }, UVMapping, ClampToEdgeWrapping, ClampToEdgeWrapping, NearestFilter, NearestFilter);
    this.generateMipmaps = false;
    this.flipY = false;
    this.unpackAlignment = 1;
  }

  /** Says which layers have changed. The renderer sends all of them anyway. */
  addLayerUpdate(layer: number): void {
    this.layerUpdates.add(layer);
  }
  clearLayerUpdates(): void {
    this.layerUpdates.clear();
  }

  override copy(from: DataArrayTexture): this {
    super.copy(from);
    this.wrapR = from.wrapR;
    return this;
  }
}

/** Whatever has been painted on a canvas. Set `needsUpdate` when it has been painted again. */
export class CanvasTexture extends Texture<HTMLCanvasElement | OffscreenCanvas> {
  readonly isCanvasTexture = true;

  constructor(
    canvas: HTMLCanvasElement | OffscreenCanvas,
    mapping?: Mapping,
    wrapS?: Wrapping,
    wrapT?: Wrapping,
    magFilter?: MagnificationTextureFilter,
    minFilter?: MinificationTextureFilter,
    format?: PixelFormat,
    type?: TextureDataType,
    anisotropy?: number,
  ) {
    super(canvas, mapping, wrapS, wrapT, magFilter, minFilter, format, type, anisotropy);
    this.needsUpdate = true;
  }
}

/** Room for a piece of the finished picture, as large as this: `renderer.copyFramebufferToTexture` fills it. */
export class FramebufferTexture extends Texture<{ width: number; height: number }> {
  readonly isFramebufferTexture = true;

  constructor(width = 1, height = 1) {
    super({ width, height }, UVMapping, ClampToEdgeWrapping, ClampToEdgeWrapping, NearestFilter, NearestFilter);
    this.generateMipmaps = false;
    this.needsUpdate = true;
  }

  override copy(from: FramebufferTexture): this {
    super.copy(from);
    this.image = { ...from.image };
    return this;
  }
}

/**
 * A film on a surface. The page starts and stops it: `video.play()`. Each new picture is sent to the graphics card once, and none while it
 * stands still. It goes on looking for new ones until `dispose`.
 */
export class VideoTexture extends Texture<HTMLVideoElement> {
  readonly isVideoTexture = true;
  /** The second of the film that was sent last, for browsers that do not say when there is a new picture. */
  private shown = -1;
  private waiting = 0;

  constructor(
    video: HTMLVideoElement,
    mapping?: Mapping,
    wrapS?: Wrapping,
    wrapT?: Wrapping,
    magFilter: MagnificationTextureFilter = LinearFilter,
    minFilter: MinificationTextureFilter = LinearFilter,
    format?: PixelFormat,
    type?: TextureDataType,
    anisotropy?: number,
  ) {
    super(video, mapping, wrapS, wrapT, magFilter, minFilter, format, type, anisotropy);
    this.generateMipmaps = false;
    this.update();
    this.wait();
  }

  /** Sends the picture that the film stands at, if that is another one than before. */
  update(): void {
    const { readyState, videoWidth, currentTime } = this.image;
    // Below 2 the browser knows how long the film is, but has no picture of it.
    if (readyState < 2 || !videoWidth || currentTime === this.shown) return;
    this.shown = currentTime;
    this.needsUpdate = true;
  }

  private wait(): void {
    const { image: video } = this;
    if ("requestVideoFrameCallback" in video)
      this.waiting = video.requestVideoFrameCallback(() => {
        this.needsUpdate = true;
        this.wait();
      });
    else
      this.waiting = requestAnimationFrame(() => {
        this.update();
        this.wait();
      });
  }
  private rest(): void {
    if ("requestVideoFrameCallback" in this.image) this.image.cancelVideoFrameCallback(this.waiting);
    else cancelAnimationFrame(this.waiting);
  }

  /** The same film. Both play what the page plays. */
  override clone(): this {
    return new (this.constructor as new (video: HTMLVideoElement) => this)(this.image).copy(this);
  }

  override copy(from: VideoTexture): this {
    this.rest();
    super.copy(from);
    // `copy` says that there is a new picture, and there may be none so far.
    this.version = 0;
    this.shown = -1;
    this.update();
    this.wait();
    return this;
  }

  override dispose(): void {
    this.rest();
    super.dispose();
  }
}

/** Six pictures that make a sky, in the order +x, −x, +y, −y, +z, −z. */
export class CubeTexture extends Texture<(TexImageSource | DataImage)[]> {
  readonly isCubeTexture = true;

  constructor(
    images: (TexImageSource | DataImage)[] = [],
    mapping: Mapping = CubeReflectionMapping,
    wrapS?: Wrapping,
    wrapT?: Wrapping,
    magFilter?: MagnificationTextureFilter,
    minFilter?: MinificationTextureFilter,
    format?: PixelFormat,
    type?: TextureDataType,
    anisotropy?: number,
    colorSpace?: ColorSpace,
  ) {
    super(images, mapping, wrapS, wrapT, magFilter, minFilter, format, type, anisotropy, colorSpace);
    this.flipY = false;
  }

  get images(): (TexImageSource | DataImage)[] {
    return this.image;
  }
  set images(images: (TexImageSource | DataImage)[]) {
    this.image = images;
  }
}

/** How far away everything is, as the card wrote it down while drawing. Give it to a render target as `depthTexture`. */
export class DepthTexture extends Texture<{ width: number; height: number }> {
  readonly isDepthTexture = true;
  /** With a comparison a shader reads it through `sampler2DShadow`; without one it gets the bare depth. */
  compareFunction: TextureComparisonFunction | null = null;

  constructor(
    width = 1,
    height = 1,
    type: TextureDataType = UnsignedIntType,
    mapping?: Mapping,
    wrapS?: Wrapping,
    wrapT?: Wrapping,
    magFilter: MagnificationTextureFilter = NearestFilter,
    minFilter: MinificationTextureFilter = NearestFilter,
    anisotropy?: number,
    format: DepthTexturePixelFormat = DepthFormat,
  ) {
    super({ width, height }, mapping, wrapS, wrapT, magFilter, minFilter, format, type, anisotropy);
    this.flipY = false;
    this.generateMipmaps = false;
  }

  override copy(from: DepthTexture): this {
    super.copy(from);
    this.image = { ...from.image };
    this.compareFunction = from.compareFunction;
    return this;
  }
}

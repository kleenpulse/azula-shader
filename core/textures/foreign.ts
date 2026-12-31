import {
  CubeReflectionMapping,
  DepthFormat,
  NearestFilter,
  UnsignedIntType,
  type DepthTexturePixelFormat,
  type MagnificationTextureFilter,
  type Mapping,
  type MinificationTextureFilter,
  type PixelFormat,
  type TextureDataType,
  type Wrapping,
} from "../constants.ts";
import { DepthTexture, VideoTexture } from "./kinds.ts";
import { Texture } from "./texture.ts";

/** Stands in for a video where there is none, and never has a new picture. */
const NOTHING = { requestVideoFrameCallback: () => 0, cancelVideoFrameCallback: () => {} } as unknown as HTMLVideoElement;

/** A film whose pictures you take out yourself, with a `VideoDecoder` for example. Hand each of them over with `setFrame`, and close it when it was drawn. */
export class VideoFrameTexture extends VideoTexture {
  readonly isVideoFrameTexture = true;

  constructor(
    mapping?: Mapping,
    wrapS?: Wrapping,
    wrapT?: Wrapping,
    magFilter?: MagnificationTextureFilter,
    minFilter?: MinificationTextureFilter,
    format?: PixelFormat,
    type?: TextureDataType,
    anisotropy?: number,
  ) {
    super(NOTHING, mapping, wrapS, wrapT, magFilter, minFilter, format, type, anisotropy);
    (this as Texture).image = null;
  }

  setFrame(frame: VideoFrame): void {
    (this as Texture).image = frame;
    this.needsUpdate = true;
  }

  // There is no film to look after.
  override update(): void {}
  override clone(): this {
    return new (this.constructor as new () => this)().copy(this);
  }
  override copy(source: VideoFrameTexture): this {
    return Texture.prototype.copy.call(this, source) as this;
  }
  override dispose(): void {
    Texture.prototype.dispose.call(this);
  }
}

/** A picture that somebody else has made on the same graphics card. It keeps hold of it, but the renderer does not draw with it yet. */
export class ExternalTexture extends Texture {
  readonly isExternalTexture = true;
  sourceTexture: WebGLTexture | null;

  constructor(sourceTexture: WebGLTexture | null = null) {
    super();
    this.sourceTexture = sourceTexture;
  }

  override copy(source: ExternalTexture): this {
    super.copy(source);
    this.sourceTexture = source.sourceTexture;
    return this;
  }
}

/** A canvas that can paint what is in it. Browsers are only beginning to have these. */
interface Painting extends ParentNode {
  requestPaint(): void;
  onpaint: (() => void) | null;
}

/**
 * A piece of a page as a picture. It has to lie in a canvas that paints what is in it, and is sent anew whenever that has painted. The
 * renderer does not draw with it yet.
 */
export class HTMLTexture extends Texture<HTMLElement> {
  readonly isHTMLTexture = true;

  constructor(
    element?: HTMLElement,
    mapping?: Mapping,
    wrapS?: Wrapping,
    wrapT?: Wrapping,
    magFilter?: MagnificationTextureFilter,
    minFilter?: MinificationTextureFilter,
    format?: PixelFormat,
    type?: TextureDataType,
    anisotropy?: number,
  ) {
    super(element, mapping, wrapS, wrapT, magFilter, minFilter, format, type, anisotropy);
    this.generateMipmaps = false;
    this.needsUpdate = true;
    const canvas = this.canvas;
    if (!canvas) return;
    canvas.onpaint = () => {
      this.needsUpdate = true;
    };
    canvas.requestPaint();
  }

  private get canvas(): Painting | null {
    const parent = (this.image as HTMLElement | null)?.parentNode;
    return parent && "requestPaint" in parent ? (parent as Painting) : null;
  }

  override dispose(): void {
    if (this.canvas) this.canvas.onpaint = null;
    super.dispose();
  }
}

/** How far away everything is in all six directions, for the shadows of a lamp that shines everywhere. The renderer does not draw with it yet. */
export class CubeDepthTexture extends DepthTexture {
  readonly isCubeDepthTexture = true;
  readonly isCubeTexture = true;

  constructor(
    size = 1,
    type: TextureDataType = UnsignedIntType,
    mapping: Mapping = CubeReflectionMapping,
    wrapS?: Wrapping,
    wrapT?: Wrapping,
    magFilter: MagnificationTextureFilter = NearestFilter,
    minFilter: MinificationTextureFilter = NearestFilter,
    anisotropy?: number,
    format: DepthTexturePixelFormat = DepthFormat,
  ) {
    super(size, size, type, mapping, wrapS, wrapT, magFilter, minFilter, anisotropy, format);
    this.images = Array.from({ length: 6 }, () => ({ width: size, height: size, depth: 1 }));
  }

  /** The six sides, in the order of a `CubeTexture`. */
  get images(): { width: number; height: number; depth: number }[] {
    return (this as Texture).image;
  }
  set images(images: { width: number; height: number; depth: number }[]) {
    (this as Texture).image = images;
  }

  override copy(source: CubeDepthTexture): this {
    super.copy(source);
    this.images = source.images.map((side) => ({ ...side }));
    return this;
  }
}

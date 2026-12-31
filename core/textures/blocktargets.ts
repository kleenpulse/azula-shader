import { DataArrayTexture, Data3DTexture } from "./kinds.ts";
import { RenderTarget, WebGLRenderTarget, type RenderTargetOptions } from "./rendertarget.ts";

/** The same as `WebGL3DRenderTarget`, by the name it has where a renderer is not made of WebGL. */
export class RenderTarget3D extends RenderTarget<Data3DTexture> {
  readonly isRenderTarget3D = true;

  constructor(width = 1, height = 1, depth = 1, options: RenderTargetOptions = {}) {
    super(width, height, options);
    this.depth = depth;
    for (const texture of this.textures) texture.image.depth = depth;
  }

  protected override blank(): Data3DTexture {
    return new Data3DTexture(null, this.width, this.height);
  }
  protected override fit(texture: Data3DTexture): void {
    super.fit(texture);
    texture.image.depth = this.depth;
  }
}

/** A stack of pictures to draw into, one at a time. The renderer cannot make room for one yet: use a `WebGL3DRenderTarget` meanwhile. */
export class WebGLArrayRenderTarget extends WebGLRenderTarget<DataArrayTexture> {
  readonly isWebGLArrayRenderTarget = true;

  constructor(width = 1, height = 1, depth = 1, options: RenderTargetOptions = {}) {
    super(width, height, options);
    this.depth = depth;
    for (const texture of this.textures) {
      texture.image.depth = depth;
      if (options.wrapR !== undefined) texture.wrapR = options.wrapR;
    }
  }

  protected override blank(): DataArrayTexture {
    return new DataArrayTexture(null, this.width, this.height);
  }
  protected override fit(texture: DataArrayTexture): void {
    super.fit(texture);
    texture.image.depth = this.depth;
  }
}

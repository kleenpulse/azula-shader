import {
  EquirectangularReflectionMapping,
  LinearFilter,
  type ColorSpace,
  type MagnificationTextureFilter,
  type Mapping,
  type MinificationTextureFilter,
  type PixelFormat,
  type TextureDataType,
  type Wrapping,
} from "../constants.ts";
import { EventDispatcher } from "../events.ts";
import type { WebGLRenderer } from "../gl/renderer.ts";
import { Vector4 } from "../math/vector4.ts";
import { CubeCamera } from "../objects/cubecamera.ts";
import { Scene } from "../objects/scene.ts";
import { CubeTexture, Data3DTexture, type DepthTexture } from "./kinds.ts";
import { Texture } from "./texture.ts";

export interface RenderTargetOptions {
  mapping?: Mapping;
  wrapS?: Wrapping;
  wrapT?: Wrapping;
  wrapR?: Wrapping;
  magFilter?: MagnificationTextureFilter;
  minFilter?: MinificationTextureFilter;
  format?: PixelFormat;
  internalFormat?: string | null;
  type?: TextureDataType;
  anisotropy?: number;
  colorSpace?: ColorSpace;
  generateMipmaps?: boolean;
  /** Whether nearer things hide farther ones while drawing into it (yes, if nothing is said). */
  depthBuffer?: boolean;
  stencilBuffer?: boolean;
  /** Keeps the depth as a picture that a shader can read. */
  depthTexture?: DepthTexture | null;
  /** Samples to a pixel, for smooth edges. 0 is none. */
  samples?: number;
  /** How many pictures a shader fills at once. They are in `textures`. */
  count?: number;
}

/** Something to draw into instead of the screen. The picture is in `texture` once it has been drawn. */
export class RenderTarget<TTexture extends Texture = Texture> extends EventDispatcher {
  readonly isRenderTarget = true;
  width: number;
  height: number;
  depth = 1;
  readonly viewport: Vector4;
  readonly scissor: Vector4;
  scissorTest = false;
  textures: TTexture[] = [];
  depthBuffer: boolean;
  stencilBuffer: boolean;
  samples: number;
  private depthPicture: DepthTexture | null = null;

  constructor(width = 1, height = 1, options: RenderTargetOptions = {}) {
    super();
    this.width = width;
    this.height = height;
    this.viewport = new Vector4(0, 0, width, height);
    this.scissor = new Vector4(0, 0, width, height);
    this.depthBuffer = options.depthBuffer ?? true;
    this.stencilBuffer = options.stencilBuffer ?? false;
    this.samples = options.samples ?? 0;
    this.depthTexture = options.depthTexture ?? null;
    for (let i = 0; i < (options.count ?? 1); i++) this.textures.push(this.own(this.blank(), options));
  }

  /** The picture this kind of target draws into, still without settings. */
  protected blank(): TTexture {
    return new Texture({ width: this.width, height: this.height }) as unknown as TTexture;
  }

  protected own(texture: TTexture, o: RenderTargetOptions): TTexture {
    texture.minFilter = o.minFilter ?? LinearFilter;
    texture.generateMipmaps = o.generateMipmaps ?? false;
    texture.flipY = false;
    texture.internalFormat = o.internalFormat ?? null;
    if (o.mapping !== undefined) texture.mapping = o.mapping;
    if (o.wrapS !== undefined) texture.wrapS = o.wrapS;
    if (o.wrapT !== undefined) texture.wrapT = o.wrapT;
    if (o.wrapR !== undefined && texture instanceof Data3DTexture) texture.wrapR = o.wrapR;
    if (o.magFilter !== undefined) texture.magFilter = o.magFilter;
    if (o.format !== undefined) texture.format = o.format;
    if (o.type !== undefined) texture.type = o.type;
    if (o.anisotropy !== undefined) texture.anisotropy = o.anisotropy;
    if (o.colorSpace !== undefined) texture.colorSpace = o.colorSpace;
    texture.isRenderTargetTexture = true;
    texture.renderTarget = this as unknown as RenderTarget;
    return texture;
  }

  get texture(): TTexture {
    return this.textures[0]!;
  }
  set texture(texture: TTexture) {
    this.textures[0] = texture;
  }

  get depthTexture(): DepthTexture | null {
    return this.depthPicture;
  }
  set depthTexture(texture: DepthTexture | null) {
    const self = this as unknown as RenderTarget;
    if (this.depthPicture?.renderTarget === self) this.depthPicture.renderTarget = null;
    if (texture && !texture.renderTarget) texture.renderTarget = self;
    this.depthPicture = texture;
  }

  /** A new size throws away what has been drawn. */
  setSize(width: number, height: number, depth = this.depth): void {
    if (this.width !== width || this.height !== height || this.depth !== depth) {
      this.width = width;
      this.height = height;
      this.depth = depth;
      for (const texture of this.textures) this.fit(texture);
      this.dispose();
    }
    this.viewport.set(0, 0, width, height);
    this.scissor.set(0, 0, width, height);
  }

  protected fit(texture: TTexture): void {
    texture.image.width = this.width;
    texture.image.height = this.height;
  }

  /** Another one with the same settings and pictures of its own. Nothing is drawn in them yet. */
  clone(): this {
    return new (this.constructor as new () => this)().copy(this);
  }
  /** What has been drawn is thrown away. A depth picture that the other one was only lent is shared, not copied. */
  copy(source: RenderTarget<TTexture>): this {
    this.dispose();
    this.width = source.width;
    this.height = source.height;
    this.depth = source.depth;
    this.viewport.copy(source.viewport);
    this.scissor.copy(source.scissor);
    this.scissorTest = source.scissorTest;
    this.depthBuffer = source.depthBuffer;
    this.stencilBuffer = source.stencilBuffer;
    this.samples = source.samples;
    this.textures = source.textures.map((theirs) => {
      const texture = theirs.clone();
      // It says how large the picture is, and that is for each target to change.
      texture.image = Array.isArray(theirs.image) ? theirs.image.map((side) => ({ ...side })) : { ...theirs.image };
      texture.isRenderTargetTexture = true;
      texture.renderTarget = this as unknown as RenderTarget;
      return texture;
    });
    const depth = source.depthTexture;
    this.depthTexture = depth?.renderTarget === (source as unknown as RenderTarget) ? depth.clone() : depth;
    return this;
  }

  dispose(): void {
    this.dispatchEvent({ type: "dispose" });
  }
}

export class WebGLRenderTarget<TTexture extends Texture = Texture> extends RenderTarget<TTexture> {
  readonly isWebGLRenderTarget = true;
}

/** A block to draw into, one slice at a time: `renderer.setRenderTarget(target, slice)`. */
export class WebGL3DRenderTarget extends WebGLRenderTarget<Data3DTexture> {
  readonly isWebGL3DRenderTarget = true;

  constructor(width = 1, height = 1, depth = 1, options: RenderTargetOptions = {}) {
    super(width, height, options);
    this.depth = depth;
    this.texture.image.depth = depth;
  }

  protected override blank(): Data3DTexture {
    return new Data3DTexture(null, this.width, this.height, this.depth ?? 1);
  }

  protected override fit(texture: Data3DTexture): void {
    super.fit(texture);
    texture.image.depth = this.depth;
  }
}

/** Six sides of a sky to draw into: `renderer.setRenderTarget(target, side)`, and a smaller copy with a third number. */
export class WebGLCubeRenderTarget extends WebGLRenderTarget<CubeTexture> {
  readonly isWebGLCubeRenderTarget = true;

  constructor(size = 1, options: RenderTargetOptions = {}) {
    super(size, size, options);
  }

  protected override blank(): CubeTexture {
    const side = { data: null, width: this.width, height: this.height };
    return new CubeTexture([side, side, side, side, side, side]);
  }

  protected override fit(texture: CubeTexture): void {
    const side = { data: null, width: this.width, height: this.height };
    texture.images = [side, side, side, side, side, side];
  }

  /** Draws a round picture of a whole surrounding, as `HDRLoader` brings one, onto the six sides. */
  fromEquirectangularTexture(renderer: WebGLRenderer, picture: Texture): this {
    const { type, colorSpace, generateMipmaps, minFilter, magFilter, mapping } = picture;
    Object.assign(this.texture, { type, colorSpace, generateMipmaps, minFilter, magFilter });
    const scene = new Scene();
    picture.mapping = EquirectangularReflectionMapping;
    scene.background = picture;
    new CubeCamera(1, 10, this).update(renderer, scene);
    picture.mapping = mapping;
    return this;
  }

  /** Empties all six sides. The renderer draws where it did before afterwards. */
  clear(renderer: WebGLRenderer, color = true, depth = true, stencil = true): void {
    const before = [renderer.getRenderTarget(), renderer.getActiveCubeFace(), renderer.getActiveMipmapLevel()] as const;
    for (let side = 0; side < 6; side++) {
      renderer.setRenderTarget(this, side);
      renderer.clear(color, depth, stencil);
    }
    renderer.setRenderTarget(...before);
  }
}

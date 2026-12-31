import {
  ClampToEdgeWrapping,
  LinearFilter,
  LinearMipmapLinearFilter,
  MirroredRepeatWrapping,
  NoColorSpace,
  RepeatWrapping,
  RGBAFormat,
  UnsignedByteType,
  UVMapping,
  type ColorSpace,
  type MagnificationTextureFilter,
  type Mapping,
  type MinificationTextureFilter,
  type PixelFormat,
  type TextureDataType,
  type Wrapping,
} from "../constants.ts";
import { EventDispatcher } from "../events.ts";
import { rumours } from "../materials/settings.ts";
import { generateUUID } from "../math/mathutils.ts";
import { Matrix3 } from "../math/matrix3.ts";
import { Vector2 } from "../math/vector2.ts";
import { Vector3 } from "../math/vector3.ts";
import type { Meta, Plain } from "../stock.ts";
import { warn } from "../tell.ts";
import { writeTexture } from "./json.ts";
import type { RenderTarget } from "./rendertarget.ts";
import { follow, sourceOf, type TextureSource } from "./source.ts";

const size = new Vector3();

let count = 0;

/** A smaller copy of a picture, made by hand. */
export interface MipLevel {
  data?: ArrayBufferView | null;
  width: number;
  height: number;
}

/** What can be handed to a `Texture` as its picture. `null` until it has arrived. */
// biome-ignore lint/suspicious/noExplicitAny: a picture can be any of a dozen unrelated things
export type TextureImage = any;

/**
 * A picture for the graphics card. Setting `needsUpdate = true` sends it there before the next drawing that uses it;
 * without that a texture reads as empty, however complete its picture is.
 */
export class Texture<TImage = TextureImage> extends EventDispatcher {
  /** What a texture has if nobody says anything else. A 16 for the last one makes all of them sharper where they are seen from the side. */
  static DEFAULT_IMAGE: TextureImage = null;
  static DEFAULT_MAPPING: Mapping = UVMapping;
  static DEFAULT_ANISOTROPY = 1;

  readonly isTexture = true;
  readonly id = count++;
  name = "";
  image: TImage;
  /** Smaller copies made by hand, the full size first. Left empty, the graphics card makes them (`generateMipmaps`). */
  mipmaps: (MipLevel | TexImageSource)[] = [];
  mapping: Mapping;
  /** Which set of texture coordinates a material reads it with: 0 is `uv`, 1 is `uv1`, and so on. */
  declare channel: number;
  _channel = 0;
  /** Some renderer has to hear when that changes. */
  _minded = false;
  wrapS: Wrapping;
  wrapT: Wrapping;
  magFilter: MagnificationTextureFilter;
  minFilter: MinificationTextureFilter;
  anisotropy: number;
  format: PixelFormat;
  /** A WebGL2 format by its name, such as "R11F_G11F_B10F", where the choice made from `format` and `type` is not the wanted one. */
  internalFormat: string | null = null;
  type: TextureDataType;
  /** Whether whole numbers of 16 bits stand for fractions from 0 to 1, or from -1 to 1. */
  normalized = false;
  colorSpace: ColorSpace;
  readonly offset = new Vector2(0, 0);
  readonly repeat = new Vector2(1, 1);
  readonly center = new Vector2(0, 0);
  rotation = 0;
  matrixAutoUpdate = true;
  readonly matrix = new Matrix3();
  generateMipmaps = true;
  /** Whether the smaller copies are made again whenever something was drawn into it. Only kept: the renderer always does so for now. */
  mipmapsAutoUpdate = true;
  premultiplyAlpha = false;
  flipY = true;
  unpackAlignment: 1 | 2 | 4 | 8 = 4;
  userData: Record<string, unknown> = {};
  version = 0;
  /** Goes up with `needsPMREMUpdate`. */
  pmremVersion = 0;
  /** What `addUpdateRange` has said. */
  updateRanges: { start: number; count: number }[] = [];
  /** At which version that began. */
  private rangesOf = 0;
  onUpdate: ((texture: Texture) => void) | null = null;
  /** The target that draws into it, if there is one. */
  renderTarget: RenderTarget | null = null;
  isRenderTargetTexture = false;
  /** Made by `PMREMGenerator`: a round-the-world picture, blurrier with every smaller copy. */
  isPMREMTexture = false;
  private ownUuid: string | undefined = undefined;

  constructor(
    image: TImage = Texture.DEFAULT_IMAGE,
    mapping: Mapping = Texture.DEFAULT_MAPPING,
    wrapS: Wrapping = ClampToEdgeWrapping,
    wrapT: Wrapping = ClampToEdgeWrapping,
    magFilter: MagnificationTextureFilter = LinearFilter,
    minFilter: MinificationTextureFilter = LinearMipmapLinearFilter,
    format: PixelFormat = RGBAFormat,
    type: TextureDataType = UnsignedByteType,
    anisotropy = Texture.DEFAULT_ANISOTROPY,
    colorSpace: ColorSpace = NoColorSpace,
  ) {
    super();
    this.image = image;
    this.mapping = mapping;
    this.wrapS = wrapS;
    this.wrapT = wrapT;
    this.magFilter = magFilter;
    this.minFilter = minFilter;
    this.format = format;
    this.type = type;
    this.anisotropy = anisotropy;
    this.colorSpace = colorSpace;
  }

  set needsUpdate(yes: boolean) {
    if (yes) this.version++;
  }
  /** Has what rough surfaces mirror of it made again. That is for a picture that is drawn into. For any other one `needsUpdate` does so. */
  set needsPMREMUpdate(yes: boolean) {
    if (!yes) return;
    this.pmremVersion++;
    if (this.isRenderTargetTexture) this.version++;
  }

  /** Says which of its numbers have changed. The renderer sends the whole picture anyway, so only what was said since the last time is kept. */
  addUpdateRange(start: number, count: number): void {
    if (this.rangesOf !== this.version) this.clearUpdateRanges();
    this.rangesOf = this.version;
    this.updateRanges.push({ start, count });
  }
  clearUpdateRanges(): void {
    this.updateRanges.length = 0;
  }

  /** The picture by itself. Textures that show the same one have the same source. */
  get source(): TextureSource<TImage> {
    return sourceOf(this);
  }
  set source(source: TextureSource<TImage>) {
    follow(this, source);
  }

  /** A name that nothing else has, made when it is asked for the first time. */
  get uuid(): string {
    return (this.ownUuid ??= generateUUID());
  }
  set uuid(uuid: string) {
    this.ownUuid = uuid;
  }

  /** How large the picture is, in points. 0 as long as nobody knows. */
  get width(): number {
    return this.source.getSize(size).x;
  }
  get height(): number {
    return this.source.getSize(size).y;
  }
  get depth(): number {
    return this.source.getSize(size).z;
  }

  updateMatrix(): void {
    this.matrix.setUvTransform(this.offset.x, this.offset.y, this.repeat.x, this.repeat.y, this.rotation, this.center.x, this.center.y);
  }

  /** Takes over a list of settings. */
  setValues(values: Partial<this>): void {
    const mine = this as unknown as Plain;
    for (const [name, value] of Object.entries(values as Plain)) {
      if (value === undefined || !(name in this)) warn(value === undefined ? `a texture was given nothing for "${name}".` : `a texture has no "${name}".`);
      else if (mine[name]?.copy && value?.copy) mine[name].copy(value);
      else mine[name] = value;
    }
  }

  /** Turns the coordinates of a point into the place in the picture that is seen there. */
  transformUv(uv: Vector2): Vector2 {
    if (this.mapping !== UVMapping) return uv;
    uv.applyMatrix3(this.matrix);
    uv.set(within(uv.x, this.wrapS), within(uv.y, this.wrapT));
    if (this.flipY) uv.y = 1 - uv.y;
    return uv;
  }

  /** The same picture with settings of its own. The picture itself is shared, on the graphics card too where the settings allow it. */
  clone(): this {
    return new (this.constructor as new () => this)().copy(this);
  }

  copy(from: Texture): this {
    this.name = from.name;
    this.image = from.image as TImage;
    this.mipmaps = [...from.mipmaps];
    this.mapping = from.mapping;
    this.channel = from.channel;
    this.wrapS = from.wrapS;
    this.wrapT = from.wrapT;
    this.magFilter = from.magFilter;
    this.minFilter = from.minFilter;
    this.anisotropy = from.anisotropy;
    this.format = from.format;
    this.internalFormat = from.internalFormat;
    this.type = from.type;
    this.normalized = from.normalized;
    this.colorSpace = from.colorSpace;
    this.offset.copy(from.offset);
    this.repeat.copy(from.repeat);
    this.center.copy(from.center);
    this.rotation = from.rotation;
    this.matrixAutoUpdate = from.matrixAutoUpdate;
    this.matrix.copy(from.matrix);
    this.generateMipmaps = from.generateMipmaps;
    this.mipmapsAutoUpdate = from.mipmapsAutoUpdate;
    this.premultiplyAlpha = from.premultiplyAlpha;
    this.flipY = from.flipY;
    this.unpackAlignment = from.unpackAlignment;
    this.userData = structuredClone(from.userData);
    this.needsUpdate = true;
    return this;
  }

  /** As plain data, for a file. Written by itself, it only says what its picture is called. In a scene the picture goes into the stock. */
  toJSON(meta?: Meta): Plain {
    return writeTexture(this, meta);
  }

  dispose(): void {
    this.dispatchEvent({ type: "dispose" });
  }
}

/** Where between 0 and 1 something is found that lies beyond the edge of a picture. */
function within(at: number, wrapping: Wrapping): number {
  if (wrapping === RepeatWrapping) return at >= 0 && at <= 1 ? at : at - Math.floor(at);
  if (wrapping !== MirroredRepeatWrapping) return Math.min(Math.max(at, 0), 1);
  // To the far edge and back again. Three.js jumps to the wrong edge at 3, at 5 and so on.
  const way = Math.abs(at) % 2;
  return way > 1 ? 2 - way : way;
}

// Written down here and not in the class, because there it could not take the place of a plain field.
Object.defineProperty(Texture.prototype, "channel", {
  enumerable: true,
  get(this: Texture) {
    return this._channel;
  },
  set(this: Texture, channel: number) {
    if (channel === this._channel) return;
    this._channel = channel;
    if (this._minded) rumours.turn++;
  },
});

/** Asks a picture to say when it is to be read with other coordinates. False if it cannot, because it has a field of its own for that. */
export function mind(picture: Texture): boolean {
  if (picture._minded === undefined || Object.hasOwn(picture, "channel")) return false;
  picture._minded = true;
  return true;
}

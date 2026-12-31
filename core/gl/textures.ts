import { DepthStencilFormat, FloatType, LinearFilter, LinearMipmapLinearFilter, NearestFilter, NearestMipmapLinearFilter } from "../constants.ts";
import type { Happening } from "../events.ts";
import { NAME } from "../name.ts";
import type { CompressedTexture } from "../textures/compressed.ts";
import type { CubeTexture, Data3DTexture, DataArrayTexture, DataImage, DataTexture, DepthTexture } from "../textures/kinds.ts";
import type { MipLevel, Texture } from "../textures/texture.ts";
import { isPacked, packedLayout, packedSides, sendPacked } from "./compressed.ts";
import { depthLayout, filter, pixelLayout, wrapping } from "./formats.ts";
import type { State } from "./state.ts";

type GL = WebGL2RenderingContext;

/** What a texture takes up on the card. When any of it changes, another one is needed. */
interface Room {
  kind: number;
  internal: number;
  width: number;
  height: number;
  depth: number;
  levels: number;
}
interface Held extends Room {
  gl: WebGLTexture;
  version: number;
  /** Set where several textures look at one picture. */
  shared?: { users: number; among: Map<string, Held>; key: string };
}

/** What a sampler in a shader can be, by the number WebGL gives it: the kind of texture, and what it expects to find in it. */
const SAMPLERS: Record<number, [kind: number, holds: "real" | "depth" | "int" | "uint"]> = {
  0x8b5e: [0x0de1, "real"],
  0x8b5f: [0x806f, "real"],
  0x8b60: [0x8513, "real"],
  0x8b62: [0x0de1, "depth"],
  0x8dc1: [0x8c1a, "real"],
  0x8dc4: [0x8c1a, "depth"],
  0x8dc5: [0x8513, "depth"],
  0x8dca: [0x0de1, "int"],
  0x8dcb: [0x806f, "int"],
  0x8dcc: [0x8513, "int"],
  0x8dcf: [0x8c1a, "int"],
  0x8dd2: [0x0de1, "uint"],
  0x8dd3: [0x806f, "uint"],
  0x8dd4: [0x8513, "uint"],
  0x8dd7: [0x8c1a, "uint"],
};
export const isSampler = (type: number): boolean => type in SAMPLERS;

const is = (texture: Texture, flag: string): boolean => (texture as unknown as Record<string, unknown>)[flag] === true;

/** Whatever a picture is, its size goes by one of these names. */
type Sized = Record<"width" | "height", number> & Partial<Record<`${"natural" | "video" | "display"}${"Width" | "Height"}`, number>>;
const sizeOf = (image: Sized) => ({
  width: image.naturalWidth || image.videoWidth || image.displayWidth || image.width,
  height: image.naturalHeight || image.videoHeight || image.displayHeight || image.height,
});

type Picture = TexImageSource | DataImage;
/** One side of a cube may be a texture itself. Then it is its picture that counts. */
const bare = (side: unknown): Picture => ((side as DataTexture | undefined)?.isDataTexture ? (side as DataTexture).image : (side as Picture));

/** How many times a picture can be halved, itself included. */
const chain = (width: number, height: number): number => Math.floor(Math.log2(Math.max(width, height))) + 1;

/** Brings pictures to the graphics card and keeps count of them. */
export class Textures {
  private readonly held = new WeakMap<Texture, Held>();
  private readonly pictures = new WeakMap<ImageBitmap, Map<string, Held>>();
  private readonly empty = new Map<number, WebGLTexture>();
  private readonly smoothFloats: boolean;
  private readonly anisotropy: EXT_texture_filter_anisotropic | null;
  private readonly largest: number;
  readonly maxAnisotropy: number;

  constructor(
    private readonly gl: GL,
    private readonly state: State,
    private readonly memory: { textures: number },
  ) {
    this.smoothFloats = gl.getExtension("OES_texture_float_linear") !== null;
    this.anisotropy = gl.getExtension("EXT_texture_filter_anisotropic");
    this.maxAnisotropy = this.anisotropy ? gl.getParameter(this.anisotropy.MAX_TEXTURE_MAX_ANISOTROPY_EXT) : 1;
    this.largest = gl.getParameter(gl.MAX_TEXTURE_SIZE);
  }

  /** Puts a texture where a sampler finds it. Until a picture has arrived, everything read from it is 0. */
  read(texture: Texture | null | undefined, unit: number, sampler: number): void {
    const [kind] = SAMPLERS[sampler]!;
    const held = texture ? this.ready(texture) : undefined;
    this.state.texture(unit, kind, held?.kind === kind ? held.gl : this.nothing(sampler));
  }

  /** Sends the picture to the card if that has not been done since it last changed. */
  ready(texture: Texture): Held | undefined {
    const held = this.held.get(texture);
    if (texture.version === 0 || held?.version === texture.version || texture.isRenderTargetTexture || is(texture, "isDepthTexture")) return held;
    return this.upload(texture, held);
  }

  private nothing(sampler: number): WebGLTexture {
    let texture = this.empty.get(sampler);
    if (texture) return texture;
    const { gl, state } = this;
    const [kind, holds] = SAMPLERS[sampler]!;
    texture = gl.createTexture()!;
    state.handle(kind, texture);
    const internal = { real: gl.RGBA8, depth: gl.DEPTH_COMPONENT24, int: gl.RGBA8I, uint: gl.RGBA8UI }[holds];
    if (kind === gl.TEXTURE_3D || kind === gl.TEXTURE_2D_ARRAY) gl.texStorage3D(kind, 1, internal, 1, 1, 1);
    else gl.texStorage2D(kind, 1, internal, 1, 1);
    gl.texParameteri(kind, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(kind, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    if (holds === "depth") gl.texParameteri(kind, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE);
    this.empty.set(sampler, texture);
    return texture;
  }

  private mips(texture: Texture): boolean {
    return texture.generateMipmaps && (texture.type !== FloatType || (this.smoothFloats && this.gl.getExtension("EXT_color_buffer_float") !== null));
  }

  /** Makes room for a picture. If it has the room already, that is kept. */
  private room(texture: Texture, held: Held | undefined, room: Room): Held {
    const { kind, internal, width, height, depth, levels } = room;
    if (
      held &&
      !held.shared &&
      held.kind === kind &&
      held.internal === internal &&
      held.width === width &&
      held.height === height &&
      held.depth === depth &&
      held.levels === levels
    )
      return held;
    const { gl } = this;
    if (held) this.release(texture);
    else texture.addEventListener("dispose", this.forget);
    const fresh: Held = { ...room, gl: gl.createTexture()!, version: 0 };
    this.memory.textures++;
    this.held.set(texture, fresh);
    this.state.handle(kind, fresh.gl);
    if (kind === gl.TEXTURE_3D || kind === gl.TEXTURE_2D_ARRAY) gl.texStorage3D(kind, levels, internal, width, height, depth);
    // The one format without a size of its own, for which room has to be made in the old way.
    else if (internal === gl.ALPHA)
      for (let k = 0; k < levels; k++) gl.texImage2D(kind, k, internal, Math.max(1, width >> k), Math.max(1, height >> k), 0, internal, gl.UNSIGNED_BYTE, null);
    else gl.texStorage2D(kind, levels, internal, width, height);
    return fresh;
  }

  private parameters(texture: Texture, kind: number): void {
    const { gl, anisotropy } = this;
    let { magFilter, minFilter } = texture;
    if (texture.type === FloatType && !this.smoothFloats && !is(texture, "isDepthTexture")) {
      magFilter = NearestFilter;
      minFilter = NearestFilter;
    }
    gl.texParameteri(kind, gl.TEXTURE_WRAP_S, wrapping(texture.wrapS));
    gl.texParameteri(kind, gl.TEXTURE_WRAP_T, wrapping(texture.wrapT));
    if (kind === gl.TEXTURE_3D || kind === gl.TEXTURE_2D_ARRAY)
      gl.texParameteri(kind, gl.TEXTURE_WRAP_R, wrapping((texture as Data3DTexture | DataArrayTexture).wrapR));
    gl.texParameteri(kind, gl.TEXTURE_MAG_FILTER, filter(magFilter));
    gl.texParameteri(kind, gl.TEXTURE_MIN_FILTER, filter(minFilter));
    // Reading along a slant only makes sense where smaller copies are blended.
    if (anisotropy && magFilter !== NearestFilter && (minFilter === NearestMipmapLinearFilter || minFilter === LinearMipmapLinearFilter))
      gl.texParameterf(kind, anisotropy.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(texture.anisotropy, this.maxAnisotropy));
  }

  private upload(texture: Texture, held: Held | undefined): Held | undefined {
    const { gl, state } = this;
    if (isPacked(texture)) return this.packed(texture, held);
    const cube = is(texture, "isCubeTexture");
    const deep = is(texture, "isData3DTexture") || is(texture, "isDataArrayTexture");
    const kind = cube ? gl.TEXTURE_CUBE_MAP : is(texture, "isData3DTexture") ? gl.TEXTURE_3D : deep ? gl.TEXTURE_2D_ARRAY : gl.TEXTURE_2D;
    const sides = cube ? (texture as CubeTexture).images.map(bare) : [texture.image as Picture];
    if (cube && sides.length !== 6) return held;
    if (sides.some((side) => !side || (side as HTMLImageElement).complete === false)) return held;

    const layout = pixelLayout(gl, texture);
    const bitmap = !cube && typeof ImageBitmap !== "undefined" && texture.image instanceof ImageBitmap;
    if (bitmap && !texture.mipmaps.length) {
      // A decoded picture never changes, so everybody who wants it in the same way can look at the same copy.
      const key = [layout.internal, texture.wrapS, texture.wrapT, texture.magFilter, texture.minFilter, texture.anisotropy, texture.generateMipmaps].join();
      let among = this.pictures.get(texture.image);
      if (!among) this.pictures.set(texture.image, (among = new Map()));
      const there = among.get(key);
      if (there?.shared) {
        there.shared.users++;
        if (held) this.release(texture);
        else texture.addEventListener("dispose", this.forget);
        // A copy of the entry, because each texture has a version of its own.
        const mine = { ...there, version: texture.version };
        this.held.set(texture, mine);
        texture.onUpdate?.(texture);
        return mine;
      }
      held = this.fill(texture, held, kind, layout, sides, deep, true);
      held.shared = { users: 1, among, key };
      among.set(key, held);
    } else held = this.fill(texture, held, kind, layout, sides, deep, bitmap);
    held.version = texture.version;
    texture.onUpdate?.(texture);
    state.handle(kind, held.gl);
    return held;
  }

  private fill(
    texture: Texture,
    held: Held | undefined,
    kind: number,
    layout: ReturnType<typeof pixelLayout>,
    sides: Picture[],
    deep: boolean,
    bitmap: boolean,
  ): Held {
    const { gl, state } = this;
    const own: unknown[] = texture.mipmaps;
    // For every level the pictures of its sides. A flat picture that brings its smaller copies has the largest among them, a cube has not.
    const levels: Picture[][] = own.length && kind === gl.TEXTURE_2D ? own.map((level) => [level as Picture]) : [sides.map((side) => this.fitting(side))];
    if (kind === gl.TEXTURE_CUBE_MAP) for (const { image } of own as { image: unknown[] }[]) levels.push(image.map(bare));
    const { width, height } = sizeOf(levels[0]![0] as Sized);
    const depth = deep ? (texture.image as { depth: number }).depth : 1;
    const room = { kind, internal: layout.internal, width, height, depth, levels: !own.length && this.mips(texture) ? chain(width, height) : levels.length };
    held = this.room(texture, held, room);
    state.handle(kind, held.gl);
    this.parameters(texture, kind);
    if (!bitmap) {
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, texture.flipY && !deep);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, texture.premultiplyAlpha && !deep);
      gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
    }
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, texture.unpackAlignment);
    const { format, type } = layout;
    if (is(texture, "isFramebufferTexture")) return held;
    if (deep) {
      const { data } = texture.image as DataImage;
      if (data) gl.texSubImage3D(kind, 0, 0, 0, 0, width, height, depth, format, type, data);
    } else {
      const first = kind === gl.TEXTURE_CUBE_MAP ? gl.TEXTURE_CUBE_MAP_POSITIVE_X : kind;
      levels.forEach((pictures, level) =>
        pictures.forEach((from, side) => {
          if (!("data" in from)) gl.texSubImage2D(first + side, level, 0, 0, format, type, from);
          else if (from.data) gl.texSubImage2D(first + side, level, 0, 0, from.width, from.height, format, type, from.data);
        }),
      );
    }
    if (!own.length && this.mips(texture)) gl.generateMipmap(kind);
    return held;
  }

  /** A picture that stays as it is packed. Its smaller copies come with it. */
  private packed(texture: CompressedTexture, held: Held | undefined): Held | undefined {
    const { gl, state } = this;
    const sides = packedSides(texture);
    const internal = packedLayout(gl, texture);
    if (!sides || internal === null) return held;
    const kind = texture.isCubeTexture ? gl.TEXTURE_CUBE_MAP : is(texture, "isCompressedArrayTexture") ? gl.TEXTURE_2D_ARRAY : gl.TEXTURE_2D;
    const [{ width, height }] = sides[0] as [MipLevel];
    const depth = (texture.image as { depth?: number }).depth ?? 1;
    // The same files can also hold pictures that are not packed.
    const layout = internal === undefined ? pixelLayout(gl, texture) : null;
    held = this.room(texture, held, { kind, internal: internal ?? layout!.internal, width, height, depth, levels: sides[0]!.length });
    state.handle(kind, held.gl);
    this.parameters(texture, kind);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, texture.unpackAlignment);
    if (internal !== undefined) sendPacked(gl, kind, texture, sides, internal);
    else
      sides.forEach((levels, side) =>
        levels.forEach(({ data, width, height }, level) => {
          const target = texture.isCubeTexture ? gl.TEXTURE_CUBE_MAP_POSITIVE_X + side : kind;
          gl.texSubImage2D(target, level, 0, 0, width, height, layout!.format, layout!.type, data as ArrayBufferView);
        }),
      );
    held.version = texture.version;
    texture.onUpdate?.(texture);
    state.handle(kind, held.gl);
    return held;
  }

  /** A picture that is larger than the card can take is made smaller. */
  private fitting(image: Picture): Picture {
    const { width, height } = sizeOf(image as Sized);
    const share = this.largest / Math.max(width, height);
    if (share >= 1) return image;
    if ("data" in image) throw new Error(`${width} × ${height} numbers are more than this graphics card takes (${this.largest}).`);
    console.warn(`${NAME}: a picture of ${width} × ${height} is larger than this graphics card takes (${this.largest}). It is made smaller.`);
    const canvas = new OffscreenCanvas(Math.floor(width * share), Math.floor(height * share));
    canvas.getContext("2d")!.drawImage(image as CanvasImageSource, 0, 0, canvas.width, canvas.height);
    return canvas;
  }

  /** Room for something that will be drawn into. */
  canvas(texture: Texture, width: number, height: number, depth: number): WebGLTexture {
    const { gl } = this;
    const kind = is(texture, "isCubeTexture") ? gl.TEXTURE_CUBE_MAP : is(texture, "isData3DTexture") ? gl.TEXTURE_3D : gl.TEXTURE_2D;
    const { internal } = pixelLayout(gl, texture);
    const before = this.held.get(texture);
    // Smaller copies may be asked for later, so the room for them is made wherever the filter reads them.
    const levels =
      texture.mipmaps.length || (this.mips(texture) || (texture.minFilter !== NearestFilter && texture.minFilter !== LinearFilter) ? chain(width, height) : 1);
    const held = this.room(texture, before, { kind, internal, width, height, depth, levels });
    if (held !== before) this.parameters(texture, kind);
    return held.gl;
  }

  /** Room for distances. It has always the size of the picture they belong to. */
  depth(texture: DepthTexture, width: number, height: number): WebGLTexture {
    const { gl } = this;
    texture.image.width = width;
    texture.image.height = height;
    const before = this.held.get(texture);
    const internal = depthLayout(gl, texture.type, texture.format === DepthStencilFormat);
    const held = this.room(texture, before, { kind: gl.TEXTURE_2D, internal, width, height, depth: 1, levels: 1 });
    if (held === before && held.version === texture.version) return held.gl;
    held.version = texture.version;
    this.state.handle(gl.TEXTURE_2D, held.gl);
    this.parameters(texture, gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, texture.compareFunction ? gl.COMPARE_REF_TO_TEXTURE : gl.NONE);
    // The numbers of the comparisons are those of WebGL.
    if (texture.compareFunction) gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_FUNC, texture.compareFunction);
    return held.gl;
  }

  /** Makes the smaller copies of what has just been drawn. */
  shrink(texture: Texture): void {
    const held = this.held.get(texture);
    if (!held || !this.mips(texture)) return;
    this.state.handle(held.kind, held.gl);
    this.gl.generateMipmap(held.kind);
  }

  private release(texture: Texture): void {
    const held = this.held.get(texture);
    if (!held) return;
    this.held.delete(texture);
    if (held.shared && --held.shared.users > 0) return;
    held.shared?.among.delete(held.shared.key);
    this.state.gone(held.gl);
    this.gl.deleteTexture(held.gl);
    this.memory.textures--;
  }

  private readonly forget = ({ target }: Happening<unknown>): void => {
    const texture = target as Texture;
    texture.removeEventListener("dispose", this.forget);
    this.release(texture);
  };
}

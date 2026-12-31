import { NAME } from "../name.ts";
import type { RenderTarget } from "../textures/rendertarget.ts";
import type { Texture } from "../textures/texture.ts";
import type { State } from "./state.ts";
import type { Targets } from "./targets.ts";
import type { Textures } from "./textures.ts";

type GL = WebGL2RenderingContext;

interface Point {
  readonly x: number;
  readonly y: number;
  readonly z?: number;
}
/** Part of a picture, or of a block: a `Box2` or a `Box3`. */
export interface Region {
  readonly min: Point;
  readonly max: Point;
}

const NOWHERE: Point = { x: 0, y: 0, z: 0 };

/** Takes pictures from one place on the card to another, so that the page never has to hold them. */
export class Copies {
  /** From where, and where to. */
  private source: WebGLFramebuffer | null = null;
  private goal: WebGLFramebuffer | null = null;

  constructor(
    private readonly gl: GL,
    private readonly state: State,
    private readonly textures: Textures,
    private readonly targets: Targets,
  ) {}

  /** What has been drawn so far, on the canvas or into `target`, as a picture that a shader can read. It is as large as the texture. */
  picture(target: RenderTarget | null, side: number, into: Texture, at: Point, level: number): void {
    const { gl, state } = this;
    const held = this.textures.ready(into);
    if (!held) return;
    const width = Math.max(1, held.width >> level);
    const height = Math.max(1, held.height >> level);
    // Where every point has several samples, they have to be made one first.
    if (target) this.targets.settle(target);
    const frame = target ? this.targets.plain(target, side) : null;
    state.reading(frame, () => {
      state.handle(gl.TEXTURE_2D, held.gl);
      gl.copyTexSubImage2D(gl.TEXTURE_2D, level, 0, 0, Math.floor(at.x), Math.floor(at.y), width, height);
    });
    if (level === 0) this.textures.shrink(into);
  }

  /** From one texture into another of the same format. */
  texture(from: Texture, to: Texture, region: Region | null, at: Point | null, fromLevel: number, toLevel: number): void {
    const { gl, state } = this;
    const [a, b] = [this.textures.ready(from), this.textures.ready(to)];
    if (!a || !b) return;
    const deep = (kind: number): boolean => kind === gl.TEXTURE_3D || kind === gl.TEXTURE_2D_ARRAY;
    const { min } = region ?? { min: NOWHERE };
    const size = (whole: number, axis: "x" | "y"): number => (region ? region.max[axis] - region.min[axis] : Math.max(1, whole >> fromLevel));
    const [width, height] = [size(a.width, "x"), size(a.height, "y")];
    const layers = region ? (region.max.z ?? 1) - (region.min.z ?? 0) : a.kind === gl.TEXTURE_3D ? Math.max(1, a.depth >> fromLevel) : a.depth;
    const { x, y, z = 0 } = at ?? NOWHERE;
    const distances = "isDepthTexture" in from;
    const place = distances ? gl.DEPTH_ATTACHMENT : gl.COLOR_ATTACHMENT0;
    this.source ??= gl.createFramebuffer()!;
    this.goal ??= gl.createFramebuffer()!;
    const attach = (frame: number, { kind, gl: texture }: typeof a, level: number, layer: number): void => {
      if (deep(kind)) gl.framebufferTextureLayer(frame, place, texture, level, layer);
      else gl.framebufferTexture2D(frame, place, kind === gl.TEXTURE_CUBE_MAP ? gl.TEXTURE_CUBE_MAP_POSITIVE_X + layer : kind, texture, level);
    };
    state.between(this.source, this.goal, () => {
      for (let i = 0; i < Math.max(1, layers); i++) {
        attach(gl.READ_FRAMEBUFFER, a, fromLevel, (min.z ?? 0) + i);
        if (gl.checkFramebufferStatus(gl.READ_FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) {
          console.error(`${NAME}: this graphics card cannot copy the texture "${from.name}" in its format.`);
          return;
        }
        if (distances) {
          attach(gl.DRAW_FRAMEBUFFER, b, toLevel, z + i);
          gl.blitFramebuffer(min.x, min.y, min.x + width, min.y + height, x, y, x + width, y + height, gl.DEPTH_BUFFER_BIT, gl.NEAREST);
          continue;
        }
        state.handle(b.kind, b.gl);
        if (deep(b.kind)) gl.copyTexSubImage3D(b.kind, toLevel, x, y, z + i, min.x, min.y, width, height);
        else gl.copyTexSubImage2D(b.kind === gl.TEXTURE_CUBE_MAP ? gl.TEXTURE_CUBE_MAP_POSITIVE_X + z + i : b.kind, toLevel, x, y, min.x, min.y, width, height);
      }
      // What hangs there would be kept alive by it.
      for (const frame of [gl.READ_FRAMEBUFFER, gl.DRAW_FRAMEBUFFER]) gl.framebufferTexture2D(frame, place, gl.TEXTURE_2D, null, 0);
    });
    if (toLevel === 0) this.textures.shrink(to);
  }

  /** Brings pixels back without holding up the page: the card puts them down where they can be fetched once it is done. */
  async bring(
    target: RenderTarget,
    x: number,
    y: number,
    width: number,
    height: number,
    into: ArrayBufferView,
    side: number,
    index: number,
  ): Promise<ArrayBufferView> {
    const { gl } = this;
    const buffer = gl.createBuffer()!;
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, buffer);
    gl.bufferData(gl.PIXEL_PACK_BUFFER, into.byteLength, gl.STREAM_READ);
    this.targets.pack(target, side, index, x, y, width, height, into);
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
    const done = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0)!;
    gl.flush();
    while (gl.clientWaitSync(done, 0, 0) === gl.TIMEOUT_EXPIRED) await new Promise((next) => setTimeout(next, 4));
    gl.deleteSync(done);
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, buffer);
    gl.getBufferSubData(gl.PIXEL_PACK_BUFFER, 0, into);
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
    gl.deleteBuffer(buffer);
    return into;
  }
}

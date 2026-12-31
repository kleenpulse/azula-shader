import { DepthStencilFormat } from "../constants.ts";
import type { Happening } from "../events.ts";
import type { RenderTarget } from "../textures/rendertarget.ts";
import { depthLayout, pixelLayout } from "./formats.ts";
import type { State } from "./state.ts";
import type { Textures } from "./textures.ts";

type GL = WebGL2RenderingContext;

interface Held {
  /** The pictures on the card that the frames were made for, the distances last. */
  pictures: WebGLTexture[];
  /** By smaller copy, then by side or slice. Each is made when it is drawn into for the first time. */
  frames: (WebGLFramebuffer | undefined)[][];
  /** Distances that nobody reads afterwards. */
  depth: WebGLRenderbuffer | null;
  /** With several samples to a pixel everything is drawn in here first. */
  fine: { frame: WebGLFramebuffer; buffers: WebGLRenderbuffer[] } | null;
}

const flat = (target: RenderTarget): boolean => !("isCubeTexture" in (target.texture ?? {})) && !("isData3DTexture" in (target.texture ?? {}));

/** What is drawn into instead of the screen. */
export class Targets {
  private readonly all = new WeakMap<RenderTarget, Held>();
  private readonly mostSamples: number;

  constructor(
    private readonly gl: GL,
    private readonly state: State,
    private readonly textures: Textures,
  ) {
    this.mostSamples = gl.getParameter(gl.MAX_SAMPLES);
  }

  /** The frame to draw into. `side` is a face of a cube or a slice of a block, `level` one of its smaller copies. */
  open(target: RenderTarget, side: number, level: number): WebGLFramebuffer {
    const held = this.ready(target);
    return level === 0 && held.fine ? held.fine.frame : this.frame(target, held, side, level);
  }

  /** Whether it is drawn in another place than where it is read, because there are several samples to a point. */
  isFine(target: RenderTarget): boolean {
    return this.ready(target).fine !== null;
  }

  /** After drawing: brings what was drawn finely into the picture, and makes the smaller copies of it. */
  finish(target: RenderTarget): void {
    const held = this.all.get(target);
    if (!held) return;
    if (held.fine) this.settle(target);
    for (const texture of target.textures) if (texture.generateMipmaps) this.textures.shrink(texture);
  }

  /** Brings what was drawn finely into the picture. */
  settle(target: RenderTarget): void {
    const { gl } = this;
    const { textures, width, height } = target;
    const held = this.ready(target);
    if (held.fine)
      this.state.between(held.fine.frame, this.frame(target, held, 0, 0), () => {
        const depth = target.depthTexture ? gl.DEPTH_BUFFER_BIT : 0;
        const copy = (what: number) => what && gl.blitFramebuffer(0, 0, width, height, 0, 0, width, height, what, gl.NEAREST);
        if (textures.length < 2) return copy((textures.length && gl.COLOR_BUFFER_BIT) | depth);
        // A copy goes from one picture into all that are open, so only its counterpart may be.
        textures.forEach((_, i) => {
          gl.readBuffer(gl.COLOR_ATTACHMENT0 + i);
          gl.drawBuffers(textures.map((_, k) => (k === i ? gl.COLOR_ATTACHMENT0 + k : gl.NONE)).slice(0, i + 1));
          copy(gl.COLOR_BUFFER_BIT | (i ? 0 : depth));
        });
        gl.readBuffer(gl.COLOR_ATTACHMENT0);
        this.pens(target, gl.DRAW_FRAMEBUFFER);
      });
  }
  /** The frame in which every point of the picture has one sample. */
  plain(target: RenderTarget, side: number): WebGLFramebuffer {
    return this.frame(target, this.ready(target), side, 0);
  }

  /** Brings pixels back from the card. Everything waits until it is done. */
  read(target: RenderTarget, side: number, index: number, x: number, y: number, width: number, height: number, into: ArrayBufferView): void {
    const { gl } = this;
    this.pixels(target, side, index, into, (format, type) => gl.readPixels(x, y, width, height, format, type, into));
  }
  /** The same into the buffer that is on. The page can go on meanwhile, and gets them from there later. */
  pack(target: RenderTarget, side: number, index: number, x: number, y: number, width: number, height: number, like: ArrayBufferView): void {
    const { gl } = this;
    this.pixels(target, side, index, like, (format, type) => gl.readPixels(x, y, width, height, format, type, 0));
  }
  private pixels(target: RenderTarget, side: number, index: number, like: ArrayBufferView, work: (format: number, type: number) => void): void {
    const { gl } = this;
    const { format, type } = pixelLayout(gl, target.textures[index]!);
    this.state.reading(this.plain(target, side), () => {
      gl.readBuffer(gl.COLOR_ATTACHMENT0 + index);
      work(format, like instanceof Float32Array ? gl.FLOAT : type);
      gl.readBuffer(gl.COLOR_ATTACHMENT0);
    });
  }

  private ready(target: RenderTarget): Held {
    const { width, height, depthTexture } = target;
    const count = target.textures.length + (depthTexture ? 1 : 0);
    const before = this.all.get(target);
    // Somebody may have thrown a picture away or exchanged it since the last time.
    let same = before?.pictures.length === count;
    for (let i = 0; i < count; i++) if (this.picture(target, i) !== before?.pictures[i]) same = false;
    if (before && same) return before;
    if (before) this.cut(before);
    else target.addEventListener("dispose", this.forget);
    const held: Held = { pictures: Array.from({ length: count }, (_, i) => this.picture(target, i)), frames: [], depth: null, fine: null };
    this.all.set(target, held);
    if (target.samples > 0 && flat(target)) held.fine = this.finer(target);
    // Graphics cards on Windows have no distances for a slice of a block.
    if (target.depthBuffer && !depthTexture && !held.fine && !("isData3DTexture" in target.texture))
      held.depth = this.buffer(depthLayout(this.gl, null, target.stencilBuffer), width, height, 0);
    return held;
  }
  /** One of the pictures of a target on the card, with room made for it if there is none yet. The last is that of the distances. */
  private picture(target: RenderTarget, i: number): WebGLTexture {
    const { width, height, depth, textures } = target;
    return i < textures.length ? this.textures.canvas(textures[i]!, width, height, depth) : this.textures.depth(target.depthTexture!, width, height);
  }

  private frame(target: RenderTarget, held: Held, side: number, level: number): WebGLFramebuffer {
    const there = held.frames[level]?.[side];
    if (there) return there;
    const { gl } = this;
    const frame = gl.createFramebuffer()!;
    (held.frames[level] ??= [])[side] = frame;
    this.state.setUp(frame, () => {
      target.textures.forEach((texture, i) => {
        const at = gl.COLOR_ATTACHMENT0 + i;
        const kind = "isCubeTexture" in texture ? gl.TEXTURE_CUBE_MAP_POSITIVE_X + side : gl.TEXTURE_2D;
        if ("isData3DTexture" in texture) gl.framebufferTextureLayer(gl.FRAMEBUFFER, at, held.pictures[i]!, level, side);
        else gl.framebufferTexture2D(gl.FRAMEBUFFER, at, kind, held.pictures[i]!, level);
      });
      if (level === 0 && target.depthTexture)
        gl.framebufferTexture2D(gl.FRAMEBUFFER, this.depthPlace(target), gl.TEXTURE_2D, held.pictures[target.textures.length]!, 0);
      else if (level === 0 && held.depth) gl.framebufferRenderbuffer(gl.FRAMEBUFFER, this.depthPlace(target), gl.RENDERBUFFER, held.depth);
      this.pens(target, gl.FRAMEBUFFER);
    });
    return frame;
  }

  /** Says which of its pictures a frame draws into: all of them, or none where only distances are wanted. */
  private pens({ textures }: RenderTarget, frame: number): void {
    const { gl } = this;
    gl.drawBuffers(textures.length ? textures.map((_, i) => gl.COLOR_ATTACHMENT0 + i) : [gl.NONE]);
    if (!textures.length && frame === gl.FRAMEBUFFER) gl.readBuffer(gl.NONE);
  }

  private depthPlace({ stencilBuffer, depthTexture }: RenderTarget): number {
    return stencilBuffer || depthTexture?.format === DepthStencilFormat ? this.gl.DEPTH_STENCIL_ATTACHMENT : this.gl.DEPTH_ATTACHMENT;
  }

  private finer(target: RenderTarget): Held["fine"] {
    const { gl } = this;
    const { width, height, depthTexture: d, stencilBuffer } = target;
    const colours = target.textures.map((texture) => pixelLayout(gl, texture).internal);
    // Both frames must keep distances in the same way, or they cannot be copied.
    const depth = target.depthBuffer ? depthLayout(gl, d?.type ?? null, d ? d.format === DepthStencilFormat : stencilBuffer) : 0;
    // Not every format can be drawn with as many samples as the card has for the plainest.
    const most = (format: number) => (gl.getInternalformatParameter(gl.RENDERBUFFER, format, gl.SAMPLES) as Int32Array)[0] ?? 0;
    const samples = Math.min(target.samples, this.mostSamples, ...[...colours, ...(depth ? [depth] : [])].map(most));
    if (samples < 2) return null;
    const frame = gl.createFramebuffer()!;
    const buffers = [...colours, ...(depth ? [depth] : [])].map((format) => this.buffer(format, width, height, samples));
    this.state.setUp(frame, () => {
      buffers.forEach((buffer, i) => {
        const at = i < colours.length ? gl.COLOR_ATTACHMENT0 + i : this.depthPlace(target);
        gl.framebufferRenderbuffer(gl.FRAMEBUFFER, at, gl.RENDERBUFFER, buffer);
      });
      this.pens(target, gl.FRAMEBUFFER);
    });
    return { frame, buffers };
  }

  private buffer(format: number, width: number, height: number, samples: number): WebGLRenderbuffer {
    const { gl } = this;
    const buffer = gl.createRenderbuffer()!;
    gl.bindRenderbuffer(gl.RENDERBUFFER, buffer);
    gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, format, width, height);
    return buffer;
  }

  private cut({ frames, depth, fine }: Held): void {
    const { gl, state } = this;
    for (const frame of [...frames.flat(), fine?.frame]) {
      if (!frame) continue;
      state.gone(frame);
      gl.deleteFramebuffer(frame);
    }
    gl.deleteRenderbuffer(depth);
    for (const buffer of fine?.buffers ?? []) gl.deleteRenderbuffer(buffer);
  }

  private readonly forget = ({ target: from }: Happening<unknown>): void => {
    const target = from as RenderTarget;
    target.removeEventListener("dispose", this.forget);
    const held = this.all.get(target);
    if (held) this.cut(held);
    this.all.delete(target);
    for (const texture of target.textures) texture.dispose();
    target.depthTexture?.dispose();
  };
}

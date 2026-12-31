import { WebGLCoordinateSystem } from "../constants.ts";
import type { Plane } from "../math/plane.ts";
import type { Texture } from "../textures/texture.ts";
import type { RenderTarget } from "../textures/rendertarget.ts";
import { Copies, type Region } from "./copies.ts";
import { Easel } from "./easel.ts";
import { Headset } from "./headset.ts";
import type { Order } from "./queue.ts";
import type { Textures } from "./textures.ts";

interface Point {
  readonly x: number;
  readonly y: number;
  readonly z?: number;
}
const CORNER: Point = { x: 0, y: 0 };

/** The half of a renderer for code that works with the card by itself: what the card can do, copies, and how to begin anew. */
export abstract class Workbench extends Easel {
  readonly isWebGLRenderer = true;
  readonly xr = new Headset();
  /** From which side the depth is counted. There is only one way in WebGL. */
  readonly coordinateSystem = WebGLCoordinateSystem;
  /** For code that cleans up behind itself. Nothing is kept here from one picture to the next. */
  readonly renderLists = { dispose(): void {} };
  /** Whatever lies behind one of these planes is not drawn. They are in the world, and cut everything but shadows. */
  clippingPlanes: Plane[] = [];
  /** Whether planes that single materials bring along cut those. */
  localClippingEnabled = false;
  /** How finely glass sees what is behind it: 1 is as finely as everything else is drawn. */
  transmissionResolutionScale = 1;
  protected textures!: Textures;
  protected copies!: Copies;
  protected order: Order | null = null;
  private ticket = 0;

  /** In which order things are drawn that one can see through, instead of from the back to the front. `renderOrder` comes before that. */
  setTransparentSort(order: Order | null): void {
    this.order = order;
  }
  /** Without effect. Solid things hide what is behind them whichever comes first, so they are drawn in the order that is quickest. */
  setOpaqueSort(_order: Order | null): void {}

  setAnimationLoop(each: ((time: number) => void) | null): void {
    cancelAnimationFrame(this.ticket);
    if (!each) return;
    const next = (time: number): void => {
      this.ticket = requestAnimationFrame(next);
      each(time);
    };
    this.ticket = requestAnimationFrame(next);
  }

  /** What the card can do beyond WebGL2, by the names that WebGL gives it. */
  readonly extensions = {
    has: (name: string): boolean => this.gl.getExtension(name) !== null,
    // biome-ignore lint/suspicious/noExplicitAny: each has functions of its own
    get: (name: string): any => this.gl.getExtension(name),
    init(): void {},
  };
  private readonly notes = new WeakMap<object, Record<string, unknown>>();
  /** Room for notes about anything, which are gone when the thing is. Those about a texture say what it is on the card. */
  readonly properties = {
    has: (of: object): boolean => this.notes.has(of),
    get: (of: object): Record<string, unknown> => {
      let notes = this.notes.get(of);
      if (!notes) {
        const { textures } = this;
        if ((of as Texture).isTexture)
          notes = {
            get __webglTexture() {
              return textures.ready(of as Texture)?.gl;
            },
          };
        this.notes.set(of, (notes ??= {}));
      }
      return notes;
    },
    remove: (of: object): void => void this.notes.delete(of),
    update: (of: object, name: string, value: unknown): void => void (this.properties.get(of)[name] = value),
    dispose(): void {},
  };

  getContextAttributes(): WebGLContextAttributes | null {
    return this.gl.getContextAttributes();
  }
  /** Takes the card away, and gives it back: to try out what happens then. */
  forceContextLoss(): void {
    this.gl.getExtension("WEBGL_lose_context")?.loseContext();
  }
  forceContextRestore(): void {
    this.gl.getExtension("WEBGL_lose_context")?.restoreContext();
  }

  /** Call it when somebody else has drawn with the same context. Nothing is taken for granted afterwards. */
  resetState(): void {
    if (this.lost) return;
    this.state.reset();
    this.setRenderTarget(null);
  }

  /** What has been drawn so far as a picture for a shader: as much of it as the texture is large, from `position` on. */
  copyFramebufferToTexture(texture: Texture, position: Point | null = null, level = 0): void {
    if (this.lost) return;
    this.copies.picture(this.target, this.side, texture, position ?? CORNER, level);
    this.enter();
  }
  /** One texture into another of the same format, or a part of it, and there at some place. The page never sees it. */
  copyTextureToTexture(from: Texture, to: Texture, region: Region | null = null, position: Point | null = null, fromLevel = 0, toLevel = 0): void {
    if (this.lost) return;
    this.copies.texture(from, to, region, position, fromLevel, toLevel);
    this.enter();
  }

  /** Brings pixels back from the graphics card. Everything waits for it, so use it for single pictures only. */
  readRenderTargetPixels(target: RenderTarget, x: number, y: number, width: number, height: number, into: ArrayBufferView, side = 0, index = 0): void {
    if (this.lost) return;
    this.targets.read(target, side, index, x, y, width, height, into);
    this.enter();
  }
  /** The same without waiting: the page goes on, and gets them a few pictures later. */
  async readRenderTargetPixelsAsync<T extends ArrayBufferView>(
    target: RenderTarget,
    x: number,
    y: number,
    width: number,
    height: number,
    into: T,
    side = 0,
    index = 0,
  ): Promise<T> {
    if (this.lost) return into;
    const all = this.copies.bring(target, x, y, width, height, into, side, index);
    this.enter();
    return (await all) as T;
  }

  /** Makes room on the card for a picture, or sends it there, before it is needed. */
  initTexture(texture: Texture): void {
    if (!this.lost) this.textures.ready(texture);
  }
  initRenderTarget(target: RenderTarget): void {
    if (this.lost) return;
    this.targets.open(target, 0, 0);
    this.enter();
  }
}

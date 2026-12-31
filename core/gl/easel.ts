import { SRGBColorSpace, UnsignedByteType, UnsignedIntType, UnsignedShortType, type ColorSpace } from "../constants.ts";
import { Color, type ColorRepresentation } from "../math/color.ts";
import type { Vector2 } from "../math/vector2.ts";
import { Vector4 } from "../math/vector4.ts";
import type { RenderTarget } from "../textures/rendertarget.ts";
import { openContext, type WebGLRendererParameters } from "./context.ts";
import { isWhole } from "./formats.ts";
import type { State } from "./state.ts";
import type { Targets } from "./targets.ts";

const paper = new Color();

/** The half of a renderer that knows what is drawn on: the canvas or a target, which part of it, and how it looks when it is empty. */
export abstract class Easel {
  readonly domElement: HTMLCanvasElement;
  /** The numbers that the canvas gets. Pictures that are drawn into textures are always plain amounts of light. */
  outputColorSpace: ColorSpace = SRGBColorSpace;

  protected readonly gl: WebGL2RenderingContext;
  /** How the card is set. Its `buffers` are there for effects that draw only where something else has been. */
  state!: State;
  protected targets!: Targets;
  /** The graphics card has given up. Until it is back, nothing is asked of it. */
  protected lost = false;

  protected width: number;
  protected height: number;
  protected ratio = 1;
  /** For the canvas, in the pixels of the page. */
  private readonly canvasView = new Vector4();
  private readonly canvasCut = new Vector4();
  private canvasCutting = false;
  /** For whatever is being drawn on, in its own pixels. */
  protected readonly view = new Vector4();
  private readonly cut = new Vector4();
  private cutting = false;
  protected target: RenderTarget | null = null;
  protected side = 0;
  protected level = 0;
  protected readonly background = new Color(0x000000);
  protected backgroundAlpha: number;
  /** Whether the page expects colours that have already been multiplied by their alpha. */
  private readonly premultiplied: boolean;

  constructor(o: WebGLRendererParameters) {
    const gl = openContext(o);
    const canvas = gl.canvas as HTMLCanvasElement;
    this.gl = gl;
    this.domElement = canvas;
    this.width = canvas.width;
    this.height = canvas.height;
    this.backgroundAlpha = o.alpha ? 0 : 1;
    this.premultiplied = gl.getContextAttributes()?.premultipliedAlpha !== false;
    this.setViewport(0, 0, this.width, this.height);
    this.setScissor(0, 0, this.width, this.height);
  }

  getContext(): WebGL2RenderingContext {
    return this.gl;
  }

  /** How many pixels of the canvas lie side by side in one of the page. */
  getPixelRatio(): number {
    return this.ratio;
  }
  setPixelRatio(ratio: number): void {
    this.ratio = ratio;
    this.setSize(this.width, this.height, false);
  }
  /** How many pixels of the page the canvas is high. */
  get tall(): number {
    return this.height;
  }
  getSize(into: Vector2): Vector2 {
    return into.set(this.width, this.height);
  }
  setSize(width: number, height: number, updateStyle = true): void {
    const { domElement: canvas, ratio } = this;
    this.width = width;
    this.height = height;
    canvas.width = Math.floor(width * ratio);
    canvas.height = Math.floor(height * ratio);
    if (updateStyle) {
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
    }
    this.setViewport(0, 0, width, height);
  }
  getDrawingBufferSize(into: Vector2): Vector2 {
    return into.set(Math.floor(this.width * this.ratio), Math.floor(this.height * this.ratio));
  }
  setDrawingBufferSize(width: number, height: number, ratio: number): void {
    this.ratio = ratio;
    this.setSize(width, height, false);
  }

  getViewport(into: Vector4): Vector4 {
    return into.copy(this.canvasView);
  }
  /** The part of the canvas that is drawn on, from its lower left corner. */
  setViewport(x: number | Vector4, y = 0, width = 0, height = 0): void {
    if (typeof x === "number") this.canvasView.set(x, y, width, height);
    else this.canvasView.copy(x);
    this.view.copy(this.canvasView).multiplyScalar(this.ratio).round();
  }
  /** That of whatever is being drawn on, in its own pixels. */
  getCurrentViewport(into: Vector4): Vector4 {
    return into.copy(this.view);
  }
  getScissor(into: Vector4): Vector4 {
    return into.copy(this.canvasCut);
  }
  setScissor(x: number | Vector4, y = 0, width = 0, height = 0): void {
    if (typeof x === "number") this.canvasCut.set(x, y, width, height);
    else this.canvasCut.copy(x);
    this.cut.copy(this.canvasCut).multiplyScalar(this.ratio).round();
  }
  getScissorTest(): boolean {
    return this.canvasCutting;
  }
  setScissorTest(on: boolean): void {
    this.canvasCutting = this.cutting = on;
  }

  getClearColor(into: Color): Color {
    return into.copy(this.background);
  }
  setClearColor(color: ColorRepresentation, alpha = 1): void {
    this.background.set(color);
    this.backgroundAlpha = alpha;
  }
  getClearAlpha(): number {
    return this.backgroundAlpha;
  }
  setClearAlpha(alpha: number): void {
    this.backgroundAlpha = alpha;
  }

  getRenderTarget(): RenderTarget | null {
    return this.target;
  }
  /** What the last `setRenderTarget` said beside the target. */
  getActiveCubeFace(): number {
    return this.side;
  }
  getActiveMipmapLevel(): number {
    return this.level;
  }
  /** `side` is a face of a cube or a slice of a block; `level` one of its smaller copies. */
  setRenderTarget(target: RenderTarget | null, side = 0, level = 0): void {
    this.target = target;
    this.side = side;
    this.level = level;
    if (target) {
      this.view.copy(target.viewport);
      this.cut.copy(target.scissor);
      this.cutting = target.scissorTest;
    } else {
      this.view.copy(this.canvasView).multiplyScalar(this.ratio).round();
      this.cut.copy(this.canvasCut).multiplyScalar(this.ratio).round();
      this.cutting = this.canvasCutting;
    }
    this.enter();
  }

  /** Has everything from here on drawn into the target. It is asked for every time, because a target may get another size. */
  protected enter(): void {
    if (this.lost) return;
    const { state, target } = this;
    state.into(target ? this.targets.open(target, this.side, this.level) : null);
    state.viewport(this.view);
    state.scissor(this.cutting, this.cut);
  }

  /** Does something as if this part of what is drawn on were all of it. */
  protected within(part: Vector4, draw: () => void): void {
    const { view, cut, cutting } = this;
    const [oldView, oldCut] = [view.clone(), cut.clone()];
    view.copy(part);
    cut.copy(part);
    this.cutting = true;
    try {
      draw();
    } finally {
      view.copy(oldView);
      cut.copy(oldCut);
      this.cutting = cutting;
      this.enter();
    }
  }

  clear(color = true, depth = true, stencil = true): void {
    if (this.lost) return;
    this.enter();
    this.wipe(this.background, this.backgroundAlpha, color, depth, stencil);
  }
  clearColor(): void {
    this.clear(true, false, false);
  }
  clearDepth(): void {
    this.clear(false, true, false);
  }
  clearStencil(): void {
    this.clear(false, false, true);
  }
  protected wipe(colour: Color, alpha: number, color: boolean, depth: boolean, stencil: boolean): void {
    const { gl, state, target } = this;
    const { color: colours, depth: distances, stencil: marks } = state.buffers;
    colours.setMask(true);
    distances.setMask(true);
    marks.setMask(0xffffffff);
    let what = (depth ? gl.DEPTH_BUFFER_BIT : 0) | (stencil ? gl.STENCIL_BUFFER_BIT : 0);
    const first = target?.textures[0];
    if (color && first && isWhole(first.format)) {
      const numbers = [colour.r, colour.g, colour.b, alpha];
      const natural = first.type === UnsignedByteType || first.type === UnsignedShortType || first.type === UnsignedIntType;
      if (natural) gl.clearBufferuiv(gl.COLOR, 0, numbers);
      else gl.clearBufferiv(gl.COLOR, 0, numbers);
    } else if (color) {
      what |= gl.COLOR_BUFFER_BIT;
      paper.copy(colour);
      if (!target && this.outputColorSpace === SRGBColorSpace) paper.convertLinearToSRGB();
      if (this.premultiplied) paper.multiplyScalar(alpha);
      colours.setClear(paper.r, paper.g, paper.b, alpha);
    }
    if (what) gl.clear(what);
  }
}

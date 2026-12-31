import {
  AdditiveBlending,
  CustomBlending,
  DoubleSide,
  BackSide,
  MultiplyBlending,
  NoBlending,
  NormalBlending,
  SubtractiveBlending,
  type Side,
} from "../constants.ts";
import type { Material } from "../materials/material.ts";
import type { Color } from "../math/color.ts";
import type { Vector4 } from "../math/vector4.ts";
import { ColourBuffer, DepthBuffer, StencilBuffer } from "./buffers.ts";

type GL = WebGL2RenderingContext;

const EQUATION = [0x8006, 0x800a, 0x800b, 0x8007, 0x8008];
/** The constants 200, 201 are zero and one. 202 and on follow the order in which WebGL numbers its factors, and so do the four from 211 on. */
const factor = (of: number) => (of < 202 ? of - 200 : of < 211 ? 0x0300 + of - 202 : 0x8001 + of - 211);

/** Remembers how the graphics card is set, because to say it again costs as much as to change it. */
export class State {
  private readonly switches = new Map<number, boolean>();
  private readonly bound: (WebGLTexture | null)[] = [];
  private readonly kinds: number[] = [];
  private readonly funcs = [1, 0, 1, 0];
  private readonly equations = [0x8006, 0x8006];
  private readonly paint = [0, 0, 0, 0];
  private readonly offset = [0, 0];
  private readonly view = [NaN, 0, 0, 0];
  private readonly cut = [NaN, 0, 0, 0];
  private unit = 0;
  private program: WebGLProgram | null = null;
  private vertices: WebGLVertexArrayObject | null = null;
  private frame: WebGLFramebuffer | null = null;
  private clockwise = false;
  /** A texture unit that no shader reads, for work on textures. */
  private readonly bench: number;
  /** Which of the things that are kept for every point are written. An effect may set them by itself, and lock them. */
  readonly buffers: { readonly color: ColourBuffer; readonly depth: DepthBuffer; readonly stencil: StencilBuffer };

  constructor(private readonly gl: GL) {
    this.bench = gl.getParameter(gl.MAX_COMBINED_TEXTURE_IMAGE_UNITS) - 1;
    gl.clearDepth(1);
    gl.cullFace(gl.BACK);
    const enable = (what: number, on: boolean): void => this.enable(what, on);
    this.buffers = { color: new ColourBuffer(gl), depth: new DepthBuffer(gl, enable), stencil: new StencilBuffer(gl, enable) };
  }

  enable(what: number, on = true): void {
    if (this.switches.get(what) === on) return;
    this.switches.set(what, on);
    if (on) this.gl.enable(what);
    else this.gl.disable(what);
  }
  disable(what: number): void {
    this.enable(what, false);
  }

  use(program: WebGLProgram): void {
    if (this.program === program) return;
    this.program = program;
    this.gl.useProgram(program);
  }

  arrays(vertices: WebGLVertexArrayObject | null): void {
    if (this.vertices === vertices) return;
    this.vertices = vertices;
    this.gl.bindVertexArray(vertices);
  }

  /** Where the next drawing goes. `null` is the canvas. */
  into(frame: WebGLFramebuffer | null): void {
    if (this.frame === frame) return;
    this.frame = frame;
    this.gl.bindFramebuffer(this.gl.FRAMEBUFFER, frame);
  }

  /** Puts a new frame together. Whatever is being drawn into stays the same. */
  setUp(frame: WebGLFramebuffer, work: () => void): void {
    const { gl } = this;
    gl.bindFramebuffer(gl.FRAMEBUFFER, frame);
    work();
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.frame);
  }

  /** Reads from one frame while another is being drawn into. `null` is the canvas. */
  reading(from: WebGLFramebuffer | null, work: () => void): void {
    const { gl } = this;
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, from);
    work();
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, this.frame);
  }

  /** Copies between two frames, after which the one that was drawn into is drawn into again. */
  between(from: WebGLFramebuffer, to: WebGLFramebuffer, work: () => void): void {
    const { gl } = this;
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, from);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, to);
    work();
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.frame);
  }

  /** For a shader to read. */
  texture(unit: number, kind: number, texture: WebGLTexture): void {
    if (this.bound[unit] === texture && this.kinds[unit] === kind) return;
    if (this.unit !== unit) {
      this.unit = unit;
      this.gl.activeTexture(this.gl.TEXTURE0 + unit);
    }
    this.bound[unit] = texture;
    this.kinds[unit] = kind;
    this.gl.bindTexture(kind, texture);
  }

  /** To be filled or changed. */
  handle(kind: number, texture: WebGLTexture): void {
    if (this.unit !== this.bench) {
      this.unit = this.bench;
      this.gl.activeTexture(this.gl.TEXTURE0 + this.bench);
    }
    this.gl.bindTexture(kind, texture);
  }

  /** WebGL lets go of what is deleted by itself, and a new one may get the same place in memory. */
  gone(what: WebGLTexture | WebGLVertexArrayObject | WebGLFramebuffer | WebGLProgram): void {
    for (let i = 0; i < this.bound.length; i++) if (this.bound[i] === what) this.bound[i] = null;
    if (this.vertices === what) this.vertices = null;
    if (this.frame === what) this.frame = null;
    if (this.program === what) this.program = null;
  }

  viewport(v: Vector4): void {
    const { view } = this;
    if (view[0] === v.x && view[1] === v.y && view[2] === v.z && view[3] === v.w) return;
    v.toArray(view);
    this.gl.viewport(v.x, v.y, v.z, v.w);
  }

  scissor(on: boolean, v: Vector4): void {
    this.enable(this.gl.SCISSOR_TEST, on);
    const { cut } = this;
    if (!on || (cut[0] === v.x && cut[1] === v.y && cut[2] === v.z && cut[3] === v.w)) return;
    v.toArray(cut);
    this.gl.scissor(v.x, v.y, v.z, v.w);
  }

  /** Somebody else has drawn with the same card and left it as they liked. Everything is set back to how a new context begins. */
  reset(): void {
    const { gl, buffers } = this;
    const { BLEND, CULL_FACE, DEPTH_TEST, POLYGON_OFFSET_FILL, SAMPLE_ALPHA_TO_COVERAGE, SCISSOR_TEST, STENCIL_TEST } = gl;
    for (const what of [BLEND, CULL_FACE, DEPTH_TEST, POLYGON_OFFSET_FILL, SAMPLE_ALPHA_TO_COVERAGE, SCISSOR_TEST, STENCIL_TEST]) gl.disable(what);
    this.switches.clear();
    buffers.color.reset();
    buffers.depth.reset();
    buffers.stencil.reset();
    gl.blendEquation(gl.FUNC_ADD);
    gl.blendFunc(gl.ONE, gl.ZERO);
    this.funcs.splice(0, 4, 1, 0, 1, 0);
    this.equations.fill(gl.FUNC_ADD);
    gl.blendColor(0, 0, 0, 0);
    this.paint.fill(0);
    gl.polygonOffset(0, 0);
    this.offset.fill(0);
    gl.cullFace(gl.BACK);
    gl.frontFace(gl.CCW);
    this.clockwise = false;
    gl.useProgram((this.program = null));
    gl.bindVertexArray((this.vertices = null));
    gl.bindFramebuffer(gl.FRAMEBUFFER, (this.frame = null));
    for (const [name, value] of [
      [gl.UNPACK_ROW_LENGTH, 0],
      [gl.UNPACK_IMAGE_HEIGHT, 0],
      [gl.UNPACK_SKIP_PIXELS, 0],
      [gl.UNPACK_SKIP_ROWS, 0],
      [gl.UNPACK_SKIP_IMAGES, 0],
    ] as const)
      gl.pixelStorei(name, value);
    gl.activeTexture(gl.TEXTURE0 + (this.unit = 0));
    this.bound.length = this.kinds.length = 0;
    this.view[0] = this.cut[0] = NaN;
  }

  private mix(rgb: number, alpha: number, srcRgb: number, dstRgb: number, srcAlpha: number, dstAlpha: number): void {
    const { gl, equations: e, funcs: f } = this;
    if (e[0] !== rgb || e[1] !== alpha) gl.blendEquationSeparate((e[0] = rgb), (e[1] = alpha));
    if (f[0] !== srcRgb || f[1] !== dstRgb || f[2] !== srcAlpha || f[3] !== dstAlpha)
      gl.blendFuncSeparate((f[0] = srcRgb), (f[1] = dstRgb), (f[2] = srcAlpha), (f[3] = dstAlpha));
  }

  /** The colour that four of the factors stand for. */
  private constant({ r, g, b }: Color, a: number): void {
    const { paint } = this;
    if (paint[0] === r && paint[1] === g && paint[2] === b && paint[3] === a) return;
    this.gl.blendColor((paint[0] = r), (paint[1] = g), (paint[2] = b), (paint[3] = a));
  }

  private blend(m: Material): void {
    const { gl } = this;
    const on = m.blending !== NoBlending && (m.blending !== NormalBlending || m.transparent);
    this.enable(gl.BLEND, on);
    if (!on) return;
    const add = gl.FUNC_ADD;
    const own = m.premultipliedAlpha ? gl.ONE : gl.SRC_ALPHA;
    switch (m.blending) {
      case NormalBlending:
        return this.mix(add, add, own, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      case AdditiveBlending:
        return this.mix(add, add, own, gl.ONE, gl.ONE, gl.ONE);
      case SubtractiveBlending:
        return this.mix(add, add, gl.ZERO, gl.ONE_MINUS_SRC_COLOR, gl.ZERO, gl.ONE);
      case MultiplyBlending:
        return this.mix(add, add, gl.DST_COLOR, gl.ONE_MINUS_SRC_ALPHA, gl.ZERO, gl.ONE);
      case CustomBlending:
        this.constant(m.blendColor, m.blendAlpha);
        return this.mix(
          EQUATION[m.blendEquation - 100]!,
          EQUATION[(m.blendEquationAlpha ?? m.blendEquation) - 100]!,
          factor(m.blendSrc),
          factor(m.blendDst),
          factor(m.blendSrcAlpha ?? m.blendSrc),
          factor(m.blendDstAlpha ?? m.blendDst),
        );
    }
  }

  /** `mirrored`: the object is turned inside out by a negative scale, so its front faces run the other way round. */
  material(m: Material, side: Side, mirrored: boolean): void {
    const { gl } = this;
    this.enable(gl.CULL_FACE, side !== DoubleSide);
    const clockwise = (side === BackSide) !== mirrored;
    if (this.clockwise !== clockwise) gl.frontFace((this.clockwise = clockwise) ? gl.CW : gl.CCW);
    this.blend(m);
    const { color, depth, stencil } = this.buffers;
    depth.setTest(m.depthTest);
    depth.setFunc(m.depthFunc);
    depth.setMask(m.depthWrite);
    color.setMask(m.colorWrite);
    stencil.setTest(m.stencilWrite);
    if (m.stencilWrite) {
      stencil.setMask(m.stencilWriteMask);
      stencil.setFunc(m.stencilFunc, m.stencilRef, m.stencilFuncMask);
      stencil.setOp(m.stencilFail, m.stencilZFail, m.stencilZPass);
    }
    this.enable(gl.POLYGON_OFFSET_FILL, m.polygonOffset);
    const { offset } = this;
    if (m.polygonOffset && (offset[0] !== m.polygonOffsetFactor || offset[1] !== m.polygonOffsetUnits))
      gl.polygonOffset((offset[0] = m.polygonOffsetFactor), (offset[1] = m.polygonOffsetUnits));
    this.enable(gl.SAMPLE_ALPHA_TO_COVERAGE, m.alphaToCoverage);
  }
}

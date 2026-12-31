type GL = WebGL2RenderingContext;

const DEPTH = [0x0200, 0x0207, 0x0201, 0x0203, 0x0202, 0x0206, 0x0204, 0x0205];

/** One of the three things that are kept for every point of a picture. */
abstract class Buffer {
  protected locked = false;
  constructor(protected readonly gl: GL) {}

  /** While it is locked, no material has a say in whether it is written. An effect that draws only a mask needs that. */
  setLocked(locked: boolean): void {
    this.locked = locked;
  }
}

/** The colours. */
export class ColourBuffer extends Buffer {
  private mask = true;
  private readonly blank = [0, 0, 0, 0];

  setMask(on: boolean): void {
    if (this.locked || this.mask === on) return;
    this.mask = on;
    this.gl.colorMask(on, on, on, on);
  }
  /** What a clear fills the picture with. */
  setClear(r: number, g: number, b: number, a: number, premultiplied = false): void {
    if (premultiplied) return this.setClear(r * a, g * a, b * a, a);
    const { blank } = this;
    if (blank[0] === r && blank[1] === g && blank[2] === b && blank[3] === a) return;
    this.gl.clearColor((blank[0] = r), (blank[1] = g), (blank[2] = b), (blank[3] = a));
  }
  /** Back to how a new context begins, whatever somebody else has set. */
  reset(): void {
    this.locked = false;
    this.mask = true;
    this.gl.colorMask(true, true, true, true);
    this.gl.clearColor(0, 0, 0, 0);
    this.blank.fill(0);
  }
}

/** How far away everything is. */
export class DepthBuffer extends Buffer {
  private mask = true;
  private func = 0x0201;
  private blank = 1;

  constructor(
    gl: GL,
    private readonly enable: (what: number, on: boolean) => void,
  ) {
    super(gl);
  }

  /** Whether nearer things hide farther ones. */
  setTest(on: boolean): void {
    this.enable(this.gl.DEPTH_TEST, on);
  }
  setMask(on: boolean): void {
    if (this.locked || this.mask === on) return;
    this.gl.depthMask((this.mask = on));
  }
  /** One of the constants from `NeverDepth` to `NotEqualDepth`. */
  setFunc(name: number): void {
    const func = DEPTH[name] ?? 0x0203;
    if (this.func !== func) this.gl.depthFunc((this.func = func));
  }
  setClear(depth: number): void {
    if (this.blank !== depth) this.gl.clearDepth((this.blank = depth));
  }
  /** Distances always run from 0 at the near side to 1 at the far one here. */
  getReversed(): boolean {
    return false;
  }
  setReversed(_: boolean): void {}
  reset(): void {
    const { gl } = this;
    this.locked = false;
    gl.depthMask((this.mask = true));
    gl.depthFunc((this.func = gl.LESS));
    gl.clearDepth((this.blank = 1));
  }
}

/** Marks, by which later things are drawn only in some places. All numbers are those of WebGL. */
export class StencilBuffer extends Buffer {
  private mask = 0xffffffff;
  private func = 0x0207;
  private ref = 0;
  private funcMask = 0xffffffff;
  private fail = 0x1e00;
  private zFail = 0x1e00;
  private zPass = 0x1e00;
  private blank = 0;

  constructor(
    gl: GL,
    private readonly enable: (what: number, on: boolean) => void,
  ) {
    super(gl);
  }

  setTest(on: boolean): void {
    if (!this.locked) this.enable(this.gl.STENCIL_TEST, on);
  }
  /** Which bits of a mark may be written. */
  setMask(mask: number): void {
    if (this.locked || this.mask === mask) return;
    this.gl.stencilMask((this.mask = mask));
  }
  /** Which mark lets a point be drawn. */
  setFunc(func: number, ref: number, mask: number): void {
    if (this.func === func && this.ref === ref && this.funcMask === mask) return;
    this.gl.stencilFunc((this.func = func), (this.ref = ref), (this.funcMask = mask));
  }
  /** What becomes of the mark: when it forbids to draw, when something nearer hides the point, and when it is drawn. */
  setOp(fail: number, zFail: number, zPass: number): void {
    if (this.fail === fail && this.zFail === zFail && this.zPass === zPass) return;
    this.gl.stencilOp((this.fail = fail), (this.zFail = zFail), (this.zPass = zPass));
  }
  setClear(mark: number): void {
    if (this.blank !== mark) this.gl.clearStencil((this.blank = mark));
  }
  reset(): void {
    const { gl } = this;
    this.locked = false;
    gl.stencilMask((this.mask = 0xffffffff));
    gl.stencilFunc((this.func = gl.ALWAYS), (this.ref = 0), (this.funcMask = 0xffffffff));
    gl.stencilOp((this.fail = gl.KEEP), (this.zFail = gl.KEEP), (this.zPass = gl.KEEP));
    gl.clearStencil((this.blank = 0));
  }
}

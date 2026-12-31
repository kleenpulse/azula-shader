import { places } from "../objects/places.ts";
import type { State } from "./state.ts";

type GL = WebGL2RenderingContext;
type Numbers = Float32Array | Uint32Array | Uint16Array;

/** So many places stand in one line of a table. The shaders count with the same number. */
export const LINE = 1024;
/** So many bones do, each with twelve numbers: the rows of a matrix without the last one, which is the same for all. */
export const BONES = Math.floor((LINE * 4) / 12);

/** How the card keeps so many numbers of a kind in one place: R16UI, R32UI, RG32UI, RGBA32F. */
const KEPT: Record<string, [internal: number, format: number, type: number]> = {
  Uint16Array1: [0x8234, 0x8d94, 0x1403],
  Uint32Array1: [0x8236, 0x8d94, 0x1405],
  Uint32Array2: [0x823c, 0x8228, 0x1405],
  Float32Array4: [0x8814, 0x1908, 0x1406],
};

/** A picture on the card that is read place by place and never looked at: `lines` lines of `LINE` places. */
export class Sheet<T extends Numbers = Numbers> {
  texture: WebGLTexture | null = null;
  lines = 0;
  readonly wide: number;
  private readonly kept: (typeof KEPT)[string];

  constructor(
    private readonly gl: GL,
    private readonly state: State,
    name: string,
    /** How many numbers stand in one place. */
    each: 1 | 2 | 4,
  ) {
    this.wide = LINE * each;
    this.kept = KEPT[name + each]!;
  }

  /** Begins anew with so many lines. Nobody knows what is in them. */
  open(lines: number): void {
    const { gl, state } = this;
    this.dispose();
    this.lines = lines;
    this.texture = gl.createTexture()!;
    state.handle(gl.TEXTURE_2D, this.texture);
    gl.texStorage2D(gl.TEXTURE_2D, 1, this.kept[0], LINE, lines);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  }

  /** Sends some lines of a list that is as wide as the sheet. */
  write(from: T, first: number, lines: number): void {
    const { gl, state } = this;
    const [, format, type] = this.kept;
    state.handle(gl.TEXTURE_2D, this.texture!);
    // What a picture before this one may have left behind would turn the numbers upside down.
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, first, LINE, lines, format, type, from, first * this.wide);
  }

  dispose(): void {
    if (!this.texture) return;
    this.state.gone(this.texture);
    this.gl.deleteTexture(this.texture);
    this.texture = null;
    this.lines = 0;
  }
}

/**
 * A long list of numbers for the shaders, far longer than uniforms could be. Only the lines that have changed since the last time are
 * sent.
 */
export class Table<T extends Numbers = Numbers> {
  /** Fill this in after `room`, then `send` it. */
  numbers: T;
  private sent: T;
  private owed = 0;
  private readonly sheet: Sheet<T>;

  constructor(
    gl: GL,
    state: State,
    private readonly Kind: new (length: number) => T,
    each: 1 | 2 | 4,
  ) {
    this.sheet = new Sheet(gl, state, Kind.name, each);
    this.numbers = new Kind(this.sheet.wide);
    this.sent = new Kind(0);
  }

  /** The picture, as soon as something has been sent. */
  get texture(): WebGLTexture | null {
    return this.sheet.texture;
  }

  /** Makes sure that so many numbers fit in. What has been filled in stays. */
  room(count: number): T {
    const { wide } = this.sheet;
    if (count > this.numbers.length) {
      const more = new this.Kind(Math.max(Math.ceil(count / wide), (this.numbers.length / wide) * 2) * wide);
      more.set(this.numbers as never);
      this.numbers = more;
    }
    return this.numbers;
  }

  /** The first `count` numbers are ready. They are only sent when somebody asks for them with `settle`: what is drawn alone does without. */
  owe(count: number): void {
    this.owed = count;
  }
  settle(): void {
    const { owed } = this;
    if (owed === 0) return;
    this.owed = 0;
    this.send(owed);
  }

  /** Brings the first `count` numbers to the card. Says whether any of them is not what it was. */
  send(count: number): boolean {
    const { numbers, sent, sheet } = this;
    const { wide } = sheet;
    const lines = Math.max(Math.ceil(count / wide), 1);
    if (lines > sheet.lines) {
      sheet.open(Math.max(lines, sheet.lines * 2));
      this.sent = new this.Kind(sheet.lines * wide);
      this.sent.set(numbers.subarray(0, lines * wide) as never);
      sheet.write(numbers, 0, lines);
      return true;
    }
    let from = 0;
    while (from < count && numbers[from] === sent[from]) from++;
    if (from >= count) return false;
    let to = count - 1;
    while (numbers[to] === sent[to]) to--;
    const first = Math.floor(from / wide);
    const last = Math.floor(to / wide);
    sent.set(numbers.subarray(first * wide, (last + 1) * wide) as never, first * wide);
    sheet.write(numbers, first, last - first + 1);
    return true;
  }
}

/** A list that all renderers share, with the time at which each of its lines was written. The clock is that of `Places`. */
export interface Shared {
  readonly numbers: Float32Array;
  readonly rows: Float64Array;
  /** How many items there are. */
  readonly count: number;
}

/** What a card knows of such a list. Only the lines are sent that have been written since the last time. */
export class Atlas {
  private readonly sheet: Sheet<Float32Array>;
  /** Until when it has heard about everything. */
  private until = 0;

  constructor(
    gl: GL,
    state: State,
    private readonly from: Shared,
    /** So many items stand in one line. */
    private readonly across: number,
  ) {
    this.sheet = new Sheet(gl, state, "Float32Array", 4);
  }
  get texture(): WebGLTexture | null {
    return this.sheet.texture;
  }

  send(): void {
    const { sheet, across } = this;
    const { count } = this.from;
    if (count === 0) return;
    const { numbers, rows } = this.from;
    const used = Math.ceil(count / across);
    let since = this.until;
    this.until = places.look();
    if (sheet.lines !== numbers.length / sheet.wide) {
      sheet.open(numbers.length / sheet.wide);
      since = -1;
    }
    for (let i = 0; i < used; i++) {
      if (rows[i]! <= since) continue;
      // To send a few rows too many costs less than to begin again.
      let last = i;
      for (let k = i + 1; k < used && k <= last + 4; k++) if (rows[k]! > since) last = k;
      sheet.write(numbers, i, last - i + 1);
      i = last;
    }
  }
}

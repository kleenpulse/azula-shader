import { AlwaysDepth, DoubleSide } from "../constants.ts";
import { MeshDepthMaterial } from "../materials/kinds.ts";
import { Vector4 } from "../math/vector4.ts";
import { PerspectiveCamera, type Camera } from "../objects/camera.ts";
import { WIPE_FRAGMENT, WIPE_VERTEX } from "../shaders/tiles.ts";
import type { Stroke } from "./ledger.ts";
import type { Program, Programs } from "./programs.ts";
import { codeOf } from "./squares.ts";
import type { State } from "./state.ts";
import { Table } from "./table.ts";

type GL = WebGL2RenderingContext;

/** So many numbers stand in the table for each tile. */
const ROW = 16;
/** What is to the right and what is above for somebody who looks along x, against x, along y and so on. The shaders know them too. */
const FACES = [
  [0, 0, 1, 0, 1, 0],
  [0, 0, -1, 0, 1, 0],
  [1, 0, 0, 0, 0, 1],
  [1, 0, 0, 0, 0, -1],
  [-1, 0, 0, 0, 1, 0],
  [1, 0, 0, 0, 1, 0],
] as const;

/** What one lamp sees: from where, from how near to how far away, and on which tiles it is drawn. */
export interface Outlook {
  x: number;
  y: number;
  z: number;
  near: number;
  far: number;
  /** The numbers of its tiles in `Squares`, one for each direction, or -1 where nothing is to be seen. All have one size. */
  readonly tiles: Int32Array;
  level: number;
  /** How much of a tile a quarter of the way round takes up. The rest is a little of what is in the next direction. */
  narrow: number;
}

/** What the renderer does for the shadows. */
export interface Hand {
  /** From now on everything is drawn as this camera sees it, or into tiles, which have cameras of their own. */
  around(camera: Camera, list: Table<Uint32Array>, tiled: boolean): void;
  stroke(stroke: Stroke): void;
  /** Gives a program its tables. */
  dress(program: Program): void;
}

const view = new Vector4();
/** What the tiles are emptied with. */
const nothing = Object.assign(new MeshDepthMaterial(), { depthFunc: AlwaysDepth });

/** One large map of distances, and how things are drawn into the tiles on it. */
export class TileMap {
  texture: WebGLTexture | null = null;
  /** How many points it has in each direction. */
  side = 0;
  /** The cameras of the tiles that are being drawn. */
  readonly cameras: Table<Float32Array>;
  private frame: WebGLFramebuffer | null = null;
  private wiring: WebGLVertexArrayObject | null = null;
  private wipe: Program | null = null;
  private readonly eye = new PerspectiveCamera();

  constructor(
    private readonly gl: GL,
    private readonly state: State,
    private readonly programs: Programs,
    private readonly hand: Hand,
    /** Whether the card can cut things off at the edge of a tile. */
    private readonly clips: boolean,
  ) {
    this.cameras = new Table(gl, state, Float32Array, 4);
    this.eye.matrixAutoUpdate = false;
  }

  /** Begins a new one. Nothing is on it that anybody has drawn. */
  open(side: number): void {
    const { gl, state } = this;
    if (this.texture) {
      state.gone(this.texture);
      state.gone(this.frame!);
      gl.deleteTexture(this.texture);
      gl.deleteFramebuffer(this.frame);
    }
    this.side = side;
    const { TEXTURE_2D } = gl;
    this.texture = gl.createTexture()!;
    state.handle(TEXTURE_2D, this.texture);
    gl.texStorage2D(TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, side, side);
    // The card compares by itself, and mixes the answers of four neighbours.
    gl.texParameteri(TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE);
    gl.texParameteri(TEXTURE_2D, gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL);
    for (const filter of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(TEXTURE_2D, filter, gl.LINEAR);
    for (const wrap of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(TEXTURE_2D, wrap, gl.CLAMP_TO_EDGE);
    this.frame = gl.createFramebuffer()!;
    state.into(this.frame);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, TEXTURE_2D, this.texture, 0);
    gl.drawBuffers([gl.NONE]);
    gl.readBuffer(gl.NONE);
  }

  /** Draws the tiles of some lamps: `strokes` whose entries know their tiles, and single things, each with the number of its tile. */
  paint(outlooks: readonly Outlook[], strokes: readonly Stroke[], singles: readonly [Stroke, number][], list: Table<Uint32Array>, camera: Camera): void {
    const { gl, state, side, hand } = this;
    this.describe(outlooks);
    this.wipe ??= this.programs.get("tiles", WIPE_VERTEX, WIPE_FRAGMENT);
    if (!this.wipe.works) return;
    state.into(this.frame);
    state.viewport(view.set(0, 0, side, side));
    state.scissor(false, view);
    state.use(this.wipe.gl);
    hand.dress(this.wipe);
    state.arrays((this.wiring ??= gl.createVertexArray()));
    state.material(nothing, DoubleSide, false);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, outlooks.length * 6);
    this.cut(true);
    hand.around(camera, list, true);
    for (const stroke of strokes) hand.stroke(stroke);
    this.cut(false);
    for (const [stroke, tile] of singles) this.single(stroke, tile, list);
  }
  private cut(on: boolean): void {
    if (this.clips) for (let i = 0; i < 4; i++) this.state.enable(0x3000 + i, on);
  }

  /** Writes down the cameras of their tiles. */
  private describe(outlooks: readonly Outlook[]): void {
    const count = outlooks.length * 6 * ROW;
    const to = this.cameras.room(count);
    let line = 0;
    for (const { x, y, z, near, far, tiles, level, narrow } of outlooks)
      for (let i = 0; i < 6; i++, line += ROW) {
        to[line] = x;
        to[line + 1] = y;
        to[line + 2] = z;
        to[line + 3] = narrow;
        // What the card leaves of a place, whose numbers are less exact.
        to[line + 4] = x - Math.fround(x);
        to[line + 5] = y - Math.fround(y);
        to[line + 6] = z - Math.fround(z);
        to[line + 7] = tiles[i]! < 0 ? -1 : codeOf(level, tiles[i]!);
        const face = FACES[i]!;
        for (let c = 0; c < 3; c++) {
          to[line + 8 + c] = face[c]!;
          to[line + 12 + c] = face[c + 3]!;
        }
        to[line + 11] = -(far + near) / (far - near);
        to[line + 15] = (-2 * far * near) / (far - near);
      }
    this.cameras.send(count);
  }

  /** Something that cannot be drawn with others, as a camera sees it that has nothing but its tile. */
  private single(stroke: Stroke, tile: number, list: Table<Uint32Array>): void {
    const { state, side, eye, hand } = this;
    const n = this.cameras.numbers;
    const line = tile * ROW;
    const code = n[line + 7]!;
    if (code < 0) return;
    const wide = side >> (code >> 14);
    view.set((code & 127) * wide, ((code >> 7) & 127) * wide, wide, wide);
    state.viewport(view);
    state.scissor(true, view);
    const narrow = n[line + 3]!;
    eye.projectionMatrix.set(narrow, 0, 0, 0, 0, narrow, 0, 0, 0, 0, n[line + 11]!, n[line + 15]!, 0, 0, -1, 0);
    const [rx, ry, rz, ux, uy, uz] = FACES[tile % 6]!;
    // prettier-ignore
    eye.matrix.set(
      rx, ux, ry * uz - rz * uy, n[line]! + n[line + 4]!,
      ry, uy, rz * ux - rx * uz, n[line + 1]! + n[line + 5]!,
      rz, uz, rx * uy - ry * ux, n[line + 2]! + n[line + 6]!,
      0, 0, 0, 1,
    );
    eye.updateMatrixWorld(true);
    hand.around(eye, list, false);
    hand.stroke(stroke);
  }
}

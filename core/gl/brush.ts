import type { BufferGeometry, InstancedBufferGeometry } from "../geometry/geometry.ts";
import type { InstancedMesh } from "../objects/instancedmesh.ts";
import type { AnyDrawable, Crowd } from "./crowd.ts";
import type { Stroke } from "./ledger.ts";
import type { Uniforms } from "./uniforms.ts";
import type { Wiring } from "./vertices.ts";

type GL = WebGL2RenderingContext;

export interface Drawn {
  calls: number;
  /** How many things that were. A crowd is one call. */
  things: number;
  triangles: number;
  points: number;
  lines: number;
}

const TRIANGLES = 4;
const LINES = 1;
const LINE_LOOP = 2;
const POINTS = 0;
const UNSIGNED_INT = 0x1405;

/** Which corners of a thing are drawn. */
let begin = 0;
let corners = 0;
function measure({ index, drawRange, attributes }: BufferGeometry, { group }: Crowd): boolean {
  let to = drawRange.start + drawRange.count;
  begin = Math.max(drawRange.start, 0);
  if (group) {
    begin = Math.max(begin, group.start);
    to = Math.min(to, group.start + group.count);
  }
  corners = Math.min(to, index?.count ?? attributes.position?.count ?? Infinity) - begin;
  return corners > 0 && corners < Infinity;
}

/** Gives the orders to draw, once everything is set up, and counts what is drawn. */
export class Brush {
  /** Draws many shapes with one order. Not every browser has it. */
  readonly many: WEBGL_multi_draw | null;

  constructor(
    private readonly gl: GL,
    private readonly drawn: Drawn,
  ) {
    this.many = gl.getExtension("WEBGL_multi_draw");
  }

  private count(mode: number, corners: number, times: number): void {
    const { drawn } = this;
    if (mode === TRIANGLES) drawn.triangles += (corners / 3) * times;
    else if (mode === POINTS) drawn.points += corners * times;
    else drawn.lines += (mode === LINES ? corners / 2 : mode === LINE_LOOP ? corners : corners - 1) * times;
  }

  /** One thing, with all the copies that it may have of itself. */
  thing(object: AnyDrawable, geometry: BufferGeometry, crowd: Crowd, { index, instances }: Wiring): void {
    if (!measure(geometry, crowd)) return;
    const { gl, drawn } = this;
    const { mode } = crowd;
    let times = 1;
    let copies = true;
    if ((object as InstancedMesh).isInstancedMesh) times = (object as InstancedMesh).count;
    else if ((geometry as InstancedBufferGeometry).isInstancedBufferGeometry) times = Math.min((geometry as InstancedBufferGeometry).instanceCount, instances);
    else copies = false;
    if (!(times > 0 && times < Infinity)) return;
    drawn.calls++;
    drawn.things++;
    this.count(mode, corners, times);
    if (index) {
      if (copies) gl.drawElementsInstanced(mode, corners, index.type, begin * index.bytes, times);
      else gl.drawElements(mode, corners, index.type, begin * index.bytes);
    } else if (copies) gl.drawArraysInstanced(mode, begin, corners, times);
    else gl.drawArrays(mode, begin, corners);
  }

  /** One thing whose shape is in the stock. */
  piece({ stock, mode }: Crowd, piece: number): void {
    const corners = stock!.counts[piece]!;
    if (!corners) return;
    this.drawn.calls++;
    this.drawn.things++;
    this.count(mode, corners, 1);
    this.gl.drawElements(mode, corners, UNSIGNED_INT, stock!.starts[piece]!);
  }

  /** A stroke that is drawn in one go. Whoever is in it looks up in a list where it is. */
  stroke({ crowd, runs, run, shapes, first, count }: Stroke, { index }: Wiring, uniforms: Uniforms): void {
    const { gl, many, drawn } = this;
    const { stock, mode } = crowd;
    let type = UNSIGNED_INT;
    if (!stock) {
      if (!measure(crowd.geometry, crowd)) return;
      type = index?.type ?? 0;
      runs.corners[run] = corners;
      runs.starts[run] = begin * (index?.bytes ?? 1);
    }
    const { corners: all, starts, times, firsts } = runs;
    drawn.things += count;
    for (let r = run; r < run + shapes; r++) this.count(mode, all[r]!, times[r]!);
    if (many) {
      drawn.calls++;
      uniforms.stand(first + count);
      if (type) many.multiDrawElementsInstancedWEBGL(mode, all, run, type, starts, run, times, run, shapes);
      else many.multiDrawArraysInstancedWEBGL(mode, starts, run, all, run, times, run, shapes);
      return;
    }
    for (let r = run; r < run + shapes; r++) {
      drawn.calls++;
      uniforms.stand(firsts[r]!);
      if (type) gl.drawElementsInstanced(mode, all[r]!, type, starts[r]!, times[r]!);
      else gl.drawArraysInstanced(mode, starts[r]!, all[r]!, times[r]!);
    }
  }
}

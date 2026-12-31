import type { UniformsGroup } from "../uniform.ts";

type GL = WebGL2RenderingContext;

/** Where a value lies in a block, in steps of four bytes: how many numbers, in how many columns, and from one column to the next. */
interface Place {
  at: number;
  rows: number;
  columns: number;
  step: number;
  whole: boolean;
}
interface Block {
  bytes: number;
  places: Place[];
  /** Under which number the shader looks for it. */
  point: number;
}
interface Memory {
  buffer: WebGLBuffer;
  /** What the card has, and what it should have. Whole numbers and broken ones are two ways to look at the same bytes. */
  now: Int32Array;
  next: Int32Array;
  broken: Float32Array;
}

/** What each type in a shader is made of: numbers in a column, columns, and whether they are whole numbers. */
// prettier-ignore
const TYPES: Record<number, [rows: number, columns: number, whole?: boolean]> = {
  0x1406: [1, 1], 0x8b50: [2, 1], 0x8b51: [3, 1], 0x8b52: [4, 1],
  0x1404: [1, 1, true], 0x8b53: [2, 1, true], 0x8b54: [3, 1, true], 0x8b55: [4, 1, true],
  0x1405: [1, 1, true], 0x8dc6: [2, 1, true], 0x8dc7: [3, 1, true], 0x8dc8: [4, 1, true],
  0x8b56: [1, 1, true], 0x8b57: [2, 1, true], 0x8b58: [3, 1, true], 0x8b59: [4, 1, true],
  0x8b5a: [2, 2], 0x8b5b: [3, 3], 0x8b5c: [4, 4],
};

const numbersOf = (value: unknown): ArrayLike<number> => {
  if (typeof value !== "object" || value === null) return [Number(value)];
  const { elements, toArray } = value as { elements?: ArrayLike<number>; toArray?(): number[] };
  return elements ?? (toArray ? toArray.call(value) : (value as ArrayLike<number>));
};

/**
 * Values that several shaders share: the `uniformsGroups` of their materials. They lie in memory of their own on the card and are sent there only
 * when one of them has changed, however many shaders read them. Where in it each value lies, the card is asked.
 */
export class Groups {
  private readonly blocks = new WeakMap<WebGLProgram, Map<string, Block | null>>();
  private readonly memories = new WeakMap<UniformsGroup, Memory>();

  constructor(private readonly gl: GL) {}

  /** Hands a shader its groups, each to the block with its name. */
  lend(program: WebGLProgram, groups: readonly UniformsGroup[]): void {
    const { gl } = this;
    groups.forEach((group, point) => {
      const block = this.block(program, group.name);
      if (!block) return;
      const memory = this.memory(group, block.bytes);
      write(group, block.places, memory);
      const { buffer, now, next } = memory;
      gl.bindBufferBase(gl.UNIFORM_BUFFER, point, buffer);
      if (next.some((n, i) => n !== now[i])) {
        gl.bufferSubData(gl.UNIFORM_BUFFER, 0, next);
        now.set(next);
      }
      if (block.point === point) return;
      block.point = point;
      gl.uniformBlockBinding(program, gl.getUniformBlockIndex(program, group.name), point);
    });
  }

  private block(program: WebGLProgram, name: string): Block | null {
    let known = this.blocks.get(program);
    if (!known) this.blocks.set(program, (known = new Map()));
    let block = known.get(name);
    if (block === undefined) known.set(name, (block = this.ask(program, name)));
    return block;
  }
  private ask(program: WebGLProgram, name: string): Block | null {
    const { gl } = this;
    const index = gl.getUniformBlockIndex(program, name);
    if (index === gl.INVALID_INDEX) return null;
    const members = [...(gl.getActiveUniformBlockParameter(program, index, gl.UNIFORM_BLOCK_ACTIVE_UNIFORM_INDICES) as Uint32Array)];
    const [offsets, strides, steps, types, lengths] = [
      gl.UNIFORM_OFFSET,
      gl.UNIFORM_ARRAY_STRIDE,
      gl.UNIFORM_MATRIX_STRIDE,
      gl.UNIFORM_TYPE,
      gl.UNIFORM_SIZE,
    ].map((what) => gl.getActiveUniforms(program, members, what) as number[]);
    const places = members.flatMap((_, i) => {
      const [rows, columns, whole = false] = TYPES[types![i]!]!;
      return Array.from({ length: lengths![i]! }, (_, k) => ({ at: (offsets![i]! + k * strides![i]!) / 4, rows, columns, step: steps![i]! / 4, whole }));
    });
    places.sort((a, b) => a.at - b.at);
    return { bytes: gl.getActiveUniformBlockParameter(program, index, gl.UNIFORM_BLOCK_DATA_SIZE) as number, places, point: -1 };
  }

  private memory(group: UniformsGroup, bytes: number): Memory {
    const { gl } = this;
    const old = this.memories.get(group);
    if (old && old.now.byteLength >= bytes) return old;
    if (old) gl.deleteBuffer(old.buffer);
    else
      group.addEventListener("dispose", () => {
        gl.deleteBuffer(this.memories.get(group)?.buffer ?? null);
        this.memories.delete(group);
      });
    const buffer = gl.createBuffer()!;
    gl.bindBuffer(gl.UNIFORM_BUFFER, buffer);
    gl.bufferData(gl.UNIFORM_BUFFER, bytes, group.usage);
    const next = new Int32Array(bytes / 4);
    const memory = { buffer, now: new Int32Array(bytes / 4), next, broken: new Float32Array(next.buffer) };
    this.memories.set(group, memory);
    return memory;
  }
}

/** Every value to its place, in the order in which they have been added, which is that of the block. A long list of numbers fills several places. */
function write({ uniforms }: UniformsGroup, places: readonly Place[], { next, broken }: Memory): void {
  let n = 0;
  for (const { value } of uniforms.flat())
    for (const one of Array.isArray(value) ? value : [value]) {
      const numbers = numbersOf(one);
      for (let from = 0; from < numbers.length && n < places.length; n++) {
        const { at, rows, columns, step, whole } = places[n]!;
        const into = whole ? next : broken;
        for (let i = 0; i < rows * columns; i++) into[at + Math.floor(i / rows) * step + (i % rows)] = numbers[from + i] ?? 0;
        from += rows * columns;
      }
    }
}

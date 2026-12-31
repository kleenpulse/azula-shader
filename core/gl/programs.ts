import { NAME } from "../name.ts";
import type { State } from "./state.ts";
import { Uniforms, type Tables } from "./uniforms.ts";
import { PLACES } from "./vertices.ts";

type GL = WebGL2RenderingContext;

/** One attribute that a program reads. A matrix takes a place for each of its columns. */
interface Input {
  name: string;
  location: number;
  columns: number;
  /** Declared as a whole number in the shader. */
  whole: boolean;
}
const COLUMNS: Record<number, number> = { 0x8b5a: 2, 0x8b5b: 3, 0x8b5c: 4 };
const WHOLE = new Set([0x1404, 0x8b53, 0x8b54, 0x8b55, 0x1405, 0x8dc6, 0x8dc7, 0x8dc8]);

/** Shows a complaint of the compiler with the lines it is about. */
function explain(log: string, source: string): string {
  const lines = source.split("\n");
  const around = new Set<number>();
  for (const [, at] of log.matchAll(/ERROR: \d+:(\d+)/g)) for (let i = Number(at) - 4; i <= Number(at) + 2; i++) around.add(i);
  const shown = lines.map((line, i) => `${String(i + 1).padStart(5)}  ${line}`).filter((_, i) => around.has(i + 1));
  return `${log.trim()}\n\n${shown.join("\n")}`;
}

/** Set `onShaderError` to be told of a shader that cannot be built, in place of the message on the console. */
export interface Debug {
  checkShaderErrors: boolean;
  onShaderError: ((gl: WebGL2RenderingContext, program: WebGLProgram, vertex: WebGLShader, fragment: WebGLShader) => void) | null;
}

export class Program {
  readonly gl: WebGLProgram;
  /** How many surfaces need it. */
  users = 0;
  /** Which attributes it reads and where. Programs with the same answer can share the wiring of a thing. */
  layout = "";
  inputs: Input[] = [];
  uniforms!: Uniforms;
  private checked: boolean | undefined;
  private readonly shaders: [WebGLShader, WebGLShader];

  constructor(
    private readonly context: GL,
    private readonly state: State,
    private readonly parallel: KHR_parallel_shader_compile | null,
    private readonly shelf: Tables,
    readonly name: string,
    readonly vertex: string,
    readonly fragment: string,
    /** It is only tried, and there is another way when it does not work. So nobody need hear about it. */
    private readonly tried: boolean,
    private readonly debug: Debug,
  ) {
    const gl = context;
    const shader = (type: number, source: string) => {
      const s = gl.createShader(type)!;
      gl.shaderSource(s, source);
      gl.compileShader(s);
      return s;
    };
    this.gl = gl.createProgram()!;
    this.shaders = [shader(gl.VERTEX_SHADER, vertex), shader(gl.FRAGMENT_SHADER, fragment)];
    for (const s of this.shaders) gl.attachShader(this.gl, s);
    for (const [attribute, place] of Object.entries(PLACES)) gl.bindAttribLocation(this.gl, place, attribute);
    gl.linkProgram(this.gl);
  }

  /** Whether the graphics card has finished building it. To use it earlier is no mistake, but everything waits for it then. */
  get finished(): boolean {
    return (
      this.checked !== undefined ||
      !this.parallel ||
      this.context.isContextLost() ||
      this.context.getProgramParameter(this.gl, this.parallel.COMPLETION_STATUS_KHR) === true
    );
  }

  /** Whether it can be used. A shader with a mistake in it is reported once, and what it should have drawn is left out. */
  get works(): boolean {
    return (this.checked ??= this.check());
  }

  private check(): boolean {
    const { context: gl, shaders } = this;
    const linked = gl.getProgramParameter(this.gl, gl.LINK_STATUS) as boolean;
    const { onShaderError } = this.debug;
    if (!linked && !this.tried && !gl.isContextLost() && onShaderError) onShaderError(gl, this.gl, ...shaders);
    else if (!linked && !this.tried && !gl.isContextLost()) {
      const [vertex, fragment] = shaders.map((s) => (gl.getShaderParameter(s, gl.COMPILE_STATUS) ? "" : (gl.getShaderInfoLog(s) ?? "")));
      const why = vertex
        ? `Vertex shader: ${explain(vertex, this.vertex)}`
        : fragment
          ? `Fragment shader: ${explain(fragment, this.fragment)}`
          : gl.getProgramInfoLog(this.gl);
      console.error(`${NAME}: the shader "${this.name}" cannot be used.\n${why}`);
    }
    for (const s of shaders) gl.deleteShader(s);
    if (!linked) return false;
    this.uniforms = new Uniforms(gl, this.gl, this.state, this.shelf);
    const count = gl.getProgramParameter(this.gl, gl.ACTIVE_ATTRIBUTES) as number;
    for (let i = 0; i < count; i++) {
      const { name, type } = gl.getActiveAttrib(this.gl, i)!;
      const location = gl.getAttribLocation(this.gl, name);
      // gl_VertexID and its like are listed too, but nobody hands them over.
      if (location >= 0) this.inputs.push({ name, location, columns: COLUMNS[type] ?? 1, whole: WHOLE.has(type) });
    }
    this.inputs.sort((a, b) => a.location - b.location);
    this.layout = this.inputs.map((i) => `${i.name}:${i.location}:${i.columns}${i.whole ? "i" : ""}`).join();
    return true;
  }
}

/** Builds programs. Surfaces whose shaders come out word for word the same share one. */
export class Programs {
  /** By the text of the vertex shader, then by that of the fragment shader. */
  private readonly all = new Map<string, Map<string, Program>>();
  private readonly parallel: KHR_parallel_shader_compile | null;

  constructor(
    private readonly gl: GL,
    private readonly state: State,
    private readonly info: { programs: Program[] },
    /** The tables that every shader may look things up in. */
    private readonly shelf: Tables = {},
    private readonly debug: Debug = { checkShaderErrors: true, onShaderError: null },
  ) {
    this.parallel = gl.getExtension("KHR_parallel_shader_compile");
  }

  get(name: string, vertex: string, fragment: string, tried = false): Program {
    let same = this.all.get(vertex);
    if (!same) this.all.set(vertex, (same = new Map()));
    let program = same.get(fragment);
    if (!program) {
      same.set(fragment, (program = new Program(this.gl, this.state, this.parallel, this.shelf, name, vertex, fragment, tried, this.debug)));
      this.info.programs.push(program);
    }
    program.users++;
    return program;
  }

  release(program: Program): void {
    if (--program.users > 0) return;
    const same = this.all.get(program.vertex)!;
    same.delete(program.fragment);
    if (!same.size) this.all.delete(program.vertex);
    this.state.gone(program.gl);
    this.gl.deleteProgram(program.gl);
    this.info.programs.splice(this.info.programs.indexOf(program), 1);
  }
}

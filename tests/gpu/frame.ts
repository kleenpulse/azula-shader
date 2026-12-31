/** What a check on the graphics card is given, how it says that something is wrong, and how one is run. */

export interface Place {
  /** A canvas of its own for every check, 64 by 64. Hand it to a renderer ... */
  readonly canvas: HTMLCanvasElement;
  /**
   * ... or draw on it by hand. The context is made when it is first asked for, without antialiasing, and `({ canvas, gl }) =>` asks at
   * once. A renderer that comes later has to take it as it is, so where that matters, ask with `place.gl` after the renderer.
   */
  readonly gl: WebGL2RenderingContext;
}

/** It fails by throwing. An error that it leaves behind in WebGL or writes with `console.error` counts as well. */
export type Check = (place: Place) => void | Promise<void>;
/** What a `*.gpu.ts` file exports as its default: the checks by a sentence that says what is true. */
export type Checks = Record<string, Check>;

export interface Result {
  file: string;
  name: string;
  pass: boolean;
  /** Why it failed. Empty when it passed. */
  message: string;
  ms: number;
}

/** The colour of a pixel of what has just been drawn, counted from the lower left corner: red, green, blue, alpha, 0 to 255. */
export function pixel(gl: WebGL2RenderingContext, x: number, y: number): number[] {
  const out = new Uint8Array(4);
  gl.readPixels(x, y, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, out);
  return [...out];
}

/** Throws unless each number is what is expected, give or take `tolerance`. */
export function near(actual: ArrayLike<number>, expected: ArrayLike<number>, tolerance = 0, what = "The numbers"): void {
  const good = actual.length === expected.length && Array.from(expected).every((n, i) => Math.abs(actual[i]! - n) <= tolerance);
  if (!good) throw new Error(`${what}: ${Array.from(actual).join(", ")} instead of ${Array.from(expected).join(", ")}${tolerance ? ` ± ${tolerance}` : ""}`);
}

const text = (e: unknown) => (e instanceof Error ? e.message || e.name : String(e));

/** Runs one check on a canvas and lets go of its graphics context afterwards. Gives null when it passed, or what is wrong. */
export async function run(check: Check, canvas: HTMLCanvasElement, limit = 20_000): Promise<string | null> {
  const place: Place = {
    canvas,
    get gl() {
      const gl = canvas.getContext("webgl2", { antialias: false });
      if (!gl) throw new Error("This browser gives no WebGL2 context.");
      return gl;
    },
  };
  const { error } = console;
  const said: string[] = [];
  console.error = (...words: unknown[]) => {
    said.push(words.map(text).join(" "));
    error(...words);
  };
  let clock: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<never>((_, fail) => {
    clock = setTimeout(() => fail(new Error(`It is still running after ${limit / 1000} s.`)), limit);
  });
  try {
    // The types forbid an answer, but the bundler does not read them.
    const answer: unknown = await Promise.race([check(place), late]);
    if (answer === false) return "It gave back false.";
    const gl = canvas.getContext("webgl2");
    const code = gl && !gl.isContextLost() ? gl.getError() : 0;
    if (code) return `It left the WebGL error 0x${code.toString(16)} behind.`;
    return said.length ? said.join("\n") : null;
  } catch (e) {
    return text(e);
  } finally {
    clearTimeout(clock);
    console.error = error;
    // A browser keeps only a few contexts alive, and waits long before it clears one away by itself.
    canvas.getContext("webgl2")?.getExtension("WEBGL_lose_context")?.loseContext();
  }
}

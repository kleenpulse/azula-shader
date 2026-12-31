/** Makes one script for the browser out of a TypeScript file and everything it imports. */
import { dirname, join, relative } from "node:path";
import type { BuildOutput, BunPlugin } from "bun";

/** Name of the finished files in dist/, before their endings. */
export const LIBRARY = "azula.shader";

/** The messages of a failed build with their places, and the line that each one is about. */
export function problems(out: BuildOutput, root: string): string {
  const errors = out.logs.filter(({ level }) => level === "error");
  const lines = (errors.length ? errors : out.logs).map(({ message, position }) => {
    if (!position) return message;
    const { file, line, column, lineText } = position;
    return `${relative(root, file).replaceAll("\\", "/")}:${line}:${column}  ${message}\n    ${lineText.trim()}`;
  });
  return lines.join("\n\n") || "The build failed without a word.";
}

/** Points every import of `index.ts`, the one door of the engine, at a finished file. Then nothing else of the engine may come in. */
const finished = (root: string, address: string): BunPlugin => ({
  name: "finished-library",
  setup(build) {
    const inside = (path: string) => relative(root, path).replaceAll("\\", "/");
    build.onResolve({ filter: /^\./ }, ({ path, importer }) => {
      const file = inside(join(dirname(importer), path));
      if (file === "index.ts") return { path: address, external: true };
      if (/^(?:core|azula)\//.test(file) && inside(importer).startsWith("examples/"))
        throw new Error(`${path} goes past index.ts, the one door of the engine.`);
      return undefined;
    });
  },
});

/**
 * The script for one TypeScript file, with its source map inside. `library` is the address of a finished library to use in
 * place of the sources. When there is something wrong with the code, `script` is empty and `trouble` says what.
 */
export async function bundle(file: string, root: string, library?: string): Promise<{ script: string; trouble: string }> {
  const out = await Bun.build({
    entrypoints: [file],
    root,
    target: "browser",
    sourcemap: "inline",
    plugins: library ? [finished(root, library)] : [],
    throw: false,
  });
  return out.success ? { script: await out.outputs[0]!.text(), trouble: "" } : { script: "", trouble: problems(out, root) };
}

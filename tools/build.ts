/**
 * Writes the finished library to dist/ (`bun run build`): one script that can be read, the same one made small, their source maps,
 * the types, and a package.json of its own. Nothing is written when anything is wrong, so an older dist/ stays what it was.
 */
import { cpSync, existsSync, readFileSync, rmSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import type { BunPlugin } from "bun";
import { LIBRARY, problems } from "./bundle.ts";
import { addresses, reaches } from "./scan.ts";

/** What goes along when it is there. Moving pictures stay behind, because one weighs more than the library: a still of the same name takes their place. */
const PAPERS = ["LICENSE", "NOTICE.md", "README.md", "docs"];

/** Whatever a finished file still wants from outside. */
function wants(path: string, text: string, files: Map<string, string>): string[] {
  const inside = (to: string | null) =>
    to !== null && /^\.\.?\//.test(to) && files.has(join(dirname(path), to).replaceAll("\\", "/").replace(/\.js$/, ".d.ts"));
  const imports = reaches(path, text).filter(({ kind, to }) => kind === "module" && !(path.endsWith(".d.ts") && inside(to)));
  return [...imports, ...addresses(path, text)].map(({ to, line }) => `${path}:${line} wants ${to ?? "something that is only known while it runs"}`);
}

/** The package.json for those who use the library. It says what ours says, without what only this project needs. */
function forOthers(ours: Record<string, unknown>): string {
  const { exports: _exports, scripts: _scripts, ...rest } = ours;
  const types = `./${LIBRARY}.d.ts`;
  const exports = {
    ".": { types, default: `./${LIBRARY}.js` },
    "./min": { types, default: `./${LIBRARY}.min.js` },
    "./package.json": "./package.json",
  };
  return `${JSON.stringify({ ...rest, main: `./${LIBRARY}.js`, types, exports }, null, 2)}\n`;
}

/** The small file goes without the comments that stand inside of shaders: for a bundler they are part of the text. */
const bare: BunPlugin = {
  name: "bare shaders",
  setup(to) {
    to.onLoad({ filter: /\.ts$/ }, ({ path }) => ({ contents: readFileSync(path, "utf8").replace(/^[ \t]*\/\/.*$/gm, ""), loader: "ts" }));
  },
};

/** Builds the library whose door is `root`/index.ts. Gives the sizes of its scripts in bytes. */
export async function build(root = join(import.meta.dir, ".."), out = join(root, "dist")): Promise<{ file: string; plain: number; gzip: number }[]> {
  const ours = JSON.parse(readFileSync(join(root, "package.json"), "utf8")) as Record<string, unknown>;
  const make = async (small: boolean) => {
    const made = await Bun.build({
      entrypoints: [join(root, "index.ts")],
      root,
      naming: `${LIBRARY}${small ? ".min" : ""}.js`,
      target: "browser",
      banner: `/*! ${String(ours.name)} ${String(ours.version)} */`,
      sourcemap: "linked",
      minify: small,
      plugins: small ? [bare] : [],
      // This also checks the types of everything that is built in.
      dts: !small,
      throw: false,
    });
    if (!made.success) throw new Error(problems(made, root));
    return made.outputs.filter(({ kind }) => kind !== "aot-source");
  };
  const files = new Map<string, string>();
  for (const f of [...(await make(false)), ...(await make(true))]) files.set(f.path.replaceAll("\\", "/").replace(/^\.\//, ""), await f.text());

  for (const name of [`${LIBRARY}.js.map`, `${LIBRARY}.min.js.map`]) {
    const map = JSON.parse(files.get(name)!) as { sources: string[]; sourcesContent: string[] };
    // Bun counts these paths from the folder that it was started in. Here they count from the project.
    map.sources = map.sources.map((path) => relative(root, resolve(path)).replaceAll("\\", "/"));
    // For the small one some lines were emptied, but none was taken out, so its map can show the sources as they are.
    map.sourcesContent = map.sources.map((path) => readFileSync(join(root, path), "utf8"));
    files.set(name, JSON.stringify(map));
  }

  const wrong = [...files].flatMap(([path, text]) => (path.endsWith(".map") ? [] : wants(path, text, files)));
  if (wrong.length) throw new Error(`The library does not stand alone.\n${wrong.join("\n")}`);

  rmSync(out, { recursive: true, force: true });
  files.set("package.json", forOthers(ours));
  for (const [path, text] of files) await Bun.write(join(out, path), text);
  for (const paper of PAPERS)
    if (existsSync(join(root, paper))) cpSync(join(root, paper), join(out, paper), { recursive: true, filter: (path) => !path.endsWith(".gif") });
  const front = join(out, "README.md");
  if (existsSync(front)) await Bun.write(front, readFileSync(front, "utf8").replace(/\b(docs\/[\w-]+)\.gif\b/g, "$1.jpg"));
  return [`${LIBRARY}.js`, `${LIBRARY}.min.js`].map((file) => {
    const text = files.get(file)!;
    return { file, plain: new Blob([text]).size, gzip: Bun.gzipSync(text, { level: 9 }).length };
  });
}

if (import.meta.main) {
  try {
    const kB = (bytes: number) => `${(bytes / 1000).toFixed(1)} kB`.padStart(10);
    for (const { file, plain, gzip } of await build()) console.log(`dist/${file.padEnd(24)}${kB(plain)}${kB(gzip)} gzip`);
  } catch (e) {
    console.error((e as Error).message);
    process.exit(1);
  }
}

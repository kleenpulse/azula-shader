/** The build, on a small library made up for the purpose, which is then used the way others would use it. */
import { afterAll, beforeAll, expect, test } from "bun:test";
import { existsSync, mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { build } from "../tools/build.ts";
import { reaches } from "../tools/scan.ts";

const base = mkdtempSync(join(tmpdir(), "azula-build-"));
const SETTINGS = {
  target: "ES2023",
  module: "ESNext",
  moduleResolution: "bundler",
  lib: ["ES2023", "DOM", "DOM.Iterable"],
  types: [],
  strict: true,
  noEmit: true,
  allowImportingTsExtensions: true,
  verbatimModuleSyntax: true,
};
const project = async (name: string, files: Record<string, string>) => {
  const root = join(base, name);
  const all = {
    "package.json": JSON.stringify({ name: "made-up", version: "1.2.3", type: "module", exports: { ".": "./index.ts" }, scripts: { test: "bun test" } }),
    "tsconfig.json": JSON.stringify({ compilerOptions: SETTINGS, include: ["index.ts", "core"] }),
    ...files,
  };
  for (const [path, text] of Object.entries(all)) await Bun.write(join(root, path), text);
  return root;
};
const GOOD = {
  "index.ts": 'export * from "./core/shape.ts";\nexport { SHADER, type Size } from "./core/size.ts";',
  "core/shape.ts":
    'import type { Size } from "./size.ts";\nimport { area } from "./size.ts";\n/** A thing with a size. */\nexport class Shape<T extends Size = Size> {\n  readonly isShape = true;\n  constructor(readonly size: T) {}\n  /** How much it covers. */\n  get area(): number {\n    return area(this.size);\n  }\n}',
  "core/size.ts":
    "export interface Size {\n  width: number;\n  height: number;\n}\n// A comment.\nexport const area = ({ width, height }: Size): number => width * height;\nexport const SHADER = `\n  // Not for the card.\n  void main() {}\n`;",
  "README.md": "# Made up\n![It moves](docs/moves.gif)",
  "docs/more.md": "# More",
  "docs/moves.gif": "a moving picture",
  "docs/moves.jpg": "a still of it",
  LICENSE: "Use it.",
};

let root = "";
let sizes: Awaited<ReturnType<typeof build>> = [];
beforeAll(async () => {
  root = await project("good", GOOD);
  await Bun.write(join(root, "dist/left-over.js"), "");
  sizes = await build(root);
});
afterAll(() => rmSync(base, { recursive: true, force: true }));

test("it writes the scripts, their maps, the types and the papers, and clears away what was there", () => {
  const files = readdirSync(join(root, "dist"), { recursive: true }).map((f) => f.replaceAll("\\", "/"));
  expect(files.sort()).toEqual([
    "LICENSE",
    "README.md",
    "azula.shader.d.ts",
    "azula.shader.js",
    "azula.shader.js.map",
    "azula.shader.min.js",
    "azula.shader.min.js.map",
    "core",
    "core/shape.d.ts",
    "core/size.d.ts",
    "docs",
    "docs/more.md",
    "docs/moves.jpg",
    "package.json",
  ]);
  expect(sizes.map((s) => s.file)).toEqual(["azula.shader.js", "azula.shader.min.js"]);
  expect(sizes[1]!.plain).toBeLessThan(sizes[0]!.plain);
  for (const { file, plain, gzip } of sizes) {
    expect(plain).toBe(Bun.file(join(root, "dist", file)).size);
    expect(gzip).toBeWithin(20, plain);
  }
});

test("a moving picture stays behind, and its still takes its place", async () => {
  expect(await Bun.file(join(root, "dist/README.md")).text()).toBe("# Made up\n![It moves](docs/moves.jpg)");
});

test.each(["azula.shader.js", "azula.shader.min.js"])("%s is one module that works by itself", async (file) => {
  const text = await Bun.file(join(root, "dist", file)).text();
  expect(text).toStartWith("/*! made-up 1.2.3 */");
  expect(text).toContain(`//# sourceMappingURL=${file}.map`);
  expect(reaches(file, text)).toEqual([]);
  const map = (await Bun.file(join(root, "dist", `${file}.map`)).json()) as { sources: string[]; sourcesContent: string[] };
  expect(map.sources.toSorted()).toEqual(["core/shape.ts", "core/size.ts"]);
  expect(map.sourcesContent.join()).toContain("// A comment.");
  // Comments in a shader are only words to a bundler. Whoever wants to read them has the other file.
  expect(text.includes("// Not for the card.")).toBe(file === "azula.shader.js");
  const library = (await import(join(root, "dist", file))) as { Shape: new (size: object) => { area: number; isShape: boolean } };
  expect(Object.keys(library).sort()).toEqual(["SHADER", "Shape"]);
  const shape = new library.Shape({ width: 2, height: 3 });
  expect([shape.area, shape.isShape]).toEqual([6, true]);
});

test("its package.json leads to the finished files and leaves out what only the project needs", async () => {
  const about = (await Bun.file(join(root, "dist/package.json")).json()) as {
    exports: Record<string, string | Record<string, string>>;
    types: string;
    main: string;
  };
  expect(about).toMatchObject({ name: "made-up", version: "1.2.3", type: "module" });
  expect(about).not.toHaveProperty("scripts");
  const files = [about.types, about.main, ...Object.values(about.exports).flatMap((e) => (typeof e === "string" ? [e] : Object.values(e)))];
  for (const file of files) expect(existsSync(join(root, "dist", file)), file).toBe(true);
});

test.each(["bundler", "nodenext"])("its types are there for a project that resolves modules like %s", async (moduleResolution) => {
  const compilerOptions = { ...SETTINGS, moduleResolution, module: moduleResolution === "nodenext" ? "nodenext" : "ESNext" };
  const user = await project(`user-${moduleResolution}`, {
    "package.json": '{ "name": "user", "type": "module" }',
    "tsconfig.json": JSON.stringify({ compilerOptions, include: ["index.ts"] }),
    "index.ts":
      'import { Shape, type Size } from "made-up";\nimport { Shape as Small } from "made-up/min";\nconst size: Size = { width: 1, height: 2 };\nexport const area: number = new Shape(size).area + new Small(size).area;\n// @ts-expect-error: a size has a height\nnew Shape({ width: 1 });',
  });
  for (const file of new Bun.Glob("**/*").scanSync(join(root, "dist"))) {
    await Bun.write(join(user, "node_modules/made-up", file), Bun.file(join(root, "dist", file)));
  }
  const check = Bun.spawnSync([process.execPath, "check"], { cwd: user, stdout: "pipe", stderr: "pipe" });
  expect(`${check.stdout.toString()}${check.stderr.toString()}`).toContain("No type errors");
  expect(check.exitCode).toBe(0);
});

const CDN = ["https:", "", "cdn.example.com"].join("/");
const DISK = ["D:", "models"].join("/");
const bad: [what: string, files: Record<string, string>, message: string | RegExp][] = [
  [
    "a type error",
    { "core/size.ts": `${GOOD["core/size.ts"]}\nexport const wrong: number = "text";` },
    /core\/size\.ts:11:14 .*not assignable to type 'number'/,
  ],
  ["a module that is not there", { "core/size.ts": `${GOOD["core/size.ts"]}\nexport * from "./gone.ts";` }, "./gone.ts"],
  ["a package that is not there", { "core/size.ts": `${GOOD["core/size.ts"]}\nexport * from "three";` }, "three"],
  ["a module of Node", { "core/shape.ts": `${GOOD["core/shape.ts"]}\n// @ts-ignore\nexport const load = () => import("node:fs");` }, /wants .*fs/],
  ["a file from the internet", { "core/shape.ts": `${GOOD["core/shape.ts"]}\nexport const load = () => fetch("${CDN}/a.glb");` }, `wants ${CDN}`],
  ["a file on the disk of one computer", { "core/shape.ts": `${GOOD["core/shape.ts"]}\nexport const load = () => fetch("${DISK}/a.glb");` }, `wants ${DISK}`],
];
test.each(bad)("it fails on %s and leaves the older files alone", async (what, files, message) => {
  const wrong = await project(what.replaceAll(" ", "-"), { ...GOOD, ...files, "dist/older.js": "still here" });
  await expect(build(wrong)).rejects.toThrow(message);
  expect(readdirSync(join(wrong, "dist"))).toEqual(["older.js"]);
});

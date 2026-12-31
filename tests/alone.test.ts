/** Proves that the project stands alone: nothing is installed, nothing is loaded from elsewhere, and every file can be read in one sitting. */
import { expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { addresses, isScript, reaches, tokens } from "../tools/scan.ts";

const ROOT = join(import.meta.dir, "..");
/** Folders that hold results, not sources. They are not part of the project. */
const MADE = /^(?:\.git|\.firecrawl|dist|out|site|brag-output.*)$/;
/** Pictures, models, sounds and tables. They are part of it, but no rule asks what is in them, and they can be large. */
const DATA = /(?:^|\/)(?:assets|baked)\/|\.(?:bin|gif|glb|hdr|ico|jpe?g|mp3|ogg|png|wasm|wav|webp|woff2?)$/;
const CODE = /\.(?:[cm]?[jt]sx?|css|html|svg|glsl)$/;
/** What runs in the browser. */
const ENGINE = /^(?:core|azula|examples)\/|^index\.ts$/;

/** The files of a project by their path, with "/" between folders. A folder nobody looks into ends with one. */
type Files = Map<string, string>;
/** Gives a line for everything that breaks the rule. */
type Rule = (files: Files) => string[];

function read(folder = "", files: Files = new Map()): Files {
  for (const entry of readdirSync(join(ROOT, folder), { withFileTypes: true })) {
    const path = folder + entry.name;
    if (!entry.isDirectory()) files.set(path, DATA.test(path) && !CODE.test(path) ? "" : readFileSync(join(ROOT, path), "utf8"));
    else if (entry.name === "node_modules") files.set(`${path}/`, "");
    else if (folder || !MADE.test(entry.name)) read(`${path}/`, files);
  }
  return files;
}

/** Imports of every kind, workers, `fetch`, `url(…)`, `src`: all of them stay inside the project. */
const strangers: Rule = (files) => {
  const out: string[] = [];
  for (const [path, text] of files) {
    // Somebody else's library can also be brought in as a copy.
    if (/\.(?:[cm]?jsx?|wasm)$/.test(path)) out.push(`${path} is no source: everything here is written in TypeScript`);
    if (!CODE.test(path)) continue;
    const engine = ENGINE.test(path);
    for (const { kind, to, line } of reaches(path, text)) {
      const say = (what: string) => out.push(`${path}:${line} ${what}`);
      if (to === null) {
        if (engine) say("imports something that is only known while it runs");
      } else if (kind === "address") {
        if (/^(?!data:|blob:)[a-z][\w+.-]*:|^\/\//i.test(to)) say(`loads ${to}`);
        else if (engine && to.startsWith("/")) say(`loads ${to}, which is only there when the page stands at the root of its host`);
      } else if (/^\.\.?\//.test(to)) {
        if (!files.has(join(dirname(path), to).replaceAll("\\", "/"))) say(`imports ${to}, which is not in the project`);
        else if (engine && !to.endsWith(".ts")) say(`imports ${to}, which is no TypeScript`);
      } else if (engine || !/^(?:bun|bun:test|node:[\w/]+)$/.test(to)) say(`imports ${to}`);
    }
  }
  return out;
};

/** No address on the internet and no place on the disk of one computer, except in comments and in what is written for people. */
const elsewhere: Rule = (files) =>
  [...files].flatMap(([path, text]) => {
    if (!CODE.test(path)) return [];
    // A tool may put an address together from a host that it only learns while it runs. The engine has no use for one at all.
    const found = addresses(path, text).filter(({ to }) => ENGINE.test(path) || !/^\w+:\/\/(?:$|\$\{)/.test(to));
    return found.map(({ to, line }) => `${path}:${line} ${to}`);
  });

/** Nothing that an installer reads or leaves behind. */
const installed: Rule = (files) => {
  const out: string[] = [];
  for (const [path, text] of files) {
    const name = path.slice(path.lastIndexOf("/", path.length - 2) + 1);
    if (
      /^(?:node_modules\/|bun\.lockb?|deno\.lock|package-lock\.json|npm-shrinkwrap\.json|yarn\.lock|pnpm-.*\.yaml|\.npmrc|\.yarnrc.*|\.gitmodules)$/.test(name)
    )
      out.push(path);
    if (name === "bunfig.toml" && /^\s*(?:preload|\[install)/m.test(text)) out.push(`${path} installs or loads something`);
    if (name !== "package.json" && name !== "tsconfig.json") continue;
    const settings = JSON.parse(text) as { scripts?: Record<string, string>; extends?: unknown; compilerOptions?: { types?: unknown[]; plugins?: unknown } };
    if (name === "package.json") {
      for (const key of Object.keys(settings)) if (/dependenc|^(?:overrides|resolutions|workspaces|catalogs?)$/i.test(key)) out.push(`${path} has "${key}"`);
      for (const [key, line] of Object.entries(settings.scripts ?? {}))
        if (/\b(?:bunx|npx|npm|pnpm|yarn|curl|wget)\b|\bbun (?:x|add|a|install|i)\b/.test(line)) out.push(`${path} fetches something in "${key}"`);
      // Without `types: []` the type checker takes in every package of types that it finds in a folder further up.
    } else if (settings.extends || settings.compilerOptions?.plugins || settings.compilerOptions?.types?.length !== 0) out.push(`${path} takes in packages`);
  }
  return out;
};

/** The engine runs in a browser, so it uses nothing that only Bun has. The type checker cannot tell: it knows both. */
const bound: Rule = (files) => {
  const out: string[] = [];
  for (const [path, text] of files) {
    if (!ENGINE.test(path) || !isScript(path)) continue;
    const code = tokens(text).filter((t) => t.kind !== "comment");
    code.forEach(({ kind, text: word }, i) => {
      if (kind !== "word") return;
      const next = (n: number) => code[i + n]?.text;
      if (/^(?:Bun|process|Buffer)$/.test(word) && next(-1) !== "." && next(1) === ".") out.push(`${path} uses ${word}`);
      if (word === "meta" && next(-2) === "import" && !/^(?:url|resolve)$/.test(next(2) ?? "")) out.push(`${path} uses import.meta.${next(2)}`);
    });
  }
  return out;
};

const long: Rule = (files) =>
  [...files].flatMap(([path, text]) => {
    const lines = text.trimEnd().split("\n").length;
    return lines > 400 && !DATA.test(path) && !/\.json$|(?:^|\/)LICENSE/.test(path) ? [`${path} has ${lines} lines`] : [];
  });

const misplaced: Rule = (files) => [...files.keys()].filter((path) => /(?:^|\/)src\//.test(path));

const project = read();
const rules: [title: string, rule: Rule][] = [
  ["nothing is imported or loaded from outside", strangers],
  ["nothing in the code leads to the internet or to one computer's disk", elsewhere],
  ["nothing is installed", installed],
  ["the engine needs no Bun", bound],
  ["no file is longer than 400 lines", long],
  ["there is no src folder", misplaced],
];
// They read every file there is, which can take a busy computer longer than the five seconds that a test usually has.
test.each(rules)(
  "%s",
  (_, rule) => {
    expect(rule(project)).toEqual([]);
  },
  30_000,
);

// Put together here, so that this file breaks no rule itself.
const CDN = ["https:", "", "cdn.example.com"].join("/");
const DISK = ["D:", "models"].join("/");

/** Each of them breaks the rule beside it once. */
const offenders: [rule: Rule, files: Record<string, string>][] = [
  [strangers, { "core/a.ts": 'import { Mesh } from "three";' }],
  [strangers, { "core/a.ts": 'import "three";' }],
  [strangers, { "core/a.ts": 'export * from "three";' }],
  [strangers, { "core/a.ts": 'import type { Mesh } from "three";' }],
  [strangers, { "core/a.ts": 'export type Kind = import("three").Mesh;' }],
  [strangers, { "core/a.ts": 'const three = await import("three");' }],
  [strangers, { "core/a.ts": "const three = await import(name);" }],
  [strangers, { "core/a.ts": 'const three = require("three");' }],
  [strangers, { "core/a.ts": 'const where = import.meta.resolve("three");' }],
  [strangers, { "core/a.ts": '/// <reference types="three" />' }],
  [strangers, { "core/a.ts": 'const w = new Worker("three/worker.js");' }],
  [strangers, { "core/a.ts": 'const w = new Worker(new URL("three/worker.js", import.meta.url));' }],
  [strangers, { "core/a.ts": `const r = await fetch("${CDN}/a.glb");` }],
  [strangers, { "core/a.ts": 'const r = await fetch("/a.glb");' }],
  [strangers, { "core/a.ts": `const css = "body { background: url(${CDN}/a.png) }";` }],
  [strangers, { "core/a.ts": 'import { test } from "bun:test";' }],
  [strangers, { "core/a.ts": 'import { join } from "node:path";' }],
  [strangers, { "core/a.ts": 'import { b } from "./b.ts";' }],
  [strangers, { "core/a.ts": 'import { b } from "../../elsewhere/b.ts";' }],
  [strangers, { "core/a.ts": 'import b from "./b.json";', "core/b.json": "{}" }],
  [strangers, { "core/three.js": "" }],
  [strangers, { "examples/one/assets/three.min.js": "" }],
  [strangers, { "core/loaders/decoder.wasm": "" }],
  [strangers, { "tools/a.ts": 'import three from "three";' }],
  [strangers, { "tests/a.test.ts": 'import { Database } from "bun:sqlite";' }],
  [strangers, { "examples/one/index.html": `<script type="module" src="${CDN}/a.js"></script>` }],
  [strangers, { "examples/one/index.html": '<script type="module">\nimport { Mesh } from "three";\n</script>' }],
  [strangers, { "examples/one/style.css": `@import "${CDN}/a.css";` }],
  [elsewhere, { "core/a.ts": `const where = "${CDN}/a.glb";` }],
  [elsewhere, { "core/a.ts": `const where = \`${CDN}/\${name}.glb\`;` }],
  [elsewhere, { "core/a.ts": `const where = "${CDN.slice(6)}/a.glb";` }],
  [elsewhere, { "core/a.ts": `const code = \`\n  // a comment\n  ${CDN}/a.glb\n\`;` }],
  [elsewhere, { "core/a.ts": `const where = "${CDN.slice(0, 8)}" + host;` }],
  [elsewhere, { "tools/a.ts": `const where = "${CDN}/a.glb";` }],
  [elsewhere, { "tests/a.test.ts": `const model = Bun.file("${DISK}/a.glb");` }],
  [elsewhere, { "tests/a.test.ts": `const model = Bun.file("${DISK.replace("/", "\\\\")}");` }],
  [elsewhere, { "tests/a.test.ts": `const model = Bun.file("${["file:", "", "", DISK].join("/")}");` }],
  [elsewhere, { "examples/one/index.html": `<a href="${CDN}">there</a>` }],
  [elsewhere, { "examples/one/style.css": `b { background: url(${CDN}/a.png) }` }],
  [installed, { "node_modules/": "" }],
  [installed, { "examples/one/node_modules/": "" }],
  [installed, { "bun.lock": "" }],
  [installed, { "package-lock.json": "{}" }],
  [installed, { "package.json": '{ "dependencies": {} }' }],
  [installed, { "package.json": '{ "devDependencies": { "typescript": "*" } }' }],
  [installed, { "package.json": '{ "peerDependenciesMeta": {} }' }],
  [installed, { "package.json": '{ "overrides": {} }' }],
  [installed, { "package.json": '{ "scripts": { "check": "bunx tsc" } }' }],
  [installed, { "tsconfig.json": "{}" }],
  [installed, { "tsconfig.json": '{ "extends": "@tsconfig/strictest", "compilerOptions": { "types": [] } }' }],
  [installed, { "tsconfig.json": '{ "compilerOptions": { "types": ["bun"] } }' }],
  [installed, { "bunfig.toml": '[test]\npreload = ["three"]' }],
  [bound, { "core/a.ts": "const fast = process.env.FAST;" }],
  [bound, { "azula/a.ts": 'const text = await Bun.file("a").text();' }],
  [bound, { "azula/a.ts": "const here = import.meta.dir;" }],
  [long, { "core/a.ts": "a();\n".repeat(401) }],
  [misplaced, { "src/a.ts": "" }],
  [misplaced, { "examples/one/src/a.ts": "" }],
];
test.each(offenders.map(([rule, files]) => ({ rule, files, what: JSON.stringify(files).slice(0, 90) })))("an offender is found: $what", ({ rule, files }) => {
  expect(rule(new Map(Object.entries(files)))).toHaveLength(1);
});

/** What must not be mistaken for an offence. */
const innocents: Record<string, string> = {
  "core/a.ts": [
    `// The paper is at ${CDN}/paper.pdf, and import "three" stands in a comment.`,
    'import type { B } from "./b.ts";',
    'export const list = Array.from("three"), half = list.length! / 2, words = ["from", "three"];',
    'const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");',
    `const shader = \`\n  // after ${CDN}/paper.pdf\n  gl_FragColor = vec4(1.0);\n\`;`,
    'const css = "a { background: url(data:image/png;base64,AAAA) } b { clip-path: url(#hole) }";',
    'const file = await fetch("assets/baked/fresh.json"), other = await fetch(where);',
    "const work = { process: 1 }, done = work.process.toFixed();",
    'const more = await import("./b.ts"), worker = new Worker(new URL("./b.ts", import.meta.url));',
  ].join("\n"),
  "core/b.ts": "a();\n".repeat(400),
  "tools/a.ts": [
    'import { join } from "node:path";',
    'import { build } from "bun";',
    'const it = await import(name), at = "http://localhost:4300/", self = `ws://${location.host}/`;',
    "const here = import.meta.dir, port = process.env.PORT;",
  ].join("\n"),
  "docs/more.md": `[Paper](${CDN}/paper.pdf), which lies in "${DISK}"`,
  "examples/one/index.html": `<!-- ${CDN} --><link rel="stylesheet" href="./style.css"><script type="module" src="./main.ts"></script>`,
  "examples/one/assets/table.json": "[1,\n2]\n".repeat(400),
  "package.json": '{ "name": "a", "scripts": { "check": "bun check" } }',
  "tsconfig.json": '{ "compilerOptions": { "types": [] } }',
};
test.each(rules)("the innocent are left alone: %s", (_, rule) => {
  expect(rule(new Map(Object.entries(innocents)))).toEqual([]);
});

const everyImport = () => {
  const bun = new Bun.Transpiler({ loader: "ts" });
  let count = 0;
  for (const [path, text] of project) {
    if (!isScript(path) || path.endsWith(".d.ts")) continue;
    const seen = reaches(path, text).map((r) => r.to);
    for (const { path: to } of bun.scanImports(text)) {
      expect(seen, path).toContain(to);
      count++;
    }
  }
  expect(count).toBeGreaterThan(20);
};
test("the scanner sees every import that Bun sees", everyImport, 30_000);

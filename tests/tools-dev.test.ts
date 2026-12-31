/** The server for examples, on a small project made up for the purpose. */
import { afterAll, afterEach, beforeAll, expect, spyOn, test } from "bun:test";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { serve } from "../tools/dev.ts";

const root = mkdtempSync(join(tmpdir(), "azula-dev-"));
const write = (path: string, text: string) => Bun.write(join(root, path), text);
const PAGE = '<!doctype html><title>One &amp; only</title><script type="module" src="./main.ts"></script>';

let site: ReturnType<typeof serve>;
const at = (path: string, init?: RequestInit) => fetch(site.url + path, { redirect: "manual", ...init });
const said = spyOn(console, "log").mockImplementation(() => {});
const warned = spyOn(console, "error").mockImplementation(() => {});

beforeAll(async () => {
  await Promise.all([
    write("package.json", '{ "name": "made-up", "sideEffects": false }'),
    write("index.ts", 'export * from "./core/numbers.ts";\nexport * from "./core/words.ts";'),
    write("core/numbers.ts", "export const twice = (n: number): number => n * 2;"),
    write("core/words.ts", 'export const greet = (name: string): string => "hello " + name;'),
    write("examples/one/index.html", PAGE),
    write("examples/one/main.ts", 'import { greet, twice } from "../../index.ts";\nconst n: number = twice(21);\nconsole.log(greet("one"), n);'),
    write("examples/one/city/blocks.ts", 'import { twice } from "../../../index.ts";\nexport const blocks = () => new Float32Array([twice(1)]);'),
    write("examples/one/scenes/road/noise.ts", "export const noise = () => new Float32Array([1]);"),
    write("examples/one/assets/sky.webp", "a picture"),
    write("examples/broken/index.html", PAGE.replace("One &amp; only", "Broken")),
    write("examples/broken/main.ts", "const n = ;"),
    write("examples/deep/index.html", PAGE),
    write("examples/deep/main.ts", 'import { twice } from "../../core/numbers.ts";\nconsole.log(twice(1));'),
    write("examples/notes.txt", "no example"),
    write("examples/empty/readme.txt", "no example either"),
    write("tests/gpu/index.html", PAGE),
    write("tests/gpu/main.ts", "console.log(1);"),
    write("tests/gpu/red.gpu.ts", "export default {};"),
    write("dist/azula.shader.js", "export const twice = (n) => n * 2, greet = () => 'built';"),
  ]);
  site = serve({ root, port: 0 });
});
afterEach(() => {
  said.mockClear();
  warned.mockClear();
});
afterAll(async () => {
  await site.stop();
  said.mockRestore();
  warned.mockRestore();
  rmSync(root, { recursive: true, force: true });
});

test("the front page links to every folder with an index.html", async () => {
  const text = await (await at("")).text();
  expect([...text.matchAll(/<a href="([^"]+)">([^<]+)/g)].map((m) => m.slice(1))).toEqual([
    ["/broken/", "Broken"],
    ["/deep/", "One &amp; only"],
    ["/one/", "One &amp; only"],
    ["/_gpu/", "Checks on the graphics card"],
  ]);
});

test("a page is what stands in its file, plus the script that loads it again", async () => {
  const page = await at("one/");
  const text = await page.text();
  expect(page.headers.get("content-type")).toBe("text/html; charset=utf-8");
  expect(page.headers.get("cache-control")).toBe("no-store");
  expect(text).toStartWith(PAGE);
  expect(text).toContain("/_changes");
});

test("an example without its last slash is sent to the right place, and keeps what was asked", async () => {
  const answer = await at("one?bake");
  expect(answer.status).toBe(302);
  expect(answer.headers.get("location")).toEndWith("/one/?bake");
  expect((await at("_gpu")).headers.get("location")).toEndWith("/_gpu/");
});

test("TypeScript comes as one script with its source map", async () => {
  const answer = await at("one/main.ts");
  const text = await answer.text();
  expect(answer.headers.get("content-type")).toBe("text/javascript; charset=utf-8");
  expect(text).not.toMatch(/^import/m);
  expect(text).not.toContain(": number");
  const map = JSON.parse(atob(/sourceMappingURL=data:application\/json;base64,(\S+)/.exec(text)![1]!)) as { sources: string[] };
  expect(map.sources.some((s) => s.endsWith("core/numbers.ts"))).toBe(true);
  const lines: unknown[] = [];
  new Function("console", text)({ log: (...words: unknown[]) => lines.push(...words) });
  expect(lines).toEqual(["hello one", 42]);
});

test("a script that cannot be built says why and where", async () => {
  const text = await (await at("broken/main.ts")).text();
  expect(text).toContain("examples/broken/main.ts:1:11  Unexpected ;");
  expect(text).toContain("throw new Error");
  expect(() => new Function(text)).not.toThrow();
  expect(String(warned.mock.calls[0]?.[0])).toContain("examples/broken/main.ts:1:11");
});

test("files come as they are", async () => {
  const picture = await at("one/assets/sky.webp");
  expect([picture.status, picture.headers.get("content-type"), picture.headers.get("cache-control")]).toEqual([200, "image/webp", "no-store"]);
  expect(await picture.text()).toBe("a picture");
  expect(await (await at("_gpu/checks.json")).json()).toEqual(["red.gpu.ts"]);
});

test.each([
  "one/assets/none.webp",
  "none/",
  "core/numbers.ts",
  "package.json",
  "examples/one/main.ts",
  "one/..%2f..%2fpackage.json",
  "one/%2e%2e%2f%2e%2e%2fpackage.json",
  "one/..%5c..%5cpackage.json",
  "..%2fcore/numbers.ts",
  "_dist/..%2fpackage.json",
  "one/main.ts::$DATA",
  "one/C:%5cWindows%5cwin.ini",
])("nothing else is given away: %s", async (path) => {
  const answer = await at(path);
  await answer.text();
  expect(answer.status).toBe(404);
});

test("a name that somebody else has pointed at this computer gets nothing", async () => {
  expect((await at("one/", { headers: { host: "example.com" } })).status).toBe(403);
  expect((await at("one/", { headers: { host: "127.0.0.1.example.com" } })).status).toBe(403);
});

test("a port that is taken is left alone", async () => {
  const taken = Number(new URL(site.url).port);
  const other = serve({ root, port: taken });
  expect(Number(new URL(other.url).port)).toBeGreaterThan(taken);
  expect((await fetch(`${other.url}one/`)).status).toBe(200);
  await other.stop();
});

test("what a page works out is kept as long as the code that made it stays the same", async () => {
  const origin = site.url.slice(0, -1);
  const send = (path: string, body: BodyInit, headers: Record<string, string> = { origin }) =>
    at(path, { method: "POST", body, headers }).then((r) => r.status);
  const list = async () => (await at("one/baked/fresh.json")).json();
  expect(await list()).toEqual([]);

  const kept = () => Bun.file(join(root, "examples/one/baked/fresh.json")).json();
  expect(await send("one/baked/city-blocks-roofs.bin", new Uint8Array([1, 2, 3]))).toBe(200);
  expect(await send("one/baked/road-noise.bin", new Uint8Array([4]))).toBe(200);
  expect(await send("one/baked/fresh.json", '["city/blocks#roofs","road/noise"]')).toBe(200);
  expect(await list()).toEqual(["city/blocks#roofs", "road/noise"]);
  // A page that comes later, and is closed before it has worked out everything, takes nothing away.
  expect(await send("one/baked/all.bin", new Uint8Array([5]))).toBe(200);
  expect(await send("one/baked/fresh.json", '["all"]')).toBe(200);
  expect(await list()).toEqual(["all", "city/blocks#roofs", "road/noise"]);
  expect(await kept()).toEqual(await list());
  expect(await (await at("one/baked/city-blocks-roofs.bin")).bytes()).toEqual(new Uint8Array([1, 2, 3]));

  // Comments, layout, and engine code that the module does not use make no difference.
  await write(
    "examples/one/city/blocks.ts",
    '// Roofs.\nimport { twice } from "../../../index.ts";\n\nexport const blocks = () =>\n  new Float32Array([twice(1)]);\n',
  );
  await write("core/words.ts", 'export const greet = (name: string): string => "good morning " + name;');
  expect(await list()).toEqual(["city/blocks#roofs", "road/noise"]); // "all" is no module, so it stands for the whole page, which greets
  expect(String(said.mock.lastCall?.[0])).toContain("?bake: all");
  // Code that it does use makes one.
  await write("core/numbers.ts", "export const twice = (n: number): number => n + n;");
  expect(await list()).toEqual(["road/noise"]);
  // It stays out of date, and out of the list, when something else is worked out again.
  expect(await send("one/baked/fresh.json", '["road/noise"]')).toBe(200);
  expect(await kept()).toEqual(["road/noise"]);
  expect(await list()).toEqual(["road/noise"]);
  expect(String(said.mock.lastCall?.[0])).toContain("?bake: all, city/blocks#roofs");

  const refused: [string, BodyInit, Record<string, string>?][] = [
    ["one/baked/a.bin", "x", {}],
    ["one/baked/a.bin", "x", { origin: origin.replace("127.0.0.1", "example.com") }],
    ["one/baked/a_b.bin", "x"],
    ["one/baked/.bin", "x"],
    ["one/baked/a.js", "x"],
    ["one/baked/made-from.json", "{}"],
    ["one/baked/a%2fb.bin", "x"],
    ["one/baked/..%2fmain.bin", "x"],
    ["one/baked/fresh.json", "no list"],
    ["one/baked/fresh.json", '["../../main"]'],
    ["one/baked/fresh.json", "[1]"],
    ["one/main.ts", "x"],
    ["_gpu/baked/a.bin", "x"],
    ["none/baked/a.bin", "x"],
  ];
  for (const [path, body, headers] of refused) expect(await send(path, body, headers), path).toBeGreaterThanOrEqual(400);
  expect([...new Bun.Glob("**/*").scanSync(join(root, "examples/one/baked"))].sort()).toEqual([
    "all.bin",
    "city-blocks-roofs.bin",
    "fresh.json",
    "made-from.json",
    "road-noise.bin",
  ]);
  expect(existsSync(join(root, "tests/gpu/baked"))).toBe(false);
});

test("a page hears of changes that concern it, and of no others", async () => {
  const heard: string[] = [];
  const listen = (path: string) =>
    new Promise<WebSocket>((go, fail) => {
      const line = new WebSocket(`${site.url.replace("http", "ws")}_changes/${path}`);
      line.onmessage = () => heard.push(path);
      line.onopen = () => go(line);
      line.onerror = fail;
    });
  const lines = [await listen("one/"), await listen("deep/"), await listen("_gpu/")];
  await Bun.sleep(250);
  heard.length = 0;
  const after = async (path: string, text: string, who: string[]) => {
    await write(path, text);
    // A busy computer takes its time until it says that a file has changed.
    for (let i = 0; i < 60 && heard.length < who.length; i++) await Bun.sleep(50);
    await Bun.sleep(300);
    expect(heard.splice(0).sort(), path).toEqual(who);
  };
  await after("examples/one/style.css", "a {}", ["one/"]);
  await after("tests/gpu/red.gpu.ts", "export default { a() {} };", ["_gpu/"]);
  await after("core/words.ts", "export const greet = (name: string) => name;", ["_gpu/", "deep/", "one/"]);
  await after("examples/one/baked/b.bin", "x", []);
  await after("package.json", '{ "name": "made-up", "sideEffects": false, "version": "2.0.0" }', []);
  for (const line of lines) line.close();
});

test("the finished library takes the place of the sources", async () => {
  expect(() => serve({ root, port: 0, library: "azula.shader.min.js" })).toThrow("bun run build");
  const built = serve({ root, port: 0, library: "azula.shader.js" });
  const get = (path: string) => fetch(built.url + path).then((r) => r.text());
  expect(await get("one/main.ts")).toContain('from "/_dist/azula.shader.js"');
  expect(await get("one/main.ts")).not.toContain("hello");
  expect(await get("_dist/azula.shader.js")).toContain("'built'");
  expect(await get("deep/main.ts")).toContain("../../core/numbers.ts goes past index.ts");
  await built.stop();
});

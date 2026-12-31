/** The site with all examples, built from a small project made up for the purpose. */
import { afterAll, beforeAll, expect, test } from "bun:test";
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { site } from "../tools/site.ts";

const root = mkdtempSync(join(tmpdir(), "azula-site-"));
const HOST = ["https:", "", "code.example.com", "somebody", "made-up"].join("/");
const page = (title: string, what = "") =>
  `<!doctype html><html lang="en"><head>${what}<title>${title}</title></head><body><script type="module" src="./main.ts"></script></body></html>`;
const PROJECT: Record<string, string> = {
  "package.json": JSON.stringify({ name: "made-up", description: 'Fast, "small" & kind', homepage: `${HOST}/`, repository: { url: `git+${HOST}.git` } }),
  "index.ts": "export const greet = (name: string) => `Hello ${name}`;",
  // A long line is broken by the formatter, as here.
  "examples/walls/index.html": page("Walls", '<meta\n      name="description"\n      content="What walls can do"\n    />'),
  "examples/walls/main.ts": 'import { greet } from "../../index.ts";\ndocument.title = greet("walls");',
  "examples/walls/assets/stone.txt": "a stone",
  "examples/lanterns/index.html": page("Lanterns"),
  "examples/lanterns/main.ts": 'import { greet } from "../../index.ts";\ndocument.title = greet("lanterns");',
  "examples/no-page/notes.txt": "no example",
  "docs/walls.jpg": "a picture of walls",
  "docs/front.jpg": "a picture of everything",
};

let names: string[] = [];
const made = (path: string) => readFileSync(join(root, "site", path), "utf8");
beforeAll(async () => {
  for (const [path, text] of Object.entries(PROJECT)) await Bun.write(join(root, path), text);
  await Bun.write(join(root, "site/left-over.html"), "");
  names = await site(root);
});
afterAll(() => rmSync(root, { recursive: true, force: true }));

test("every example gets a page of its own, and what was there before is gone", () => {
  expect(names).toEqual(["lanterns", "walls"]);
  expect(readdirSync(join(root, "site")).sort()).toEqual(["index.html", "lanterns", "pictures", "walls"]);
  for (const name of names) {
    const script = /src="\.\/([^"]+\.js)"/.exec(made(`${name}/index.html`))?.[1];
    expect(made(`${name}/${script}`)).toContain("Hello");
  }
  expect(made("walls/assets/stone.txt")).toBe("a stone");
});

test("the front page shows them with their pictures and words, and says where the code is", () => {
  const front = made("index.html");
  expect(front).toMatch(/<a href="walls\/"><img src="pictures\/walls\.jpg" alt=""[^>]*><h2>Walls<\/h2><\/a>\s*<p>What walls can do\.<\/p>/);
  // This one has neither a picture nor words of its own.
  expect(front).toMatch(/<a href="lanterns\/"><div><\/div><h2>Lanterns<\/h2><\/a>\s*<small>/);
  expect(front).toContain(`<a href="${HOST}/tree/main/examples/walls">Source</a>`);
  expect(front).toContain('content="Fast, &quot;small&quot; &amp; kind"');
  expect(front).not.toMatch(/\{\w+\}/);
});

test("nothing on it asks for the root of its host, and no file is missing", () => {
  for (const path of ["index.html", "walls/index.html", "lanterns/index.html"]) {
    const own = [...made(path).matchAll(/(?:src|href)="([^"#]+)"|url\("([^"]+)"\)/g)].map((found) => found[1] ?? found[2]!).filter((to) => !to.includes("://"));
    expect(own.length, path).toBeGreaterThan(1);
    for (const to of own) {
      expect(to, path).not.toStartWith("/");
      expect(existsSync(join(root, "site", path, "..", to)), `${path} wants ${to}`).toBeTrue();
    }
  }
});

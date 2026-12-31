/** What is written for people: its links lead somewhere, and its pictures are there. */
import { expect, test } from "bun:test";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";

const ROOT = join(import.meta.dir, "..");
const read = (path: string) => readFileSync(join(ROOT, path), "utf8");
const there = (path: string) => existsSync(join(ROOT, path));
const PAPERS = [...readdirSync(ROOT), ...readdirSync(join(ROOT, "docs")).map((name) => `docs/${name}`)].filter((path) => path.endsWith(".md"));
const { homepage } = JSON.parse(read("package.json")) as { homepage: string };

/** The names under which GitHub makes the headings of a text known. */
const headings = (text: string) =>
  [...text.replace(/```.*?```/gs, "").matchAll(/^#+ (.+)$/gm)].map(([, title]) =>
    title!
      .toLowerCase()
      .replace(/[^\p{L}\p{N} _-]/gu, "")
      .replaceAll(" ", "-"),
  );
/** Where the links and pictures of a text lead. What stands in code is no link. */
const links = (text: string) =>
  [...text.replace(/```.*?```|`[^`\n]*`/gs, "").matchAll(/\]\(([^)\s]+)\)|(?:src|href)="([^"]+)"/g)].map((found) => found[1] ?? found[2]!);

/** What is wrong with a link in the paper `path`, or nothing. */
function wrong(path: string, to: string): string | undefined {
  if (to.startsWith(homepage)) {
    const page = to.slice(homepage.length).split("/")[0]!;
    return !page || page === "library" || page === "checks" || there(`examples/${page}/index.html`) ? undefined : `${to} is no example`;
  }
  if (/^\w+:/.test(to)) return undefined;
  const [file, heading] = to.split("#") as [string, string?];
  const target = file ? join(dirname(path), file).replaceAll("\\", "/") : path;
  // An archive from GitHub comes without the moving pictures. The library takes the still of the same name as well.
  if (!there(target.replace(/\.gif$/, ".jpg"))) return `${to} is not there`;
  return !heading || headings(read(target)).includes(heading) ? undefined : `${to} is no heading`;
}

test.each(PAPERS)("%s leads only to what is there", (path) => {
  expect(
    links(read(path))
      .map((to) => wrong(path, to))
      .filter((what) => what !== undefined),
  ).toEqual([]);
});

test("a wrong link is found", () => {
  const text = "[a](docs/gone.md) [b](docs/core.md#gone) ![c](docs/gone.gif) [d](#gone) `[e](code.md)`\n```\n[f](code.md)\n```\n[g](docs/core.md#not-there)";
  const found = links(`${text} [h](${homepage}gone/) [i](${homepage}lanterns/) [j](mailto:nobody)`).map((to) => wrong("README.md", to));
  expect(found.filter((what) => what !== undefined)).toEqual([
    "docs/gone.md is not there",
    "docs/core.md#gone is no heading",
    "docs/gone.gif is not there",
    "#gone is no heading",
    `${homepage}gone/ is no example`,
  ]);
});

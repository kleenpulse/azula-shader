/**
 * Writes all examples to site/ as pages that need no server of ours (`bun run site`), with a front page that shows them. Beside them are
 * the finished library and the checks on the graphics card, which everybody can run there on the computer or phone they have.
 * Every address in it is relative, because on GitHub Pages it does not stand at the root of its host.
 */
import { cpSync, existsSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { build } from "./build.ts";
import { problems } from "./bundle.ts";

/** What a visitor should see first. The others follow by their names. */
const FIRST = ["lanterns", "honeycomb", "city", "dance", "blue-fire"];

/** A blue flame. Browsers ask for an icon on every page, and would complain on the console if there were none. */
const ICON =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><path fill="#2f7bff" d="M17 1c1 7 9 10 9 19a10 10 0 0 1-20 0c0-5 3-7 4-11 2 2 3 4 3 6 3-3 5-8 4-14z"/><path fill="#cfe4ff" d="M16 16c1 3 4 5 4 9a4 4 0 0 1-8 0c0-3 3-5 4-9z"/></svg>';

const plain = (text: string) => text.replaceAll("&", "&amp;").replaceAll('"', "&quot;").replaceAll("<", "&lt;");

/** One example on the front page: its picture, its name and what its own page says about itself. */
function card(root: string, name: string, code: string): string {
  const page = readFileSync(join(root, "examples", name, "index.html"), "utf8");
  const title = /<title>([^<]+)<\/title>/i.exec(page)?.[1] ?? name;
  const what = /<meta\s+name="description"\s+content="([^"]+)"/i.exec(page)?.[1];
  const picture = existsSync(join(root, "docs", `${name}.jpg`)) ? `<img src="pictures/${name}.jpg" alt="" loading="lazy" />` : "<div></div>";
  return `<article>
        <a href="${name}/">${picture}<h2>${title}</h2></a>
        ${what ? `<p>${what}.</p>` : ""}
        <small><a href="${code}/tree/main/examples/${name}">Source</a></small>
      </article>`;
}

/** Builds the page in the folder `from`, and the scripts beside it that it asks for by name, into the folder `to`. */
async function make(from: string, to: string, scripts: string[] = []): Promise<void> {
  const made = await Bun.build({
    entrypoints: ["index.html", ...scripts].map((name) => join(from, name)),
    root: from,
    outdir: to,
    target: "browser",
    splitting: true,
    sourcemap: "linked",
    minify: true,
    throw: false,
  });
  if (!made.success) throw new Error(problems(made, from));
  const page = join(to, "index.html");
  await Bun.write(page, readFileSync(page, "utf8").replace("</title>", '</title><link rel="icon" href="../pictures/icon.svg">'));
}

/** The page of tests/gpu/, with a list of its files, and a link that takes the result to the place where faults are reported. */
async function checks(root: string, out: string, code: string): Promise<void> {
  const folder = join(root, "tests", "gpu");
  const files = readdirSync(folder)
    .filter((name) => name.endsWith(".gpu.ts"))
    .sort();
  await make(folder, out, files);
  await Bun.write(join(out, "checks.json"), JSON.stringify(files.map((name) => name.replace(/ts$/, "js"))));
  const page = join(out, "index.html");
  await Bun.write(page, readFileSync(page, "utf8").replace("<ol>", `<p><a id="tell" href="${code}/issues/new" hidden>Report this result</a></p><ol>`));
}

/** Builds the site of the project in `root`. Gives the names of its examples in the order of the front page. */
export async function site(root = join(import.meta.dir, ".."), out = join(root, "site")): Promise<string[]> {
  const { description, homepage, repository } = JSON.parse(readFileSync(join(root, "package.json"), "utf8")) as {
    description: string;
    homepage: string;
    repository: { url: string };
  };
  const code = repository.url.replace(/^git\+|\.git$/g, "");
  const rank = (name: string) => (FIRST.includes(name) ? FIRST.indexOf(name) : FIRST.length);
  const names = readdirSync(join(root, "examples"))
    .filter((name) => existsSync(join(root, "examples", name, "index.html")))
    .sort((a, b) => rank(a) - rank(b) || a.localeCompare(b));

  rmSync(out, { recursive: true, force: true });
  for (const name of names) {
    await make(join(root, "examples", name), join(out, name));
    // What an example loads while it runs, or has worked out before.
    for (const extra of ["assets", "baked"])
      if (existsSync(join(root, "examples", name, extra))) cpSync(join(root, "examples", name, extra), join(out, name, extra), { recursive: true });
  }
  if (existsSync(join(root, "tests", "gpu", "index.html"))) await checks(root, join(out, "checks"), code);
  for (const name of ["front", ...names]) {
    const picture = join(root, "docs", `${name}.jpg`);
    if (existsSync(picture)) await Bun.write(join(out, "pictures", `${name}.jpg`), Bun.file(picture));
  }
  // What a chat shows beside a link to the site.
  await Bun.write(join(out, "pictures", "card.jpg"), Bun.file(join(import.meta.dir, "card.jpg")));
  await Bun.write(join(out, "pictures", "icon.svg"), ICON);

  const fill: Record<string, string> = {
    what: plain(description),
    home: homepage,
    code,
    examples: names.map((name) => card(root, name, code)).join("\n      "),
  };
  const front = readFileSync(join(import.meta.dir, "front.html"), "utf8").replace(/\{(\w+)\}/g, (all, key: string) => fill[key] ?? all);
  await Bun.write(join(out, "index.html"), front);
  return names;
}

if (import.meta.main) {
  try {
    const root = join(import.meta.dir, "..");
    const names = await site(root);
    // For a page without any build step, to try it out.
    await build(root, join(root, "site", "library"));
    console.log(`site/ has ${names.length} examples: ${names.join(", ")}`);
  } catch (e) {
    console.error((e as Error).message);
    process.exit(1);
  }
}

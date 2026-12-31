/**
 * Keeps what a page has worked out that was opened with `?bake`, and says which of it still belongs to the code that made it.
 *
 * What `assets.baked("city/blocks#roofs", make)` gives is named after the module that makes it, with a part if there are several:
 * here city/blocks.ts, in the folder of the page or in one below it, such as scenes/. Its numbers are in `baked/city-blocks-roofs.bin`,
 * `baked/fresh.json` lists the names that can be used, and `baked/made-from.json` holds a mark of the code behind each name. To be rid
 * of what no page asks for any more, delete the folder and bake again.
 */
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { reaches } from "./scan.ts";

const LIST = "fresh.json";
const MARKS = "made-from.json";
const FILE = /^[A-Za-z\d][A-Za-z\d.-]*$/;
const fileOf = (name: string) => `${name.replace(/[/#]/g, "-")}.bin`;

/** A mark of the code of a module and of whatever it uses from elsewhere, or null when it does not build. Comments and layout do not count. */
async function markOf(entrypoints: string[]): Promise<string | null> {
  if (!entrypoints.length) return null;
  const out = await Bun.build({ entrypoints, target: "browser", minify: { whitespace: true, syntax: true }, throw: false });
  if (!out.success) return null;
  return Bun.hash((await Promise.all(out.outputs.map((o) => o.text()))).join("\n")).toString(36);
}

type Marks = Record<string, string | null>;

/** The marks of several names. What is not named after a module counts as made by the whole page. */
async function marksOf(folder: string, names: string[]): Promise<Marks> {
  const files = [...new Bun.Glob("**/*.ts").scanSync(folder)].map((file) => `/${file.replaceAll("\\", "/")}`).sort();
  const page = () => reaches("x.html", readFileSync(join(folder, "index.html"), "utf8")).flatMap(({ to }) => (to?.endsWith(".ts") ? [join(folder, to)] : []));
  const marks = new Map<string, Promise<string | null>>();
  const all = names.map(async (name) => {
    const module = `/${name.split("#")[0]}.ts`;
    const own = files.filter((file) => file.endsWith(module)).map((file) => join(folder, file));
    if (!marks.has(module)) marks.set(module, markOf(own.length ? own : page()));
    return [name, await marks.get(module)!] as const;
  });
  return Object.fromEntries(await Promise.all(all));
}

/** The marks that were written down when the numbers were made. */
function marksThen(folder: string): Marks {
  const list = join(folder, "baked", MARKS);
  return existsSync(list) ? (JSON.parse(readFileSync(list, "utf8")) as Marks) : {};
}

/** The names in a list that a page has sent, or null when it is no list of good names. */
function namesIn(bytes: Uint8Array): string[] | null {
  try {
    const names: unknown = JSON.parse(new TextDecoder().decode(bytes));
    const good = (n: unknown): n is string => typeof n === "string" && FILE.test(fileOf(n)) && !n.includes("..");
    return Array.isArray(names) && names.every(good) ? names : null;
  } catch {
    return null;
  }
}

/** Takes one file that the page of `folder` sends to `baked/`. Says no to every other name, and to a list that is none. */
export async function keep(folder: string, file: string, bytes: Uint8Array<ArrayBuffer>): Promise<boolean> {
  const shelf = join(folder, "baked");
  if (file.endsWith(".bin") && FILE.test(file)) {
    await Bun.write(join(shelf, file), bytes);
    return true;
  }
  const names = file === LIST ? namesIn(bytes) : null;
  if (!names) return false;
  // A page sends its list after every piece of work and may be closed before the last one. What was made earlier stays.
  const marks = { ...marksThen(folder), ...(await marksOf(folder, names)) };
  const sorted = Object.fromEntries(Object.entries(marks).sort(([a], [b]) => (a < b ? -1 : 1)));
  await Bun.write(join(shelf, MARKS), `${JSON.stringify(sorted, null, 2)}\n`);
  await Bun.write(join(shelf, LIST), `${JSON.stringify((await fresh(folder)).good)}\n`);
  return true;
}

/** The names whose numbers can be read from their files, and those that are out of date because the code has changed since. */
export async function fresh(folder: string): Promise<{ good: string[]; old: string[] }> {
  const then = marksThen(folder);
  const names = Object.keys(then).filter((name) => existsSync(join(folder, "baked", fileOf(name))));
  const now = await marksOf(folder, names);
  const isGood = (name: string) => then[name] !== null && then[name] === now[name];
  return { good: names.filter(isGood), old: names.filter((name) => !isGood(name)) };
}

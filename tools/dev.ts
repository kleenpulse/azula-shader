/**
 * Serves the pages in examples/ while they are being worked on: `bun run dev`.
 *
 *   /                  all examples
 *   /<example>/        its index.html; every TypeScript file it asks for comes as one script with all that it imports
 *   /<example>/?bake   the page works out again what it keeps in files, and the server puts it in examples/<example>/baked/
 *   /<example>/?stay   the page does not load itself again when a file changes, for pictures of it
 *   /_gpu/             the checks in tests/gpu/, which need a graphics card
 *   /_versus/          the races in tests/versus/. With `--against <folder>` the engine in that folder runs them as well
 *
 * With `--dist` the same pages run on the library that `bun run build` has written, with `--dist --min` on the small one.
 * PORT chooses the port, 4300 if it does not say. When it is taken, the next free one is used.
 */
import { existsSync, readdirSync, readFileSync, statSync, watch } from "node:fs";
import { join } from "node:path";
import type { ServeOptions, Server } from "bun";
import { NAME } from "../core/name.ts";
import { fresh, keep } from "./baked.ts";
import { bundle, LIBRARY } from "./bundle.ts";

export interface DevOptions {
  /** The folder with examples/, tests/gpu/ and dist/. */
  root?: string;
  port?: number;
  /** A finished library in dist/ to use in place of the sources, by the name of its file. */
  library?: string;
  /** The folder of another engine with the same names, to race against. It is only read. */
  against?: string;
}

// The policy lets a page find out by itself in which of its functions the time goes.
const answer = (body: BodyInit, type?: string, status = 200) =>
  new Response(body, {
    status,
    headers: { "cache-control": "no-store", "document-policy": "js-profiling", ...(type ? { "content-type": `${type}; charset=utf-8` } : {}) },
  });
const json = (value: unknown) => answer(JSON.stringify(value), "application/json");
const no = (status: number, why: string) => answer(why, "text/plain", status);

/** Loads the page again when the server says so. A run of the checks is not cut short: they start again when all have finished. */
const RELOAD = `<script>
if (!new URLSearchParams(location.search).has("stay"))
  new WebSocket("ws://" + location.host + "/_changes" + location.pathname).onmessage = async () => {
    await window.finished;
    location.reload();
  };
</script>`;

/** Stands in for a script that cannot be built: it says why on the console and, if asked to, all over the page. */
const complaint = (trouble: string, loud: boolean) => `const trouble = ${JSON.stringify(trouble)};
if (${loud}) {
  const box = document.createElement("pre");
  box.style = "position: fixed; inset: 0; z-index: 9999; margin: 0; padding: 2em; overflow: auto; background: white; color: #a00; font: 14px/1.5 monospace";
  box.textContent = trouble;
  document.body.append(box);
}
throw new Error(trouble);`;

const isPage = (folder: string) => existsSync(join(folder, "index.html"));

/** The list of all examples, as plain links. */
function list(root: string): string {
  const folder = join(root, "examples");
  const names = existsSync(folder) ? readdirSync(folder).filter((name) => isPage(join(folder, name))) : [];
  const items = names.sort().map((name) => {
    const title = /<title>([^<]+)<\/title>/i.exec(readFileSync(join(folder, name, "index.html"), "utf8"))?.[1] ?? name;
    return `<li><a href="/${encodeURIComponent(name)}/">${title}</a></li>`;
  });
  return `<!doctype html><html lang="en"><meta charset="utf-8"><title>${NAME}</title><body style="margin: 3em; font: 18px/1.7 system-ui">
<h1>${NAME}</h1><ul>${items.join("") || "<li>No example yet: a folder in examples/ with an index.html is one.</li>"}</ul>
<p><a href="/_gpu/">Checks on the graphics card</a></p></body></html>`;
}

/** Tells whose page a change concerns: that of one example, that of the checks (`_gpu`), or all of them (`all`). */
function watchOver(root: string, engine: RegExp, tell: (whose: string) => void): () => void {
  const stamps = new Map<string, number>();
  const waiting = new Set<string>();
  let soon: ReturnType<typeof setTimeout> | undefined;
  const watcher = watch(root, { recursive: true }, (_, file) => {
    const path = file?.replaceAll("\\", "/") ?? "";
    const whose = engine.test(path) ? "all" : path.startsWith("tests/gpu/") ? "_gpu" : /^examples\/([^/]+)\/(?!baked\/)/.exec(path)?.[1];
    if (!whose) return;
    // Windows also reports folders that were only read.
    const stamp = statSync(join(root, path), { throwIfNoEntry: false });
    if (stamp?.isDirectory() || (stamp && stamps.get(path) === stamp.mtimeMs)) return;
    stamps.set(path, stamp?.mtimeMs ?? 0);
    waiting.add(whose);
    // Several files are often written in one go.
    clearTimeout(soon);
    soon = setTimeout(() => {
      waiting.forEach(tell);
      waiting.clear();
    }, 80);
  });
  return () => {
    clearTimeout(soon);
    watcher.close();
  };
}

/** Starts on the first free port from `port` on. */
function start(options: ServeOptions<string>, port: number): Server<string> {
  for (let at = port; ; at++) {
    try {
      return Bun.serve({ ...options, port: at });
    } catch (e) {
      if ((e as { code?: string }).code !== "EADDRINUSE" || at >= port + 100) throw e;
    }
  }
}

/** What the package.json of another engine says about it: its name, and the file in it that is loaded. */
function rival(folder: string): { name: string; entry: string } {
  const paper = join(folder, "package.json");
  if (!existsSync(paper)) throw new Error(`There is no engine in ${folder}: it has no package.json.`);
  const { name, version, module, main } = JSON.parse(readFileSync(paper, "utf8")) as Record<string, string | undefined>;
  const entry = (module ?? main ?? "index.js").replace(/^\.\//, "");
  return { name: `${name} ${version ?? ""}`.trim(), entry };
}

export function serve({ root = join(import.meta.dir, ".."), port = 4300, library, against }: DevOptions = {}) {
  if (library && !existsSync(join(root, "dist", library))) throw new Error(`There is no dist/${library} yet. Run \`bun run build\` first.`);
  const other = against ? rival(against) : null;
  const checks = join(root, "tests", "gpu");
  const races = join(root, "tests", "versus");

  const file = async (path: string) => ((await Bun.file(path).exists()) ? answer(Bun.file(path)) : no(404, "missing"));

  /** What a page asks for in its own folder. */
  const inside = async (folder: string, path: string): Promise<Response> => {
    const whole = join(folder, path);
    if (path === "" || path === "index.html") return answer((await Bun.file(join(folder, "index.html")).text()) + RELOAD, "text/html");
    if (path === "checks.json" && folder === checks) return json(readdirSync(folder).filter((name) => name.endsWith(".gpu.ts")));
    if (path === "other.json" && folder === races) return json(other);
    if (path === "baked/fresh.json") {
      const { good, old } = await fresh(folder);
      if (old.length) console.log(`Out of date, open the page with ?bake: ${old.join(", ")}`);
      return json(good);
    }
    if (!path.endsWith(".ts") || !existsSync(whole)) return file(whole);
    const { script, trouble } = await bundle(whole, root, library && `/_dist/${library}`);
    if (trouble) console.error(`\n${trouble}\n`);
    // The page of the checks puts it in its list.
    return answer(trouble ? complaint(trouble, folder !== checks) : script, "text/javascript");
  };

  const fetch = async (request: Request, server: Server<string>): Promise<Response | undefined> => {
    const { hostname, host, pathname, search } = new URL(request.url);
    // Another site can point its own name at this computer. Such a page must neither read nor write here.
    if (hostname !== "localhost" && hostname !== "127.0.0.1") return no(403, "for this computer only");
    const parts = decodeURIComponent(pathname).slice(1).split("/");
    const [name = "", ...rest] = parts;
    if (parts.some((part) => /[\\:\0]|^\.+$/.test(part))) return no(404, "missing");
    if (name === "") return answer(list(root), "text/html");
    // Every browser asks for this one. A "missing" would stand on the console of every page.
    if (name === "favicon.ico") return new Response(null, { status: 204 });
    if (name === "_changes") return server.upgrade(request, { data: rest[0] ?? "" }) ? undefined : no(426, "a web socket, please");
    if (name === "_dist") return file(join(root, "dist", ...rest));
    if (name === "_other") return against ? file(join(against, ...rest)) : no(404, "missing");
    const folder = name === "_gpu" ? checks : name === "_versus" ? races : join(root, "examples", name);
    if (!isPage(folder)) return no(404, "missing");
    if (!rest.length) return Response.redirect(`${pathname}/${search}`, 302);
    if (request.method !== "POST") return inside(folder, rest.join("/"));
    // Only examples keep something. A page of another site can send things here unasked, but not without saying where it comes from.
    const own = request.headers.get("origin") === `http://${host}`;
    if (!own || folder === checks || folder === races || rest.length !== 2 || rest[0] !== "baked") return no(403, "not taken");
    if (!(await keep(folder, rest[1]!, new Uint8Array(await request.arrayBuffer())))) return no(400, "a name is made of letters, digits, dots and dashes");
    if (rest[1]!.endsWith(".bin")) console.log(`Kept examples/${parts.join("/")}`);
    return answer("kept");
  };

  const server = start(
    {
      hostname: "127.0.0.1",
      fetch,
      error(error) {
        console.error(error);
        return no(500, error.message);
      },
      // A page that is building its scenes can take a long breath, and what it sends can be large.
      idleTimeout: 255,
      maxRequestBodySize: 1e9,
      websocket: {
        open(socket) {
          socket.subscribe("all");
          socket.subscribe(socket.data);
        },
        message() {},
      },
    },
    port,
  );
  const rest = watchOver(root, library ? /^dist\// : /^(?:core|azula)\/|^index\.ts$/, (whose) => void server.publish(whose, "changed"));
  return {
    url: server.url.href,
    stop: () => {
      rest();
      return server.stop(true);
    },
  };
}

if (import.meta.main) {
  const has = (word: string) => process.argv.includes(word);
  const library = has("--dist") ? `${LIBRARY}${has("--min") ? ".min" : ""}.js` : undefined;
  const against = has("--against") ? process.argv[process.argv.indexOf("--against") + 1] : undefined;
  try {
    const { url } = serve({ port: Number(process.env.PORT) || undefined, library, against });
    console.log(`${NAME}, ${library ? `as built in dist/${library}` : "from its sources"}: ${url}`);
  } catch (e) {
    console.error((e as Error).message);
    process.exit(1);
  }
}

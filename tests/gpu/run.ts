/**
 * Runs the checks of every `*.gpu.ts` file beside it in a real WebGL2 context, one after the other: start `bun run dev` and open
 * /_gpu/, or /_gpu/?only=shadow for those whose file or name has this word in it, or one of several with commas between them.
 * Each of them may take 20 seconds, or as many as ?patience= says.
 * `window.finished` gives the results as soon as all have run; from then on they are in `window.results` as well.
 */
import { run, type Checks, type Result } from "./frame.ts";

declare global {
  interface Window {
    finished: Promise<Result[]>;
    results?: Result[];
  }
}

const asked = new URLSearchParams(location.search);
const only = (asked.get("only")?.toLowerCase() ?? "").split(",");
const patience = Number(asked.get("patience")) * 1000 || undefined;
const heading = document.querySelector("h1")!;
const rows = document.querySelector("ol")!;
/** Lets the page be drawn. A timer would do, but a page in the background gets only one a second. */
const breath = () =>
  new Promise<unknown>((go) => {
    const { port1, port2 } = new MessageChannel();
    port1.onmessage = go;
    port2.postMessage(null);
  });

function show({ file, name, pass, message, ms }: Result): void {
  const row = document.createElement("li");
  row.className = pass ? "good" : "bad";
  row.append(`${pass ? "passed" : "FAILED"}: ${name} `);
  row.append(Object.assign(document.createElement("small"), { textContent: `${file}, ${ms.toFixed(0)} ms` }));
  if (message) row.append(Object.assign(document.createElement("pre"), { textContent: message }));
  rows.append(row);
}

/** The checks of one file. A file that does not load, or has none, is itself a check that failed. */
async function load(file: string): Promise<Checks> {
  try {
    const address = new URL(file, location.href).href;
    const { default: checks } = (await import(address)) as { default?: Checks };
    if (checks && Object.keys(checks).length) return checks;
    throw new Error("The file has no checks: they are its default export, an object of functions.");
  } catch (e) {
    return { "the file loads": () => Promise.reject(e) };
  }
}

/** Fills in the link that reports a result, where the page has one. Whoever follows it sees what they are about to send. */
function report(results: Result[]): void {
  const tell = document.querySelector<HTMLAnchorElement>("#tell");
  if (!tell) return;
  const gl = document.createElement("canvas").getContext("webgl2");
  const card = gl?.getParameter(gl.getExtension("WEBGL_debug_renderer_info")?.UNMASKED_RENDERER_WEBGL ?? gl.RENDERER) as string | undefined;
  const bad = results.filter(({ pass }) => !pass).map(({ name, file, message }) => `- ${name} (${file}): ${message.slice(0, 200)}`);
  const body = [heading.textContent, `Browser: ${navigator.userAgent}`, `Graphics card: ${card ?? "none with WebGL2"}`, bad.join("\n")].join("\n\n");
  // An address can only be so long.
  tell.search = new URLSearchParams({ title: `Checks: ${heading.textContent}`, body: body.slice(0, 4000) }).toString();
  tell.hidden = false;
}

async function all(): Promise<Result[]> {
  const results: Result[] = [];
  const files = (await (await fetch("checks.json")).json()) as string[];
  for (const file of files) {
    for (const [name, check] of Object.entries(await load(file))) {
      if (!only.some((word) => `${file} ${name}`.toLowerCase().includes(word))) continue;
      heading.textContent = `Running check ${results.length + 1}`;
      await breath();
      const since = performance.now();
      const message = await run(check, Object.assign(document.createElement("canvas"), { width: 64, height: 64 }), patience);
      const result = { file, name, pass: message === null, message: message ?? "", ms: performance.now() - since };
      results.push(result);
      show(result);
    }
  }
  const bad = results.filter((r) => !r.pass).length;
  heading.textContent = bad ? `${bad} of ${results.length} failed` : `All ${results.length} passed`;
  report(results);
  window.results = results;
  return results;
}

window.finished = all();

/**
 * Runs the checks of every `*.gpu.ts` file beside it in a real WebGL2 context, one after the other: start `bun run dev` and open
 * /_gpu/, or /_gpu/?only=shadow for those whose file or name has this word in it, or one of several with commas between them.
 * `window.finished` gives the results as soon as all have run; from then on they are in `window.results` as well.
 */
import { run, type Checks, type Result } from "./frame.ts";

declare global {
  interface Window {
    finished: Promise<Result[]>;
    results?: Result[];
  }
}

const only = (new URLSearchParams(location.search).get("only")?.toLowerCase() ?? "").split(",");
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

async function all(): Promise<Result[]> {
  const results: Result[] = [];
  const files = (await (await fetch("checks.json")).json()) as string[];
  for (const file of files) {
    for (const [name, check] of Object.entries(await load(file))) {
      if (!only.some((word) => `${file} ${name}`.toLowerCase().includes(word))) continue;
      heading.textContent = `Running check ${results.length + 1}`;
      await breath();
      const since = performance.now();
      const message = await run(check, Object.assign(document.createElement("canvas"), { width: 64, height: 64 }));
      const result = { file, name, pass: message === null, message: message ?? "", ms: performance.now() - since };
      results.push(result);
      show(result);
    }
  }
  const bad = results.filter((r) => !r.pass).length;
  heading.textContent = bad ? `${bad} of ${results.length} failed` : `All ${results.length} passed`;
  window.results = results;
  return results;
}

window.finished = all();

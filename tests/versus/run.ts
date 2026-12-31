/**
 * Runs the same scenes on this engine and on another one and shows how long each picture took: `bun run dev --against <folder of
 * three>`, then /_versus/. `?only=lamps` runs one race, `?n=2000` changes how many things are in it, `?ms=9000` how long it takes, and
 * `?profile` also says in which functions the time went (Chrome only).
 *
 * `step` is the time in which the page moves everything, `script` the time that `render` keeps the page busy. `whole` is the time
 * from the call of `render` until the picture is finished, with the work of the browser and of the graphics card. Each engine runs in
 * a frame of its own, so that neither warms the other one up. The numbers are those in the middle; `quiet` is what `script` comes to
 * when nothing else is going on in the computer: a tenth of the pictures are faster than that.
 */
import { engineOf, RACES } from "./scenes.ts";

interface Outcome {
  race: string;
  engine: string;
  n: number;
  /** The first picture, with everything that has to be built for it. */
  first: number;
  step: number;
  script: number;
  quiet: number;
  whole: number;
  calls: number;
  programs: number;
  trouble: string;
  /** The functions that took the most time, each with its share in percent. */
  profile?: string[];
}
/** See https://wicg.github.io/js-self-profiling/. */
interface Trace {
  frames: { name: string; line?: number }[];
  stacks: { frameId: number; parentId?: number }[];
  samples: { stackId?: number }[];
}
declare class Profiler {
  constructor(options: { sampleInterval: number; maxBufferSize: number });
  stop(): Promise<Trace>;
}
declare global {
  interface Window {
    outcome?: Promise<Outcome>;
    outcomes?: Promise<Outcome[]>;
  }
}

const asked = new URLSearchParams(location.search);
/** The number that so large a part of the others is smaller than. */
const among = (list: number[], part: number): number => list.toSorted((a, b) => a - b)[Math.floor(list.length * part)]!;

/** Shares of the time by function: first what was done in the function itself, then what was done until it came back. */
function shares({ frames, stacks, samples }: Trace): string[] {
  const own = new Map<string, number>();
  const all = new Map<string, number>();
  const add = (to: Map<string, number>, name: string) => to.set(name, (to.get(name) ?? 0) + 1);
  const named = (stack: { frameId: number }) => `${frames[stack.frameId]!.name || "(nameless)"}:${frames[stack.frameId]!.line ?? "-"}`;
  for (const { stackId } of samples) {
    if (stackId === undefined) continue;
    add(own, named(stacks[stackId]!));
    const met = new Set<string>();
    for (let at: number | undefined = stackId; at !== undefined; at = stacks[at]!.parentId) met.add(named(stacks[at]!));
    for (const name of met) add(all, name);
  }
  const top = (of: Map<string, number>) =>
    [...of]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 24)
      .map(([name, times]) => `${((times / samples.length) * 100).toFixed(1)}% ${name}`);
  return ["-- itself --", ...top(own), "-- with all it calls --", ...top(all)];
}

/** One race on one engine, in this very page. */
async function run(race: string, engine: string, n: number): Promise<Outcome> {
  const E = await engineOf(engine === "azula" ? undefined : engine);
  const canvas = Object.assign(document.createElement("canvas"), { width: 1920, height: 1080 });
  document.body.replaceChildren(canvas);
  document.body.style.margin = "0";
  const said: string[] = [];
  const { error } = console;
  console.error = (...words: unknown[]) => {
    said.push(words.map(String).join(" ").slice(0, 400));
    error(...words);
  };
  const renderer = new E.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
  renderer.setSize(1920, 1080, false);
  renderer.shadowMap.enabled = !!RACES[race]!.shadows;
  const { scene, camera, step } = RACES[race]!.make(E, n);
  const gl = renderer.getContext() as WebGL2RenderingContext;
  const pixel = new Uint8Array(4);
  const finish = () => gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
  finish();

  const since = performance.now();
  step(0);
  renderer.render(scene, camera);
  finish();
  const first = performance.now() - since;

  const steps: number[] = [];
  const script: number[] = [];
  const whole: number[] = [];
  const profiler = asked.has("profile") ? new Profiler({ sampleInterval: 10, maxBufferSize: 100_000 }) : null;
  const until = performance.now() + Number(asked.get("ms") ?? 4000);
  for (let i = 1; performance.now() < until || i < 12; i++) {
    const before = performance.now();
    step(i / 60);
    const begin = performance.now();
    steps.push(begin - before);
    renderer.render(scene, camera);
    script.push(performance.now() - begin);
    finish();
    whole.push(performance.now() - begin);
    // The page has to breathe, or the browser takes it for dead. A picture that nobody waits for is also not measured.
    if (i % 10 === 0) await new Promise((next) => requestAnimationFrame(next));
  }
  // The first pictures still run slowly, because the browser has not made the code fast yet.
  const settled = (list: number[], part = 0.5) => among(list.slice(list.length >> 2), part);
  const programs = renderer.info.programs as unknown;
  return {
    race,
    engine,
    n,
    first,
    step: settled(steps),
    script: settled(script),
    quiet: settled(script, 0.1),
    whole: settled(whole),
    calls: renderer.info.render.calls,
    programs: Array.isArray(programs) ? programs.length : Number(programs),
    trouble: said[0] ?? "",
    ...(profiler ? { profile: shares(await profiler.stop()) } : {}),
  };
}

/** All races on both engines, one after the other, with a table of what came out. */
async function all(): Promise<Outcome[]> {
  const other = (await (await fetch("other.json")).json()) as { name: string; entry: string } | null;
  const engines = [["azula", "Azula.shader"], ...(other ? [[other.entry, other.name]] : [])] as [string, string][];
  const outcomes: Outcome[] = [];
  const table = document.createElement("table");
  const heading = document.createElement("h1");
  document.body.replaceChildren(heading, table);
  table.innerHTML = "<tr><th>race<th>engine<th>first picture<th>step<th>script<th>quiet<th>whole<th>calls<th>programs<th></tr>";
  const names = Object.keys(RACES).filter((name) => !asked.get("only") || asked.get("only")!.split(",").includes(name));
  for (const race of names) {
    const { what, n: usual } = RACES[race]!;
    const n = Number(asked.get("n")) || usual;
    for (const [engine, name] of engines) {
      heading.textContent = `${n} ${what}: ${name}`;
      const frame = document.createElement("iframe");
      frame.src = `?race=${race}&engine=${encodeURIComponent(engine)}&n=${n}&ms=${asked.get("ms") ?? 4000}${asked.has("profile") ? "&profile" : ""}`;
      document.body.append(frame);
      while (!frame.contentWindow?.outcome) await new Promise((next) => setTimeout(next, 20));
      const outcome = await frame.contentWindow.outcome;
      frame.contentDocument!.querySelector("canvas")?.getContext("webgl2")?.getExtension("WEBGL_lose_context")?.loseContext();
      frame.remove();
      outcomes.push(outcome);
      const cells = [
        `${n} ${what}`,
        name,
        ...[outcome.first, outcome.step, outcome.script, outcome.quiet, outcome.whole].map((ms) => `${ms.toFixed(2)} ms`),
        outcome.calls,
        outcome.programs,
        outcome.trouble.slice(0, 80),
      ];
      const row = table.insertRow();
      for (const text of cells) row.insertCell().textContent = String(text);
    }
  }
  heading.textContent = "Finished";
  return outcomes;
}

const race = asked.get("race");
if (race) window.outcome = run(race, asked.get("engine") ?? "azula", Number(asked.get("n")) || RACES[race]!.n);
else window.outcomes = all();

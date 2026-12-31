/**
 * Two engines with the same scene side by side, for people to look at: `bun run dev --against <folder of three>`, then
 * /_versus/duel.html. They take turns, a few seconds each, so that neither slows the other down, and the world goes on where the other
 * one left it. A click on one side keeps it running, and another click lets them take turns again.
 *
 * Under each stands how many pictures a second really arrive on the screen, which never shows more than it can, and for how long each
 * picture keeps the page busy. The strip shows the last pictures: the higher a line, the longer it took until that one was there.
 */
import { engineOf, RACES, type Engine, type Race } from "./scenes.ts";

interface Side {
  name: string;
  E: Engine;
  box: HTMLElement;
  strip: CanvasRenderingContext2D;
  renderer?: InstanceType<Engine["WebGLRenderer"]>;
  race?: Race;
  trouble: string;
  /** Milliseconds from one picture to the next, and those in which the page was busy with it. */
  gaps: number[];
  busy: number[];
}

const TURN = 4000;
const KEPT = 180;
const asked = new URLSearchParams(location.search);
const find = <T extends Element>(what: string, within: ParentNode = document) => within.querySelector<T>(what)!;
const [heading, slider, count, footer] = [find("h1"), find<HTMLInputElement>("input"), find("output"), find("footer")];
const mean = (list: number[]): number => list.reduce((sum, n) => sum + n, 0) / Math.max(list.length, 1);

function side(name: string, E: Engine): Side {
  const box = document.createElement("section");
  box.innerHTML = `<div class="say"><strong></strong><b>–</b><span></span><canvas width="720" height="44"></canvas></div>`;
  find("strong", box).textContent = name;
  footer.before(box);
  return { name, E, box, strip: find<HTMLCanvasElement>(".say canvas", box).getContext("2d")!, trouble: "", gaps: [], busy: [] };
}

/** What an engine complains about belongs to the one that is at work. */
let speaking: Side | null = null;
const { error } = console;
console.error = (...words: unknown[]) => {
  const lines = words.map(String).join(" ").split("\n").filter(Boolean);
  // The first line of a long complaint seldom says what is wrong.
  if (speaking && !speaking.trouble) speaking.trouble = `nothing to see: ${lines.find((line) => /exceed|ERROR:/.test(line)) ?? lines[0]}`.slice(0, 120);
  error(...words);
};

/** Builds the scene anew on one side. */
function build(at: Side, name: string, n: number): void {
  const { E, box } = at;
  at.renderer?.dispose();
  const old = find<HTMLCanvasElement>(":scope > canvas", box);
  old?.getContext("webgl2")?.getExtension("WEBGL_lose_context")?.loseContext();
  old?.remove();
  const canvas = document.createElement("canvas");
  box.prepend(canvas);
  speaking = at;
  at.trouble = "";
  at.gaps = [];
  at.busy = [];
  at.renderer = new E.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
  at.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  at.renderer.shadowMap.enabled = !!RACES[name]!.shadows;
  at.race = RACES[name]!.make(E, n);
  fit(at);
  find("b", box).textContent = "–";
  find("span", box).textContent = "";
}
function fit({ box, renderer, race }: Side): void {
  const { clientWidth: width, clientHeight: height } = box;
  renderer!.setSize(width, height, false);
  race!.camera.aspect = width / height;
  race!.camera.updateProjectionMatrix();
}

/** Writes down how it is going. */
function tell({ box, renderer, gaps, busy, trouble, strip }: Side): void {
  find("b", box).textContent = trouble ? "0" : (1000 / mean(gaps.slice(-60))).toFixed(0);
  const { calls } = renderer!.info.render;
  const orders = `${calls.toLocaleString("en")} draw call${calls === 1 ? "" : "s"}`;
  find("span", box).textContent = trouble || `pictures a second · each keeps the page busy for ${mean(busy.slice(-60)).toFixed(1)} ms · ${orders}`;
  const { width, height } = strip.canvas;
  strip.clearRect(0, 0, width, height);
  gaps.forEach((gap, i) => {
    strip.fillStyle = gap > 20 ? "#ff8a70" : "#8fb8ff";
    const high = Math.min(height, (gap / 66) * height);
    strip.fillRect((i * width) / KEPT, height - high, width / KEPT - 1, high);
  });
}

const other = (await (await fetch("other.json")).json()) as { name: string; entry: string } | null;
const sides = [...(other ? [side(other.name, await engineOf(other.entry))] : []), side("Azula.shader", await engineOf())];
if (!other) heading.textContent = "There is nobody to compare with. Start again with: bun run dev --against <folder of three>";

let name = "";
let [turn, since, last, world, held] = [0, 0, 0, 0, false];

function show(next: string, n = RACES[next]!.n): void {
  name = next;
  const { what, n: usual } = RACES[name]!;
  Object.assign(slider, { min: String(Math.ceil(usual / 10)), max: String(usual * 5), step: String(Math.ceil(usual / 10)), value: String(n) });
  count.textContent = n.toLocaleString("en");
  heading.textContent = `${n.toLocaleString("en")} ${what}`;
  document.title = `${name}: two engines, one scene`;
  for (const button of footer.querySelectorAll("button")) button.setAttribute("aria-pressed", String(button.textContent === name));
  for (const at of sides) build(at, name, n);
  since = 0;
}
for (const race of Object.keys(RACES)) {
  const button = document.createElement("button");
  button.textContent = race;
  button.onclick = () => show(race);
  footer.append(button);
}
slider.oninput = () => void (count.textContent = Number(slider.value).toLocaleString("en"));
slider.onchange = () => show(name, Number(slider.value));
addEventListener("resize", () => sides.forEach(fit));
sides.forEach((at, i) => {
  at.box.onclick = () => {
    held = turn !== i || !held;
    turn = i;
    since = 0;
  };
});

function loop(now: number): void {
  requestAnimationFrame(loop);
  if (!since || (!held && now - since > TURN)) {
    if (since) turn = (turn + 1) % sides.length;
    since = now;
    last = 0;
    sides.forEach(({ box }, i) => box.classList.toggle("on", i === turn));
  }
  const at = sides[turn]!;
  speaking = at;
  world += last ? Math.min(now - last, 100) / 1000 : 0;
  const begin = performance.now();
  at.race!.step(world);
  at.renderer!.render(at.race!.scene, at.race!.camera);
  // What is left over from the other one's turn does not count, and neither does what has to be built for the first pictures.
  if (last && now - since > 500) {
    at.busy.push(performance.now() - begin);
    at.gaps.push(now - last);
    if (at.gaps.length > KEPT) at.gaps.shift();
    if (at.busy.length > KEPT) at.busy.shift();
    if (at.gaps.length % 10 === 0 || at.gaps.length === KEPT) tell(at);
  }
  last = now;
}

show(asked.get("race") ?? "mixed", Number(asked.get("n")) || undefined);
requestAnimationFrame(loop);

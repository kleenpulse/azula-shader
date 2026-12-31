/**
 * Runs the add-ons of another engine on this one, word for word as they are, and compares each picture with the one that their own engine
 * makes of them: `bun run dev --against <folder of three>`, then /_versus/addons.html. `?only=bloom` runs one, and `&stay` keeps the page
 * from loading itself again. The bare name that the add-ons import stands for this engine in one frame and for the other in the next.
 */
import type * as Azula from "../../index.ts";
import { dice } from "./scenes.ts";
import { SCENES } from "./borrowed.ts";

export interface Stage {
  T: typeof Azula;
  renderer: Azula.WebGLRenderer;
  scene: Azula.Scene;
  camera: Azula.PerspectiveCamera;
  /** Loads an add-on by its place in the folder of the other engine. */
  // biome-ignore lint/suspicious/noExplicitAny: nobody here knows what is in them
  get(path: string): Promise<any>;
}
/** Sets everything up. What comes back draws the picture at a time in seconds, or nothing if the scene is to be drawn as it is. */
export type Play = (stage: Stage) => Promise<((time: number) => void) | void>;

interface Picture {
  data: Uint8Array;
  trouble: string;
}
interface Outcome {
  scene: string;
  /** How far the two pictures are apart, of 255: on average, and how many of a thousand points by more than 12. */
  mean: number;
  apart: number;
  /** How much of the picture is not the same everywhere, so that an empty one is not taken for a good one. */
  painted: number;
  trouble: string;
}
declare global {
  interface Window {
    picture?: Promise<Picture>;
    compared?: Promise<Outcome[]>;
  }
}

const asked = new URLSearchParams(location.search);
const WIDTH = 640;
const HEIGHT = 360;
/** So many pictures are drawn before the one that counts: some effects need a few to get going. */
const PICTURES = 12;

/** Chance and time have to be the same for both. So everybody who asks for a random number has a dice of their own. */
function tame(): (time: number) => void {
  const dices = new Map<string, () => number>();
  Math.random = () => {
    const from = new Error().stack?.split("\n")[2] ?? "";
    let own = dices.get(from);
    if (!own) dices.set(from, (own = dice(7)));
    return own();
  };
  let now = 0;
  performance.now = () => now * 1000;
  Date.now = () => now * 1000;
  return (time) => void (now = time);
}

async function play(name: string): Promise<Picture> {
  const said: string[] = [];
  const { error } = console;
  console.error = (...words: unknown[]) => {
    said.push(words.map(String).join(" ").slice(0, 1200));
    error(...words);
  };
  const canvas = Object.assign(document.createElement("canvas"), { width: WIDTH, height: HEIGHT });
  document.body.replaceChildren(canvas);
  document.body.style.margin = "0";
  const setTime = tame();
  const data = new Uint8Array(WIDTH * HEIGHT * 4);
  try {
    // Where these names lead is up to the page: see addons.html.
    const load = (name: string) => import(name);
    const T = (await load("three")) as typeof Azula;
    const get = (path: string) => load(`three/addons/${path}`);
    const renderer = new T.WebGLRenderer({ canvas, stencil: true });
    renderer.setSize(WIDTH, HEIGHT, false);
    const scene = new T.Scene();
    const camera = new T.PerspectiveCamera(45, WIDTH / HEIGHT, 0.1, 200);
    camera.position.set(0, 3, 11);
    camera.lookAt(0, 0.6, 0);
    const draw = (await SCENES[name]!({ T, renderer, scene, camera, get })) ?? (() => renderer.render(scene, camera));
    const gl = renderer.getContext();
    for (let i = 0; i < PICTURES; i++) {
      setTime(1 + i / 60);
      draw(i / 60);
      if (i === PICTURES - 1) {
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        gl.readPixels(0, 0, WIDTH, HEIGHT, gl.RGBA, gl.UNSIGNED_BYTE, data);
      } else await new Promise((next) => setTimeout(next, 0));
    }
  } catch (e) {
    said.unshift(e instanceof Error ? `${e.name}: ${e.message} ${e.stack?.split("\n").slice(1, 5).join(" ")}` : String(e));
  }
  return { data, trouble: said[0] ?? "" };
}

function compare(scene: string, [ours, theirs]: Picture[]): Outcome {
  const [a, b] = [ours!.data, theirs!.data];
  let sum = 0;
  let apart = 0;
  const shades = new Set<number>();
  for (let i = 0; i < a.length; i += 4) {
    const far = Math.max(Math.abs(a[i]! - b[i]!), Math.abs(a[i + 1]! - b[i + 1]!), Math.abs(a[i + 2]! - b[i + 2]!));
    sum += far;
    if (far > 12) apart++;
    shades.add((b[i]! << 16) | (b[i + 1]! << 8) | b[i + 2]!);
  }
  const points = a.length / 4;
  const trouble = [ours!.trouble && `here: ${ours!.trouble}`, theirs!.trouble && `there: ${theirs!.trouble}`].filter(Boolean).join(" | ");
  return { scene, mean: sum / points, apart: (apart / points) * 1000, painted: shades.size, trouble };
}

/** As a picture on the page, the right way up. */
function show({ data }: Picture): HTMLCanvasElement {
  const canvas = Object.assign(document.createElement("canvas"), { width: WIDTH, height: HEIGHT });
  const image = new ImageData(WIDTH, HEIGHT);
  for (let y = 0; y < HEIGHT; y++) image.data.set(data.subarray((HEIGHT - 1 - y) * WIDTH * 4, (HEIGHT - y) * WIDTH * 4), y * WIDTH * 4);
  for (let i = 3; i < image.data.length; i += 4) image.data[i] = 255;
  canvas.getContext("2d")!.putImageData(image, 0, 0);
  return canvas;
}

async function all(): Promise<Outcome[]> {
  const other = (await (await fetch("other.json")).json()) as { name: string; entry: string } | null;
  const table = document.createElement("table");
  document.body.replaceChildren(table);
  table.insertAdjacentHTML("beforeend", `<tr><th>add-on<th>on Azula.shader<th>on ${other?.name ?? "nobody: start the server with --against"}<th>apart</tr>`);
  if (!other) return [];
  const outcomes: Outcome[] = [];
  const only = asked.get("only")?.split(",");
  for (const name of Object.keys(SCENES)) {
    if (only && !only.some((word) => name.includes(word))) continue;
    const pictures: Picture[] = [];
    for (const engine of ["azula", "other"]) {
      const frame = document.createElement("iframe");
      frame.src = `?${new URLSearchParams({ engine, scene: name, other: other.entry, stay: "" })}`;
      document.body.append(frame);
      await new Promise((loaded) => (frame.onload = loaded));
      const late = new Promise<Picture>((r) => setTimeout(() => r({ data: new Uint8Array(WIDTH * HEIGHT * 4), trouble: "it takes too long" }), 25_000));
      pictures.push(await Promise.race([frame.contentWindow!.picture!, late]));
      frame.remove();
    }
    const outcome = compare(name, pictures);
    outcomes.push(outcome);
    const row = table.insertRow();
    row.insertCell().textContent = name;
    for (const picture of pictures) row.insertCell().append(show(picture));
    row.insertCell().textContent = `${outcome.mean.toFixed(2)} on average, ${outcome.apart.toFixed(1)} ‰ clearly. ${outcome.trouble}`;
  }
  return outcomes;
}

const scene = asked.get("scene");
if (scene) window.picture = play(scene);
else window.compared = all();

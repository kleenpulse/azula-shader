/** The words over the picture. Where each of them stands follows from story time alone, so a stand-in for the page will do. */
import { afterAll, beforeAll, expect, test } from "bun:test";
import { createTimeline } from "../azula/timeline.ts";
import { createTypeLayer, type TypeLayerOptions } from "../azula/type.ts";
import { defaultLook, type Beat, type StageScene } from "../azula/types.ts";
import { PerspectiveCamera, Scene, Vector3 } from "../core/index.ts";

class Style {
  [name: string]: unknown;
  setProperty(name: string, value: string): void {
    this[name] = value;
  }
}
/** Just enough of an element to build words with. */
class Stand {
  className = "";
  textContent = "";
  parentElement: Stand | null = null;
  children: (Stand | string)[] = [];
  readonly dataset: Record<string, string> = {};
  readonly style = new Style();
  readonly clientWidth = 1600;
  readonly clientHeight = 900;
  constructor(readonly tag: string) {}
  append(...parts: (Stand | string)[]): void {
    for (const part of parts) if (part instanceof Stand) part.parentElement = this;
    this.children.push(...parts);
  }
  replaceChildren(): void {
    this.children = [];
  }
  /** All that is inside, in order. */
  get inside(): Stand[] {
    return this.children.flatMap((c) => (c instanceof Stand ? [c, ...c.inside] : []));
  }
  querySelector(tag: string): Stand | null {
    return this.inside.find((e) => e.tag === tag) ?? null;
  }
  /** The elements with a class. */
  all(name: string): Stand[] {
    return this.inside.filter((e) => e.className.split(" ").includes(name));
  }
  one(name: string): Stand {
    const found = this.all(name);
    if (found.length !== 1) throw new Error(`${found.length} elements called "${name}"`);
    return found[0]!;
  }
}

beforeAll(() => {
  Object.assign(globalThis, { document: { createElement: (tag: string) => new Stand(tag) } });
});
afterAll(() => {
  Reflect.deleteProperty(globalThis, "document");
});

const beat = (id: string, more: Partial<Beat> = {}): Beat => ({ id, scene: "room", move: 4, text: `the ${id},`, place: "left", ...more });

/** A room with a lamp in the middle of the picture, and a key behind the camera. */
function room() {
  const camera = new PerspectiveCamera(40, 16 / 9, 0.1, 100);
  camera.position.set(0, 0, 5);
  camera.updateMatrixWorld(true);
  const anchors = { lamp: new Vector3(), key: new Vector3(0, 0, 9) };
  return { scene: new Scene(), camera, look: defaultLook(), update() {}, anchors } satisfies StageScene;
}

function make(beats: Beat[], options?: TypeLayerOptions) {
  const host = new Stand("div");
  const timeline = createTimeline(beats);
  const scene = room();
  const layer = createTypeLayer(host as unknown as HTMLElement, timeline, options);
  const at = (T: number, o: { dim?: number; stood?: { beat: number; secs: number }; there?: boolean } = {}) =>
    layer.update(T, () => (o.there === false ? undefined : scene), o.dim ?? 1, o.stood);
  return { host, timeline, scene, layer, at };
}
const visible = (e: Stand) => e.style.visibility === "visible";
const lit = (words: Stand[]) => words.map((w) => w.style.opacity);

test("a clause is built of lines and words, and its sign stands by itself", () => {
  const { host } = make([beat("a", { text: "she *said it\nisn't* so,", sub: "that day", ink: "dark", size: 5 })]);
  const clause = host.one("clause");
  expect([clause.className, clause.style["--size"]]).toEqual(["clause left dark", "5"]);
  expect(clause.all("line")).toHaveLength(2);
  expect(clause.all("w").map((w) => [w.textContent, w.className])).toEqual([
    ["she", "w"],
    ["said", "w i"],
    ["it", "w i"],
    ["isn’t", "w i"],
    ["so", "w"],
  ]);
  // The last word and the sign never part at the end of a line.
  expect(host.one("tail").inside.map((e) => e.textContent)).toEqual(["so", ","]);
  expect(host.one("stop").textContent).toBe(",");
  expect(clause.querySelector("small")!.textContent).toBe("that day");
});

test("a beat without words, or with words of its own in the scene, builds none", () => {
  const { host } = make([beat("a", { text: "" }), beat("b", { inWorld: true })]);
  expect(host.children).toEqual([]);
});

test("the whole line stands when the beat waits, and is gone soon after the story has gone on", () => {
  const { host, timeline, at } = make([beat("a"), beat("b", { text: "one two three four five six seven eight nine.", sub: "a source" })]);
  const [first, second] = host.all("clause") as [Stand, Stand];
  at(timeline.stop[0]!);
  expect([visible(first), visible(second)]).toEqual([true, false]);
  expect(lit(first.all("w"))).toEqual(["1.000", "1.000"]);
  expect(first.all("w").map((w) => w.style.transform)).toEqual(["translate3d(0.0000em,0,0)", "translate3d(0.0000em,0,0)"]);
  at(timeline.stop[0]! + 0.25);
  expect(Number(first.all("w")[0]!.style.opacity)).toBeWithin(0.3, 0.7);
  at(timeline.stop[1]!);
  expect([visible(first), visible(second)]).toEqual([false, true]);
  expect(lit([...second.all("w"), second.one("stop"), second.querySelector("small")!])).toEqual(Array(11).fill("1.000"));
  // In the dark of a jump the words are dark, too.
  at(timeline.stop[1]!, { dim: 0.25 });
  expect(second.all("w")[4]!.style.opacity).toBe("0.250");
});

test("the words stand however short the move is, and at the beginning without any", () => {
  for (const move of [0, 0.2, 0.7, 1.2]) {
    const { host, timeline, at } = make([beat("a", { move, text: "one two three four five six seven,", sub: "a source" })]);
    at(timeline.stop[0]!);
    const clause = host.one("clause");
    const all = [...clause.all("w"), clause.one("stop"), clause.querySelector("small")!];
    expect([move, visible(clause), lit(all)]).toEqual([move, true, Array(9).fill("1.000")]);
  }
});

test("in a short move the words wait for it, stand when it is over, and have taken the place of the ones before", () => {
  for (const move of [0.1, 0.4, 0.8, 1.5, 2.5]) {
    const labels = [{ on: "lamp", text: "a lamp", after: 0 }];
    const { host, timeline, at } = make([
      beat("a", { move: 0, tag: { on: "lamp" }, labels }),
      beat("b", { move, text: "one two three four five six seven,", sub: "a source", tag: { on: "lamp" } }),
    ]);
    const [first, second] = host.all("clause");
    const [mark, next] = host.all("mark");
    at(timeline.stop[0]!);
    expect([move, visible(first!), visible(second!), visible(mark!), visible(next!)]).toEqual([move, true, false, true, false]);
    at(timeline.stop[1]!);
    expect([move, visible(first!), visible(second!), visible(mark!), visible(next!)]).toEqual([move, false, true, false, true]);
    expect([move, visible(host.one("pin"))]).toEqual([move, false]);
    expect([move, lit([...second!.all("w"), second!.one("stop"), second!.querySelector("small")!])]).toEqual([move, Array(9).fill("1.000")]);
  }
});

test("a mark that is told how long to stay does so, even beyond the next stop", () => {
  const { host, timeline, at } = make([beat("a", { move: 0, tag: { on: "lamp", stay: 6 } }), beat("b", { move: 2 })]);
  at(timeline.stop[1]!);
  expect(visible(host.one("mark"))).toBe(true);
});

test("where the words are follows from story time alone, whichever way it has gone", () => {
  const beats = [beat("a"), beat("b", { labels: [{ on: "lamp", text: "a lamp", after: 1 }] }), beat("c")];
  const looks = (host: Stand) => host.inside.filter((e) => !e.className.startsWith("mark")).map((e) => ({ ...e.style }));
  const wild = make(beats);
  for (const T of [9, 1, 11.7, 4.3, 0.1, 7.9, 12, 5]) wild.at(T);
  const calm = make(beats);
  for (const T of [0.1, 1, 4.3, 5, 7.9, 9, 11.7, 12]) calm.at(T);
  for (const T of [6.8, 8.2]) {
    wild.at(T);
    calm.at(T);
    const [a, b] = [looks(wild.host), looks(calm.host)];
    a.forEach((style, i) => {
      // What is hidden may have stayed where it was.
      if (visible(wild.host.inside[i]!)) expect(style).toEqual(b[i]!);
    });
  }
});

test("a mark hangs on its point, and its word turns into the second one when the story goes on", () => {
  const { host, timeline, at } = make([beat("a", { tag: { on: "lamp", side: "above", reach: 5, size: 6, dusk: 0.1 } }), beat("b")]);
  const mark = host.one("mark");
  const [first, second] = mark.inside.filter((e) => e.tag === "b") as [Stand, Stand];
  expect([mark.className, mark.style["--reach"], mark.style["--size"], mark.style["--dusk"]]).toEqual(["mark above light", "5", "6", "0.1"]);
  expect([first.textContent, second.textContent, second.className]).toEqual(["effect", "cause", "cause"]);
  const stop = timeline.stop[0]!;
  at(stop);
  expect([visible(mark), mark.style.transform]).toEqual([true, "translate3d(800.00px,450.00px,0)"]);
  expect([lit([first, second]), mark.style["--flip"], mark.style["--held"]]).toEqual([["1.000", "0.000"], "0.000", "1.000"]);
  at(stop + 0.5);
  expect([lit([first, second]), mark.style["--flip"]]).toEqual([["0.000", "1.000"], "1.000"]);
  at(stop + 1.7);
  expect(visible(mark)).toBe(false);
});

test("the words of a mark can be others, and it can come as the second one or not turn at all", () => {
  const tag = { on: "lamp" } as const;
  const beats = [beat("a", { tag }), beat("b", { tag: { ...tag, back: true } }), beat("c", { tag: { ...tag, turns: false } }), beat("d")];
  const { host, timeline, at } = make(beats, { marks: ["question", "answer"] });
  const words = host.all("mark").map((m) => m.inside.filter((e) => e.tag === "b"));
  expect(words.map((pair) => pair.map((e) => e.textContent))).toEqual(Array(3).fill(["question", "answer"]));
  expect(words[0]![1]!.className).toBe("answer");
  const [a, b, c] = timeline.stop as [number, number, number];
  at(b);
  expect(lit(words[1]!)).toEqual(["0.000", "1.000"]);
  at(b + 0.5);
  expect(lit(words[1]!)).toEqual(["1.000", "0.000"]);
  at(c + 0.09);
  expect(lit(words[2]!)).toEqual(["1.000", "0.000"]);
  at(c + 0.6);
  expect(visible(host.all("mark")[2]!)).toBe(false);
  at(a + 0.6);
  expect(visible(host.all("mark")[0]!)).toBe(true);
});

test("a mark goes along with its thing a little way, and then lets go", () => {
  const { host, timeline, scene, at } = make([beat("a", { tag: { on: "lamp" } }), beat("b")]);
  const mark = host.one("mark");
  const stop = timeline.stop[0]!;
  const x = () => Number(/\(([-\d.]+)px/.exec(String(mark.style.transform))![1]);
  at(stop);
  scene.anchors.lamp.x = 0.02;
  at(stop + 0.05);
  // At first it follows nearly all the way ...
  const near = 800 + (0.02 / (5 * Math.tan((20 * Math.PI) / 180) * (16 / 9))) * 800;
  expect(Math.abs(x() - near)).toBeLessThan(0.05);
  scene.anchors.lamp.x = 2;
  at(stop + 0.6);
  // ... and never further than six hundredths of the height. The ring and the line stay with the thing, so they fade.
  expect(x()).toBeWithin(800 + 50, 800 + 54.01);
  expect(mark.style["--held"]).toBe("0.000");
});

test("nothing hangs on what cannot be seen", () => {
  const { host, timeline, at } = make([
    beat("a", { tag: { on: "lamp" }, labels: [{ on: "key", text: "a key", after: 0 }] }),
    beat("b", { tag: { on: "nothing" } }),
  ]);
  const [first, second] = host.all("mark") as [Stand, Stand];
  at(timeline.stop[0]!, { there: false });
  expect(visible(first)).toBe(false);
  at(timeline.stop[0]!);
  expect([visible(first), visible(host.one("pin"))]).toEqual([true, false]);
  at(timeline.stop[1]!);
  expect(visible(second)).toBe(false);
});

test("a label comes with its own delay, and goes with the clause", () => {
  const { host, timeline, at } = make([
    beat("a", { labels: [{ on: "lamp", text: "it isn't lit", sub: "yet", after: 2, side: "left", reach: 3, ink: "dark" }] }),
    beat("b"),
  ]);
  const pin = host.one("pin");
  expect([pin.className, pin.style["--reach"]]).toEqual(["pin left dark", "3"]);
  expect(host.one("word").inside.map((e) => [e.tag, e.textContent])).toEqual([
    ["b", "it isn’t lit"],
    ["em", "yet"],
  ]);
  at(1.9);
  expect(visible(pin)).toBe(false);
  at(2.7);
  expect([visible(pin), pin.style.opacity, pin.style.transform]).toEqual([true, "1.000", "translate3d(800.00px,450.00px,0)"]);
  at(timeline.stop[0]! + 0.5);
  expect(visible(pin)).toBe(false);
});

test("a late line comes by itself after some waiting, and closes its bracket", () => {
  const { host, timeline, at } = make([beat("a", { late: { text: "she isn't here", after: 3, place: "right" } }), beat("b")]);
  const late = host.one("late");
  const brackets = late.inside.map((e) => e.textContent);
  expect([late.className, brackets, late.children[1]]).toEqual(["late right light", ["(", ")"], "she isn’t here"]);
  const T = timeline.stop[0]!;
  at(T, { stood: { beat: 0, secs: 2.9 } });
  expect(visible(late)).toBe(false);
  at(T, { stood: { beat: 1, secs: 9 } });
  expect(visible(late)).toBe(false);
  at(T, { stood: { beat: 0, secs: 6 } });
  expect([visible(late), late.style.opacity, late.style.transform]).toEqual([true, "1.000", "translate3d(0.000em,0,0)"]);
  expect(late.inside[1]!.style.opacity).toBe("1.000");
});

test("a clause can get other words while the show runs", () => {
  const { host, timeline, layer, at } = make([beat("a"), beat("b", { inWorld: true })]);
  layer.rewrite("a", "seven minutes ago,\nsomebody left.");
  layer.rewrite("b", "nothing to see");
  layer.rewrite("nobody", "nothing at all");
  at(timeline.stop[0]!);
  expect(host.all("w").map((w) => w.textContent)).toEqual(["seven", "minutes", "ago,", "somebody", "left"]);
  expect([lit(host.all("w")), host.one("stop").textContent]).toEqual([Array(5).fill("1.000"), "."]);
});

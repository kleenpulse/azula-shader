/** A whole show with a stand-in for the graphics card: in which order it gets ready, how it survives, and what it leaves behind. */
import { afterAll, afterEach, beforeAll, expect, mock, test } from "bun:test";
import type { Show, ShowOptions } from "../azula/showtypes.ts";
import type { StageOptions } from "../azula/stage.ts";
import type { Beat, SceneContext, SceneFactory } from "../azula/types.ts";
import * as real from "../azula/stage.ts";

/** An element of a page, as far as a show needs one. */
class Stand extends EventTarget {
  className = "";
  textContent = "";
  ariaLive = "";
  parent: Stand | null = null;
  children: (Stand | string)[] = [];
  readonly dataset = {};
  readonly clientWidth = 1600;
  readonly clientHeight = 900;
  readonly style: Record<string, unknown> = { setProperty: (name: string, value: string) => (this.style[name] = value) };
  readonly animate = mock();
  constructor(readonly tag: string) {
    super();
  }
  private put(parts: (Stand | string)[]): (Stand | string)[] {
    for (const part of parts) if (part instanceof Stand) part.parent = this;
    return parts;
  }
  append(...parts: (Stand | string)[]): void {
    this.children.push(...this.put(parts));
  }
  prepend(...parts: (Stand | string)[]): void {
    this.children.unshift(...this.put(parts));
  }
  remove(): void {
    if (this.parent) this.parent.children = this.parent.children.filter((c) => c !== this);
    this.parent = null;
  }
  replaceWith(other: Stand): void {
    this.parent!.children = this.parent!.children.map((c) => (c === this ? other : c));
    other.parent = this.parent;
  }
  replaceChildren(): void {
    this.children = [];
  }
  querySelector(): Stand {
    return this.children.find((c) => c instanceof Stand) as Stand;
  }
}

/** A stage that builds scenes, but draws nothing: it only writes down what is asked of it. */
class Pretend {
  readonly scenes = new Map<string, unknown>();
  readonly ids: string[];
  readonly loads: string[][] = [];
  readonly drawn: number[] = [];
  readonly sizes: number[] = [];
  readonly post = { still: mock() };
  readonly resize = mock();
  readonly dispose = mock();
  readonly cost = 1;
  readonly card = null;
  readonly strain = null;
  scale = 1;
  lost = false;
  broken = false;
  readonly renderer = { getContext: () => ({ isContextLost: () => this.lost }) };
  constructor(
    readonly canvas: Stand,
    readonly o: StageOptions,
  ) {
    this.ids = [...new Set(o.timeline.beats.map((b) => b.scene))];
  }
  async load(ids: string[], progress: (share: number) => void): Promise<void> {
    this.loads.push(ids);
    for (const id of ids) {
      const make = this.o.factories[id];
      if (!make) throw new Error(`No scene called "${id}"`);
      this.scenes.set(id, await make({ go: this.o.go, play: this.o.play } as SceneContext));
    }
    progress(1);
  }
  frame = (T: number) => ({ T });
  show = ({ T }: { T: number }) => {
    if (this.broken) throw new Error("nothing can be drawn");
    this.drawn.push(T);
  };
  draw = this.show;
  setScale(scale: number): void {
    this.scale = scale;
    this.sizes.push(scale);
  }
}

let createShow: (o: ShowOptions) => Show;
const stages: Pretend[] = [];
let locked = 0;
/** The pictures that have been asked for, and the time that they see. */
let frames = new Map<number, (now: number) => void>();
let now = 0;
let count = 0;
let watched: { hear(): void; on: boolean }[] = [];
const page = { head: new Stand("head"), body: new Stand("body") };
const kept = { ...real };
const { error, setTimeout: slowly } = { ...console, setTimeout: globalThis.setTimeout };
const said = mock();

beforeAll(async () => {
  mock.module("../azula/stage.ts", () => ({
    ...kept,
    createStage(canvas: Stand, o: StageOptions) {
      if (locked-- > 0) throw new Error("no card");
      stages.push(new Pretend(canvas, o));
      return stages.at(-1);
    },
  }));
  ({ createShow } = await import("../azula/show.ts"));
  console.error = said;
  // What takes a card seconds has to be over within a moment here.
  globalThis.setTimeout = ((then: () => void, ms = 0) => slowly(then, ms / 20)) as typeof setTimeout;
  Object.assign(globalThis, {
    document: { ...page, createElement: (tag: string) => new Stand(tag), fonts: { load: async () => [] } },
    requestAnimationFrame: (then: (now: number) => void) => (frames.set(++count, then), count),
    cancelAnimationFrame: (id: number) => frames.delete(id),
    devicePixelRatio: 1,
    matchMedia: () => ({
      addEventListener: (_: string, hear: () => void, { signal }: { signal: AbortSignal }) => {
        const ear = { hear, on: true };
        watched.push(ear);
        signal.addEventListener("abort", () => (ear.on = false));
      },
    }),
    ResizeObserver: class {
      private readonly ear: (typeof watched)[number];
      constructor(hear: () => void) {
        this.ear = { hear, on: false };
        watched.push(this.ear);
      }
      observe(): void {
        this.ear.on = true;
      }
      disconnect(): void {
        this.ear.on = false;
      }
    },
  });
});
afterAll(() => {
  mock.module("../azula/stage.ts", () => kept);
  console.error = error;
  globalThis.setTimeout = slowly;
  for (const name of ["document", "requestAnimationFrame", "cancelAnimationFrame", "devicePixelRatio", "matchMedia", "ResizeObserver"])
    Reflect.deleteProperty(globalThis, name);
});

let shows: Show[] = [];
afterEach(() => {
  for (const show of shows) show.dispose();
  shows = [];
  stages.length = 0;
  frames = new Map();
  watched = [];
  locked = 0;
  said.mockClear();
});

/** Lets the story run for some seconds, at sixty pictures a second. */
const run = (secs: number) => {
  now = Math.max(now, performance.now());
  for (let i = 0; i < secs * 60; i++) {
    now += 1000 / 60;
    const due = [...frames];
    frames.clear();
    for (const [, then] of due) then(now);
  }
};
const until = async (true_: () => boolean, what: string) => {
  for (let i = 0; i < 400 && !true_(); i++) {
    await Bun.sleep(5);
    run(0.05);
  }
  if (!true_()) throw new Error(`It never happened: ${what}`);
};
const plain: SceneFactory = () => ({}) as never;
const beat = (id: string, scene: string, more: Partial<Beat> = {}): Beat => ({ id, scene, move: 1, text: `${id},`, place: "left", ...more });
const five = [beat("a", "one"), beat("b", "one"), beat("c", "two"), beat("d", "three"), beat("e", "four")];
const scenes = { one: plain, two: plain, three: plain, four: plain };
const start = (o: ShowOptions): Show => {
  shows.push(createShow({ controls: false, ...o }));
  return shows.at(-1)!;
};
const stage = () => stages.at(-1)!;

test("one scene is a show: it fills the page, and runs", async () => {
  const show = start({ scene: plain });
  expect(page.body.children).toEqual([show.root as unknown as Stand]);
  expect((show.root as unknown as Stand).children.map((c) => (c as Stand).tag)).toEqual(["canvas", "div"]);
  expect((page.head.children[0] as Stand).textContent).toStartWith("@layer azula {");
  expect([frames.size, show.canvas.style.opacity]).toEqual([0, "0"]);
  await show.shown;
  await show.ready;
  expect(show.canvas.style.opacity).toBe("");
  run(1);
  expect(stage().drawn.length).toBeWithin(60, 62);
  expect([show.director.T, show.memory.ready, show.sound.state]).toEqual([0, 1, "off"]);
  expect(show.director.life).toBeCloseTo(1, 1);
  show.next();
  run(1);
  expect(show.director.target).toBe(0);
});

test("the scene that is on comes first, then its neighbours, and the rest while the picture stands still", async () => {
  const beats: string[] = [];
  const show = start({ beats: five, scenes, at: "c", onBeat: (id) => beats.push(id) });
  expect([show.director.T, show.director.target]).toEqual([3, 2]);
  await until(() => stage().loads.length === 3, "three scenes");
  expect(stage().loads).toEqual([["two"], ["three"], ["one"]]);
  expect(show.memory.ready).toBe(0.75);
  // The last one is far away, and waits for a moment of rest.
  await Bun.sleep(50);
  expect([stage().loads.length, show.director.stood.secs < 2]).toEqual([3, true]);
  run(2);
  await show.ready;
  expect(stage().loads[3]).toEqual(["four"]);
  expect([show.memory.ready, stage().sizes]).toEqual([1, [1]]);
  expect(beats).toEqual(["c"]);
});

test("no key moves a show that nobody can see yet, and one press waits for a scene that is still being built", async () => {
  let open = () => {};
  const slow = new Promise<void>((go) => (open = go));
  const show = start({ beats: five, scenes: { ...scenes, two: async () => (await slow, {}) as never } });
  for (let i = 0; i < 3; i++) show.next();
  show.go("e");
  await show.shown;
  run(3);
  expect([show.director.target, show.director.T]).toEqual([0, 1]);
  show.next();
  run(2);
  show.next();
  show.next();
  run(2);
  expect(show.director.target).toBe(1);
  open();
  await until(() => show.director.target === 2, "the press is carried out");
  run(2);
  expect(show.director.waiting).toBe(true);
  show.back();
  run(2);
  expect(show.director.target).toBe(1);
});

test("the story ends at its last beat, or goes round if it is told to", async () => {
  for (const loop of [false, true]) {
    const beats = [five[0]!, five[1]!, five[0]!].map((b, i) => ({ ...b, id: `${b.id}${i}` }));
    const heard: string[] = [];
    const show = start({ beats, scenes, loop, onBeat: (id) => heard.push(id) });
    await show.ready;
    run(2);
    for (let i = 0; i < 3; i++) {
      show.next();
      // The first press after the end needs a moment, because the last one of a story is easily doubled.
      run(5);
    }
    expect([show.director.target, heard]).toEqual(loop ? [1, ["a0", "b1", "a2", "a0", "b1"]] : [2, ["a0", "b1", "a2"]]);
  }
});

test("a name that no beat has begins at the first one, and is an error later", async () => {
  const show = start({ beats: five, scenes, at: "constructor" });
  expect(show.director.target).toBe(0);
  await show.shown;
  expect(() => show.go("nowhere")).toThrow('No beat called "nowhere"');
  // The end of a story that goes round is its beginning.
  expect(start({ beats: five, scenes, at: "e", loop: true }).director.target).toBe(0);
  expect(start({ beats: five, scenes, at: "e" }).director.target).toBe(4);
});

test("a card that gives up gets a fresh canvas, and the story stands where it stood", async () => {
  const show = start({ beats: five, scenes, at: "b" });
  await until(() => stage().loads.length === 2, "the first scenes");
  const [old, canvas] = [stage(), show.canvas];
  old.setScale(0.76);
  old.lost = true;
  // The first tries are in vain.
  locked = 1;
  canvas.dispatchEvent(new Event("webglcontextlost"));
  run(1);
  const drawn = old.drawn.length;
  run(1);
  expect([old.drawn.length, old.dispose.mock.calls.length]).toEqual([drawn, 1]);
  // The words and the clock go on without a picture.
  expect(show.director.stood.secs).toBeGreaterThan(1.5);
  await until(() => stages.length === 2 && stage().drawn.length > 0, "a second stage");
  expect(show.stage).toBe(stage() as never);
  expect(show.canvas).not.toBe(canvas);
  expect((show.root as unknown as Stand).children[0]).toBe(show.canvas as never);
  expect([stage().loads[0], stage().sizes[0], show.director.target, show.memory.ready]).toEqual([["one"], 0.76, 1, 0.5]);
  // What the old canvas still says is no news.
  canvas.dispatchEvent(new Event("webglcontextlost"));
  await Bun.sleep(100);
  expect(stages).toHaveLength(2);
});

test("a scene that cannot be drawn is tried on a fresh card, but not for ever", async () => {
  const show = start({ scene: plain });
  await show.ready;
  for (const tries of [1, 2, 3, 4]) {
    stage().broken = true;
    run(1);
    if (tries < 4) await until(() => stages.length === tries + 1, "another try");
  }
  await Bun.sleep(100);
  run(2);
  expect(stages).toHaveLength(4);
  // Once for each of them, and not sixty times a second.
  expect(said).toHaveBeenCalledTimes(4);
});

test("a scene that cannot be built is told, once and in its own words", async () => {
  const told = mock();
  const fails = () => Promise.reject(new Error("The model is missing"));
  const show = start({ beats: five, scenes: { ...scenes, two: fails }, onProblem: told });
  await show.shown;
  await until(() => told.mock.calls.length > 0, "somebody is told");
  await expect(show.ready).rejects.toThrow("The model is missing");
  expect([told.mock.calls, said.mock.calls.length]).toEqual([[["The model is missing"]], 1]);
  // The rest of the story can still be seen, up to there.
  run(3);
  show.next();
  show.next();
  run(2);
  expect(show.director.target).toBe(1);
});

test("without a graphics card nothing is put on the page, and the page is told why", () => {
  const told = mock();
  locked = 1;
  expect(() => start({ scene: plain, onProblem: told })).toThrow("graphics card");
  expect(told).toHaveBeenCalledTimes(1);
  expect([page.head.children, page.body.children, frames.size, watched]).toEqual([[], [], 0, []]);
});

test("a still draws exactly the moment that is asked for, and nothing by itself", async () => {
  const show = start({ beats: five, scenes, still: true, at: "b" });
  await show.ready;
  expect(stage().loads).toEqual([["one", "two", "three", "four"]]);
  expect([frames.size, stage().drawn, stage().sizes]).toEqual([0, [2], []]);
  show.seek(3.25);
  expect([stage().drawn, show.director.life]).toEqual([[2, 3.25], 3.25]);
  // With another size the canvas is empty, so it is drawn again.
  const resized = stage().resize.mock.calls.length;
  watched[0]!.hear();
  expect([stage().drawn, stage().resize.mock.calls.length]).toEqual([[2, 3.25, 3.25], resized + 1]);
});

test("a running show takes a new size in just before it draws", async () => {
  const show = start({ scene: plain });
  await show.ready;
  const resized = stage().resize.mock.calls.length;
  for (const ear of [...watched]) ear.hear();
  expect(stage().resize.mock.calls.length).toBe(resized);
  run(0.1);
  expect(stage().resize.mock.calls.length).toBe(resized + 1);
});

test("nothing is left of a show that has ended, whenever that is", async () => {
  for (const when of ["at once", "halfway", "at the end", "while the card is gone"]) {
    const show = start({ beats: five, scenes });
    if (when !== "at once") await show.shown;
    if (when === "at the end") {
      run(4);
      await until(() => show.memory.ready === 1, "everything is ready");
    }
    const mine = stage();
    if (when === "while the card is gone") show.canvas.dispatchEvent(new Event("webglcontextlost"));
    show.dispose();
    const [loads, drawn, many] = [mine.loads.length, mine.drawn.length, stages.length];
    await Bun.sleep(60);
    run(1);
    expect([when, frames.size, page.body.children, page.head.children, watched.some((w) => w.on)]).toEqual([when, 0, [], [], false]);
    expect([when, mine.loads.length, mine.drawn.length, stages.length]).toEqual([when, loads, drawn, many]);
    expect(mine.dispose.mock.calls.length).toBeGreaterThan(0);
  }
});

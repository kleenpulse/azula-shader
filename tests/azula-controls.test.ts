/** Keys, clicker and mouse: what goes on, what goes back, what is left to the page, and that nothing stays behind. */
import { afterEach, beforeEach, expect, mock, test } from "bun:test";
import { startControls, type ControlsOptions } from "../azula/controls.ts";
import type { Show } from "../azula/showtypes.ts";
import { newPointer } from "../azula/stage.ts";

/** Something that is listened to, and that knows by what. */
class Ears extends EventTarget {
  readonly types: string[] = [];
  override addEventListener(type: string, hear: EventListenerOrEventListenerObject, options?: AddEventListenerOptions): void {
    super.addEventListener(type, hear, options);
    this.types.push(type);
    options?.signal?.addEventListener("abort", () => this.types.splice(this.types.indexOf(type), 1));
  }
}
class Stand extends Ears {
  readonly style: Record<string, string> = {};
  tabIndex = -1;
  requestFullscreen = mock(async () => void Object.assign(page, { fullscreenElement: this }));
  setPointerCapture = mock((_: number) => {});
  constructor(readonly tag: string) {
    super();
  }
  removeAttribute(name: string): void {
    if (name === "tabindex") this.tabIndex = -1;
  }
  getBoundingClientRect = () => ({ left: 100, top: 0, width: 800, height: 400 });
  closest = (tags: string) => (tags.split(", ").includes(this.tag) ? this : null);
}

let page: Ears & { body: Stand; documentElement: Stand; fullscreenElement: Stand | null; visibilityState: string; exitFullscreen(): Promise<void> };
let frame: Ears;
let canvas: Stand;
let root: Stand;
let locks: { release: ReturnType<typeof mock> }[];
let show: { [K in "next" | "back"]: ReturnType<typeof mock> } & {
  pointer: ReturnType<typeof newPointer>;
  director: { T: number; goto: ReturnType<typeof mock> };
  sound: { wake: ReturnType<typeof mock> };
};
let touched: string[];
let casting: { a: string; b: string | null; p: number };
let off: () => void;

const start = (options?: ControlsOptions) => {
  off = startControls(show as unknown as Show, options);
};
/** An event as a browser sends it, at a place and a time of our own. */
const send = (type: string, what: Record<string, unknown> = {}, to: EventTarget = frame): Event => {
  const e = new Event(type, { cancelable: true });
  for (const [name, value] of Object.entries({ target: canvas, ...what })) Object.defineProperty(e, name, { value });
  to.dispatchEvent(e);
  return e;
};
const key = (name: string, more?: Record<string, unknown>) => send("keydown", { key: name, target: page.body, ...more });
const at = (x: number, y: number, t: number, more?: Record<string, unknown>) => ({ clientX: x, clientY: y, timeStamp: t, button: 0, pointerId: 1, ...more });

beforeEach(() => {
  frame = new Ears();
  page = Object.assign(new Ears(), {
    body: new Stand("body"),
    documentElement: new Stand("html"),
    fullscreenElement: null,
    visibilityState: "visible",
    exitFullscreen: async () => void Object.assign(page, { fullscreenElement: null }),
  });
  canvas = new Stand("canvas");
  root = new Stand("div");
  locks = [];
  touched = [];
  casting = { a: "one", b: null, p: 0 };
  const scene = (id: string) => [id, { touch: ({ x, y }: { x: number; y: number }) => touched.push(`${id} ${x} ${y}`) }] as const;
  show = Object.assign(
    {
      next: mock(),
      back: mock(),
      pointer: newPointer(),
      director: { T: 3, life: 9, rate: 0, end: 7, goto: mock() },
      sound: { wake: mock() },
    },
    { canvas, root, stage: { cast: () => casting, scenes: new Map([scene("one"), scene("two")]), frame: () => ({}) } },
  );
  Object.assign(globalThis, { window: frame, document: page, Element: Stand });
  const request = async () => {
    const lock = { release: mock(async () => {}) };
    locks.push(lock);
    return lock;
  };
  Object.defineProperty(navigator, "wakeLock", { value: { request }, configurable: true });
});
afterEach(() => {
  off();
  for (const name of ["window", "document", "Element"]) Reflect.deleteProperty(globalThis, name);
  Reflect.deleteProperty(navigator, "wakeLock");
});

test("the usual keys of a keyboard and of a clicker go on and back", () => {
  start();
  for (const name of ["ArrowRight", "ArrowDown", "PageDown", "Enter", " "]) expect([name, key(name).defaultPrevented]).toEqual([name, true]);
  expect([show.next, show.back].map((f) => f.mock.calls.length)).toEqual([5, 0]);
  for (const name of ["ArrowLeft", "ArrowUp", "PageUp", "Backspace"]) expect([name, key(name).defaultPrevented]).toEqual([name, true]);
  expect([show.next, show.back].map((f) => f.mock.calls.length)).toEqual([5, 4]);
  key("Home");
  key("End");
  expect(show.director.goto.mock.calls).toEqual([[0], [7]]);
});

test("a key that is held down moves one step, and shortcuts of the browser are left alone", () => {
  start();
  key("ArrowRight");
  for (let i = 0; i < 20; i++) expect(key("ArrowRight", { repeat: true }).defaultPrevented).toBe(true);
  for (const held of ["ctrlKey", "metaKey", "altKey"]) expect(key("ArrowRight", { [held]: true }).defaultPrevented).toBe(false);
  expect([key("F5", { ctrlKey: true }).defaultPrevented, key("x").defaultPrevented, key("Tab").defaultPrevented]).toEqual([false, false, false]);
  expect(show.next).toHaveBeenCalledTimes(1);
});

test("F fills the screen and leaves it, and F5 from a clicker fills it and never opens the page again", () => {
  start();
  expect(key("F5").defaultPrevented).toBe(true);
  expect(page.fullscreenElement).toBe(page.documentElement);
  expect(key("F5").defaultPrevented).toBe(true);
  expect(page.fullscreenElement).toBe(page.documentElement);
  key("F");
  expect(page.fullscreenElement).toBeNull();
  key("f");
  expect(page.documentElement.requestFullscreen).toHaveBeenCalledTimes(2);
});

test("what else is on the page has keys and clicks of its own", () => {
  start();
  const field = new Stand("input");
  for (const name of [" ", "ArrowLeft", "Backspace", "f", "Enter"]) expect([name, key(name, { target: field }).defaultPrevented]).toEqual([name, false]);
  expect(key("F5", { target: field }).defaultPrevented).toBe(true);
  const button = new Stand("button");
  expect([key("Enter", { target: button }).defaultPrevented, key(" ", { target: button }).defaultPrevented]).toEqual([false, false]);
  expect([show.next, show.back].map((f) => f.mock.calls.length)).toEqual([0, 0]);
  key("ArrowRight", { target: button });
  expect(show.next).toHaveBeenCalledTimes(1);
  // The second half of a double click on a button lands on the picture, when the button is gone by then.
  send("pointerdown", at(500, 200, 1000, { target: button }));
  send("pointerup", at(500, 200, 1080));
  send("pointerdown", at(500, 200, 1200));
  send("pointerup", at(500, 200, 1280));
  expect(show.next).toHaveBeenCalledTimes(1);
  expect([send("contextmenu", { target: button }).defaultPrevented, send("contextmenu").defaultPrevented]).toEqual([false, true]);
});

test("a left click goes on, also beside the picture, and a pull does not", () => {
  start();
  send("pointerdown", at(500, 200, 1000));
  send("pointerup", at(501, 200, 1080));
  send("pointerdown", at(20, 200, 3000, { target: root }));
  send("pointerup", at(20, 200, 3080));
  expect(show.next).toHaveBeenCalledTimes(2);
  expect(canvas.setPointerCapture).toHaveBeenCalledTimes(2);
  const { pointer } = show;
  send("pointerdown", at(500, 200, 5000));
  expect([pointer.x, pointer.y, pointer.presence, pointer.down]).toEqual([0, 0, 1, false]);
  send("pointermove", at(700, 100, 5100));
  expect([pointer.x, pointer.y, pointer.down, pointer.dragX, pointer.dragY]).toEqual([0.5, 0.5, true, 0.5, 0.5]);
  // Half of the half-width in a tenth of a second is two and a half pictures a second, of which it takes two fifths at once.
  expect(pointer.vx).toBeCloseTo(1, 9);
  send("pointermove", at(5000, 200, 5200));
  expect([pointer.x, pointer.y]).toEqual([1, 0]);
  send("pointerup", at(5000, 200, 5900));
  expect(pointer.down).toBe(false);
  expect(show.next).toHaveBeenCalledTimes(2);
  // Broken off, because the browser needed the finger for something else.
  send("pointerdown", at(500, 200, 7000));
  send("pointercancel");
  send("pointerup", at(500, 200, 7080));
  expect(show.next).toHaveBeenCalledTimes(2);
});

test("a right click touches the scene that is on, and goes nowhere", () => {
  start();
  const right = (x: number, y: number, t: number) => {
    send("pointerdown", at(x, y, t, { button: 2 }));
    send("pointerup", at(x, y, t + 80, { button: 2 }));
  };
  right(700, 100, 1000);
  casting = { a: "one", b: "two", p: 0.4 };
  right(500, 200, 2000);
  casting.p = 0.6;
  right(500, 200, 3000);
  expect(touched).toEqual(["one 0.5 0.5", "one 0 0", "two 0 0"]);
  expect(show.next).not.toHaveBeenCalled();
});

test("every key and every click wakes the sound", () => {
  start();
  key("ArrowRight");
  send("pointerdown", at(500, 200, 1000));
  expect(show.sound.wake).toHaveBeenCalledTimes(2);
});

test("the wheel never magnifies the page, and scrolls only what belongs to somebody else", () => {
  start();
  const list = new Stand("ul");
  expect(send("wheel").defaultPrevented).toBe(true);
  expect(send("wheel", { target: list }).defaultPrevented).toBe(false);
  expect(send("wheel", { target: list, ctrlKey: true }).defaultPrevented).toBe(true);
});

test("the arrow of the mouse is hidden when the hand rests, and comes back", () => {
  const { setTimeout: real } = globalThis;
  const due: [() => void, number][] = [];
  Object.assign(globalThis, { setTimeout: (then: () => void, ms: number) => due.push([then, ms]) });
  try {
    start();
    send("pointermove", at(500, 200, 1000));
    const [then, ms] = due.at(-1)!;
    expect([root.style.cursor, ms]).toEqual(["", 2200]);
    then();
    expect(root.style.cursor).toBe("none");
    send("pointermove", at(510, 200, 9000));
    expect(root.style.cursor).toBe("");
  } finally {
    Object.assign(globalThis, { setTimeout: real });
  }
});

test("the screen does not go to sleep, until the controls are taken off", async () => {
  start();
  page.visibilityState = "hidden";
  send("visibilitychange", {}, page);
  page.visibilityState = "visible";
  send("visibilitychange", {}, page);
  await Bun.sleep(0);
  expect(locks).toHaveLength(2);
  off();
  // The browser has taken back the first one itself, when the page was hidden.
  expect(locks[1]!.release).toHaveBeenCalledTimes(1);
  // One that is granted only after that is given back at once.
  start();
  off();
  await Bun.sleep(0);
  expect(locks[2]!.release).toHaveBeenCalled();
});

test("nothing is left of them when they are taken off", () => {
  start();
  expect([frame.types.length, page.types]).toEqual([7, ["visibilitychange"]]);
  root.style.cursor = "none";
  off();
  expect([frame.types, page.types, root.style.cursor]).toEqual([[], [], ""]);
  key("ArrowRight");
  send("pointerdown", at(500, 200, 1000));
  send("pointerup", at(500, 200, 1080));
  expect([show.next.mock.calls.length, show.sound.wake.mock.calls.length]).toEqual([0, 0]);
});

test("a show that is a part of its page listens to nothing outside of it", async () => {
  start({ embedded: true });
  expect([frame.types, root.types.length, root.tabIndex]).toEqual([[], 7, 0]);
  await Bun.sleep(0);
  expect(locks).toEqual([]);
  send("keydown", { key: "ArrowRight", target: root }, root);
  expect(show.next).toHaveBeenCalledTimes(1);
  // The wheel scrolls the page, and only a pinch is kept from it.
  expect([send("wheel", {}, root).defaultPrevented, send("wheel", { ctrlKey: true }, root).defaultPrevented]).toEqual([false, true]);
  send("keydown", { key: "f", target: root }, root);
  expect(page.fullscreenElement).toBe(root);
  off();
  expect([root.types, root.tabIndex]).toEqual([[], -1]);
});

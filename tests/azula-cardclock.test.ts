/** The clock of the graphics card counts the work for a picture, and not the wait for the screen. */
import { expect, test } from "bun:test";
import { createCardClock } from "../azula/cardclock.ts";

/** A card on which time passes only when the test says so. */
const card = (tells = true) => {
  let now = 0;
  let from = 0;
  let open = 0;
  const known = new Map<object, number>();
  const gl = {
    QUERY_RESULT_AVAILABLE: 1,
    QUERY_RESULT: 2,
    getExtension: () => (tells ? { TIME_ELAPSED_EXT: 3, GPU_DISJOINT_EXT: 4 } : null),
    createQuery: () => ({}),
    beginQuery(_: number, query: object) {
      expect(++open).toBe(1);
      from = now;
      known.set(query, -1);
    },
    endQuery() {
      expect(--open).toBe(0);
      for (const [query, ns] of known) if (ns < 0) known.set(query, now - from);
    },
    getQueryParameter: (query: object, what: number) => (what === 1 ? true : known.get(query)),
    getParameter: () => false,
  };
  return { gl: gl as unknown as WebGL2RenderingContext, work: (ms: number) => void (now += ms * 1e6) };
};

test("what comes after `stop` is not counted", () => {
  const { gl, work } = card();
  const clock = createCardClock(gl);
  const heard: number[] = [];
  clock.time(
    (stop) => {
      work(6);
      stop();
      work(11);
    },
    (ms) => heard.push(ms),
  );
  clock.read();
  expect(heard).toEqual([6]);
});

test("without `stop`, or after a mistake, the clock still ends once", () => {
  const { gl, work } = card();
  const clock = createCardClock(gl);
  const heard: number[] = [];
  clock.time(
    () => work(4),
    (ms) => heard.push(ms),
  );
  expect(() =>
    clock.time(
      (stop) => {
        work(5);
        stop();
        throw new Error("a mistake in a scene");
      },
      (ms) => heard.push(ms),
    ),
  ).toThrow("a mistake in a scene");
  clock.read();
  expect(heard).toEqual([4, 5]);
});

test("where the browser does not tell, it only draws", () => {
  const clock = createCardClock(card(false).gl);
  let drawn = 0;
  let heard = 0;
  clock.time(
    (stop) => {
      stop();
      drawn++;
    },
    () => heard++,
  );
  clock.read();
  expect([clock.works, drawn, heard]).toEqual([false, 1, 0]);
});

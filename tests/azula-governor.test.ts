/** The picture gets smaller only when the graphics card is the reason. */
import { expect, test } from "bun:test";
import { createGovernor } from "../azula/governor.ts";

interface Evening {
  /** Pictures a second that the screen can show. */
  hz: number;
  /** What a full picture costs the card, in ms. */
  needs: number | ((t: number) => number);
  secs: number;
  /** What loading said about the dearest beats, and about the one on show. */
  cost?: number;
  first?: number;
  /** Whether the browser tells how long the card was busy. */
  tells?: boolean;
  /** Whether the card waits for the screen in the middle of every picture, with the clock running. */
  waits?: boolean;
  moving?(t: number): boolean;
  /** The largest size it may use. */
  most?: number;
}

const run = (o: Evening) => {
  let scale = 1;
  let changes = 0;
  let t = 0;
  const needs = () => (typeof o.needs === "number" ? o.needs : o.needs(t));
  const stage = {
    cost: o.cost ?? needs(),
    get card() {
      const ms = needs() * scale * scale;
      return o.tells === false ? null : o.waits ? Math.max(ms, 1000 / o.hz) : ms;
    },
    get strain() {
      return o.tells === false ? null : needs() / (o.first ?? this.cost);
    },
    setScale(s: number) {
      if (s !== scale) changes++;
      scale = s;
    },
  };
  const g = createGovernor();
  const refresh = 1 / o.hz;
  const step = (ms: number) => {
    // A picture is shown at the next refresh after the card is done.
    const dt = Math.ceil(ms / 1000 / refresh - 1e-6) * refresh;
    t += dt;
    g.watch(dt, !!o.moving?.(t));
  };
  // While everything is made ready only the first beat is drawn, which is no work for any card.
  while (t < 5) step(3);
  g.steer(stage, o.most);
  while (t < o.secs) step(needs() * scale * scale);
  return { scale, changes, weak: g.weak, pace: g.pace };
};

test("a fast card draws at full size on every screen", () => {
  for (const hz of [24, 25, 30, 50, 60, 75, 120, 144])
    for (const tells of [true, false]) expect([hz, tells, run({ hz, needs: 8, secs: 600, tells }).scale]).toEqual([hz, tells, 1]);
});

test("a card that waits for the screen looks busy, and keeps the full size all the same", () => {
  expect(run({ hz: 60, needs: 6, secs: 600, waits: true })).toMatchObject({ scale: 1, changes: 0 });
  // What really was too much passes too, although the clock never says so.
  const needs = (t: number) => (t > 60 && t < 70 ? 40 : 6);
  expect(run({ hz: 60, needs, cost: 6, secs: 69, waits: true }).scale).toBeLessThan(0.8);
  expect(run({ hz: 60, needs, cost: 6, secs: 200, waits: true }).scale).toBe(1);
});

test("a disturbed start is forgotten", () => {
  expect(run({ hz: 60, needs: 8, secs: 300, cost: 80 }).scale).toBe(1);
});

test("a slow card gets a smaller picture, and it does not go up and down all evening", () => {
  const { scale, changes, pace } = run({ hz: 60, needs: 30, secs: 1800, cost: 12 });
  expect(30 * scale * scale).toBeLessThan(16.7);
  expect(changes).toBeLessThan(12);
  expect(pace).toBeCloseTo(1000 / 60, 1);
});

test("a card that is too weak is called so, whatever its name, and no other", () => {
  for (const tells of [true, false]) {
    expect(run({ hz: 60, needs: 90, secs: 300, tells }).weak).toBe(true);
    expect(run({ hz: 60, needs: 30, secs: 300, tells }).weak).toBe(false);
  }
  // Measured while the card was asleep, or busy with something else.
  expect(run({ hz: 60, needs: 8, secs: 300, cost: 90 }).weak).toBe(false);
});

test("somebody else's work on the card passes, and a minute later nothing is left of it", () => {
  const needs = (busy: number) => (t: number) => (t > 60 && t < 90 ? busy : 8);
  expect(run({ hz: 60, needs: needs(28), secs: 88 }).scale).toBeLessThan(0.8);
  expect(run({ hz: 60, needs: needs(28), secs: 150 }).scale).toBe(1);
  expect(run({ hz: 60, needs: needs(120), secs: 88 }).weak).toBe(true);
  expect(run({ hz: 60, needs: needs(120), secs: 100 }).weak).toBe(false);
  expect(run({ hz: 60, needs: needs(120), secs: 150 }).scale).toBe(1);
});

test("a card that was busy during loading is not called weak once it is free", () => {
  const needs = (t: number) => (t < 40 ? 90 : 8);
  expect(run({ hz: 60, needs, cost: 90, secs: 38 }).weak).toBe(true);
  expect(run({ hz: 60, needs, cost: 90, secs: 50 }).weak).toBe(false);
  expect(run({ hz: 60, needs, cost: 90, secs: 100 }).scale).toBe(1);
});

test("a weak card is called so on the first beat already, which is no work even for it", () => {
  expect(run({ hz: 60, needs: 25, cost: 90, first: 25, secs: 120 }).weak).toBe(true);
});

test("a slow card tries a larger size on an easy beat only a few times in a show", () => {
  // Half a minute at an easy beat, eight seconds of movement, half a minute at a dear one, and so on.
  const at = (t: number) => t % 76;
  const { changes } = run({
    hz: 60,
    needs: (t) => (at(t) < 30 ? 9 : 30),
    cost: 30,
    first: 30,
    secs: 900,
    moving: (t) => (at(t) >= 30 && at(t) < 38) || at(t) >= 68,
  });
  expect(changes).toBeLessThan(18);
});

test("a card that has given up is never asked for more than it is allowed", () => {
  expect(run({ hz: 60, needs: 4, secs: 600, most: 0.66 }).scale).toBe(0.66);
});

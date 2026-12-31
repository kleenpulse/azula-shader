/** The clock behind the keys: what a hand can do to it, and what it must never do in return. */
import { expect, test } from "bun:test";
import { Director } from "../azula/director.ts";
import { ago, createMemory, forget } from "../azula/memory.ts";
import { createTimeline } from "../azula/timeline.ts";
import type { Beat } from "../azula/types.ts";

const names = "seed rain root leaf bud bloom bee honey bread knife table guest door street city night lamp moth dust again".split(" ");
/** Two beats to a scene, moves of three to five seconds, and a few beats with something of their own. */
const beats = names.map((id, i): Beat => ({ id, scene: `scene ${i >> 1}`, move: 3 + (i % 3), text: `the ${id},`, place: "centre" }));
Object.assign(beats[names.indexOf("bee")]!, { late: { text: "from next door", after: 4, play: "bell" } });
Object.assign(beats[names.indexOf("knife")]!, { noRewind: true });
Object.assign(beats[names.indexOf("door")]!, { cues: [{ at: 1, play: "creak" }], bed: "wind", bedAt: 2 });

const make = (loop?: boolean) => {
  const memory = createMemory();
  const timeline = createTimeline(beats);
  const d = new Director(timeline, memory, loop);
  const heard: string[] = [];
  d.onCue = (c) => heard.push(c.play);
  const run = (secs: number, dt = 1 / 60) => {
    for (let t = 0; t < secs; t += dt) d.tick(dt);
  };
  const go = (id: string) => (d.goto(timeline.index[id]!), run(2));
  run(5);
  return { d, memory, timeline, heard, run, go, at: () => (d.waiting ? beats[d.target]!.id : "on the way") };
};

test("next walks through the whole story, and the end is the beginning", () => {
  const { d, run, at } = make();
  expect(at()).toBe("seed");
  for (const b of beats.slice(1, -1)) {
    d.next();
    run(b.move * 1.2 + 1);
    expect(at()).toBe(b.id);
    if (b.late) run(b.late.after + 2);
  }
  d.next();
  run(8);
  expect([at(), d.rounds]).toEqual(["seed", 1]);
  // From there one step back leads to the last beat of the round.
  d.prev();
  run(2);
  expect(at()).toBe("dust");
});

test("a story that does not go round stays at its last beat", () => {
  const { d, run, at, go } = make(false);
  expect([d.end, make().d.end]).toEqual([19, 18]);
  d.prev();
  run(2);
  expect(at()).toBe("seed");
  go("dust");
  d.next();
  run(8);
  for (let i = 0; i < 3; i++) {
    d.next();
    run(4);
    expect([at(), d.rounds]).toEqual(["again", 0]);
  }
  d.prev();
  run(8);
  expect(at()).toBe("dust");
  // Presses in the dark of a jump do not lead past it either.
  d.goto(17);
  run(0.1);
  for (let i = 0; i < 9; i++) d.next();
  run(3);
  expect(at()).toBe("again");
});

test("a bed that is held back comes in on the way there, once, and never on the way back", () => {
  const { d, timeline, run, go } = make();
  const came: [string, number][] = [];
  d.onBed = (i) => came.push([beats[i]!.id, d.T - timeline.start[i]!]);
  go("guest");
  d.next();
  run(1.5);
  expect(came).toEqual([]);
  run(12);
  expect(came.map(([id]) => id)).toEqual(["door"]);
  expect(Math.abs(came[0]![1] - 2)).toBeLessThan(0.05);
  d.prev();
  run(20);
  expect(came).toHaveLength(1);
});

test("a sound of the move is heard on the way there, and not when somebody hurries or goes back", () => {
  const { d, run, go, heard } = make();
  go("guest");
  d.next();
  run(8);
  expect(heard).toEqual(["creak"]);
  d.prev();
  run(8);
  d.next();
  d.next();
  d.next();
  run(12);
  expect(heard).toEqual(["creak"]);
});

test("while the show is being made ready no key moves anything, and none is kept for later", () => {
  const { d, run } = make();
  d.hold = 1.95;
  d.T = 1.95;
  for (let i = 0; i < 16; i++) d.next();
  d.goto(9);
  d.prev();
  d.hold = Infinity;
  run(3);
  expect(d.target).toBe(0);
});

test("two quick presses are two steps, and a dozen go there through the dark", () => {
  const { d, run, go, at } = make();
  d.next();
  d.next();
  run(20);
  expect(at()).toBe("root");
  go("honey");
  let dark = 0;
  for (let i = 0; i < 9; i++) {
    d.next();
    run(0.1);
    dark = Math.max(dark, d.fade);
  }
  run(20);
  expect(dark).toBeGreaterThan(0.3);
  expect(at()).toBe("lamp");
});

test("presses in the dark of a jump count", () => {
  const { d, run, at, go } = make();
  go("street");
  d.goto(4);
  run(0.1);
  d.next();
  d.next();
  d.prev();
  run(12);
  expect(at()).toBe("bloom");
});

test("back undoes a step, and after a jump it goes back to where the jump began", () => {
  const { d, run, at, go } = make();
  go("street");
  d.next();
  run(12);
  d.prev();
  run(6);
  expect(at()).toBe("street");
  go("night");
  go("leaf");
  d.prev();
  run(2);
  expect(at()).toBe("street");
});

test("a move that must not be seen backwards is left through the dark", () => {
  const { d, run, at, go } = make();
  go("bread");
  d.next();
  run(8);
  expect(at()).toBe("knife");
  d.prev();
  let least = Infinity;
  for (let i = 0; i < 60; i++) {
    run(1 / 60);
    if (d.fade < 1) least = Math.min(least, d.rate);
  }
  run(2);
  expect(least).toBe(0);
  expect(at()).toBe("bread");
});

test("nobody can press past a late line, and it holds the story up only once", () => {
  const { d, run, at, go, heard } = make();
  go("bee");
  run(1);
  d.next();
  run(0.2);
  expect(at()).toBe("bee");
  expect(heard).toEqual(["bell"]);
  expect(d.stood.secs).toBeGreaterThan(4);
  // Pressed twice by a nervous finger.
  d.next();
  run(0.2);
  expect(at()).toBe("bee");
  run(2);
  d.next();
  run(12);
  expect(at()).toBe("honey");
  d.prev();
  run(6);
  d.next();
  run(12);
  expect(at()).toBe("honey");
});

test("a late line comes again for a new audience, and for whoever ran past it", () => {
  const { d, run, at, go } = make();
  const holds = () => {
    expect(at()).toBe("bee");
    run(1);
    d.next();
    run(0.5);
    expect(at()).toBe("bee");
    run(2);
    d.next();
    run(12);
    expect(at()).toBe("honey");
  };
  go("bee");
  holds();
  // After the rehearsal, from the top.
  d.goto(0);
  run(2);
  go("bloom");
  d.next();
  run(4.5);
  holds();
  // A doubled press runs past it, and nobody has seen it.
  d.goto(0);
  run(2);
  go("bloom");
  d.next();
  d.next();
  run(20);
  expect(at()).toBe("honey");
  d.prev();
  run(3);
  holds();
});

test("a press for a beat that is not ready yet is kept, and only one", () => {
  const { d, run, at, go, timeline } = make();
  go("city");
  let open = timeline.index.city!;
  d.can = (i) => i <= open;
  d.goto(17);
  for (let i = 0; i < 5; i++) d.next();
  run(2);
  expect(at()).toBe("city");
  open = 99;
  d.opened();
  run(12);
  expect(at()).toBe("night");
  // Whoever goes back in the meantime has changed their mind.
  open = d.target;
  d.next();
  d.prev();
  open = 99;
  d.opened();
  run(8);
  expect(at()).toBe("city");
});

test("one press too many cannot wipe out the last word", () => {
  const { d, run, at, go } = make();
  go("dust");
  d.next();
  d.next();
  run(8);
  expect([at(), d.rounds]).toEqual(["seed", 1]);
  d.goto(0);
  run(1);
  go("dust");
  d.next();
  while (!d.rounds) d.tick(1 / 60);
  d.next();
  run(1);
  expect(at()).toBe("seed");
  run(3);
  d.next();
  run(9);
  expect(at()).toBe("rain");
});

test("how long ago something was is counted from the last time it was passed", () => {
  const { d, run, memory, go } = make();
  memory.traces.rings = [1, 2, 3];
  const { rings } = memory.traces as { rings: number[] };
  go("bread");
  d.next();
  run(8);
  const now = performance.now();
  expect(ago(memory, "knife", now + 7 * 60_000)).toBe("seven minutes ago");
  expect(ago(memory, "knife", now + 70 * 60_000)).toBe("many minutes ago");
  expect(ago(memory, "knife", now + 1000)).toBe("a moment ago");
  memory.seen.knife = now - 30 * 60_000;
  d.prev();
  run(3);
  d.next();
  run(8);
  expect(ago(memory, "knife", performance.now() + 60_000)).toBe("a minute ago");
  forget(memory);
  expect(ago(memory, "knife")).toBe("a while ago");
  // Scenes hold on to their lists, so these are emptied and not replaced.
  expect(rings).toEqual([]);
});

test("a still stands at any moment, and heads for the beat that comes next", () => {
  const { d, timeline } = make();
  d.seek(timeline.stop[3]! + 1, 50);
  expect([d.T, d.life, d.rate, d.fade, d.target]).toEqual([timeline.stop[3]! + 1, 50, 0, 0, 4]);
  d.seek(1e9);
  expect([d.T, d.target]).toEqual([timeline.end, 19]);
  d.seek(timeline.stop[6]!, timeline.stop[6]! + 5);
  expect([d.waiting, d.stood]).toEqual([true, { beat: 6, secs: 5 }]);
});

test("story time goes forward, a move and a stop for every beat", () => {
  const t = createTimeline(beats);
  for (let i = 1; i < beats.length; i++) expect([t.start[i]!, t.stop[i]! - t.start[i]!]).toEqual([t.stop[i - 1]!, beats[i]!.move]);
  expect([t.p(t.stop[4]!, "bud"), t.p(t.start[4]!, "bud"), t.p(t.at("bud", 0.25), "bud")]).toEqual([1, 0, 0.25]);
  expect([t.s(t.stop[4]!, "bud"), t.since(t.stop[4]!, "bud")]).toEqual([beats[4]!.move, 0]);
  // A scene is there from its first move until the next scene has taken over.
  expect(t.span("scene 2")).toEqual([t.start[4]!, t.stop[6]!]);
  expect(() => t.p(0, "nothing")).toThrow('No beat called "nothing"');
});

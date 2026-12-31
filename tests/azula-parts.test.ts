/** The small parts that stand on their own: a click, baked numbers, the default style, the typeface, silence. */
import { expect, test } from "bun:test";
import { pack, unpack } from "../azula/assets.ts";
import { createClick } from "../azula/click.ts";
import { silence } from "../azula/sound.ts";
import { TYPE_STYLE } from "../azula/typestyle.ts";
import { proper, running } from "../azula/typography.ts";
import { setTypeface, typeface } from "../azula/words.ts";

/** One press and release at a time, with the places the mouse passes in between. */
const press = (c: ReturnType<typeof createClick>, t: number, ms = 90, ...way: [number, number][]) => {
  c.down(500, 400, t);
  for (const [x, y] of way) c.move(x, y);
  const [x, y] = way.at(-1) ?? [500, 400];
  return c.up(x, y, t + ms);
};

test("a click goes on, and so does the next one", () => {
  const c = createClick();
  expect(press(c, 1000)).toBe(true);
  expect(press(c, 1600)).toBe(true);
  expect(press(c, 9000, 2500)).toBe(true);
});

test("a double click goes on once", () => {
  const c = createClick();
  expect([press(c, 1000), press(c, 1180), press(c, 1360), press(c, 1540)]).toEqual([true, false, false, true]);
});

test("a hand that slips has clicked, and one that pulls has not", () => {
  const c = createClick();
  expect(press(c, 1000, 400, [503, 405])).toBe(true);
  expect(press(c, 2000, 120, [512, 410])).toBe(true);
  expect(press(c, 3000, 700, [512, 410])).toBe(false);
  expect(press(c, 4000, 200, [620, 400])).toBe(false);
  // Out and back again: it held something in between.
  expect(press(c, 5000, 900, [700, 400], [500, 400])).toBe(false);
  expect(press(c, 6000)).toBe(true);
});

test("the hand holds something only once it pulls", () => {
  const c = createClick();
  expect(c.move(900, 900)).toBe(false);
  c.down(500, 400, 1000);
  expect([c.move(504, 400), c.move(520, 400), c.move(501, 400)]).toEqual([false, true, true]);
  c.up(501, 400, 2000);
  expect(c.move(900, 900)).toBe(false);
});

test("the second half of a double click on something else is no click, and neither is one that was broken off", () => {
  const c = createClick();
  c.spent(1000);
  expect(press(c, 1200)).toBe(false);
  expect(press(c, 1500)).toBe(true);
  c.down(500, 400, 3000);
  c.drop();
  expect(c.up(500, 400, 3090)).toBe(false);
});

test("lists of any kind and length survive being packed", () => {
  const lists = {
    places: new Float32Array([1, -2.5, 3.25, Number.MAX_VALUE, 1e-20]),
    order: new Uint16Array([7, 8, 9]),
    tint: new Uint8Array([1, 2, 3, 4, 5]).subarray(1, 4),
    nothing: new Int8Array(0),
    big: new Uint32Array([4_000_000_000]),
  };
  const packed = pack(lists);
  expect(packed.length % 8).toBe(0);
  const back = unpack(packed.buffer);
  expect(Object.keys(back)).toEqual(Object.keys(lists));
  for (const [k, v] of Object.entries(lists)) expect(back[k]).toEqual(v.slice());
});

test("no rule of the default style has any weight", () => {
  const plain = TYPE_STYLE.replace(/\/\*[^]*?\*\//g, "");
  const rules = [...plain.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(([, selector, body]) => [selector!.trim(), body!.trim()] as const);
  expect(rules.length).toBeGreaterThan(50);
  // Nothing may be left over, or the pattern has missed a rule.
  expect(plain.replace(/[^{}]+\{[^{}]*\}/g, "").trim()).toBe("");
  for (const [selector, body] of rules) {
    // A pseudo-element is not allowed inside of it, and weighs as little as the name of a tag.
    expect(selector).toMatch(/^:where\((?:[^()]|\([^()]*\))+\)(?:::before)?$/);
    expect(selector).toContain(".azula");
    expect([selector, body.includes("!important")]).toEqual([selector, false]);
  }
});

test("the style has every class that the words are built with", () => {
  const classes = "clause line w i tail stop late mark pin ring wire word light dark left right above below type";
  const places = "lower-left upper-left centre lower-centre upper-centre lower-right upper-right";
  for (const name of `${classes} ${places}`.split(" ")) expect(TYPE_STYLE).toMatch(new RegExp(`\\.${name}(?![\\w-])`));
});

test("a clause in running text is one line without stars, and the sign at its end stands by itself", () => {
  expect(proper("it isn't there")).toBe("it isn’t there");
  expect(running("it *isn't*\nthere,")).toEqual({ words: "it isn’t there", end: "," });
  expect(running("no sign")).toEqual({ words: "no sign", end: "" });
});

test("the typeface is set once for all", () => {
  expect(typeface()).toBe("Castoro, Georgia, serif");
  setTypeface("Futura, sans-serif");
  expect(typeface()).toBe("Futura, sans-serif");
  setTypeface("Castoro, Georgia, serif");
});

test("a show without sounds can be asked for everything", async () => {
  const s = silence();
  s.wake();
  s.bed("rain");
  s.ready(["rain", undefined]);
  s.play("drop", { gain: 2 });
  await s.load();
  expect([s.state, s.level(0.5), s.mute()]).toEqual(["off", 0, true]);
  s.dispose();
});

/** The frame for checks on the graphics card: whatever is wrong with a check has to come out as wrong. */
import { expect, spyOn, test } from "bun:test";
import { near, pixel, run, type Check } from "./gpu/frame.ts";

/** Stands in for a canvas. It counts the contexts that were let go of. */
function fake({ error = 0, lost = false, none = false } = {}) {
  let freed = 0;
  const gl = { getError: () => error, isContextLost: () => lost, getExtension: () => ({ loseContext: () => freed++ }) };
  return { canvas: { getContext: () => (none ? null : gl) } as unknown as HTMLCanvasElement, freed: () => freed };
}

const cases: [what: string, check: Check, outcome: string | null, kind?: Parameters<typeof fake>[0]][] = [
  ["a check that is content", () => {}, null],
  ["one that is content after a while", () => Bun.sleep(1), null],
  ["a throw", () => near([1], [2], 0, "The size"), "The size: 1 instead of 2"],
  ["a rejection", () => Promise.reject(new Error("not today")), "not today"],
  ["a throw without words", () => Promise.reject(new Error()), "Error"],
  ["a plain no", (() => false) as unknown as Check, "It gave back false."],
  ["one that never ends", () => new Promise(() => {}), "It is still running after 0.05 s."],
  ["words on console.error", () => console.error("The shader", new Error("does not compile")), "The shader does not compile"],
  ["an error in WebGL", () => {}, "It left the WebGL error 0x502 behind.", { error: 0x502 }],
  ["a context that the check itself has lost", () => {}, null, { error: 0x9242, lost: true }],
  ["a browser without WebGL2", ({ gl }) => void gl, "This browser gives no WebGL2 context.", { none: true }],
];
test.each(cases.map(([what, ...rest]) => ({ what, rest })))("$what", async ({ rest: [check, outcome, kind] }) => {
  const { error } = console;
  const quiet = spyOn(console, "error").mockImplementation(() => {});
  const { canvas, freed } = fake(kind);
  try {
    expect(await run(check, canvas, 50)).toBe(outcome);
    expect(freed()).toBe(kind?.none ? 0 : 1);
  } finally {
    quiet.mockRestore();
  }
  expect(console.error).toBe(error);
});

test("numbers are near when all of them are, and there are as many", () => {
  expect(() => near([1, 2.4], [1, 2], 0.5)).not.toThrow();
  expect(() => near(new Uint8Array([1, 2]), [1, 2])).not.toThrow();
  expect(() => near([1, 2.6], [1, 2], 0.5)).toThrow("The numbers: 1, 2.6 instead of 1, 2 ± 0.5");
  expect(() => near([1], [1, 2])).toThrow();
  expect(() => near([1, 2, 3], [1, 2])).toThrow();
  expect(() => near([NaN], [0], 1)).toThrow();
});

test("a pixel is read as four numbers", () => {
  const gl = {
    RGBA: 0x1908,
    UNSIGNED_BYTE: 0x1401,
    readPixels: (...a: unknown[]) => (a[6] as Uint8Array).set([a[0] as number, a[1] as number, a[4] as number, a[5] as number]),
  };
  expect(pixel(gl as unknown as WebGL2RenderingContext, 3, 4)).toEqual([3, 4, 0x08, 0x01]);
});

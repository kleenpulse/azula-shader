/** Whether a film can be told how much of its pictures is not to be seen. The heads are real ones, written by the encoders of a browser. */
import { expect, test } from "bun:test";
import { crop } from "../azula/h264.ts";

const bytes = (hex: string) => Uint8Array.from(hex.match(/../g)!, (two) => parseInt(two, 16));
const hex = (all: Uint8Array) => [...all].map((b) => b.toString(16).padStart(2, "0")).join("");

// The same encoder, once with 1,088 rows and once with 1,080 of which it has cut the last eight itself.
const CARD = [
  "01640028ffe1001367640028ac16dc0f0044d37010d0104d04423701000468ee3cb0fdf8f800",
  "01640028ffe1001467640028ac16dc0f0044fcb37010d0104d04423701000468ee3cb0fdf8f800",
] as const;
const PLAIN = [
  "01640c2affe1001367640c2aac18d00f0044d35010d0107844235001000468ce3c80fdf8f800",
  "01640c2affe1001467640c2aac18d00f0044fcb35010d0107844235001000468ce3c80fdf8f800",
] as const;
// 320 by 192, in the simple kind that says nothing about its colours.
const SMALL = ["0142000dffe100116742000d8b6e141926e021a0209a08846e01000468ce3c80", "0142c015ffe100116742c0158c68141926a021a020f08846a001000468ce3c80"];

test.each([CARD, PLAIN])("cut by hand it is the same, bit for bit, as cut by the encoder", (whole, cut) => {
  expect(hex(crop(bytes(whole), 0, 8))).toBe(cut);
});

test.each([...CARD, ...PLAIN, ...SMALL])("nothing else in it changes: %s", (head) => {
  expect(hex(crop(bytes(head), 0, 0))).toBe(head);
  // Cut twice is cut once by both together, whatever was cut before.
  for (const [right, bottom] of [
    [0, 2],
    [2, 0],
    [14, 12],
    [6, 14],
  ] as const) {
    const once = crop(bytes(head), right, bottom);
    expect(hex(crop(crop(bytes(head), 2, 0), 0, 2))).toBe(hex(crop(bytes(head), 2, 2)));
    expect(hex(crop(once, 0, 0))).toBe(hex(once));
    expect(hex(once)).not.toBe(head);
    // How long it is stands before it, and what comes behind it has only moved.
    const long = once[6]! * 256 + once[7]!;
    const before = bytes(head)[6]! * 256 + bytes(head)[7]!;
    expect(hex(once.subarray(8 + long))).toBe(hex(bytes(head).subarray(8 + before)));
    // Never two zeros with something small behind them, because that is how the next piece begins.
    expect(hex(once.subarray(8, 8 + long))).not.toMatch(/^(..)*0000(00|01|02)/);
  }
});

test("half a point of colour cannot be cut off", () => {
  expect(() => crop(bytes(CARD[0]), 0, 7)).toThrow("even number");
});

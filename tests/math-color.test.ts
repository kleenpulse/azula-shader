/** Colours: light inside, sRGB outside, and everything that CSS can write. */
import { expect, spyOn, test } from "bun:test";
import { LinearSRGBColorSpace, SRGBColorSpace } from "../core/constants.ts";
import { Color, LinearToSRGB, SRGBToLinear, type HSL } from "../core/math/color.ts";

/** Longer numbers in these tests were worked out with three.js r188. */
const near = (numbers: readonly number[]) => numbers.map((n) => expect.closeTo(n, 9));

test("a hex number is sRGB and is kept as light", () => {
  expect(new Color(0xff8040).toArray()).toEqual(near([1, 0.215860500103, 0.051269458367]));
  expect(new Color(0x010203).toArray()).toEqual(near([0.000303526984, 0.000607053967, 0.000910580951]));
  expect(new Color().setHex(0xff8040, LinearSRGBColorSpace).toArray()).toEqual(near([1, 128 / 255, 64 / 255]));
  // What comes after the point is not part of it.
  expect(new Color(0x336699 + 0.9).getHex()).toBe(0x336699);
  for (let i = 0; i < 256; i++) {
    const hex = i * 65536 + ((i * 7) % 256) * 256 + (255 - i);
    expect(new Color(hex).getHex()).toBe(hex);
    expect(LinearToSRGB(SRGBToLinear(i / 255))).toBeCloseTo(i / 255, 4);
  }
});

test("three numbers are light as they are, unless said otherwise", () => {
  expect(new Color().toArray()).toEqual([1, 1, 1]);
  expect(new Color(2, 0.5, -1).toArray()).toEqual([2, 0.5, -1]);
  expect(new Color().setRGB(0.5, 0.5, 0.5, SRGBColorSpace).r).toBeCloseTo(0.214041140482, 9);
  expect(new Color(0.5, 0.25, 0).getRGB({ r: 0, g: 0, b: 0 }, SRGBColorSpace).r).toBeCloseTo(LinearToSRGB(0.5), 12);
  // What a screen cannot show is cut off, not wrapped round.
  expect(new Color(9, -1, 0).getHexString()).toBe("ff0000");
});

test.each([
  ["#f80", "ff8800"],
  ["#FF8800", "ff8800"],
  ["rgb(255, 136, 0)", "ff8800"],
  ["rgb( 300 ,0,999 )", "ff00ff"],
  ["rgba(255,136,0,0.5)", "ff8800"],
  ["rgb(100%, 50%, 0%)", "ff8000"],
  ["rgba(10%,20.5%,.4%,1)", "1a3401"],
  ["hsl(32, 100%, 50%)", "ff8800"],
  ["hsl(-120, 50%, 50%)", "4040bf"],
  ["hsla(480,100%,25%,1)", "008000"],
  ["DarkOrange", "ff8c00"],
  ["rebeccapurple", "663399"],
])("%s is #%s", (style, hex) => {
  expect(new Color(style).getHexString()).toBe(hex);
  expect(new Color().set(style).equals(new Color(Number.parseInt(hex, 16)))).toBe(!style.includes("%"));
});

test("what is not a colour changes nothing and is reported", () => {
  const said = spyOn(console, "warn").mockImplementation(() => {});
  const wrong = [
    "#12",
    "#12345678",
    "#xyz",
    "rgb(1,2)",
    "rgb(1.5,2,3)",
    "rgb(10%,2,3)",
    "rgb(-1,2,3)",
    "hsl(1,2,3)",
    "RGB(1,2,3)",
    "nothing",
    "constructor",
    "",
  ];
  for (const style of wrong) expect(new Color(0.1, 0.2, 0.3).setStyle(style).toArray()).toEqual([0.1, 0.2, 0.3]);
  expect(said).toHaveBeenCalledTimes(wrong.length);
  said.mockRestore();
});

test("every name is there", () => {
  const names = Object.keys(Color.NAMES) as (keyof typeof Color.NAMES)[];
  expect(names).toHaveLength(148);
  for (const name of names) expect(new Color(name).getHex()).toBe(Color.NAMES[name]);
});

test("hue, saturation and lightness", () => {
  const hsl = (color: Color, space?: string) => Object.values(color.getHSL({ h: 0, s: 0, l: 0 } satisfies HSL, space));
  const c = new Color(0.2, 0.5, 0.05);
  expect(hsl(c)).toEqual(near([0.277777777778, 0.818181818182, 0.275]));
  expect(hsl(c, SRGBColorSpace)).toEqual(near([0.25240951466, 0.495901464689, 0.491583605367]));
  expect(new Color().setHSL(0.6, 0.5, 0.4).toArray()).toEqual(near([0.2, 0.36, 0.6]));
  expect(new Color().setHSL(0.6, 0.5, 0.4, SRGBColorSpace).toArray()).toEqual(near([0.033104766565, 0.106539223942, 0.318546778114]));
  expect(hsl(new Color(0.3, 0.3, 0.3))).toEqual([0, 0, 0.3]);
  expect(new Color().setHSL(0.6, 0, 0.3).toArray()).toEqual([0.3, 0.3, 0.3]);
  // Right round the circle, and once more.
  for (let h = -1; h < 2; h += 1 / 24) {
    const [hue, s, l] = hsl(new Color().setHSL(h, 0.7, 0.6));
    expect(hue).toBeWithin(0, 1);
    expect(Math.cos((hue! - h) * 2 * Math.PI)).toBeCloseTo(1, 12);
    expect([s, l]).toEqual(near([0.7, 0.6]));
  }
});

test("as CSS writes it", () => {
  const c = new Color(0.2, 0.5, 0.05);
  expect(c.getStyle()).toBe("rgb(124,188,63)");
  expect(c.getHexString()).toBe("7cbc3f");
  expect(c.getStyle(LinearSRGBColorSpace)).toBe("color(srgb-linear 0.200 0.500 0.050)");
  expect(new Color(c.getStyle()).getStyle()).toBe(c.getStyle());
  expect(new Color(0x00000a).getHexString()).toBe("00000a");
});

test("sums with light", () => {
  const a = () => new Color(0.5, 0.25, 3);
  const b = new Color(0.25, 0.5, 5);
  expect(a().add(b).toArray()).toEqual([0.75, 0.75, 8]);
  expect(a().addColors(b, b).toArray()).toEqual([0.5, 1, 10]);
  expect(a().addScalar(1).toArray()).toEqual([1.5, 1.25, 4]);
  // There is no less than no light.
  expect(a().sub(b).toArray()).toEqual([0.25, 0, 0]);
  expect(b.clone().sub(a()).toArray()).toEqual([0, 0.25, 2]);
  expect(a().multiply(b).toArray()).toEqual([0.125, 0.125, 15]);
  expect(a().multiplyScalar(2).toArray()).toEqual([1, 0.5, 6]);
  expect(a().lerp(b, 0.25).toArray()).toEqual([0.4375, 0.3125, 3.5]);
  expect(a().lerpColors(b, a(), 0.25).toArray()).toEqual([0.3125, 0.4375, 4.5]);
  expect(a().setScalar(0.5).toArray()).toEqual([0.5, 0.5, 0.5]);
  expect(a().convertLinearToSRGB().convertSRGBToLinear().toArray()).toEqual([0.5, 0.25, 3].map((n) => expect.closeTo(n, 3)));
  expect(new Color(b).equals(b)).toBeTrue();
  expect(b.clone()).not.toBe(b);
  const array = new Float32Array(4);
  expect(b.toArray(array, 1)).toBe(array);
  expect(new Color().fromArray(array, 1).equals(b)).toBeTrue();
});

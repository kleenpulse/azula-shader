/** Sky pictures, made up byte by byte. Where numbers for them stand here, they are those of three.js r188. */
import { expect, test } from "bun:test";
import { HalfFloatType, LinearFilter, LinearSRGBColorSpace } from "../core/constants.ts";
import { HDRLoader } from "../core/loaders/hdr.ts";
import { DataTexture } from "../core/textures/kinds.ts";

const loader = new HDRLoader();
const text = (...lines: string[]) => [...new TextEncoder().encode(lines.join("\n"))];
/** A file with a picture of this size, and with more to say in front of it if need be. */
const picture = (size: string, pixels: number[], ...lines: string[]): ArrayBuffer =>
  Uint8Array.from([...text("#?RADIANCE", "FORMAT=32-bit_rle_rgbe", ...lines, "", size, ""), ...pixels]).buffer;

/** Three colours and an exponent for each pixel. The fourth is brighter than a half float can say. */
const plain = picture("-Y 2 +X 3", [255, 128, 0, 128, 1, 2, 3, 136, 200, 100, 50, 120, 255, 255, 255, 145, 7, 77, 177, 100, 0, 0, 0, 0]);
const PLAIN = [15360, 14340, 0, 15360, 15364, 16388, 16902, 15360, 6726, 5702, 4678, 15360, 31743, 31743, 31743, 15360, 0, 0, 0, 15360, 0, 0, 0, 15360];

test("a picture that is stored pixel by pixel", () => {
  const { header, ...found } = loader.parse(plain);
  expect(found).toEqual({
    width: 3,
    height: 2,
    data: Uint16Array.from(PLAIN),
    gamma: 1,
    exposure: 1,
    type: HalfFloatType,
    colorSpace: LinearSRGBColorSpace,
    minFilter: LinearFilter,
    magFilter: LinearFilter,
    generateMipmaps: false,
    flipY: true,
  });
  expect(header).toBe("#?RADIANCE\nFORMAT=32-bit_rle_rgbe\n\n-Y 2 +X 3\n");
});

test("a picture that is packed colour by colour, in runs and stretches", () => {
  // One number ten times. Three different ones, and one seven times. Ten different ones. One number nine times, and another.
  const first = [2, 2, 0, 10, 138, 64, 3, 10, 20, 30, 135, 40, 10, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 137, 129, 1, 130];
  const second = [2, 2, 0, 10, 133, 1, 133, 2, 138, 3, 138, 4, 138, 136];
  const { data, gamma, exposure } = loader.parse(picture("-Y 2 +X 10", [...first, ...second], "# made up", "GAMMA=2.2", "EXPOSURE = 0.5"));
  expect([gamma, exposure]).toEqual([2.2, 0.5]);
  const colour = (from: number, c: number) => Array.from({ length: 10 }, (_, x) => data[(from + x) * 4 + c]);
  expect(colour(0, 0)).toEqual([14340, 14340, 14340, 14340, 14340, 14340, 14340, 14340, 14340, 15364]);
  expect(colour(0, 1)).toEqual([11525, 12549, 13191, 13573, 13573, 13573, 13573, 13573, 13573, 14597]);
  expect(colour(0, 2)).toEqual([8196, 9220, 9734, 10244, 10501, 10758, 11015, 11268, 11396, 12549]);
  expect(colour(10, 0)).toEqual([15364, 15364, 15364, 15364, 15364, 16388, 16388, 16388, 16388, 16388]);
  expect(colour(10, 1)).toEqual(new Array(10).fill(16902));
  expect(colour(10, 2)).toEqual(new Array(10).fill(17412));
  expect([...colour(0, 3), ...colour(10, 3)]).toEqual(new Array(20).fill(15360));
});

test("a picture that is packed in the older manner, pixel by pixel", () => {
  const a = [10, 20, 30, 129];
  const b = [90, 80, 70, 130];
  const many = (n: number, pixel: number[]) => Array.from({ length: n }, () => pixel).flat();
  // 1 1 1 n: the last pixel n times more. Straight after another one of these, n counts 256 times as much.
  const short = picture("-Y 2 +X 5", [...a, 1, 1, 1, 3, ...b, ...b, ...a, 1, 1, 1, 1, ...a, ...a]);
  expect(loader.parse(short).data).toEqual(loader.parse(picture("-Y 2 +X 5", [...many(4, a), ...many(2, b), ...many(4, a)])).data);
  const long = picture("-Y 1 +X 302", [...a, 1, 1, 1, 43, 1, 1, 1, 1, ...b, 1, 1, 1, 1]);
  expect(loader.parse(long).data).toEqual(loader.parse(picture("-Y 1 +X 302", [...many(300, a), ...many(2, b)])).data);
});

test("in a narrow picture nothing is packed colour by colour, even if it looks like it", () => {
  const pixels = [2, 2, 0, 4, 255, 255, 255, 128, 255, 255, 255, 129, 255, 255, 255, 130];
  expect([...loader.parse(picture("-Y 1 +X 4", pixels)).data]).toEqual([
    0, 0, 0, 15360, 15360, 15360, 15360, 15360, 16384, 16384, 16384, 15360, 17408, 17408, 17408, 15360,
  ]);
});

const row = [2, 2, 0, 8, 136, 1, 136, 2, 136, 3, 136, 128];
const wrong: [what: string, file: ArrayBuffer, message: string][] = [
  ["another kind of file", Uint8Array.from(text("GIF89a", "")).buffer, 'does not begin with "#?"'],
  ["an empty file", new ArrayBuffer(0), 'does not begin with "#?"'],
  ["a file without a size", Uint8Array.from(text("#?RADIANCE", "FORMAT=32-bit_rle_rgbe", "", "")).buffer, "no line such as"],
  ["other colours", Uint8Array.from(text("#?RADIANCE", "FORMAT=32-bit_rle_xyze", "", "-Y 1 +X 1", "abcd")).buffer, 'the format "32-bit_rle_xyze"'],
  ["pixels that are missing", plain.slice(0, -1), "damaged or cut off"],
  ["packed pixels that are missing", picture("-Y 1 +X 8", row.slice(0, -1)), "damaged or cut off"],
  ["a row of another width", picture("-Y 1 +X 8", row.with(3, 9)), "damaged or cut off"],
  ["a run beyond the end of a row", picture("-Y 1 +X 8", row.with(10, 137)), "damaged or cut off"],
  ["a stretch of nothing", picture("-Y 1 +X 8", row.with(4, 0)), "damaged or cut off"],
  ["a repeated pixel without one before it", picture("-Y 1 +X 3", [1, 1, 1, 3]), "damaged or cut off"],
  ["more repeated pixels than a row has", picture("-Y 1 +X 3", [9, 9, 9, 128, 1, 1, 1, 3]), "damaged or cut off"],
];
test.each(wrong)("%s is an error", (_what, file, message) => {
  expect(() => loader.parse(file)).toThrow(message);
});

const address = (file: ArrayBuffer) => `data:image/vnd.radiance;base64,${btoa(String.fromCharCode(...new Uint8Array(file)))}`;
test("a texture is there at once, and gets its picture later", async () => {
  let texture!: DataTexture;
  const filled = await new Promise((done, fail) => {
    texture = loader.load(address(plain), done, undefined, fail);
    expect(texture).toBeInstanceOf(DataTexture);
    expect([texture.image.data, texture.version]).toEqual([null, 0]);
  });
  expect(filled).toBe(texture);
  expect(texture.image).toEqual({ width: 3, height: 2, data: Uint16Array.from(PLAIN) });
  const { version, type, colorSpace, minFilter, magFilter, generateMipmaps, flipY } = texture;
  expect({ version, type, colorSpace, minFilter, magFilter, generateMipmaps, flipY }).toEqual({
    version: 1,
    type: HalfFloatType,
    colorSpace: LinearSRGBColorSpace,
    minFilter: LinearFilter,
    magFilter: LinearFilter,
    generateMipmaps: false,
    flipY: true,
  });
  await expect(loader.loadAsync(address(plain.slice(0, -1)))).rejects.toThrow(/^data:image\S+: this \.hdr picture is damaged or cut off\.$/);
});

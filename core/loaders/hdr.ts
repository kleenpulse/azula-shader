import { HalfFloatType, LinearFilter, LinearSRGBColorSpace } from "../constants.ts";
import { toHalfFloat } from "../math/datautils.ts";
import { DataTextureLoader } from "./textures.ts";

/** What is in an .hdr file, together with the settings that a texture made of it needs. */
export interface HDRData {
  width: number;
  height: number;
  /** Red, green, blue and 1 for every pixel, as half floats, row by row from the top. */
  data: Uint16Array<ArrayBuffer>;
  /** The lines of text in front of the picture. */
  header: string;
  gamma: number;
  /** What the light was multiplied with when the picture was made. The numbers in `data` are as they stand in the file. */
  exposure: number;
  type: typeof HalfFloatType;
  colorSpace: typeof LinearSRGBColorSpace;
  minFilter: typeof LinearFilter;
  magFilter: typeof LinearFilter;
  generateMipmaps: boolean;
  flipY: boolean;
}

const damaged = () => new Error("this .hdr picture is damaged or cut off.");

/** The half float for every exponent (upper byte) with every number (lower byte). Made when the first picture needs it. */
let halves: Uint16Array | undefined;
const makeHalves = () => Uint16Array.from({ length: 65536 }, (_, i) => toHalfFloat(Math.min((i & 255) * (2 ** ((i >> 8) - 128) / 255), 65504)));
const ONE = 0x3c00;

/**
 * Pictures that hold as much light as there was, for skies. The format is RGBE, one exponent for three colours:
 * Greg Ward, "Real Pixels", Graphics Gems II, 1991.
 */
export class HDRLoader extends DataTextureLoader<HDRData> {
  parse(file: ArrayBuffer): HDRData {
    const half = (halves ??= makeHalves());
    const bytes = new Uint8Array(file);
    const { width, height, gamma, exposure, end } = readHeader(bytes);
    const data = new Uint16Array(4 * width * height);
    const row = new Uint8Array(4 * width);
    for (let y = 0, at = end, to = 0; y < height; y++) {
      at = readRow(bytes, at, row);
      if (at > bytes.length) throw damaged();
      for (let x = 0; x < width; x++) {
        const exponent = row[x + 3 * width]! << 8;
        data[to++] = half[exponent | row[x]!]!;
        data[to++] = half[exponent | row[x + width]!]!;
        data[to++] = half[exponent | row[x + 2 * width]!]!;
        data[to++] = ONE;
      }
    }
    return {
      width,
      height,
      data,
      header: new TextDecoder().decode(bytes.subarray(0, end)),
      gamma,
      exposure,
      type: HalfFloatType,
      colorSpace: LinearSRGBColorSpace,
      minFilter: LinearFilter,
      magFilter: LinearFilter,
      generateMipmaps: false,
      flipY: true,
    };
  }
}

/** Reads line by line until one says how large the picture is. Behind that one it begins. */
function readHeader(bytes: Uint8Array): { width: number; height: number; gamma: number; exposure: number; end: number } {
  if (bytes[0] !== 35 || bytes[1] !== 63) throw new Error('this is no .hdr picture, because it does not begin with "#?".');
  const text = new TextDecoder();
  const settings = { GAMMA: "1", EXPOSURE: "1", FORMAT: "" };
  for (let end = 0; ;) {
    const stop = bytes.indexOf(10, end);
    if (stop < 0) throw new Error('this .hdr picture has no line such as "-Y 512 +X 1024" that says how large it is.');
    const line = text.decode(bytes.subarray(end, stop));
    end = stop + 1;
    const [, key, value] = /^\s*(GAMMA|EXPOSURE|FORMAT)\s*=\s*(\S+)\s*$/.exec(line) ?? [];
    if (key) settings[key as keyof typeof settings] = value!;
    const [, height, width] = /^\s*-Y\s+(\d+)\s+\+X\s+(\d+)\s*$/.exec(line) ?? [];
    if (!width) continue;
    if (settings.FORMAT !== "32-bit_rle_rgbe")
      throw new Error(`this .hdr picture has the format "${settings.FORMAT}", and only "32-bit_rle_rgbe" is read here.`);
    return { width: Number(width), height: Number(height), gamma: Number(settings.GAMMA), exposure: Number(settings.EXPOSURE), end };
  }
}

/** Reads a row of the picture: first all its reds, then the greens, the blues and the exponents. Returns where the next one begins. */
function readRow(bytes: Uint8Array, at: number, row: Uint8Array): number {
  const width = row.length / 4;
  if (width < 8 || width > 0x7fff || bytes[at] !== 2 || bytes[at + 1] !== 2 || bytes[at + 2]! > 127) return readPixels(bytes, at, row);
  if (((bytes[at + 2]! << 8) | bytes[at + 3]!) !== width) throw damaged();
  at += 4;
  for (let to = 0, count: number; to < row.length; to += count) {
    count = bytes[at++] ?? 0;
    // More than 128: the same number again and again. Otherwise, that many different ones.
    const same = count > 128;
    if (same) count -= 128;
    if (count === 0 || to + count > row.length) throw damaged();
    if (same) row.fill(bytes[at++]!, to, to + count);
    else row.set(bytes.subarray(at, (at += count)), to);
  }
  return at;
}

/**
 * The same for a row that is stored pixel by pixel, as in narrow pictures and in old files. In those, 1 1 1 n repeats the
 * pixel in front of it n times, and when another one follows, its n counts 256 times as much.
 */
function readPixels(bytes: Uint8Array, at: number, row: Uint8Array): number {
  const width = row.length / 4;
  for (let x = 0, unit = 1; x < width; at += 4) {
    if (bytes[at] === 1 && bytes[at + 1] === 1 && bytes[at + 2] === 1) {
      const end = x + bytes[at + 3]! * unit;
      if (x === 0 || end > width) throw damaged();
      for (let c = 0; c < row.length; c += width) row.fill(row[c + x - 1]!, c + x, c + end);
      x = end;
      unit *= 256;
    } else {
      for (let c = 0; c < 4; c++) row[c * width + x] = bytes[at + c]!;
      x++;
      unit = 1;
    }
  }
  return at;
}

/** How finely time is measured in the file, in parts of a second. The usual numbers of pictures per second all fit in evenly. */
const TICKS = 90_000;
/** So many pictures lie together in the file, for players that read a film piece by piece. */
const TOGETHER = 30;

/** One picture as the encoder has packed it. */
export interface Piece {
  data: Uint8Array<ArrayBuffer>;
  /** It can be shown without any of those before it. */
  whole: boolean;
  /** The how manieth it is when the film is shown, counted from 0. Some encoders pack a picture before others that come earlier. */
  turn?: number;
}
export interface Reel {
  width: number;
  height: number;
  /** Pictures per second. */
  fps: number;
  /** What a decoder has to know before the first picture, as the encoder has said it (`avcC`). */
  description: Uint8Array;
  /** What the colours mean, as numbers of ITU-T H.273. */
  colour?: { primaries: number; transfer: number; matrix: number; full: boolean };
  pieces: readonly Piece[];
}

type Part = number[] | Uint8Array;
const u16 = (...all: number[]): number[] => all.flatMap((n) => [(n >>> 8) & 255, n & 255]);
const u32 = (...all: number[]): number[] => all.flatMap((n) => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255]);
const letters = (text: string): number[] => [...text].map((c) => c.charCodeAt(0));

/** Everything in such a file is a box: its size, four letters that say what it is, and what is in it. */
function box(name: string, ...parts: Part[]): Uint8Array<ArrayBuffer> {
  const size = parts.reduce((sum, part) => sum + part.length, 8);
  const out = new Uint8Array(size);
  out.set([...u32(size), ...letters(name)]);
  let at = 8;
  for (const part of parts) {
    out.set(part, at);
    at += part.length;
  }
  return out;
}
/** A box that begins with its version and some flags. */
const full = (name: string, flags: number, ...parts: Part[]): Uint8Array<ArrayBuffer> => box(name, u32(flags), ...parts);

/** Neither turned nor scaled. */
const STRAIGHT = u32(0x10000, 0, 0, 0, 0x10000, 0, 0, 0, 0x40000000);

/** Rows of the same number, each written once with how often it comes. */
function runs(numbers: readonly number[]): number[] {
  const rows: number[][] = [];
  for (const n of numbers) {
    const last = rows.at(-1);
    if (last && last[1] === n) last[0]!++;
    else rows.push([1, n]);
  }
  return [...u32(rows.length), ...rows.flatMap((row) => u32(...row))];
}

/** What the film is, and where in the file each of its pictures begins. `first` is the place of the first one. */
function head({ width, height, fps, description, colour, pieces }: Reel, first: number): Uint8Array<ArrayBuffer> {
  const at = (i: number) => Math.round((i * TICKS) / fps);
  const long = at(pieces.length);
  const picture = box(
    "avc1",
    [0, 0, 0, 0, 0, 0],
    u16(1),
    Array<number>(16).fill(0),
    u16(width, height),
    // 72 points per inch, one picture per piece, no name, and a depth of 24 bits.
    u32(0x480000, 0x480000, 0),
    u16(1),
    Array<number>(32).fill(0),
    u16(24, 0xffff),
    box("avcC", description),
    ...(colour ? [box("colr", letters("nclx"), u16(colour.primaries, colour.transfer, colour.matrix), [colour.full ? 128 : 0])] : []),
    box("pasp", u32(1, 1)),
  );
  const offsets: number[] = [];
  const crowds: number[] = [];
  let place = first;
  pieces.forEach(({ data }, i) => {
    if (i % TOGETHER === 0) offsets.push(place);
    if (i % TOGETHER === 0) crowds.push(0);
    crowds[crowds.length - 1]!++;
    place += data.length;
  });
  if (place > 0xffffffff) throw new Error("A film of more than 4 GB does not fit into one file. Make it shorter, or give it fewer bits per second.");
  // From which group on there are how many in each. Only the last one can be smaller.
  const groups = crowds.flatMap((n, i) => (i && crowds[i - 1] === n ? [] : [[i + 1, n, 1]]));
  const whole = pieces.flatMap((piece, i) => (piece.whole ? [i + 1] : []));
  const late = pieces.map(({ turn }, i) => at(turn ?? i) - at(i));
  const table = box(
    "stbl",
    full("stsd", 0, u32(1), picture),
    full("stts", 0, runs(pieces.map((_, i) => at(i + 1) - at(i)))),
    ...(late.some(Boolean) ? [full("ctts", 1 << 24, runs(late))] : []),
    full("stss", 0, u32(whole.length, ...whole)),
    full(
      "stsc",
      0,
      u32(groups.length),
      groups.flatMap((g) => u32(...g)),
    ),
    full("stsz", 0, u32(0, pieces.length), Uint8Array.from(pieces.flatMap(({ data }) => u32(data.length)))),
    full("stco", 0, u32(offsets.length, ...offsets)),
  );
  const track = box(
    "trak",
    full("tkhd", 3, u32(0, 0, 1, 0, long, 0, 0), u16(0, 0, 0, 0), STRAIGHT, u32(width * 65536, height * 65536)),
    box(
      "mdia",
      full("mdhd", 0, u32(0, 0, TICKS, long), u16(0x55c4, 0)),
      full("hdlr", 0, u32(0), letters("vide"), u32(0, 0, 0), letters("film\0")),
      box("minf", full("vmhd", 1, u16(0, 0, 0, 0)), box("dinf", full("dref", 0, u32(1), full("url ", 1))), table),
    ),
  );
  const movie = full("mvhd", 0, u32(0, 0, TICKS, long, 0x10000), u16(0x100, 0), u32(0, 0), STRAIGHT, u32(0, 0, 0, 0, 0, 0, 2));
  return box("moov", movie, track);
}

/**
 * Packs pictures into a film that every player knows: ISO/IEC 14496-12 (the boxes) and 14496-15 (H.264 in them). What the film is stands
 * at its beginning, so it can start before all of it has been loaded.
 */
export function mp4(reel: Reel): Blob {
  if (!reel.pieces.length) throw new Error("A film without a picture is none.");
  const type = box("ftyp", letters("isom"), u32(512), letters("isomiso2iso4avc1mp41"));
  const size = reel.pieces.reduce((sum, { data }) => sum + data.length, 8);
  // How long the head is does not depend on what stands in it, so it is made twice.
  const first = type.length + head(reel, 0).length + 8;
  return new Blob([type, head(reel, first), new Uint8Array([...u32(size), ...letters("mdat")]), ...reel.pieces.map(({ data }) => data)], { type: "video/mp4" });
}

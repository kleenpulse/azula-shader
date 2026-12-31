/** Whether a film is put together so that a player finds every picture in it. */
import { expect, test } from "bun:test";
import { mp4, type Piece } from "../index.ts";

interface Box {
  name: string;
  from: number;
  to: number;
}
/** The boxes that lie side by side in a stretch of the file. */
function boxes(all: Uint8Array, from = 0, to = all.length): Box[] {
  const out: Box[] = [];
  const view = new DataView(all.buffer, all.byteOffset);
  for (let at = from; at < to;) {
    const size = view.getUint32(at);
    expect(size).toBeGreaterThanOrEqual(8);
    expect(at + size).toBeLessThanOrEqual(to);
    out.push({ name: String.fromCharCode(...all.subarray(at + 4, at + 8)), from: at + 8, to: at + size });
    at += size;
  }
  return out;
}
/** Goes from box to box. Some have a few numbers before the boxes in them. */
function find(all: Uint8Array, path: string): Box {
  let here: Box = { name: "", from: 0, to: all.length };
  for (const step of path.split("/")) {
    const [name, skip] = step.split("+");
    here = boxes(all, here.from, here.to).find((b) => b.name === name)!;
    expect(here, path).toBeDefined();
    here = { ...here, from: here.from + Number(skip ?? 0) };
  }
  return here;
}

const film = (many: number, fps: number): { pieces: Piece[]; file: Promise<Uint8Array> } => {
  const pieces = Array.from({ length: many }, (_, i) => ({ data: new Uint8Array(20 + ((i * 37) % 91)).fill(i % 251), whole: i % 48 === 0 }));
  const blob = mp4({
    width: 640,
    height: 360,
    fps,
    description: new Uint8Array([1, 100, 0, 31]),
    colour: { primaries: 1, transfer: 13, matrix: 1, full: false },
    pieces,
  });
  expect(blob.type).toBe("video/mp4");
  return { pieces, file: blob.bytes() };
};
const TABLE = "moov/trak/mdia/minf/stbl";
const numbers = (all: Uint8Array, { from, to }: Box): number[] => {
  const view = new DataView(all.buffer, all.byteOffset);
  return Array.from({ length: (to - from) >> 2 }, (_, i) => view.getUint32(from + i * 4));
};

test.each([
  [1, 60],
  [30, 24],
  [95, 60],
  [130, 25],
])("every one of %i pictures lies where the tables say", async (many, fps) => {
  const { pieces, file } = film(many, fps);
  const all = await file;
  expect(boxes(all).map((b) => b.name)).toEqual(["ftyp", "moov", "mdat"]);
  const [, , ...sizes] = numbers(all, find(all, `${TABLE}/stsz+4`));
  expect(sizes).toEqual(pieces.map(({ data }) => data.length));
  const [, ...groups] = numbers(all, find(all, `${TABLE}/stsc+4`));
  const [chunks, ...offsets] = numbers(all, find(all, `${TABLE}/stco+4`));
  expect(offsets).toHaveLength(chunks!);
  // As a player does it: from group to group, and in each from picture to picture.
  let n = 0;
  offsets.forEach((offset, chunk) => {
    let inside = 0;
    for (let i = 0; i < groups.length; i += 3) if (groups[i]! <= chunk + 1) inside = groups[i + 1]!;
    for (let at = offset; inside > 0; inside--) {
      expect([...all.subarray(at, at + sizes[n]!)]).toEqual([...pieces[n]!.data]);
      at += sizes[n++]!;
    }
  });
  expect(n).toBe(many);
  const [, ...whole] = numbers(all, find(all, `${TABLE}/stss+4`));
  expect(whole).toEqual(pieces.flatMap((p, i) => (p.whole ? [i + 1] : [])));
});

test.each([24, 25, 29.97, 30, 60, 144])("at %f pictures per second none stands too long, and the film is as long as it should be", async (fps) => {
  const many = 200;
  const all = await film(many, fps).file;
  const [, ...rows] = numbers(all, find(all, `${TABLE}/stts+4`));
  let count = 0;
  let ticks = 0;
  for (let i = 0; i < rows.length; i += 2) {
    count += rows[i]!;
    ticks += rows[i]! * rows[i + 1]!;
    expect(Math.abs(rows[i + 1]! / 90000 - 1 / fps)).toBeLessThan(2e-5);
  }
  expect(count).toBe(many);
  expect(ticks / 90000).toBeCloseTo(many / fps, 4);
  const [, , scale, long] = numbers(all, find(all, "moov/mvhd+4"));
  expect(long! / scale!).toBeCloseTo(many / fps, 4);
});

test("size, colours and what the decoder needs are in it", async () => {
  const all = await film(3, 30).file;
  const view = new DataView(all.buffer, all.byteOffset);
  const picture = find(all, `${TABLE}/stsd+8/avc1`);
  expect([view.getUint16(picture.from + 24), view.getUint16(picture.from + 26)]).toEqual([640, 360]);
  const inside = boxes(all, picture.from + 78, picture.to);
  expect(inside.map((b) => b.name)).toEqual(["avcC", "colr", "pasp"]);
  expect([...all.subarray(inside[0]!.from, inside[0]!.to)]).toEqual([1, 100, 0, 31]);
  expect([...all.subarray(inside[1]!.from + 4, inside[1]!.to)]).toEqual([0, 1, 0, 13, 0, 1, 0]);
  const track = find(all, "moov/trak/tkhd");
  expect([view.getUint32(track.to - 8), view.getUint32(track.to - 4)]).toEqual([640 * 65536, 360 * 65536]);
});

test("pictures that were packed in another order are shown in the right one", async () => {
  // As encoders like to do it: every third picture first, and then the two before it.
  const turns = [0, 3, 1, 2, 6, 4, 5, 9, 7, 8];
  const pieces = turns.map((turn) => ({ data: new Uint8Array(9), whole: turn === 0, turn }));
  const all = await mp4({ width: 64, height: 64, fps: 30, description: new Uint8Array(4), pieces }).bytes();
  const [, ...rows] = numbers(all, find(all, `${TABLE}/ctts+4`));
  const late: number[] = [];
  for (let i = 0; i < rows.length; i += 2) late.push(...Array<number>(rows[i]!).fill(rows[i + 1]! | 0));
  expect(late.map((ticks, i) => i + ticks / 3000)).toEqual(turns);
  const plain = await film(5, 30).file;
  expect(boxes(plain, find(plain, TABLE).from, find(plain, TABLE).to).map((b) => b.name)).not.toContain("ctts");
});

test("a film without a picture is refused", () => {
  expect(() => film(0, 30)).toThrow("without a picture");
});

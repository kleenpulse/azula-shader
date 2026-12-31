/** Packed points, triangles and lists. meshoptimizer 1.3 packed them, and what its own decoder makes of the filters stands here in numbers. */
import { expect, test } from "bun:test";
import { MeshoptDecoder } from "../core/loaders/meshopt.ts";

const unbase = (text: string) => Uint8Array.from(atob(text), (letter) => letter.charCodeAt(0));
const bytesOf = ({ buffer }: { buffer: ArrayBuffer }) => new Uint8Array(buffer);

/** 40 points of 16 bytes: two numbers of 16 bits, a fraction, four bytes with habits of their own, and four that never change. */
const mixed = bytesOf(new Uint8Array(40 * 16));
{
  const view = new DataView(mixed.buffer);
  for (let i = 0; i < 40; i++) {
    const at = i * 16;
    view.setInt16(at, 700 - 41 * i, true);
    view.setInt16(at + 2, (i * i * 13) % 2000, true);
    view.setFloat32(at + 4, 1 + i / 64, true);
    mixed.set([i, 255 - (i >> 3), (i * 167 + 13) & 255, i % 5 ? 9 : 200], at + 8);
    view.setUint32(at + 12, 0xc0ffee, true);
  }
}
/** 300 points of 4 bytes. A block holds 256 at most, and the next one goes on where it ends. */
const many = bytesOf(Uint16Array.from({ length: 600 }, (_, i) => (i & 1 ? 77 : (i >> 1) * 3)));
/** 32 points of two fractions, which are compared bit by bit and turned round by four bits. */
const fractions = bytesOf(Float32Array.from({ length: 64 }, (_, i) => (i % 4 ? 1 + ((i * 7919) % 4096) / 4096 : 0.75)));

const MIXED_0 =
  "oB8AUVFRUVFRUVFRUVFRUVFRUVFRUVFRUVFRUVFRUVFRUf//AABRUVFRUVFRURUAEAEABABABABAAAAfABpOgrbq4a15RREiVuq+8tmlET0JKr6SxqXRnQk1AZL/9wAAZvrO/WmVLSkAIqq+DQRCtESUSWSWaYmGeHYAAAAAAAAqBEREREREREREREREREREREREREQAAAAAABUqqqqqqqqqqqqqAAAVAABAAEAAQABAAAAAHwCxsbGxsbGxsbGxsbGxsbGxsbGxsbGxsbGxsbGxsbGx//8AALGxsbGxsbGxFTA8DwOCgYKBgoHA8DwPgoGCgYKBggPAAACBggAAAAAAAAAAAAAAAAAAAAAAAAAAvAIAAAAAgD8A/w3I7v/AAA==";
const MIXED_1 =
  "oXuadaoAUVFRUVFRUVFRUVFRUVFRUVFRUVFRUVFRUVFRUVFRUVFRUVFRUVFRABpOgrbqHlKGuu4iVhW+8iZaEcL2KkGSxqUuYgnK/m1mBc4CaWoB0ikABVa6DTPDNLRKVaVZaWeHhwAAAAAqBEREREREREREREREREREREREREQAAAAAFSqqqqqqqqqqqqoAAAAAAQEBAQEBAQABALGxsbGxsbGxsbGxsbGxsbGxsbGxsbGxsbGxsbGxsbGxsbGxsbGxsQBijIKBgoGCgTHGgoGCgYKBghgAgYIAAAAAvAIAAAAAgD8A/w3I7v/AAAEAAAA=";
const MANY_0 =
  "oKqqqqoGZmZmZmZmZmZmZmZmZmZmZmZmZmZmZmZmZmZmZmZmZmZmZmZmZmZmZmZmZmZmZmZmZmZmZmZmZmZmZmZmZmZmZmZmZmZmZmZmZmZmZmZmZmZmZmZmZmZmZmZmZmZmZmZmZmZmZmZmZmZmZmZmZmZmZmZmZmZmZmZmZmZmZmZmZgAEEAAACAAAAAACAAAAAAAAAAAAKmZmZmZmZmZmZmZmZmZmZmZmZmZmZmYAAAGAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABNAA==";
const MANY_1 =
  "oamqqqqqBmZmZmZmZmZmZmZmZmZmZmZmZmZmZmZmZmZmZmZmZmZmZmZmZmZmZmZmZmZmZmZmZmZmZmZmZmZmZmZmZmZmZmZmZmZmZmZmZmZmZmZmZmZmZmZmZmZmZmZmZmZmZmZmZmZmZmZmZmZmZmZmZmZmZmZmZmZmZmZmZmZmZmZmZmapKmZmZmZmZmZmZmZmZmZmZmZmZmZmZmYAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAE0AAQ==";
const FRACTIONS =
  "oXp6AO/vzc2rq4mJZ2dFRSMjAQHf3729m5t5eVdXNTUTE/EKCqiO7MqojuzJn/3buZ/92g8PDw8AETMRdxEzEe8xE3EXMRPxHzETcRcxE/EvEXMRNxHzEQoBMXExYxcTFxMXExYxcTFxAAAAAAAAAAAAAAAAAAAAAEA/AHj3P0JC";
const points: [what: string, raw: Uint8Array, size: number, packed: string][] = [
  ["of version 0", mixed, 16, MIXED_0],
  ["of version 1", mixed, 16, MIXED_1],
  ["of version 0, more than a block holds", many, 4, MANY_0],
  ["of version 1, more than a block holds", many, 4, MANY_1],
  ["compared bit by bit", fractions, 8, FRACTIONS],
];
test.each(points)("points %s", (_what, raw, size, packed) => {
  const out = new Uint8Array(raw.length);
  MeshoptDecoder.decodeVertexBuffer(out, raw.length / size, size, unbase(packed));
  expect(out).toEqual(raw);
});

/** A sheet of 4 × 5 squares, and some triangles that have nothing to do with it. */
const sheet: number[] = [];
for (let y = 0; y < 4; y++) for (let a = y * 6; a < y * 6 + 5; a++) sheet.push(a, a + 1, a + 6, a + 6, a + 1, a + 7);
sheet.push(90, 12, 300, 300, 12, 91, 5, 5, 6, 29, 30, 31, 92, 93, 1000, 1000, 93, 999);
const SHEET = "4f4eEA4QDhAOEA7+HhkOGA4XDhYO/x4WDhYOFg4WDv8eFg4WDhYOFg7/H////x0PDJ8CXwkMXwkM73qkA6ED/6sBAAL/LgIC/3oClg4AdodWZ3iphmWJaJgBaQAA";
/** The encoder may begin a triangle at any of its corners. Here it begins at the lowest one. */
const triangles = (list: ArrayLike<number>) =>
  Array.from({ length: list.length / 3 }, (_, i) => {
    const three = [list[i * 3]!, list[i * 3 + 1]!, list[i * 3 + 2]!];
    const lowest = three.indexOf(Math.min(...three));
    return [...three.slice(lowest), ...three.slice(0, lowest)].join();
  });
test.each([Uint16Array, Uint32Array])("triangles, with corners in a %p", (Kind) => {
  const out = new Kind(sheet.length);
  MeshoptDecoder.decodeIndexBuffer(bytesOf(out), out.length, Kind.BYTES_PER_ELEMENT, unbase(SHEET));
  expect(triangles(out)).toEqual(triangles(sheet));
});

const LIST = "0RQEBLEJBAUFBImCESIQAAAAAA==";
test("lists", () => {
  const list = [5, 6, 7, 300, 8, 301, 302, 9, 70000, 0, 4];
  const wide = new Uint32Array(list.length);
  MeshoptDecoder.decodeIndexSequence(bytesOf(wide), list.length, 4, unbase(LIST));
  expect([...wide]).toEqual(list);
  const narrow = new Uint16Array(list.length);
  MeshoptDecoder.decodeIndexSequence(bytesOf(narrow), list.length, 2, unbase(LIST));
  expect([...narrow]).toEqual(list.map((n) => n % 65536));
});

/** Packs points without making them any smaller: each byte as its difference from the point before, written out in full. */
function pack(raw: Uint8Array, size: number): Uint8Array {
  const differences: number[] = [];
  for (let k = 0; k < size; k++)
    for (let i = k; i < raw.length; i += size) {
      const d = ((raw[i]! - (raw[i - size] ?? 0)) << 24) >> 24;
      differences.push(((d << 1) ^ (d >> 31)) & 255);
    }
  return Uint8Array.of(0xa1, ...new Array(size / 4).fill(0xff), ...differences, ...new Array(Math.max(24, size + size / 4)).fill(0));
}
type Numbers = Int8Array<ArrayBuffer> | Uint8Array<ArrayBuffer> | Int16Array<ArrayBuffer> | Uint16Array<ArrayBuffer> | Float32Array<ArrayBuffer>;
/** Powers of two in the upper byte, whole numbers in the lower three. */
const powers = new Float32Array(Int32Array.of(0, (-1 << 24) | 3, (2 << 24) | 0xfffff7, (-20 << 24) | 0x7fffff).buffer);
const filters: [filter: string, size: number, packed: Numbers, meant: number[]][] = [
  [
    "OCTAHEDRAL",
    4,
    Int8Array.of(0, 0, 127, 1, 127, 0, 127, 2, -60, 40, 127, -3, 100, -90, 127, 4, -3, -3, 7, 5),
    [0, 0, 127, 1, 127, 0, 0, 2, -99, 66, 45, -3, 60, -44, -103, 4, -87, -87, 29, 5],
  ],
  [
    "OCTAHEDRAL",
    8,
    Int16Array.of(0, 0, 2047, 7, -2047, 0, 2047, 8, 900, -700, 2047, 9, 1800, 1500, 2047, 10),
    [0, 0, 32767, 7, -32767, 0, 0, 8, 24080, -18729, 11960, 9, 12901, 5825, -29552, 10],
  ],
  [
    "QUATERNION",
    8,
    Int16Array.of(0, 0, 0, 2047, 1000, -500, 250, 2044, -2047, 1, 2, 2045, 300, 300, 300, 2046),
    [0, 0, 0, 32767, 30092, 11319, -5659, 2830, 23, 23170, -23170, 11, 3396, 3396, 32235, 3396],
  ],
  ["EXPONENTIAL", 4, powers, [0, 1.5, -36, 7.999999046325684]],
  [
    "COLOR",
    4,
    Uint8Array.of(64, 63, 0, 255, 100, 236, 10, 192, 30, 5, 251, 95, 0, 0, 0, 64),
    [127, 64, 1, 255, 70, 110, 110, 128, 80, 50, 60, 126, 0, 0, 0, 0],
  ],
  [
    "COLOR",
    8,
    Uint16Array.of(600, 65436, 50, 2047, 512, 0, 0, 1536, 1000, 23, 0, 1024),
    [14407, 20810, 20810, 65535, 16392, 16392, 16392, 32784, 32751, 32015, 31279, 0],
  ],
];
test.each(filters)("points that went through the filter %s, %i bytes each", (filter, size, packed, meant) => {
  const out = packed.slice();
  const data = pack(bytesOf(packed), size);
  MeshoptDecoder.decodeVertexBuffer(bytesOf(out), out.byteLength / size, size, data);
  expect(bytesOf(out)).toEqual(bytesOf(packed));
  MeshoptDecoder.decodeVertexBuffer(bytesOf(out), out.byteLength / size, size, data, filter);
  expect([...out]).toEqual(meant);
});

test("the names that glTF has for the three kinds", async () => {
  await MeshoptDecoder.ready;
  expect(MeshoptDecoder.supported).toBe(true);
  const unpack = (bytes: number, size: number, packed: string, mode: string) => {
    const out = new Uint8Array(bytes);
    MeshoptDecoder.decodeGltfBuffer(out, bytes / size, size, unbase(packed), mode, "NONE");
    return out;
  };
  expect(unpack(mixed.length, 16, MIXED_0, "ATTRIBUTES")).toEqual(mixed);
  expect(triangles(new Uint16Array(unpack(sheet.length * 2, 2, SHEET, "TRIANGLES").buffer))).toEqual(triangles(sheet));
  expect([...unpack(22, 2, LIST, "INDICES").subarray(0, 8)]).toEqual([5, 0, 6, 0, 7, 0, 44, 1]);
  expect(() => unpack(22, 2, LIST, "MESHLETS")).toThrow('Data packed as "MESHLETS" cannot be read.');
});

test("what is cut off, damaged or not known is an error", () => {
  const out = new Uint8Array(1024);
  const { decodeVertexBuffer, decodeIndexBuffer, decodeIndexSequence } = MeshoptDecoder;
  const readers: [what: string, packed: string, read: (data: Uint8Array) => void][] = [
    ["points", MIXED_0, (data) => decodeVertexBuffer(out, 40, 16, data)],
    ["triangles", SHEET, (data) => decodeIndexBuffer(out, sheet.length, 2, data)],
    ["lists", LIST, (data) => decodeIndexSequence(out, 11, 4, data)],
  ];
  for (const [what, packed, read] of readers) {
    const good = unbase(packed);
    const later = good.slice();
    later[0]! += 2;
    read(good);
    for (const bad of [good.subarray(0, -1), later, new Uint8Array(0)]) expect(() => read(bad), what).toThrow(`Packed ${what} cannot be read`);
  }
  expect(() => decodeVertexBuffer(out, 40, 16, unbase(MIXED_0), "PENTAGONAL")).toThrow('Points packed with the filter "PENTAGONAL" cannot be read.');
  // Bytes that are compared in a fourth way, which does not exist.
  const odd = pack(mixed, 16);
  odd[odd.length - 1] = 3;
  expect(() => decodeVertexBuffer(out, 40, 16, odd)).toThrow("Packed points cannot be read");
});

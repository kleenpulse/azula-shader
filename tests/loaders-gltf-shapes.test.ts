/** The numbers of a glTF file, however they are stored, and the shapes that are made of them. The results are those of three.js r188. */
import { expect, mock, test } from "bun:test";
import { InterleavedBufferAttribute, type BufferAttribute } from "../core/geometry/attribute.ts";
import { GLTFLoader } from "../core/loaders/gltf.ts";
import { MeshoptDecoder } from "../core/loaders/meshopt.ts";
import type { Box3 } from "../core/math/box3.ts";
import { Line, LineLoop, LineSegments } from "../core/objects/line.ts";
import { Mesh } from "../core/objects/mesh.ts";
import { Points } from "../core/objects/points.ts";

type Part = ArrayBufferView<ArrayBuffer>;
const [BYTE, UNSIGNED_BYTE, SHORT, UNSIGNED_SHORT, UNSIGNED_INT, FLOAT] = [5120, 5121, 5122, 5123, 5125, 5126];

interface File {
  primitives: object[];
  accessors?: object[];
  /** Each of these is a bufferView of its own, */
  parts?: Part[];
  /** and this is what else there is to say about it. */
  views?: object[];
  loader?: GLTFLoader;
}
/** What draws the primitives of such a file, one for each. */
async function read({ primitives, accessors = [vec3(3)], parts = [], views = [], loader = new GLTFLoader() }: File): Promise<Mesh[]> {
  const address = ({ buffer, byteOffset, byteLength }: Part) =>
    `data:application/octet-stream;base64,${btoa(String.fromCharCode(...new Uint8Array(buffer, byteOffset, byteLength)))}`;
  const json = {
    asset: { version: "2.0" },
    scenes: [{ nodes: [0] }],
    nodes: [{ mesh: 0 }],
    meshes: [{ primitives }],
    accessors,
    bufferViews: parts.map(({ byteLength }, buffer) => ({ buffer, byteLength, ...views[buffer] })),
    buffers: parts.map((part) => ({ byteLength: part.byteLength, uri: address(part) })),
  };
  const { scene } = await loader.parseAsync(JSON.stringify(json), "");
  const [whole] = scene.children as [Mesh];
  return primitives.length > 1 ? (whole.children as Mesh[]) : [whole];
}
/** Points of three fractions. Without a bufferView, all of them are 0. */
const vec3 = (count: number, bufferView?: number, more?: object) => ({ type: "VEC3", componentType: FLOAT, count, bufferView, ...more });
/** The numbers of each point, as they are read. */
const points = (attribute: BufferAttribute | InterleavedBufferAttribute) =>
  Array.from({ length: attribute.count }, (_, i) => Array.from({ length: attribute.itemSize }, (_, c) => attribute.getComponent(i, c)).join(" "));

test("attributes get the names that shaders have for them, and a point has room for four bones", async () => {
  const usual = "POSITION NORMAL TANGENT TEXCOORD_0 TEXCOORD_1 TEXCOORD_2 TEXCOORD_3 COLOR_0 COLOR_1 _WIND";
  const names = `${usual} JOINTS_0 WEIGHTS_0 JOINTS_1 WEIGHTS_1`.split(" ");
  const [mesh] = await read({ primitives: [{ attributes: Object.fromEntries(names.map((name) => [name, 0])) }] });
  expect(Object.keys(mesh!.geometry.attributes).join(" ")).toBe("position normal tangent uv uv1 uv2 uv3 color color_1 _wind skinIndex skinWeight");
});

const kinds: [componentType: number, numbers: Part & ArrayLike<number>, asPartsOfOne: number[]][] = [
  [BYTE, Int8Array.of(-127, 64, 127), [-1, 64 / 127, 1]],
  [UNSIGNED_BYTE, Uint8Array.of(0, 64, 255), [0, 64 / 255, 1]],
  [SHORT, Int16Array.of(-32767, 8192, 32767), [-1, 8192 / 32767, 1]],
  [UNSIGNED_SHORT, Uint16Array.of(0, 8192, 65535), [0, 8192 / 65535, 1]],
  [UNSIGNED_INT, Uint32Array.of(0, 70000, 4294967295), [0, 70000 / 4294967295, 1]],
  [FLOAT, Float32Array.of(-1.5, 0.25, 7), [-1.5, 0.25, 7]],
];
test.each(kinds)("numbers of the kind %i", async (componentType, numbers, asPartsOfOne) => {
  const accessor = { type: "SCALAR", componentType, count: 3, bufferView: 0 };
  const [mesh] = await read({ primitives: [{ attributes: { _A: 0, _B: 1 } }], accessors: [accessor, { ...accessor, normalized: true }], parts: [numbers] });
  const { _a: a, _b: b } = mesh!.geometry.attributes as Record<string, BufferAttribute>;
  expect([a!.array, a!.normalized, points(a!)]).toEqual([numbers, false, Array.from(numbers, String)]);
  expect([b!.array, b!.normalized, points(b!)]).toEqual([numbers, true, asPartsOfOne.map(String)]);
});

test("one, two, three, four, nine or sixteen numbers for each point, from anywhere in a bufferView", async () => {
  const types = ["SCALAR", "VEC2", "VEC3", "VEC4", "MAT2", "MAT3", "MAT4"];
  const numbers = Float32Array.from({ length: 34 }, (_, i) => i);
  const accessors = types.map((type) => ({ type, componentType: FLOAT, count: 2, bufferView: 0, byteOffset: 8 }));
  const [mesh] = await read({ primitives: [{ attributes: Object.fromEntries(types.map((type, i) => [`_${type}`, i])) }], accessors, parts: [numbers] });
  const found = Object.values(mesh!.geometry.attributes);
  expect(found.map((a) => a.itemSize)).toEqual([1, 2, 3, 4, 4, 9, 16]);
  for (const a of found) expect(a.array).toEqual(numbers.slice(2, 2 + 2 * a.itemSize));
});

test("attributes that take turns share their numbers", async () => {
  // A place, a gap, a direction and another gap. The last point goes without that last gap.
  const bytes = new Uint8Array(3 * 12 - 1);
  const view = new DataView(bytes.buffer);
  for (let i = 0; i < 3; i++) {
    for (let c = 0; c < 3; c++) view.setInt16(i * 12 + c * 2, i * 100 + c, true);
    for (let c = 0; c < 3; c++) view.setInt8(i * 12 + 8 + c, i * 10 - c);
  }
  const [mesh] = await read({
    primitives: [{ attributes: { POSITION: 0, NORMAL: 1, _HEIGHT: 2 } }],
    accessors: [
      { type: "VEC3", componentType: SHORT, count: 3, bufferView: 0 },
      { type: "VEC3", componentType: BYTE, count: 3, bufferView: 0, byteOffset: 8 },
      { type: "SCALAR", componentType: SHORT, count: 3, bufferView: 0, byteOffset: 2 },
    ],
    parts: [bytes],
    views: [{ byteStride: 12 }],
  });
  const { position, normal, _height: height } = mesh!.geometry.attributes as unknown as Record<string, InterleavedBufferAttribute>;
  for (const a of [position!, normal!, height!]) expect(a).toBeInstanceOf(InterleavedBufferAttribute);
  expect(points(position!)).toEqual(["0 1 2", "100 101 102", "200 201 202"]);
  expect(points(normal!)).toEqual(["0 -1 -2", "10 9 8", "20 19 18"]);
  expect(points(height!)).toEqual(["1", "101", "201"]);
  expect(height!.data).toBe(position!.data);
  expect([position!.data.stride, normal!.data.stride, position!.offset, normal!.offset, height!.offset]).toEqual([6, 12, 0, 8, 1]);
});

test("only some points are told, and take the place of others", async () => {
  const sparse = { count: 2, indices: { bufferView: 1, componentType: UNSIGNED_BYTE, byteOffset: 1 }, values: { bufferView: 2 } };
  const [mesh] = await read({
    primitives: [{ attributes: { POSITION: 0, NORMAL: 1, _ALONE: 2 } }],
    accessors: [vec3(3, 0), vec3(3, 0, { sparse }), vec3(3, undefined, { sparse })],
    parts: [Float32Array.of(1, 2, 3, 4, 5, 6, 7, 8, 9), Uint8Array.of(9, 0, 2), Float32Array.of(-1, -2, -3, -4, -5, -6)],
  });
  const { position, normal, _alone: alone } = mesh!.geometry.attributes;
  expect([...position!.array]).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9]);
  expect([...normal!.array]).toEqual([-1, -2, -3, 4, 5, 6, -4, -5, -6]);
  expect([...alone!.array]).toEqual([-1, -2, -3, 0, 0, 0, -4, -5, -6]);
});

test("what draws a primitive, by the number of its mode", async () => {
  const modes = [undefined, 0, 1, 2, 3, 4, 5, 6];
  const drawn = await read({ primitives: modes.map((mode) => ({ attributes: { POSITION: 0 }, mode })) });
  expect(drawn.map((o) => o.constructor)).toEqual([Mesh, Points, LineSegments, LineLoop, Line, Mesh, Mesh, Mesh]);
});

test("strips and fans become triangles that all go round the same way", async () => {
  const attributes = { POSITION: 0 };
  const primitives = [{ mode: 5 }, { mode: 6 }, { mode: 5, indices: 1 }, { mode: 6, indices: 1 }, { indices: 1 }, {}].map((p) => ({ attributes, ...p }));
  const accessors = [vec3(5), { type: "SCALAR", componentType: UNSIGNED_SHORT, count: 5, bufferView: 0 }];
  const drawn = await read({ primitives, accessors, parts: [Uint16Array.of(9, 8, 7, 6, 5)] });
  expect(drawn.map(({ geometry: { index } }) => index && [...index.array])).toEqual([
    [0, 1, 2, 3, 2, 1, 2, 3, 4],
    [0, 1, 2, 0, 2, 3, 0, 3, 4],
    [9, 8, 7, 6, 7, 8, 7, 6, 5],
    [9, 8, 7, 9, 7, 6, 9, 6, 5],
    [9, 8, 7, 6, 5],
    null,
  ]);
});

test("how far a shape reaches is taken from the file", async () => {
  const packed = { type: "VEC3", componentType: SHORT, normalized: true, count: 3, min: [-32767, 0, 0], max: [32767, 32767, 0] };
  const drawn = await read({
    primitives: [0, 1, 2].map((POSITION) => ({ attributes: { POSITION } })),
    accessors: [vec3(3, undefined, { min: [-1, 0, 2], max: [3, 4, 2] }), packed, vec3(3)],
  });
  const [plain, unit, silent] = drawn.map((o) => o.geometry);
  const reach = (box: Box3 | null) => box && [...box.min.toArray(), ...box.max.toArray()];
  expect(reach(plain!.boundingBox)).toEqual([-1, 0, 2, 3, 4, 2]);
  expect([plain!.boundingSphere!.center.toArray(), plain!.boundingSphere!.radius]).toEqual([[1, 2, 2], Math.hypot(4, 4) / 2]);
  expect(reach(unit!.boundingBox)).toEqual([-1, 0, 0, 1, 1, 0]);
  expect([silent!.boundingBox, silent!.boundingSphere]).toEqual([null, null]);
});

test("shapes of the same numbers are one", async () => {
  const primitives = [
    { attributes: { POSITION: 0, NORMAL: 1 }, extras: { cut: "round" } },
    { attributes: { NORMAL: 1, POSITION: 0 } },
    { attributes: { POSITION: 0, NORMAL: 1 }, mode: 1 },
    { attributes: { POSITION: 0 } },
  ];
  const [a, b, c, d] = (await read({ primitives, accessors: [vec3(3), vec3(3)] })).map((o) => o.geometry);
  expect(b).toBe(a!);
  expect(new Set([a, c, d]).size).toBe(3);
  expect(d!.attributes.position).toBe(a!.attributes.position!);
  expect(a!.userData).toEqual({ cut: "round" });
});

const unbase = (text: string) => Uint8Array.from(atob(text), (letter) => letter.charCodeAt(0));
/** Packed by meshoptimizer 1.3: four corners with a gap behind each, their directions, two triangles, and a line around them. */
const CORNERS = unbase("oAESAAAAATMAAAD+/QEEAAAAAQwAAAD+AQIAAAABAwAAAP8AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA");
const NORMALS = unbase("oAE8AAAA/v0BDwAAAP3+AQMAAAAEAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAH8A");
const TRIANGLES = unbase("4fAAAHaHVmd4qYZliWiYAWkAAA==");
const LINE = unbase("0QAEBAQKAAAAAA==");
const packed = (extension: string) => {
  const view = (buffer: number, { byteLength }: Part, count: number, byteStride: number, mode: string, filter?: string) => ({
    byteLength: count * byteStride,
    byteStride: mode === "ATTRIBUTES" ? byteStride : undefined,
    extensions: { [extension]: { buffer, byteLength, byteStride, count, mode, filter } },
  });
  return {
    primitives: [
      { attributes: { POSITION: 0, NORMAL: 1 }, indices: 2 },
      { attributes: { POSITION: 0 }, indices: 3, mode: 3 },
    ],
    accessors: [
      { type: "VEC3", componentType: SHORT, normalized: true, count: 4, bufferView: 0 },
      { type: "VEC3", componentType: BYTE, normalized: true, count: 4, bufferView: 1 },
      { type: "SCALAR", componentType: UNSIGNED_SHORT, count: 6, bufferView: 2 },
      { type: "SCALAR", componentType: UNSIGNED_SHORT, count: 5, bufferView: 3 },
    ],
    parts: [CORNERS, NORMALS, TRIANGLES, LINE],
    views: [
      view(0, CORNERS, 4, 8, "ATTRIBUTES"),
      view(1, NORMALS, 4, 4, "ATTRIBUTES", "OCTAHEDRAL"),
      view(2, TRIANGLES, 6, 2, "TRIANGLES"),
      view(3, LINE, 5, 2, "INDICES"),
    ],
  };
};
test.each(["EXT_meshopt_compression", "KHR_meshopt_compression"])("a file that is packed with %s", async (extension) => {
  const [mesh, line] = await read(packed(extension));
  const { position, normal } = mesh!.geometry.attributes;
  expect(points(position!)).toEqual(["0 0 0", "1 0 0", "1 1 0", "0 1 -1"]);
  const third = -73 / 127;
  expect(points(normal!)).toEqual(["0 0 1", "1 0 0", "0 -1 0", `${third} ${third} ${third}`]);
  expect(mesh!.geometry.index!.array).toEqual(Uint16Array.of(0, 1, 2, 0, 2, 3));
  expect(line!.geometry.index!.array).toEqual(Uint16Array.of(0, 1, 2, 3, 0));
});

test("another decoder may do the unpacking", async () => {
  const decodeGltfBuffer = mock(MeshoptDecoder.decodeGltfBuffer);
  const loader = new GLTFLoader();
  expect(loader.setMeshoptDecoder({ ...MeshoptDecoder, decodeGltfBuffer })).toBe(loader);
  await read({ ...packed("EXT_meshopt_compression"), loader });
  const calls = decodeGltfBuffer.mock.calls.map(([target, count, size, source, mode, filter]) => [target.length, count, size, source.length, mode, filter]);
  expect(calls).toContainEqual([16, 4, 4, NORMALS.length, "ATTRIBUTES", "OCTAHEDRAL"]);
  expect(calls).toContainEqual([12, 6, 2, TRIANGLES.length, "TRIANGLES", undefined]);
  await read({ ...packed("EXT_meshopt_compression"), loader: loader.setMeshoptDecoder(null) });
  expect(calls.length).toBe(4);
  expect(decodeGltfBuffer).toHaveBeenCalledTimes(4);
});

test("numbers that are not there are an error", async () => {
  const primitives = [{ attributes: { POSITION: 2 } }];
  await expect(read({ primitives })).rejects.toThrow("this glTF file names accessor 2, but has none.");
  await expect(read({ primitives, accessors: [vec3(3), vec3(3), vec3(3, 5)] })).rejects.toThrow("this glTF file names bufferView 5, but has none.");
});

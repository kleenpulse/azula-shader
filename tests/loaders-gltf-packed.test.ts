/** Meshes that are packed with Draco, and what the glTF loader asks of whoever unpacks them. The results are those of three.js r188. */
import { expect, mock, test } from "bun:test";
import { LinearSRGBColorSpace } from "../core/constants.ts";
import { InterleavedBufferAttribute, type BufferAttribute } from "../core/geometry/attribute.ts";
import { GLTFLoader, type DracoReader } from "../core/loaders/gltf.ts";
import type { Mesh } from "../core/objects/mesh.ts";

type Numbers = { array: number[]; itemSize: number; stride?: number };
/** Our own way to pack a mesh: as text, with a number for each attribute as Draco has one. */
interface Packed {
  index: number[] | null;
  numbers: Record<number, Numbers>;
}
const KINDS = { Int8Array, Uint8Array, Uint16Array, Float32Array };

/** Unpacks what is packed like that, a moment later and with the bytes gone, as a worker would do it. */
function createReader() {
  const decodeDracoFile = mock<NonNullable<DracoReader["decodeDracoFile"]>>((file, onLoad, ids, arrays, _colorSpace, onError) => {
    const gone = structuredClone(file, { transfer: [file] });
    queueMicrotask(() => {
      const text = new TextDecoder().decode(gone).trim();
      if (text === "broken") return onError({ type: "error", id: 1, error: "These are no triangles." });
      const { index, numbers } = JSON.parse(text) as Packed;
      const attributes = Object.entries(ids).map(([name, id]) => {
        const { array, itemSize, stride } = numbers[id]!;
        return [name, { array: new KINDS[arrays[name] as keyof typeof KINDS](array), itemSize, ...(stride && { data: { stride }, offset: 0 }) }];
      });
      onLoad({ index: index && { array: new Uint32Array(index) }, attributes: Object.fromEntries(attributes) });
    });
  });
  return { preload: mock(() => {}), decodeDracoFile };
}

interface File {
  packed: (Packed | string)[];
  primitives: object[];
  accessors?: object[];
  more?: object;
}
const DRACO = "KHR_draco_mesh_compression";
/** An accessor whose numbers are only there in the packed mesh. */
const inside = (type: string, componentType: number, count = 3, more?: object) => ({ type, componentType, count, ...more });
const write = ({ packed, primitives, accessors = [inside("VEC3", 5126), inside("VEC3", 5126)], more }: File) => {
  const parts = packed.map((mesh) => (typeof mesh === "string" ? mesh : JSON.stringify(mesh)));
  return JSON.stringify({
    asset: { version: "2.0" },
    extensionsUsed: [DRACO],
    scenes: [{ nodes: [0] }],
    nodes: [{ mesh: 0 }],
    meshes: [{ primitives }],
    accessors,
    bufferViews: parts.map((part, buffer) => ({ buffer, byteLength: part.length })),
    buffers: parts.map((part) => ({ byteLength: part.length, uri: `data:application/octet-stream;base64,${btoa(part)}` })),
    ...more,
  });
};
async function read(file: File, reader: DracoReader | null): Promise<Mesh[]> {
  const { scene } = await new GLTFLoader().setDRACOLoader(reader).parseAsync(write(file), "");
  const [whole] = scene.children as [Mesh];
  return whole.children.length ? (whole.children as Mesh[]) : [whole];
}
/** What the file says about a packed mesh: where it is, and which number in it is which attribute. */
const at = (bufferView: number, attributes: Record<string, number>) => ({ extensions: { [DRACO]: { bufferView, attributes } } });
const triangle: Packed = {
  index: [2, 1, 0],
  numbers: { 0: { array: [0, 0, 0, 1, 0, 0, 0, 1, 0], itemSize: 3 }, 4: { array: [0, 0, 1, 0, 0, 1, 0, 0, 1], itemSize: 3 } },
};
const values = (a: BufferAttribute | InterleavedBufferAttribute) =>
  Array.from({ length: a.count }, (_, i) => Array.from({ length: a.itemSize }, (_, c) => a.getComponent(i, c)));

test("a packed mesh is unpacked by whoever the loader has been given for it", async () => {
  const reader = createReader();
  const numbers = {
    ...triangle.numbers,
    7: { array: [255, 0, 0, 0, 255, 0, 0, 0, 255], itemSize: 3 },
    9: { array: [1, 0, 0, 0, 2, 0, 0, 0, 3, 0, 0, 0], itemSize: 4 },
    12: { array: [1, 2, 3], itemSize: 1 },
  };
  const accessors = [
    inside("VEC3", 5126, 3, { min: [0, 0, 0], max: [1, 1, 0] }),
    inside("VEC3", 5126),
    inside("VEC3", 5121, 3, { normalized: true }),
    inside("VEC4", 5123),
    inside("SCALAR", 5126),
    inside("VEC2", 5126),
  ];
  const attributes = { POSITION: 0, NORMAL: 1, COLOR_0: 2, JOINTS_0: 3, JOINTS_1: 3, _WIND: 4, TEXCOORD_0: 5 };
  const names = { POSITION: 0, NORMAL: 4, COLOR_0: 7, JOINTS_0: 9, JOINTS_1: 9, _WIND: 12 };
  const file: File = { packed: [{ index: [2, 1, 0], numbers }], primitives: [{ attributes, indices: 4, ...at(0, names) }], accessors };
  const [{ geometry }] = (await read(file, reader)) as [Mesh];

  expect(reader.preload).toHaveBeenCalledTimes(1);
  expect(reader.decodeDracoFile).toHaveBeenCalledTimes(1);
  const [, , ids, arrays, colorSpace] = reader.decodeDracoFile.mock.lastCall!;
  expect(ids).toEqual({ position: 0, normal: 4, color: 7, skinIndex: 9, _wind: 12 });
  expect(arrays).toEqual({ position: "Float32Array", normal: "Float32Array", color: "Uint8Array", skinIndex: "Uint16Array", _wind: "Float32Array" });
  expect(colorSpace).toBe(LinearSRGBColorSpace);

  expect(geometry.index!.array).toEqual(new Uint32Array([2, 1, 0]));
  const { position, color, skinIndex, _wind: wind, uv } = geometry.attributes as Record<string, BufferAttribute>;
  expect(values(position!)).toEqual([[0, 0, 0], [1, 0, 0], [0, 1, 0]]); // prettier-ignore
  // Whether whole numbers stand for parts of one, only the file knows.
  expect([color!.normalized, values(color!)]).toEqual([true, [[1, 0, 0], [0, 1, 0], [0, 0, 1]]]); // prettier-ignore
  expect([skinIndex!.normalized, skinIndex!.array.constructor, wind!.array]).toEqual([false, Uint16Array, new Float32Array([1, 2, 3])]);
  // What is not packed is read as ever.
  expect([uv!.count, uv!.itemSize]).toEqual([3, 2]);
  expect(geometry.boundingBox!.max.toArray()).toEqual([1, 1, 0]);
});

test("numbers with gaps between the points, as Draco leaves them for the graphics card", async () => {
  const numbers = { ...triangle.numbers, 1: { array: [1, 2, 3, 0, 4, 5, 6, 0, 7, 8, 9, 0], itemSize: 3, stride: 4 } };
  const accessors = [inside("VEC3", 5126), inside("VEC3", 5121)];
  const primitives = [{ attributes: { POSITION: 0, COLOR_0: 1 }, ...at(0, { POSITION: 0, COLOR_0: 1 }) }];
  const [{ geometry }] = (await read({ packed: [{ index: null, numbers }], primitives, accessors }, createReader())) as [Mesh];
  expect(geometry.index).toBeNull();
  expect(geometry.attributes.color).toBeInstanceOf(InterleavedBufferAttribute);
  expect(values(geometry.attributes.color!)).toEqual([[1, 2, 3], [4, 5, 6], [7, 8, 9]]); // prettier-ignore
});

test("an unpacked strip is of plain triangles already", async () => {
  const primitives = [4, 5, 6].map((mode) => ({ attributes: { POSITION: 0 }, mode, ...at(0, { POSITION: 0 }) }));
  const found = await read({ packed: [{ ...triangle, index: [0, 1, 2, 2, 1, 0] }], primitives }, createReader());
  expect(found.map(({ geometry }) => [...geometry.index!.array])).toEqual(Array(3).fill([0, 1, 2, 2, 1, 0]));
});

test("what lies in the same bytes is unpacked once if it is the same, and again if it is not", async () => {
  const reader = createReader();
  const all = { attributes: { POSITION: 0, NORMAL: 1 }, ...at(0, { POSITION: 0, NORMAL: 4 }) };
  const primitives = [all, { attributes: { POSITION: 0 }, ...at(0, { POSITION: 0, NORMAL: 4 }) }, { ...all, material: 0 }];
  const [a, b, c] = await read({ packed: [triangle], primitives, more: { materials: [{ name: "red" }] } }, reader);
  expect(reader.decodeDracoFile).toHaveBeenCalledTimes(2);
  expect(c!.geometry).toBe(a!.geometry);
  expect([a!, b!].map(({ geometry }) => Object.keys(geometry.attributes).join())).toEqual(["position,normal", "position"]);
});

test("two packed meshes can have everything in common but their bytes", async () => {
  const other = { ...triangle, index: [0, 1, 2] };
  const primitives = [0, 1].map((view) => ({ attributes: { POSITION: 0 }, ...at(view, { POSITION: 0 }) }));
  const found = await read({ packed: [triangle, other], primitives }, createReader());
  expect(found.map(({ geometry }) => [...geometry.index!.array])).toEqual([[2, 1, 0], [0, 1, 2]]); // prettier-ignore
});

test("the other shapes of a packed mesh lie beside it", async () => {
  const shape = btoa(String.fromCharCode(...new Uint8Array(Float32Array.of(0, 0, 1, 0, 0, 2, 0, 0, 3).buffer)));
  const packed = JSON.stringify(triangle);
  const more = {
    bufferViews: [packed.length, 36].map((byteLength, buffer) => ({ buffer, byteLength })),
    buffers: [btoa(packed), shape].map((text) => ({ byteLength: 1, uri: `data:application/octet-stream;base64,${text}` })),
  };
  const accessors = [inside("VEC3", 5126), inside("VEC3", 5126, 3, { bufferView: 1 })];
  const primitives = [{ attributes: { POSITION: 0 }, targets: [{ POSITION: 1 }], ...at(0, { POSITION: 0 }) }];
  const [mesh] = await read({ packed: [triangle], primitives, accessors, more }, createReader());
  expect(values(mesh!.geometry.morphAttributes.position![0]!)).toEqual([[0, 0, 1], [0, 0, 2], [0, 0, 3]]); // prettier-ignore
  expect(mesh!.morphTargetInfluences).toEqual([0]);
});

test("a file says in one sentence that it needs somebody who can unpack it", async () => {
  const needs = "this glTF file cannot be shown without KHR_draco_mesh_compression: hand the loader a DRACOLoader with setDRACOLoader before you load it.";
  const file: File = { packed: [triangle], primitives: [{ attributes: { POSITION: 0 }, ...at(0, { POSITION: 0 }) }] };
  await expect(read({ ...file, more: { extensionsRequired: [DRACO] } }, null)).rejects.toThrow(needs);
  // Some do not say that they need it, but have nothing beside the packed mesh.
  await expect(read(file, null)).rejects.toThrow(needs);
});

test("a mesh that is there in both ways needs nobody", async () => {
  const plain = Float32Array.of(5, 5, 5, 6, 6, 6, 7, 7, 7);
  const uri = `data:application/octet-stream;base64,${btoa(String.fromCharCode(...new Uint8Array(plain.buffer)))}`;
  const more = { bufferViews: [{ buffer: 0, byteLength: 36 }], buffers: [{ byteLength: 36, uri }] };
  const primitives = [{ attributes: { POSITION: 0 }, ...at(0, { POSITION: 0 }) }];
  const [mesh] = await read({ packed: [], primitives, accessors: [inside("VEC3", 5126, 3, { bufferView: 0 })], more }, null);
  expect(mesh!.geometry.attributes.position!.array).toEqual(plain);
});

test("what goes wrong while a mesh is unpacked is passed on", async () => {
  const file: File = { packed: ["broken"], primitives: [{ attributes: { POSITION: 0 }, ...at(0, { POSITION: 0 }) }] };
  // A worker sends an object with a sentence in it, and no error.
  await expect(read(file, createReader())).rejects.toThrow("a mesh in this glTF file cannot be unpacked. These are no triangles.");
  // Others call back with an error, break the promise that they have given, or do not even get that far.
  const why = new Error("The decoder is not there.");
  const told: DracoReader = { decodeDracoFile: (...[, , , , , onError]) => onError(why) };
  const broken: DracoReader = { decodeDracoFile: () => Promise.reject(why) };
  const thrown: DracoReader = {
    decodeDracoFile: () => {
      throw why;
    },
  };
  for (const reader of [told, broken, thrown]) {
    const message = "a mesh in this glTF file cannot be unpacked. The decoder is not there.";
    await expect(read(file, reader)).rejects.toMatchObject({ message, cause: why });
  }
});

test("a file without packed meshes leaves the decoder alone", async () => {
  const reader = createReader();
  await read({ packed: [], primitives: [{ attributes: { POSITION: 0 } }], more: { extensionsUsed: [] } }, reader);
  expect([reader.preload.mock.calls.length, reader.decodeDracoFile.mock.calls.length]).toEqual([0, 0]);
});

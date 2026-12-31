/** Pictures in KTX2 files, which stay packed on the graphics card, and which picture is taken when there are several. As in three.js r188. */
import { afterAll, beforeAll, beforeEach, expect, mock, spyOn, test } from "bun:test";
import {
  ClampToEdgeWrapping,
  LinearFilter,
  LinearMipmapLinearFilter,
  NearestFilter,
  NoColorSpace,
  RepeatWrapping,
  SRGBColorSpace,
  UnsignedByteType,
} from "../core/constants.ts";
import { RGBA_BPTC_Format } from "../core/formats.ts";
import { GLTFLoader, type KTX2Reader } from "../core/loaders/gltf.ts";
import type { MeshStandardMaterial } from "../core/materials/kinds.ts";
import type { Mesh } from "../core/objects/mesh.ts";
import { CompressedTexture } from "../core/textures/compressed.ts";
import type { MipLevel, Texture } from "../core/textures/texture.ts";

/** A packed picture in two sizes. All that is in it is what it has been made of: some bytes, or an address. */
function unpacked(of: string): CompressedTexture {
  const sizes = [8, 4].map((size) => ({ data: new TextEncoder().encode(of), width: size, height: size }));
  return Object.assign(new CompressedTexture(sizes, 8, 8, RGBA_BPTC_Format, UnsignedByteType), { name: "its own", colorSpace: SRGBColorSpace });
}
const originOf = (texture: Texture | null) => new TextDecoder().decode((texture!.mipmaps[0] as MipLevel).data!);
/** Reads such files a moment later, unless they are broken. As a worker would do it, it leaves nothing of the bytes that it is given. */
function createReader() {
  const later = (of: string, onLoad: (texture: CompressedTexture) => void, onError: (why: unknown) => void) =>
    queueMicrotask(() => (of.includes("broken") ? onError(new Error("This is no picture.")) : onLoad(unpacked(of))));
  const take = (file: ArrayBuffer) => new TextDecoder().decode(structuredClone(file, { transfer: [file] }));
  return {
    load: mock<KTX2Reader["load"]>((url, onLoad, _onProgress, onError) => later(url, onLoad, onError)),
    parse: mock<NonNullable<KTX2Reader["parse"]>>((file, onLoad, onError) => later(take(file), onLoad, onError)),
  };
}

const [warned, told] = [spyOn(console, "error"), spyOn(console, "info")];
const createImageBitmap = async (blob: Blob) => ({ width: 1, height: 1, of: await blob.text() });
beforeAll(() => {
  Object.assign(globalThis, { createImageBitmap });
  for (const spy of [warned, told]) spy.mockImplementation(() => {});
});
beforeEach(() => {
  for (const spy of [warned, told]) spy.mockClear();
});
afterAll(() => {
  for (const spy of [warned, told]) spy.mockRestore();
  Reflect.deleteProperty(globalThis, "createImageBitmap");
});

const here = (text: string, more?: object) => ({ uri: `data:image/png;base64,${btoa(text)}`, ...more });
interface File {
  materials: object[];
  textures: object[];
  images?: object[];
  /** Texts that lie in the file itself, each a bufferView of its own. */
  parts?: string[];
  more?: object;
}
async function dress(reader: KTX2Reader | null, { materials, textures, images = [], parts = [], more }: File): Promise<MeshStandardMaterial[]> {
  const json = {
    asset: { version: "2.0" },
    extensionsUsed: ["KHR_texture_basisu", "EXT_texture_webp", "EXT_texture_avif", "KHR_texture_transform"],
    scenes: [{ nodes: materials.map((_, i) => i) }],
    nodes: materials.map((_, mesh) => ({ mesh })),
    meshes: materials.map((_, material) => ({ primitives: [{ attributes: { POSITION: 0 }, material }] })),
    accessors: [{ type: "VEC3", componentType: 5126, count: 3 }],
    bufferViews: parts.map((part, buffer) => ({ buffer, byteLength: part.length })),
    buffers: parts.map((part) => ({ byteLength: part.length, ...here(part) })),
    materials,
    textures,
    images,
    ...more,
  };
  const { scene } = await new GLTFLoader().setKTX2Loader(reader).parseAsync(JSON.stringify(json), "models/");
  return scene.children.map((o) => (o as Mesh).material as MeshStandardMaterial);
}
const basis = (source: number, more?: object) => ({ extensions: { KHR_texture_basisu: { source } }, ...more });
const paint = (index: number, more?: object) => ({ pbrMetallicRoughness: { baseColorTexture: { index, ...more } } });

test("a picture in a KTX2 file is a texture of whoever the loader has been given for it", async () => {
  const reader = createReader();
  const file: File = {
    materials: [{ ...paint(0), normalTexture: { index: 0 } }, paint(1)],
    textures: [basis(0, { sampler: 0 }), basis(1, { name: "sign" })],
    images: [{ bufferView: 0, mimeType: "image/ktx2", name: "bark" }, { uri: "sign.ktx2" }],
    parts: ["bytes of bark"],
    more: { samplers: [{ magFilter: 9728, minFilter: 9729, wrapS: 33071 }] },
  };
  const [tree, sign] = await dress(reader, file);
  // Bytes that are here are handed over once, and what lies beside the file is fetched from there.
  expect([tree!.map, tree!.normalMap, sign!.map].map(originOf)).toEqual(["bytes of bark", "bytes of bark", "models/sign.ktx2"]);
  expect([reader.parse.mock.calls.length, reader.load.mock.calls.length]).toEqual([1, 1]);

  const map = tree!.map as CompressedTexture;
  expect(map).toBeInstanceOf(CompressedTexture);
  expect(map).toMatchObject({
    name: "bark",
    format: RGBA_BPTC_Format,
    flipY: false,
    generateMipmaps: false,
    wrapS: ClampToEdgeWrapping,
    wrapT: RepeatWrapping,
  });
  expect([map.magFilter, map.minFilter, map.mipmaps.length]).toEqual([NearestFilter, LinearFilter, 2]);
  expect(map.userData).toEqual({ mimeType: "image/ktx2" });
  expect(sign!.map).toMatchObject({ name: "sign", minFilter: LinearMipmapLinearFilter, magFilter: LinearFilter, generateMipmaps: false });
  expect(sign!.map!.userData).toEqual({ mimeType: "image/ktx2" });
  // A texture is read as colours or as numbers by what it is for, whatever its file says of itself. The picture is the same.
  expect([map.colorSpace, tree!.normalMap!.colorSpace]).toEqual([SRGBColorSpace, NoColorSpace]);
  expect(tree!.normalMap!.source).toBe(map.source);
});

test("a packed picture is moved, turned and scaled like any other", async () => {
  const transform = { KHR_texture_transform: { offset: [0.1, 0.2], scale: [2, 3], rotation: 0.5, texCoord: 1 } };
  const materials = [paint(0), paint(0, { extensions: transform })];
  const reader = createReader();
  const [plain, moved] = await dress(reader, { materials, textures: [basis(0)], images: [{ uri: "a.ktx2" }] });
  expect(moved!.map).toBeInstanceOf(CompressedTexture);
  expect(moved!.map).toMatchObject({ channel: 1, rotation: 0.5, matrixAutoUpdate: false, flipY: false, generateMipmaps: false });
  expect([moved!.map!.offset.toArray(), moved!.map!.repeat.toArray(), plain!.map!.repeat.toArray()]).toEqual([[0.1, 0.2], [2, 3], [1, 1]]); // prettier-ignore
  expect(moved!.map!.source).toBe(plain!.map!.source);
  expect(reader.load).toHaveBeenCalledTimes(1);
});

test("two pictures can lie in the same bytes", async () => {
  const images = [1, 2].map((n) => ({ bufferView: 0, mimeType: "image/ktx2", name: `picture ${n}` }));
  const textures = [basis(0, { sampler: 0 }), basis(1, { sampler: 1 })];
  const [a, b] = await dress(createReader(), { materials: [paint(0), paint(1)], textures, images, parts: ["bytes"], more: { samplers: [{}, {}] } });
  expect([a, b].map((m) => [m!.map!.name, originOf(m!.map)])).toEqual([["picture 1", "bytes"], ["picture 2", "bytes"]]); // prettier-ignore
});

test("who reads only addresses gets one for as long as it takes", async () => {
  let address = "";
  let found = "";
  const load: KTX2Reader["load"] = async (url, onLoad) => {
    address = url;
    found = await (await fetch(url)).text();
    onLoad(unpacked(found));
  };
  const [m] = await dress({ load }, { materials: [paint(0)], textures: [basis(0)], images: [{ bufferView: 0, mimeType: "image/ktx2" }], parts: ["bytes"] });
  expect([found, address.slice(0, 5), originOf(m!.map)]).toEqual(["bytes", "blob:", "bytes"]);
  await expect(fetch(address)).rejects.toThrow();
});

test("a picture that another engine has unpacked becomes one of ours", async () => {
  const { image, mipmaps, format, type } = unpacked("");
  const load: KTX2Reader["load"] = (_url, onLoad) => onLoad({ image, mipmaps, format, type });
  const [m] = await dress({ load }, { materials: [paint(0)], textures: [basis(0, { name: "bark" })], images: [{ uri: "a.ktx2" }] });
  expect(m!.map).toBeInstanceOf(CompressedTexture);
  expect(m!.map).toMatchObject({ name: "bark", image: { width: 8, height: 8 }, format: RGBA_BPTC_Format, type: UnsignedByteType, colorSpace: SRGBColorSpace });
  expect(m!.map!.mipmaps).toEqual(mipmaps);
});

test("the best of several pictures is taken: a packed one if somebody can read it, then .webp, then .avif", async () => {
  const images = [here("png"), here("webp"), here("avif"), { uri: "a.ktx2" }];
  const [webp, avif, ktx2] = [{ EXT_texture_webp: { source: 1 } }, { EXT_texture_avif: { source: 2 } }, { KHR_texture_basisu: { source: 3 } }];
  const kinds = [{ ...avif, ...webp, ...ktx2 }, { ...avif, ...webp }, avif, ktx2, {}];
  const file: File = { materials: kinds.map((_, i) => paint(i)), textures: kinds.map((extensions) => ({ source: 0, extensions })), images };
  const names = (found: MeshStandardMaterial[]) => found.map(({ map }) => ("isCompressedTexture" in map! ? "packed" : (map!.image as { of: string }).of));
  expect(names(await dress(createReader(), file))).toEqual(["packed", "webp", "avif", "packed", "png"]);
  expect(names(await dress(null, file))).toEqual(["webp", "webp", "avif", "png", "png"]);
  expect(told).not.toHaveBeenCalled();
});

test("without anybody who reads packed pictures", async () => {
  const file: File = { materials: [paint(0)], textures: [basis(0)], images: [{ uri: "a.ktx2" }] };
  const [m] = await dress(null, file);
  expect(m!.map).toBeNull();
  expect(told.mock.calls).toEqual([["Azula.shader: not everything in a glTF file is read. Left out: KHR_texture_basisu."]]);
  const needs = "this glTF file cannot be shown without KHR_texture_basisu: hand the loader a KTX2Loader with setKTX2Loader before you load it.";
  await expect(dress(null, { ...file, more: { extensionsRequired: ["KHR_texture_basisu"] } })).rejects.toThrow(needs);
});

test("a thing is shown without a packed picture that cannot be read", async () => {
  // Not everybody calls back when something went wrong. Some only break the promise that they have given.
  const silent: KTX2Reader = { load: () => Promise.reject(new Error("This is no picture.")) };
  for (const reader of [createReader(), silent]) {
    const [m] = await dress(reader, { materials: [paint(0)], textures: [basis(0)], images: [{ uri: "broken.ktx2" }] });
    expect(m!.map).toBeNull();
    const [what, why] = warned.mock.lastCall!;
    expect([what, (why as Error).message]).toEqual(["Azula.shader: a glTF file is shown without its picture broken.ktx2.", "This is no picture."]);
  }
  expect(warned).toHaveBeenCalledTimes(2);
});

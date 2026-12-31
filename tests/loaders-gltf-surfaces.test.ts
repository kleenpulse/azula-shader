/** The materials and textures of a glTF file. The classes and settings are those of three.js r188. */
import { afterAll, beforeAll, beforeEach, expect, mock, spyOn, test, type Mock } from "bun:test";
import {
  ClampToEdgeWrapping,
  DoubleSide,
  FrontSide,
  LinearFilter,
  LinearMipmapLinearFilter,
  LinearMipmapNearestFilter,
  MirroredRepeatWrapping,
  NearestFilter,
  NearestMipmapLinearFilter,
  NearestMipmapNearestFilter,
  NoColorSpace,
  RepeatWrapping,
  SRGBColorSpace,
} from "../core/constants.ts";
import { GLTFLoader } from "../core/loaders/gltf.ts";
import { LineBasicMaterial, MeshBasicMaterial, MeshPhysicalMaterial, MeshStandardMaterial, PointsMaterial } from "../core/materials/kinds.ts";
import { Vector2 } from "../core/math/vector2.ts";
import type { Mesh } from "../core/objects/mesh.ts";
import type { Texture } from "../core/textures/texture.ts";

/** Files by their address. Any other picture holds nothing but its address, and what is called "none" is not there. */
const files: Record<string, string> = {};
/** An unpacked picture that remembers what was in its file. */
const createImageBitmap = mock(async (blob: Blob, _options: ImageBitmapOptions) => ({ width: 1, height: 1, of: await blob.text() }));
let asked: Mock<typeof fetch>;
let warned: Mock<typeof console.error>;
let told: Mock<typeof console.info>;
beforeAll(() => {
  Object.assign(globalThis, { createImageBitmap });
  const real = fetch;
  asked = spyOn(globalThis, "fetch").mockImplementation(async (from) => {
    const address = String(from);
    if (address.startsWith("data:")) return real(address);
    return new Response(files[address] ?? address, { status: address.includes("none") ? 404 : 200, headers: { "Content-Type": "image/png" } });
  });
  warned = spyOn(console, "error").mockImplementation(() => {});
  told = spyOn(console, "info").mockImplementation(() => {});
});
beforeEach(() => {
  for (const spy of [asked, warned, told, createImageBitmap]) spy.mockClear();
});
afterAll(() => {
  for (const spy of [asked, warned, told]) spy.mockRestore();
  Reflect.deleteProperty(globalThis, "createImageBitmap");
});

const POINTS = { type: "VEC4", componentType: 5126, count: 3 };
const USED = ["unlit", "emissive_strength", "ior", "specular", "clearcoat", "transmission"].map((name) => `KHR_materials_${name}`);
const file = (materials: object[], primitives: object[] = materials.map((_, material) => ({ material })), more?: object) => ({
  asset: { version: "2.0" },
  extensionsUsed: [...USED, "KHR_texture_transform", "EXT_texture_webp"],
  scenes: [{ nodes: [0] }],
  nodes: [{ mesh: 0 }],
  meshes: [{ primitives: primitives.map((p) => ({ attributes: { POSITION: 0, NORMAL: 0 }, ...p })) }],
  accessors: [POINTS],
  materials,
  ...more,
});
/** The materials of such a file, one for each primitive. The tests know their class, so it is not asked for. */
async function dress(...parts: Parameters<typeof file>): Promise<MeshPhysicalMaterial[]> {
  const { scene } = await new GLTFLoader().parseAsync(JSON.stringify(file(...parts)), "");
  const [whole] = scene.children;
  return (whole!.children.length ? whole!.children : [whole!]).map((o) => (o as Mesh).material as MeshPhysicalMaterial);
}

test("without a material, a thing is of plain white metal", async () => {
  const [plain] = await dress([], [{}]);
  expect(plain!.constructor).toBe(MeshStandardMaterial);
  expect(plain).toMatchObject({ name: "", metalness: 1, roughness: 1, opacity: 1, side: FrontSide, transparent: false, depthWrite: true, alphaTest: 0 });
  expect(plain).toMatchObject({ map: null, metalnessMap: null, normalMap: null, aoMap: null, emissiveMap: null, vertexColors: false, flatShading: false });
  expect([plain!.color.toArray(), plain!.emissive.toArray()]).toEqual([[1, 1, 1], [0, 0, 0]]); // prettier-ignore
});

test("what a material says of itself", async () => {
  const mark = { EXT_mark: { by: "me" } };
  const [full, clear, cut] = await dress([
    {
      name: "blue glaze",
      pbrMetallicRoughness: { baseColorFactor: [0.1, 0.2, 0.3, 0.4], metallicFactor: 0.5, roughnessFactor: 0.6 },
      emissiveFactor: [1, 0.5, 0],
      doubleSided: true,
      extras: { shop: 7 },
      extensions: { KHR_materials_emissive_strength: { emissiveStrength: 4 }, ...mark },
    },
    { alphaMode: "BLEND", alphaCutoff: 0.3 },
    { alphaMode: "MASK" },
  ]);
  expect(full).toMatchObject({ name: "blue glaze", metalness: 0.5, roughness: 0.6, opacity: 0.4, side: DoubleSide, transparent: false, emissiveIntensity: 4 });
  expect([...full!.color.toArray(), ...full!.emissive.toArray()]).toEqual([0.1, 0.2, 0.3, 1, 0.5, 0]);
  expect(full!.userData).toEqual({ shop: 7, gltfExtensions: mark });
  expect(clear).toMatchObject({ transparent: true, depthWrite: false, alphaTest: 0 });
  expect(cut).toMatchObject({ transparent: false, depthWrite: true, alphaTest: 0.5 });
  expect((await dress([{ alphaMode: "MASK", alphaCutoff: 0.25 }]))[0]!.alphaTest).toBe(0.25);
});

test("which class a material is of", async () => {
  const pbrMetallicRoughness = { baseColorFactor: [0.1, 0.2, 0.3, 1], roughnessFactor: 0.4 };
  const [unlit, coat, glass, mirror, wax] = await dress([
    { pbrMetallicRoughness, emissiveFactor: [1, 1, 1], extensions: { KHR_materials_unlit: {} } },
    { pbrMetallicRoughness, extensions: { KHR_materials_clearcoat: { clearcoatFactor: 0.8, clearcoatRoughnessFactor: 0.2 } } },
    { extensions: { KHR_materials_ior: { ior: 1.7 }, KHR_materials_transmission: { transmissionFactor: 0.9 } } },
    { extensions: { KHR_materials_ior: { ior: 0 }, KHR_materials_specular: { specularFactor: 0.6, specularColorFactor: [0.1, 0.2, 0.3] } } },
    { extensions: { KHR_materials_subsurface: { subsurfaceFactor: 0.5 } } },
  ]);
  expect(unlit!.constructor).toBe(MeshBasicMaterial);
  expect(unlit!.color.toArray()).toEqual([0.1, 0.2, 0.3]);
  expect(coat).toBeInstanceOf(MeshPhysicalMaterial);
  expect(coat).toMatchObject({ clearcoat: 0.8, clearcoatRoughness: 0.2, roughness: 0.4, ior: 1.5, specularIntensity: 1, transmission: 0 });
  expect(glass).toBeInstanceOf(MeshPhysicalMaterial);
  expect(glass).toMatchObject({ ior: 1.7, transmission: 0.9 });
  expect(mirror).toMatchObject({ ior: 1000, specularIntensity: 0.6 });
  expect(mirror!.specularColor.toArray()).toEqual([0.1, 0.2, 0.3]);
  // What nobody here knows is kept for whoever does.
  expect(wax!.constructor).toBe(MeshStandardMaterial);
  expect(wax!.userData).toEqual({ gltfExtensions: { KHR_materials_subsurface: { subsurfaceFactor: 0.5 } } });
});

test("points and lines take the colour and the picture of their material", async () => {
  const material = { name: "ink", pbrMetallicRoughness: { baseColorFactor: [0.1, 0.2, 0.3, 0.5], baseColorTexture: { index: 0 } }, alphaMode: "BLEND" };
  const primitives = [0, 1, 2, 3].map((mode) => ({ material: 0, mode }));
  const found = await dress([material], primitives, { textures: [{ source: 0 }], images: [{ uri: "ink.png" }] });
  expect(found.map((m) => m.constructor)).toEqual([PointsMaterial, LineBasicMaterial, LineBasicMaterial, LineBasicMaterial]);
  expect(found[0]).toMatchObject({ sizeAttenuation: false });
  for (const m of found) {
    expect(m).toMatchObject({ name: "ink", opacity: 0.5, transparent: true });
    expect([m.color.toArray(), m.map!.name]).toEqual([[0.1, 0.2, 0.3], "ink.png"]);
  }
  expect(new Set(found.slice(1)).size).toBe(1);
});

test("a material fits what the thing brings along, and is shared by all that bring the same", async () => {
  const [full, tangents, colours, flat, again] = await dress(
    [{ normalTexture: { index: 0, scale: 0.5 } }],
    [
      {},
      { attributes: { POSITION: 0, NORMAL: 0, TANGENT: 0 } },
      { attributes: { POSITION: 0, NORMAL: 0, COLOR_0: 0 } },
      { attributes: { POSITION: 0 } },
      { attributes: { POSITION: 0, NORMAL: 0, TEXCOORD_0: 0 }, mode: 5 },
    ].map((p) => ({ material: 0, ...p })),
    { textures: [{ source: 0 }], images: [{ uri: "bumps.png" }] },
  );
  const kind = (m?: MeshPhysicalMaterial) => [m!.normalScale.x, m!.normalScale.y, m!.vertexColors, m!.flatShading];
  expect([full, tangents, colours, flat].map(kind)).toEqual([
    [0.5, -0.5, false, false],
    [0.5, 0.5, false, false],
    [0.5, -0.5, true, false],
    [0.5, -0.5, false, true],
  ]);
  expect(again).toBe(full!);
  expect(new Set([full, tangents, colours, flat]).size).toBe(4);
  expect(new Set([full, tangents, colours, flat].map((m) => m!.normalMap)).size).toBe(1);
});

const all = { index: 0 };
/** The colour picture of a material that names it like this. */
const wrap = async (more: object, map: object = all) =>
  (await dress([{ pbrMetallicRoughness: { baseColorTexture: map } }], undefined, more))[0]!.map as Texture;

test("each picture goes where it belongs", async () => {
  const names = ["colour", "metal", "bumps", "corners", "glow"];
  const [m] = await dress(
    [
      {
        pbrMetallicRoughness: { baseColorTexture: { index: 0 }, metallicRoughnessTexture: { index: 1 } },
        normalTexture: { index: 2 },
        occlusionTexture: { index: 3, strength: 0.7 },
        emissiveTexture: { index: 4 },
      },
    ],
    undefined,
    { textures: names.map((_, source) => ({ source })), images: names.map((name) => ({ uri: `${name}.png` })) },
  );
  const maps = [m!.map!, m!.metalnessMap!, m!.normalMap!, m!.aoMap!, m!.emissiveMap!];
  expect(maps.map((t) => t.image.of)).toEqual(names.map((name) => `${name}.png`));
  expect(maps.map((t) => t.colorSpace)).toEqual([SRGBColorSpace, NoColorSpace, NoColorSpace, NoColorSpace, SRGBColorSpace]);
  expect([m!.roughnessMap, m!.aoMapIntensity]).toEqual([m!.metalnessMap, 0.7]);
  for (const t of maps) {
    expect(t).toMatchObject({ flipY: false, generateMipmaps: true, wrapS: RepeatWrapping, wrapT: RepeatWrapping, version: 1, channel: 0 });
    expect(t).toMatchObject({ magFilter: LinearFilter, minFilter: LinearMipmapLinearFilter, userData: { mimeType: "image/png" } });
  }
  for (const [, options] of createImageBitmap.mock.calls) expect(options).toEqual({ premultiplyAlpha: "none", colorSpaceConversion: "none" });
});

const samplers: [sampler: object, meant: object][] = [
  [{}, { wrapS: RepeatWrapping, wrapT: RepeatWrapping, magFilter: LinearFilter, minFilter: LinearMipmapLinearFilter, generateMipmaps: true }],
  [
    { wrapS: 33071, wrapT: 33648 },
    { wrapS: ClampToEdgeWrapping, wrapT: MirroredRepeatWrapping },
  ],
  [
    { wrapS: 10497, magFilter: 9729 },
    { wrapS: RepeatWrapping, magFilter: LinearFilter },
  ],
  [
    { magFilter: 9728, minFilter: 9728 },
    { magFilter: NearestFilter, minFilter: NearestFilter, generateMipmaps: false },
  ],
  [{ minFilter: 9729 }, { minFilter: LinearFilter, generateMipmaps: false }],
  [{ minFilter: 9984 }, { minFilter: NearestMipmapNearestFilter, generateMipmaps: true }],
  [{ minFilter: 9985 }, { minFilter: LinearMipmapNearestFilter, generateMipmaps: true }],
  [{ minFilter: 9986 }, { minFilter: NearestMipmapLinearFilter, generateMipmaps: true }],
  [{ minFilter: 9987 }, { minFilter: LinearMipmapLinearFilter, generateMipmaps: true }],
];
test.each(samplers)("a picture that is read with %p", async (sampler, meant) => {
  expect(await wrap({ samplers: [sampler], textures: [{ source: 0, sampler: 0 }], images: [{ uri: "a.png" }] })).toMatchObject(meant);
});

test("where a picture is, and what it is called", async () => {
  const image = async (def: object, texture: object = {}) => {
    const bytes = { bufferViews: [{ buffer: 0, byteOffset: 1, byteLength: 4 }], buffers: [{ byteLength: 6, uri: "data:;base64,IXdvb2Qh" }] };
    const { name, image, userData } = await wrap({ textures: [{ source: 0, ...texture }], images: [def], ...bytes });
    return [name, image.of, userData];
  };
  expect(await image({ uri: "a/wood.png" })).toEqual(["a/wood.png", "a/wood.png", { mimeType: "image/png" }]);
  expect(await image({ uri: "wood.png", name: "oak", extras: { age: 80 } })).toEqual(["oak", "wood.png", { age: 80, mimeType: "image/png" }]);
  expect(await image({ uri: "wood.png", name: "oak" }, { name: "floor" })).toEqual(["floor", "wood.png", { mimeType: "image/png" }]);
  expect(await image({ uri: "data:image/webp;base64,d29vZA==" })).toEqual(["", "wood", { mimeType: "image/webp" }]);
  expect(await image({ bufferView: 0, mimeType: "image/jpeg" })).toEqual(["", "wood", { mimeType: "image/jpeg" }]);
});

test("a picture is fetched once, and made into as few textures as can be", async () => {
  const [a, b] = await dress(
    [
      { pbrMetallicRoughness: { baseColorTexture: { index: 0 } }, emissiveTexture: { index: 1 }, occlusionTexture: { index: 0 } },
      { pbrMetallicRoughness: { baseColorTexture: { index: 2 }, metallicRoughnessTexture: { index: 0 } } },
    ],
    undefined,
    { samplers: [{ wrapS: 33071 }], textures: [{ source: 0 }, { source: 1 }, { source: 0, sampler: 0 }], images: [{ uri: "a.png" }, { uri: "a.png" }] },
  );
  expect(b!.metalnessMap).toBe(a!.aoMap!);
  expect(a!.emissiveMap).toBe(a!.map!);
  // Read as colours and read as numbers, or beyond its edge in another way, a picture is another texture.
  expect(new Set([a!.map, a!.aoMap, b!.map]).size).toBe(3);
  expect([a!.map!.colorSpace, a!.aoMap!.colorSpace, b!.map!.wrapS]).toEqual([SRGBColorSpace, NoColorSpace, ClampToEdgeWrapping]);
  expect(a!.map!.image).toBe(a!.aoMap!.image);
});

test("where there is a .webp, that is the picture, or else a .avif", async () => {
  const images = [{ uri: "a.png" }, { uri: "a.webp" }, { uri: "a.avif" }];
  const [webp, avif] = [{ EXT_texture_webp: { source: 1 } }, { EXT_texture_avif: { source: 2 } }];
  for (const extensions of [webp, avif, { ...avif, ...webp }])
    expect((await wrap({ textures: [{ source: 0, extensions }], images })).image.of).toStartWith("a.");
  expect(asked.mock.calls.map(([address]) => address)).toEqual(["a.webp", "a.avif", "a.webp"]);
});

test("a picture that is moved, turned and scaled", async () => {
  const more = { textures: [{ source: 0 }], images: [{ uri: "a.png" }] };
  const moved = (transform?: object, texCoord?: number) => wrap(more, { index: 0, texCoord, extensions: transform && { KHR_texture_transform: transform } });
  expect(await moved({ offset: [0.1, 0.2], scale: [2, 3] })).toMatchObject({ channel: 0, rotation: 0, offset: { x: 0.1, y: 0.2 }, repeat: { x: 2, y: 3 } });
  expect([(await moved({}, 1)).channel, (await moved(undefined, 2)).channel, (await moved({ texCoord: 3 }, 1)).channel]).toEqual([1, 2, 3]);
  // As KHR_texture_transform has it: first the scale, then the turn, with v running downwards, and then the offset.
  const { rotation, matrix, matrixAutoUpdate } = await moved({ offset: [0.1, 0.2], scale: [2, 3], rotation: 0.5 });
  expect([rotation, matrixAutoUpdate]).toEqual([0.5, false]);
  const [c, s] = [Math.cos(0.5), Math.sin(0.5)];
  expect(new Vector2(0, 0).applyMatrix3(matrix).toArray()).toEqual([0.1, 0.2]);
  expect(new Vector2(1, 0).applyMatrix3(matrix).toArray()).toEqual([2 * c + 0.1, -2 * s + 0.2]);
  expect(new Vector2(0, 1).applyMatrix3(matrix).toArray()).toEqual([3 * s + 0.1, 3 * c + 0.2]);
});

test("a thing is shown without a picture that is not there", async () => {
  const materials = [{ pbrMetallicRoughness: { baseColorTexture: { index: 0 }, roughnessFactor: 0.3 } }, { normalTexture: { index: 1 } }];
  const more = { textures: [{ source: 0 }, { source: 1 }], images: [{ uri: "none.png" }, { uri: "bumps.png" }] };
  const [m, other] = await dress(materials, undefined, more);
  expect([m!.map, m!.roughness, other!.normalMap?.name]).toEqual([null, 0.3, "bumps.png"]);
  expect(warned).toHaveBeenCalledTimes(1);
  const [what, why] = warned.mock.lastCall!;
  expect(what).toBe("Azula.shader: a glTF file is shown without its picture none.png.");
  expect(why).toMatchObject({ message: "none.png cannot be loaded: the server answered 404." });
});

test("pictures of extensions that are not read are named as left out", async () => {
  const clearcoat = { clearcoatFactor: 1, clearcoatGlitterTexture: { index: 0 } };
  const more = { textures: [{ source: 0 }], images: [{ uri: "a.png" }] };
  const [m] = await dress([{ extensions: { KHR_materials_clearcoat: clearcoat } }], undefined, more);
  expect(m!.clearcoat).toBe(1);
  expect(told.mock.calls).toEqual([["Azula.shader: not everything in a glTF file is read. Left out: clearcoatGlitterTexture."]]);
  expect(asked).not.toHaveBeenCalled();
});

test("files that a file names are looked for beside it", async () => {
  const materials = [{ pbrMetallicRoughness: { baseColorTexture: { index: 0 } } }];
  const more = { textures: [{ source: 0 }], images: [{ uri: "../wood.png" }] };
  files["models/room/table.gltf"] = JSON.stringify({
    ...file(materials, undefined, more),
    accessors: [{ ...POINTS, bufferView: 0 }],
    bufferViews: [{ buffer: 0, byteLength: 48 }],
    buffers: [{ byteLength: 48, uri: "table.bin" }],
  });
  files["models/room/table.bin"] = "\0".repeat(48);
  const loader = new GLTFLoader().setPath("models/");
  const { scene } = await loader.loadAsync("room/table.gltf");
  expect(scene.children.length).toBe(1);
  expect(asked.mock.calls.map(([address]) => address).sort()).toEqual(["models/room/../wood.png", "models/room/table.bin", "models/room/table.gltf"]);
  await expect(loader.loadAsync("none.gltf")).rejects.toThrow("models/none.gltf cannot be loaded: the server answered 404.");
  files["models/old.gltf"] = '{ "asset": { "version": "1.0" } }';
  await expect(loader.loadAsync("old.gltf")).rejects.toThrow("models/old.gltf: this file is not of version 2 of glTF, and no other is read here.");
});

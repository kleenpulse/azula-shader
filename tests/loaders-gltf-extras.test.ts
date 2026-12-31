/** What the KHR_materials_* extensions of a glTF file say about a surface. The settings are those that three.js r188 makes of them. */
import { afterAll, beforeAll, beforeEach, expect, spyOn, test } from "bun:test";
import { NoColorSpace, SRGBColorSpace } from "../core/constants.ts";
import { GLTFLoader } from "../core/loaders/gltf.ts";
import { MeshPhysicalMaterial } from "../core/materials/kinds.ts";
import type { Mesh } from "../core/objects/mesh.ts";
import { Texture } from "../core/textures/texture.ts";

const told = spyOn(console, "info");
beforeAll(() => {
  Object.assign(globalThis, { createImageBitmap: async (blob: Blob) => ({ width: 1, height: 1, of: await blob.text() }) });
  told.mockImplementation(() => {});
});
beforeEach(() => void told.mockClear());
afterAll(() => {
  told.mockRestore();
  Reflect.deleteProperty(globalThis, "createImageBitmap");
});

const picture = (text: string) => ({ uri: `data:image/png;base64,${btoa(text)}` });
/** The materials of a file with two pictures in it, each on a part of one mesh. A last part without any makes sure that there are several. */
async function dress(materials: object[], attributes: Record<string, number> = { POSITION: 0, NORMAL: 0, TANGENT: 1 }): Promise<MeshPhysicalMaterial[]> {
  const json = {
    asset: { version: "2.0" },
    scenes: [{ nodes: [0] }],
    nodes: [{ mesh: 0 }],
    meshes: [{ primitives: [...materials.map((_, material) => ({ attributes, material })), { attributes }] }],
    accessors: ["VEC3", "VEC4"].map((type) => ({ type, componentType: 5126, count: 3 })),
    materials,
    textures: [{ source: 0 }, { source: 1 }],
    images: [picture("a"), picture("b")],
  };
  const { scene } = await new GLTFLoader().parseAsync(JSON.stringify(json), "");
  return scene.children[0]!.children.slice(0, -1).map((o) => (o as Mesh).material as MeshPhysicalMaterial);
}
/** What of these settings a material has, in plain numbers. A texture is told by its picture and its colour space. */
const settings = (material: MeshPhysicalMaterial, names: string[]) =>
  Object.fromEntries(
    names.map((name) => {
      const value = material[name as keyof MeshPhysicalMaterial] as unknown;
      if (value instanceof Texture) return [name, [(value.image as { of: string }).of, value.colorSpace]];
      return [name, (value as { toArray?(): number[] } | null)?.toArray?.() ?? value];
    }),
  );
const [a, b] = [{ index: 0 }, { index: 1 }];
/** A picture that is read as numbers, and one that is read as colours. */
const [numbers, colours] = [(of: string) => [of, NoColorSpace], (of: string) => [of, SRGBColorSpace]];

/** Each extension: all that it can say, what a material makes of that, and what it is when the extension is there but says nothing. */
const kinds: [name: string, said: object, full: object, empty: object][] = [
  [
    "KHR_materials_anisotropy",
    { anisotropyStrength: 0.6, anisotropyRotation: 1.2, anisotropyTexture: a },
    { anisotropy: 0.6, anisotropyRotation: 1.2, anisotropyMap: numbers("a") },
    { anisotropy: 0, anisotropyRotation: 0, anisotropyMap: null },
  ],
  [
    "KHR_materials_clearcoat",
    { clearcoatFactor: 0.9, clearcoatTexture: a, clearcoatRoughnessFactor: 0.3, clearcoatRoughnessTexture: b, clearcoatNormalTexture: { ...a, scale: 0.7 } },
    {
      clearcoat: 0.9,
      clearcoatMap: numbers("a"),
      clearcoatRoughness: 0.3,
      clearcoatRoughnessMap: numbers("b"),
      clearcoatNormalMap: numbers("a"),
      clearcoatNormalScale: [0.7, 0.7],
    },
    { clearcoat: 0, clearcoatMap: null, clearcoatRoughness: 0, clearcoatRoughnessMap: null, clearcoatNormalMap: null, clearcoatNormalScale: [1, 1] },
  ],
  ["KHR_materials_ior", { ior: 1.8 }, { ior: 1.8 }, { ior: 1.5 }],
  [
    "KHR_materials_iridescence",
    {
      iridescenceFactor: 0.8,
      iridescenceTexture: a,
      iridescenceIor: 1.7,
      iridescenceThicknessMinimum: 50,
      iridescenceThicknessMaximum: 900,
      iridescenceThicknessTexture: b,
    },
    {
      iridescence: 0.8,
      iridescenceMap: numbers("a"),
      iridescenceIOR: 1.7,
      iridescenceThicknessMinimum: 50,
      iridescenceThicknessMaximum: 900,
      iridescenceThicknessMap: numbers("b"),
    },
    { iridescence: 0, iridescenceMap: null, iridescenceIOR: 1.3, iridescenceThicknessMinimum: 100, iridescenceThicknessMaximum: 400 },
  ],
  [
    "KHR_materials_sheen",
    { sheenColorFactor: [0.3, 0.2, 0.1], sheenColorTexture: a, sheenRoughnessFactor: 0.6, sheenRoughnessTexture: b },
    { sheen: 1, sheenColor: [0.3, 0.2, 0.1], sheenColorMap: colours("a"), sheenRoughness: 0.6, sheenRoughnessMap: numbers("b") },
    { sheen: 1, sheenColor: [0, 0, 0], sheenColorMap: null, sheenRoughness: 0, sheenRoughnessMap: null },
  ],
  [
    "KHR_materials_specular",
    { specularFactor: 0.4, specularTexture: a, specularColorFactor: [0.5, 0.6, 0.7], specularColorTexture: b },
    { specularIntensity: 0.4, specularIntensityMap: numbers("a"), specularColor: [0.5, 0.6, 0.7], specularColorMap: colours("b") },
    { specularIntensity: 1, specularIntensityMap: null, specularColor: [1, 1, 1], specularColorMap: null },
  ],
  [
    "KHR_materials_transmission",
    { transmissionFactor: 0.75, transmissionTexture: a },
    { transmission: 0.75, transmissionMap: numbers("a") },
    { transmission: 0, transmissionMap: null },
  ],
  [
    "KHR_materials_volume",
    { thicknessFactor: 1.5, thicknessTexture: b, attenuationDistance: 3, attenuationColor: [0.9, 0.8, 0.7] },
    { thickness: 1.5, thicknessMap: numbers("b"), attenuationDistance: 3, attenuationColor: [0.9, 0.8, 0.7] },
    { thickness: 0, thicknessMap: null, attenuationDistance: Infinity, attenuationColor: [1, 1, 1] },
  ],
  ["KHR_materials_dispersion", { dispersion: 0.33 }, { dispersion: 0.33 }, { dispersion: 0 }],
  [
    "KHR_materials_diffuse_roughness",
    { diffuseRoughnessFactor: 0.7, diffuseRoughnessTexture: a },
    { diffuseRoughness: 0.7, diffuseRoughnessMap: numbers("a") },
    { diffuseRoughness: 0, diffuseRoughnessMap: null },
  ],
  ["EXT_materials_bump", { bumpFactor: 0.2, bumpTexture: b }, { bumpScale: 0.2, bumpMap: numbers("b") }, { bumpScale: 1, bumpMap: null }],
];
test.each(kinds)("what %s says of a surface, and what is meant when it says nothing", async (name, said, full, empty) => {
  const [loud, silent] = await dress([{ extensions: { [name]: said } }, { extensions: { [name]: {} } }]);
  for (const material of [loud, silent]) expect(material).toBeInstanceOf(MeshPhysicalMaterial);
  expect(settings(loud!, Object.keys(full))).toEqual(full as Record<string, unknown>);
  expect(settings(silent!, Object.keys(empty))).toEqual(empty as Record<string, unknown>);
  // All of it is read, so nothing is kept for anybody else.
  expect(loud!.userData).toEqual({});
  expect(told).not.toHaveBeenCalled();
});

test("without tangents, the bumps of a coat run the other way, as those below it do", async () => {
  const clearcoat = { clearcoatNormalTexture: { ...a, scale: 0.5 } };
  const [coat] = await dress([{ normalTexture: { ...b, scale: 2 }, extensions: { KHR_materials_clearcoat: clearcoat } }], { POSITION: 0, NORMAL: 0 });
  expect([coat!.normalScale.toArray(), coat!.clearcoatNormalScale.toArray()]).toEqual([[2, -2], [0.5, -0.5]]); // prettier-ignore
});

test("several of them can be on one surface", async () => {
  const [both] = await dress([{ extensions: { KHR_materials_sheen: { sheenRoughnessFactor: 0.5 }, KHR_materials_ior: { ior: 2 } } }]);
  expect(both).toMatchObject({ sheen: 1, sheenRoughness: 0.5, ior: 2, clearcoat: 0, iridescence: 0 });
});

test("0 stands for a mirror that is as good from every angle, and for a glass that takes no light away", async () => {
  const [mirror, glass] = await dress([
    { extensions: { KHR_materials_ior: { ior: 0 } } },
    { extensions: { KHR_materials_volume: { attenuationDistance: 0 } } },
  ]);
  expect([mirror!.ior, glass!.attenuationDistance]).toEqual([1000, Infinity]);
});

test("what is not lit has no use for them", async () => {
  const [flat] = await dress([{ extensions: { KHR_materials_unlit: {}, KHR_materials_sheen: { sheenColorTexture: a } } }]);
  expect(flat!.type).toBe("MeshBasicMaterial");
});

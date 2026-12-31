/** Meshes that a glTF file shows many times over (EXT_mesh_gpu_instancing). The objects are those that three.js r188 makes. */
import { afterAll, beforeAll, beforeEach, expect, spyOn, test } from "bun:test";
import { InstancedBufferAttribute } from "../core/geometry/attribute.ts";
import { GLTFLoader } from "../core/loaders/gltf.ts";
import type { MeshStandardMaterial } from "../core/materials/kinds.ts";
import { Color } from "../core/math/color.ts";
import { Matrix4 } from "../core/math/matrix4.ts";
import { Quaternion } from "../core/math/quaternion.ts";
import { Vector3 } from "../core/math/vector3.ts";
import { Group } from "../core/objects/group.ts";
import { InstancedMesh } from "../core/objects/instancedmesh.ts";
import { Mesh } from "../core/objects/mesh.ts";
import { Points } from "../core/objects/points.ts";

const told = spyOn(console, "info");
beforeAll(() => void told.mockImplementation(() => {}));
beforeEach(() => void told.mockClear());
afterAll(() => told.mockRestore());

/** The lists of numbers in the file: the points of a triangle, and what is said about two copies of it. */
const lists: [type: string, numbers: Float32Array<ArrayBuffer> | Uint8Array<ArrayBuffer>, more?: object][] = [
  ["VEC3", Float32Array.of(0, 0, 0, 1, 0, 0, 0, 1, 0)],
  ["VEC3", Float32Array.of(1, 2, 3, 4, 5, 6)],
  ["VEC4", Float32Array.of(0, 0.6, 0, 0.8, 0, 0, 0, 1)],
  ["VEC3", Float32Array.of(1, 2, 1, 3, 3, 3)],
  ["VEC3", Float32Array.of(1, 0.5, 0, 0, 0.5, 1)],
  ["VEC4", Uint8Array.of(255, 0, 51, 255, 0, 102, 255, 255), { normalized: true }],
  ["SCALAR", Float32Array.of(7, 8)],
  ["SCALAR", Float32Array.of(5, 0, 6, 0), { count: 2 }],
];
const [POSITION, PLACES, TURNS, SIZES, COLOURS, SMALL_COLOURS, KINDS, WOVEN] = [0, 1, 2, 3, 4, 5, 6, 7];
const accessors = lists.map(([type, numbers, more], bufferView) => {
  const size = type === "SCALAR" ? 1 : Number(type.at(-1));
  return { type, componentType: numbers instanceof Uint8Array ? 5121 : 5126, count: numbers.length / size, bufferView, ...more };
});
const leaf = { name: "leaf", primitives: [{ attributes: { POSITION } }] };

/** What is in the scene of such a file. All nodes are in it, unless `more` says something else. */
async function read<T extends Mesh | Group = InstancedMesh>(nodes: object[], meshes: object[] = [leaf], more?: object): Promise<T[]> {
  const json = {
    asset: { version: "2.0" },
    extensionsUsed: ["EXT_mesh_gpu_instancing"],
    extensionsRequired: ["EXT_mesh_gpu_instancing"],
    scenes: [{ nodes: nodes.map((_, i) => i) }],
    nodes,
    meshes,
    accessors,
    bufferViews: lists.map(([, { byteLength }], buffer) => ({ buffer, byteLength, ...(buffer === WOVEN && { byteStride: 8 }) })),
    buffers: lists.map(([, { buffer, byteLength }]) => ({
      byteLength,
      uri: `data:application/octet-stream;base64,${btoa(String.fromCharCode(...new Uint8Array(buffer)))}`,
    })),
    ...more,
  };
  return (await new GLTFLoader().parseAsync(JSON.stringify(json), "")).scene.children as unknown[] as T[];
}
const copies = (attributes: Record<string, number>) => ({ extensions: { EXT_mesh_gpu_instancing: { attributes } } });
/** Where a copy is, how it is turned and how large it is. */
function placeOf(mesh: InstancedMesh, i: number): number[] {
  const [m, p, q, s] = [new Matrix4(), new Vector3(), new Quaternion(), new Vector3()];
  mesh.getMatrixAt(i, m);
  m.decompose(p, q, s);
  return [...p.toArray(), ...q.toArray(), ...s.toArray()];
}
const near = (...numbers: number[]) => numbers.map((n) => expect.closeTo(n, 6));

test("a mesh with copies is one thing, with a place, a turn and a size for each of them", async () => {
  const all = copies({ TRANSLATION: PLACES, ROTATION: TURNS, SCALE: SIZES });
  const nodes = [{ name: "tree", mesh: 0, translation: [9, 0, 0], extras: { age: 80 }, children: [2], ...all }, { mesh: 0 }, { name: "nest" }];
  const [tree, plain] = await read(nodes, undefined, { scenes: [{ nodes: [0, 1] }] });
  expect(tree).toBeInstanceOf(InstancedMesh);
  expect(tree).toMatchObject({ name: "tree", count: 2, instanceColor: null, userData: { name: "tree", age: 80 } });
  expect(placeOf(tree!, 0)).toEqual(near(1, 2, 3, 0, 0.6, 0, 0.8, 1, 2, 1));
  expect(placeOf(tree!, 1)).toEqual(near(4, 5, 6, 0, 0, 0, 1, 3, 3, 3));
  // The node has a place of its own, where all copies go with it, and so does what hangs on it.
  expect([tree!.position.toArray(), tree!.children.map((o) => o.name)]).toEqual([[9, 0, 0], ["nest"]]);
  // The same mesh in another node is a plain one, of the same shape and material.
  expect(plain).not.toBeInstanceOf(InstancedMesh);
  expect(plain!.geometry).toBe(tree!.geometry);
  expect(plain!.material).toBe(tree!.material);
  expect(told).not.toHaveBeenCalled();
});

test("what is not said of the copies is as if there were none", async () => {
  const [placed, turned, sized] = await read(
    [PLACES, TURNS, SIZES].map((i) => ({ mesh: 0, ...copies({ [["TRANSLATION", "ROTATION", "SCALE"][i - 1]!]: i }) })),
  );
  expect(placeOf(placed!, 1)).toEqual(near(4, 5, 6, 0, 0, 0, 1, 1, 1, 1));
  expect(placeOf(turned!, 0)).toEqual(near(0, 0, 0, 0, 0.6, 0, 0.8, 1, 1, 1));
  expect(placeOf(sized!, 1)).toEqual(near(0, 0, 0, 0, 0, 0, 1, 3, 3, 3));
  const [plain] = await read([{ mesh: 0, ...copies({}) }]);
  expect(plain).not.toBeInstanceOf(InstancedMesh);
});

test("of a mesh in several parts, each part has the copies", async () => {
  const parts = { name: "tree", primitives: [{ attributes: { POSITION } }, { attributes: { POSITION }, material: 0 }], extras: { green: true } };
  const nodes = [{ name: "wood", mesh: 0, ...copies({ TRANSLATION: PLACES }) }];
  const [whole] = await read<Group>(nodes, [parts], { materials: [{ name: "leaves" }] });
  expect([whole!.constructor, whole!.name]).toEqual([Group, "wood"]);
  const [trunk, crown] = whole!.children as InstancedMesh[];
  for (const part of [trunk!, crown!]) {
    expect(part).toBeInstanceOf(InstancedMesh);
    expect(placeOf(part, 1).slice(0, 3)).toEqual([4, 5, 6]);
    expect(part.parent).toBe(whole!);
  }
  expect([trunk!.name, crown!.name, crown!.userData, (crown!.material as MeshStandardMaterial).name]).toEqual(["tree", "tree_1", { green: true }, "leaves"]);
});

test("each copy can have a colour", async () => {
  const [plain, small] = await read([COLOURS, SMALL_COLOURS].map((_COLOR_0) => ({ mesh: 0, ...copies({ TRANSLATION: PLACES, _COLOR_0 }) })));
  const colour = new Color();
  plain!.getColorAt(1, colour);
  expect(colour.toArray()).toEqual([0, 0.5, 1]);
  // Four small numbers become what `getColorAt` and `setColorAt` count with.
  small!.getColorAt(1, colour);
  expect(colour.toArray()).toEqual(near(0, 0.4, 1));
  expect([small!.instanceColor!.itemSize, small!.instanceColor!.count]).toEqual([3, 2]);
});

test("whatever else is said of the copies is there for a shader, and only for this mesh", async () => {
  const [told, plain] = await read([{ mesh: 0, ...copies({ TRANSLATION: PLACES, _KIND: KINDS, _AGE: WOVEN }) }, { mesh: 0 }]);
  const { _KIND: kind, _AGE: age, position } = told!.geometry.attributes;
  expect([kind, age].map((a) => a instanceof InstancedBufferAttribute)).toEqual([true, true]);
  expect([kind!.array, age!.array]).toEqual([Float32Array.of(7, 8), Float32Array.of(5, 6)]);
  expect(Object.keys(plain!.geometry.attributes)).toEqual(["position"]);
  // The points are still the same ones, and go to the graphics card once.
  expect(position).toBe(plain!.geometry.attributes.position!);
});

test("copies begin with as much of the other shapes as the file says", async () => {
  const face = { weights: [0.25], extras: { targetNames: ["smile"] }, primitives: [{ attributes: { POSITION }, targets: [{ POSITION }] }] };
  const nodes = [
    { mesh: 0, ...copies({ TRANSLATION: PLACES }) },
    { mesh: 0, weights: [0.75], ...copies({ TRANSLATION: PLACES }) },
  ];
  const faces = await read(nodes, [face]);
  expect(faces.map((mesh) => mesh.morphTargetInfluences)).toEqual([[0.25], [0.75]]);
  expect(faces.map((mesh) => mesh.morphTargetDictionary)).toEqual([{ smile: 0 }, { smile: 0 }]);
});

test("points and lines are there once, and a mesh with copies does not follow its bones", async () => {
  const skin = { skins: [{ joints: [2] }], scenes: [{ nodes: [0, 1, 2] }] };
  const arm = { primitives: [{ attributes: { POSITION, JOINTS_0: SMALL_COLOURS, WEIGHTS_0: TURNS } }] };
  const nodes = [{ mesh: 0, ...copies({ TRANSLATION: PLACES }) }, { mesh: 1, skin: 0, ...copies({ TRANSLATION: PLACES }) }, { name: "bone" }];
  const [stars, still] = await read<Mesh>(nodes, [{ primitives: [{ attributes: { POSITION }, mode: 0 }] }, arm], skin);
  expect(stars).toBeInstanceOf(Points);
  expect(still).toBeInstanceOf(InstancedMesh);
  expect(told.mock.calls).toEqual([
    ["Azula.shader: not everything in a glTF file is read. Left out: copies of points and lines, bones of a mesh with copies."],
  ]);
});

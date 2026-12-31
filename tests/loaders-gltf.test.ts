/** What hangs on what in a glTF file, what it is called, and which files are turned away. The objects are those that three.js r188 makes. */
import { afterAll, beforeAll, expect, spyOn, test } from "bun:test";
import { GLTFLoader } from "../core/loaders/gltf.ts";
import { OrthographicCamera, PerspectiveCamera } from "../core/objects/camera.ts";
import { Group } from "../core/objects/group.ts";
import { DirectionalLight, PointLight, SpotLight } from "../core/objects/lights.ts";
import { Mesh } from "../core/objects/mesh.ts";
import { Object3D } from "../core/objects/object3d.ts";

/** Three points at 0: numbers without a bufferView are all 0. */
const accessors = [{ type: "VEC3", componentType: 5126, count: 3 }];
const primitive = { attributes: { POSITION: 0 } };
const write = (json: object) => JSON.stringify({ asset: { version: "2.0" }, accessors, ...json });
const parse = (json: object) => new GLTFLoader().parseAsync(write(json), "");
/** An object with what hangs on it, in one line. */
const tree = ({ type, name, children }: Object3D): string => `${type}:${name}${children.length ? `(${children.map(tree).join(" ")})` : ""}`;
const near = (...numbers: number[]) => numbers.map((n) => expect.closeTo(n, 9));

const said = spyOn(console, "info");
beforeAll(() => void said.mockImplementation(() => {}));
afterAll(() => said.mockRestore());

test("nodes hang on each other in the order of the file, each in its place", async () => {
  const { scene } = await parse({
    scenes: [{ name: "room", nodes: [0, 3], extras: { floor: 2 } }],
    nodes: [
      { name: "table", children: [2, 1], translation: [1, 2, 3], rotation: [0, 0.6, 0, 0.8], scale: [2, 2, 2], extras: { wood: "oak" } },
      { name: "cup", matrix: [0, 3, 0, 0, -3, 0, 0, 0, 0, 0, 3, 0, 5, 6, 7, 1] },
      { name: "plate" },
      {},
    ],
  });
  expect(tree(scene)).toBe("Group:room(Object3D:table(Object3D:plate Object3D:cup) Object3D:)");
  expect(scene.userData).toEqual({ floor: 2 });
  const table = scene.children[0]!;
  expect(table.userData).toEqual({ name: "table", wood: "oak" });
  expect([table.position.toArray(), table.quaternion.toArray(), table.scale.toArray()]).toEqual([
    [1, 2, 3],
    [0, 0.6, 0, 0.8],
    [2, 2, 2],
  ]);
  const cup = table.children[1]!;
  expect([...cup.position.toArray(), ...cup.quaternion.toArray(), ...cup.scale.toArray()]).toEqual(near(5, 6, 7, 0, 0, Math.SQRT1_2, Math.SQRT1_2, 3, 3, 3));
  // Where everything is in the world is worked out already.
  expect(cup.matrixWorld.elements.slice(12)).toEqual(near(1 + 2 * (5 * 0.28 + 7 * 0.96), 14, 3 + 2 * (7 * 0.28 - 5 * 0.96), 1));
});

test("names are without blanks and signs, and none is given twice", async () => {
  const names = ["left arm", "left arm", "a[0].b/c:d", "[]", "left\tarm"];
  const { scene } = await parse({ scenes: [{ nodes: [0, 1, 2, 3, 4] }], nodes: names.map((name) => ({ name })) });
  expect(scene.children.map((o) => o.name)).toEqual(["left_arm", "left_arm_1", "a0bcd", "", "left_arm_2"]);
  expect(scene.children.map((o) => o.userData.name)).toEqual(names);
});

test("a node with one thing in it is that thing, and one with several holds them together", async () => {
  const { scene } = await parse({
    scenes: [{ nodes: [0, 1, 2, 3] }],
    nodes: [{ name: "one", mesh: 0 }, { mesh: 1 }, { name: "all", mesh: 2, camera: 0, extensions: { KHR_lights_punctual: { light: 0 } } }, { mesh: 3 }],
    meshes: [
      { name: "cup", primitives: [primitive], extras: { of: "clay" } },
      { name: "cup", primitives: [primitive] },
      { primitives: [primitive] },
      { name: "chair", primitives: [primitive, { ...primitive, extras: { seat: true } }], extras: { legs: 4 } },
    ],
    cameras: [{ name: "eye", type: "perspective", perspective: { yfov: 1, znear: 0.1 } }],
    extensions: { KHR_lights_punctual: { lights: [{ type: "point" }] } },
  });
  expect(tree(scene)).toBe("Group:(Mesh:one Mesh:cup_1 Group:all(Mesh:mesh_2 PerspectiveCamera:eye PointLight:light_0) Group:(Mesh:chair Mesh:chair_1))");
  expect(scene.children.map((o) => o.userData)).toEqual([{ name: "one", of: "clay" }, {}, { name: "all" }, { legs: 4 }].map((d, i) => (i === 3 ? {} : d)));
  expect(scene.children[3]!.children.map((o) => o.userData)).toEqual([{ legs: 4 }, { legs: 4 }]);
});

test("a thing that several nodes name is copied for each, but not its shape and its material", async () => {
  const { scene, cameras } = await parse({
    scenes: [{ nodes: [0, 1, 2] }],
    nodes: [{ mesh: 0 }, { name: "second", mesh: 0 }, { mesh: 0, camera: 0 }],
    meshes: [{ name: "cup", primitives: [primitive] }],
    cameras: [{ type: "orthographic", orthographic: { xmag: 3, ymag: 2, znear: 0.5, zfar: 20 } }],
  });
  expect(tree(scene)).toBe("Group:(Mesh:cup_instance_0 Mesh:second Group:(Mesh:cup_instance_2 OrthographicCamera:))");
  const [a, b, { children }] = scene.children as [Mesh, Mesh, Group];
  const c = children[0] as Mesh;
  expect(a).not.toBe(b);
  expect(new Set([a.geometry, b.geometry, c.geometry]).size).toBe(1);
  expect(new Set([a.material, b.material, c.material]).size).toBe(1);
  expect(children[1]).toBe(cameras[0]!);
});

test("the file says which scene is shown, and what is in two scenes is there twice", async () => {
  const { scene, scenes } = await parse({
    scene: 1,
    scenes: [
      { name: "a", nodes: [0] },
      { name: "b", nodes: [1, 0] },
    ],
    nodes: [{ name: "x" }, { name: "y" }],
  });
  expect(scenes.map(tree)).toEqual(["Group:a(Object3D:x)", "Group:b(Object3D:y Object3D:x)"]);
  expect(scene).toBe(scenes[1]!);
  expect(scenes[1]!.children[1]).not.toBe(scenes[0]!.children[0]);
  const empty = await parse({});
  expect(empty).toMatchObject({ scenes: [], cameras: [], animations: [], asset: { version: "2.0" } });
  expect(tree(empty.scene)).toBe("Group:");
});

test("cameras", async () => {
  const { cameras } = await parse({
    cameras: [
      { name: "wide angle", type: "perspective", perspective: { yfov: Math.PI / 3, aspectRatio: 1.5, znear: 0.2, zfar: 50 }, extras: { lens: 28 } },
      { type: "perspective", perspective: { yfov: Math.PI / 2, znear: 0.1 } },
      { type: "orthographic", orthographic: { xmag: 3, ymag: 2, znear: 0.5, zfar: 20 } },
    ],
  });
  const [a, b, c] = cameras as [PerspectiveCamera, PerspectiveCamera, OrthographicCamera];
  expect([a.fov, a.aspect, a.near, a.far, a.name, a.userData]).toEqual([expect.closeTo(60, 9), 1.5, 0.2, 50, "wide_angle", { lens: 28 }]);
  expect([b.fov, b.aspect, b.near, b.far, b.name]).toEqual([expect.closeTo(90, 9), 1, 0.1, 2e6, ""]);
  expect([c.left, c.right, c.top, c.bottom, c.near, c.far]).toEqual([-3, 3, 2, -2, 0.5, 20]);
  expect([a, b].every((camera) => camera instanceof PerspectiveCamera) && c instanceof OrthographicCamera).toBe(true);
});

test("lights shine along their node", async () => {
  const lights = [
    { type: "directional", name: "sun", color: [1, 0.5, 0.25], intensity: 3 },
    { type: "point", range: 7 },
    { type: "spot", intensity: 40, range: 9, spot: { innerConeAngle: 0.3, outerConeAngle: 0.6 }, extras: { watts: 5 } },
    { type: "spot" },
  ];
  const { scene } = await parse({
    scenes: [{ nodes: [0, 1, 2, 3, 4] }],
    nodes: [0, 1, 2, 3, 0].map((light) => ({ translation: [1, 2, 3], extensions: { KHR_lights_punctual: { light } } })),
    extensions: { KHR_lights_punctual: { lights } },
  });
  const [sun, bulb, spot, plain, other] = scene.children as [DirectionalLight, PointLight, SpotLight, SpotLight, DirectionalLight];
  expect([sun instanceof DirectionalLight, sun.name, sun.color.toArray(), sun.intensity]).toEqual([true, "sun_instance_0", [1, 0.5, 0.25], 3]);
  expect([bulb instanceof PointLight, bulb.name, bulb.color.toArray(), bulb.intensity, bulb.distance, bulb.decay]).toEqual([
    true,
    "light_1",
    [1, 1, 1],
    1,
    7,
    2,
  ]);
  expect([spot instanceof SpotLight, spot.name, spot.intensity, spot.distance, spot.angle, spot.penumbra, spot.decay]).toEqual([
    true,
    "light_2",
    40,
    9,
    0.6,
    0.5,
    2,
  ]);
  expect(spot.userData).toEqual({ watts: 5 });
  expect([plain.intensity, plain.distance, plain.angle, plain.penumbra]).toEqual([1, 0, Math.PI / 4, 1]);
  for (const light of [sun, spot, plain, other]) {
    expect(light.position.toArray()).toEqual([1, 2, 3]);
    expect(light.children).toEqual([light.target]);
    expect(light.target.position.toArray()).toEqual([0, 0, -1]);
  }
  expect(other.name).toBe("sun_instance_1");
});

test("extensions that are not read are kept, and one line says what is left out", async () => {
  const mark = { EXT_mark: { by: "me" } };
  const parts = {
    scenes: [{ nodes: [0] }],
    nodes: [{ mesh: 0, extensions: mark }],
    meshes: [{ primitives: [{ ...primitive, mode: 0, targets: [{}], extensions: { ...mark, KHR_draco: { level: 1 } } }] }],
  };
  said.mockClear();
  const { scene } = await parse({ ...parts, extensionsUsed: ["EXT_mark", "KHR_texture_transform"] });
  expect(scene.children[0]!.userData).toEqual({ gltfExtensions: { ...mark, KHR_draco: { level: 1 } } });
  expect(said.mock.calls).toEqual([["Azula.shader: not everything in a glTF file is read. Left out: EXT_mark, morph targets of points and lines."]]);
  await parse({ scenes: [{ nodes: [0] }], nodes: [{ mesh: 0 }], meshes: [{ primitives: [primitive] }], extensionsUsed: ["KHR_mesh_quantization"] });
  expect(said).toHaveBeenCalledTimes(1);
});

/** A .glb file: a length, a version, and then parts, each with its length and its kind. */
function glb(version: number, ...parts: [kind: string, data: Uint8Array][]): ArrayBuffer {
  const letters = (text: string) => [...new TextEncoder().encode(text)];
  const number = (n: number) => [...new Uint8Array(Uint32Array.of(n).buffer)];
  const body = parts.flatMap(([kind, data]) => [...number(data.length), ...letters(kind), ...data]);
  return Uint8Array.from([...letters("glTF"), ...number(version), ...number(12 + body.length), ...body]).buffer;
}
test("a file in one piece, whatever else is in it", async () => {
  const points = Float32Array.of(1, 2, 3, 4, 5, 6, 7, 8, 9);
  const json = write({
    scenes: [{ nodes: [0] }],
    nodes: [{ mesh: 0 }],
    meshes: [{ primitives: [primitive] }],
    accessors: [{ type: "VEC3", componentType: 5126, count: 3, bufferView: 0 }],
    bufferViews: [{ buffer: 0, byteLength: 36 }],
    buffers: [{ byteLength: 36 }],
  });
  const text = new TextEncoder().encode(json.padEnd(Math.ceil(json.length / 4) * 4));
  const file = glb(2, ["JSON", text], ["NOTE", new Uint8Array(8)], ["BIN\0", new Uint8Array(points.buffer)]);
  const { scene } = await new GLTFLoader().parseAsync(file, "");
  expect((scene.children[0] as Mesh).geometry.attributes.position!.array).toEqual(points);
  // The same without the container around it, as bytes.
  await expect(new GLTFLoader().parseAsync(text.buffer, "")).rejects.toThrow("this glTF file does not say where buffer 0 is.");
  await expect(new GLTFLoader().parseAsync(glb(1, ["JSON", text]), "")).rejects.toThrow("this file is not of version 2 of glTF");
});

const scene = (json: object) => ({ scenes: [{ nodes: [0] }], nodes: [{ mesh: 0, camera: undefined }], ...json });
const wrong: [what: string, json: object, message: string][] = [
  ["an older version", { asset: { version: "1.0" } }, "this file is not of version 2 of glTF, and no other is read here."],
  ["no version", { asset: undefined }, "this file is not of version 2 of glTF, and no other is read here."],
  [
    "what it cannot do without",
    { extensionsRequired: ["KHR_mesh_quantization", "KHR_draco", "EXT_mark"] },
    "this glTF file cannot be shown without KHR_draco and EXT_mark, which is not read here.",
  ],
  ["a node that is not there", { scenes: [{ nodes: [3] }], nodes: [] }, "this glTF file names node 3, but has none."],
  ["a mesh that is not there", scene({}), "this glTF file names mesh 0, but has none."],
  ["a way of drawing that does not exist", scene({ meshes: [{ primitives: [{ ...primitive, mode: 9 }] }] }), "this glTF file has a mesh of mode 9"],
  [
    "numbers of an unknown kind",
    scene({ meshes: [{ primitives: [primitive] }], accessors: [{ type: "VEC5", componentType: 5126, count: 1 }] }),
    "VEC5 of 5126",
  ],
  ["a camera without an angle", { cameras: [{ type: "perspective" }] }, "this glTF file has a camera that does not say how it sees (perspective)."],
  [
    "an unknown light",
    { ...scene({ nodes: [{ extensions: { KHR_lights_punctual: { light: 0 } } }] }), extensions: { KHR_lights_punctual: { lights: [{ type: "area" }] } } },
    'this glTF file has a light of the kind "area", which does not exist.',
  ],
];
test.each(wrong)("%s is an error", async (_what, json, message) => {
  await expect(parse(json)).rejects.toThrow(message);
});

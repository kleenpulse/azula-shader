/** Whatever moves in a glTF file: bones and the skins on them, other shapes of a mesh, and clips. The results are those of three.js r188. */
import { afterAll, beforeEach, expect, spyOn, test } from "bun:test";
import { AnimationMixer } from "../core/animation/mixer.ts";
import { InterpolateCubicSpline, InterpolateDiscrete, InterpolateLinear } from "../core/constants.ts";
import { GLTFLoader, type GLTF } from "../core/loaders/gltf.ts";
import { Vector3 } from "../core/math/vector3.ts";
import { Bone } from "../core/objects/bone.ts";
import { cloneSkinned } from "../core/objects/cloneskinned.ts";
import { Mesh } from "../core/objects/mesh.ts";
import type { Object3D } from "../core/objects/object3d.ts";
import { SkinnedMesh } from "../core/objects/skinnedmesh.ts";

type Numbers = (Float32Array | Int8Array | Uint8Array | Int16Array | Uint16Array) & ArrayBufferView<ArrayBuffer>;
const SIZES: Record<string, number> = { SCALAR: 1, VEC3: 3, VEC4: 4, MAT4: 16 };
// prettier-ignore
const KINDS = new Map<unknown, number>([[Int8Array, 5120], [Uint8Array, 5121], [Int16Array, 5122], [Uint16Array, 5123], [Float32Array, 5126]]);

/** Reads a file with these lists of numbers, each of which is an accessor and a buffer of its own. */
function read(json: object, ...lists: [type: string, numbers: Numbers, more?: object][]): Promise<GLTF> {
  const text = (part: Numbers) => btoa(String.fromCharCode(...new Uint8Array(part.buffer, part.byteOffset, part.byteLength)));
  const file = {
    asset: { version: "2.0" },
    accessors: lists.map(([type, part, more], bufferView) => ({
      type,
      componentType: KINDS.get(part.constructor),
      count: part.length / SIZES[type]!,
      bufferView,
      ...more,
    })),
    bufferViews: lists.map(([, { byteLength }], buffer) => ({ buffer, byteLength })),
    buffers: lists.map(([, part]) => ({ byteLength: part.byteLength, uri: `data:application/octet-stream;base64,${text(part)}` })),
    ...json,
  };
  return new GLTFLoader().parseAsync(JSON.stringify(file), "");
}
const floats = (...numbers: number[]) => Float32Array.from(numbers);
const WHOLE = { normalized: true };
/** Three points: one on the first bone, one on the second, and one that hangs on both. */
const POINTS: [string, Numbers] = ["VEC3", floats(0, 1, 0, 0, 3, 0, 0.5, 2, 0)];
const JOINTS: [string, Numbers] = ["VEC4", Uint8Array.of(0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0)];
const WEIGHTS: [string, Numbers] = ["VEC4", floats(1, 0, 0, 0, 2, 0, 0, 0, 0.5, 0.5, 0, 0)];
/** Straight up from 0, and from two above it. */
const INVERSES: [string, Numbers] = ["MAT4", floats(1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, -2, 0, 1)];
const skinned = { attributes: { POSITION: 0, JOINTS_0: 1, WEIGHTS_0: 2 } };

const tree = ({ type, name, children }: Object3D): string => `${type}:${name}${children.length ? `(${children.map(tree).join(" ")})` : ""}`;
const near = (numbers: readonly number[], digits = 6) => numbers.map((n) => expect.closeTo(n, digits));
/** Where the points of a mesh are in the world. */
const points = (mesh: Mesh) => [0, 1, 2].map((i) => mesh.getVertexPosition(i, new Vector3()).applyMatrix4(mesh.matrixWorld).toArray());
const find = <T extends Object3D>(root: Object3D, name: string) => root.getObjectByName(name) as T;

const [said, warned] = [spyOn(console, "info"), spyOn(console, "warn")];
beforeEach(() => [said, warned].forEach((spy) => spy.mockClear().mockImplementation(() => {})));
afterAll(() => [said, warned].forEach((spy) => spy.mockRestore()));

/** An arm with a sleeve and a glove on it. Neither of the two is where it belongs, which must not matter. */
const arm = {
  scenes: [{ nodes: [0, 3, 4] }],
  nodes: [
    { name: "rig", children: [1], translation: [10, 0, 0] },
    { name: "shoulder", children: [2] },
    { name: "elbow", translation: [0, 2, 0], mesh: 1 },
    { name: "sleeve", mesh: 0, skin: 0, translation: [5, 5, 5] },
    { mesh: 0, skin: 0, scale: [3, 3, 3] },
  ],
  meshes: [
    { name: "cloth", primitives: [skinned] },
    { name: "button", primitives: [{ attributes: { POSITION: 0 } }] },
  ],
  skins: [{ joints: [1, 2], inverseBindMatrices: 3 }],
};

test("nodes that a skin hangs on are bones, which hold whatever is in the node", async () => {
  const { scene, animations } = await read(arm, POINTS, JOINTS, WEIGHTS, INVERSES);
  expect(tree(scene)).toBe("Group:(Object3D:rig(Bone:shoulder(Bone:elbow(Mesh:button))) SkinnedMesh:sleeve SkinnedMesh:cloth_instance_1)");
  expect(animations).toEqual([]);
  expect([said.mock.calls, warned.mock.calls]).toEqual([[], []]);
});

test("a skin is where its bones are, and meshes with the same skin share a skeleton", async () => {
  const { scene } = await read(arm, POINTS, JOINTS, WEIGHTS, INVERSES);
  const [sleeve, glove] = [find<SkinnedMesh>(scene, "sleeve"), find<SkinnedMesh>(scene, "cloth_instance_1")];
  const { skeleton } = sleeve;
  expect(glove.skeleton).toBe(skeleton);
  expect(skeleton.bones.map(({ name }) => name)).toEqual(["shoulder", "elbow"]);
  expect([...skeleton.boneInverses[1]!.elements.slice(12)]).toEqual([0, -2, 0, 1]);
  const { skinIndex, skinWeight } = sleeve.geometry.attributes;
  expect([skinIndex!.array, skinIndex!.itemSize]).toEqual([JOINTS[1], 4]);
  // The weights of a point add up to one, whatever the file says.
  expect([...skinWeight!.array]).toEqual([1, 0, 0, 0, 1, 0, 0, 0, 0.5, 0.5, 0, 0]);
  skeleton.bones[1]!.rotation.z = Math.PI / 2;
  scene.updateMatrixWorld();
  // prettier-ignore
  const expected = [[10, 1, 0], [9, 2, 0], [10.25, 2.25, 0]].map((p) => near(p));
  expect([points(sleeve), points(glove)]).toEqual([expected, expected]);
});

test("without inverse matrices, the points are told as seen from their bones", async () => {
  const { scene } = await read({ ...arm, skins: [{ joints: [1, 2] }] }, POINTS, JOINTS, WEIGHTS);
  // prettier-ignore
  expect(points(find<Mesh>(scene, "sleeve"))).toEqual([[10, 1, 0], [10, 5, 0], [10.5, 3, 0]].map((p) => near(p)));
});

test("bones without a name get one, or no clip could find them", async () => {
  const nodes = arm.nodes.map(({ name: _, ...node }) => node);
  const { scene } = await read({ ...arm, nodes: [{ name: "node_1" }, ...nodes.slice(1)], scenes: [{ nodes: [0, 1, 3] }] }, POINTS, JOINTS, WEIGHTS, INVERSES);
  expect(tree(scene)).toBe("Group:(Object3D:node_1 Bone:node_1_1(Bone:node_2(Mesh:button)) SkinnedMesh:cloth_instance_0)");
});

test("a mesh whose points do not say on which bones they hang stays where it is", async () => {
  const { scene } = await read({ ...arm, meshes: [{ primitives: [{ attributes: { POSITION: 0 } }] }, arm.meshes[1]] }, POINTS, JOINTS, WEIGHTS, INVERSES);
  const sleeve = find<Mesh>(scene, "sleeve");
  expect([sleeve instanceof SkinnedMesh, sleeve.getWorldPosition(new Vector3()).x]).toEqual([false, 5]);
  expect(warned.mock.calls).toEqual([
    ["Azula.shader: a mesh in a glTF file has a skin, but its points do not say on which bones they hang. It will not follow them."],
  ]);
});

test("more than four bones for a point are left out, and the console says so", async () => {
  const attributes = { ...skinned.attributes, JOINTS_1: 1, WEIGHTS_1: 2 };
  await read({ ...arm, meshes: [{ primitives: [{ attributes }] }, arm.meshes[1]] }, POINTS, JOINTS, WEIGHTS, INVERSES);
  expect(said.mock.calls).toEqual([["Azula.shader: not everything in a glTF file is read. Left out: more than four bones for a point."]]);
});

test("what is skinned in a second scene hangs on the bones of that scene", async () => {
  const { scenes } = await read({ ...arm, scenes: [{ nodes: [0] }, { nodes: [0, 3] }] }, POINTS, JOINTS, WEIGHTS, INVERSES);
  const [first, second] = scenes;
  const sleeve = find<SkinnedMesh>(second!, "sleeve");
  expect(sleeve.skeleton.bones[1] === find(second!, "elbow")).toBe(true);
  find(first!, "elbow").rotation.z = 1;
  scenes.forEach((scene) => scene.updateMatrixWorld());
  expect(points(sleeve)[1]).toEqual(near([10, 3, 0]));
});

const face = {
  scenes: [{ nodes: [0, 1] }],
  nodes: [
    { name: "face", mesh: 0 },
    { name: "other", mesh: 0, weights: [0, 1] },
  ],
  meshes: [
    {
      weights: [0.5, 0.25],
      extras: { targetNames: ["smile", "frown"] },
      primitives: [{ attributes: { POSITION: 0, NORMAL: 0 }, targets: [{ POSITION: 1 }, { POSITION: 2, NORMAL: 1 }] }],
    },
  ],
};
const reach = (min: number[], max: number[]) => ({ min, max });
const FACE: [string, Numbers, object] = [...POINTS, reach([0, 1, 0], [0.5, 3, 0])];
const SMILE: [string, Numbers, object] = ["VEC3", floats(-1, 0, 0, 1, 0, 0, 0, 0.5, 0), reach([-1, 0, 0], [1, 0.5, 0])];
const FROWN: [string, Numbers, object] = ["VEC3", Int16Array.of(0, -32767, 0, 0, 0, 0, 0, 0, 32767), { ...WHOLE, ...reach([0, -32767, 0], [0, 0, 32767]) }];

test("a mesh has the other shapes of the file, and what they are called", async () => {
  const { scene } = await read(face, FACE, SMILE, FROWN);
  const [mesh, other] = scene.children as [Mesh, Mesh];
  const { geometry } = mesh;
  expect(geometry.morphTargetsRelative).toBe(true);
  // prettier-ignore
  expect(Object.entries(geometry.morphAttributes).map(([name, shapes]) => [name, shapes.length])).toEqual([["position", 2], ["normal", 2]]);
  // A shape that does not mention the normals leaves them alone.
  expect(geometry.morphAttributes.normal!.map(({ array }) => [...array])).toEqual([[0, 0, 0, 0, 0, 0, 0, 0, 0], [...SMILE[1]]]);
  expect([mesh.morphTargetInfluences, mesh.morphTargetDictionary]).toEqual([[0.5, 0.25], { smile: 0, frown: 1 }]);
  // prettier-ignore
  expect(points(mesh)).toEqual([[-0.5, 0.75, 0], [0.5, 3, 0], [0.5, 2.25, 0.25]].map((p) => near(p)));
  // A node may have a face of its own.
  expect([other.geometry === geometry, other.morphTargetInfluences]).toEqual([true, [0, 1]]);
});

test("the box around a mesh has room for each of its other shapes", async () => {
  const { scene } = await read(face, FACE, SMILE, FROWN);
  const { boundingBox: box, boundingSphere: ball } = (scene.children[0] as Mesh).geometry;
  expect([...box!.min.toArray(), ...box!.max.toArray(), ball!.radius]).toEqual(near([-1, 0, -1, 1.5, 4, 1, Math.hypot(2.5, 4, 2) / 2]));
  // If the file does not say how far a shape reaches, the points are asked when somebody wants to know.
  const { scene: silent } = await read(face, FACE, ["VEC3", SMILE[1]], FROWN);
  expect((silent.children[0] as Mesh).geometry.boundingBox).toBeNull();
});

test("names that do not fit are not used, and the console says so", async () => {
  const meshes = [{ ...face.meshes[0], name: "head", extras: { targetNames: ["smile"] } }];
  const { scene } = await read({ ...face, meshes }, FACE, SMILE, FROWN);
  expect((scene.children[0] as Mesh).morphTargetDictionary).toEqual({ 0: 0, 1: 1 });
  expect(warned.mock.calls).toEqual([['Azula.shader: in a glTF file, "head" has 2 morph targets but 1 names for them, which are not used.']]);
});

const TIMES: [string, Numbers] = ["SCALAR", floats(0, 1, 2)];
/** Turns about z, by nothing, a quarter and a half. */
const half = Math.SQRT1_2;
const TURNS: [string, Numbers] = ["VEC4", floats(0, 0, 0, 1, 0, 0, half, half, 0, 0, 1, 0)];
const lists = [POINTS, JOINTS, WEIGHTS, INVERSES, TIMES, TURNS] as const;

test("each animation is a clip, and each of its channels a track", async () => {
  const { animations } = await read(
    {
      ...arm,
      animations: [
        {
          name: "wave hello",
          extras: { by: "hand" },
          samplers: [
            { input: 4, output: 5 },
            { input: 4, output: 6, interpolation: "STEP" },
            { input: 4, output: 7, interpolation: "CUBICSPLINE" },
          ],
          channels: [
            { sampler: 0, target: { node: 2, path: "rotation" } },
            { sampler: 1, target: { node: 0, path: "translation" } },
            { sampler: 2, target: { node: 1, path: "scale" } },
            // These belong to an extension that is not read.
            { sampler: 0, target: { path: "pointer" } },
          ],
        },
        { samplers: [{ input: 4, output: 5 }], channels: [{ sampler: 0, target: { node: 1, path: "rotation" } }] },
      ],
    },
    ...lists,
    ["VEC3", new Float32Array(9)],
    ["VEC3", new Float32Array(27)],
  );
  const [wave, other] = animations;
  expect([wave!.name, wave!.duration, wave!.userData, other!.name]).toEqual(["wave hello", 2, { by: "hand" }, "animation_1"]);
  expect(wave!.tracks.map((track) => [track.name, track.ValueTypeName, track.getInterpolation()])).toEqual([
    ["elbow.quaternion", "quaternion", InterpolateLinear],
    ["rig.position", "vector", InterpolateDiscrete],
    ["shoulder.scale", "vector", InterpolateCubicSpline],
  ]);
  // Those with the same times have the same list, so that the mixer need not look for its place in it more than once.
  expect(wave!.tracks.every(({ times }) => times === other!.tracks[0]!.times)).toBe(true);
});

test("a clip moves the model that it came with, and just as well a copy of it", async () => {
  const animations = [{ samplers: [{ input: 4, output: 5 }], channels: [{ sampler: 0, target: { node: 2, path: "rotation" } }] }];
  const { scene, animations: clips } = await read({ ...arm, animations }, ...lists);
  const copy = cloneSkinned(scene);
  const play = (root: Object3D, seconds: number) => {
    const mixer = new AnimationMixer(root);
    mixer.clipAction(clips[0]!).play();
    mixer.update(seconds);
    root.updateMatrixWorld();
    return points(find<Mesh>(root, "sleeve"))[1];
  };
  expect(play(scene, 1)).toEqual(near([9, 2, 0]));
  expect(points(find<Mesh>(copy, "sleeve"))[1]).toEqual(near([10, 3, 0]));
  expect(play(copy, 0.5)).toEqual(near([10 - half, 2 + half, 0]));
  expect(points(find<Mesh>(scene, "sleeve"))[1]).toEqual(near([9, 2, 0]));
});

test.each([
  ["8 bits", Int8Array.of(0, 0, 0, 127, 0, 0, 127, 0), [0, 0, 0, 1, 0, 0, 1, 0]],
  ["16 bits", Int16Array.of(0, 0, 0, 32767, 0, 0, -32768, 0), [0, 0, 0, 1, 0, 0, -1, 0]],
] as const)("curves may be written in whole numbers of %s that stand for parts of one", async (_, numbers, values) => {
  const animations = [{ samplers: [{ input: 0, output: 1 }], channels: [{ sampler: 0, target: { node: 0, path: "rotation" } }] }];
  const { animations: clips } = await read({ nodes: [{ name: "wheel" }], animations }, ["SCALAR", floats(0, 1)], ["VEC4", numbers, WHOLE]);
  expect([...clips[0]!.tracks[0]!.values]).toEqual([...values]);
});

test("a clip can change the face of every mesh in a node", async () => {
  const primitives = [face.meshes[0]!.primitives[0], face.meshes[0]!.primitives[0]];
  const animations = [{ samplers: [{ input: 3, output: 4 }], channels: [{ sampler: 0, target: { node: 0, path: "weights" } }] }];
  const nodes = [{ name: "head", mesh: 0 }];
  const { scene, animations: clips } = await read(
    { scenes: [{ nodes: [0] }], nodes, meshes: [{ name: "face", primitives }], animations },
    FACE,
    SMILE,
    FROWN,
    ["SCALAR", floats(0, 1)],
    ["SCALAR", floats(0, 1, 1, 0)],
  );
  expect(clips[0]!.tracks.map(({ name }) => name)).toEqual(["face.morphTargetInfluences", "face_1.morphTargetInfluences"]);
  const mixer = new AnimationMixer(scene);
  mixer.clipAction(clips[0]!).play();
  mixer.update(0.25);
  // prettier-ignore
  expect((scene.children[0]!.children as Mesh[]).map((mesh) => mesh.morphTargetInfluences)).toEqual([[0.25, 0.75], [0.25, 0.75]]);
});

test("bones that no scene shows are there all the same", async () => {
  const { scene } = await read({ ...arm, scenes: [{ nodes: [3] }] }, POINTS, JOINTS, WEIGHTS, INVERSES);
  const { bones } = find<SkinnedMesh>(scene, "sleeve").skeleton;
  // prettier-ignore
  expect(bones.map((bone) => [bone instanceof Bone, bone.name])).toEqual([[true, "shoulder"], [true, "elbow"]]);
});

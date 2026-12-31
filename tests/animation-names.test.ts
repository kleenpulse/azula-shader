/** The names of tracks: whose property they move, and which one. */
import { afterAll, beforeEach, expect, spyOn, test } from "bun:test";
import { AnimationClip } from "../core/animation/clip.ts";
import { AnimationMixer } from "../core/animation/mixer.ts";
import { PropertyBinding } from "../core/animation/binding.ts";
import { BooleanKeyframeTrack, NumberKeyframeTrack, VectorKeyframeTrack, type KeyframeTrack } from "../core/animation/track.ts";
import { BufferAttribute } from "../core/geometry/attribute.ts";
import { BufferGeometry } from "../core/geometry/geometry.ts";
import { MeshStandardMaterial } from "../core/materials/kinds.ts";
import { Bone } from "../core/objects/bone.ts";
import { Group } from "../core/objects/group.ts";
import { Mesh } from "../core/objects/mesh.ts";
import { Object3D } from "../core/objects/object3d.ts";
import { Skeleton } from "../core/objects/skeleton.ts";
import { SkinnedMesh } from "../core/objects/skinnedmesh.ts";
import { Texture } from "../core/textures/texture.ts";

const warned = spyOn(console, "warn");
beforeEach(() => void warned.mockClear().mockImplementation(() => {}));
afterAll(() => warned.mockRestore());

const named = <T extends Object3D>(object: T, name: string, ...inside: Object3D[]): T => Object.assign(object, { name }).add(...inside);
/** Plays one track until the end of its first second. */
function play(root: object, track: KeyframeTrack): void {
  const mixer = new AnimationMixer(root);
  mixer.clipAction(new AnimationClip("", 2, [track])).play();
  mixer.update(1);
}
const number = (name: string, value = 5) => new NumberKeyframeTrack(name, [0], [value]);
const three = (name: string) => new VectorKeyframeTrack(name, [0], [1, 2, 3]);

test.each<[name: string, parts: object]>([
  ["arm.quaternion", { nodeName: "arm", propertyName: "quaternion" }],
  [".level", { propertyName: "level" }],
  ["face.morphTargetInfluences[smile]", { nodeName: "face", propertyName: "morphTargetInfluences", propertyIndex: "smile" }],
  ["lamp.material.opacity", { nodeName: "lamp", objectName: "material", propertyName: "opacity" }],
  [".material.opacity", { nodeName: "", objectName: "material", propertyName: "opacity" }],
  ["lamp.material[2].color[0]", { nodeName: "lamp", objectName: "material", objectIndex: "2", propertyName: "color", propertyIndex: "0" }],
  ["hero.bones[left hand].position", { nodeName: "hero", objectName: "bones", objectIndex: "left hand", propertyName: "position" }],
  ["left.arm.v2.scale", { nodeName: "left.arm.v2", propertyName: "scale" }],
  ["house/floor/door.position", { nodeName: "door", propertyName: "position" }],
  ["scene:helium_balloon_model:hot_air_balloon.position", { nodeName: "hot_air_balloon", propertyName: "position" }],
  ["97368fd4-0b5b-4b48-8d5b-1a2b3c4d5e6f.position", { nodeName: "97368fd4-0b5b-4b48-8d5b-1a2b3c4d5e6f", propertyName: "position" }],
])("%s", (name, parts) => {
  const nothing = { nodeName: undefined, objectName: undefined, objectIndex: undefined, propertyIndex: undefined };
  expect(PropertyBinding.parseTrackName(name)).toEqual({ ...nothing, ...parts });
});

test("a name that names no property is an error", () => {
  for (const name of ["arm", "arm.", "", "arm[2]", "arm.position[", "[2].position"]) {
    expect(() => PropertyBinding.parseTrackName(name), name).toThrow("the name of a track says whose property it is");
  }
  const mixer = new AnimationMixer(new Object3D());
  expect(() => mixer.clipAction(new AnimationClip("", 1, [number("arm")]))).toThrow('"arm" does not');
});

test("names of nodes lose what means something in the name of a track", () => {
  expect(["left arm", "a.b[0]:c/d", "plain"].map(PropertyBinding.sanitizeNodeName)).toEqual(["left_arm", "ab0cd", "plain"]);
});

test("a thing is looked for from the top down, bones first, and the first of a name is taken", () => {
  const [low, high, bone] = [named(new Object3D(), "arm"), named(new Object3D(), "arm"), named(new Bone(), "hand")];
  const root = named(new Group(), "root", named(new Object3D(), "body", low), high);
  expect(PropertyBinding.findNode(root, "arm")).toBe(low);
  for (const name of ["root", undefined, "", ".", root.uuid]) expect(PropertyBinding.findNode(root, name)).toBe(root);
  expect(PropertyBinding.findNode(root, high.uuid)).toBe(high);
  expect(PropertyBinding.findNode(root, "leg")).toBeNull();
  const skin = new SkinnedMesh();
  skin.add(named(new Object3D(), "hand"));
  skin.bind(new Skeleton([bone]));
  expect(PropertyBinding.findNode(skin, "hand")).toBe(bone);
});

test("a track moves what its name says", () => {
  const geometry = new BufferGeometry().setAttribute("position", new BufferAttribute(new Float32Array(9), 3));
  geometry.morphAttributes.position = ["smile", "frown"].map((name) => Object.assign(new BufferAttribute(new Float32Array(9), 3), { name }));
  const [skin, hair] = [new MeshStandardMaterial(), new MeshStandardMaterial({ map: new Texture() })];
  const face = named(new Mesh(geometry, [skin, hair]), "face");
  const hat = named(new Mesh(new BufferGeometry(), hair), "hat");
  const body = named(new SkinnedMesh(), "body");
  body.bind(new Skeleton([named(new Bone(), "neck"), named(new Bone(), "hand")]));
  const root = new Group().add(face, hat, body);

  play(root, three("face.position"));
  expect(face.position.toArray()).toEqual([1, 2, 3]);
  play(root, three("face.rotation"));
  expect([face.rotation.x, face.rotation.y, face.rotation.z]).toEqual([1, 2, 3]);
  play(root, number("face.scale[1]"));
  expect(face.scale.toArray()).toEqual([1, 1, 1]);
  play(root, number("face.scale[y]"));
  expect(face.scale.toArray()).toEqual([1, 5, 1]);
  play(root, new BooleanKeyframeTrack("hat.visible", [0], [false]));
  expect(hat.visible).toBe(false);

  play(root, number("face.morphTargetInfluences[frown]", 0.5));
  play(root, number("face.morphTargetInfluences[0]", 0.25));
  expect(face.morphTargetInfluences).toEqual([0.25, 0.5]);
  play(root, new NumberKeyframeTrack("face.morphTargetInfluences", [0], [0.75, 1]));
  expect(face.morphTargetInfluences).toEqual([0.75, 1]);

  play(root, number("face.material[1].opacity", 0.5));
  play(root, number("face.materials[0].opacity", 0.25));
  play(root, three("hat.material.color"));
  play(root, number("hat.map.rotation"));
  expect([skin.opacity, hair.opacity, hair.color.toArray(), hair.map!.rotation]).toEqual([0.25, 0.5, [1, 2, 3], 5]);

  play(root, three("body.bones[hand].position"));
  play(root, three("body.bones[0].scale"));
  expect(body.skeleton.bones[1]!.position.toArray()).toEqual([1, 2, 3]);
  expect(body.skeleton.bones[0]!.scale.toArray()).toEqual([1, 2, 3]);
  play(root, three(`${hat.uuid}.position`));
  expect(hat.position.toArray()).toEqual([1, 2, 3]);
  // The second number of a scale has no name of its own, so that one track has moved nothing.
  expect(warned.mock.calls).toEqual([['Azula.shader: the track "face.scale[1]" moves nothing, because scale has no "1".']]);
});

test("a matrix that is moved as a whole is used the way it is", () => {
  const thing = new Object3D();
  thing.matrixAutoUpdate = false;
  play(thing, new VectorKeyframeTrack(".matrix", [0], [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 7, 8, 9, 1]));
  thing.updateMatrixWorld();
  expect(thing.matrixWorld.elements.slice(12)).toEqual([7, 8, 9, 1]);
});

test.each<[name: string, why: string]>([
  ["leg.position", 'there is no "leg"'],
  ["arm.colour", "what it names has no colour"],
  ["arm.material.opacity", '"arm" has no material'],
  ["arm.bones[hand].position", '"arm" has no bones[hand]'],
  ["arm.morphTargetInfluences[0]", "what it names has no morphTargetInfluences"],
  ["arm.__proto__[x]", '"__proto__" must not be changed'],
  ["arm.constructor", '"constructor" must not be changed'],
  ["arm.userData[__proto__]", '"__proto__" must not be changed'],
])("%s moves nothing, and the console says why", (name, why) => {
  const root = new Group().add(named(new Object3D(), "arm"));
  play(root, number(name));
  expect(warned.mock.calls).toEqual([[`Azula.shader: the track "${name}" moves nothing, because ${why}.`]]);
});

/** Where lamps stand and what they shine at, and the bones of a figure, as lines. */
import { expect, test } from "bun:test";
import type { BufferAttribute, BufferGeometry } from "../core/geometry/index.ts";
import { CameraHelper, DirectionalLightHelper, HemisphereLightHelper, PointLightHelper, SkeletonHelper, SpotLightHelper } from "../core/helpers/index.ts";
import { Vector3 } from "../core/math/vector3.ts";
import { Bone, DirectionalLight, Group, HemisphereLight, Object3D, PerspectiveCamera, PointLight, Scene, SpotLight } from "../core/objects/index.ts";
import { Looker } from "./drawn.ts";

const near = (numbers: readonly number[], digits = 5) => numbers.map((n) => expect.closeTo(n, digits));
const v = (x: number, y: number, z: number) => new Vector3(x, y, z);
type Drawn = Object3D & { geometry: BufferGeometry };

/** Where the points of something are in the world, by the place that it had in the last picture. */
function points({ geometry, matrixWorld }: Drawn): Vector3[] {
  const position = geometry.getAttribute("position");
  return Array.from({ length: position.count }, (_, i) => new Vector3().fromBufferAttribute(position, i).applyMatrix4(matrixWorld));
}
/** Where a list of points has its middle. */
const middle = (list: Vector3[]) => list.reduce((sum, p) => sum.add(p), v(0, 0, 0)).divideScalar(list.length);

/** A light in a group that is itself somewhere, and turned. */
function stage<L extends Object3D>(light: L, helper: Object3D, target?: Object3D) {
  const group = new Group().add(light);
  group.position.set(2, 0, 0);
  group.rotation.y = Math.PI / 2;
  const scene = new Scene().add(group, helper);
  if (target) scene.add(target);
  const camera = new PerspectiveCamera(60, 1, 0.1, 5000);
  camera.position.z = 100;
  const looker = new Looker(scene, camera);
  looker.look();
  return { scene, group, look: () => looker.look().flat() };
}

test("a light from far away is a square, and a line to what it shines at", () => {
  const light = new DirectionalLight("red");
  light.position.set(0, 4, 0);
  light.target.position.set(2, 1, 4);
  const helper = new DirectionalLightHelper(light, 2);
  const { look } = stage(light, helper, light.target);
  const check = () => {
    look();
    helper.update();
    look();
    const [stands, shines] = [light.getWorldPosition(v(0, 0, 0)), light.target.getWorldPosition(v(0, 0, 0))];
    const [begin, end] = points(helper.targetLine);
    expect([...begin!.toArray(), ...end!.toArray()]).toEqual(near([...stands.toArray(), ...shines.toArray()]));
    const corners = points(helper.lightPlane).slice(0, 4);
    expect(middle(corners).toArray()).toEqual(near(stands.toArray()));
    expect(corners[0]!.distanceTo(corners[1]!)).toBeCloseTo(4, 5);
    // The square faces what the light shines at.
    for (const corner of corners) expect(corner.clone().sub(stands).dot(shines.clone().sub(stands))).toBeCloseTo(0, 4);
  };
  check();
  expect(helper.lightPlane.material.color.getHex()).toBe(0xff0000);
  light.position.set(1, 6, -2);
  light.target.position.x = -3;
  light.color.set("lime");
  check();
  expect(helper.targetLine.material.color.getHex()).toBe(0x00ff00);
  expect([helper.type, helper.light, helper.lightPlane.material.toneMapped, helper.lightPlane.material.fog]).toEqual([
    "DirectionalLightHelper",
    light,
    false,
    false,
  ]);
});

test("a spotlight is a cone as wide and as long as its light", () => {
  const light = new SpotLight("red", 1, 10, Math.PI / 4);
  light.position.set(0, 5, 0);
  light.target.position.set(2, -5, 0);
  const helper = new SpotLightHelper(light);
  const { look } = stage(light, helper, light.target);
  const cone = () => {
    look();
    helper.update();
    look();
    return points(helper.cone);
  };
  // It stands at (2, 5, 0) and shines straight down.
  const round = cone().slice(10);
  expect(round).toHaveLength(64);
  expect(middle(round).toArray()).toEqual(near([2, -5, 0], 2));
  for (const point of round) expect(point.distanceTo(v(2, -5, 0))).toBeCloseTo(10, 2);
  light.distance = 0;
  light.angle = 0.1;
  const far = cone().slice(10);
  expect(middle(far).y).toBeCloseTo(-995, 0);
  expect(far[0]!.distanceTo(middle(far))).toBeCloseTo(1000 * Math.tan(0.1), 1);
  expect([helper.type, helper.cone.material.color.getHex(), helper.cone.material.toneMapped]).toEqual(["SpotLightHelper", 0xff0000, false]);
});

test("a spotlight in a group can have its cone in there with it", () => {
  const light = new SpotLight("red", 1, 10, Math.PI / 4);
  light.position.set(0, 5, 0);
  const helper = new SpotLightHelper(light);
  const { group, look } = stage(light, new Object3D());
  group.add(helper);
  look();
  helper.update();
  look();
  expect(points(helper.cone)[0]!.toArray()).toEqual(near([2, 5, 0]));
});

test("the light of the sky has two halves, and the coloured one is on its side", () => {
  const light = new HemisphereLight("blue", "lime");
  light.position.set(0, 3, 0);
  const helper = new HemisphereLightHelper(light, 2);
  const [crystal] = helper.children as [Drawn];
  const scene = new Scene().add(light, helper);
  scene.updateMatrixWorld();
  helper.update();
  scene.updateMatrixWorld();
  const places = points(crystal);
  const colour = crystal.geometry.getAttribute("color");
  for (let i = 0; i < places.length; i += 2) {
    const high = (places[i]!.y + places[i + 1]!.y) / 2;
    expect([colour.getX(i), colour.getY(i), colour.getZ(i)]).toEqual(high > 3.01 ? [0, 0, 1] : [0, 1, 0]);
  }
  expect(Math.max(...places.map((p) => p.y))).toBeCloseTo(5, 5);
  expect([helper.type, helper.material.vertexColors, helper.material.toneMapped]).toEqual(["HemisphereLightHelper", true, false]);
});

test("a lamp is a small crystal that goes where the lamp goes", () => {
  const light = new PointLight("red");
  light.position.set(0, 1, 0);
  const helper = new PointLightHelper(light, 0.5);
  const { look } = stage(light, helper);
  for (const point of points(helper)) expect(point.distanceTo(v(2, 1, 0))).toBeCloseTo(0.5, 5);
  light.position.y = 7;
  look();
  for (const point of points(helper)) expect(point.distanceTo(v(2, 7, 0))).toBeCloseTo(0.5, 5);
  light.color.set("lime");
  expect(helper.material.color.getHex()).toBe(0xff0000);
  helper.update();
  expect([helper.type, helper.material.color.getHex(), helper.material.toneMapped]).toEqual(["PointLightHelper", 0x00ff00, false]);
});

test("a helper with a colour of its own keeps it, whatever the light does, and so does a copy", () => {
  const helpers = [
    new DirectionalLightHelper(new DirectionalLight("red"), 1, "white"),
    new HemisphereLightHelper(new HemisphereLight("red", "red"), 1, "white"),
    new PointLightHelper(new PointLight("red"), 1, "white"),
    new SpotLightHelper(new SpotLight("red"), "white"),
  ];
  for (const helper of helpers) {
    const copy = helper.clone();
    for (const one of [helper, copy]) {
      one.update();
      const colours = new Set<number>();
      one.traverse((part) => {
        if ("material" in part) colours.add((part as PointLightHelper).material.color.getHex());
      });
      expect([...colours]).toEqual([0xffffff]);
    }
    expect([copy.type, copy.light, copy.children.length]).toEqual([helper.type, helper.light, helper.children.length]);
  }
});

/** A hip, a knee two below it and a foot two below that. A hat hangs on the hip, and is no bone. */
function leg() {
  const [hip, knee, foot] = [new Bone(), new Bone(), new Bone()];
  const model = new Group().add(hip.add(new Object3D(), knee.add(foot)));
  knee.position.y = foot.position.y = -2;
  hip.position.y = 4;
  return { model, hip, knee, foot };
}

test("each bone is a line to the one that it hangs on", () => {
  const { model, hip, knee, foot } = leg();
  const helper = new SkeletonHelper(model);
  stage(model, helper);
  expect([helper.bones, helper.root, helper.type, helper.isSkeletonHelper]).toEqual([[hip, knee, foot], model, "SkeletonHelper", true]);
  expect(points(helper).flatMap((p) => p.toArray())).toEqual(near([2, 2, 0, 2, 4, 0, 2, 0, 0, 2, 2, 0]));
  expect([helper.material.depthTest, helper.material.toneMapped, helper.material.transparent]).toEqual([false, false, true]);
  const colour = helper.geometry.getAttribute("color");
  expect([...colour.array.slice(0, 6)]).toEqual([0, 0, 1, 0, 1, 0]);
  helper.setColors("red", "white");
  expect([...colour.array.slice(6, 12)]).toEqual([1, 0, 0, 1, 1, 1]);
});

test("the lines move with the bones in the same picture, not one later", () => {
  const { model, hip, knee, foot } = leg();
  const helper = new SkeletonHelper(model);
  const { look } = stage(model, helper);
  const position = helper.geometry.getAttribute("position") as BufferAttribute;
  const { version } = position;
  look();
  expect(position.version).toBe(version);
  hip.position.y = 6;
  knee.rotation.x = Math.PI / 2;
  model.position.y = 1;
  look();
  expect(position.version).toBeGreaterThan(version);
  const [kneeAt, hipAt, footAt, kneeAgain] = points(helper).map((p) => p.toArray());
  const world = (bone: Bone) => near(bone.getWorldPosition(v(0, 0, 0)).toArray());
  expect([kneeAt, hipAt, footAt, kneeAgain]).toEqual([world(knee), world(hip), world(foot), world(knee)]);
  expect(footAt).toEqual(near([0, 5, 0]));
  // What is behind the camera is not drawn, so its place has to be up to date as well.
  const { center, radius } = helper.geometry.boundingSphere!;
  for (const point of points(helper)) expect(point.applyMatrix4(model.matrixWorld.clone().invert()).distanceTo(center)).toBeLessThanOrEqual(radius + 1e-5);
});

test("no helper is a picture behind, even if it stands before what it shows", () => {
  const [light, eye, { model, knee }] = [new PointLight(), new PerspectiveCamera(), leg()];
  const helpers = [new PointLightHelper(light), new CameraHelper(eye), new SkeletonHelper(model)];
  const lamp = new Group().add(light);
  const camera = new PerspectiveCamera(60, 1, 0.1, 1000);
  camera.position.z = 50;
  const looker = new Looker(new Scene().add(...helpers, lamp, eye, model), camera);
  looker.look();
  lamp.position.y = 1;
  light.position.x = 5;
  eye.position.x = 6;
  model.position.x = 7;
  knee.position.y = -3;
  looker.look();
  expect(helpers.map((helper) => new Vector3().setFromMatrixPosition(helper.matrixWorld).toArray())).toEqual([
    [5, 1, 0],
    [6, 0, 0],
    [7, 0, 0],
  ]);
  expect(points(helpers[2]!)[0]!.toArray()).toEqual([7, 1, 0]);
});

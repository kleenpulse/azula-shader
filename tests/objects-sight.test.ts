/** Cameras, lights and their shadows, many copies of one mesh, and what of all that is in sight. */
import { expect, spyOn, test } from "bun:test";
import { BufferAttribute } from "../core/geometry/attribute.ts";
import { BufferGeometry } from "../core/geometry/geometry.ts";
import { MeshBasicMaterial } from "../core/materials/kinds.ts";
import { Color } from "../core/math/color.ts";
import { Euler } from "../core/math/euler.ts";
import { Frustum } from "../core/math/frustum.ts";
import { Matrix4 } from "../core/math/matrix4.ts";
import { Quaternion } from "../core/math/quaternion.ts";
import { Vector3 } from "../core/math/vector3.ts";
import { Camera, OrthographicCamera, PerspectiveCamera } from "../core/objects/camera.ts";
import { Group } from "../core/objects/group.ts";
import { InstancedMesh } from "../core/objects/instancedmesh.ts";
import { AmbientLight, DirectionalLight, HemisphereLight, PointLight, SpotLight } from "../core/objects/lights.ts";
import { Line, LineLoop, LineSegments } from "../core/objects/line.ts";
import { Mesh } from "../core/objects/mesh.ts";
import { Object3D } from "../core/objects/object3d.ts";
import { Points } from "../core/objects/points.ts";
import { WebGLRenderTarget } from "../core/textures/rendertarget.ts";

/** The numbers in these tests were worked out with three.js r188. */
const near = (numbers: readonly number[]) => numbers.map((n) => expect.closeTo(n, 9));

/** Where a camera moves and enlarges a picture, from the matrix: x and y, then z. */
const lens = ({ projectionMatrix: { elements: e } }: Camera) => [e[0], e[5], e[8], e[9], e[12], e[13], e[10], e[14]];

test("a camera with perspective", () => {
  expect(new PerspectiveCamera()).toMatchObject({ fov: 50, aspect: 1, near: 0.1, far: 2000, zoom: 1, view: null, filmGauge: 35, type: "PerspectiveCamera" });
  const c = new PerspectiveCamera(35, 16 / 9, 0.5, 80);
  expect(lens(c)).toEqual(near([1.784022076329, 3.171594802363, 0, 0, 0, 0, -1.012578616352, -1.006289308176]));
  expect(c.projectionMatrix.elements[11]).toBe(-1);
  c.zoom = 1.5;
  c.updateProjectionMatrix();
  expect(lens(c)).toEqual(near([2.676033114494, 4.757392203545, 0, 0, 0, 0, -1.012578616352, -1.006289308176]));
  // Its near end is −1 in the picture, its far end 1.
  const depth = (z: number) => new Vector3(0, 0, z).applyMatrix4(c.projectionMatrix).z;
  expect([depth(-0.5), depth(-80)]).toEqual(near([-1, 1]));
});

test("one tile of a larger picture", () => {
  const c = new PerspectiveCamera(35, 1, 0.5, 80);
  c.zoom = 1.5;
  c.setViewOffset(1920, 1080, 960, 540, 480, 270);
  // The proportions are those of the whole picture.
  expect(c.aspect).toBe(16 / 9);
  expect(lens(c)).toEqual(near([10.704132457976, 19.029568814179, 1, -1, 0, 0, -1.012578616352, -1.006289308176]));
  expect(c.projectionMatrixInverse.elements).toEqual(
    near([0.093421863372, 0, 0, 0, 0, 0.052549798146, 0, 0, 0, 0, 0, -0.99375, 0.093421863372, -0.052549798146, -1, 1.00625]),
  );
  // The lower right quarter shows what the whole picture shows there.
  const whole = new PerspectiveCamera(35, 2, 0.5, 80);
  const point = new Vector3(0.4, -0.3, -2);
  const at = point.clone().applyMatrix4(whole.projectionMatrix);
  const tile = whole.clone();
  tile.setViewOffset(800, 400, 400, 200, 400, 200);
  const seen = point.clone().applyMatrix4(tile.projectionMatrix);
  expect([at.x, at.y, at.z]).toEqual(near([0.5 + seen.x / 2, -0.5 + seen.y / 2, seen.z]));
  tile.clearViewOffset();
  expect(lens(tile)).toEqual(near(lens(whole)));
  expect(tile.view?.enabled).toBe(false);
});

test("a focal length in millimetres", () => {
  const c = new PerspectiveCamera(50, 16 / 9);
  c.setFocalLength(35);
  expect([c.fov, c.getFocalLength()]).toEqual(near([31.417275658031, 35]));
  expect(c.projectionMatrix.elements[5]).toBeCloseTo(1 / Math.tan((c.fov * Math.PI) / 360), 9);
  // The film stands upright for a picture that does.
  c.aspect = 0.5;
  c.setFocalLength(35);
  expect([c.fov, c.getFilmHeight()]).toEqual(near([53.130102354156, 35]));
});

test("a camera without perspective", () => {
  expect(new OrthographicCamera()).toMatchObject({ left: -1, right: 1, top: 1, bottom: -1, near: 0.1, far: 2000, zoom: 1, type: "OrthographicCamera" });
  const c = new OrthographicCamera(-4, 6, 3, -2, 1, 50);
  expect(lens(c)).toEqual(near([0.2, 0.4, 0, 0, -0.2, -0.2, -0.040816326531, -1.040816326531]));
  c.zoom = 2;
  c.updateProjectionMatrix();
  expect(lens(c)).toEqual(near([0.4, 0.8, 0, 0, -0.4, -0.4, -0.040816326531, -1.040816326531]));
  c.setViewOffset(1000, 500, 250, 100, 300, 200);
  expect(lens(c)).toEqual(near([1.333333333333, 2, 0, 0, -0.666666666667, -1.5, -0.040816326531, -1.040816326531]));
  expect(c.projectionMatrix.clone().multiply(c.projectionMatrixInverse).elements).toEqual(near(new Matrix4().elements));
});

test("a camera inside something enlarged sees the world in its true size", () => {
  const top = new Group();
  const c = new PerspectiveCamera();
  top.scale.setScalar(3);
  top.position.set(0, 0, 1);
  top.add(c);
  c.position.set(0, 0, 2);
  const thing = new Vector3(0, 1, 2);
  const seen = () => thing.clone().applyMatrix4(c.matrixWorldInverse).toArray();
  top.updateMatrixWorld();
  expect(seen()).toEqual(near([0, 1, -5]));
  // Both ways of bringing it up to date take the inverse along.
  c.position.set(0, 0, 3);
  expect(c.updateWorldMatrix(true, false)).toBe(true);
  expect(seen()).toEqual(near([0, 1, -8]));
  c.scale.setScalar(1 / 3);
  c.updateWorldMatrix(true, false);
  expect(seen()).toEqual(near([0, 1, -8]));
  // Stretched in one direction only, too.
  c.scale.setScalar(1);
  c.position.setScalar(0);
  top.position.setScalar(0);
  for (const stretch of [new Vector3(3, 1, 1), new Vector3(1, 3, 1), new Vector3(1, 1, 3)]) {
    top.scale.copy(stretch);
    top.updateMatrixWorld();
    expect(c.matrixWorldInverse.elements).toEqual(near(new Matrix4().elements));
  }
});

test("a camera looks along its −z", () => {
  const c = new PerspectiveCamera();
  expect(c.getWorldDirection(new Vector3()).toArray()).toEqual(near([0, 0, -1]));
  c.lookAt(5, 0, 0);
  expect(c.getWorldDirection(new Vector3()).toArray()).toEqual(near([1, 0, 0]));
  c.updateMatrixWorld();
  expect(new Vector3(5, 0, 0).applyMatrix4(c.matrixWorldInverse).toArray()).toEqual(near([0, 0, -5]));
});

test("what lights begin with", () => {
  expect(new AmbientLight()).toMatchObject({ isLight: true, isAmbientLight: true, type: "AmbientLight", intensity: 1, color: { r: 1, g: 1, b: 1 } });
  const sky = new HemisphereLight(0x0000ff, 0x00ff00, 2);
  expect(sky).toMatchObject({ isHemisphereLight: true, intensity: 2, color: { r: 0, b: 1 }, groundColor: { g: 1, b: 0 }, position: { x: 0, y: 1, z: 0 } });
  expect(new DirectionalLight("red", 3)).toMatchObject({ isDirectionalLight: true, intensity: 3, color: { r: 1, g: 0 }, position: { x: 0, y: 1, z: 0 } });
  const spot = { isSpotLight: true, intensity: 1, distance: 0, angle: Math.PI / 3, penumbra: 0, decay: 2, position: { x: 0, y: 1, z: 0 } };
  expect(new SpotLight()).toMatchObject(spot);
  expect(new SpotLight(undefined, 5, 6, 0.7, 0.8, 0)).toMatchObject({ ...spot, intensity: 5, distance: 6, angle: 0.7, penumbra: 0.8, decay: 0 });
  expect(new PointLight(0, 2, 3, 1)).toMatchObject({ isPointLight: true, intensity: 2, distance: 3, decay: 1, position: { x: 0, y: 0, z: 0 } });
  expect(new PointLight()).toMatchObject({ intensity: 1, distance: 0, decay: 2 });
  // Those with a direction shine from above from the start, without having been brought up to date.
  for (const light of [new HemisphereLight(), new DirectionalLight(), new SpotLight()]) expect(light.matrix.elements[13]).toBe(1);
});

test("strength in candela and in lumen", () => {
  const spot = new SpotLight(0xffffff, 2);
  expect(spot.power).toBeCloseTo(2 * Math.PI, 9);
  spot.power = 100;
  expect(spot.intensity).toBeCloseTo(100 / Math.PI, 9);
  const bulb = new PointLight(0xffffff, 2);
  expect(bulb.power).toBeCloseTo(8 * Math.PI, 9);
  bulb.power = 100;
  expect(bulb.intensity).toBeCloseTo(100 / (4 * Math.PI), 9);
});

test("what a light keeps for its shadow goes when it goes", () => {
  for (const light of [new SpotLight(), new DirectionalLight()]) {
    const gone: string[] = [];
    light.addEventListener("dispose", () => gone.push("light"));
    light.shadow.map = new WebGLRenderTarget(4, 4);
    light.shadow.map.addEventListener("dispose", () => gone.push("map"));
    light.dispose();
    expect(gone).toEqual(["light", "map"]);
  }
});

test("the shadow of the sun", () => {
  const sun = new DirectionalLight();
  const { shadow } = sun;
  expect(shadow.isDirectionalLightShadow).toBe(true);
  expect(shadow).toMatchObject({
    intensity: 1,
    bias: 0,
    normalBias: 0,
    radius: 1,
    map: null,
    autoUpdate: true,
    needsUpdate: false,
    mapSize: { x: 512, y: 512 },
  });
  expect(shadow.camera).toMatchObject({ left: -5, right: 5, top: 5, bottom: -5, near: 0.5, far: 500 });
  sun.position.set(3, 8, 5);
  sun.target.position.set(1, 0, -2);
  Object.assign(shadow.camera, { left: -12, right: 12, top: 8, bottom: -8, near: 1, far: 40 });
  shadow.camera.updateProjectionMatrix();
  sun.updateMatrixWorld();
  sun.target.updateMatrixWorld();
  shadow.updateMatrices(sun);
  expect(shadow.matrix.elements).toEqual(
    near([
      0.040063497818, -0.012698988629, -0.004741027318, 0, 0, 0.042065399835, -0.018964109273, 0, -0.011446713662, -0.044446460203, -0.016593595614, 0,
      0.437043074857, 0.423806068224, 0.223262908563, 1,
    ]),
  );
  // What the sun shines at is in the middle of its map.
  const { x, y } = new Vector3(1, 0, -2).applyMatrix4(shadow.matrix);
  expect([x, y]).toEqual(near([0.5, 0.5]));
  expect([shadow.getFrustum().containsPoint(new Vector3(1, 0, -2)), shadow.getFrustum().containsPoint(new Vector3(40, 0, 0))]).toEqual([true, false]);
});

test("the shadow of a lamp takes the shape of its cone", () => {
  const lamp = new SpotLight(0xffffff, 1, 30, 0.4);
  const { shadow } = lamp;
  expect(shadow.isSpotLightShadow).toBe(true);
  expect(shadow.camera).toMatchObject({ fov: 50, aspect: 1, near: 0.5, far: 500 });
  lamp.position.set(-2, 6, 1);
  lamp.target.position.set(0.5, 0.2, -3);
  shadow.mapSize.set(1024, 512);
  const room = new Group().add(lamp, lamp.target);
  room.updateMatrixWorld();
  shadow.updateMatrices(lamp);
  const { fov, aspect, far } = shadow.camera;
  expect([fov, aspect, far]).toEqual(near([45.836623610466, 2, 30]));
  expect(shadow.matrix.elements).toEqual(
    near([
      0.668628723927, 0.653473082252, 0.340073031316, 0.33440514746, -0.387909971054, 0.358263740298, -0.788969432652, -0.775819942108, 0.045867225905,
      -1.045556931603, -0.544116850105, -0.535048235937, 3.618850048275, 0.202920654318, 5.44960493238, 5.858778183507,
    ]),
  );
  expect([shadow.getFrustum().containsPoint(new Vector3(0.5, 0.2, -3)), shadow.getFrustum().containsPoint(new Vector3(-2, 9, 1))]).toEqual([true, false]);
  // The whole room moves, and the light goes on shining at the same thing in it.
  room.position.set(5, 0, 0);
  room.updateMatrixWorld();
  shadow.updateMatrices(lamp);
  const { x, y } = new Vector3(5.5, 0.2, -3).applyMatrix4(shadow.matrix);
  expect([x, y]).toEqual(near([0.5, 0.5]));
  // Without an end of its own, the light reaches as far as its camera has been told.
  lamp.distance = 0;
  shadow.camera.far = 70;
  shadow.updateMatrices(lamp);
  expect(shadow.camera.far).toBe(70);
});

test.each<[what: string, change: (lamp: SpotLight) => unknown, seen: [fov: number, aspect: number, far: number]]>([
  ["its angle", (lamp) => (lamp.angle = 0.2), [22.918311805233, 1, 40]],
  ["its distance", (lamp) => (lamp.distance = 60), [45.836623610466, 1, 60]],
  ["the shape of its map", (lamp) => (lamp.shadow.mapSize.x = 1024), [45.836623610466, 2, 40]],
  ["nothing", () => {}, [45.836623610466, 1, 40]],
])("a lamp changes %s, and the camera of its shadow follows", (what, change, [fov, aspect, far]) => {
  const lamp = new SpotLight(0xffffff, 1, 40, 0.4);
  const { shadow } = lamp;
  shadow.updateMatrices(lamp);
  const told = spyOn(shadow.camera, "updateProjectionMatrix");
  change(lamp);
  shadow.updateMatrices(lamp);
  expect(told).toHaveBeenCalledTimes(what === "nothing" ? 0 : 1);
  expect([shadow.camera.fov, shadow.camera.aspect, shadow.camera.far]).toEqual(near([fov, aspect, far]));
  expect(shadow.camera.projectionMatrix.elements).toEqual(near(new PerspectiveCamera(fov, aspect, 0.5, far).projectionMatrix.elements));
});

const corners = () => new BufferGeometry().setAttribute("position", new BufferAttribute(new Float32Array([-1, 0, 0, 1, 0, 0, 0, 2, 0, 0, 0, 0.5]), 3));

/** Three of them: one where the mesh is, one farther to the right, one below that is larger and lies on its side. */
function three() {
  const mesh = new InstancedMesh(corners(), new MeshBasicMaterial(), 3);
  mesh.setMatrixAt(1, new Matrix4().makeTranslation(10, 0, 0));
  const lying = new Quaternion().setFromEuler(new Euler(0, 0, Math.PI / 2));
  mesh.setMatrixAt(2, new Matrix4().compose(new Vector3(0, -4, 6), lying, new Vector3(3, 3, 3)));
  return mesh;
}
const volumes = (mesh: InstancedMesh) => {
  mesh.computeBoundingBox();
  mesh.computeBoundingSphere();
  const { min, max } = mesh.boundingBox!;
  const { center, radius } = mesh.boundingSphere!;
  return { box: [...min.toArray(), ...max.toArray()], ball: [...center.toArray(), radius] };
};

test("many copies of one mesh", () => {
  const mesh = three();
  expect(mesh).toMatchObject({ isMesh: true, isInstancedMesh: true, type: "Mesh", count: 3, instanceColor: null, boundingBox: null, boundingSphere: null });
  expect(mesh.getMatrixAt(0, new Matrix4().makeScale(9, 9, 9))).toEqual(new Matrix4());
  expect(mesh.getMatrixAt(1, new Matrix4()).elements[12]).toBe(10);
  expect([mesh.instanceMatrix.count, mesh.instanceMatrix.itemSize]).toEqual([3, 16]);

  expect(mesh.getColorAt(1, new Color(0, 0, 0)).toArray()).toEqual([1, 1, 1]);
  mesh.setColorAt(1, new Color(0.5, 0.25, 0));
  // The others stay white, which leaves the colour of the material alone.
  expect(Array.from(mesh.instanceColor!.array)).toEqual([1, 1, 1, 0.5, 0.25, 0, 1, 1, 1]);
  expect(mesh.getColorAt(1, new Color()).toArray()).toEqual([0.5, 0.25, 0]);
});

test("the space that all copies take up", () => {
  const mesh = three();
  expect(volumes(mesh)).toEqual({ box: near([-6, -7, 0, 11, 2, 7.5]), ball: near([1.742890049043, -1.035693719348, 2.896401835152, 11.100500941964]) });
  const { boundingBox, boundingSphere } = mesh;
  // Those that are not drawn take up none.
  mesh.count = 2;
  expect(volumes(mesh)).toEqual({ box: near([-1, 0, 0, 11, 2, 0.5]), ball: near([5, 1, 0.25, 6.436140661635]) });
  expect([mesh.boundingBox, mesh.boundingSphere]).toEqual([boundingBox, boundingSphere]);
  expect(mesh.boundingBox).toBe(boundingBox);
});

/** What a camera in the middle sees, looking along −z. */
const sight = () => new Frustum().setFromProjectionMatrix(new PerspectiveCamera(90, 1, 1, 50).projectionMatrix);
const placed = <T extends Object3D>(o: T, x: number, z: number): T => {
  o.position.set(x, 0, z);
  o.updateMatrixWorld();
  return o;
};

const KINDS: [name: string, Kind: new (geometry: BufferGeometry) => Object3D][] = Object.entries({ Mesh, Points, Line, LineSegments, LineLoop });
test.each(KINDS)("%s in and out of sight", (_, Kind) => {
  const o = new Kind(corners());
  const seen = (x: number, z: number) => placed(o, x, z).intersectsFrustum(sight());
  expect([seen(0, -10), seen(0, 10), seen(30, -10), seen(0, -60)]).toEqual([true, false, false, false]);
  // Half in is in. The edge of the picture is at 10, and the ball around it has a radius of 1.44.
  expect([seen(11, -10), seen(13, -10)]).toEqual([true, false]);
  o.scale.setScalar(3);
  expect(seen(13, -10)).toBe(true);
});

test("copies are in sight if one of them is", () => {
  const mesh = new InstancedMesh(corners(), undefined, 2);
  mesh.setMatrixAt(1, new Matrix4().makeTranslation(-30, 0, 0));
  expect(placed(mesh, 30, -10).intersectsFrustum(sight())).toBe(true);
  // Its ball is kept until somebody throws it away.
  mesh.setMatrixAt(1, new Matrix4());
  expect(mesh.intersectsFrustum(sight())).toBe(true);
  mesh.boundingSphere = null;
  expect(mesh.intersectsFrustum(sight())).toBe(false);
});

test("what has no shape is never out of sight", () => {
  for (const o of [new Object3D(), new Group(), new SpotLight()]) expect(placed(o, 0, 100).intersectsFrustum(sight())).toBe(true);
});

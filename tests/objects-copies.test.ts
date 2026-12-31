/** What a copy takes along, what it shares, and what it gets of its own. */
import { expect, test } from "bun:test";
import { BufferAttribute } from "../core/geometry/attribute.ts";
import { BufferGeometry } from "../core/geometry/geometry.ts";
import { MeshBasicMaterial } from "../core/materials/kinds.ts";
import type { Material } from "../core/materials/material.ts";
import { ShaderMaterial } from "../core/materials/shader.ts";
import { Color } from "../core/math/color.ts";
import { Matrix4 } from "../core/math/matrix4.ts";
import { Camera, OrthographicCamera, PerspectiveCamera } from "../core/objects/camera.ts";
import { Fog, FogExp2 } from "../core/objects/fog.ts";
import { Group } from "../core/objects/group.ts";
import { InstancedMesh } from "../core/objects/instancedmesh.ts";
import { AmbientLight, DirectionalLight, HemisphereLight, PointLight, SpotLight } from "../core/objects/lights.ts";
import { Line, LineLoop, LineSegments } from "../core/objects/line.ts";
import { Mesh } from "../core/objects/mesh.ts";
import { Object3D } from "../core/objects/object3d.ts";
import { Points } from "../core/objects/points.ts";
import { Scene } from "../core/objects/scene.ts";
import { WebGLRenderTarget } from "../core/textures/rendertarget.ts";
import { Texture } from "../core/textures/texture.ts";

const near = (numbers: readonly number[]) => numbers.map((n) => expect.closeTo(n, 9));
const named = (name: string, ...inside: Object3D[]) => {
  const o = new Object3D().add(...inside);
  o.name = name;
  return o;
};
const corners = () => new BufferGeometry().setAttribute("position", new BufferAttribute(new Float32Array([-1, 0, 0, 1, 0, 0, 0, 2, 0]), 3));

test("a copy takes everything along but who it is and where it hangs", () => {
  const o = named("lamp", named("bulb"), named("shade"));
  o.up.set(0, 0, 1);
  o.position.set(1, 2, 3);
  o.rotation.set(0.1, 0.2, 0.3, "ZXY");
  o.scale.set(4, 5, 6);
  Object.assign(o, { matrixAutoUpdate: false, matrixWorldAutoUpdate: false, visible: false, castShadow: true, receiveShadow: true, frustumCulled: false });
  o.renderOrder = 7;
  o.layers.set(3);
  o.userData = { kind: { of: "lamp" } };
  new Group().add(o);
  o.updateMatrix();
  o.matrixWorld.makeTranslation(7, 8, 9);
  const c = o.clone();
  expect(c.children.map((child) => [child.name, child.parent === c])).toEqual([
    ["bulb", true],
    ["shade", true],
  ]);
  expect(c.children[0]).not.toBe(o.children[0]);
  expect(c.parent).toBeNull();
  expect(c.id).not.toBe(o.id);
  expect(c.uuid).not.toBe(o.uuid);
  for (const key of ["up", "position", "scale", "matrix", "matrixWorld", "layers", "userData"] as const) {
    expect(c[key], key).toEqual(o[key]);
    expect(c[key], key).not.toBe(o[key]);
  }
  expect(c.quaternion.toArray()).toEqual(o.quaternion.toArray());
  expect([c.rotation.x, c.rotation.y, c.rotation.z, c.rotation.order]).toEqual([...near([0.1, 0.2, 0.3]), "ZXY"]);
  const plain = ["name", "type", "matrixAutoUpdate", "matrixWorldAutoUpdate", "matrixWorldNeedsUpdate", "visible", "castShadow", "receiveShadow"] as const;
  for (const key of [...plain, "frustumCulled", "renderOrder"] as const) expect(c[key], key).toBe(o[key]);
  c.rotation.x = 1;
  expect(o.rotation.x).toBeCloseTo(0.1, 9);
  expect(c.quaternion.equals(o.quaternion)).toBe(false);
  expect(o.clone(false).children).toEqual([]);
  // What is copied into something comes on top of what is in there already.
  const both = new Group().add(named("before"));
  both.copy(o);
  expect(both.children.map((child) => child.name)).toEqual(["before", "bulb", "shade"]);
});

test.each<[name: string, make: () => Object3D, flags: string[], type?: string]>([
  ["Object3D", () => new Object3D(), []],
  ["Group", () => new Group(), ["isGroup"]],
  ["Scene", () => new Scene(), ["isScene"]],
  ["Mesh", () => new Mesh(), ["isMesh"]],
  ["InstancedMesh", () => new InstancedMesh(undefined, undefined, 2), ["isInstancedMesh", "isMesh"], "Mesh"],
  ["Points", () => new Points(), ["isPoints"]],
  ["Line", () => new Line(), ["isLine"]],
  ["LineSegments", () => new LineSegments(), ["isLine", "isLineSegments"]],
  ["LineLoop", () => new LineLoop(), ["isLine", "isLineLoop"]],
  ["Camera", () => new Camera(), ["isCamera"]],
  ["PerspectiveCamera", () => new PerspectiveCamera(), ["isCamera", "isPerspectiveCamera"]],
  ["OrthographicCamera", () => new OrthographicCamera(), ["isCamera", "isOrthographicCamera"]],
  ["AmbientLight", () => new AmbientLight(), ["isAmbientLight", "isLight"]],
  ["HemisphereLight", () => new HemisphereLight(), ["isHemisphereLight", "isLight"]],
  ["DirectionalLight", () => new DirectionalLight(), ["isDirectionalLight", "isLight"]],
  ["SpotLight", () => new SpotLight(), ["isLight", "isSpotLight"]],
  ["PointLight", () => new PointLight(), ["isLight", "isPointLight"]],
])("%s: how to tell it, what it begins with, and what its copy has", (name, make, flags, type = name) => {
  const o = make();
  const isKind = Object.keys(o).filter((key) => /^is[A-Z]/.test(key) && o[key as keyof Object3D] === true);
  expect(isKind.sort()).toEqual([...flags, "isObject3D"].sort());
  const plain = { type, name: "", parent: null, children: [], visible: true, castShadow: false, receiveShadow: false, frustumCulled: true, renderOrder: 0 };
  expect(o).toMatchObject({ ...plain, matrixAutoUpdate: true, matrixWorldAutoUpdate: true, matrixWorldNeedsUpdate: o.position.y === 1, userData: {} });
  expect([o.scale.toArray(), o.up.toArray(), o.layers.mask]).toEqual([[1, 1, 1], [0, 1, 0], 1]);
  o.name = "one of many";
  o.position.set(1, 2, 3);
  o.add(new Object3D());
  const c = o.clone();
  expect([c.constructor, c.type, c.name, c.position.toArray(), c.children.length]).toEqual([o.constructor, type, "one of many", [1, 2, 3], 1]);
});

type Kind = new (geometry?: BufferGeometry, material?: Material | Material[]) => Mesh | Points | Line;
test.each<[type: string, Kind: Kind, flag: string]>([
  ["Mesh", Mesh, "isMesh"],
  ["Points", Points, "isPoints"],
  ["Line", Line, "isLine"],
  ["LineSegments", LineSegments, "isLineSegments"],
  ["LineLoop", LineLoop, "isLineLoop"],
])("%s: a copy is of the same kind and shares geometry and material", (type, Kind, flag) => {
  const geometry = corners();
  const material = new MeshBasicMaterial();
  const one = new Kind(geometry, material);
  const c = one.clone();
  expect(c).toBeInstanceOf(Kind);
  expect([c.type, flag in c, c.geometry, c.material]).toEqual([type, true, geometry, material]);
  const several = new Kind(geometry, [material, material]);
  expect(several.clone().material).toEqual([material, material]);
  expect(several.clone().material).not.toBe(several.material);
  expect(new Kind().geometry.isBufferGeometry).toBe(true);
  expect(new Kind().geometry).not.toBe(new Kind().geometry);
});

test("the type of a mesh knows its geometry and its material", () => {
  const water: Mesh<BufferGeometry, ShaderMaterial> = new Mesh(new BufferGeometry(), new ShaderMaterial({ uniforms: { uTime: { value: 1 } } }));
  water.material.uniforms.uTime!.value = 2;
  water.onBeforeRender = (_renderer, scene, camera) => void (water.visible = camera.layers.test(scene.layers));
  const mesh: Mesh = water;
  const things: Object3D[] = [mesh, new Group()];
  expect(things[0]).toBe(water);
});

test("a scene and its fog", () => {
  const scene = new Scene();
  expect(scene).toMatchObject({ background: null, environment: null, environmentIntensity: 1, fog: null, overrideMaterial: null });
  scene.background = new Color(0.1, 0.2, 0.3);
  scene.environment = new Texture();
  scene.environmentIntensity = 0.5;
  scene.environmentRotation.y = 1;
  scene.fog = new Fog(0xff0000, 2);
  scene.overrideMaterial = new MeshBasicMaterial({ color: 0x00ff00 });
  const c = scene.clone();
  expect([c.background, c.fog, c.environmentIntensity, c.environmentRotation.y]).toEqual([scene.background, scene.fog, 0.5, 1]);
  expect(c.background).not.toBe(scene.background);
  expect(c.fog).not.toBe(scene.fog);
  expect(c.fog!.color.getHex()).toBe(0xff0000);
  expect(c.overrideMaterial).not.toBe(scene.overrideMaterial);
  expect((c.overrideMaterial as MeshBasicMaterial).color.getHex()).toBe(0x00ff00);
  // Surroundings may be a picture that the graphics card has drawn. A copy of that would be empty.
  expect(c.environment).toBe(scene.environment);
  expect(new Fog(0)).toMatchObject({ isFog: true, near: 1, far: 1000, name: "" });
  expect(new FogExp2(0)).toMatchObject({ isFogExp2: true, density: 0.00025 });
  const air = new FogExp2(0x808080, 0.1).clone();
  expect([air.color.getHex(), air.density]).toEqual([0x808080, 0.1]);
});

test.each<[kind: string, make: () => PerspectiveCamera | OrthographicCamera, own: object]>([
  ["perspective", () => new PerspectiveCamera(35, 2, 0.5, 80), { fov: 35, aspect: 2, filmGauge: 24 }],
  ["no perspective", () => new OrthographicCamera(-4, 6, 3, -2, 0.5, 80), { left: -4, right: 6, top: 3, bottom: -2 }],
])("a copy of a camera with %s", (_, make, own) => {
  const c = make();
  if (c instanceof PerspectiveCamera) c.filmGauge = 24;
  c.zoom = 3;
  c.position.set(1, 2, 3);
  c.add(new Object3D());
  c.setViewOffset(200, 100, 0, 0, 50, 50);
  c.updateMatrixWorld();
  for (const copy of [c.clone(), new (c.constructor as new () => typeof c)().copy(c as never, false)]) {
    expect(copy).toMatchObject({ ...own, zoom: 3, near: 0.5, far: 80 });
    expect(copy.view).toEqual(c.view);
    expect(copy.view).not.toBe(c.view);
    for (const key of ["matrixWorldInverse", "projectionMatrix", "projectionMatrixInverse"] as const) {
      expect(copy[key]).toEqual(c[key]);
      expect(copy[key]).not.toBe(c[key]);
    }
  }
  expect(c.clone().children.length).toBe(1);
  expect(make().clone().view).toBeNull();
});

test("a copy of a light has a target and a shadow of its own", () => {
  const spot = new SpotLight(0x808080, 5, 6, 0.7, 0.8, 1);
  spot.target.position.set(1, 2, 3);
  spot.map = new Texture();
  Object.assign(spot.shadow, { intensity: 0.5, bias: -0.001, normalBias: 0.02, radius: 6, focus: 0.5, aspect: 2, autoUpdate: false, needsUpdate: true });
  spot.shadow.mapSize.set(2048, 1024);
  spot.shadow.camera.near = 2;
  spot.shadow.map = new WebGLRenderTarget(2048, 1024);
  const c = spot.clone();
  expect(c).toMatchObject({ intensity: 5, distance: 6, angle: 0.7, penumbra: 0.8, decay: 1 });
  expect(c.map).toBe(spot.map);
  expect(c.color).toEqual(spot.color);
  expect(c.target).not.toBe(spot.target);
  expect(c.target.position.toArray()).toEqual([1, 2, 3]);
  expect(c.shadow).not.toBe(spot.shadow);
  expect(c.shadow).toMatchObject({
    intensity: 0.5,
    bias: -0.001,
    normalBias: 0.02,
    radius: 6,
    focus: 0.5,
    aspect: 2,
    autoUpdate: false,
    needsUpdate: true,
    map: null,
  });
  expect(c.shadow.mapSize.toArray()).toEqual([2048, 1024]);
  expect(c.shadow.camera).not.toBe(spot.shadow.camera);
  expect(c.shadow.camera.near).toBe(2);
  const sky = new HemisphereLight(0xff0000, 0x00ff00).clone();
  expect([sky.color.getHex(), sky.groundColor.getHex()]).toEqual([0xff0000, 0x00ff00]);
  expect(new PointLight(0xff0000, 1, 9, 1).clone()).toMatchObject({ distance: 9, decay: 1 });
  const sun = new DirectionalLight();
  sun.target.position.set(4, 5, 6);
  sun.shadow.camera.right = 9;
  const other = sun.clone();
  expect([other.target.position.toArray(), other.shadow.camera.right]).toEqual([[4, 5, 6], 9]);
  expect([other.target === sun.target, other.shadow === sun.shadow, other.shadow.camera === sun.shadow.camera]).toEqual([false, false, false]);
});

test("a copy of many copies", () => {
  const mesh = new InstancedMesh(corners(), new MeshBasicMaterial(), 3);
  mesh.setMatrixAt(1, new Matrix4().makeTranslation(10, 0, 0));
  mesh.setColorAt(0, new Color(1, 0, 0));
  mesh.count = 2;
  mesh.computeBoundingBox();
  mesh.computeBoundingSphere();
  const c = mesh.clone();
  expect([c.count, c.instanceMatrix.count]).toEqual([2, 3]);
  for (const key of ["instanceMatrix", "instanceColor"] as const) {
    expect(Array.from(c[key]!.array)).toEqual(Array.from(mesh[key]!.array));
    expect(c[key]!.array).not.toBe(mesh[key]!.array);
  }
  for (const key of ["boundingBox", "boundingSphere"] as const) {
    expect(c[key]).toEqual(mesh[key]);
    expect(c[key]).not.toBe(mesh[key]);
  }
  expect(new InstancedMesh(corners(), undefined, 2).clone()).toMatchObject({ count: 2, instanceColor: null, boundingBox: null, boundingSphere: null });
});

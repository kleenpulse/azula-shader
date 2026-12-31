/** A whole scene as JSON: what is written comes back as it was, and what several things share is still shared. */
import { afterAll, beforeEach, expect, spyOn, test } from "bun:test";
import * as A from "../index.ts";

const warned = spyOn(console, "warn");
beforeEach(() => void warned.mockClear().mockImplementation(() => {}));
afterAll(() => warned.mockRestore());

type Loose = Record<string, any>; // eslint-disable-line
/** As it is when it comes out of a file. */
const filed = (thing: { toJSON(): object }): Loose => JSON.parse(JSON.stringify(thing));
const there = <T extends A.Object3D>(object: T): T => new A.ObjectLoader().parse(filed(object)) as T;
/** Taking a matrix apart and putting it together again changes the last digit now and then. */
const rounded = (thing: object): Loose =>
  JSON.parse(JSON.stringify(thing), (_, value) => (typeof value === "number" ? Math.round(value * 1e9) / 1e9 + 0 : value));
/** Reads something back and sees whether it would be written in the same way again. */
function same<T extends A.Object3D>(object: T): T {
  const again = there(object);
  expect(rounded(again)).toEqual(rounded(object));
  return again;
}

const dots = () => Object.assign(new A.DataTexture(new Uint8Array([255, 0, 0, 255, 0, 255, 0, 255]), 2, 1), { name: "dots", wrapS: A.RepeatWrapping });
const mesh = (geometry: A.BufferGeometry = new A.BoxGeometry(1, 2, 3), material: A.Material | A.Material[] = new A.MeshStandardMaterial()) =>
  new A.Mesh(geometry, material);

test("a scene comes back with its air, its surroundings and what somebody wanted to remember", () => {
  const scene = new A.Scene();
  scene.background = new A.Color(0x336699);
  scene.environment = Object.assign(dots(), { mapping: A.EquirectangularReflectionMapping });
  scene.fog = Object.assign(new A.Fog(0xabcdef, 2, 80), { name: "mist" });
  scene.overrideMaterial = new A.MeshNormalMaterial();
  Object.assign(scene, { name: "world", backgroundBlurriness: 0.2, backgroundIntensity: 2, environmentIntensity: 3 });
  scene.backgroundRotation.set(1, 2, 3, "YXZ");
  scene.environmentRotation.set(3, 2, 1);
  scene.userData = { made: "by hand", list: [1, { deep: true }] };
  const again = same(scene);
  expect(again).toBeInstanceOf(A.Scene);
  expect((again.background as A.Color).getHex()).toBe(0x336699);
  expect(again.environment!.image).toEqual({ data: new Uint8Array([255, 0, 0, 255, 0, 255, 0, 255]), width: 2, height: 1 });
  expect(again.fog).toMatchObject({ isFog: true, near: 2, far: 80, name: "mist" });
  expect(again.overrideMaterial).toBeInstanceOf(A.MeshNormalMaterial);
  expect(again.backgroundRotation.order).toBe("YXZ");
  expect(again.userData).toEqual(scene.userData);
  // The same picture for both, and the other kind of fog.
  scene.fog = new A.FogExp2(0x123456, 0.02);
  scene.background = scene.environment;
  const other = same(scene);
  expect(other.background).toBeInstanceOf(A.DataTexture);
  expect(other.background).toBe(other.environment!);
  expect(other.fog).toMatchObject({ isFogExp2: true, density: 0.02 });
});

test("things in groups come back where they were, whoever is inside whom", () => {
  const scene = new A.Scene();
  const car = Object.assign(new A.Group(), { name: "car" });
  const wheel = Object.assign(mesh(), { name: "wheel", castShadow: true, receiveShadow: true, visible: false, frustumCulled: false, renderOrder: 3 });
  car.position.set(1, 2, 3);
  car.rotation.set(0.1, 0.2, 0.3);
  wheel.position.x = 5;
  wheel.scale.set(1, 2, 3);
  wheel.layers.set(4);
  wheel.up.set(0, 0, 1);
  wheel.pivot = new A.Vector3(1, 1, 1);
  wheel.static = true;
  scene.add(car.add(wheel, new A.Object3D()));
  const again = same(scene);
  const found = again.getObjectByName("wheel") as A.Mesh;
  expect(found.parent).toBe(again.getObjectByName("car")!);
  expect(rounded(found.matrixWorld.elements)).toEqual(rounded(wheel.matrixWorld.elements));
  expect(found).toMatchObject({ castShadow: true, receiveShadow: true, visible: false, frustumCulled: false, renderOrder: 3, static: true });
  expect([found.layers.mask, found.up.z, found.pivot!.x]).toEqual([16, 1, 1]);
});

test("nobody has to ask for the matrices before something is written", () => {
  const scene = new A.Scene();
  const box = mesh();
  box.position.set(1, 2, 3);
  scene.add(box);
  const { object } = scene.toJSON();
  expect(object.children[0].matrix.slice(12, 15)).toEqual([1, 2, 3]);
});

test("an object that keeps the matrix it was given has a place, a turn and a size as well when it comes back", () => {
  const box = mesh();
  box.matrixAutoUpdate = false;
  box.matrix.makeTranslation(4, 5, 6).multiply(new A.Matrix4().makeShear(0.1, 0, 0, 0, 0, 0));
  const again = same(box);
  expect(again.matrixAutoUpdate).toBe(false);
  expect(again.matrix.elements).toEqual(box.matrix.elements);
  expect(again.position.toArray()).toEqual([4, 5, 6]);
});

test("the order of a turn, a mirrored thing and one of no size come back as they were", () => {
  const scene = new A.Scene();
  const [turned, mirrored, gone] = [mesh(), mesh(), mesh()];
  turned.rotation.set(0.4, 0.5, 0.6, "ZYX");
  mirrored.rotation.y = 1;
  mirrored.scale.set(1, -2, -3);
  gone.rotation.z = 1;
  gone.scale.set(0, 1, 0);
  scene.add(turned, mirrored, gone);
  const [a, b, c] = same(scene).children;
  expect([a!.rotation.x, a!.rotation.y, a!.rotation.z].map((angle) => Math.round(angle * 1e9) / 1e9)).toEqual([0.4, 0.5, 0.6]);
  expect(a!.rotation.order).toBe("ZYX");
  expect([b!.scale.toArray(), b!.rotation.y.toFixed(9)]).toEqual([[1, -2, -3], "1.000000000"]);
  expect([c!.scale.toArray(), c!.rotation.z.toFixed(9)]).toEqual([[0, 1, 0], "1.000000000"]);
});

test("what several things share is written once, and is one thing again afterwards", () => {
  const picture = dots();
  const [box, paint] = [new A.BoxGeometry(), new A.MeshStandardMaterial({ map: picture })];
  // Another texture with the same picture.
  const wide = picture.clone();
  wide.repeat.set(4, 1);
  const lines = new A.LineBasicMaterial();
  const scene = new A.Scene();
  scene.add(mesh(box, paint), mesh(box, paint), mesh(box, [paint, new A.MeshBasicMaterial({ map: wide })]), new A.LineSegments(box, lines));
  const json = filed(scene);
  expect([json.geometries.length, json.materials.length, json.textures.length, json.images.length]).toEqual([1, 3, 2, 1]);
  const [a, b, c, d] = same(scene).children as [A.Mesh, A.Mesh, A.Mesh<A.BufferGeometry, A.MeshStandardMaterial[]>, A.LineSegments];
  expect([b.geometry, c.geometry, d.geometry]).toEqual([a.geometry, a.geometry, a.geometry]);
  expect(b.geometry).toBe(a.geometry);
  expect(c.material[0] as unknown).toBe(a.material);
  expect(c.material[1]!.map!.image).toBe((a.material as A.MeshStandardMaterial).map!.image);
  expect(d).toBeInstanceOf(A.LineSegments);
});

test("every kind of light comes back with its shadow and what it shines at", () => {
  const scene = new A.Scene();
  const aim = Object.assign(new A.Object3D(), { name: "aim" });
  const sun = new A.DirectionalLight(0xffeedd, 3);
  sun.target = aim;
  sun.castShadow = true;
  Object.assign(sun.shadow, { bias: -0.001, normalBias: 0.02, radius: 3, intensity: 0.5 });
  sun.shadow.mapSize.set(1024, 2048);
  Object.assign(sun.shadow.camera, { left: -20, right: 21, near: 1 });
  const spot = Object.assign(new A.SpotLight(0x112233, 5, 30, 0.4, 0.3, 1.5), { map: dots() });
  spot.target.position.set(7, 8, 9);
  const bulb = new A.PointLight(0x445566, 4, 20, 1.2);
  bulb.shadow.camera.near = 0.2;
  const probe = new A.LightProbe(new A.SphericalHarmonics3().fromArray(Array.from({ length: 27 }, (_, i) => i / 10)), 0.7);
  scene.add(aim, sun, spot, bulb, new A.PointLight(), new A.AmbientLight(0x222222, 0.3), new A.HemisphereLight(0x0000ff, 0x00ff00, 0.6));
  scene.add(new A.RectAreaLight(0x778899, 6, 3, 1.5), probe);
  const [, a, b, c, plain, d, e, f, g] = same(scene).children as [
    A.Object3D,
    A.DirectionalLight,
    A.SpotLight,
    A.PointLight,
    A.PointLight,
    A.AmbientLight,
    A.HemisphereLight,
    A.RectAreaLight,
    A.LightProbe,
  ];
  expect(a.target.name).toBe("aim");
  expect(a.target.parent).toBe(a.parent);
  expect(a.shadow).toMatchObject({ bias: -0.001, normalBias: 0.02, radius: 3, intensity: 0.5 });
  expect(a.shadow.camera).toMatchObject({ left: -20, right: 21, near: 1 });
  expect(a.shadow.mapSize.toArray()).toEqual([1024, 2048]);
  expect(b).toMatchObject({ intensity: 5, distance: 30, angle: 0.4, penumbra: 0.3, decay: 1.5 });
  // It was not in the scene, so nobody else could say where it is.
  expect(b.target.position.toArray()).toEqual([7, 8, 9]);
  expect((b as Loose).map.image.width).toBe(2);
  expect(c.shadow.camera.near).toBe(0.2);
  expect(plain).toBeInstanceOf(A.PointLight);
  expect([d.intensity, e.groundColor.getHex()]).toEqual([0.3, 0x00ff00]);
  expect(f).toBeInstanceOf(A.RectAreaLight);
  expect([f.color.getHex(), f.intensity, f.width, f.height]).toEqual([0x778899, 6, 3, 1.5]);
  expect(g).toBeInstanceOf(A.LightProbe);
  expect([g.intensity, ...g.sh.toArray()]).toEqual([0.7, ...probe.sh.toArray()]);
});

test("cameras come back ready to look through", () => {
  const eye = new A.PerspectiveCamera(41, 1.7, 0.2, 333);
  Object.assign(eye, { zoom: 1.3, focus: 12, filmGauge: 30, filmOffset: 2 });
  eye.setViewOffset(100, 80, 10, 20, 50, 40);
  const flat = Object.assign(new A.OrthographicCamera(-3, 4, 5, -6, 0.3, 77), { zoom: 2 });
  flat.updateProjectionMatrix();
  for (const camera of [eye, flat]) expect(same(camera).projectionMatrix.elements).toEqual(camera.projectionMatrix.elements);
});

test("lines, points, sprites, copies and things that change with the distance come back as what they were", () => {
  const scene = new A.Scene();
  const path = new A.BufferGeometry().setFromPoints([new A.Vector3(), new A.Vector3(1, 0, 0), new A.Vector3(1, 1, 0)]);
  const sprite = new A.Sprite(new A.SpriteMaterial({ rotation: 1, sizeAttenuation: false }));
  sprite.center.set(0.2, 0.7);
  const copies = new A.InstancedMesh(new A.BoxGeometry(), new A.MeshBasicMaterial(), 3);
  for (let i = 0; i < 3; i++) {
    copies.setMatrixAt(i, new A.Matrix4().makeTranslation(i, 0, 0));
    copies.setColorAt(i, new A.Color(i, 0, 0));
  }
  copies.count = 2;
  copies.instanceMatrix.setUsage(A.DynamicDrawUsage);
  const tree = new A.LOD();
  tree.addLevel(mesh(), 0).addLevel(mesh(new A.PlaneGeometry()), 50, 0.1);
  tree.autoUpdate = false;
  const wire = new A.LineDashedMaterial({ dashSize: 2, gapSize: 1 });
  scene.add(
    new A.Line(path, wire),
    new A.LineLoop(path, wire),
    new A.LineSegments(path, wire),
    new A.Points(path, new A.PointsMaterial({ size: 3 })),
    sprite,
    copies,
    tree,
  );
  const again = same(scene).children;
  const kinds = [A.Line, A.LineLoop, A.LineSegments, A.Points, A.Sprite, A.InstancedMesh, A.LOD];
  expect(again.map(({ constructor }) => constructor as unknown)).toEqual(kinds);
  const [boxes, lod] = again.slice(5) as [A.InstancedMesh, A.LOD];
  expect(boxes.count).toBe(2);
  expect(boxes.getColorAt(2, new A.Color())!.r).toBe(2);
  expect(boxes.instanceMatrix.usage).toBe(A.DynamicDrawUsage);
  expect(lod.levels.map(({ object, distance, hysteresis }) => [lod.children.indexOf(object), distance, hysteresis])).toEqual([
    [0, 0, 0],
    [1, 50, 0.1],
  ]);
  expect(lod.autoUpdate).toBe(false);
});

test("a skin comes back with its bones, its shapes and its clips, and moves in the same way", () => {
  const geometry = new A.CylinderGeometry(0.2, 0.2, 2, 6, 4);
  const { count } = geometry.attributes.position!;
  geometry.setAttribute(
    "skinIndex",
    new A.Uint16BufferAttribute(
      Array.from({ length: count * 4 }, (_, i) => (i % 4 ? 0 : i % 2)),
      4,
    ),
  );
  geometry.setAttribute(
    "skinWeight",
    new A.Float32BufferAttribute(
      Array.from({ length: count * 4 }, (_, i) => (i % 4 ? 0 : 1)),
      4,
    ),
  );
  geometry.morphAttributes.position = [Object.assign(geometry.attributes.position!.clone(), { name: "wide" })];
  const bones = [0, 1].map((i) => Object.assign(new A.Bone(), { name: `bone${i}` }));
  bones[0]!.add(bones[1]!);
  bones[1]!.position.y = 1;
  const skin = Object.assign(new A.SkinnedMesh(geometry, new A.MeshStandardMaterial()), { name: "hero" });
  skin.add(bones[0]!);
  skin.updateMatrixWorld(true);
  skin.bind(new A.Skeleton(bones));
  const twin = Object.assign(new A.SkinnedMesh(geometry, new A.MeshStandardMaterial()), { bindMode: A.DetachedBindMode });
  twin.bind(skin.skeleton, new A.Matrix4().makeTranslation(1, 2, 3));
  const wave = new A.AnimationClip("wave", 2, [
    new A.QuaternionKeyframeTrack("bone1.quaternion", [0, 2], [0, 0, 0, 1, 0, 0, 0.7071, 0.7071]),
    new A.NumberKeyframeTrack("hero.morphTargetInfluences[wide]", [0, 1], [0, 1], A.InterpolateSmooth),
    new A.BooleanKeyframeTrack("hero.visible", [0, 1], [true, false]),
  ]);
  const scene = new A.Scene();
  scene.add(skin, twin);
  scene.animations = skin.animations = [wave];
  const again = same(scene);
  const [hero, other] = again.children as [A.SkinnedMesh, A.SkinnedMesh];
  expect(filed(scene).skeletons).toHaveLength(1);
  expect(other.skeleton).toBe(hero.skeleton);
  expect(hero.skeleton.bones[1]!).toBe(again.getObjectByName("bone1") as A.Bone);
  expect([other.bindMode, other.bindMatrix.elements[13]]).toEqual([A.DetachedBindMode, 2]);
  expect(hero.morphTargetDictionary).toEqual({ wide: 0 });
  expect(again.animations[0]).toBe(hero.animations[0]!);
  const at = [scene, again].map((world) => {
    const mixer = new A.AnimationMixer(world);
    mixer.clipAction(world.animations[0]!).play();
    mixer.update(0.7);
    world.updateMatrixWorld(true);
    const one = world.getObjectByName("hero") as A.SkinnedMesh;
    return [one.morphTargetInfluences![0]!, ...one.getVertexPosition(3, new A.Vector3()).toArray()];
  });
  expect(at[1]).toEqual(at[0]!);
  expect(warned).not.toHaveBeenCalled();
});

test("helpers and classes of your own are written as what they are made of", () => {
  class Car extends A.Mesh {
    override readonly type: string = "Car";
  }
  const scene = new A.Scene();
  scene.add(new Car(new A.BoxGeometry()), new A.AxesHelper(2), new A.GridHelper(4, 2));
  expect(there(scene).children.map(({ constructor }) => constructor as unknown)).toEqual([A.Mesh, A.LineSegments, A.LineSegments]);
});

test("the depth pass has the materials of its own that it had before", () => {
  const box = mesh();
  box.customDepthMaterial = new A.MeshDepthMaterial({ alphaTest: 0.3 });
  expect(same(box).customDepthMaterial).toMatchObject({ isMeshDepthMaterial: true, alphaTest: 0.3 });
});

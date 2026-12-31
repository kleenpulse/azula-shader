/** Things that look different from afar. */
import { expect, test } from "bun:test";
import { BoxGeometry, Group, LOD, Mesh, MeshBasicMaterial, Object3D, PerspectiveCamera, Raycaster, Scene, Vector3 } from "../index.ts";
import { watchOf, type Reader } from "../core/objects/watch.ts";

const box = new BoxGeometry(2, 2, 2);
const mesh = (name: string): Mesh => Object.assign(new Mesh(box, new MeshBasicMaterial()), { name });
/** A camera that looks along the z axis from so far away. */
function from(distance: number, zoom = 1): PerspectiveCamera {
  const camera = new PerspectiveCamera();
  camera.position.z = distance;
  camera.zoom = zoom;
  camera.updateMatrixWorld();
  return camera;
}
const shown = (lod: LOD): string[] => lod.children.filter(({ visible }) => visible).map(({ name }) => name);
const tree = (): LOD => new LOD().addLevel(mesh("far"), 50).addLevel(mesh("near")).addLevel(mesh("middle"), -20);

test("the levels stand in order, whoever comes first", () => {
  const lod = tree();
  expect(lod.levels.map(({ object, distance }) => [object.name, distance])).toEqual([
    ["near", 0],
    ["middle", 20],
    ["far", 50],
  ]);
  expect(lod.children).toHaveLength(3);
  expect(lod.removeLevel(20)).toBe(true);
  expect(lod.removeLevel(20)).toBe(false);
  expect([lod.levels.length, lod.children.length]).toEqual([2, 2]);
  // Whoever is left alone can be seen, whatever was shown before.
  lod.update(from(100));
  lod.removeLevel(50);
  expect(shown(lod)).toEqual(["near"]);
});

test("what is shown depends on how far away the camera is, and on its lens", () => {
  const lod = tree();
  const seen = (distance: number, zoom = 1): string[] => {
    lod.update(from(distance, zoom));
    return shown(lod);
  };
  expect([seen(1), seen(19.9), seen(20), seen(49), seen(50), seen(1e6)]).toEqual([["near"], ["near"], ["middle"], ["middle"], ["far"], ["far"]]);
  expect(lod.getCurrentLevel()).toBe(2);
  // Three times as close through the lens.
  expect(seen(59, 3)).toEqual(["near"]);
  // It is its own place that counts, and not that of what it is in.
  const group = new Group().add(lod);
  group.position.z = 100;
  group.updateMatrixWorld();
  expect(seen(130)).toEqual(["middle"]);
  expect(new LOD().getObjectForDistance(5)).toBeNull();
});

test("near a border nothing flickers", () => {
  const lod = new LOD().addLevel(mesh("near")).addLevel(mesh("far"), 100, 0.1);
  const seen = (distance: number): string => {
    lod.update(from(distance));
    return shown(lod).join();
  };
  expect([seen(10), seen(95), seen(101), seen(99), seen(90.1), seen(89.9), seen(95)]).toEqual(["near", "near", "far", "far", "far", "near", "near"]);
});

test("one level goes over into the next", () => {
  const lod = new LOD().addLevel(mesh("near")).addLevel(mesh("middle"), 100, 0.2).addLevel(mesh("far"), 200, 0.5);
  lod.transition = true;
  const seen = (distance: number): [string, number] => {
    lod.update(from(distance));
    return [shown(lod).join(), Number(lod.getTransitionProgress().toFixed(6))];
  };
  expect([seen(79), seen(85), seen(100), seen(150), seen(199), seen(200)]).toEqual([
    ["near", 0],
    ["near,middle", 0.25],
    ["middle", 0],
    ["middle,far", 0.5],
    ["middle,far", 0.99],
    ["far", 0],
  ]);
});

test("a scene hears only of those that show something else than before", () => {
  const lod = tree();
  const scene = new Scene().add(lod);
  const watch = watchOf(scene);
  const reader: Reader = { heard: 0, last: 0, rest() {} };
  watch.settle();
  watch.since(reader);
  const news = (distance: number): string[] => {
    watch.settle();
    watch.view(from(distance));
    return (watch.since(reader) ?? []).map(({ name }) => name).sort();
  };
  // At first all of them can be seen.
  expect(news(5)).toEqual(["far", "middle"]);
  expect(news(6)).toEqual([]);
  expect(news(30)).toEqual(["middle", "near"]);
  expect(news(31)).toEqual([]);
  lod.autoUpdate = false;
  expect(news(500)).toEqual([]);
  lod.autoUpdate = true;
  lod.layers.set(3);
  watch.since(reader);
  expect(news(500)).toEqual([]);
  lod.layers.set(0);
  expect(news(500)).toContain("far");
  // Whoever has been taken out is not looked at any more.
  scene.remove(lod);
  watch.settle();
  watch.view(from(1));
  expect(shown(lod)).toEqual(["far"]);
});

test("levels may come in later", () => {
  const lod = new LOD();
  const scene = new Scene().add(lod);
  const watch = watchOf(scene);
  watch.settle();
  watch.view(from(100));
  lod.addLevel(mesh("near")).addLevel(mesh("far"), 10);
  watch.settle();
  watch.view(from(100));
  expect(shown(lod)).toEqual(["far"]);
});

test("a ray meets what is to be seen from where it begins, and meets it once", () => {
  const lod = new LOD().addLevel(new Group().add(mesh("near")), 0).addLevel(mesh("far"), 50);
  const always = mesh("always");
  always.position.z = -10;
  lod.add(always);
  lod.updateMatrixWorld();
  const met = (distance: number, recursive = true): string[] => {
    const raycaster = new Raycaster(new Vector3(0, 0, distance), new Vector3(0, 0, -1));
    raycaster.firstHitOnly = true;
    return raycaster.intersectObject(lod, recursive).map(({ object }) => object.name);
  };
  expect(met(20)).toEqual(["near", "always"]);
  expect(met(80)).toEqual(["far", "always"]);
  expect(met(80, false)).toEqual(["far"]);
});

test("a copy has levels of its own", () => {
  const lod = tree();
  lod.add(Object.assign(new Object3D(), { name: "lamp" }));
  lod.levels[1]!.hysteresis = 0.3;
  lod.autoUpdate = false;
  lod.transition = true;
  const other = lod.clone();
  expect(other.levels.map(({ object, distance, hysteresis }) => [object.name, distance, hysteresis])).toEqual([
    ["near", 0, 0],
    ["middle", 20, 0.3],
    ["far", 50, 0],
  ]);
  expect(other.levels.every(({ object }, i) => object !== lod.levels[i]!.object && object.parent === other)).toBe(true);
  expect(other.children.map(({ name }) => name).sort()).toEqual(["far", "lamp", "middle", "near"]);
  expect([other.autoUpdate, other.transition]).toEqual([false, true]);
});

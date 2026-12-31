/** Rays through long lists: whatever is left out without being asked must really be missed. */
import { describe, expect, test } from "bun:test";
import {
  BoxGeometry,
  Group,
  IcosahedronGeometry,
  InstancedMesh,
  LineSegments,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  Object3D,
  OctahedronGeometry,
  Points,
  Quaternion,
  Raycaster,
  Scene,
  Sphere,
  TorusGeometry,
  Vector3,
  type BufferGeometry,
  type Intersection,
} from "../core/index.ts";
import { dice } from "./gpu/alike.ts";

const paint = new MeshBasicMaterial({ side: 2 });
const shapes = (): BufferGeometry[] => [
  new BoxGeometry(1, 2, 1),
  new IcosahedronGeometry(1, 1),
  new TorusGeometry(1, 0.3, 6, 12),
  new BoxGeometry(3, 0.1, 3).translate(4, 0, 0),
];
const told = (hits: Intersection[]) => hits.map(({ object, distance, faceIndex, instanceId }) => [object.id, distance, faceIndex ?? null, instanceId ?? null]);
/** Asks one after the other, so that no list is long enough for anything to be left out. */
const oneByOne = (raycaster: Raycaster, objects: readonly Object3D[]): Intersection[] =>
  objects.flatMap((object) => raycaster.intersectObject(object)).sort((a, b) => a.distance - b.distance);

function crowd(roll: () => number, count: number, size = 40) {
  const forms = shapes();
  const scene = new Scene();
  const put = (object: Object3D) => {
    object.position.set((roll() - 0.5) * size, (roll() - 0.5) * size, (roll() - 0.5) * size);
    object.rotation.set(roll() * 6, roll() * 6, 0);
    object.scale.setScalar(0.3 + roll());
    return object;
  };
  const make = (): Mesh => new Mesh(forms[Math.floor(roll() * forms.length)]!, paint);
  for (let i = 0; i < count; i++) scene.add(put(make()));
  scene.updateMatrixWorld();
  const aim = (raycaster: Raycaster, towards?: Object3D) => {
    const origin = new Vector3((roll() - 0.5) * size * 2, (roll() - 0.5) * size * 2, (roll() - 0.5) * size * 2);
    const goal = towards
      ? new Vector3().setFromMatrixPosition(towards.matrixWorld)
      : new Vector3((roll() - 0.5) * size, (roll() - 0.5) * size, (roll() - 0.5) * size);
    raycaster.set(origin, goal.sub(origin).normalize());
  };
  return { scene, forms, put, make, aim };
}

test("a ray through ten thousand things asks only the few that it comes near", () => {
  const { scene, aim } = crowd(dice(3), 10_000, 200);
  const raycaster = new Raycaster();
  let asked = 0;
  Object.defineProperty(raycaster.layers, "mask", { get: () => (asked++, 1) });
  aim(raycaster);
  const first = told(oneByOne(raycaster, scene.children));
  expect(asked).toBe(10_000);
  expect(first.length).toBeGreaterThan(0);
  for (let time = 0; time < 2; time++) {
    asked = 0;
    expect(told(raycaster.intersectObjects(scene.children))).toEqual(first);
    expect(asked).toBeLessThan(200);
  }
  // As something in the scene, and in a list of one's own.
  asked = 0;
  expect(told(raycaster.intersectObject(scene))).toEqual(first);
  expect(asked).toBeLessThan(200);
  const own = scene.children.slice();
  asked = 0;
  expect(told(raycaster.intersectObjects(own, false))).toEqual(first);
  expect(asked).toBeLessThan(200);
});

test.each([1, 2, 3, 4, 5, 6, 7, 8])("nothing is missed, whatever happens between one ray and the next: %d", (seed) => {
  const roll = dice(seed * 101);
  const { scene, forms, put, make, aim } = crowd(roll, 160);
  const any = <T>(list: readonly T[]): T => list[Math.floor(roll() * list.length)]!;
  const { children } = scene;
  const deeds: ((mesh: Object3D) => void)[] = [
    (mesh) => void put(mesh),
    (mesh) => mesh.scale.set(roll() * 2, -roll(), roll() * 4),
    (mesh) => void ((mesh as Mesh).geometry = any(forms)),
    (mesh) => void ((mesh as Mesh).geometry = new BoxGeometry(roll() * 5, 1, 1)),
    () => void scene.add(put(make())),
    (mesh) => void scene.remove(mesh),
    () => children.splice(Math.floor(roll() * children.length), 1, Object.assign(put(make()), { parent: scene })),
    (mesh) => void mesh.add(put(make())),
    (mesh) => void (mesh.raycast = () => {}),
    (mesh) => void (mesh.raycast = (_, hits) => void hits.push({ distance: 1 + mesh.id / 1e6, point: new Vector3(), object: mesh })),
    (mesh) => mesh.layers.set(roll() < 0.5 ? 0 : 3),
    () => void (any(forms).boundingSphere = new Sphere(new Vector3(roll(), roll(), 0), 1 + roll() * 4)),
    () => any(forms).translate(roll() - 0.5, 0, 0),
    () => void (any(forms).boundingSphere = null),
    (mesh) => void mesh.matrixWorld.elements[0],
    (mesh) => {
      mesh.matrixAutoUpdate = false;
      mesh.matrix.compose(new Vector3(roll() * 9, roll() * 9, 0), new Quaternion(), new Vector3(1, 2, 3));
    },
    () => void scene.add(put(new Group().add(make(), put(make())))),
    () => {
      const copies = new InstancedMesh(any(forms), paint, 5);
      for (let i = 0; i < 5; i++) copies.setMatrixAt(i, new Matrix4().makeTranslation(roll() * 9, roll() * 9, i));
      scene.add(put(copies));
    },
    () => void scene.add(put(new Points(any(forms))), put(new LineSegments(any(forms)))),
    () => void put(scene),
  ];
  const raycaster = new Raycaster();
  let met = 0;
  for (let round = 0; round < 150; round++) {
    for (let k = 0; k < 3; k++) {
      const mesh = any(children.filter((child) => child instanceof Mesh && !(child instanceof InstancedMesh)));
      any(deeds)(mesh);
    }
    // Now and then a ray comes before anybody has worked out where things are.
    if (round % 5) scene.updateMatrixWorld();
    raycaster.near = round % 7 === 0 ? 15 : 0;
    raycaster.far = round % 4 === 0 ? 45 : Infinity;
    aim(raycaster, round % 2 ? any(children) : undefined);
    const hits = raycaster.intersectObject(scene);
    expect(told(hits)).toEqual(told(oneByOne(raycaster, children)));
    met += hits.length;
  }
  expect(met).toBeGreaterThan(300);
});

test("a ray that only just grazes the outermost corner of something far away still finds it", () => {
  const roll = dice(77);
  const { scene, put } = crowd(roll, 0);
  const shape = new OctahedronGeometry(1);
  for (let i = 0; i < 300; i++) scene.add(put(new Mesh(shape, paint)));
  scene.position.set(3e4, 0, -2e4);
  scene.updateMatrixWorld();
  const raycaster = new Raycaster();
  raycaster.intersectObject(scene);
  let met = 0;
  for (const mesh of scene.children) {
    // Not `matrixWorld`: whoever asks a thing for that has a hand in it from then on, and it is never left out again.
    const world = new Matrix4().compose(mesh.position, mesh.quaternion, mesh.scale).premultiply(scene.matrixWorld);
    raycaster.set(new Vector3(0.9995, 0, -4).applyMatrix4(world), new Vector3(0, 0, 1).transformDirection(world));
    const hits = raycaster.intersectObject(scene).filter(({ object }) => object === mesh);
    expect(told(hits)).toEqual(told(raycaster.intersectObject(mesh)));
    met += hits.length;
  }
  expect(met).toBeGreaterThan(300);
});

describe("another way to be met", () => {
  test("is heard when a mesh gets it, and does not change the others", () => {
    const { scene, aim } = crowd(dice(9), 100);
    const raycaster = new Raycaster();
    aim(raycaster, scene.children[7]);
    raycaster.intersectObject(scene);
    // Far away from the ray, and hit all the same.
    const mesh = scene.children[50] as Mesh;
    mesh.position.set(1e4, 0, 0);
    scene.updateMatrixWorld();
    expect(raycaster.intersectObject(scene).some(({ object }) => object === mesh)).toBeFalse();
    mesh.raycast = (_, hits) => void hits.push({ distance: 0, point: new Vector3(), object: mesh });
    expect(raycaster.intersectObject(scene)[0]!.object).toBe(mesh);
    expect(Object.hasOwn(mesh, "raycast")).toBeTrue();
    expect(Object.hasOwn(scene.children[7]!, "raycast")).toBeFalse();
  });
  test("can be given to all meshes at once, and a class of one's own can call the usual one", () => {
    const usual = Object.getOwnPropertyDescriptor(Mesh.prototype, "raycast")!;
    class Loud extends Mesh {
      asked = 0;
      override raycast(raycaster: Raycaster, hits: Intersection[]): void {
        this.asked++;
        super.raycast(raycaster, hits);
      }
    }
    const mesh = new Loud(new BoxGeometry(), paint);
    const raycaster = new Raycaster(new Vector3(0.1, 0.2, 5), new Vector3(0, 0, -1));
    expect(raycaster.intersectObject(mesh)).toHaveLength(2);
    expect(mesh.asked).toBe(1);
    let calls = 0;
    Mesh.prototype.raycast = () => void calls++;
    raycaster.intersectObjects([new Mesh(), mesh]);
    expect([calls, mesh.asked]).toEqual([2, 2]);
    Object.defineProperty(Mesh.prototype, "raycast", usual);
    expect(raycaster.intersectObject(mesh)).toHaveLength(2);
  });
});

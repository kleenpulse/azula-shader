/** What a ray meets: meshes and their copies, lines and points, and the ray that belongs to a place in the picture. */
import { expect, spyOn, test } from "bun:test";
import { BackSide, DoubleSide, FrontSide, type Side } from "../core/constants.ts";
import { Float32BufferAttribute, Uint16BufferAttribute } from "../core/geometry/attribute.ts";
import { PlaneGeometry } from "../core/geometry/flat.ts";
import { BufferGeometry } from "../core/geometry/geometry.ts";
import { CylinderGeometry, SphereGeometry } from "../core/geometry/round.ts";
import { BoxGeometry } from "../core/geometry/solid.ts";
import { MeshBasicMaterial } from "../core/materials/kinds.ts";
import { Matrix4 } from "../core/math/matrix4.ts";
import { Vector2 } from "../core/math/vector2.ts";
import { Vector3 } from "../core/math/vector3.ts";
import { Bone } from "../core/objects/bone.ts";
import { Camera, OrthographicCamera, PerspectiveCamera } from "../core/objects/camera.ts";
import { Group } from "../core/objects/group.ts";
import { InstancedMesh } from "../core/objects/instancedmesh.ts";
import { Line, LineLoop, LineSegments } from "../core/objects/line.ts";
import { Mesh } from "../core/objects/mesh.ts";
import { Object3D } from "../core/objects/object3d.ts";
import { Points } from "../core/objects/points.ts";
import { Raycaster, type Intersection } from "../core/objects/raycaster.ts";
import { Skeleton } from "../core/objects/skeleton.ts";
import { SkinnedMesh } from "../core/objects/skinnedmesh.ts";

/** The numbers in these tests were worked out with three.js r188. */
const near = (numbers: readonly number[]) => numbers.map((n) => expect.closeTo(n, 9));
const xyz = ({ x, y, z }: Vector3) => [x, y, z];

type Three = [x: number, y: number, z: number];
/** A ray from one place towards another. */
function aim(from: Three, to: Three): Raycaster {
  const origin = new Vector3(...from);
  return new Raycaster(origin, new Vector3(...to).sub(origin).normalize());
}
const down = (x: number, y: number) => aim([x, y, 5], [x, y, 0]);
const distances = (hits: Intersection[]) => hits.map((hit) => hit.distance);
const objects = (hits: Intersection[]) => hits.map((hit) => hit.object);
const copiesOf = (hits: Intersection[]) => hits.map((hit) => hit.instanceId);

/** Somewhere, turned, and stretched more one way than another. */
function place<T extends Object3D>(object: T): T {
  object.position.set(1, 2, -3);
  object.rotation.set(0.3, 0.4, 0.5);
  object.scale.set(2, 1, 0.5);
  object.updateMatrixWorld();
  return object;
}
const square = (side: Side = FrontSide, z = 0) => {
  const mesh = new Mesh(new PlaneGeometry(2, 2), new MeshBasicMaterial({ side }));
  mesh.position.z = z;
  mesh.updateMatrixWorld();
  return mesh;
};

test("a raycaster as it is made", () => {
  const raycaster = new Raycaster();
  expect(raycaster).toMatchObject({ near: 0, far: Infinity, camera: null, firstHitOnly: false });
  expect(raycaster.params).toEqual({ Mesh: {}, Line: { threshold: 1 }, Points: { threshold: 1 } });
  expect([xyz(raycaster.ray.origin), xyz(raycaster.ray.direction)]).toEqual([
    [0, 0, 0],
    [0, 0, -1],
  ]);
  // It goes along with the vectors it is given, and `set` copies.
  const [origin, direction] = [new Vector3(1, 2, 3), new Vector3(0, 1, 0)];
  const other = new Raycaster(origin, direction, 2, 9);
  expect(other.ray.origin).toBe(origin);
  expect([other.near, other.far]).toEqual([2, 9]);
  other.set(new Vector3(4, 5, 6), direction);
  expect(xyz(origin)).toEqual([4, 5, 6]);
});

test("the ray through a place in the picture, with and without perspective", () => {
  const raycaster = new Raycaster();
  const cameras = [new PerspectiveCamera(50, 1.5, 0.1, 100), new OrthographicCamera(-3, 3, 2, -2, 0.1, 100)];
  const rays = cameras.map((camera) => {
    camera.position.set(3, 2, 5);
    camera.lookAt(0, 0, 0);
    camera.updateMatrixWorld();
    raycaster.setFromCamera(new Vector2(0.3, -0.4), camera);
    expect(raycaster.camera).toBe(camera);
    return [xyz(raycaster.ray.origin), xyz(raycaster.ray.direction)];
  });
  expect(rays).toEqual([
    [near([3, 2, 5]), near([-0.265335086346, -0.482230989677, -0.8348955411])],
    [near([3.905283205319, 1.243275757658, 4.759519773745]), near([-0.486664263392, -0.324442842262, -0.811107105654])],
  ]);
});

test("a camera without a projection of its own is refused, and the ray stays as it was", () => {
  const complaint = spyOn(console, "error").mockImplementation(() => {});
  const raycaster = aim([1, 2, 3], [1, 2, 4]);
  raycaster.setFromCamera(new Vector2(), new Camera());
  expect(complaint).toHaveBeenCalledTimes(1);
  expect(raycaster.camera).toBeNull();
  expect(xyz(raycaster.ray.origin)).toEqual([1, 2, 3]);
  complaint.mockRestore();
});

test("a hit says everything about the place where it is", () => {
  const geometry = new BoxGeometry(2, 2, 2);
  const other = Array.from(geometry.attributes.uv!.array, (x) => 1 - x / 2);
  geometry.setAttribute("uv1", new Float32BufferAttribute(other, 2));
  const box = place(new Mesh(geometry, new MeshBasicMaterial({ side: DoubleSide })));
  const hits = aim([0, 0, 10], [0.9, 2.1, -3]).intersectObject(box);
  expect(hits).toHaveLength(2);
  for (const hit of hits) {
    expect(hit.object).toBe(box);
    expect(Object.keys(hit).sort()).toEqual(["barycoord", "distance", "face", "faceIndex", "normal", "object", "point", "uv", "uv1"]);
  }
  const rows = hits.map(({ distance, point, face, faceIndex, uv, uv1, normal, barycoord }) => [
    [faceIndex, face!.a, face!.b, face!.c, face!.materialIndex],
    [distance, ...xyz(point)],
    [uv!.x, uv!.y, uv1!.x, uv1!.y],
    xyz(barycoord!),
    [...xyz(face!.normal), ...xyz(normal!)].map((n) => n + 0),
  ]);
  expect(rows).toEqual([
    [
      [8, 16, 18, 17, 0],
      near([12.55834920333, 0.856300228326, 1.998033866095, -2.368781075824]),
      near([0.441524025011, 0.669100403521, 0.779237987495, 0.66544979824]),
      near([0.22757637851, 0.330899596479, 0.441524025011]),
      [0, 0, 1, 0, 0, 1],
    ],
    [
      [10, 20, 22, 21, 0],
      near([13.690347248245, 0.933486343207, 2.178134800817, -3.483691624108]),
      near([0.466199328571, 0.478588000967, 0.766900335714, 0.760705999516]),
      near([0.012388672396, 0.521411999033, 0.466199328571]),
      // Met from behind: the one normal belongs to the triangle, the other always comes towards the ray.
      [0, 0, -1, 0, 0, 1],
    ],
  ]);
});

test("a triangle is only met from the side from which it is drawn", () => {
  const sides = [FrontSide, BackSide, DoubleSide];
  const met = (raycaster: Raycaster, scale: number) =>
    sides.map((side) => {
      const mesh = square(side);
      mesh.scale.x = scale;
      mesh.updateMatrixWorld();
      return raycaster.intersectObject(mesh).length;
    });
  const [front, back] = [aim([0.2, 0.3, 5], [0.2, 0.3, 0]), aim([0.2, 0.3, -5], [0.2, 0.3, 0])];
  expect([met(front, 1), met(back, 1)]).toEqual([
    [1, 0, 1],
    [0, 1, 1],
  ]);
  // The renderer draws a mirrored mesh from the same side as before.
  expect([met(front, -1), met(back, -1)]).toEqual([
    [1, 0, 1],
    [0, 1, 1],
  ]);
});

test("the hits in everything that is in an object come in one list, the nearest first", () => {
  const [group, inner] = [new Group(), new Group()];
  const [a, b, c] = [square(FrontSide, -1), square(FrontSide, 3), square(FrontSide, 1)];
  group.add(a.add(inner.add(b)), c);
  group.updateMatrixWorld(true);
  const raycaster = down(0.1, 0.2);
  expect(objects(raycaster.intersectObject(group))).toEqual([b, c, a]);
  expect(raycaster.intersectObject(group, false)).toEqual([]);
  expect(raycaster.intersectObject(a, false)).toHaveLength(1);
  // A list of your own is added to, and sorted as a whole.
  const hits = raycaster.intersectObject(a, false);
  expect(raycaster.intersectObjects([c, b], true, hits)).toBe(hits);
  expect(objects(hits)).toEqual([b, c, a]);
  // What is hidden is met all the same, but not what is on another layer.
  b.visible = false;
  c.layers.set(2);
  expect(objects(raycaster.intersectObjects([a, c]))).toEqual([b, a]);
  raycaster.layers.enable(2);
  expect(raycaster.intersectObjects([a, c])).toHaveLength(3);
});

test("a `raycast` of your own can keep the ray out of an object", () => {
  class Shield extends Object3D {
    open = false;
    override raycast(raycaster: Raycaster, hits: Intersection[]): boolean {
      if (!this.open) hits.push({ distance: 1, point: raycaster.ray.at(1, new Vector3()), object: this });
      return this.open;
    }
  }
  const shield = new Shield();
  const mesh = square();
  shield.add(mesh);
  expect(objects(down(0.1, 0.2).intersectObject(shield))).toEqual([shield]);
  shield.open = true;
  expect(objects(down(0.1, 0.2).intersectObject(shield))).toEqual([mesh]);
});

test("only what lies between `near` and `far` is met, and what lies right at them", () => {
  const box = new Mesh(new BoxGeometry(2, 2, 2), new MeshBasicMaterial({ side: DoubleSide }));
  const raycaster = down(0.1, 0.2);
  const between = (from: number, to: number) => {
    [raycaster.near, raycaster.far] = [from, to];
    return distances(raycaster.intersectObject(box));
  };
  expect([between(0, Infinity), between(4, 6), between(4.1, 7), between(0, 5.9), between(4.5, 5.5), between(0, 3), between(7, 9)]).toEqual([
    [4, 6],
    [4, 6],
    [6],
    [4],
    [],
    [],
    [],
  ]);
});

test("with a list of materials every group goes by its own", () => {
  const geometry = new BoxGeometry(2, 2, 2);
  const material = (side: Side) => new MeshBasicMaterial({ side });
  const box = new Mesh(geometry, [FrontSide, FrontSide, FrontSide, FrontSide, FrontSide, BackSide].map(material));
  const raycaster = down(0.1, 0.2);
  const met = () => raycaster.intersectObject(box).map((hit) => [hit.distance, hit.face!.materialIndex]);
  expect(met()).toEqual([
    [4, 4],
    [6, 5],
  ]);
  box.material.length = 5;
  expect(met()).toEqual([[4, 4]]);
  // The same triangles again, in a group of their own that says nothing about its material.
  geometry.groups.push({ start: 24, count: 6 });
  expect(met()).toEqual([
    [4, 4],
    [4, 0],
  ]);
  geometry.clearGroups();
  expect(met()).toEqual([]);
});

test("only the part that is drawn is met", () => {
  const mesh = square();
  const met = (start: number, count: number) => {
    mesh.geometry.setDrawRange(start, count);
    return [down(-0.5, 0.5), down(0.5, -0.5)].map((raycaster) => raycaster.intersectObject(mesh).map((hit) => hit.faceIndex));
  };
  expect([met(0, Infinity), met(0, 3), met(3, 3), met(6, 3), met(0, 0)]).toEqual([
    [[0], [1]],
    [[0], []],
    [[], [1]],
    [[], []],
    [[], []],
  ]);
});

test("what is not there is not met", () => {
  const raycaster = down(0.2, 0.1);
  // A last triangle that has only one corner, things without points, and a mesh that is squeezed flat.
  const cut = square(DoubleSide);
  cut.geometry.setIndex([0, 2, 1, 2]);
  expect(raycaster.intersectObject(cut)).toHaveLength(0);
  expect(down(-0.5, 0.5).intersectObject(cut)).toHaveLength(1);
  expect(raycaster.intersectObjects([new Mesh(), new Line(), new Points(), new Object3D()])).toEqual([]);
  const flat = square(DoubleSide);
  flat.scale.z = 0;
  flat.updateMatrixWorld();
  expect(raycaster.intersectObject(flat)).toEqual([]);
});

test("a hit says which of the copies it is on", () => {
  const copies = new InstancedMesh(new SphereGeometry(1, 8, 6), new MeshBasicMaterial(), 3);
  const matrix = new Matrix4();
  copies
    .setMatrixAt(0, matrix.makeTranslation(0, 0, -5))
    .setMatrixAt(1, matrix.makeTranslation(4, 0, 0))
    .setMatrixAt(2, matrix.makeScale(0.5, 0.5, 0.5));
  copies.position.set(0.1, 0.2, 0.3);
  copies.updateMatrixWorld();
  const raycaster = aim([0, 0, 10], [0.2, 0.3, 0]);
  const hits = raycaster.intersectObject(copies);
  expect(hits.map(({ instanceId, faceIndex, object }) => [instanceId, faceIndex, object === copies])).toEqual([
    [2, 29, true],
    [0, 29, true],
  ]);
  expect(hits.map(({ distance, normal }) => [distance, ...xyz(normal!)])).toEqual([
    near([9.262087847107, 0.17024293414, 0.15536440121, 0.887853292994]),
    near([13.839731624919, 0.176614891216, 0.214922336824, 0.869255439198]),
  ]);
  // The nearest of all of them, although another one comes first.
  raycaster.firstHitOnly = true;
  expect(copiesOf(raycaster.intersectObject(copies))).toEqual([2]);
  copies.count = 2;
  expect(copiesOf(raycaster.intersectObject(copies))).toEqual([0]);
  copies.count = 0;
  copies.boundingSphere = null;
  expect(raycaster.intersectObject(copies)).toEqual([]);
});

test("each mesh says only where it is met first, if that is all you ask", () => {
  const boxes = [3, -3].map((z) => {
    const box = new Mesh(new BoxGeometry(2, 2, 2), new MeshBasicMaterial({ side: DoubleSide }));
    box.position.z = z;
    box.updateMatrixWorld();
    return box;
  });
  const raycaster = aim([0.1, 0.2, 9], [0.1, 0.2, 0]);
  expect(distances(raycaster.intersectObjects(boxes))).toEqual(near([5, 7, 11, 13]));
  raycaster.firstHitOnly = true;
  expect(distances(raycaster.intersectObjects(boxes))).toEqual(near([5, 11]));
  raycaster.near = 6;
  expect(distances(raycaster.intersectObjects(boxes))).toEqual(near([7, 11]));
});

test("a mesh that has taken on another shape is met where it is now", () => {
  const geometry = new PlaneGeometry(2, 2);
  geometry.morphAttributes.position = [new Float32BufferAttribute([0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0.5], 3)];
  geometry.morphAttributes.normal = [new Float32BufferAttribute([0.5, 0, 0, 0, 0, 0, 0, 0.5, 0, 0, 0, 0], 3)];
  geometry.morphTargetsRelative = true;
  const mesh = new Mesh(geometry);
  const met = () => {
    const [{ distance, face, uv, normal } = {}] = down(-0.4, 0.3).intersectObject(mesh);
    return [distance!, ...xyz(face!.normal), uv!.x, uv!.y, ...xyz(normal!)];
  };
  expect(met()).toEqual(near([5, 0, 0, 1, 0.3, 0.65, 0, 0, 1]));
  mesh.morphTargetInfluences![0] = 0.8;
  expect(met()).toEqual(near([4.72, 0.348155311911, -0.348155311911, 0.870388279778, 0.3, 0.65, 0.14, 0.14, 1]));
});

test("a skin is met where its bones have taken it", () => {
  const geometry = new CylinderGeometry(0.2, 0.2, 2, 8, 4);
  const { position } = geometry.attributes;
  const upper = Array.from({ length: position!.count }, (_, i) => (position!.getY(i) + 1) / 2);
  const bones = upper.flatMap(() => [0, 1, 0, 0]);
  const weights = upper.flatMap((share) => [1 - share, share, 0, 0]);
  geometry.setAttribute("skinIndex", new Uint16BufferAttribute(bones, 4)).setAttribute("skinWeight", new Float32BufferAttribute(weights, 4));
  const skin = new SkinnedMesh(geometry, new MeshBasicMaterial());
  const [a, b] = [new Bone(), new Bone()];
  a.position.y = -1;
  b.position.y = 1;
  skin.add(a.add(b));
  skin.bind(new Skeleton([a, b]));
  const raycaster = down(0.35, 0.4);
  expect(raycaster.intersectObject(skin)).toEqual([]);
  b.rotation.z = 0.6;
  b.position.x = 0.7;
  skin.updateMatrixWorld(true);
  // Its ball is only made again when it is taken away.
  skin.boundingSphere = null;
  const [hit] = raycaster.intersectObject(skin);
  expect([hit!.faceIndex, hit!.distance, ...xyz(hit!.face!.normal), ...xyz(hit!.normal!)]).toEqual([
    2,
    ...near([4.815484095457, 0.415988929622, 0.035175578867, 0.908689104745, 0.162424771222, 0.079152828513, 0.922579499935]),
  ]);
});

/** Four points that a line goes through one after the other. */
const bend = () => new BufferGeometry().setAttribute("position", new Float32BufferAttribute([0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 1], 3));

test("a line is met by a ray that passes close by", () => {
  const met = (line: Line, threshold: number) => {
    const raycaster = aim([4, 3, 6], [1.2, 2.4, -3]);
    raycaster.params.Line.threshold = threshold;
    return raycaster.intersectObject(place(line)).map(({ object, index, face, faceIndex, barycoord, distance, point }) => {
      expect([object, face, faceIndex, barycoord]).toEqual([line, null, null, null]);
      return [index, distance, ...xyz(point)];
    });
  };
  const first = [0, ...near([9.433381962563, 1.312307502263, 2.215984377816, -3.07140284803])];
  const last = [3, ...near([9.266364817573, 0.931283870311, 2.180124165479, -2.755703820456])];
  expect(met(new Line(bend()), 0.9)).toEqual([first]);
  expect(met(new LineSegments(bend()), 0.9)).toEqual([first]);
  expect(met(new LineLoop(bend()), 0.9)).toEqual([last, first]);
  expect(met(new Line(bend()), 0.1)).toEqual([]);
  // Far from the ray only the piece from the second point to the third is left out.
  expect([Line, LineSegments, LineLoop].map((Kind) => met(new Kind(bend()), 9).length)).toEqual([3, 2, 4]);
});

test("a line that runs along with the ray, or lies behind where it begins", () => {
  const line = new Line(new BufferGeometry().setFromPoints([new Vector3(0, 0, 1), new Vector3(0, 0, -4)]));
  const met = (raycaster: Raycaster) => raycaster.intersectObject(line).map(({ distance, point }) => [distance, ...xyz(point)]);
  // Equally close all the way, it is met at its far end.
  expect(met(down(0.5, 0))).toEqual([[9, 0, 0, -4]]);
  expect(met(aim([0.5, 0, 3], [0.5, 0, 9]))).toEqual([]);
  expect(met(aim([0.5, 0, 1.5], [0.5, 0, 9]))).toEqual([[0, 0, 0, 1]]);
  line.geometry.setIndex([1, 0, 1]).setDrawRange(1, 2);
  const [hit, ...others] = down(0, 0).intersectObject(line);
  expect([hit!.index, others]).toEqual([1, []]);
});

test("points are met by a ray that passes close by", () => {
  const points = place(new Points(bend()));
  const raycaster = aim([4, 3, 6], [1.2, 2.4, -3]);
  raycaster.params.Points.threshold = 1.4;
  const met = () => raycaster.intersectObject(points).map(({ index, distance, distanceToRay, point }) => [index, distance, distanceToRay, ...xyz(point)]);
  expect(met()).toEqual([
    [3, ...near([8.826509640798, 0.61722145684, 1.383235712668, 2.439264795572, -2.411028066423])],
    [0, ...near([9.43602140164, 0.302151328709, 1.202535903413, 2.400543407874, -2.991848881886])],
  ]);
  // With an index it is still the number of the point that counts, and only what is drawn is met.
  points.geometry.setIndex([1, 3, 0]).setDrawRange(0, 2);
  expect(met().map(([index]) => index)).toEqual([3]);
});

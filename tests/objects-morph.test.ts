/** Other shapes that a mesh can take on, wholly or in part: a smile, a blink, a crumpled car. */
import { expect, test } from "bun:test";
import { BufferAttribute, InterleavedBuffer, InterleavedBufferAttribute } from "../core/geometry/attribute.ts";
import { BufferGeometry } from "../core/geometry/geometry.ts";
import { mergeVertices } from "../core/geometry/tools.ts";
import { MeshBasicMaterial } from "../core/materials/kinds.ts";
import { Matrix4 } from "../core/math/matrix4.ts";
import { Vector3 } from "../core/math/vector3.ts";
import { Bone } from "../core/objects/bone.ts";
import { Mesh } from "../core/objects/mesh.ts";
import { Skeleton } from "../core/objects/skeleton.ts";
import { SkinnedMesh } from "../core/objects/skinnedmesh.ts";

/** The numbers in these tests were worked out with three.js r188. */
const near = (numbers: readonly number[]) => numbers.map((n) => expect.closeTo(n, 8));
const floats = (...numbers: number[]) => new BufferAttribute(Float32Array.from(numbers), 3);

/** A triangle that can be wide or deep. Its other shapes say where the points go, or how far they move. */
function triangle(relative = false): BufferGeometry {
  const geometry = new BufferGeometry().setAttribute("position", floats(0, 0, 0, 2, 0, 0, 0, 2, 0));
  const wide = Object.assign(floats(-1, 0, 0, 3, 0, 0, 0, 1, 0), { name: "wide" });
  const deep = Object.assign(floats(0, 0, 1, 0, 0, -4, 1, 1, 1), { name: "deep" });
  geometry.morphAttributes.position = [wide, deep];
  geometry.morphTargetsRelative = relative;
  return geometry;
}
const points = (mesh: Mesh) => [0, 1, 2].map((i) => mesh.getVertexPosition(i, new Vector3()).toArray());
const lists = (geometry: BufferGeometry) => geometry.morphAttributes.position!.map(({ array }) => [...array]);

test("a mesh begins with nothing of any other shape, and knows them by their names", () => {
  const mesh = new Mesh(triangle());
  expect([mesh.morphTargetInfluences, mesh.morphTargetDictionary]).toEqual([[0, 0], { wide: 0, deep: 1 }]);
  expect(points(mesh)).toEqual([
    [0, 0, 0],
    [2, 0, 0],
    [0, 2, 0],
  ]);
  const plain = new Mesh(new BufferGeometry());
  expect([plain.morphTargetInfluences, plain.morphTargetDictionary]).toEqual([undefined, undefined]);
  // It has to be told when its geometry is another one. Shapes without a name go by their number.
  plain.geometry = triangle();
  for (const shape of plain.geometry.morphAttributes.position!) shape.name = "";
  plain.updateMorphTargets();
  expect([plain.morphTargetInfluences, plain.morphTargetDictionary]).toEqual([[0, 0], { 0: 0, 1: 1 }]);
});

test("a point goes part of the way to each shape", () => {
  const mesh = new Mesh(triangle());
  mesh.morphTargetInfluences = [0.5, 0.25];
  expect(points(mesh)).toEqual([
    [-0.5, 0, 0.25],
    [2, 0, -1],
    [0.25, 1.25, 0.25],
  ]);
  mesh.morphTargetInfluences = [0, 1];
  expect(points(mesh)).toEqual([
    [0, 0, 1],
    [0, 0, -4],
    [1, 1, 1],
  ]);
});

test("or part of the way that the shape tells it to go", () => {
  const mesh = new Mesh(triangle(true));
  mesh.morphTargetInfluences = [0.5, 0.25];
  expect(points(mesh)).toEqual([
    [-0.5, 0, 0.25],
    [3.5, 0, -1],
    [0.25, 2.75, 0.25],
  ]);
  mesh.morphTargetInfluences = [-1, 0];
  expect(points(mesh)[1]).toEqual([-1, 0, 0]);
});

test("first a point takes on its shape, and then its bones move it", () => {
  const geometry = triangle(true)
    .setAttribute("skinIndex", new BufferAttribute(new Uint8Array(12), 4))
    .setAttribute("skinWeight", new BufferAttribute(Float32Array.of(1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0), 4));
  const mesh = new SkinnedMesh(geometry);
  const bone = new Bone();
  mesh.add(bone);
  mesh.bind(new Skeleton([bone]));
  mesh.morphTargetInfluences![0] = 1;
  bone.rotation.z = Math.PI / 2;
  mesh.updateMatrixWorld();
  expect(points(mesh)[1]).toEqual(near([0, 5, 0]));
});

test("a copy of a mesh keeps its face, and changes it by itself", () => {
  const mesh = new Mesh(triangle(), new MeshBasicMaterial());
  mesh.morphTargetInfluences = [0.5, 0];
  mesh.morphTargetDictionary = { smile: 0, frown: 1 };
  const copy = mesh.clone();
  expect([copy.morphTargetInfluences, copy.morphTargetDictionary]).toEqual([[0.5, 0], { smile: 0, frown: 1 }]);
  copy.morphTargetInfluences![0] = 1;
  copy.morphTargetDictionary!.grin = 0;
  expect([mesh.morphTargetInfluences, mesh.morphTargetDictionary]).toEqual([[0.5, 0], { smile: 0, frown: 1 }]);
});

test.each([
  ["where the points go", false, [-1, 0, -4, 3, 2, 1], [1, 1, -1.5, 2.872281323]],
  ["how far they move", true, [-1, 0, -4, 6, 4, 1], [2.5, 2, -1.5, 4.301162634]],
] as const)("the box and the ball around a geometry have room for its other shapes, whether those say %s", (_, relative, box, ball) => {
  const geometry = triangle(relative);
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  expect([...geometry.boundingBox!.min.toArray(), ...geometry.boundingBox!.max.toArray()]).toEqual([...box]);
  expect([...geometry.boundingSphere!.center.toArray(), geometry.boundingSphere!.radius]).toEqual(near(ball));
});

test("the other shapes go along when a geometry is copied", () => {
  const geometry = triangle(true);
  geometry.morphAttributes.normal = [floats(0, 0, 1, 0, 0, 1, 0, 0, 1), floats(1, 0, 0, 1, 0, 0, 1, 0, 0)];
  const copy = geometry.clone();
  expect(Object.keys(copy.morphAttributes)).toEqual(["position", "normal"]);
  expect([lists(copy), copy.morphTargetsRelative]).toEqual([lists(geometry), true]);
  expect(copy.morphAttributes.position!.map(({ name }) => name)).toEqual(["wide", "deep"]);
  copy.morphAttributes.position![0]!.setX(0, 99);
  expect(lists(geometry)[0]![0]).toBe(-1);
});

test("shapes that take turns in one list still do so in a copy", () => {
  const geometry = triangle(true);
  const both = new InterleavedBuffer(
    Float32Array.from({ length: 18 }, (_, i) => i),
    6,
  );
  geometry.morphAttributes.position = [new InterleavedBufferAttribute(both, 3, 0), new InterleavedBufferAttribute(both, 3, 3)];
  const [a, b] = geometry.clone().morphAttributes.position as [InterleavedBufferAttribute, InterleavedBufferAttribute];
  expect(a.data).toBe(b.data);
  expect(a.data).not.toBe(both);
  expect([a.getX(2), b.getX(2)]).toEqual([12, 15]);
});

test("a geometry without an index has its other shapes in the same order as its points", () => {
  const geometry = triangle(true).setIndex([2, 0, 1, 0, 2, 1]);
  const flat = geometry.toNonIndexed();
  expect(flat.morphTargetsRelative).toBe(true);
  expect(lists(flat)).toEqual([
    [0, 1, 0, -1, 0, 0, 3, 0, 0, -1, 0, 0, 0, 1, 0, 3, 0, 0],
    [1, 1, 1, 0, 0, 1, 0, 0, -4, 0, 0, 1, 1, 1, 1, 0, 0, -4],
  ]);
});

test("moving a geometry moves its points, and leaves its other shapes as they are", () => {
  const geometry = triangle(true).applyMatrix4(new Matrix4().makeTranslation(1, 2, 3));
  expect([...geometry.getAttribute("position").array].slice(0, 3)).toEqual([1, 2, 3]);
  expect(lists(geometry)).toEqual(lists(triangle(true)));
});

test("points in the same place are only made one if they are so in every shape", () => {
  const geometry = new BufferGeometry().setAttribute("position", floats(1, 0, 0, 1, 0, 0, 1, 0, 0));
  geometry.morphAttributes.position = [floats(5, 0, 0, 5, 0, 0, 6, 0, 0)];
  const merged = mergeVertices(geometry);
  expect([...merged.getAttribute("position").array]).toEqual([1, 0, 0, 1, 0, 0]);
  expect(lists(merged)).toEqual([[5, 0, 0, 6, 0, 0]]);
  expect([...merged.index!.array]).toEqual([0, 0, 1]);
});

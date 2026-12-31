/** With `wireframe` only the edges of the triangles are drawn. The points stay where they are, and only the list of corners is another one. */
import { expect, test } from "bun:test";
import { BoxGeometry, BufferAttribute, BufferGeometry, Mesh, MeshBasicMaterial, PerspectiveCamera, Scene, SphereGeometry } from "../core/index.ts";
import { wiresOf } from "../core/geometry/wires.ts";
import { Looker } from "./drawn.ts";

/** The ends of all lines, two by two. */
const lines = (shape: BufferGeometry): string[] => {
  const { array } = wiresOf(shape).index!;
  return Array.from({ length: array.length / 2 }, (_, i) => `${array[i * 2]}-${array[i * 2 + 1]}`);
};
/** Two triangles that share an edge. */
function kite(index: number[] | null): BufferGeometry {
  const shape = new BufferGeometry().setAttribute("position", new BufferAttribute(new Float32Array([0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0, 2, 2, 0, 3, 3, 0]), 3));
  return index ? shape.setIndex(index) : shape;
}

test("every triangle has three lines, with a list of corners and without one", () => {
  expect(lines(kite([0, 1, 2, 0, 2, 3]))).toEqual(["0-1", "1-2", "2-0", "0-2", "2-3", "3-0"]);
  expect(lines(kite(null))).toEqual(["0-1", "1-2", "2-0", "3-4", "4-5", "5-3"]);
  // What is left over at the end is no triangle.
  expect(lines(kite([0, 1, 2, 0, 2]))).toEqual(["0-1", "1-2", "2-0"]);
});

test("the points are those of the shape itself", () => {
  const shape = new BoxGeometry();
  const wires = wiresOf(shape);
  expect(wires.attributes).toBe(shape.attributes);
  expect(wires.boundingSphere).toBe(shape.boundingSphere!);
  expect(wires.boundingSphere!.radius).toBeCloseTo(Math.sqrt(0.75));
  expect(wiresOf(shape)).toBe(wires);
});

test("where only a part of a shape is drawn, twice as many ends are drawn of its lines", () => {
  const shape = new BoxGeometry();
  shape.setDrawRange(6, 12);
  const wires = wiresOf(shape);
  expect(wires.drawRange).toEqual({ start: 12, count: 24 });
  expect(wires.groups).toEqual(shape.groups.map(({ start, count, materialIndex }) => ({ start: start * 2, count: count * 2, materialIndex })));
  shape.clearGroups();
  shape.setDrawRange(0, Infinity);
  wiresOf(shape);
  expect(wires.groups).toEqual([]);
  expect(wires.drawRange).toEqual({ start: 0, count: Infinity });
});

test("the lines are made again when the corners are others, and not for anything else", () => {
  const shape = kite([0, 1, 2, 0, 2, 3]);
  const first = wiresOf(shape).index;
  shape.attributes.position!.needsUpdate = true;
  expect(wiresOf(shape).index).toBe(first);
  shape.index!.setX(5, 4);
  shape.index!.needsUpdate = true;
  expect(lines(shape).slice(3)).toEqual(["0-2", "2-4", "4-0"]);
  shape.setIndex([1, 2, 3]);
  expect(lines(shape)).toEqual(["1-2", "2-3", "3-1"]);
  shape.setIndex(null);
  expect(lines(shape)).toHaveLength(6);
});

test("a shape with very many points gets longer numbers", () => {
  const small = new BufferGeometry().setAttribute("position", new BufferAttribute(new Float32Array(65535 * 3), 3));
  expect(wiresOf(small).index!.array).toBeInstanceOf(Uint16Array);
  const large = new BufferGeometry().setAttribute("position", new BufferAttribute(new Float32Array(65538 * 3), 3));
  const { array } = wiresOf(large).index!;
  expect(array).toBeInstanceOf(Uint32Array);
  expect(Array.from(array.slice(-6))).toEqual([65535, 65536, 65536, 65537, 65537, 65535]);
});

test("what is thrown away takes its lines with it", () => {
  const shape = new BoxGeometry();
  let gone = 0;
  const wires = wiresOf(shape);
  wires.addEventListener("dispose", () => gone++);
  shape.dispose();
  expect(gone).toBe(1);
  // Whoever goes on drawing it finds them there again.
  expect(lines(shape)).toHaveLength(36);
});

/** A few things in a row, all in sight. */
function row(count: number, shape = new SphereGeometry(0.2, 8, 6)): { meshes: Mesh<BufferGeometry, MeshBasicMaterial>[]; looker: Looker } {
  const scene = new Scene();
  const camera = new PerspectiveCamera(60, 1, 0.1, 100);
  camera.position.z = 10;
  const meshes = Array.from({ length: count }, (_, i) => {
    const mesh = new Mesh<BufferGeometry, MeshBasicMaterial>(shape, new MeshBasicMaterial({ wireframe: true }));
    mesh.name = `${i}`;
    mesh.position.x = i - count / 2;
    scene.add(mesh);
    return mesh;
  });
  return { meshes, looker: new Looker(scene, camera) };
}
const drawn = (looker: Looker): string[] =>
  looker
    .look()
    .map((names) => names.sort().join(""))
    .sort();

test("things of which only the edges are seen are drawn in one go as well", () => {
  const { looker } = row(6);
  expect(drawn(looker)).toEqual(["012345"]);
  const [crowd] = looker.roster.seen;
  expect(crowd!.wired).toBe(true);
  expect(crowd!.mode).toBe(1);
});

test("whoever is filled and then is not finds the others who are like it", () => {
  const { meshes, looker } = row(6);
  drawn(looker);
  for (const i of [1, 3]) meshes[i]!.material.wireframe = false;
  expect(drawn(looker)).toEqual(["0245", "13"]);
  meshes[1]!.material.wireframe = true;
  meshes[0]!.material.wireframe = false;
  expect(drawn(looker)).toEqual(["03", "1245"]);
  for (const { material } of meshes) material.wireframe = false;
  expect(drawn(looker)).toEqual(["012345"]);
  expect(looker.roster.seen.filter(({ count }) => count > 0).every(({ mode }) => mode === 4)).toBe(true);
});

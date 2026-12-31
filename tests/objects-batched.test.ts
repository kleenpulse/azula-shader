/** Batches: many things of several shapes that are one mesh for whoever uses them. */
import { expect, test } from "bun:test";
import {
  BatchedMesh,
  Box3,
  BoxGeometry,
  Color,
  ConeGeometry,
  InterleavedBuffer,
  InterleavedBufferAttribute,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  Object3D,
  ObjectLoader,
  Raycaster,
  Scene,
  Sphere,
  SphereGeometry,
  Vector3,
  Vector4,
  type BufferGeometry,
} from "../index.ts";

const at = (x: number, y = 0, z = 0) => new Matrix4().makeTranslation(x, y, z);
/** Two shapes, and three things that stand side by side. */
function batch() {
  const mesh = new BatchedMesh(10, 200, 600, new MeshBasicMaterial());
  const box = mesh.addGeometry(new BoxGeometry());
  const cone = mesh.addGeometry(new ConeGeometry(0.5, 1, 6));
  const things = [box, cone, box].map((shape, i) => {
    const id = mesh.addInstance(shape);
    mesh.setMatrixAt(id, at(i * 3));
    return id;
  });
  return { mesh, box, cone, things };
}
const down = (x: number) => new Raycaster(new Vector3(x, 9, 0.1), new Vector3(0, -1, 0));

test("things and shapes have numbers, and a number that is free goes to the next one", () => {
  const { mesh, box, cone, things } = batch();
  expect([box, cone, ...things]).toEqual([0, 1, 0, 1, 2]);
  mesh.deleteInstance(2).deleteInstance(0);
  expect(mesh.instanceCount).toBe(1);
  expect(() => mesh.getMatrixAt(0, new Matrix4())).toThrow("no thing with the number 0");
  mesh.setColorAt(1, new Color(0xff0000));
  expect([mesh.addInstance(cone), mesh.addInstance(cone), mesh.addInstance(cone)]).toEqual([0, 2, 3]);
  // It begins as if nobody had been there before.
  expect(mesh.getMatrixAt(2, new Matrix4()).equals(new Matrix4())).toBe(true);
  expect(mesh.getColorAt(2, new Vector4()).toArray()).toEqual([1, 1, 1, 1]);
  expect(mesh.getVisibleAt(2)).toBe(true);

  mesh.deleteGeometry(cone);
  expect(mesh.instanceCount).toBe(0);
  expect(() => mesh.addInstance(cone)).toThrow("no geometry 1");
  expect(mesh.addGeometry(new SphereGeometry(1, 8, 6))).toBe(cone);
});

test("a thing keeps what it is told", () => {
  const { mesh, cone } = batch();
  mesh.setColorAt(1, new Vector4(0.5, 2, 3, 0.25));
  expect(mesh.getColorAt(1, new Vector4()).toArray()).toEqual([0.5, 2, 3, 0.25]);
  // A colour says nothing about how solid something is.
  mesh.setColorAt(1, new Color(0.25, 0.5, 0.75));
  expect(mesh.getColorAt(1, new Vector4()).toArray()).toEqual([0.25, 0.5, 0.75, 0.25]);
  expect(mesh.getColorAt(0, new Color()).getHex()).toBe(0xffffff);
  expect(mesh.setVisibleAt(0, false).getVisibleAt(0)).toBe(false);
  expect(mesh.setGeometryIdAt(0, cone).getGeometryIdAt(0)).toBe(cone);
  const far = at(1 / 3, 1e-7, 123456.789);
  expect(mesh.setMatrixAt(2, far).getMatrixAt(2, new Matrix4()).elements).toEqual(far.elements);
});

test("a shape is copied, so the one it was made from can be used again", () => {
  const mesh = new BatchedMesh(4, 100, 200);
  const shape = new BoxGeometry();
  mesh.addInstance(mesh.addGeometry(shape));
  shape.scale(5, 5, 5);
  mesh.addInstance(mesh.addGeometry(shape));
  const size = (id: number) => mesh.getBoundingBoxAt(id, new Box3())!.max.x;
  expect([size(0), size(1)]).toEqual([0.5, 2.5]);
  mesh.setGeometryAt(0, new BoxGeometry(3, 1, 1));
  expect(size(0)).toBe(1.5);
  expect(mesh.getBoundingSphereAt(0, new Sphere())!.radius).toBeCloseTo(Math.hypot(1.5, 0.5, 0.5));
  mesh.setMatrixAt(0, at(0, 7));
  mesh.computeBoundingBox();
  expect(mesh.boundingBox).toEqual(new Box3(new Vector3(-2.5, -2.5, -2.5), new Vector3(2.5, 7.5, 2.5)));
});

test("in the long arrays each shape stands where its range says", () => {
  const { mesh, box, cone } = batch();
  const check = (id: number, shape: BufferGeometry) => {
    const { vertexStart, vertexCount, indexStart, indexCount, start, count } = mesh.getGeometryRangeAt(id);
    const { position, uv } = mesh.geometry.attributes;
    expect([start, count]).toEqual([indexStart, indexCount]);
    expect(position!.array.slice(vertexStart * 3, (vertexStart + vertexCount) * 3)).toEqual(shape.attributes.position!.array);
    expect(uv!.array.slice(vertexStart * 2, (vertexStart + vertexCount) * 2)).toEqual(shape.attributes.uv!.array);
    expect([...mesh.geometry.index!.array.slice(indexStart, indexStart + indexCount)]).toEqual([...shape.index!.array].map((i) => i + vertexStart));
  };
  check(box, new BoxGeometry());
  check(cone, new ConeGeometry(0.5, 1, 6));
  expect(mesh.geometry).toBe(mesh.geometry);
  mesh.deleteGeometry(box);
  const before = mesh.unusedVertexCount;
  mesh.optimize();
  expect(mesh.unusedVertexCount).toBe(before + 24);
  expect(mesh.getGeometryRangeAt(cone).vertexStart).toBe(0);
  check(cone, new ConeGeometry(0.5, 1, 6));
});

test("when there is no room it says so, and nothing has changed", () => {
  const mesh = new BatchedMesh(1, 30, 40);
  mesh.addInstance(mesh.addGeometry(new BoxGeometry()));
  expect(() => mesh.addInstance(0)).toThrow("setInstanceCount");
  expect(() => mesh.addGeometry(new BoxGeometry())).toThrow("setGeometrySize");
  expect(() => new BatchedMesh(1, 90, 90).addGeometry(new ConeGeometry(1, 1, 3), 2)).toThrow("set aside");
  expect(() => mesh.addGeometry(new BoxGeometry().toNonIndexed())).toThrow("index");
  expect(() => mesh.addGeometry(new BoxGeometry().deleteAttribute("uv"))).toThrow('no "uv"');
  expect(() => mesh.setGeometrySize(20, 40)).toThrow("so small");
  expect(() => mesh.setInstanceCount(0)).toThrow("so small");
  expect([mesh.instanceCount, mesh.unusedVertexCount, mesh.unusedIndexCount]).toEqual([1, 6, 4]);
  mesh.setInstanceCount(2);
  mesh.setGeometrySize(60, 90);
  expect(mesh.addInstance(mesh.addGeometry(new BoxGeometry()))).toBe(1);
});

test("arrays that several attributes share are taken apart", () => {
  const shape = new BoxGeometry();
  const both = new InterleavedBuffer(new Float32Array(24 * 5), 5);
  const place = new InterleavedBufferAttribute(both, 3, 0);
  for (let i = 0; i < 24; i++) place.setXYZ(i, shape.attributes.position!.getX(i), shape.attributes.position!.getY(i), shape.attributes.position!.getZ(i));
  const mixed = new BoxGeometry().setAttribute("position", place).setAttribute("uv", new InterleavedBufferAttribute(both, 2, 3));
  const mesh = new BatchedMesh(1, 60, 90);
  mesh.addGeometry(shape);
  mesh.addGeometry(mixed);
  expect(mesh.geometry.attributes.position!.array.slice(72, 144)).toEqual(shape.attributes.position!.array);
});

test("whoever goes through a scene meets one thing", () => {
  const { mesh } = batch();
  mesh.name = "crowd";
  const mark = new Object3D();
  mesh.add(mark);
  const met: Object3D[] = [];
  new Scene().add(mesh).traverse((object) => void met.push(object));
  expect(met.slice(1)).toEqual([mesh, mark]);
  expect(mesh.getObjectsByProperty("type", "Mesh")).toEqual([]);
  expect(mesh.toJSON().object.children.length).toBe(1);
});

test("a ray says which of them it meets, wherever they are now", () => {
  const { mesh, box } = batch();
  mesh.position.x = 100;
  mesh.updateMatrixWorld();
  expect(down(3).intersectObject(mesh)).toEqual([]);
  const [hit, ...others] = down(106).intersectObject(mesh);
  expect(others.length).toBe(0);
  expect([hit!.object, hit!.batchId, hit!.distance]).toEqual([mesh, 2, 8.5]);
  // The corners are those of the long arrays.
  const { position } = mesh.geometry.attributes;
  const corners = [hit!.face!.a, hit!.face!.b, hit!.face!.c].map((i) => new Vector3().fromBufferAttribute(position!, i).y);
  expect(corners).toEqual([0.5, 0.5, 0.5]);
  expect([...mesh.geometry.index!.array.slice(hit!.faceIndex! * 3, hit!.faceIndex! * 3 + 3)]).toEqual([hit!.face!.a, hit!.face!.b, hit!.face!.c]);

  mesh.setMatrixAt(2, at(20));
  mesh.setMatrixAt(mesh.addInstance(box), at(20, 3));
  expect(down(106).intersectObject(mesh)).toEqual([]);
  expect(
    down(120)
      .intersectObject(mesh)
      .map(({ batchId }) => batchId),
  ).toEqual([3, 2]);
  const ray = Object.assign(down(120), { firstHitOnly: true });
  expect(ray.intersectObject(mesh).map(({ batchId }) => batchId)).toEqual([3]);
  mesh.setVisibleAt(3, false);
  expect(ray.intersectObject(mesh).map(({ batchId }) => batchId)).toEqual([2]);
});

test("what is set for the batch holds for everything in it", () => {
  const { mesh } = batch();
  const material = new MeshBasicMaterial();
  Object.assign(mesh, { castShadow: true, receiveShadow: true, renderOrder: 3, material, customDepthMaterial: material, perObjectFrustumCulled: false });
  mesh.layers.set(2);
  for (const thing of mesh._members) {
    const { castShadow, receiveShadow, renderOrder, customDepthMaterial, frustumCulled, layers } = thing;
    expect([castShadow, receiveShadow, renderOrder, customDepthMaterial, frustumCulled, layers.mask]).toEqual([true, true, 3, material, false, 4]);
    expect(thing.material).toBe(material);
  }
});

test("a copy goes its own way, and so does what comes out of a file", () => {
  const { mesh, cone } = batch();
  mesh.setColorAt(1, new Vector4(1, 0.5, 0.25, 0.5));
  mesh.deleteInstance(0).setVisibleAt(1, false);
  mesh.add(new Mesh());
  for (const again of [mesh.clone(), new ObjectLoader().parse(JSON.parse(JSON.stringify(mesh))) as BatchedMesh]) {
    expect(again).toBeInstanceOf(BatchedMesh);
    expect([again.instanceCount, again.maxInstanceCount, again.unusedVertexCount, again.children.length]).toEqual([2, 10, mesh.unusedVertexCount, 2]);
    expect(again.getMatrixAt(2, new Matrix4()).elements).toEqual(at(6).elements);
    expect(again.getColorAt(1, new Vector4()).toArray()).toEqual([1, 0.5, 0.25, 0.5]);
    expect([again.getVisibleAt(1), again.getVisibleAt(2), again.getGeometryIdAt(1)]).toEqual([false, true, cone]);
    expect(again.geometry.attributes.position!.array).toEqual(mesh.geometry.attributes.position!.array);
    again.setMatrixAt(2, at(50)).setColorAt(1, new Color(0, 0, 0));
    expect(again.addInstance(cone)).toBe(0);
  }
  expect(mesh.getMatrixAt(2, new Matrix4()).elements).toEqual(at(6).elements);
  expect(mesh.getColorAt(1, new Vector4()).x).toBe(1);
  expect(mesh.instanceCount).toBe(2);
});

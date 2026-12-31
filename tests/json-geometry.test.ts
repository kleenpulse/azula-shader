/** Geometries, their attributes and curves as JSON: short where that says it all, and point by point where somebody has changed something. */
import { expect, test } from "bun:test";
import * as A from "../index.ts";

type Loose = Record<string, any>; // eslint-disable-line
const filed = (thing: { toJSON(): object }): Loose => JSON.parse(JSON.stringify(thing));
/** Through a mesh, because that is how a geometry gets into a file together with its shapes. */
function there<T extends A.BufferGeometry>(geometry: T): [again: T, json: Loose] {
  const json = filed(new A.Mesh(geometry));
  const mesh = new A.ObjectLoader().parse(json) as A.Mesh<T>;
  return [mesh.geometry, json.geometries[0]];
}
const points = (geometry: A.BufferGeometry) => ({
  ...Object.fromEntries(Object.entries(geometry.attributes).map(([name, { array }]) => [name, array])),
  index: geometry.index?.array,
  groups: geometry.groups,
});

const way = [new A.Vector3(-2, 0, 0), new A.Vector3(-1, 1, 1), new A.Vector3(1, 0, -1), new A.Vector3(2, 1, 0)] as const;
const flat = [new A.Vector2(0, -1), new A.Vector2(0.8, -0.2), new A.Vector2(0.3, 1)];
function outline(): A.Shape {
  const shape = new A.Shape().moveTo(0, 0).lineTo(2, 0).quadraticCurveTo(3, 1, 2, 2) as A.Shape;
  shape.bezierCurveTo(1.5, 3, 0.5, 3, 0, 2).lineTo(0, 0);
  shape.holes.push(new A.Path().absarc(1, 1, 0.3, 0, Math.PI * 2, true) as A.Path);
  return shape;
}
const solids: A.BufferGeometry[] = [
  new A.BoxGeometry(1, 2, 3, 2, 3, 1),
  new A.CapsuleGeometry(0.7, 1.5, 3, 7, 2),
  new A.CircleGeometry(1.5, 9, 0.2, 4),
  new A.ConeGeometry(0.7, 1.4, 6, 2, true, 0.1, 5),
  new A.CylinderGeometry(0.5, 0.7, 1.2, 7, 2, false, 0.3, 4),
  new A.DodecahedronGeometry(1.1, 1),
  new A.IcosahedronGeometry(1.2, 2),
  new A.OctahedronGeometry(1.3, 1),
  new A.TetrahedronGeometry(1.4),
  new A.PolyhedronGeometry([1, 1, 1, -1, -1, 1, -1, 1, -1, 1, -1, -1], [2, 1, 0, 0, 3, 2, 1, 3, 0, 2, 3, 1], 1.5, 1),
  new A.LatheGeometry(flat, 8, 0.1, 3),
  new A.PlaneGeometry(2, 3, 4, 5),
  new A.RingGeometry(0.4, 1.4, 11, 2, 0.5, 3),
  new A.SphereGeometry(0.9, 12, 7, 0.1, 4, 0.2, 2),
  new A.TorusGeometry(1, 0.3, 6, 13, 4),
  new A.TorusKnotGeometry(1, 0.2, 40, 5, 3, 4),
  new A.TubeGeometry(new A.CatmullRomCurve3([...way], true, "chordal", 0.3), 20, 0.2, 5, true),
  new A.TubeGeometry(new A.CubicBezierCurve3(...way), 12, 0.3, 6),
  new A.TubeGeometry(new A.QuadraticBezierCurve3(way[0], way[1], way[2]), 12, 0.3, 6),
  new A.TubeGeometry(new A.LineCurve3(way[0], way[1]), 3, 0.3, 6),
  new A.ShapeGeometry(outline(), 7),
  new A.ShapeGeometry([outline(), outline()], 5),
  new A.ExtrudeGeometry(outline(), { depth: 0.4, steps: 2, bevelSegments: 2, bevelSize: 0.05, bevelThickness: 0.1, curveSegments: 6 }),
  new A.ExtrudeGeometry([outline()], { bevelEnabled: false, curveSegments: 4, steps: 10, extrudePath: new A.CatmullRomCurve3([...way]) }),
];

test.each(solids.map((geometry) => [geometry.type, geometry] as const))("a %s is written as what it was made with", (_, geometry) => {
  geometry.name = "solid";
  geometry.userData = { made: "here" };
  const [again, json] = there(geometry);
  expect(json.data).toBeUndefined();
  expect(again.constructor).toBe(geometry.constructor);
  expect(points(again)).toEqual(points(geometry));
  expect([again.uuid, again.name, again.userData]).toEqual([geometry.uuid, "solid", { made: "here" }]);
  // Nothing in the file has changed by being read, so it can be read again.
  expect(points(there(again)[0])).toEqual(points(geometry));
});

test("a geometry that somebody has worked on is written point by point, so that nothing of it is lost", () => {
  const moved = new A.BoxGeometry().translate(1, 2, 3);
  const painted = new A.SphereGeometry(1, 4, 3);
  painted.setAttribute("color", new A.Uint8BufferAttribute(new Uint8Array(painted.attributes.position!.count * 3).fill(200), 3, true));
  const split = new A.PlaneGeometry();
  split.addGroup(0, 3, 0);
  split.addGroup(3, 3, 1);
  const loose = new A.TorusGeometry().toNonIndexed();
  for (const geometry of [moved, painted, split, loose]) {
    const [again, json] = there(geometry);
    expect(json.data).toBeDefined();
    expect(points(again)).toEqual(points(geometry));
  }
});

test("a part that is drawn and a ball that was made larger by hand stay as they are", () => {
  const [half, endless, usual] = [new A.TubeGeometry(), new A.BoxGeometry(), new A.BoxGeometry()];
  half.setDrawRange(6, 30);
  endless.boundingSphere = new A.Sphere(new A.Vector3(1, 2, 3), Infinity);
  usual.computeBoundingSphere();
  expect(there(half)[0].drawRange).toEqual({ start: 6, count: 30 });
  const [again, json] = there(endless);
  expect([again.boundingSphere, json.data]).toEqual([endless.boundingSphere, undefined]);
  expect(there(usual)[1].boundingSphere).toBeUndefined();
  endless.deleteAttribute("uv");
  expect(there(endless)[0].boundingSphere).toEqual(endless.boundingSphere);
});

test("what three.js could not make from a short note is written point by point, too", () => {
  const winding = new A.CurvePath<A.Vector3>();
  winding.add(new A.LineCurve3(way[0], way[1]));
  winding.add(new A.LineCurve3(way[1], way[2]));
  const box = new A.BoxGeometry();
  for (const geometry of [new A.TubeGeometry(winding, 6), new A.EdgesGeometry(box), new A.WireframeGeometry(box), new A.RoundedBoxGeometry(1, 1, 1, 2, 0.1)]) {
    const [again, json] = there(geometry);
    expect(json.type).toBe("BufferGeometry");
    expect(points(again)).toEqual(points(geometry));
  }
});

test("the edges and wires of a file from three.js are made again", () => {
  const box = new A.BoxGeometry(1, 2, 3);
  const about = { uuid: "a", geometry: { ...filed(box) } };
  const read = new A.ObjectLoader().parseGeometries([
    { ...about, type: "EdgesGeometry", thresholdAngle: 1 },
    { ...about, uuid: "b", type: "WireframeGeometry" },
  ]);
  expect(points(read.a!)).toEqual(points(new A.EdgesGeometry(box)));
  expect(points(read.b!)).toEqual(points(new A.WireframeGeometry(box)));
});

test("attributes come back with their kind of number, their names and how often they change", () => {
  const geometry = new A.BufferGeometry();
  geometry.setAttribute("position", new A.Float32BufferAttribute([0, 0, 0, 1, 0, 0, 0, 1, 0], 3).setUsage(A.DynamicDrawUsage));
  geometry.setAttribute("paint", Object.assign(new A.Uint8BufferAttribute([255, 0, 0, 0, 255, 0, 0, 0, 255], 3, true), { name: "by hand" }));
  geometry.setAttribute("id", Object.assign(new A.Int32BufferAttribute([1, -2, 3], 1), { gpuType: A.IntType }));
  geometry.setAttribute("half", new A.Float16BufferAttribute([0.5, 1.5, 2.5], 1));
  geometry.setIndex([0, 1, 2]);
  geometry.addGroup(0, 3, 2);
  geometry.setDrawRange(0, 2);
  geometry.computeBoundingSphere();
  const again = new A.BufferGeometryLoader().parse(filed(geometry));
  const { position, paint, id, half } = again.attributes as Record<string, A.BufferAttribute>;
  expect([position!.usage, position!.array]).toEqual([A.DynamicDrawUsage, geometry.attributes.position!.array]);
  expect(paint).toMatchObject({ name: "by hand", normalized: true, itemSize: 3, array: new Uint8Array([255, 0, 0, 0, 255, 0, 0, 0, 255]) });
  expect(id).toMatchObject({ gpuType: A.IntType, array: new Int32Array([1, -2, 3]) });
  expect([0, 1, 2].map((i) => half!.getX(i))).toEqual([0.5, 1.5, 2.5]);
  expect(again.index!.array).toEqual(geometry.index!.array);
  expect(again.groups).toEqual([{ start: 0, count: 3, materialIndex: 2 }]);
  expect(again.drawRange).toEqual({ start: 0, count: 2 });
  expect(again.boundingSphere!.radius).toBe(geometry.boundingSphere!.radius);
});

test("fractions of 16 bits stay what they are, by themselves and interleaved", () => {
  const { Float16Array: Halves } = globalThis as unknown as { Float16Array: Float32ArrayConstructor };
  const geometry = new A.BufferGeometry().setAttribute("position", new A.Float16BufferAttribute([0.5, 1.5, 2.5], 3));
  geometry.setAttribute("low", new A.InterleavedBufferAttribute(new A.InterleavedBuffer(new Halves([4.5, -0.25, 8]), 3), 3, 0));
  const [again, json] = there(geometry);
  const { position, low } = again.attributes as Record<string, A.BufferAttribute>;
  expect(json.data.attributes.position.type).toBe("Float16Array");
  expect([position!.array, low!.array].map((array) => array.constructor.name)).toEqual(["Float16Array", "Float16Array"]);
  expect([position, low].map((a) => [a!.getX(0), a!.getY(0), a!.getZ(0)])).toEqual([
    [0.5, 1.5, 2.5],
    [4.5, -0.25, 8],
  ]);
});

test("interleaved attributes still share one buffer, however many bytes it has", () => {
  const geometry = new A.BufferGeometry();
  const numbers = new A.InterleavedBuffer(new Float32Array([0, 0, 0, 9, 1, 0, 0, 8, 0, 1, 0, 7]), 4);
  geometry.setAttribute("position", new A.InterleavedBufferAttribute(numbers, 3, 0));
  geometry.setAttribute("heat", new A.InterleavedBufferAttribute(numbers, 1, 3));
  // Nine bytes, which are not a whole number of four.
  const bytes = new A.InterleavedBuffer(new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8, 9]), 3);
  geometry.setAttribute("low", new A.InterleavedBufferAttribute(bytes, 3, 0, true));
  const again = new A.BufferGeometryLoader().parse(filed(geometry));
  const { position, heat, low } = again.attributes as unknown as Record<string, A.InterleavedBufferAttribute>;
  expect(position!.data).toBe(heat!.data);
  expect([heat!.getX(0), heat!.getX(1), heat!.getX(2)]).toEqual([9, 8, 7]);
  expect([low!.data.array, low!.normalized]).toEqual([bytes.array, true]);
  // By itself, an attribute brings its numbers along.
  expect(filed(geometry.attributes.heat!)).toMatchObject({ itemSize: 1, array: [9, 8, 7] });
});

test("copies keep how often each value is used and how many of them there are", () => {
  const geometry = new A.InstancedBufferGeometry();
  geometry.setAttribute("position", new A.Float32BufferAttribute([0, 0, 0, 1, 0, 0, 0, 1, 0], 3));
  geometry.setAttribute("shift", new A.InstancedBufferAttribute(new Float32Array([1, 2, 3, 4, 5, 6]), 3, false, 2));
  geometry.setAttribute("tone", new A.InterleavedBufferAttribute(new A.InstancedInterleavedBuffer(new Float32Array(8), 4, 3), 3, 1));
  geometry.instanceCount = 3;
  const [again] = there(geometry);
  expect(again).toBeInstanceOf(A.InstancedBufferGeometry);
  expect(again.instanceCount).toBe(3);
  expect(again.attributes.shift).toMatchObject({ isInstancedBufferAttribute: true, meshPerAttribute: 2 });
  expect((again.attributes.tone as unknown as A.InterleavedBufferAttribute).data).toMatchObject({ meshPerAttribute: 3, stride: 4 });
  // As many as there is room for is more than JSON has a number for.
  geometry.instanceCount = Infinity;
  expect(there(geometry)[0].instanceCount).toBe(Infinity);
});

test("the other shapes of a geometry come along, by their names", () => {
  const geometry = new A.BufferGeometry().setAttribute("position", new A.Float32BufferAttribute([0, 0, 0, 1, 0, 0, 0, 1, 0], 3));
  geometry.morphAttributes.position = [Object.assign(new A.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 0, 0, 1], 3), { name: "smile" })];
  geometry.morphTargetsRelative = true;
  const [again] = there(geometry);
  expect(again.morphTargetsRelative).toBe(true);
  expect(again.morphAttributes.position![0]).toMatchObject({ name: "smile", array: new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1]) });
});

test("groups have had other names in older files", () => {
  const data = { attributes: { position: { itemSize: 3, type: "Float32Array", array: [0, 0, 0] } } };
  const loader = new A.BufferGeometryLoader();
  const group = { start: 3, count: 6, materialIndex: 1 };
  for (const name of ["groups", "drawcalls", "offsets"]) expect(loader.parse({ data: { ...data, [name]: [group] } }).groups, name).toEqual([group]);
  expect(() => loader.parse({ type: "BoxGeometry", width: 1 })).toThrow("no geometry that is written point by point");
  expect(() => loader.parse({ data: { attributes: { position: { itemSize: 3, type: "Map", array: [] } } } })).toThrow('there is no array called "Map"');
});

const curves: [A.Curve<A.Vector2> | A.Curve<A.Vector3>, new () => { fromJSON(json: Loose): unknown }][] = [
  [new A.ArcCurve(1, 2, 3, 0.1, 2, true), A.ArcCurve],
  [new A.EllipseCurve(1, 2, 3, 4, 0.1, 5, true, 0.7), A.EllipseCurve],
  [new A.LineCurve(flat[0], flat[1]), A.LineCurve],
  [new A.LineCurve3(way[0], way[1]), A.LineCurve3],
  [new A.QuadraticBezierCurve(flat[0], flat[1], flat[2]), A.QuadraticBezierCurve],
  [new A.QuadraticBezierCurve3(way[0], way[1], way[2]), A.QuadraticBezierCurve3],
  [new A.CubicBezierCurve(flat[0], flat[1], flat[2], flat[0]), A.CubicBezierCurve],
  [new A.CubicBezierCurve3(...way), A.CubicBezierCurve3],
  [new A.SplineCurve(flat), A.SplineCurve],
  [new A.CatmullRomCurve3([...way], true, "catmullrom", 0.2), A.CatmullRomCurve3],
  [outline(), A.Shape],
];
test.each(curves.map(([curve, Kind]) => [curve.type, curve, Kind] as const))("a curve of the kind %s comes back", (_, curve, Kind) => {
  curve.arcLengthDivisions = 60;
  const again = new Kind();
  again.fromJSON(filed(curve));
  expect(filed(again as typeof curve)).toEqual(filed(curve));
  const [a, b] = [curve, again as typeof curve].map((one) => (one.getSpacedPoints(7) as A.Vector3[]).map((point) => point.toArray()));
  expect(b).toEqual(a!);
});

test("a shape comes back with its holes", () => {
  const again = new A.Shape().fromJSON(filed(outline()));
  expect(again.holes[0]!.curves[0]).toBeInstanceOf(A.EllipseCurve);
  expect(A.ShapeUtils.area(again.getPoints())).toBeCloseTo(A.ShapeUtils.area(outline().getPoints()), 12);
});

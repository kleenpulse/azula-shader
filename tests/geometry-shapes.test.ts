/** Scenes reach into shapes by the number of a point, so each has the points of its namesake in three.js, in the same order. */
import { expect, test } from "bun:test";
import {
  BoxGeometry,
  CapsuleGeometry,
  CatmullRomCurve3,
  CircleGeometry,
  ConeGeometry,
  CylinderGeometry,
  DodecahedronGeometry,
  ExtrudeGeometry,
  IcosahedronGeometry,
  LatheGeometry,
  LineCurve3,
  OctahedronGeometry,
  Path,
  PlaneGeometry,
  PolyhedronGeometry,
  RingGeometry,
  RoundedBoxGeometry,
  Shape,
  ShapeGeometry,
  SphereGeometry,
  TetrahedronGeometry,
  TorusGeometry,
  TorusKnotGeometry,
  TubeGeometry,
  type BufferGeometry,
} from "../core/geometry/index.ts";
import { Vector2 } from "../core/math/vector2.ts";
import { Vector3 } from "../core/math/vector3.ts";

/** Five corners, a square hole and a round one. */
const house = () => {
  const shape = new Shape([new Vector2(0, 0), new Vector2(4, 0), new Vector2(4, 3), new Vector2(2, 5), new Vector2(0, 3)]);
  shape.holes.push(new Path([new Vector2(1, 1), new Vector2(2, 1), new Vector2(2, 2), new Vector2(1, 2)]));
  shape.holes.push(new Path().absarc(3, 2, 0.5, 0, Math.PI * 2, true));
  return shape;
};
/** One line of every kind. */
const leaf = () => new Shape().moveTo(0, 0).bezierCurveTo(1, 0, 2, 1, 2, 2).quadraticCurveTo(0.5, 2, 0, 1).lineTo(0, 0);
const loop = () => new CatmullRomCurve3([new Vector3(0, 0, 0), new Vector3(2, 0, 1), new Vector3(2, 2, -1), new Vector3(0, 1, 0)], true);
const upright = () => new LineCurve3(new Vector3(0, 0, 0), new Vector3(0, 3, 0));
const profile = () => [new Vector2(0, 0), new Vector2(1, 0), new Vector2(1, 2), new Vector2(0.5, 2.5)];
const corners = [1, 0, 0, 0, 1, 0, 0, 0, 1, -1, -1, -1];
const faces = [0, 1, 2, 0, 3, 1, 1, 3, 2, 2, 3, 0];
const plain = { depth: 2, steps: 3, curveSegments: 5, bevelEnabled: false };
const bevelled = { depth: 0.5, bevelThickness: 0.1, bevelSize: 0.05, bevelOffset: -0.02, bevelSegments: 4 };

/** A test is called what it makes. */
const words = (make: () => unknown) => String(make).slice("() => ".length);
/** One number for a whole list. Every value counts in it, and so does its place. */
const digest = (values: ArrayLike<number>) => Array.from(values).reduce((sum, value, i) => sum + value * (((i * 7919) % 1009) + 1), 0);

type Row = [make: () => BufferGeometry, points: number, indices: number, position: number, normal: number, uv: number, index: number];

/** The digests of its lists as three.js r188 gives them. */
const shapes: Row[] = [
  [() => new PlaneGeometry(), 4, 6, 459, 2080, 2204, 4959],
  [() => new PlaneGeometry(2, 3, 4, 5), 30, 120, 772.5, 16192, 14801.65, 883036],
  [() => new PlaneGeometry(1, 2, 2.9, 3.1), 12, 36, 498.667, 6406, 7152.667, 110011],
  [() => new CircleGeometry(), 34, 96, 613.307, 17678, 17889.952, 556629],
  [() => new CircleGeometry(2, 5, 0.3, 4), 7, 15, 1045.232, 4370, 3625.817, 14187],
  [() => new CircleGeometry(1, 2), 5, 9, 764.506, 2966, 2939.092, 8079],
  [() => new RingGeometry(), 66, 192, 274.453, 33576, 33520.778, 3111597],
  [() => new RingGeometry(0.2, 3, 7, 3, 0.5, 4), 32, 126, -5669.081, 16844, 16093.992, 977491],
  [() => new SphereGeometry(), 561, 2880, -4113.367, -4113.367, 279132.422, 407529752],
  [() => new SphereGeometry(2, 7, 5), 48, 168, -2749.427, -1374.714, 24253.657, 2023384],
  [() => new SphereGeometry(1, 6, 4, 0.5, 2, 0.4, 1.5), 35, 144, 16633.569, 16633.569, 18339.667, 1247891],
  [() => new SphereGeometry(1, 8, 6, 0, Math.PI * 2, 0, Math.PI / 2), 63, 264, 16591.917, 16591.917, 33055.292, 4343623],
  [() => new SphereGeometry(1, 1, 1), 12, 18, -417.814, -417.814, 6430.333, 54002],
  [() => new CylinderGeometry(), 196, 384, 2486.147, 1158.635, 99628.345, 16406398],
  [() => new CylinderGeometry(0.5, 2, 3, 7, 4), 70, 210, 4585.183, 10581.663, 36450.074, 2852279],
  [() => new CylinderGeometry(1, 1, 1, 5, 1, true), 12, 30, 2151.914, 1961.914, 7085.4, 91677],
  [() => new CylinderGeometry(1, 0, 2, 6, 2, false, 0.3, 4), 34, 72, 7208.518, 1696.317, 16858.345, 499974],
  [() => new ConeGeometry(), 131, 192, -15517.73, -10602.926, 66555.696, 6755903],
  [() => new ConeGeometry(2, 3, 5, 2, true), 18, 45, 3044.039, 6717.209, 9975.1, 232059],
  [() => new TorusGeometry(), 637, 3456, 4753.352, -1763.365, 320287.479, 554573811],
  [() => new TorusGeometry(3, 0.5, 5, 9, 4), 60, 270, 26832.382, -540.355, 28955.2, 3991482],
  [() => new TorusGeometry(2, 0.5, 4, 6, 3, 1, 2), 35, 144, 24783.341, 9328.136, 18035.667, 1251263],
  [() => new TorusKnotGeometry(), 585, 3072, 17461.794, 838.726, 296485.094, 453049530],
  [() => new TorusKnotGeometry(2, 0.3, 20, 5, 3, 4), 126, 600, 7727.83, 1304.11, 63509.251, 18972997],
  [() => new LatheGeometry(), 39, 144, 284.385, 1598.393, 19947.25, 1404731],
  [() => new LatheGeometry(profile(), 7, 0.5, 4), 32, 126, 16288.34, -2988.065, 16602.429, 979846],
  [() => new CapsuleGeometry(), 90, 432, -4741.203, -4143.703, 45566.819, 9724012],
  [() => new CapsuleGeometry(0.5, 2, 3, 7, 4), 88, 420, -3756.039, -4878.078, 44673.669, 9263982],
  [() => new CapsuleGeometry(1, 0, 2, 2), 24, 90, -1329.236, -1329.236, 12012.25, 538121],
  [() => new BoxGeometry(), 24, 36, -356, -166, 12432, 224601],
  [() => new BoxGeometry(2, 3, 4, 2, 3, 1), 52, 132, 7255, -1012, 26897.667, 1822451],
  [() => new RoundedBoxGeometry(), 900, 0, 3805.426, 6698.261, 454868.736, 0],
  [() => new RoundedBoxGeometry(2, 1, 3, 3, 0.2), 1764, 0, 5910.479, 1517.895, 888351.694, 0],
  [() => new RoundedBoxGeometry(1, 2, 3, 1, 9), 324, 0, -4903.884, 1199.231, 163800.772, 0],
  [() => new RoundedBoxGeometry(1, 2, 3, 0), 24, 36, -356, -166, 12432, 224601],
  [() => new PolyhedronGeometry(corners, faces, 2, 1), 48, 0, 1089.9, 544.95, 25934.795, 0],
  [() => new TetrahedronGeometry(), 12, 0, 214.774, 329.09, 6640.844, 0],
  [() => new TetrahedronGeometry(2, 3), 192, 0, -5851.802, -2925.901, 97792.074, 0],
  [() => new OctahedronGeometry(), 24, 0, -1175, 877.572, 11836.5, 0],
  [() => new OctahedronGeometry(2, 2), 216, 0, 8537.171, 4268.585, 109679.154, 0],
  [() => new IcosahedronGeometry(), 60, 0, -234.809, -20.445, 32183.861, 0],
  [() => new IcosahedronGeometry(0.5, 4), 1500, 0, -2899.02, -5798.039, 764037.656, 0],
  [() => new DodecahedronGeometry(), 108, 0, 1745.374, -1565.389, 58719.32, 0],
  [() => new DodecahedronGeometry(3, 1), 432, 0, -1019.333, -339.777, 226474.84, 0],
  [() => new TubeGeometry(), 585, 3072, 28545.142, 30914.091, 296485.094, 453049530],
  [() => new TubeGeometry(loop(), 20, 0.3, 5, true), 126, 600, 131980.692, 10724.66, 63509.251, 18972997],
  [() => new TubeGeometry(upright(), 3, 0.2, 4), 20, 72, 13260.6, 873, 9884.583, 352595],
  [() => new ShapeGeometry(), 3, 3, -428.5, 1744, -933, 1409],
  [() => new ShapeGeometry(house(), 6), 21, 66, 51134.645, 11222, 47624.203, 301529],
  [() => new ShapeGeometry([leaf(), house()], 4), 26, 75, 49961.275, 13416, 47507.386, 521000],
  [() => new ExtrudeGeometry(), 180, 0, 43146.69, -2926.526, 43556.323, 0],
  [() => new ExtrudeGeometry(house(), plain), 462, 0, 1247805.473, 49.141, 673104.339, 0],
  [() => new ExtrudeGeometry(house(), bevelled), 1992, 0, 4908674.377, 16946.855, 3273950.759, 0],
  [() => new ExtrudeGeometry([leaf(), house()], { curveSegments: 3 }), 1050, 0, 2117782.285, 6979.641, 1287582.629, 0],
  [() => new ExtrudeGeometry(leaf(), { steps: 12, extrudePath: loop() }), 1938, 0, 884658.572, -162600.426, 2431191.323, 0],
];

for (const [make, points, indices, position, normal, uv, index] of shapes)
  test(words(make), () => {
    const geometry = make();
    const { attributes } = geometry;
    expect(Object.keys(attributes).sort()).toEqual(["normal", "position", "uv"]);
    for (const attribute of Object.values(attributes)) expect(attribute.count).toBe(points);
    expect(geometry.index?.count ?? 0).toBe(indices);
    expect(digest(geometry.index?.array ?? [])).toBe(index);
    expect(digest(attributes.position!.array)).toBeCloseTo(position, 2);
    expect(digest(attributes.normal!.array)).toBeCloseTo(normal, 2);
    expect(digest(attributes.uv!.array)).toBeCloseTo(uv, 2);

    // Whatever has an area shows its front on the side that the normals of its corners point to.
    const [a, b, c, n, sum] = [new Vector3(), new Vector3(), new Vector3(), new Vector3(), new Vector3()];
    for (let i = 0; i < (indices || points); i += 3) {
      const three = [i, i + 1, i + 2].map((k) => geometry.index?.getX(k) ?? k) as [number, number, number];
      [a, b, c].forEach((p, k) => p.fromBufferAttribute(attributes.position!, three[k]!));
      n.crossVectors(b.sub(a), c.sub(a));
      sum.set(0, 0, 0);
      for (const k of three) sum.add(a.fromBufferAttribute(attributes.normal!, k));
      if (n.length() > 1e-6) expect(n.normalize().dot(sum.normalize())).toBeGreaterThan(0.5);
    }
  });

const turn = Math.PI * 2;
const kinds = [
  [PlaneGeometry, { width: 1, height: 1, widthSegments: 1, heightSegments: 1 }],
  [CircleGeometry, { radius: 1, segments: 32, thetaStart: 0, thetaLength: turn }],
  [RingGeometry, { innerRadius: 0.5, outerRadius: 1, thetaSegments: 32, phiSegments: 1, thetaStart: 0, thetaLength: turn }],
  [SphereGeometry, { radius: 1, widthSegments: 32, heightSegments: 16, phiStart: 0, phiLength: turn, thetaStart: 0, thetaLength: Math.PI }],
  [CylinderGeometry, { radiusTop: 1, radiusBottom: 1, height: 1, radialSegments: 32, heightSegments: 1, openEnded: false, thetaStart: 0, thetaLength: turn }],
  [ConeGeometry, { radius: 1, height: 1, radialSegments: 32, heightSegments: 1, openEnded: false, thetaStart: 0, thetaLength: turn }],
  [TorusGeometry, { radius: 1, tube: 0.4, radialSegments: 12, tubularSegments: 48, arc: turn, thetaStart: 0, thetaLength: turn }],
  [TorusKnotGeometry, { radius: 1, tube: 0.4, tubularSegments: 64, radialSegments: 8, p: 2, q: 3 }],
  [LatheGeometry, { segments: 12, phiStart: 0, phiLength: turn }],
  [CapsuleGeometry, { radius: 1, height: 1, capSegments: 4, radialSegments: 8, heightSegments: 1 }],
  [BoxGeometry, { width: 1, height: 1, depth: 1, widthSegments: 1, heightSegments: 1, depthSegments: 1 }],
  [RoundedBoxGeometry, { width: 1, height: 1, depth: 1, segments: 2, radius: 0.1 }],
  [PolyhedronGeometry, { vertices: [], indices: [], radius: 1, detail: 0 }],
  [TetrahedronGeometry, { radius: 1, detail: 0 }],
  [OctahedronGeometry, { radius: 1, detail: 0 }],
  [IcosahedronGeometry, { radius: 1, detail: 0 }],
  [DodecahedronGeometry, { radius: 1, detail: 0 }],
  [TubeGeometry, { tubularSegments: 64, radius: 1, radialSegments: 8, closed: false }],
  [ShapeGeometry, { curveSegments: 12 }],
  [ExtrudeGeometry, { options: {} }],
] as const;
for (const [Kind, sizes] of kinds)
  test(`${Kind.name} knows its type and its sizes`, () => {
    const geometry = new Kind();
    expect(geometry.type).toBe(Kind.name);
    expect(geometry.parameters).toMatchObject(sizes);
  });

test("the sizes that are remembered are those that were asked for", () => {
  expect(new PlaneGeometry(2, 3, 4.5, 5).parameters).toEqual({ width: 2, height: 3, widthSegments: 4.5, heightSegments: 5 });
  expect(new ConeGeometry(2, 3).parameters).toMatchObject({ radius: 2, height: 3 });
  // Edges cannot be rounder than half of the shortest side.
  expect(new RoundedBoxGeometry(1, 2, 3, 1, 9).parameters).toMatchObject({ width: 1, height: 2, depth: 3, segments: 1, radius: 0.5 });
  const path = upright();
  expect(new TubeGeometry(path).parameters.path).toBe(path);
  const shapes = [house(), leaf()];
  expect(new ShapeGeometry(shapes).parameters.shapes).toBe(shapes);
  expect(new ExtrudeGeometry(shapes, bevelled).parameters).toEqual({ shapes, options: bevelled });
});

const parts: [make: () => BufferGeometry, lengths: number[], materials: number[]][] = [
  [() => new BoxGeometry(1, 1, 1, 2, 3, 1), [18, 18, 12, 12, 36, 36], [0, 1, 2, 3, 4, 5]],
  [() => new RoundedBoxGeometry(1, 1, 1, 1), [54, 54, 54, 54, 54, 54], [0, 1, 2, 3, 4, 5]],
  [() => new CylinderGeometry(1, 2, 1, 5, 2), [60, 15, 15], [0, 1, 2]],
  [() => new CylinderGeometry(0, 2, 1, 5, 2), [45, 15], [0, 2]],
  [() => new CylinderGeometry(1, 2, 1, 5, 2, true), [60], [0]],
  [() => new ShapeGeometry(house(), 4), [], []],
  [() => new ShapeGeometry([leaf(), house()], 4), [21, 54], [0, 1]],
  [() => new ExtrudeGeometry([leaf(), house()], { curveSegments: 3 }), [30, 294, 96, 630], [0, 1, 0, 1]],
];
for (const [make, lengths, materials] of parts)
  test(`the parts of ${words(make)} can have materials of their own`, () => {
    let end = 0;
    expect(make().groups).toEqual(lengths.map((count, i) => ({ start: (end += count) - count, count, materialIndex: materials[i]! })));
  });

test("the sides of a box come in the order +x, −x, +y, −y, +z, −z", () => {
  const { attributes, groups, index } = new BoxGeometry(2, 4, 6, 3, 2, 1);
  groups.forEach(({ start, count }, side) => {
    const axis = side >> 1;
    const sign = side % 2 ? -1 : 1;
    for (let i = start; i < start + count; i++) {
      const point = index!.getX(i);
      expect(attributes.position!.getComponent(point, axis)).toBe(sign * (axis + 1));
      expect(attributes.normal!.getComponent(point, axis)).toBe(sign);
    }
  });
});

test("a plane begins at its upper left corner", () => {
  const { position, uv } = new PlaneGeometry(2, 4).attributes;
  expect([...position!.array]).toEqual([-1, 2, 0, 1, 2, 0, -1, -2, 0, 1, -2, 0]);
  expect([...uv!.array]).toEqual([0, 1, 1, 1, 0, 0, 1, 0]);
});

test("rounded edges make a body larger, by the thickness at its ends and by the size all around", () => {
  const box = (geometry: BufferGeometry) => {
    geometry.computeBoundingBox();
    return [...geometry.boundingBox!.min.toArray(), ...geometry.boundingBox!.max.toArray()];
  };
  const near = (...numbers: number[]) => numbers.map((n) => expect.closeTo(n, 5));
  // The square that a shape is without points of its own.
  expect(box(new ExtrudeGeometry(undefined, { depth: 2, bevelEnabled: false }))).toEqual(near(-0.5, -0.5, 0, 0.5, 0.5, 2));
  const rounded = { depth: 2, bevelThickness: 0.5, bevelSize: 0.25 };
  expect(box(new ExtrudeGeometry(undefined, rounded))).toEqual(near(-0.75, -0.75, -0.5, 0.75, 0.75, 2.5));
  expect(box(new ExtrudeGeometry(undefined, { ...rounded, bevelOffset: -0.25 }))).toEqual(near(-0.5, -0.5, -0.5, 0.5, 0.5, 2.5));
});

test("a body along a path has no rounded edges", () => {
  const body = new ExtrudeGeometry(undefined, { steps: 4, extrudePath: upright(), bevelEnabled: true });
  body.computeBoundingBox();
  expect(body.boundingBox!.min.y).toBeCloseTo(0, 6);
  expect(body.boundingBox!.max.y).toBeCloseTo(3, 6);
  // Two triangles at each end, and two on each of the four sides in each of the four steps.
  expect(body.getAttribute("position").count).toBe((4 + 32) * 3);
});

test("a tube tells how it lies in space", () => {
  const { tangents, normals, binormals } = new TubeGeometry(upright(), 3, 0.2, 4);
  for (const list of [tangents, normals, binormals]) expect(list).toHaveLength(4);
  for (let i = 0; i < 4; i++) {
    expect(tangents[i]!.toArray()).toEqual([0, 1, 0]);
    expect(normals[i]!.dot(tangents[i]!)).toBeCloseTo(0, 12);
    expect(binormals[i]!.distanceTo(new Vector3().crossVectors(tangents[i]!, normals[i]!))).toBeCloseTo(0, 12);
  }
});

test("a copy of a shape is one of its kind and shares nothing that is written into", () => {
  for (const [make] of shapes) {
    const geometry = make();
    const copy = geometry.clone();
    expect(copy.constructor).toBe(geometry.constructor);
    expect((copy as PlaneGeometry).parameters).toEqual((geometry as PlaneGeometry).parameters);
    expect(copy.groups).toEqual(geometry.groups);
    for (const [name, attribute] of Object.entries(geometry.attributes)) {
      expect(copy.getAttribute(name).array).toEqual(attribute.array);
      expect(copy.getAttribute(name).array).not.toBe(attribute.array);
    }
    expect(copy.index?.array).toEqual(geometry.index?.array);
  }
});

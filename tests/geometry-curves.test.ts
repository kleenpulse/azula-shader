/** Curves, and the outlines that are drawn with them. The numbers in the tables are those of three.js r188. */
import { expect, test } from "bun:test";
import {
  ArcCurve,
  CatmullRomCurve3,
  CubicBezierCurve,
  CubicBezierCurve3,
  CurvePath,
  EllipseCurve,
  LineCurve,
  LineCurve3,
  Path,
  QuadraticBezierCurve,
  QuadraticBezierCurve3,
  Shape,
  SplineCurve,
  type Curve,
} from "../core/geometry/index.ts";
import { Vector2 } from "../core/math/vector2.ts";
import { Vector3 } from "../core/math/vector3.ts";

type Any = Curve<Vector2> | Curve<Vector3>;
const near = (numbers: readonly number[], digits = 8) => numbers.map((n) => expect.closeTo(n, digits));
const flat = (points: (Vector2 | Vector3)[]) => points.flatMap((p) => p.toArray() as number[]);
const words = (make: () => unknown) => String(make).slice("() => ".length);

const way = () => [new Vector3(0, 0, 0), new Vector3(1, 2, 0), new Vector3(1, 2, 1), new Vector3(5, 0, 2), new Vector3(6, 6, 6)];
/** Up, and down again. */
const hill = () => new QuadraticBezierCurve(new Vector2(0, 0), new Vector2(1, 2), new Vector2(3, 0));
/** One line of every kind. */
const leaf = () => new Shape().moveTo(0, 0).bezierCurveTo(1, 0, 2, 1, 2, 2).quadraticCurveTo(0.5, 2, 0, 1).lineTo(0, 0);

/** The length, and at 0.3 the point for `t`, the one for the share of the length, and the direction. */
const curves: [make: () => Any, length: number, point: number[], pointAt: number[], tangent: number[]][] = [
  [() => new LineCurve(new Vector2(1, 2), new Vector2(4, 6)), 5, [1.9, 3.2], [1.9, 3.2], [0.6, 0.8]],
  [() => new LineCurve3(new Vector3(1, 2, 3), new Vector3(3, 5, 9)), 7, [1.6, 2.9, 4.8], [1.6, 2.9, 4.8], [0.285714286, 0.428571429, 0.857142857]],
  [() => hill(), 3.754622525, [0.69, 0.84], [0.711899699, 0.853151398], [0.851658317, 0.524097426]],
  [
    () => new QuadraticBezierCurve3(new Vector3(0, 0, 0), new Vector3(1, 2, 3), new Vector3(3, 0, 1)),
    4.732015801,
    [0.69, 0.84, 1.35],
    [0.512127461, 0.707721191, 1.114337409],
    [0.607450108, 0.373815451, 0.70090397],
  ],
  [
    () => new CubicBezierCurve(new Vector2(0, 0), new Vector2(0, 2), new Vector2(3, 2), new Vector2(3, 0)),
    4.757423409,
    [0.648, 1.26],
    [0.602536643, 1.229900059],
    [0.844212811, 0.536008143],
  ],
  [
    () => new CubicBezierCurve3(new Vector3(0, 0, 0), new Vector3(0, 2, 1), new Vector3(3, 2, -1), new Vector3(3, 0, 5)),
    7.560554825,
    [0.648, 1.26, 0.387],
    [1.311584314, 1.489431761, 0.542967539],
    [0.83745428, 0.531717011, 0.126282815],
  ],
  [
    () => new CatmullRomCurve3(way()),
    15.459179343,
    [1.015264972, 2.078125825, 0.154133805],
    [2.02681032, 1.318908045, 1.376118234],
    [-0.084428266, 0.266162103, 0.960223725],
  ],
  [
    () => new CatmullRomCurve3(way(), true),
    26.157807694,
    [0.959130776, 2.104182963, 0.471114767],
    [4.780679908, -0.034863457, 1.869161577],
    [-0.185289184, -0.051213432, 0.981348614],
  ],
  [
    () => new CatmullRomCurve3(way(), false, "chordal"),
    15.732257378,
    [1.012685759, 2.037880033, 0.164927094],
    [1.906785835, 1.433897888, 1.718700478],
    [0.000468074, 0.11653829, 0.993186089],
  ],
  [
    () => new CatmullRomCurve3(way(), true, "chordal"),
    26.998919829,
    [0.997730022, 2.044321427, 0.478877836],
    [4.914829998, -0.00159574, 1.956435934],
    [-0.065995866, -0.044410917, 0.996831087],
  ],
  [
    () => new CatmullRomCurve3(way(), false, "catmullrom"),
    15.733470735,
    [1, 2.16, 0.136],
    [1.915971636, 1.35816053, 1.195521106],
    [-0.361314392, 0.541972131, 0.758760911],
  ],
  [
    () => new CatmullRomCurve3(way(), true, "catmullrom", 0.9),
    29.432344168,
    [0.6625, 2.45, 0.3875],
    [3.29036216, 0.012287564, 1.172860794],
    [-0.806404654, 0, 0.59136413],
  ],
  [
    () => new SplineCurve([new Vector2(0, 0), new Vector2(1, 2), new Vector2(3, 1), new Vector2(4, 4)]),
    7.817818829,
    [0.855, 1.9125],
    [1.062109481, 2.012207528],
    [0.752576755, 0.658504539],
  ],
  [() => new EllipseCurve(1, 2, 3, 0.5, 0.4, 4, false, 0.3), 7.04955587, [1.112714278, 2.556086546], [1.501715405, 2.665119755], [-0.959710357, -0.280991158]],
  [() => new EllipseCurve(1, 2, 3, 0.5, 0.4, 4, true, 0.3), 5.400351929, [3.692420539, 2.62666475], [2.847072918, 2.153991146], [-0.783304879, -0.621637729]],
  [() => new ArcCurve(1, 2, 3, 0, Math.PI, true), 9.424681066, [2.763355757, -0.427050983], [2.763355757, -0.427050983], [-0.809016994, -0.587785252]],
];

for (const [make, length, point, pointAt, tangent] of curves)
  test(words(make), () => {
    const curve = make() as Curve<Vector3>;
    expect(curve.getLength()).toBeCloseTo(length, 8);
    expect(curve.getPoint(0.3).toArray()).toEqual(near(point));
    expect(curve.getPointAt(0.3).toArray()).toEqual(near(pointAt));
    expect(curve.getTangent(0.3).toArray()).toEqual(near(tangent));

    // A place that is handed over is used, and no other is made.
    const target = curve.getPoint(0);
    expect(curve.getPoint(0.3, target)).toBe(target);
    expect(target.toArray()).toEqual(near(point));
    expect(curve.getPointAt(0.3, target)).toBe(target);
    expect(target.toArray()).toEqual(near(pointAt));
    expect(curve.getTangent(0.3, target)).toBe(target);
    expect(target.toArray()).toEqual(near(tangent));
    expect(curve.getTangentAt(0.3, target)).toBe(target);
    expect(target.length()).toBeCloseTo(1, 12);

    expect(curve.type).toBe(curve.constructor.name);
    expect(curve).toHaveProperty(`is${curve.type}`, true);
    const copy = curve.clone();
    expect(copy.constructor).toBe(curve.constructor);
    expect(flat(copy.getPoints(7))).toEqual(flat(curve.getPoints(7)));
  });

test("equal shares of the length are equally long, equal steps of t are not", () => {
  const gaps = (points: Vector2[]) => points.slice(1).map((p, i) => p.distanceTo(points[i]!));
  const curve = new CubicBezierCurve(new Vector2(0, 0), new Vector2(5, 0), new Vector2(5, 0), new Vector2(5, 1));
  const spaced = gaps(curve.getSpacedPoints(50));
  expect(spaced).toHaveLength(50);
  expect(Math.max(...spaced) / Math.min(...spaced)).toBeLessThan(1.05);
  const stepped = gaps(curve.getPoints(50));
  expect(Math.max(...stepped) / Math.min(...stepped)).toBeGreaterThan(5);
  // Five pieces when nobody says how many.
  expect(curve.getPoints()).toHaveLength(6);
  expect(curve.getSpacedPoints()).toHaveLength(6);
});

test("a length is measured in pieces, once, and again when somebody says so", () => {
  const curve = hill();
  expect(curve.getLengths(4)).toEqual(near([0, 0.9375, 1.6690437444199766, 2.519135651215942, 3.719721445734601], 12));
  expect(curve.getUtoTmapping(0.25)).toBeCloseTo(0.24812179240819887, 12);
  expect(curve.getUtoTmapping(0, 1)).toBeCloseTo(0.26743889932917886, 12);
  expect([curve.getUtoTmapping(0), curve.getUtoTmapping(1)]).toEqual([0, 1]);

  const before = curve.getLength();
  expect(curve.getLengths()).toBe(curve.getLengths());
  curve.v2.set(30, 0);
  expect(curve.getLength()).toBe(before);
  curve.updateArcLengths();
  expect(curve.getLength()).toBeGreaterThan(29);
  curve.v2.set(3, 0);
  curve.needsUpdate = true;
  expect(curve.getLength()).toBe(before);
  expect(curve.needsUpdate).toBe(false);
  curve.arcLengthDivisions = 10;
  expect(curve.getLengths()).toHaveLength(11);
  expect(curve.clone().arcLengthDivisions).toBe(10);
});

test("a curve through points passes all of them, and a closed one comes back", () => {
  for (const type of ["centripetal", "chordal", "catmullrom"] as const) {
    const points = way();
    const open = new CatmullRomCurve3(points, false, type);
    points.forEach((p, i) => expect(open.getPoint(i / 4).distanceTo(p)).toBeCloseTo(0, 12));
    const closed = new CatmullRomCurve3(points, true, type);
    points.forEach((p, i) => expect(closed.getPoint(i / 5).distanceTo(p)).toBeCloseTo(0, 12));
    expect(closed.getPoint(1).distanceTo(points[0]!)).toBeCloseTo(0, 12);
    expect(closed.getTangent(0).dot(closed.getTangent(1))).toBeCloseTo(1, 3);
  }
  const inPlane = [new Vector2(0, 0), new Vector2(1, 2), new Vector2(3, 1), new Vector2(4, 4)];
  inPlane.forEach((p, i) => expect(new SplineCurve(inPlane).getPoint(i / 3).distanceTo(p)).toBeCloseTo(0, 12));
});

test("two points in the same place do not break a curve", () => {
  const curve = new CatmullRomCurve3([new Vector3(1, 1, 1), new Vector3(1, 1, 1), new Vector3(2, 0, 0)]);
  for (const p of curve.getPoints(20)) expect(Number.isFinite(p.x + p.y + p.z)).toBe(true);
});

test("a circle can be followed either way", () => {
  const quarter = (aClockwise: boolean, end = Math.PI / 2) => new EllipseCurve(0, 0, 1, 1, 0, end, aClockwise).getPoint(0.5).toArray();
  expect(quarter(false)).toEqual(near([Math.SQRT1_2, Math.SQRT1_2]));
  // The other way round it is three quarters.
  expect(quarter(true)).toEqual(near([-Math.SQRT1_2, -Math.SQRT1_2]));
  expect(quarter(false, Math.PI * 2)).toEqual(near([-1, 0]));
  expect(quarter(true, Math.PI * 2)).toEqual(near([-1, 0]));
  expect(quarter(true, 0)).toEqual(near([1, 0]));
});

test("the directions along a curve", () => {
  const { tangents, normals, binormals } = new CatmullRomCurve3(way()).computeFrenetFrames(3);
  expect(flat(tangents)).toEqual(
    near([
      0.44721359, 0.89442718, -0.000160196, 0.836105416, -0.539362076, 0.100081393, 0.102246177, 0.836824363, 0.53783892, 0.137203287, 0.824223077, 0.549392007,
    ]),
  );
  expect(flat(normals)).toEqual(
    near([
      -0.000071642, -0.000143283, -0.999999987, 0.143974013, 0.039710864, -0.98878437, 0.803929202, 0.248920058, -0.540126506, 0.801686364, 0.233361615,
      -0.550310213,
    ]),
  );
  expect(flat(binormals)).toEqual(
    near([
      -0.894427191, 0.447213595, 0, 0.529338472, 0.841137087, 0.110856591, -0.585869915, 0.487610285, -0.647296418, -0.581785383, 0.51594445, -0.628750421,
    ]),
  );
});

test("the directions along a closed curve end as they began", () => {
  const curve = new CatmullRomCurve3(way(), true);
  const { tangents, normals, binormals } = curve.computeFrenetFrames(3, true);
  expect(flat(tangents)).toEqual(
    near([
      -0.192298655, 0.47415232, -0.859186129, 0.441509964, 0.658321563, 0.609657011, -0.602266801, -0.593555673, -0.533822408, -0.1970013, 0.466906611,
      -0.862083931,
    ]),
  );
  expect(flat(normals)).toEqual(
    near([
      -0.98133645, -0.092912939, 0.168362581, -0.717992371, -0.148273534, 0.680074933, 0.051641762, -0.696271045, 0.715918823, -0.980401987, -0.095218483,
      0.172468505,
    ]),
  );
  expect(flat(binormals)).toEqual(
    near([0, 0.875526563, 0.483169988, 0.538103993, -0.737988942, 0.407205617, -0.796622764, 0.40360661, 0.449993196, -0.001559639, 0.879165318, 0.476514334]),
  );
  const fine = curve.computeFrenetFrames(400, true);
  expect(fine.normals.at(-1)!.dot(fine.normals[0]!)).toBeCloseTo(1, 4);
  fine.tangents.forEach((tangent, i) => {
    const [normal, binormal] = [fine.normals[i]!, fine.binormals[i]!];
    expect([normal.length(), binormal.length(), tangent.dot(normal), tangent.dot(binormal), normal.dot(binormal)]).toEqual(near([1, 1, 0, 0, 0], 6));
  });
});

test("a pen draws from where it is", () => {
  const path = new Path()
    .moveTo(0, 0)
    .lineTo(1, 0)
    .absarc(3, 0, 1, 0, 2)
    .splineThru([new Vector2(5, 5), new Vector2(6, 7)])
    .quadraticCurveTo(1, 1, 2, 2);
  // An arc that begins elsewhere is reached on a straight line.
  expect(path.curves.map(({ type }) => type)).toEqual(["LineCurve", "LineCurve", "EllipseCurve", "SplineCurve", "QuadraticBezierCurve"]);
  expect(path.curves[1]!.getPoint(1).toArray()).toEqual([4, 0]);
  expect(path.currentPoint.toArray()).toEqual([2, 2]);
  // One piece for a straight line, twice as many as asked for on the arc, as many for each of the three points of the spline.
  expect(path.getPoints(5)).toHaveLength(1 + 1 + 1 + 10 + 15 + 5);

  // `arc` and `ellipse` count from the pen, the other two do not.
  const half = new Path().moveTo(1, 1).arc(1, 0, 1, 0, Math.PI);
  expect(half.curves).toHaveLength(1);
  expect(flat([half.getPoint(0), half.getPoint(1)])).toEqual(near([3, 1, 1, 1]));
  const turned = new Path().moveTo(1, 1).ellipse(1, 0, 2, 1, 0, Math.PI, false, Math.PI / 2);
  expect(turned.getPoint(0).toArray()).toEqual(near([2, 3]));
  expect(
    new Path()
      .moveTo(1, 1)
      .absellipse(1, 0, 2, 1, 0, Math.PI, false, Math.PI / 2)
      .getPoint(0)
      .toArray(),
  ).toEqual(near([1, 2]));
});

test("the points of a path", () => {
  const path = leaf();
  expect(flat(path.getPoints(3))).toEqual(
    near([0, 0, 0.962962963, 0.296296296, 1.703703704, 1.037037037, 2, 2, 1.111111111, 1.888888889, 0.444444444, 1.555555556, 0, 1, 0, 0]),
  );
  // Equally far apart along all of its curves together.
  expect(flat(path.getSpacedPoints(4))).toEqual(near([0, 0, 1.421772122, 0.673106266, 1.865823918, 1.997937677, 0.367479378, 1.489916305, 0, 0]));
  expect(path.getCurveLengths()).toEqual(near([3.097727920475758, 5.4638467972376885, 6.4638467972376885]));
  expect(path.getLength()).toBe(path.getCurveLengths().at(-1)!);
  expect(path.getPoint(1).toArray()).toEqual(near([0, 0]));
  expect(new Path().getPoints()).toEqual([]);
});

test("a path can be closed", () => {
  const corner = () => new Path([new Vector2(0, 0), new Vector2(1, 0), new Vector2(1, 1)]);
  expect(flat(corner().getPoints())).toEqual([0, 0, 1, 0, 1, 1]);
  const closed = corner().closePath();
  expect(closed.curves).toHaveLength(3);
  expect(closed.closePath().curves).toHaveLength(3);
  expect(flat(closed.getPoints())).toEqual([0, 0, 1, 0, 1, 1, 0, 0]);
  // Or only the list of its points.
  const listed = corner();
  listed.autoClose = true;
  expect(flat(listed.getPoints())).toEqual([0, 0, 1, 0, 1, 1, 0, 0]);
  expect(flat(listed.getSpacedPoints(4))).toEqual([0, 0, 0.5, 0, 1, 0, 1, 0.5, 1, 1, 0, 0]);
  expect(listed.curves).toHaveLength(2);
});

test("curves in space, one after the other", () => {
  const path = new CurvePath<Vector3>();
  path.add(new LineCurve3(new Vector3(0, 0, 0), new Vector3(0, 0, 3)));
  path.add(new LineCurve3(new Vector3(0, 0, 3), new Vector3(0, 4, 3)));
  expect(path.getCurveLengths()).toEqual(near([3, 7]));
  expect(flat([path.getPoint(3 / 14), path.getPoint(5 / 7), path.getPointAt(1)])).toEqual(near([0, 0, 1.5, 0, 2, 3, 0, 4, 3]));
  expect(path.closePath().getLength()).toBeCloseTo(12, 8);
  expect(path.curves[2]).toBeInstanceOf(LineCurve3);
});

test("a shape has holes, and a copy has its own", () => {
  const shape = leaf();
  shape.holes.push(new Path().absarc(1, 1, 0.1, 0, Math.PI * 2));
  const { shape: outline, holes } = shape.extractPoints(3);
  expect(flat(outline)).toEqual(flat(shape.getPoints(3)));
  expect(holes.map(flat)).toEqual([flat(shape.holes[0]!.getPoints(3))]);
  expect(shape.getPointsHoles(3)[0]).toHaveLength(7);

  const copy = shape.clone();
  expect([copy.type, shape.holes[0]!.type]).toEqual(["Shape", "Path"]);
  expect(flat(copy.getPoints())).toEqual(flat(shape.getPoints()));
  expect(copy.currentPoint.toArray()).toEqual(shape.currentPoint.toArray());
  (copy.curves[2] as LineCurve).v2.set(9, 9);
  copy.holes[0]!.lineTo(7, 7);
  expect(shape.getPoint(1).toArray()).toEqual(near([0, 0]));
  expect(shape.holes[0]!.curves).toHaveLength(1);
});

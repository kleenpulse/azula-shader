/** Lines that show what cannot be seen. Where they are is asked as a renderer asks: it is told what has changed, and looks at nothing else. */
import { expect, test } from "bun:test";
import { BoxGeometry, type BufferAttribute, type BufferGeometry } from "../core/geometry/index.ts";
import { ArrowHelper, AxesHelper, Box3Helper, BoxHelper, CameraHelper, GridHelper, PlaneHelper, PolarGridHelper } from "../core/helpers/index.ts";
import { MeshBasicMaterial } from "../core/materials/kinds.ts";
import { Box3 } from "../core/math/box3.ts";
import { Plane } from "../core/math/plane.ts";
import { Vector3 } from "../core/math/vector3.ts";
import { Group, Line, LineSegments, Mesh, OrthographicCamera, PerspectiveCamera, Scene, type Object3D } from "../core/objects/index.ts";
import { Looker } from "./drawn.ts";

const near = (numbers: readonly number[], digits = 6) => numbers.map((n) => expect.closeTo(n, digits));
const v = (x: number, y: number, z: number) => new Vector3(x, y, z);
type Drawn = Object3D & { geometry: BufferGeometry };

/** Where the points of something are in the world, by the place that it had in the last picture. */
function points({ geometry, matrixWorld }: Drawn): Vector3[] {
  const position = geometry.getAttribute("position");
  return Array.from({ length: position.count }, (_, i) => new Vector3().fromBufferAttribute(position, i).applyMatrix4(matrixWorld));
}
/** The box round it, as six numbers. */
function extent(thing: Drawn): number[] {
  const { min, max } = new Box3().setFromPoints(points(thing));
  return [...min.toArray(), ...max.toArray()];
}
const colours = ({ geometry }: Drawn, first: number, count: number) => [...geometry.getAttribute("color").array.slice(first * 3, (first + count) * 3)];
/** Something in a scene, looked at again and again. */
function stage(...things: Object3D[]) {
  const camera = new PerspectiveCamera(60, 1, 0.1, 1000);
  camera.position.z = 50;
  const scene = new Scene().add(...things);
  const looker = new Looker(scene, camera);
  looker.look();
  return { scene, look: () => looker.look().flat() };
}

test("the axes are three lines, each in its colour", () => {
  const axes = new AxesHelper(3);
  expect(axes).toBeInstanceOf(LineSegments);
  expect([axes.type, axes.material.vertexColors, axes.material.toneMapped]).toEqual(["AxesHelper", true, false]);
  expect(points(axes).map((p) => p.toArray())).toEqual([
    [0, 0, 0],
    [3, 0, 0],
    [0, 0, 0],
    [0, 3, 0],
    [0, 0, 0],
    [0, 0, 3],
  ]);
  expect([colours(axes, 0, 1), colours(axes, 2, 1), colours(axes, 4, 1)]).toEqual([
    [1, 0, 0],
    [0, 1, 0],
    [0, 0, 1],
  ]);
  const colour = axes.geometry.getAttribute("color") as BufferAttribute;
  const { version } = colour;
  expect(axes.setColors("white", "black", "lime")).toBe(axes);
  expect(colours(axes, 0, 6)).toEqual([1, 1, 1, 1, 1, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 1, 0]);
  expect(colour.version).toBeGreaterThan(version);
});

test("a grid is a floor of squares, and its middle has a colour of its own", () => {
  const grid = new GridHelper(6, 4, "red", "blue");
  expect([grid.type, points(grid).length, grid.material.toneMapped]).toEqual(["GridHelper", 4 * 5, false]);
  expect(extent(grid)).toEqual([-3, 0, -3, 3, 0, 3]);
  expect(points(grid)[8]!.toArray()).toEqual([-3, 0, 0]);
  expect([colours(grid, 0, 1), colours(grid, 8, 4)].map(String)).toEqual(["0,0,1", "1,0,0,1,0,0,1,0,0,1,0,0"]);
  // With an odd number of squares no line goes through the middle.
  expect(new Set(colours(new GridHelper(6, 3, "red", "blue"), 0, 16).filter((_, i) => i % 3 === 0))).toEqual(new Set([0]));
});

test("a round grid has sectors and rings, whose colours take turns", () => {
  const grid = new PolarGridHelper(4, 6, 2, 8, "red", "blue");
  expect([grid.type, points(grid).length]).toEqual(["PolarGridHelper", 2 * (6 + 2 * 8)]);
  expect(points(grid)[1]!.toArray()).toEqual([0, 0, 4]);
  // The outer ring comes first.
  const far = points(grid)
    .slice(12)
    .map((p) => p.length());
  expect(far).toEqual(near([...new Array(16).fill(4), ...new Array(16).fill(2)]));
  expect([0, 2, 4].map((i) => String(colours(grid, i, 1)))).toEqual(["0,0,1", "1,0,0", "0,0,1"]);
  expect(new PolarGridHelper(4, 1, 1, 8).geometry.getAttribute("position").count).toBe(16);
});

test("an arrow begins at one place, and its tip is as far away as it is long", () => {
  const arrow = new ArrowHelper(v(0, 3, 4), v(1, 2, 3), 5, "red");
  const { look } = stage(arrow);
  const tip = () => points(arrow.cone)[0]!.toArray();
  // The tip of a cone is the first of its points.
  expect(tip()).toEqual(near([1, 2 + 5 * 0.6, 3 + 5 * 0.8]));
  expect(points(arrow.line)[0]!.toArray()).toEqual(near([1, 2, 3]));
  // Its head is a fifth of it.
  expect(points(arrow.line)[1]!.distanceTo(v(1, 2, 3))).toBeCloseTo(4, 6);
  arrow.setDirection(v(0, -1, 0));
  arrow.setLength(2, 0.5, 0.25);
  arrow.setColor("blue");
  expect(look()).toHaveLength(2);
  expect(tip()).toEqual(near([1, 0, 3]));
  expect([arrow.cone.scale.toArray(), arrow.line.scale.y]).toEqual([[0.25, 0.5, 0.25], 1.5]);
  expect([arrow.line.material.color.getHex(), arrow.cone.material.color.getHex()]).toEqual([0x0000ff, 0x0000ff]);
  expect([arrow.line.material.toneMapped, arrow.cone.material.toneMapped]).toEqual([false, false]);
  arrow.setLength(0.1, 0.5);
  expect(arrow.line.scale.y).toBe(0.0001);
});

test("arrows share their shapes, and one that is gone leaves them to the others", () => {
  const [one, other] = [new ArrowHelper(), new ArrowHelper()];
  expect([one.line.geometry === other.line.geometry, one.cone.geometry === other.cone.geometry]).toEqual([true, true]);
  one.dispose();
  const { look } = stage(other);
  expect(look()).toHaveLength(2);
});

test("a box round an object is told when to look again", () => {
  const thing = new Mesh(new BoxGeometry(2, 4, 6), new MeshBasicMaterial());
  thing.position.set(1, 0, 0);
  thing.rotation.z = Math.PI / 2;
  const box = new BoxHelper(thing, "red");
  const { look } = stage(thing, box);
  expect(extent(box)).toEqual(near([-1, -1, -3, 3, 1, 3]));
  expect([box.type, box.object, box.material.color.getHex(), box.geometry.index!.count]).toEqual(["BoxHelper", thing, 0xff0000, 24]);
  thing.position.x = 11;
  look();
  expect(extent(box)).toEqual(near([-1, -1, -3, 3, 1, 3]));
  box.update();
  look();
  expect(extent(box)).toEqual(near([9, -1, -3, 13, 1, 3]));
  expect(box.geometry.boundingSphere!.center.toArray()).toEqual(near([11, 0, 0]));
  // Nothing has no box, so it stays as it was.
  expect(box.setFromObject(new Group())).toBe(box);
  expect(extent(box)).toEqual(near([9, -1, -3, 13, 1, 3]));
});

test("a box of numbers is shown as it is at every moment", () => {
  const box = new Box3(v(-1, -1, -1), v(1, 1, 1));
  const helper = new Box3Helper(box);
  const { look } = stage(helper);
  expect(extent(helper)).toEqual([-1, -1, -1, 1, 1, 1]);
  box.max.set(5, 3, 2);
  look();
  expect(extent(helper)).toEqual([-1, -1, -1, 5, 3, 2]);
  box.makeEmpty();
  look();
  expect(extent(helper)).toEqual([-1, -1, -1, 5, 3, 2]);
});

test("a plane is a square that lies in it, seen from its front", () => {
  const plane = new Plane(v(2, -1, 2).normalize(), -3);
  const helper = new PlaneHelper(plane, 4, "red");
  const { look } = stage(helper);
  const [pane] = helper.children as [Drawn];
  const check = (digits: number) => {
    for (const point of [...points(helper), ...points(pane)]) expect(plane.distanceToPoint(point)).toBeCloseTo(0, digits);
    const [a, b, c] = points(pane);
    expect(b!.clone().sub(a!).cross(c!.clone().sub(a!)).normalize().dot(plane.normal)).toBeCloseTo(1, 6);
    expect(a!.distanceTo(b!)).toBeCloseTo(helper.size, 5);
    // The middle of the square is where the plane comes nearest to the origin.
    expect(new Vector3().setFromMatrixPosition(helper.matrixWorld).distanceTo(plane.coplanarPoint(v(0, 0, 0)))).toBeCloseTo(0, 6);
  };
  check(6);
  plane.set(v(0, 1, 0), 2);
  helper.size = 6;
  look();
  // To see which way is up, whoever looks straight down turns by the hundredth part of a degree.
  check(3);
  expect(helper).toBeInstanceOf(Line);
});

test("what a camera sees has its corners where the camera has them, and goes where it goes", () => {
  for (const camera of [new PerspectiveCamera(50, 1.5, 1, 20), new OrthographicCamera(-3, 3, 2, -2, 1, 20)]) {
    const helper = new CameraHelper(camera);
    const { look } = stage(camera, helper);
    const corner = (name: string) => points(helper)[helper.pointMap[name]![0]!]!.toArray();
    const check = () => {
      expect(corner("n1")).toEqual(near(v(-1, -1, -1).unproject(camera).toArray(), 4));
      expect(corner("f4")).toEqual(near(v(1, 1, 1).unproject(camera).toArray(), 4));
      expect(corner("t")).toEqual(near(v(0, 0, 1).unproject(camera).toArray(), 4));
      expect(corner("p")).toEqual(near(camera.getWorldPosition(v(0, 0, 0)).toArray()));
    };
    check();
    camera.position.set(1, 2, 3);
    camera.rotation.y = 0.5;
    look();
    check();
    camera.zoom = 2;
    camera.updateProjectionMatrix();
    helper.update();
    look();
    check();
    expect([helper.type, helper.camera, points(helper).length, helper.material.toneMapped]).toEqual(["CameraHelper", camera, 50, false]);
  }
});

test("the lines of a camera can have other colours", () => {
  const helper = new CameraHelper(new PerspectiveCamera());
  expect(helper.setColors("red", "lime", "blue", "white", "black")).toBe(helper);
  const at = (name: string, which = 0) => String(colours(helper, helper.pointMap[name]![which]!, 1));
  expect([at("f1"), at("p"), at("u1"), at("t"), at("cf1")]).toEqual(["1,0,0", "0,1,0", "0,0,1", "1,1,1", "0,0,0"]);
});

test("a scene with helpers in it can be copied, and every copy looks after the same thing", () => {
  const camera = new PerspectiveCamera();
  const [box, plane] = [new Box3(v(0, 0, 0), v(1, 1, 1)), new Plane(v(0, 1, 0), 1)];
  const thing = new Mesh(new BoxGeometry(), new MeshBasicMaterial());
  const group = new Group().add(
    new AxesHelper(),
    new GridHelper(),
    new PolarGridHelper(),
    new ArrowHelper(v(1, 0, 0), v(0, 1, 0), 3),
    new BoxHelper(thing),
    new Box3Helper(box),
    new PlaneHelper(plane, 3),
    new CameraHelper(camera),
  );
  const { look } = stage(group);
  const before = look().length;
  const copies = group.clone();
  expect(copies.children.map((o) => [o.type, o.children.length])).toEqual(group.children.map((o) => [o.type, o.children.length]));
  const [, , , arrow, boxOf, boxHelper, planeHelper, cameraHelper] = copies.children as [
    AxesHelper,
    GridHelper,
    PolarGridHelper,
    ArrowHelper,
    BoxHelper,
    Box3Helper,
    PlaneHelper,
    CameraHelper,
  ];
  expect([boxOf.object, boxHelper.box, planeHelper.plane, planeHelper.size, cameraHelper.camera]).toEqual([thing, box, plane, 3, camera]);
  expect([arrow.cone.position.y, arrow.quaternion.equals((group.children[3] as ArrowHelper).quaternion)]).toEqual([3, true]);
  expect(stage(copies).look()).toHaveLength(before);
});

test("a helper that is disposed of takes its shape and its material with it", () => {
  const helper = new BoxHelper(new Mesh(new BoxGeometry(), new MeshBasicMaterial()));
  const gone: string[] = [];
  helper.geometry.addEventListener("dispose", () => gone.push("shape"));
  helper.material.addEventListener("dispose", () => gone.push("material"));
  helper.dispose();
  expect(gone).toEqual(["shape", "material"]);
});

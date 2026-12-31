/** Finding things in a scene, what a camera sees at a distance, and how far along a line its points are. */
import { describe, expect, spyOn, test } from "bun:test";
import { BufferGeometry } from "../core/geometry/geometry.ts";
import { Vector2 } from "../core/math/vector2.ts";
import { Vector3 } from "../core/math/vector3.ts";
import { OrthographicCamera, PerspectiveCamera } from "../core/objects/camera.ts";
import { Line, LineLoop, LineSegments } from "../core/objects/line.ts";
import { Object3D } from "../core/objects/object3d.ts";

const near = (numbers: readonly number[], digits = 9) => numbers.map((n) => expect.closeTo(n, digits));

describe("something in a scene", () => {
  const [house, floor, chair, table] = Array.from({ length: 4 }, () => new Object3D()) as [Object3D, Object3D, Object3D, Object3D];
  house.add(floor);
  floor.add(chair, table);
  chair.name = table.name = "furniture";
  table.renderOrder = 3;

  test("is found by its number, by its name or by anything else about it", () => {
    expect(house.getObjectById(table.id)).toBe(table);
    expect(house.getObjectById(-1)).toBeUndefined();
    expect(house.getObjectByName("furniture")).toBe(chair);
    expect(house.getObjectByProperty("renderOrder", 3)).toBe(table);
    expect(house.getObjectByProperty("type", "Object3D")).toBe(house);
    expect(floor.getObjectByProperty("id", house.id)).toBeUndefined();
  });
  test("is found together with all others of its kind, which can be added to a list", () => {
    expect(house.getObjectsByProperty("name", "furniture")).toEqual([chair, table]);
    const list = [house];
    expect(house.getObjectsByProperty("renderOrder", 3, list)).toBe(list);
    expect(list).toEqual([house, table]);
  });
  test("can be called static, which a copy takes over, and carries nothing of it before", () => {
    const thing = new Object3D();
    expect([thing.static, thing.customDistanceMaterial]).toEqual([false, undefined]);
    expect(Object.keys(thing)).not.toContain("static");
    thing.static = true;
    expect(thing.clone().static).toBe(true);
    expect(thing.copy(new Object3D()).static).toBe(false);
  });
  test("can be given a uuid that it had in a file", () => {
    const thing = new Object3D();
    thing.uuid = "chair-1";
    expect(thing.uuid).toBe("chair-1");
    expect(new Object3D().uuid).toMatch(/^[\da-f]{8}-/);
  });
});

describe("a perspective camera", () => {
  test("sees a smaller angle when it zooms in", () => {
    const camera = new PerspectiveCamera(90);
    camera.zoom = 2;
    expect(camera.getEffectiveFOV()).toBeCloseTo((Math.atan(0.5) * 360) / Math.PI, 12);
  });
  test("knows what fills the picture at a distance", () => {
    const camera = new PerspectiveCamera(90, 2, 1, 100);
    expect(camera.getViewSize(5, new Vector2()).toArray()).toEqual(near([20, 10]));
    const [lower, upper] = [new Vector2(), new Vector2()];
    camera.getViewBounds(5, lower, upper);
    expect([...lower.toArray(), ...upper.toArray()]).toEqual(near([-10, -5, 10, 5]));
  });
  test("shows more of one side when its film is moved", () => {
    const camera = new PerspectiveCamera(90, 0.5, 1, 100);
    expect(camera.getFilmWidth()).toBe(17.5);
    camera.filmOffset = 3.5;
    camera.updateProjectionMatrix();
    const [lower, upper] = [new Vector2(), new Vector2()];
    camera.getViewBounds(10, lower, upper);
    expect([lower.x, upper.x]).toEqual(near([-5 + 2, 5 + 2]));
    expect(camera.clone().filmOffset).toBe(3.5);
  });
  test("keeps the distance to look at sharply, and hands it on to a copy", () => {
    const camera = new PerspectiveCamera();
    expect(camera.focus).toBe(10);
    camera.focus = 3;
    expect(new PerspectiveCamera().copy(camera).focus).toBe(3);
  });
});
test("the depth of every camera runs from −1 to 1, and the near things are at −1", () => {
  for (const camera of [new PerspectiveCamera(50, 1, 1, 10), new OrthographicCamera(-1, 1, 1, -1, 1, 10)]) {
    expect([camera.coordinateSystem, camera.reversedDepth]).toEqual([2000, false]);
    expect(new Vector3(0, 0, -1).applyMatrix4(camera.projectionMatrix).z).toBeCloseTo(-1, 9);
    expect(new Vector3(0, 0, -10).applyMatrix4(camera.projectionMatrix).z).toBeCloseTo(1, 9);
  }
});

describe("the points of a line", () => {
  const points = () => new BufferGeometry().setFromPoints([new Vector3(), new Vector3(3, 4, 0), new Vector3(3, 4, 2), new Vector3(3, 5, 2)]);
  const distances = (line: Line) => Array.from(line.computeLineDistances().geometry.attributes.lineDistance!.array);
  test("know how far along it they are", () => {
    expect(distances(new Line(points()))).toEqual([0, 5, 7, 8]);
    expect(distances(new LineLoop(points()))).toEqual([0, 5, 7, 8]);
  });
  test("leave out the ways between the pieces when every two are a line of their own", () => {
    expect(distances(new LineSegments(points()))).toEqual([0, 5, 5, 6]);
  });
  test("know nothing of it when an index says in which order they come", () => {
    const warn = spyOn(console, "warn").mockImplementation(() => {});
    const line = new Line(points().setIndex([0, 2, 1]));
    expect(line.computeLineDistances()).toBe(line);
    expect(line.geometry.hasAttribute("lineDistance")).toBe(false);
    expect(warn).toHaveBeenCalledTimes(1);
    warn.mockRestore();
  });
});

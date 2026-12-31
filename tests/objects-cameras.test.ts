/** Cameras that take several pictures: of the world all round, and for two eyes. The renderer is a stand-in that writes down what it is asked for. */
import { expect, test } from "bun:test";
import { LinearFilter, LinearMipmapLinearFilter } from "../core/constants.ts";
import type { WebGLRenderer } from "../core/gl/renderer.ts";
import { Vector3 } from "../core/math/vector3.ts";
import { CubeCamera, Group, Object3D, PerspectiveCamera, Scene, StereoCamera } from "../core/objects/index.ts";
import { WebGLCubeRenderTarget } from "../core/textures/rendertarget.ts";

const near = (numbers: readonly number[], digits = 9) => numbers.map((n) => expect.closeTo(n, digits));
const v = (x: number, y: number, z: number) => new Vector3(x, y, z);

class Painter {
  readonly drawn: { target: unknown; side: number; level: number; camera: PerspectiveCamera; shrink: boolean }[] = [];
  constructor(
    private target: WebGLCubeRenderTarget | null = null,
    private side = 0,
    private level = 0,
  ) {}
  getRenderTarget = () => this.target;
  getActiveCubeFace = () => this.side;
  getActiveMipmapLevel = () => this.level;
  setRenderTarget(target: WebGLCubeRenderTarget | null, side = 0, level = 0): void {
    [this.target, this.side, this.level] = [target, side, level];
  }
  render(scene: Object3D, camera: PerspectiveCamera): void {
    scene.updateMatrixWorld();
    const { target, side, level } = this;
    this.drawn.push({ target, side, level, camera, shrink: target!.texture.generateMipmaps });
  }
  get now() {
    return [this.target, this.side, this.level];
  }
}
const update = (camera: CubeCamera, painter: Painter, scene: Object3D = new Scene()) => camera.update(painter as unknown as WebGLRenderer, scene);

/** Which side of a cube the card reads for a direction, and where on it, from −1 to 1. This is the table in the specification of OpenGL ES 3.0, 3.8.10. */
function lookup({ x, y, z }: Vector3): [side: number, s: number, t: number] {
  const [a, b, c] = [Math.abs(x), Math.abs(y), Math.abs(z)];
  if (a >= b && a >= c) return x > 0 ? [0, -z / a, -y / a] : [1, z / a, -y / a];
  if (b >= c) return y > 0 ? [2, x / b, z / b] : [3, x / b, -z / b];
  return z > 0 ? [4, x / c, -y / c] : [5, -x / c, -y / c];
}

test("whoever looks into the cube sees everything where it is", () => {
  const camera = new CubeCamera(0.1, 100, new WebGLCubeRenderTarget(64));
  camera.position.set(3, -2, 5);
  const painter = new Painter();
  update(camera, painter);
  expect(painter.drawn.map(({ side }) => side)).toEqual([0, 1, 2, 3, 4, 5]);
  // Directions all over a ball: each turns by the golden angle from the one before.
  for (let i = 0; i < 500; i++) {
    const height = 1 - (2 * i + 1) / 500;
    const way = new Vector3().setFromCylindricalCoords(Math.sqrt(1 - height * height), i * 2.399963, height);
    const [side, s, t] = lookup(way);
    const { camera: eye } = painter.drawn[side]!;
    const seen = v(s, t, 0.5).unproject(eye).sub(camera.position).normalize();
    expect(seen.toArray()).toEqual(near(way.toArray()));
  }
});

test("a cube camera stands where the thing is that it belongs to", () => {
  const camera = new CubeCamera(0.1, 100, new WebGLCubeRenderTarget(64));
  const thing = new Group().add(camera);
  const scene = new Scene().add(thing);
  thing.position.set(0, 7, 0);
  camera.position.x = 2;
  const painter = new Painter();
  update(camera, painter, scene);
  for (const { camera: eye } of painter.drawn) expect(new Vector3().setFromMatrixPosition(eye.matrixWorld).toArray()).toEqual([2, 7, 0]);
});

test("the smaller copies are made once, when all six sides are there", () => {
  const drawn = (minFilter: typeof LinearFilter | typeof LinearMipmapLinearFilter, generateMipmaps: boolean) => {
    const target = new WebGLCubeRenderTarget(64, { minFilter, generateMipmaps });
    const painter = new Painter();
    update(new CubeCamera(0.1, 100, target), painter);
    expect(target.texture.generateMipmaps).toBe(generateMipmaps);
    return painter.drawn.map(({ shrink }) => Number(shrink)).join("");
  };
  expect(drawn(LinearMipmapLinearFilter, true)).toBe("000001");
  expect(drawn(LinearMipmapLinearFilter, false)).toBe("000000");
});

test("afterwards the renderer draws where it was drawing before, even if something went wrong", () => {
  const [mirror, other] = [new WebGLCubeRenderTarget(64), new WebGLCubeRenderTarget(8)];
  const camera = new CubeCamera(0.1, 100, mirror);
  camera.activeMipmapLevel = 2;
  const painter = new Painter(other, 3, 1);
  const { version } = mirror.texture;
  update(camera, painter);
  expect(painter.now).toEqual([other, 3, 1]);
  expect(painter.drawn.every(({ target, level }) => target === mirror && level === 2)).toBeTrue();
  // Whoever has made something of the picture has to make it again.
  expect(mirror.texture.version).toBeGreaterThan(version);
  painter.render = () => {
    throw new Error("the card is gone");
  };
  expect(() => update(camera, painter)).toThrow("the card is gone");
  expect(painter.now).toEqual([other, 3, 1]);
});

test("every side sees what the cube camera sees", () => {
  const camera = new CubeCamera(0.1, 100, new WebGLCubeRenderTarget(64));
  camera.layers.set(3);
  const painter = new Painter();
  update(camera, painter);
  expect(new Set(painter.drawn.map(({ camera: eye }) => eye.layers.mask))).toEqual(new Set([1 << 3]));
});

test("a copy of a cube camera has six sides as well, and what else hangs on it", () => {
  const target = new WebGLCubeRenderTarget(64);
  const camera = new CubeCamera(0.5, 20, target);
  camera.add(Object.assign(new Object3D(), { name: "lamp" }));
  camera.position.y = 4;
  const copy = new Scene().add(camera).clone().children[0] as CubeCamera;
  expect([copy.type, copy.renderTarget === target, copy.position.y, copy.children.length, copy.children[6]!.name]).toEqual(["CubeCamera", true, 4, 7, "lamp"]);
  const painter = new Painter();
  update(copy, painter);
  expect(painter.drawn.map(({ camera: eye }) => [eye.near, eye.far])).toEqual(new Array(6).fill([0.5, 20]));
});

/** Where a camera sees a place, from −1 to 1. */
const across = (place: Vector3, camera: PerspectiveCamera) => place.clone().project(camera).x;

test("two eyes see the same thing side by side, and as one where they look", () => {
  const camera = new PerspectiveCamera(60, 1.5, 0.1, 100);
  camera.position.set(1, 2, 3);
  camera.updateMatrixWorld();
  const { cameraL, cameraR, eyeSep, ...stereo } = Object.assign(new StereoCamera(), { eyeSep: 0.1 });
  expect([stereo.type, stereo.aspect, eyeSep]).toEqual(["StereoCamera", 1, 0.1]);
  const both = Object.assign(new StereoCamera(), { eyeSep });
  both.update(camera);
  const [left, right] = [both.cameraL, both.cameraR];
  expect([left, right].map((eye) => new Vector3().setFromMatrixPosition(eye.matrixWorld).toArray())).toEqual([near([0.95, 2, 3]), near([1.05, 2, 3])]);
  const at = (far: number) => [left, right].map((eye) => across(v(1, 2, 3 - far), eye)) as [number, number];
  // Ten away is where both look. What is nearer stands further to the right for the left eye.
  expect(at(10)[0]).toBeCloseTo(at(10)[1], 9);
  expect(at(2)[0]).toBeGreaterThan(at(2)[1]);
  expect(at(50)[0]).toBeLessThan(at(50)[1]);
  expect([cameraL, cameraR].map((eye) => eye.layers.mask)).toEqual([0b011, 0b101]);
});

test("two pictures side by side on one screen are each half as wide", () => {
  const camera = new PerspectiveCamera(60, 2, 0.1, 100);
  camera.updateMatrixWorld();
  const stereo = new StereoCamera();
  stereo.aspect = 0.5;
  stereo.update(camera);
  const { elements } = stereo.cameraL.projectionMatrix;
  expect(elements[0]).toBeCloseTo(elements[5]!, 9);
  expect(stereo.cameraL.projectionMatrix.clone().multiply(stereo.cameraL.projectionMatrixInverse).elements).toEqual(
    near([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]),
  );
});

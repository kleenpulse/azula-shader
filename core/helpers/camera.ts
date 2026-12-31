import type { ColorRepresentation } from "../math/color.ts";
import { Vector3 } from "../math/vector3.ts";
import type { Camera } from "../objects/camera.ts";
import { ink, shape, Strokes } from "./strokes.ts";

/**
 * All lines from point to point, in five groups of one colour each. `p` is the camera itself. The corners of what it sees are `n1` to `n4` in
 * front and `f1` to `f4` at the far end, `c` and `t` are the middle of the two, and the crosses about these end in `cn` and `cf`. The three
 * `u` are a roof over the picture, so that one sees which way is up.
 */
const LINES = [
  "n1 n2 n2 n4 n4 n3 n3 n1 f1 f2 f2 f4 f4 f3 f3 f1 n1 f1 n2 f2 n3 f3 n4 f4",
  "p n1 p n2 p n3 p n4",
  "u1 u2 u2 u3 u3 u1",
  "c t",
  "p c cn1 cn2 cn3 cn4 cf1 cf2 cf3 cf4",
].map((line) => line.split(" "));
const COLOURS = [0xffaa00, 0xff0000, 0x00aaff, 0xffffff, 0x333333];

/** Where they are in the picture of the camera. The third number is −1 in front and 1 at the far end. */
const PLACES: Record<string, [x: number, y: number, z: number]> = {
  u1: [0.7, 1.1, -1],
  u2: [-0.7, 1.1, -1],
  u3: [0, 2, -1],
};
for (const [end, z] of [
  ["n", -1],
  ["f", 1],
] as const) {
  PLACES[z < 0 ? "c" : "t"] = [0, 0, z];
  for (const [i, x, y] of [[1, -1, -1], [2, 1, -1], [3, -1, 1], [4, 1, 1]] as const) PLACES[end + i] = [x, y, z]; // prettier-ignore
  for (const [i, x, y] of [[1, -1, 0], [2, 1, 0], [3, 0, -1], [4, 0, 1]] as const) PLACES[`c${end}${i}`] = [x, y, z]; // prettier-ignore
}

/** What a camera sees, seen by another one. It goes where the camera goes. Call `update` when the camera sees more or less than before. */
export class CameraHelper extends Strokes {
  override readonly type: string = "CameraHelper";
  readonly camera: Camera;
  /** Which points of the geometry belong to a corner, by its name. */
  readonly pointMap: Record<string, number[]> = {};

  constructor(camera: Camera) {
    const names = LINES.flat();
    const none = names.flatMap(() => [0, 0, 0]);
    super(shape(none, none), ink({ vertexColors: true }));
    names.forEach((name, i) => (this.pointMap[name] ??= []).push(i));
    this.camera = camera;
    this.matrix = camera.matrixWorld;
    this.matrixAutoUpdate = false;
    (camera as { updateProjectionMatrix?(): void }).updateProjectionMatrix?.();
    this.setColors(...(COLOURS as [number, number, number, number, number]));
    this.update();
  }

  /** For its edges, the lines to the camera, the roof, the line down its middle, and the crosses. */
  setColors(frustum: ColorRepresentation, cone: ColorRepresentation, up: ColorRepresentation, target: ColorRepresentation, cross: ColorRepresentation): this {
    let first = 0;
    [frustum, cone, up, target, cross].forEach((color, i) => {
      this.paint(first, LINES[i]!.length, color);
      first += LINES[i]!.length;
    });
    return this;
  }

  update(): void {
    const position = this.geometry.getAttribute("position");
    for (const [name, place] of Object.entries(PLACES)) {
      const { x, y, z } = point.set(...place).applyMatrix4(this.camera.projectionMatrixInverse);
      for (const i of this.pointMap[name]!) position.setXYZ(i, x, y, z);
    }
    position.needsUpdate = true;
    this.geometry.computeBoundingSphere();
  }

  override clone(recursive?: boolean): this {
    return new (this.constructor as new (camera: Camera) => this)(this.camera).copy(this, recursive);
  }
}

const point = new Vector3();

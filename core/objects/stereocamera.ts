import { DEG2RAD } from "../math/mathutils.ts";
import { Matrix4 } from "../math/matrix4.ts";
import { PerspectiveCamera } from "./camera.ts";

/** An eye also sees one layer of its own: 1 is for the left one, 2 for the right. */
function eye(layer: number): PerspectiveCamera {
  const camera = new PerspectiveCamera();
  camera.layers.enable(layer);
  camera.matrixAutoUpdate = false;
  return camera;
}

/** Two cameras side by side, as far apart as the eyes in a head: one picture for each eye, for all glasses that keep the two apart. */
export class StereoCamera {
  readonly type = "StereoCamera";
  /** What the shape of the picture is multiplied with: 0.5 where the two share a screen, side by side. */
  aspect = 1;
  /** How far the eyes are apart. This is for a world where 1 is a metre. */
  eyeSep = 0.064;
  readonly cameraL = eye(1);
  readonly cameraR = eye(2);

  /**
   * Puts both where a camera is, which has to be up to date. What is as far away as its `focus` appears on the screen itself, and what is
   * nearer comes out of it.
   */
  update(camera: PerspectiveCamera): void {
    const { near, focus } = camera;
    const half = this.eyeSep / 2;
    // The eyes look straight ahead, side by side, and the picture of each is cut off so that the two meet at the focus.
    const cut = (half * near) / focus;
    const height = (near * Math.tan(DEG2RAD * camera.fov * 0.5)) / camera.zoom;
    const width = height * camera.aspect * this.aspect;
    for (const [one, side] of [
      [this.cameraL, -1],
      [this.cameraR, 1],
    ] as const) {
      const { projectionMatrix } = one;
      const { elements } = projectionMatrix.copy(camera.projectionMatrix);
      elements[0] = near / width;
      elements[8] = (-side * cut) / width;
      one.projectionMatrixInverse.copy(projectionMatrix).invert();
      one.matrix.multiplyMatrices(camera.matrixWorld, shift.makeTranslation(side * half, 0, 0));
      one.updateMatrixWorld(true);
    }
  }
}

const shift = new Matrix4();

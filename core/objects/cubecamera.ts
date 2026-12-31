import { LinearFilter, NearestFilter, WebGLCoordinateSystem } from "../constants.ts";
import type { WebGLRenderer } from "../gl/renderer.ts";
import type { WebGLCubeRenderTarget } from "../textures/rendertarget.ts";
import { Matrix4 } from "../math/matrix4.ts";
import { Vector3 } from "../math/vector3.ts";
import { PerspectiveCamera } from "./camera.ts";
import { Object3D } from "./object3d.ts";

const turn = new Matrix4();
const middle = new Vector3();
const there = new Vector3();

/** Where each side of a cube looks, and what is up in its picture. WebGL reads all of them from the inside, and four upside down. */
// prettier-ignore
const SIDES: [look: [number, number, number], up: [number, number, number]][] = [
  [[1, 0, 0], [0, -1, 0]],
  [[-1, 0, 0], [0, -1, 0]],
  [[0, 1, 0], [0, 0, 1]],
  [[0, -1, 0], [0, 0, -1]],
  [[0, 0, 1], [0, -1, 0]],
  [[0, 0, -1], [0, -1, 0]],
];

/**
 * Sees the world all round, and draws it into a cube: for a thing that mirrors what moves about it. The picture is in
 * `renderTarget.texture`, for `envMap` or `scene.background`. Hide the thing itself while `update` draws, or all it mirrors is its inside.
 */
export class CubeCamera extends Object3D {
  override readonly type: string = "CubeCamera";
  renderTarget: WebGLCubeRenderTarget;
  /** Which of the smaller copies it draws into. */
  activeMipmapLevel = 0;
  /** From which side the depth is counted. There is only one way in WebGL. */
  coordinateSystem = WebGLCoordinateSystem;
  private readonly sides: PerspectiveCamera[];

  constructor(near: number, far: number, renderTarget: WebGLCubeRenderTarget) {
    super();
    this.renderTarget = renderTarget;
    this.sides = SIDES.map(() => {
      const camera = new PerspectiveCamera(90, 1, near, far);
      // What the whole sees, each side sees.
      camera.layers = this.layers;
      return camera;
    });
    this.updateCoordinateSystem();
    this.add(...this.sides);
  }

  /** Has each of the six look to its own side again. */
  updateCoordinateSystem(): void {
    this.sides.forEach((camera, i) => {
      const [look, up] = SIDES[i]!;
      // As seen from the whole, wherever that is.
      camera.up.set(...up);
      camera.quaternion.setFromRotationMatrix(turn.lookAt(middle, there.set(...look), camera.up));
    });
  }

  /** Draws the scene six times. */
  update(renderer: WebGLRenderer, scene: Object3D): void {
    if (!this.parent) this.updateMatrixWorld();
    const { renderTarget, activeMipmapLevel } = this;
    const { texture } = renderTarget;
    const { generateMipmaps, minFilter } = texture;
    const before = [renderer.getRenderTarget(), renderer.getActiveCubeFace(), renderer.getActiveMipmapLevel()] as const;
    // The smaller copies are only worth making once all six sides are there. A texture that is not read from them has no room for them then.
    const wait = generateMipmaps && minFilter !== NearestFilter && minFilter !== LinearFilter;
    try {
      this.sides.forEach((camera, side) => {
        texture.generateMipmaps = generateMipmaps && (!wait || side === 5);
        renderer.setRenderTarget(renderTarget, side, activeMipmapLevel);
        renderer.render(scene, camera);
      });
    } finally {
      texture.generateMipmaps = generateMipmaps;
      renderer.setRenderTarget(...before);
    }
    // Whoever has made something of the picture, such as a softer one for rough surfaces, has to make it again.
    texture.needsUpdate = true;
  }

  /** The copy draws into the same cube. */
  override clone(recursive?: boolean): this {
    const { near, far } = this.sides[0]!;
    return new (this.constructor as new (near: number, far: number, target: WebGLCubeRenderTarget) => this)(near, far, this.renderTarget).copy(this, recursive);
  }

  override copy(source: CubeCamera, recursive = true): this {
    super.copy(source, false);
    this.activeMipmapLevel = source.activeMipmapLevel;
    // It has six sides of its own already.
    if (recursive) for (const child of source.children) if (!source.sides.includes(child as PerspectiveCamera)) this.add(child.clone());
    return this;
  }
}

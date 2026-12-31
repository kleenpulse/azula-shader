import { WebGLCoordinateSystem, type CoordinateSystem } from "../constants.ts";
import type { Camera } from "../objects/camera.ts";
import type { Object3D } from "../objects/object3d.ts";
import type { Box3 } from "./box3.ts";
import { Frustum } from "./frustum.ts";
import { Matrix4 } from "./matrix4.ts";
import type { Sphere } from "./sphere.ts";
import type { Vector3Like } from "./vector3.ts";

const view = new Matrix4();

/** What several cameras can see together, such as the two eyes of a headset. Something is in sight if one of them sees it. */
export class FrustumArray {
  coordinateSystem: CoordinateSystem = WebGLCoordinateSystem;
  private frustums: Frustum[] = [];

  /** Takes over what the cameras of an `ArrayCamera` see at this moment. */
  setFromArrayCamera({ cameras }: { cameras: readonly Camera[] }): this {
    this.frustums = cameras.map((camera, i) => {
      view.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
      return (this.frustums[i] ?? new Frustum()).setFromProjectionMatrix(view);
    });
    return this;
  }
  /** What one of the cameras sees. */
  getFrustum(index: number): Frustum | undefined {
    return this.frustums[index];
  }

  intersectsObject(object: Object3D): boolean {
    return this.frustums.some((frustum) => frustum.intersectsObject(object));
  }
  intersectsSprite(sprite: Object3D): boolean {
    return this.frustums.some((frustum) => frustum.intersectsSprite(sprite));
  }
  intersectsSphere(sphere: Sphere): boolean {
    return this.frustums.some((frustum) => frustum.intersectsSphere(sphere));
  }
  intersectsBox(box: Box3): boolean {
    return this.frustums.some((frustum) => frustum.intersectsBox(box));
  }
  containsPoint(point: Vector3Like): boolean {
    return this.frustums.some((frustum) => frustum.containsPoint(point));
  }

  copy(source: FrustumArray): this {
    this.coordinateSystem = source.coordinateSystem;
    this.frustums = source.frustums.map((frustum) => frustum.clone());
    return this;
  }
  clone(): FrustumArray {
    return new FrustumArray().copy(this);
  }
}

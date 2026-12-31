import type { BufferGeometry } from "../geometry/geometry.ts";
import type { Object3D } from "../objects/object3d.ts";
import { worldOf } from "../objects/place.ts";
import type { Box3 } from "./box3.ts";
import type { Matrix4 } from "./matrix4.ts";
import { Plane } from "./plane.ts";
import { Sphere } from "./sphere.ts";
import { Vector3, type Vector3Like } from "./vector3.ts";

/** What an object may have that can be out of sight. */
interface Seen extends Object3D {
  geometry?: BufferGeometry;
  /** A ball around all copies, on an `InstancedMesh`. */
  boundingSphere?: Sphere | null;
  computeBoundingSphere?(): void;
}

/** What a camera can see: the space between six planes whose fronts look inwards. */
export class Frustum {
  /** Right, left, bottom, top, far, near. */
  planes: Plane[];

  constructor(p0 = new Plane(), p1 = new Plane(), p2 = new Plane(), p3 = new Plane(), p4 = new Plane(), p5 = new Plane()) {
    this.planes = [p0, p1, p2, p3, p4, p5];
  }

  set(p0: Plane, p1: Plane, p2: Plane, p3: Plane, p4: Plane, p5: Plane): this {
    [p0, p1, p2, p3, p4, p5].forEach((plane, i) => this.planes[i]!.copy(plane));
    return this;
  }

  clone(): this {
    return new (this.constructor as new () => this)().copy(this);
  }

  copy(frustum: Frustum): this {
    frustum.planes.forEach((plane, i) => this.planes[i]!.copy(plane));
    return this;
  }

  /** From a camera's projection matrix, or from that times its `matrixWorldInverse` to have the planes in the world. */
  setFromProjectionMatrix(m: Matrix4): this {
    const e = m.elements;
    // A point is in the picture while its x, y and z lie between −w and w, which is a plane for each end (Gribb and Hartmann).
    for (let i = 0; i < 6; i++) {
      const row = i >> 1;
      const side = i === 0 || i === 3 || i === 4 ? -1 : 1;
      this.planes[i]!.setComponents(e[3] + side * e[row]!, e[7] + side * e[row + 4]!, e[11] + side * e[row + 8]!, e[15] + side * e[row + 12]!).normalize();
    }
    return this;
  }

  /** Whether any of it may be in sight, going by the ball around it. */
  intersectsObject(object: Object3D): boolean {
    const seen = object as Seen;
    const holder = seen.boundingSphere === undefined ? seen.geometry! : seen;
    if (!holder.boundingSphere) holder.computeBoundingSphere!();
    return this.intersectsSphere(ball.copy(holder.boundingSphere!).applyMatrix4(worldOf(object)));
  }

  /** A sprite is a thing like any other here. */
  intersectsSprite(sprite: Object3D): boolean {
    return this.intersectsObject(sprite);
  }

  intersectsSphere(sphere: Sphere): boolean {
    for (let i = 0; i < 6; i++) {
      if (this.planes[i]!.distanceToPoint(sphere.center) < -sphere.radius) return false;
    }
    return true;
  }

  intersectsBox(box: Box3): boolean {
    for (let i = 0; i < 6; i++) {
      const plane = this.planes[i]!;
      const { x, y, z } = plane.normal;
      // The corner that lies farthest in.
      corner.set(x > 0 ? box.max.x : box.min.x, y > 0 ? box.max.y : box.min.y, z > 0 ? box.max.z : box.min.z);
      if (plane.distanceToPoint(corner) < 0) return false;
    }
    return true;
  }

  containsPoint(point: Vector3Like): boolean {
    for (let i = 0; i < 6; i++) {
      if (this.planes[i]!.distanceToPoint(point) < 0) return false;
    }
    return true;
  }
}

const ball = new Sphere();
const corner = new Vector3();

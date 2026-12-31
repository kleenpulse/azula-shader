import { brought } from "../brought.ts";
import { Ray } from "../math/ray.ts";
import type { Vector2, Vector2Like } from "../math/vector2.ts";
import type { Vector3, Vector3Like } from "../math/vector3.ts";
import { NAME } from "../name.ts";
import type { Camera } from "./camera.ts";
import { MANY, sift } from "./flock.ts";
import { Layers } from "./layers.ts";
import type { LOD } from "./lod.ts";
import type { Object3D } from "./object3d.ts";
import { pickCopies, pickMesh } from "./pickmesh.ts";

/** Three corners of a mesh that are one triangle, by their numbers. */
export interface Face {
  a: number;
  b: number;
  c: number;
  normal: Vector3;
  materialIndex: number;
}

/** One place where a ray meets something. */
export interface Intersection<TObject extends Object3D = Object3D> {
  /** How far it is from where the ray begins, and where that is in the world. */
  distance: number;
  point: Vector3;
  object: TObject;
  /** On a mesh: the triangle, its number, and where in it the point lies. */
  face?: Face | null;
  faceIndex?: number | null;
  uv?: Vector2;
  uv1?: Vector2;
  normal?: Vector3;
  barycoord?: Vector3 | null;
  /** On an `InstancedMesh`: which of its copies. */
  instanceId?: number;
  /** The same for a `BatchedMesh`. */
  batchId?: number;
  /** On lines and points: the number of the point, and how far the ray passes by it. */
  index?: number;
  distanceToRay?: number;
}

/**
 * Finds what a ray meets: what is under the mouse, what a shot hits, how far it is down to the ground. It goes by `matrixWorld`, so
 * after moving something, draw a picture or call `updateMatrixWorld` first.
 */
export class Raycaster {
  /** In the world. */
  ray: Ray;
  /** Only what lies between these two distances is found. */
  near: number;
  far: number;
  /** The one of the last `setFromCamera`. */
  camera: Camera | null = null;
  /** Only what shares a layer with it is found. */
  layers = new Layers();
  /** A line or a point has no width: it is found when the ray passes by it closer than this. */
  params = { Mesh: {}, Line: { threshold: 1 }, Points: { threshold: 1 } };
  /** Every mesh only says where it is met first, which takes less time. All copies in an `InstancedMesh` are one mesh here. */
  firstHitOnly = false;

  /** `direction` has to be one unit long. */
  constructor(origin?: Vector3, direction?: Vector3, near = 0, far = Infinity) {
    this.ray = new Ray(origin, direction);
    this.near = near;
    this.far = far;
  }

  set(origin: Vector3Like, direction: Vector3Like): void {
    this.ray.set(origin, direction);
  }

  /** The ray that is seen as a single point in the picture. x and y run from −1 to 1 across it, to the right and upwards. */
  setFromCamera({ x, y }: Vector2Like, camera: Camera): void {
    const { origin, direction } = this.ray;
    if ("isPerspectiveCamera" in camera) {
      origin.setFromMatrixPosition(camera.matrixWorld);
      direction.set(x, y, 0.5).unproject(camera).sub(origin).normalize();
    } else if ("isOrthographicCamera" in camera) {
      // Every point of the picture has a ray of its own, all of them side by side. They begin where the camera stands.
      origin.set(x, y, camera.projectionMatrix.elements[14]).unproject(camera);
      direction.set(0, 0, -1).transformDirection(camera.matrixWorld);
    } else {
      console.error(`${NAME}: a ray needs a camera with a projection of its own, not a ${camera.type}.`);
      return;
    }
    this.camera = camera;
  }

  /** The ray that a controller for virtual reality points along. */
  setFromXRController({ matrixWorld }: Object3D): this {
    this.ray.origin.setFromMatrixPosition(matrixWorld);
    this.ray.direction.set(0, 0, -1).transformDirection(matrixWorld);
    return this;
  }

  /** All places where the ray meets an object and what is in it, the nearest first. They are added to `hits`. */
  intersectObject(object: Object3D, recursive = true, hits: Intersection[] = []): Intersection[] {
    this.visit(object, recursive, hits);
    return hits.sort(nearestFirst);
  }
  intersectObjects(objects: readonly Object3D[], recursive = true, hits: Intersection[] = []): Intersection[] {
    sift(objects, this.ray, (object) => this.visit(object, recursive, hits));
    return hits.sort(nearestFirst);
  }

  private visit(object: Object3D, recursive: boolean, hits: Intersection[]): void {
    // What looks different from afar can only be met as it is seen from where the ray begins, and what it shows is one of its children.
    const lod = recursive && (object as LOD).isLOD ? (object as LOD) : null;
    // A `raycast` of your own can give back false: then nothing that is in the object is asked.
    const answer: unknown = lod === null && object.layers.test(this.layers) ? object.raycast(this, hits) : undefined;
    if (!recursive || answer === false) return;
    const { children } = object;
    if (lod === null && children.length >= MANY) return sift(children, this.ray, (child) => this.visit(child, true, hits));
    for (let i = 0; i < children.length; i++) if (lod === null || lod._shows(children[i]!, this.ray.origin)) this.visit(children[i]!, true, hits);
  }
}

const nearestFirst = (a: Intersection, b: Intersection) => a.distance - b.distance;

Object.assign(brought, { pickMesh, pickCopies });

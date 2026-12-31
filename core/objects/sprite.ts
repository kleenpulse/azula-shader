import { BufferAttribute } from "../geometry/attribute.ts";
import { BufferGeometry } from "../geometry/geometry.ts";
import { SpriteMaterial } from "../materials/kinds.ts";
import { Sphere } from "../math/sphere.ts";
import { Vector2, type Vector2Like } from "../math/vector2.ts";
import { Vector3 } from "../math/vector3.ts";
import { NAME } from "../name.ts";
import type { PerspectiveCamera } from "./camera.ts";
import { Drawable } from "./drawable.ts";
import { worldOf } from "./place.ts";
import type { Intersection, Raycaster } from "./raycaster.ts";

/** Squares of one unit, by the point of them that is in the middle of the world. Sprites that hang on the same point share one. */
const squares = new Map<string, BufferGeometry>();
/** Somebody who moves that point about all the time needs a new one for every picture. The old ones need not be kept. */
const MOST = 256;

function square(x: number, y: number): BufferGeometry {
  const key = `${x},${y}`;
  let shape = squares.get(key);
  if (shape) return shape;
  shape = new BufferGeometry();
  const [left, right, low, high] = [0 - x, 1 - x, 0 - y, 1 - y];
  shape.setIndex([0, 1, 2, 0, 2, 3]);
  shape.setAttribute("position", new BufferAttribute(new Float32Array([left, low, 0, right, low, 0, right, high, 0, left, high, 0]), 3));
  shape.setAttribute("uv", new BufferAttribute(new Float32Array([0, 0, 1, 0, 1, 1, 0, 1]), 2));
  // It turns with the camera, so the ball round it has to have room for it whichever way it looks.
  const reach = Math.hypot(Math.max(Math.abs(left), Math.abs(right)), Math.max(Math.abs(low), Math.abs(high)));
  shape.boundingSphere = new Sphere(new Vector3(), reach);
  if (squares.size >= MOST) squares.clear();
  squares.set(key, shape);
  return shape;
}

/** A vector like any other, but the sprite hears of every change. */
class Pivot extends Vector2 {
  declare _x: number;
  declare _y: number;
  readonly #of: Sprite;

  constructor(of: Sprite) {
    super(0.5, 0.5);
    this.#of = of;
  }
  _changed(): void {
    // The vector is filled in before it belongs to anybody.
    if (#of in this) this.#of._hang(this._x, this._y);
  }
  /** What is copied from it belongs to nobody. */
  override clone(): this {
    return new Vector2(this._x, this._y) as this;
  }
}
// Written down here and not in the class, because there they could not take the place of plain fields.
Object.defineProperties(Pivot.prototype, {
  x: {
    get(this: Pivot) {
      return this._x;
    },
    set(this: Pivot, value: number) {
      if (value === this._x) return;
      this._x = value;
      this._changed();
    },
  },
  y: {
    get(this: Pivot) {
      return this._y;
    },
    set(this: Pivot, value: number) {
      if (value === this._y) return;
      this._y = value;
      this._changed();
    },
  },
});

/** Where the sprite hangs as seen from the camera, and the ray as seen from there. */
const place = new Vector3();
const eye = new Vector3();
const way = new Vector3();

/**
 * A picture that always looks at the camera: a glow, a puff of smoke, a sign over somebody's head, a tree far away. Its size is its
 * `scale`. However many there are, those with the same picture are drawn in one go.
 */
export class Sprite extends Drawable<BufferGeometry, SpriteMaterial> {
  readonly isSprite = true;
  override readonly type: string = "Sprite";
  readonly #center: Pivot;

  constructor(material = new SpriteMaterial()) {
    super(square(0.5, 0.5), material);
    this.#center = new Pivot(this);
  }

  /** The point of the picture on which it hangs and round which it turns, from (0, 0) in its lower left corner to (1, 1) in the upper right one. */
  get center(): Vector2 {
    return this.#center;
  }
  set center(point: Vector2Like) {
    this.#center.copy(point);
  }
  _hang(x: number, y: number): void {
    this.geometry = square(x, y);
  }

  /** It has no thickness and turns with the camera, so there is no shadow that it could throw. */
  override get castShadow(): boolean {
    return false;
  }
  override set castShadow(_: boolean) {}

  /** Adds to `hits` where the ray goes through it. Which way it looks depends on the camera, so the raycaster has to have one: `setFromCamera` sees to that. */
  override raycast(raycaster: Raycaster, hits: Intersection[]): void {
    const { camera, ray, near, far } = raycaster;
    if (camera === null) {
      console.error(`${NAME}: a sprite looks at the camera. Set raycaster.camera before looking for one.`);
      return;
    }
    const { elements: e } = worldOf(this);
    const { rotation, sizeAttenuation } = this.material;
    place.set(e[12]!, e[13]!, e[14]!).applyMatrix4(camera.matrixWorldInverse);
    const grown = !sizeAttenuation && (camera as PerspectiveCamera).isPerspectiveCamera ? -place.z : 1;
    const width = Math.hypot(e[0]!, e[1]!, e[2]!) * grown;
    const height = Math.hypot(e[4]!, e[5]!, e[6]!) * grown;
    eye.copy(ray.origin).applyMatrix4(camera.matrixWorldInverse);
    way.copy(ray.direction).transformDirection(camera.matrixWorldInverse);
    const steps = (place.z - eye.z) / way.z;
    if (!(steps >= 0 && steps < Infinity)) return;
    eye.addScaledVector(way, steps);
    const x = eye.x - place.x;
    const y = eye.y - place.y;
    const [sin, cos] = [Math.sin(rotation), Math.cos(rotation)];
    const u = (x * cos + y * sin) / width + this.#center.x;
    const v = (y * cos - x * sin) / height + this.#center.y;
    if (!(u >= 0 && u <= 1 && v >= 0 && v <= 1)) return;
    const point = eye.clone().applyMatrix4(camera.matrixWorld);
    const distance = ray.origin.distanceTo(point);
    if (distance >= near && distance <= far) hits.push({ distance, point, uv: new Vector2(u, v), face: null, object: this });
  }

  override copy(source: Sprite, recursive?: boolean): this {
    super.copy(source, recursive);
    if (source.center !== undefined) this.#center.copy(source.center);
    return this;
  }
}

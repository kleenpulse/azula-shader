import type { Euler } from "../math/euler.ts";
import { Matrix3 } from "../math/matrix3.ts";
import { Matrix4 } from "../math/matrix4.ts";
import type { Quaternion } from "../math/quaternion.ts";
import type { Vector3 } from "../math/vector3.ts";
import type { Object3D } from "./object3d.ts";
import { worldFor } from "./place.ts";
import { LIMB, NOBODY, OWN, PLAIN, places, STALE } from "./places.ts";
import { Spot } from "./spot.ts";
import { Angles, Turn } from "./turn.ts";
import { Watched } from "./watched.ts";

/** Everything about a thing that has to do with where it is. */
export abstract class Placed extends Watched {
  readonly position: Vector3 = new Spot(this);
  readonly scale: Vector3 = new Spot(this, 1, 1, 1);
  readonly quaternion: Quaternion = new Turn(this);
  /** How it is turned, as three angles. `quaternion` says the same in another way: when one changes, the other follows. */
  readonly rotation: Euler = new Angles(this, this.quaternion);

  // Most things are never asked for these, so they are only made when somebody does. From then on they are kept up to date.
  _matrix: Matrix4 | null = null;
  _matrixWorld: Matrix4 | null = null;
  private _pivot: Vector3 | null = null;
  private _modelViewMatrix: Matrix4 | null = null;
  private _normalMatrix: Matrix3 | null = null;

  constructor() {
    super();
    (this.quaternion as Turn)._pair(this.rotation);
  }

  /** Position, rotation and scale in one: as seen from its parent, and as seen from the world. */
  get matrix(): Matrix4 {
    if (this._matrix !== null) return this._matrix;
    const placed = this._line >= 0 && places.made[this._line]! > 0;
    return (this.matrix = placed ? new Matrix4().compose(this.position, this.quaternion, this.scale) : new Matrix4());
  }
  set matrix(matrix: Matrix4) {
    this._matrix = matrix;
    this._busy();
  }
  get matrixWorld(): Matrix4 {
    return this._matrixWorld ?? (this.matrixWorld = worldFor(this as unknown as Object3D));
  }
  set matrixWorld(matrix: Matrix4) {
    this._matrixWorld = matrix;
    this._busy();
  }
  /**
   * The point about which it is turned and stretched, given as its own points are: the hinge of a door. Without one that is where all three
   * are zero. Somebody may move it without a word, so whatever has one is worked out again for every picture.
   */
  get pivot(): Vector3 | null {
    return this._pivot;
  }
  set pivot(pivot: Vector3 | null) {
    if (pivot === this._pivot) return;
    this._keep();
    this._pivot = pivot;
    this._flag(STALE);
  }
  /** Its place as seen from the camera, for points and for normals. The renderer works them out before the thing is drawn by itself. */
  get modelViewMatrix(): Matrix4 {
    return (this._modelViewMatrix ??= new Matrix4());
  }
  get normalMatrix(): Matrix3 {
    return (this._normalMatrix ??= new Matrix3());
  }

  /** Whether the graphics card has to know where it is. */
  get _drawn(): boolean {
    return false;
  }
  /** Whether the list has to know exactly where it is even if nothing is in it. */
  get _kept(): boolean {
    return false;
  }
  /** It gets a line in the list of all places. */
  _settle(line: number): void {
    this._line = line;
    (this.position as Spot)._settle(line * OWN);
    (this.scale as Spot)._settle(line * OWN + 3);
    if (this.quaternion._follows) (this.rotation as Angles)._write(line);
    else (this.quaternion as Turn)._write(line);
  }
  /** It is more than a thing in a place from now on. */
  _busy(): void {
    const { _line: line } = this;
    if (line < 0) return;
    places.flags[line]! &= ~(PLAIN | LIMB);
    places.events[line]!++;
    // It may be in something else by now. Two that have changed places would each be in the other one, as far as the list can tell.
    places.parents[line] = NOBODY;
  }
  protected override _keep(): void {
    places.of(this);
    // To ask for them is to have them.
    void this.matrix;
    void this.matrixWorld;
  }
}

import { type CoordinateSystem, WebGLCoordinateSystem } from "../constants.ts";
import { DEG2RAD, RAD2DEG } from "../math/mathutils.ts";
import { Matrix4 } from "../math/matrix4.ts";
import { Quaternion } from "../math/quaternion.ts";
import { Vector2 } from "../math/vector2.ts";
import { Vector3 } from "../math/vector3.ts";
import { Object3D } from "./object3d.ts";

const position = new Vector3();
const quaternion = new Quaternion();
const scale = new Vector3();
const lower = new Vector2();
const upper = new Vector2();

/** Leaves the scale out: a camera inside something enlarged does not see the world any smaller. */
function invertPlace({ matrixWorld, matrixWorldInverse }: Camera): void {
  matrixWorld.decompose(position, quaternion, scale);
  if (scale.x === 1 && scale.y === 1 && scale.z === 1) matrixWorldInverse.copy(matrixWorld).invert();
  else matrixWorldInverse.compose(position, quaternion, scale.set(1, 1, 1)).invert();
}

/** Looks along its −z, with +y up and +x to the right. This one has no projection: fill it yourself, or take one of the two below. */
export class Camera extends Object3D {
  readonly isCamera = true;
  override readonly type: string = "Camera";
  /** Changes a place in the world into one as seen from the camera. It is made together with `matrixWorld`. */
  matrixWorldInverse = new Matrix4();
  /** Changes that into a place in the picture, from −1 to 1 in every direction. */
  projectionMatrix = new Matrix4();
  projectionMatrixInverse = new Matrix4();
  /** The depth runs from −1 for the nearest to 1 for the farthest, and never the other way round. */
  readonly coordinateSystem: CoordinateSystem = WebGLCoordinateSystem;
  readonly reversedDepth: boolean = false;

  /** Its layers say what it sees, not whether it is seen. */
  override _relayered(): void {}

  /** Where it looks: the other way than for everything else. */
  override getWorldDirection(target: Vector3): Vector3 {
    return super.getWorldDirection(target).negate();
  }

  override updateMatrixWorld(force?: boolean): void {
    super.updateMatrixWorld(force);
    invertPlace(this);
  }
  override updateWorldMatrix(updateParents?: boolean, updateChildren?: boolean, force?: boolean): boolean {
    const moved = super.updateWorldMatrix(updateParents, updateChildren, force);
    invertPlace(this);
    return moved;
  }

  override clone(): this {
    return super.clone(true);
  }
  override copy(source: Camera, recursive?: boolean): this {
    super.copy(source, recursive);
    this.matrixWorldInverse.copy(source.matrixWorldInverse);
    this.projectionMatrix.copy(source.projectionMatrix);
    this.projectionMatrixInverse.copy(source.projectionMatrixInverse);
    return this;
  }
}

/** Which part of a larger picture a camera shows, measured from the upper left corner of that picture. */
export interface ViewOffset {
  enabled: boolean;
  fullWidth: number;
  fullHeight: number;
  offsetX: number;
  offsetY: number;
  width: number;
  height: number;
}

/** What the two kinds of camera have in common. After changing one of the numbers, call `updateProjectionMatrix`. */
abstract class Lens extends Camera {
  zoom = 1;
  /** Only what lies between these two distances is drawn. The closer they are to each other, the finer the depth. */
  near: number;
  far: number;
  /** Set by `setViewOffset`. */
  view: ViewOffset | null = null;

  constructor(near: number, far: number) {
    super();
    this.near = near;
    this.far = far;
  }

  abstract updateProjectionMatrix(): void;

  /** Shows only a part of a larger picture: one tile of a poster, or one of several screens side by side. */
  setViewOffset(fullWidth: number, fullHeight: number, x: number, y: number, width: number, height: number): void {
    this.view = { enabled: true, fullWidth, fullHeight, offsetX: x, offsetY: y, width, height };
    this.updateProjectionMatrix();
  }
  clearViewOffset(): void {
    if (this.view) this.view.enabled = false;
    this.updateProjectionMatrix();
  }

  override copy(source: Lens, recursive?: boolean): this {
    super.copy(source, recursive);
    this.zoom = source.zoom;
    this.near = source.near;
    this.far = source.far;
    this.view = source.view && { ...source.view };
    return this;
  }
}

/** Sees the way an eye does: what is farther away looks smaller. */
export class PerspectiveCamera extends Lens {
  readonly isPerspectiveCamera = true;
  override readonly type: string = "PerspectiveCamera";
  /** The angle from the lower to the upper edge of the picture, in degrees. */
  fov: number;
  /** The width of the picture divided by its height. */
  aspect: number;
  /** The longer side of the film in millimetres. A focal length means nothing without it. */
  filmGauge = 35;
  /** How far the film is moved to the right, in the same unit. The picture then shows more of that side and less of the other. */
  filmOffset = 0;
  /** How far away is what one wants to see sharply. The picture is the same with any number: it is for effects that ask for it. */
  focus = 10;

  constructor(fov = 50, aspect = 1, near = 0.1, far = 2000) {
    super(near, far);
    this.fov = fov;
    this.aspect = aspect;
    this.updateProjectionMatrix();
  }

  /** The angle that is seen, in degrees, with `zoom` taken into account. */
  getEffectiveFOV(): number {
    return RAD2DEG * 2 * Math.atan(Math.tan(DEG2RAD * 0.5 * this.fov) / this.zoom);
  }
  /** How much of the film is used. A picture that is higher than wide leaves some of its width free. */
  getFilmWidth(): number {
    return this.filmGauge * Math.min(this.aspect, 1);
  }
  getFilmHeight(): number {
    return this.filmGauge / Math.max(this.aspect, 1);
  }
  /** Sets `fov` in the words of a photographer: 24 is wide, 50 is about what an eye sees, 135 brings a face close. */
  setFocalLength(focalLength: number): void {
    this.fov = RAD2DEG * 2 * Math.atan((0.5 * this.getFilmHeight()) / focalLength);
    this.updateProjectionMatrix();
  }
  getFocalLength(): number {
    return (0.5 * this.getFilmHeight()) / Math.tan(DEG2RAD * 0.5 * this.fov);
  }

  /** What is in the picture at a distance: its lower left and its upper right corner, as seen from the camera. */
  getViewBounds(distance: number, minTarget: Vector2, maxTarget: Vector2): void {
    corner(this, -1, distance, minTarget);
    corner(this, 1, distance, maxTarget);
  }
  /** How wide and how high something at a distance has to be to fill the picture. */
  getViewSize(distance: number, target: Vector2): Vector2 {
    this.getViewBounds(distance, lower, upper);
    return target.subVectors(upper, lower);
  }

  override setViewOffset(fullWidth: number, fullHeight: number, x: number, y: number, width: number, height: number): void {
    this.aspect = fullWidth / fullHeight;
    super.setViewOffset(fullWidth, fullHeight, x, y, width, height);
  }

  updateProjectionMatrix(): void {
    const { near, view } = this;
    let top = (near * Math.tan(DEG2RAD * 0.5 * this.fov)) / this.zoom;
    let height = 2 * top;
    let width = this.aspect * height;
    let left = -0.5 * width;
    if (view?.enabled) {
      left += (view.offsetX * width) / view.fullWidth;
      top -= (view.offsetY * height) / view.fullHeight;
      width *= view.width / view.fullWidth;
      height *= view.height / view.fullHeight;
    }
    if (this.filmOffset !== 0) left += (near * this.filmOffset) / this.getFilmWidth();
    this.projectionMatrix.makePerspective(left, left + width, top, top - height, near, this.far);
    this.projectionMatrixInverse.copy(this.projectionMatrix).invert();
  }

  override copy(source: PerspectiveCamera, recursive?: boolean): this {
    super.copy(source, recursive);
    this.fov = source.fov;
    this.aspect = source.aspect;
    this.filmGauge = source.filmGauge;
    this.filmOffset = source.filmOffset;
    this.focus = source.focus;
    return this;
  }
}

/** Where a corner of the picture lies at a distance: −1 is the lower left one, 1 the upper right one. */
function corner({ projectionMatrixInverse }: Camera, side: number, distance: number, target: Vector2): void {
  position.set(side, side, 0.5).applyMatrix4(projectionMatrixInverse);
  target.set(position.x, position.y).multiplyScalar(-distance / position.z);
}

/** Sees everything in its true size, however far away it is: for plans, for the shadows of the sun, and for drawing something flat. */
export class OrthographicCamera extends Lens {
  readonly isOrthographicCamera = true;
  override readonly type: string = "OrthographicCamera";
  left: number;
  right: number;
  top: number;
  bottom: number;

  constructor(left = -1, right = 1, top = 1, bottom = -1, near = 0.1, far = 2000) {
    super(near, far);
    this.left = left;
    this.right = right;
    this.top = top;
    this.bottom = bottom;
    this.updateProjectionMatrix();
  }

  updateProjectionMatrix(): void {
    const { view, zoom } = this;
    const dx = (this.right - this.left) / (2 * zoom);
    const dy = (this.top - this.bottom) / (2 * zoom);
    const cx = (this.right + this.left) / 2;
    const cy = (this.top + this.bottom) / 2;
    let left = cx - dx;
    let right = cx + dx;
    let top = cy + dy;
    let bottom = cy - dy;
    if (view?.enabled) {
      const w = (this.right - this.left) / view.fullWidth / zoom;
      const h = (this.top - this.bottom) / view.fullHeight / zoom;
      left += w * view.offsetX;
      right = left + w * view.width;
      top -= h * view.offsetY;
      bottom = top - h * view.height;
    }
    this.projectionMatrix.makeOrthographic(left, right, top, bottom, this.near, this.far);
    this.projectionMatrixInverse.copy(this.projectionMatrix).invert();
  }

  override copy(source: OrthographicCamera, recursive?: boolean): this {
    super.copy(source, recursive);
    this.left = source.left;
    this.right = source.right;
    this.top = source.top;
    this.bottom = source.bottom;
    return this;
  }
}

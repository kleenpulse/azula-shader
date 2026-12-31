import { clamp, DEG2RAD } from "../math/mathutils.ts";
import { Plane } from "../math/plane.ts";
import { Quaternion } from "../math/quaternion.ts";
import { Ray } from "../math/ray.ts";
import { Vector2 } from "../math/vector2.ts";
import { Vector3 } from "../math/vector3.ts";
import type { OrthographicCamera, PerspectiveCamera } from "../objects/camera.ts";
import { Controls } from "./controls.ts";

/** What `state` is as long as nobody is moving the camera. */
export const NONE = -1;
/** Once round, in radians. */
export const ROUND = 2 * Math.PI;

const Y = new Vector3(0, 1, 0);
/** Straight above the target and straight below it, there is no telling which way is right. The camera stays so far away from there. */
const POLE = 1e-6;
/** Less than this nobody sees: the square of a distance, or of an angle. */
const STILL = 1e-6;
/** A camera that looks down by less than 20 degrees has the ground in the middle of its picture too far away. */
const STEEP = Math.sin(20 * DEG2RAD);
const CHANGE = { type: "change" };

// Scratch space.
const way = new Vector3();
const seen = new Vector3();
/** From the camera towards what is under the mouse. */
const pointer = new Vector3();
const upright = new Quaternion();
const ray = new Ray();
const ground = new Plane();

/** Whether two distances are more than rounding apart. A camera at its limit is always a little beyond it. */
const differ = (a: number, b: number) => Math.abs(a - b) > 1e-9 * b;

/** The same angle, not more than half a turn away from 0. */
const fold = (angle: number) => (angle < -Math.PI ? angle + ROUND : angle > Math.PI ? angle - ROUND : angle);

/** Goes on from an angle, but not past two others. What lies between them may be the part in which angles begin again at −π. */
function between(angle: number, step: number, min: number, max: number): number {
  if (!Number.isFinite(min) || !Number.isFinite(max)) return angle + step;
  const low = fold(min);
  const high = fold(max);
  if (low <= high) return clamp(angle + step, low, high);
  const start = angle < (low + high) / 2 ? angle + ROUND : angle;
  return fold(clamp(start + step, low, high + ROUND));
}

/** Leads a camera round a point: where it may go, and how it gets there. It knows nothing of mice, fingers and keys. */
export abstract class Orbiter extends Controls {
  declare object: PerspectiveCamera | OrthographicCamera;

  /** What the camera looks at and goes round. */
  target = new Vector3();
  /** How close the camera may come to it, and how far away it may go. */
  minDistance = 0;
  maxDistance = Infinity;
  /** An `OrthographicCamera` does not come closer. It enlarges, and these are the limits for that. */
  minZoom = 0;
  maxZoom = Infinity;
  /** How high and how low the camera may go, in radians: 0 is straight above the target, π straight below. */
  minPolarAngle = 0;
  maxPolarAngle = Math.PI;
  /** How far it may go to the sides, in radians from +z towards +x. Only counts when both are set, less than a whole turn apart. */
  minAzimuthAngle = -Infinity;
  maxAzimuthAngle = Infinity;
  /** The target itself stays within such distances from here. */
  cursor = new Vector3();
  minTargetRadius = 0;
  maxTargetRadius = Infinity;

  /** Lets every movement run out softly. */
  enableDamping = false;
  /** How much of what is left of a movement is done with every `update`. */
  dampingFactor = 0.05;
  /** Goes round by itself as long as nobody else moves the camera. */
  autoRotate = false;
  /** With 2, once round takes 30 seconds. */
  autoRotateSpeed = 2;
  /** Whether the camera moves up and down in the picture when it is panned. If not, it stays at its height, as over a map. */
  screenSpacePanning = true;
  /** Zooms towards what is under the mouse or between the fingers. The target goes along to the middle of the picture. */
  zoomToCursor = false;

  /** What `saveState` has noted down. */
  target0 = new Vector3();
  position0 = new Vector3();
  zoom0 = 1;

  /** On which side of the target the camera is, as of the last `update`. */
  private azimuth = 0;
  private polar = 0;
  /** What the next `update` has to do: go round by two angles, move everything, and multiply the distance. */
  private readonly spin = new Vector2();
  private readonly drift = new Vector3();
  protected scale = 1;
  /** Where in the picture a zoom goes, from −1 to 1, and whether the next one goes there. */
  protected readonly spot = new Vector2();
  protected aimed = false;

  /** Where everything was when a change was last told. */
  private readonly lastPosition = new Vector3();
  private readonly lastTurn = new Quaternion();
  private readonly lastTarget = new Vector3();

  constructor(object: PerspectiveCamera | OrthographicCamera) {
    super(object);
    this.saveState();
  }

  /** The height of the camera as an angle: 0 is straight above the target. */
  getPolarAngle(): number {
    return this.polar;
  }
  /** On which side of the target it is: 0 is towards +z, and π / 2 towards +x. */
  getAzimuthalAngle(): number {
    return this.azimuth;
  }
  getDistance(): number {
    return this.object.position.distanceTo(this.target);
  }

  /** Notes down where camera and target are, for `reset`. */
  saveState(): void {
    this.target0.copy(this.target);
    this.position0.copy(this.object.position);
    this.zoom0 = this.object.zoom;
  }
  /** Goes back to where they were then, or at the beginning. */
  reset(): void {
    const { object } = this;
    this.target.copy(this.target0);
    object.position.copy(this.position0);
    object.zoom = this.zoom0;
    object.updateProjectionMatrix();
    this.spin.set(0, 0);
    this.drift.set(0, 0, 0);
    // Another zoom makes another picture, even if the camera stays where it is.
    if (!this.update()) this.dispatchEvent(CHANGE);
    this.state = NONE;
  }

  /**
   * Moves camera and target together, so that what is seen goes so many pixels to the right and down. It takes an element for that:
   * without one, nobody knows how far a pixel is.
   */
  pan(deltaX: number, deltaY: number): void {
    this.shift(deltaX, deltaY);
    this.update();
  }
  /** Goes to so many times the distance. With 0.5, `dollyIn` goes twice as close, and `dollyOut` twice as far away. */
  dollyIn(dollyScale: number): void {
    this.scale *= dollyScale;
    this.update();
  }
  dollyOut(dollyScale: number): void {
    this.dollyIn(1 / dollyScale);
  }
  /** Goes round by an angle in radians: to the left, or up. */
  rotateLeft(angle: number): void {
    this.turn(angle, 0);
    this.update();
  }
  rotateUp(angle: number): void {
    this.turn(0, angle);
    this.update();
  }

  /** These two take effect with the next `update`. */
  protected turn(left: number, up: number): void {
    this.spin.x -= left;
    this.spin.y -= up;
  }
  protected shift(x: number, y: number): void {
    const { object, domElement, drift } = this;
    if (!domElement?.clientWidth || !domElement.clientHeight) return;
    let wide: number;
    let high: number;
    if ("isPerspectiveCamera" in object) wide = high = (2 * this.getDistance() * Math.tan((object.fov / 2) * DEG2RAD)) / domElement.clientHeight;
    else {
      wide = (object.right - object.left) / object.zoom / domElement.clientWidth;
      high = (object.top - object.bottom) / object.zoom / domElement.clientHeight;
    }
    way.set(1, 0, 0).applyQuaternion(object.quaternion);
    drift.addScaledVector(way, -x * wide);
    if (this.screenSpacePanning) way.set(0, 1, 0).applyQuaternion(object.quaternion);
    else way.crossVectors(object.up, way);
    drift.addScaledVector(way, y * high);
  }

  /**
   * Puts the camera where it belongs, and says whether that is somewhere else than before. Call it after you have moved the camera or the
   * target yourself. With `enableDamping` or `autoRotate`, call it for every picture. `deltaTime` is the time since the last one in
   * seconds: with it, `autoRotate` is as fast on every screen, and without it, a picture counts as a sixtieth of a second.
   */
  override update(deltaTime?: number | null): boolean {
    const { object, target, cursor, spin, drift, scale } = this;
    const { position } = object;
    const flat = "isOrthographicCamera" in object;
    const aimed = this.aimed && this.zoomToCursor;
    const share = this.enableDamping ? this.dampingFactor : 1;
    if (aimed && !flat) pointer.copy(this.look(1)).sub(position).normalize();

    // The camera as seen from the target, turned so that up is along y.
    upright.setFromUnitVectors(object.up, Y);
    way.copy(position).sub(target).applyQuaternion(upright);
    const away = way.length();
    if (this.autoRotate && this.state === NONE) spin.x -= (ROUND / 60) * this.autoRotateSpeed * (deltaTime ?? 1 / 60);
    const azimuth = between(Math.atan2(way.x, way.z), spin.x * share, this.minAzimuthAngle, this.maxAzimuthAngle);
    const height = (away && Math.acos(clamp(way.y / away, -1, 1))) + spin.y * share;
    const polar = clamp(clamp(height, this.minPolarAngle, this.maxPolarAngle), POLE, Math.PI - POLE);
    this.azimuth = azimuth;
    this.polar = polar;

    target.addScaledVector(drift, share);
    const apart = target.distanceTo(cursor);
    const allowed = clamp(apart, this.minTargetRadius, this.maxTargetRadius);
    if (allowed !== apart) target.sub(cursor).setLength(allowed).add(cursor);
    spin.multiplyScalar(1 - share);
    drift.multiplyScalar(1 - share);

    const straight = !flat && !aimed;
    let distance = this.limit(straight ? away * scale : away);
    let zoomed = straight && differ(distance, away);
    way.set(Math.sin(polar) * Math.sin(azimuth), Math.cos(polar), Math.sin(polar) * Math.cos(azimuth)).applyQuaternion(upright.invert());
    position.copy(target).addScaledVector(way, distance);
    object.lookAt(target);

    if (flat) {
      const zoom = clamp(object.zoom / scale, this.minZoom, this.maxZoom);
      zoomed = zoom !== object.zoom;
      if (aimed) way.copy(this.look(0));
      object.zoom = zoom;
      if (zoomed) object.updateProjectionMatrix();
      // What was under the mouse is somewhere else now, and the camera goes after it.
      if (aimed) position.add(way.sub(this.look(0)));
    } else if (aimed) {
      const closer = this.limit(distance * scale);
      zoomed = differ(closer, distance);
      position.addScaledVector(pointer, distance - closer);
      distance = closer;
    }
    if (aimed) this.follow(distance);
    this.scale = 1;
    this.aimed = false;

    const { lastPosition, lastTurn, lastTarget } = this;
    const moved =
      zoomed ||
      lastPosition.distanceToSquared(position) > STILL ||
      lastTarget.distanceToSquared(target) > STILL ||
      // The square of a small angle.
      8 * (1 - lastTurn.dot(object.quaternion)) > STILL;
    if (!moved) return false;
    lastPosition.copy(position);
    lastTurn.copy(object.quaternion);
    lastTarget.copy(target);
    this.dispatchEvent(CHANGE);
    return true;
  }

  private limit(distance: number): number {
    return clamp(distance, this.minDistance, this.maxDistance);
  }
  /** The place in the world that is seen at `spot`, close by or far away: `depth` runs from −1 to 1. */
  private look(depth: number): Vector3 {
    this.object.updateWorldMatrix(true, false);
    return seen.set(this.spot.x, this.spot.y, depth).unproject(this.object);
  }
  /** After a zoom past the target, brings the target back into the middle of the picture. */
  private follow(distance: number): void {
    const { object, target } = this;
    const { position, up } = object;
    way.set(0, 0, -1).applyQuaternion(object.quaternion);
    if (this.screenSpacePanning) target.copy(position).addScaledVector(way, distance);
    // Along the ground, the middle of the picture may be as far away as the horizon.
    else if (Math.abs(up.dot(way)) < STEEP) object.lookAt(target);
    else ray.set(position, way).intersectPlane(ground.setFromNormalAndCoplanarPoint(up, target), target);
  }
}

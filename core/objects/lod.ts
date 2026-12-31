import { Vector3 } from "../math/vector3.ts";
import type { PerspectiveCamera } from "./camera.ts";
import { Object3D } from "./object3d.ts";
import { positionOf } from "./place.ts";
import type { Intersection, Raycaster } from "./raycaster.ts";

/** One way in which something is shown: from this distance on, until the next one begins. */
export interface Level {
  object: Object3D;
  distance: number;
  /** A share of the distance. Once it is shown, the camera has to come nearer by so much before it is left again, so that nothing flickers at the border. */
  hysteresis: number;
}

const eye = new Vector3();
const here = new Vector3();

/**
 * Something that looks different from afar: a tree with all its leaves near by, and one of a few triangles in the distance. The renderer
 * looks before every picture how far away the camera is, and shows one of the levels.
 */
export class LOD extends Object3D {
  readonly isLOD = true;
  override readonly type: string = "LOD";
  /** The nearest first. */
  readonly levels: Level[] = [];
  /** If not, call `update` yourself. */
  autoUpdate = true;
  /** Shows two levels at once where one goes over into the next, for a shader that mixes them: `hysteresis` says how long before the border that begins. */
  transition = false;
  private _level = 0;
  private _progress = 0;

  /** Shows `object` from this distance on. */
  addLevel(object: Object3D, distance = 0, hysteresis = 0): this {
    distance = Math.abs(distance);
    const { levels } = this;
    const after = levels.findIndex((level) => distance < level.distance);
    levels.splice(after < 0 ? levels.length : after, 0, { object, distance, hysteresis });
    this.add(object);
    return this;
  }
  /** Says whether there was one at exactly this distance. */
  removeLevel(distance: number): boolean {
    const at = this.levels.findIndex((level) => level.distance === distance);
    if (at < 0) return false;
    this.remove(this.levels.splice(at, 1)[0]!.object);
    // Nobody chooses any more when only one is left, and that one may have been hidden last.
    if (this.levels.length === 1) this.levels[0]!.object.visible = true;
    return true;
  }

  /** The number of the level that was shown last. */
  getCurrentLevel(): number {
    return this._level;
  }
  /** How far it has gone over into the next one, from 0 to 1. */
  getTransitionProgress(): number {
    return this._progress;
  }

  /** What is shown at some distance. */
  getObjectForDistance(distance: number): Object3D | null {
    return this.levels[this.levelAt(distance)]?.object ?? null;
  }
  private levelAt(distance: number): number {
    const { levels, transition } = this;
    let i = 1;
    for (; i < levels.length; i++) {
      const { distance: border, hysteresis, object } = levels[i]!;
      // Not the other way round, because a camera that is nowhere sees the first one.
      if (!(distance >= (object.visible && !transition ? border - border * hysteresis : border))) break;
    }
    return i - 1;
  }

  /** Shows the right one for this camera. */
  update(camera: Object3D & { zoom?: number }): void {
    const { levels } = this;
    if (levels.length < 2) return;
    const distance = eye.setFromMatrixPosition(camera.matrixWorld).distanceTo(positionOf(this, here)) / (camera as PerspectiveCamera).zoom;
    const now = this.levelAt(distance);
    this._level = now;
    this._progress = 0;
    const next = levels[now + 1];
    if (this.transition && next && next.hysteresis > 0) {
      const start = next.distance * (1 - Math.min(next.hysteresis, 1));
      if (distance > start) this._progress = (distance - start) / (next.distance - start);
    }
    // Whoever stays as they are hears nothing of this.
    for (let i = 0; i < levels.length; i++) levels[i]!.object.visible = i === now || (i === now + 1 && this._progress > 0);
  }

  /** Whether a ray that begins there would meet this child: one level, and whatever is in it that is no level. */
  _shows(child: Object3D, from: Vector3): boolean {
    return child === this.getObjectForDistance(from.distanceTo(positionOf(this, here))) || !this.levels.some(({ object }) => object === child);
  }
  /** Asks what is to be seen from where the ray begins. */
  override raycast(raycaster: Raycaster, hits: Intersection[]): void {
    this.getObjectForDistance(raycaster.ray.origin.distanceTo(positionOf(this, here)))?.raycast(raycaster, hits);
  }

  override copy(source: LOD): this {
    super.copy(source, false);
    for (const child of source.children) if (!source.levels.some(({ object }) => object === child)) this.add(child.clone());
    for (const { object, distance, hysteresis } of source.levels) this.addLevel(object.clone(), distance, hysteresis);
    this.autoUpdate = source.autoUpdate;
    this.transition = source.transition;
    return this;
  }
}

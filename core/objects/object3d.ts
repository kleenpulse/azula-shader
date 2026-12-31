import type { AnimationClip } from "../animation/clip.ts";
import type { BufferGeometry, GeometryGroup } from "../geometry/geometry.ts";
import type { WebGLRenderer } from "../gl/renderer.ts";
import type { Material } from "../materials/material.ts";
import type { Euler } from "../math/euler.ts";
import type { Frustum } from "../math/frustum.ts";
import { generateUUID } from "../math/mathutils.ts";
import { Matrix4 } from "../math/matrix4.ts";
import { Quaternion } from "../math/quaternion.ts";
import { Vector3 } from "../math/vector3.ts";
import { NAME } from "../name.ts";
import type { Meta } from "../stock.ts";
import type { Camera } from "./camera.ts";
import { hookUp } from "./hooks.ts";
import { writeObject, type ObjectJSON } from "./json.ts";
import { place, worldOf } from "./place.ts";
import { Placed } from "./placed.ts";
import { places, STALE } from "./places.ts";
import type { Intersection, Raycaster } from "./raycaster.ts";
import type { Scene } from "./scene.ts";
import { sweep, type LATER, type Walk } from "./walk.ts";

export { isCalled } from "./hooks.ts";

const X = new Vector3(1, 0, 0);
const Y = new Vector3(0, 1, 0);
const Z = new Vector3(0, 0, 1);

// Scratch space, so that moving things about leaves no garbage behind.
const way = new Vector3();
const from = new Vector3();
const to = new Vector3();
const size = new Vector3();
const turn = new Quaternion();
const m = new Matrix4();

let count = 0;

/**
 * Anything that has a place in a scene: where it is, how it is turned and how big it is, all as seen from its parent.
 * On its own it draws nothing. It carries other things, or helps to work out where something would be.
 */
export class Object3D extends Placed {
  /** Which way is up for whatever is made from now on. */
  static DEFAULT_UP = new Vector3(0, 1, 0);
  /** Whether they work out their matrices by themselves. */
  static DEFAULT_MATRIX_AUTO_UPDATE = true;
  static DEFAULT_MATRIX_WORLD_AUTO_UPDATE = true;

  readonly isObject3D = true;
  readonly id = count++;
  readonly type: string = "Object3D";
  name = "";
  parent: Object3D | null = null;
  children: Object3D[] = [];
  /** How many there should be, so that a list which somebody has changed by hand is noticed. */
  _brood = 0;
  /** The way through all that is in it, once it has moved more than once. */
  _walk: Walk | typeof LATER | null = null;
  /** Which way is up for `lookAt`. */
  up = Object3D.DEFAULT_UP.clone();

  /** Whatever you want to remember about it. A copy gets what survives as JSON. */
  userData: Record<string, unknown> = {};
  private _uuid: string | undefined = undefined;
  private _clips: AnimationClip[] | null = null;
  _hooks: { onBeforeRender?: Object3D["onBeforeRender"]; onAfterRender?: Object3D["onAfterRender"] } | null = null;
  /** Your word that nothing about it will change. It is only kept: what stands still costs nothing here anyway. */
  declare static: boolean;
  /** Only kept as well: the shadows of a lamp are drawn with `customDepthMaterial` too. */
  declare customDistanceMaterial: Material | undefined;

  constructor() {
    super();
    if (!Object3D.DEFAULT_MATRIX_AUTO_UPDATE) this.matrixAutoUpdate = false;
    if (!Object3D.DEFAULT_MATRIX_WORLD_AUTO_UPDATE) this.matrixWorldAutoUpdate = false;
  }

  /** A name that nothing else has, made when it is asked for the first time. */
  get uuid(): string {
    return (this._uuid ??= generateUUID());
  }
  set uuid(uuid: string) {
    this._uuid = uuid;
  }
  /** Clips that belong to it. An `AnimationMixer` finds them there by their names. */
  get animations(): AnimationClip[] {
    return (this._clips ??= []);
  }
  set animations(clips: AnimationClip[]) {
    this._clips = clips;
  }

  /**
   * Called right before it is drawn, once for each of its materials. `group` is the part of the geometry, if it has parts. Something
   * that wants to be called is drawn by itself, and not together with others of its kind.
   */
  onBeforeRender(renderer: WebGLRenderer, scene: Scene, camera: Camera, geometry: BufferGeometry, material: Material, group: GeometryGroup | null): void;
  onBeforeRender(): void {}
  onAfterRender(renderer: WebGLRenderer, scene: Scene, camera: Camera, geometry: BufferGeometry, material: Material, group: GeometryGroup | null): void;
  onAfterRender(): void {}

  /** Moves, turns and scales it further, as seen from its parent. */
  applyMatrix4(matrix: Matrix4): void {
    if (this.matrixAutoUpdate) this.updateMatrix();
    this.matrix.premultiply(matrix);
    this.matrix.decompose(this.position, this.quaternion, this.scale);
    if (this.pivot !== null) this.position.copy(this.pivot).applyMatrix4(this.matrix).sub(this.pivot);
  }
  applyQuaternion(q: Quaternion): this {
    this.quaternion.premultiply(q);
    return this;
  }

  /** An axis is always one unit long, here and in all that follows. */
  setRotationFromAxisAngle(axis: Vector3, angle: number): void {
    this.quaternion.setFromAxisAngle(axis, angle);
  }
  setRotationFromEuler(euler: Euler): void {
    this.quaternion.setFromEuler(euler, true);
  }
  /** Only for a matrix that does not change the size of things. */
  setRotationFromMatrix(matrix: Matrix4): void {
    this.quaternion.setFromRotationMatrix(matrix);
  }
  setRotationFromQuaternion(q: Quaternion): void {
    this.quaternion.copy(q);
  }

  /** Turns it about one of its own axes. */
  rotateOnAxis(axis: Vector3, angle: number): this {
    this.quaternion.multiply(turn.setFromAxisAngle(axis, angle));
    return this;
  }
  /** Turns it about an axis of its parent, which is an axis of the world as long as no parent is turned. */
  rotateOnWorldAxis(axis: Vector3, angle: number): this {
    this.quaternion.premultiply(turn.setFromAxisAngle(axis, angle));
    return this;
  }
  rotateX(angle: number): this {
    return this.rotateOnAxis(X, angle);
  }
  rotateY(angle: number): this {
    return this.rotateOnAxis(Y, angle);
  }
  rotateZ(angle: number): this {
    return this.rotateOnAxis(Z, angle);
  }

  /** Moves it along one of its own axes. */
  translateOnAxis(axis: Vector3, distance: number): this {
    this.position.add(way.copy(axis).applyQuaternion(this.quaternion).multiplyScalar(distance));
    return this;
  }
  translateX(distance: number): this {
    return this.translateOnAxis(X, distance);
  }
  translateY(distance: number): this {
    return this.translateOnAxis(Y, distance);
  }
  translateZ(distance: number): this {
    return this.translateOnAxis(Z, distance);
  }

  /** Changes a place as seen from this object into the same place as seen from the world. */
  localToWorld(vector: Vector3): Vector3 {
    this.updateWorldMatrix(true, false);
    return vector.applyMatrix4(worldOf(this));
  }
  worldToLocal(vector: Vector3): Vector3 {
    this.updateWorldMatrix(true, false);
    return vector.applyMatrix4(m.copy(worldOf(this)).invert());
  }

  /** Turns it towards a place in the world. Comes out wrong below a parent that is stretched more one way than another. */
  lookAt(target: Vector3): void;
  lookAt(x: number, y: number, z: number): void;
  lookAt(x: Vector3 | number, y = 0, z = 0): void {
    if (typeof x === "number") to.set(x, y, z);
    else to.copy(x);
    this.updateWorldMatrix(true, false);
    from.setFromMatrixPosition(worldOf(this));
    // A camera and a light look along their −z, everything else along its +z.
    if ("isCamera" in this || "isLight" in this) m.lookAt(from, to, this.up);
    else m.lookAt(to, from, this.up);
    this.quaternion.setFromRotationMatrix(m);
    if (this.parent) {
      m.extractRotation(worldOf(this.parent));
      this.quaternion.premultiply(turn.setFromRotationMatrix(m).invert());
    }
  }

  /** What is added leaves the parent it had: a thing is only in one place at a time. */
  add(...objects: Object3D[]): this {
    for (const object of objects) {
      if (object === this) console.error(`${NAME}: something can't be added to itself.`, object);
      else if (!object?.isObject3D) console.error(`${NAME}: only an Object3D can be added to another.`, object);
      else {
        object.removeFromParent();
        object.parent = this;
        this.children.push(object);
        this._busy();
        object._busy();
        if (this._watch !== null) {
          if (this._brood++ === 0) this._watch.count(this);
          this._watch.welcome(object);
        } else this._brood++;
      }
    }
    return this;
  }
  /** Adds something without moving it in the world. The same holds for stretched parents as with `lookAt`. */
  attach(object: Object3D): this {
    this.updateWorldMatrix(true, false);
    m.copy(worldOf(this)).invert();
    if (object.parent) {
      object.parent.updateWorldMatrix(true, false);
      m.multiply(worldOf(object.parent));
    }
    object.applyMatrix4(m);
    this.add(object);
    object.updateWorldMatrix(false, true);
    return this;
  }
  remove(...objects: Object3D[]): this {
    for (const object of objects) {
      const index = this.children.indexOf(object);
      if (index < 0) continue;
      this.children.splice(index, 1);
      this._brood--;
      object.parent = null;
      object._busy();
      this._watch?.dismiss(object);
    }
    return this;
  }
  removeFromParent(): this {
    this.parent?.remove(this);
    return this;
  }
  /** Removes everything that is in it. */
  clear(): this {
    for (const child of this.children) {
      child.parent = null;
      child._busy();
      this._watch?.dismiss(child);
    }
    this.children.length = this._brood = 0;
    return this;
  }

  /** The first of this name: the object itself, or something in it. */
  getObjectByName(name: string): Object3D | undefined {
    return this.getObjectByProperty("name", name);
  }
  getObjectById(id: number): Object3D | undefined {
    return this.getObjectByProperty("id", id);
  }
  getObjectByProperty(name: string, value: unknown): Object3D | undefined {
    if (this[name as keyof this] === value) return this;
    for (const child of this.children) {
      const found = child.getObjectByProperty(name, value);
      if (found) return found;
    }
    return undefined;
  }
  /** All of them, parents before children. They are added to `result`. */
  getObjectsByProperty(name: string, value: unknown, result: Object3D[] = []): Object3D[] {
    this.traverse((object) => void (object[name as keyof Object3D] === value && result.push(object)));
    return result;
  }

  getWorldPosition(target: Vector3): Vector3 {
    this.updateWorldMatrix(true, false);
    return target.setFromMatrixPosition(worldOf(this));
  }
  getWorldQuaternion(target: Quaternion): Quaternion {
    this.updateWorldMatrix(true, false);
    worldOf(this).decompose(from, target, size);
    return target;
  }
  getWorldScale(target: Vector3): Vector3 {
    this.updateWorldMatrix(true, false);
    worldOf(this).decompose(from, turn, target);
    return target;
  }
  /** Where its +z points. */
  getWorldDirection(target: Vector3): Vector3 {
    this.updateWorldMatrix(true, false);
    return target.setFromMatrixColumn(worldOf(this), 2).normalize();
  }

  /** Whether any of it may be in sight. The renderer asks this of everything that is `frustumCulled`. */
  intersectsFrustum(_frustum: Frustum): boolean {
    return true;
  }

  /** Adds to `hits` where a ray meets the object itself. Something that is not drawn is never met. */
  raycast(_raycaster: Raycaster, _hits: Intersection[]): void {}

  /** Calls back for the object and everything in it, parents before children. */
  traverse(callback: (object: Object3D) => void): void {
    callback(this);
    const { children } = this;
    for (let i = 0, l = children.length; i < l; i++) children[i]!.traverse(callback);
  }
  /** The same without what is hidden, and without all that is in it. */
  traverseVisible(callback: (object: Object3D) => void): void {
    if (!this.visible) return;
    callback(this);
    const { children } = this;
    for (let i = 0, l = children.length; i < l; i++) children[i]!.traverseVisible(callback);
  }
  /** Calls back for its parent, the parent of that, and so on. */
  traverseAncestors(callback: (object: Object3D) => void): void {
    if (!this.parent) return;
    callback(this.parent);
    this.parent.traverseAncestors(callback);
  }

  /** Makes `matrix` from position, rotation and scale. */
  updateMatrix(): void {
    const { matrix, pivot } = this;
    matrix.compose(this.position, this.quaternion, this.scale);
    if (pivot !== null) {
      const { elements: e } = matrix;
      for (let i = 0; i < 3; i++) e[12 + i]! += pivot.getComponent(i) - e[i]! * pivot.x - e[4 + i]! * pivot.y - e[8 + i]! * pivot.z;
    }
    this.matrixWorldNeedsUpdate = true;
    places.flags[this._line]! &= ~STALE;
  }
  /** Makes the matrices of the object and of everything in it. The renderer does so for the whole scene before every picture. */
  updateMatrixWorld(force = false): void {
    sweep(this, place(this, force));
  }
  /** Whether nobody has a hand in its matrices, so that it can do without. */
  _isSimple(): boolean {
    return this._matrix === null && this._matrixWorld === null && this.pivot === null && this.updateMatrix === updateMatrix && !this._isRestless();
  }
  /** Whether nobody can know when its place changes: then it has to be asked every time. */
  _isRestless(): boolean {
    return this.updateMatrixWorld !== updateMatrixWorld || !this.matrixAutoUpdate || !this.matrixWorldAutoUpdate || this.pivot !== null;
  }
  /** The same for the object alone, and for its parents or its children if asked. Says whether `matrixWorld` was made again. */
  updateWorldMatrix(updateParents = false, updateChildren = false, force = false): boolean {
    const parentMoved = updateParents && this.parent !== null && this.parent.updateWorldMatrix(true, false);
    const moved = place(this, force || parentMoved);
    if (updateChildren) {
      const { children } = this;
      for (let i = 0, l = children.length; i < l; i++) children[i]!.updateWorldMatrix(false, true, moved);
    }
    return moved;
  }

  /** Another one just like it, with copies of all that is in it. Geometries and materials are shared, not copied. */
  clone(recursive?: boolean): this {
    return new (this.constructor as new () => this)().copy(this, recursive);
  }
  /** Takes over the settings of another object, and adds copies of its children unless `recursive` is false. */
  copy(source: Object3D, recursive = true): this {
    this.name = source.name;
    this.up.copy(source.up);
    this.position.copy(source.position);
    this.pivot = source.pivot && source.pivot.clone();
    this.rotation.order = source.rotation.order;
    this.quaternion.copy(source.quaternion);
    this.scale.copy(source.scale);
    if (source._matrix !== null) this.matrix.copy(source._matrix);
    if (source._matrixWorld !== null) this.matrixWorld.copy(source._matrixWorld);
    else if (source._line >= 0 && !source._drawn && !this._drawn) places.inherit(places.of(this), source._line);
    this.matrixAutoUpdate = source.matrixAutoUpdate;
    this.matrixWorldAutoUpdate = source.matrixWorldAutoUpdate;
    this.matrixWorldNeedsUpdate = source.matrixWorldNeedsUpdate;
    this.layers.mask = source.layers.mask;
    this.visible = source.visible;
    this.castShadow = source.castShadow;
    this.receiveShadow = source.receiveShadow;
    this.frustumCulled = source.frustumCulled;
    this.renderOrder = source.renderOrder;
    if (source.static !== this.static) this.static = source.static;
    if (source._clips !== null) this._clips = source._clips.slice();
    this.userData = JSON.parse(JSON.stringify(source.userData));
    if (recursive) for (const child of source.children) this.add(child.clone());
    return this;
  }

  /** All of it and what is in it as plain data, for `ObjectLoader` here or in three.js. */
  toJSON(meta?: Meta): ObjectJSON {
    return writeObject(this, meta);
  }

  /** Lets go of what the graphics card keeps for this object alone. Geometries, materials and textures have a `dispose` of their own. */
  dispose(): void {
    this.dispatchEvent({ type: "dispose" });
  }
}

const { updateMatrix, updateMatrixWorld } = Object3D.prototype;
hookUp(Object3D.prototype);

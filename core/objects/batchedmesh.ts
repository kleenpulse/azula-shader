import { brought } from "../brought.ts";
import type { BufferGeometry } from "../geometry/geometry.ts";
import type { Material } from "../materials/material.ts";
import { Box3 } from "../math/box3.ts";
import type { Color } from "../math/color.ts";
import { Matrix4 } from "../math/matrix4.ts";
import { Sphere } from "../math/sphere.ts";
import type { Vector4 } from "../math/vector4.ts";
import type { Plain, Stock } from "../stock.ts";
import { Hall, SEEN, THERE } from "./batchhall.ts";
import { writeBatch } from "./batchjson.ts";
import { Shapes, type BatchedGeometryRange } from "./batchshapes.ts";
import type { Camera } from "./camera.ts";
import type { Layers } from "./layers.ts";
import { Mesh } from "./mesh.ts";
import { Object3D } from "./object3d.ts";
import { derived } from "./place.ts";
import { places } from "./places.ts";
import type { Intersection, Raycaster } from "./raycaster.ts";
import { tints } from "./tints.ts";

export type { BatchedGeometryRange } from "./batchshapes.ts";

const box = new Box3();
const ball = new Sphere();
const place = new Matrix4();

/** One of the things in a batch, as the renderer wants to have it. All that is said about it comes from the batch. */
export class Member extends Mesh<BufferGeometry, Material> {
  constructor(
    geometry: BufferGeometry,
    private readonly batch: BatchedMesh,
  ) {
    super(geometry, batch.material);
  }

  override get material(): Material {
    return this.batch.material;
  }
  override get castShadow(): boolean {
    return this.batch.castShadow;
  }
  override get receiveShadow(): boolean {
    return this.batch.receiveShadow;
  }
  override get renderOrder(): number {
    return this.batch.renderOrder;
  }
  override get frustumCulled(): boolean {
    return this.batch.perObjectFrustumCulled;
  }
  override get layers(): Layers {
    return this.batch.layers;
  }
  override get customDepthMaterial(): Material | undefined {
    return this.batch.customDepthMaterial;
  }
  override get _tinted(): boolean {
    return this.batch._tinted;
  }
  /** The hall writes down where it is, and the list of places knows it from then on. */
  override get matrixWorld(): Matrix4 {
    return derived(this, new Matrix4());
  }
  override updateMatrixWorld(): void {}
  override updateWorldMatrix(): boolean {
    return false;
  }
  override _isRestless(): boolean {
    return false;
  }
  override raycast(): void {}
}

/** One thing to be drawn, as a function for `setCustomSort` gets it. */
export interface BatchedItem {
  start: number;
  count: number;
  z: number;
  index: number;
}

/**
 * Many things of one material and of several shapes. In other engines they have to be put into something like this to be drawn in one go.
 * Here single meshes are drawn that way by themselves, so there is no need for it. It is for programs that have one already.
 */
export class BatchedMesh extends Mesh<BufferGeometry, Material> {
  readonly isBatchedMesh = true;
  override readonly type: string = "BatchedMesh";
  /**
   * Only kept, as is the function of `setCustomSort`. What is solid is drawn in any order, and what one can see through from the back to
   * the front, together with everything else in the scene.
   */
  sortObjects = true;
  customSort: ((list: BatchedItem[], camera: Camera) => void) | null = null;
  /** Around all of them. They are made when somebody asks for them, and then kept: compute them again after moving things. */
  boundingBox: Box3 | null = null;
  boundingSphere: Sphere | null = null;

  _shapes: Shapes;
  readonly _hall = new Hall();
  /** The numbers of those that are gone, and how many there may be. */
  _free: number[] = [];
  _most: number;
  private culled = true;
  private coloured = false;

  /** So many things may be in it at most, and their shapes may have so many points and corners in all. Only `clone` leaves these out. */
  constructor(maxInstanceCount = 0, maxVertexCount = 0, maxIndexCount = maxVertexCount * 2, material?: Material) {
    super(undefined, material);
    this._most = maxInstanceCount;
    this._shapes = new Shapes(maxVertexCount, maxIndexCount);
    this._hall.resize(maxInstanceCount);
    this.add(this._hall);
  }

  /** The things in it, by their numbers. */
  get _members(): Member[] {
    return this._hall.children as Member[];
  }
  /** The card does not have to know where it is itself. */
  override get _drawn(): boolean {
    return false;
  }
  override get _tinted(): boolean {
    return this.coloured;
  }

  /** All shapes in long arrays, as `getGeometryRangeAt` describes them. They are put together when somebody asks: to draw them it takes no such thing. */
  override get geometry(): BufferGeometry {
    // While the mesh is being made there are none yet.
    return this._shapes ? this._shapes.all : super.geometry;
  }

  /** Whether each of them is left out while the camera looks past it. */
  get perObjectFrustumCulled(): boolean {
    return this.culled;
  }
  set perObjectFrustumCulled(yes: boolean) {
    if (yes === this.culled) return;
    this.culled = yes;
    this._stir();
  }

  get maxInstanceCount(): number {
    return this._most;
  }
  get instanceCount(): number {
    return this._members.length - this._free.length;
  }
  get unusedVertexCount(): number {
    return this._shapes.maxVertices - this._shapes.nextVertex;
  }
  get unusedIndexCount(): number {
    return this._shapes.maxIndices - this._shapes.nextIndex;
  }

  setCustomSort(sort: ((list: BatchedItem[], camera: Camera) => void) | null): this {
    this.customSort = sort;
    return this;
  }

  /** Takes a copy of a shape and gives back its number. More points and corners can be set aside, so that `setGeometryAt` has room for a larger one. */
  addGeometry(geometry: BufferGeometry, reservedVertexCount = -1, reservedIndexCount = -1): number {
    return this._shapes.add(geometry, reservedVertexCount, reservedIndexCount);
  }
  /** Puts another shape in its place. */
  setGeometryAt(geometryId: number, geometry: BufferGeometry): number {
    const shape = this._shapes.put(geometryId, geometry);
    this._members.forEach((member, id) => void (this._hall.shapes[id] === geometryId && (member.geometry = shape)));
    return geometryId;
  }
  /** Takes a shape away, with all things that have it. */
  deleteGeometry(geometryId: number): this {
    if (!this._shapes.list[geometryId]?.active) return this;
    const { shapes } = this._hall;
    for (let id = 0; id < this._members.length; id++) if (shapes[id] === geometryId && this._hall.isThere(id)) this.deleteInstance(id);
    this._shapes.drop(geometryId);
    return this;
  }
  getGeometryRangeAt(geometryId: number, target = {} as BatchedGeometryRange): BatchedGeometryRange {
    return Object.assign(target, this._shapes.of(geometryId).range);
  }
  getBoundingBoxAt(geometryId: number, target: Box3): Box3 | null {
    const geometry = this._shapes.list[geometryId]?.geometry;
    if (!geometry) return null;
    if (!geometry.boundingBox) geometry.computeBoundingBox();
    return target.copy(geometry.boundingBox!);
  }
  getBoundingSphereAt(geometryId: number, target: Sphere): Sphere | null {
    const geometry = this._shapes.list[geometryId]?.geometry;
    if (!geometry) return null;
    if (!geometry.boundingSphere) geometry.computeBoundingSphere();
    return target.copy(geometry.boundingSphere!);
  }

  /** Puts a thing of this shape into the middle, and gives back its number. */
  addInstance(geometryId: number): number {
    const { geometry } = this._shapes.of(geometryId);
    const { _members: members, _free: free, _hall: hall } = this;
    // The lowest number first.
    free.sort((a, b) => b - a);
    const id = free.at(-1) ?? members.length;
    if (id >= this._most) throw new Error("The BatchedMesh has no room left for another thing. Make room with setInstanceCount.");
    free.pop();
    if (id === members.length) this._welcome(geometryId, THERE | SEEN, place.identity(), null, 0);
    else {
      members[id]!.geometry = geometry;
      members[id]!.visible = true;
      hall.shapes[id] = geometryId;
      hall.facts[id]! |= THERE | SEEN;
      hall.put(id, place.identity());
    }
    if (this.coloured) tints.set(hall.lines[id]!, 1, 1, 1, 1);
    return id;
  }
  deleteInstance(instanceId: number): this {
    this.check(instanceId);
    this._members[instanceId]!.visible = false;
    this._hall.facts[instanceId]! &= ~THERE;
    this._free.push(instanceId);
    return this;
  }
  private check(id: number): void {
    if (!this._hall.isThere(id)) throw new Error(`The BatchedMesh has no thing with the number ${id}: it was never added, or it has been deleted.`);
  }

  getMatrixAt(instanceId: number, matrix: Matrix4): Matrix4 {
    this.check(instanceId);
    return matrix.fromArray(this._hall.matrices, instanceId * 16);
  }
  setMatrixAt(instanceId: number, matrix: Matrix4): this {
    this.check(instanceId);
    this._hall.put(instanceId, matrix);
    return this;
  }

  /** What the colour of the material is multiplied with. With a `Vector4` the last number is how solid it is. */
  getColorAt<T extends Color | Vector4>(instanceId: number, color: T): T {
    this.check(instanceId);
    return color.fromArray(this.coloured ? tints.numbers : [1, 1, 1, 1], this.coloured ? this._hall.lines[instanceId]! * 4 : 0) as T;
  }
  setColorAt(instanceId: number, color: Color | Vector4): this {
    this.check(instanceId);
    const { lines } = this._hall;
    if (!this.coloured) {
      this.coloured = true;
      for (let id = 0; id < this._members.length; id++) tints.set(lines[id]!, 1, 1, 1, 1);
      this._stir();
    }
    const line = lines[instanceId]!;
    if ("isColor" in color) tints.set(line, color.r, color.g, color.b, tints.numbers[line * 4 + 3]!);
    else tints.set(line, color.x, color.y, color.z, color.w);
    return this;
  }

  getVisibleAt(instanceId: number): boolean {
    this.check(instanceId);
    return (this._hall.facts[instanceId]! & SEEN) !== 0;
  }
  setVisibleAt(instanceId: number, visible: boolean): this {
    this.check(instanceId);
    this._members[instanceId]!.visible = visible;
    if (visible) this._hall.facts[instanceId]! |= SEEN;
    else this._hall.facts[instanceId]! &= ~SEEN;
    return this;
  }

  getGeometryIdAt(instanceId: number): number {
    this.check(instanceId);
    return this._hall.shapes[instanceId]!;
  }
  setGeometryIdAt(instanceId: number, geometryId: number): this {
    this.check(instanceId);
    this._members[instanceId]!.geometry = this._shapes.of(geometryId).geometry;
    this._hall.shapes[instanceId] = geometryId;
    return this;
  }

  /** Makes room for more things, or takes some away again. */
  setInstanceCount(maxInstanceCount: number): void {
    const { _members: members, _hall: hall } = this;
    for (let id = members.length - 1; id >= 0 && !hall.isThere(id); id--) hall.remove(members[id]!);
    this._free = this._free.filter((id) => id < members.length);
    if (maxInstanceCount < members.length) throw new Error(`The BatchedMesh cannot be made so small: thing number ${members.length - 1} is still in it.`);
    this._most = maxInstanceCount;
    hall.resize(maxInstanceCount);
  }
  /** The same for the points and corners of the shapes. */
  setGeometrySize(maxVertexCount: number, maxIndexCount: number): void {
    this._shapes.resize(maxVertexCount, maxIndexCount);
  }
  /** Closes the gaps that deleted shapes have left. */
  optimize(): this {
    this._shapes.optimize();
    return this;
  }

  computeBoundingBox(): void {
    const all = (this.boundingBox ??= new Box3()).makeEmpty();
    this.each((shape, matrix) => all.union(this.getBoundingBoxAt(shape, box)!.applyMatrix4(matrix)));
  }
  computeBoundingSphere(): void {
    const all = (this.boundingSphere ??= new Sphere()).makeEmpty();
    this.each((shape, matrix) => all.union(this.getBoundingSphereAt(shape, ball)!.applyMatrix4(matrix)));
  }
  private each(visit: (shape: number, matrix: Matrix4) => void): void {
    const { matrices, shapes } = this._hall;
    for (let id = 0; id < this._members.length; id++) if (this._hall.isThere(id)) visit(shapes[id]!, place.fromArray(matrices, id * 16));
  }

  /** The `batchId` of a hit says which of them it is. */
  override raycast(raycaster: Raycaster, hits: Intersection[]): void {
    const before = hits.length;
    // Some may have been put somewhere else since the last picture.
    this._hall.updateMatrixWorld();
    this._members.forEach((member, batchId) => {
      if (!member.visible) return;
      const from = hits.length;
      brought.pickMesh!(member, raycaster, hits);
      const { vertexStart, start } = this._shapes.list[this._hall.shapes[batchId]!]!.range;
      for (let i = from; i < hits.length; i++) {
        const hit = hits[i]!;
        const face = hit.face!;
        // Points and triangles are counted as they stand in the long arrays.
        Object.assign(hit, { object: this, batchId, faceIndex: Math.floor(start / 3 + hit.faceIndex!) });
        for (const corner of ["a", "b", "c"] as const) face[corner] += vertexStart;
      }
      // Then all of them are one mesh, and only the nearest counts.
      if (!raycaster.firstHitOnly || from === before || hits.length === from) return;
      const hit = hits.pop()!;
      if (hit.distance < hits[before]!.distance) hits[before] = hit;
    });
  }

  override copy(source: BatchedMesh, recursive = true): this {
    // Without what is in it, and without putting its shapes together.
    Object3D.prototype.copy.call(this, source, false);
    this.material = source.material;
    this.sortObjects = source.sortObjects;
    this.customSort = source.customSort;
    this.perObjectFrustumCulled = source.perObjectFrustumCulled;
    this.boundingBox = source.boundingBox?.clone() ?? null;
    this.boundingSphere = source.boundingSphere?.clone() ?? null;
    this._shapes = source._shapes.clone();
    this._most = source._most;
    this._free = source._free.slice();
    this._hall.clear();
    this._hall.resize(source._most);
    const { shapes, facts, matrices, lines } = source._hall;
    source._members.forEach((_, id) =>
      this._welcome(shapes[id]!, facts[id]!, place.fromArray(matrices, id * 16), source.coloured ? tints.numbers : null, lines[id]! * 4),
    );
    if (recursive) for (const child of source.children) if (child !== source._hall) this.add(child.clone());
    return this;
  }

  /** Takes in a new thing, or one from another batch or a file. Its colour stands `at` some place in a list. */
  _welcome(shape: number, facts: number, matrix: Matrix4, colours: ArrayLike<number> | null, at: number): void {
    const { _hall: hall } = this;
    const id = hall.children.length;
    const member = new Member(this._shapes.list[shape]!.geometry, this);
    member.visible = (facts & THERE) !== 0 && (facts & SEEN) !== 0;
    hall.add(member);
    const line = places.of(member);
    hall.lines[id] = line;
    hall.shapes[id] = shape;
    hall.facts[id] = facts & (THERE | SEEN);
    hall.put(id, matrix);
    if (!colours) return;
    this.coloured = true;
    tints.set(line, colours[at]!, colours[at + 1]!, colours[at + 2]!, colours[at + 3]!);
  }
  _write(json: Plain, stock: Stock): void {
    writeBatch(this, json, stock);
  }

  override dispose(): void {
    super.dispose();
    this._shapes.dispose();
  }
}

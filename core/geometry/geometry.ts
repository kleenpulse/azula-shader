import { EventDispatcher } from "../events.ts";
import { Box3 } from "../math/box3.ts";
import { generateUUID } from "../math/mathutils.ts";
import { Matrix3 } from "../math/matrix3.ts";
import { Matrix4 } from "../math/matrix4.ts";
import { Quaternion } from "../math/quaternion.ts";
import { Sphere } from "../math/sphere.ts";
import { Vector2 } from "../math/vector2.ts";
import { Vector3 } from "../math/vector3.ts";
import { NAME } from "../name.ts";
import { isAlone, type Meta, type Plain } from "../stock.ts";
import {
  BufferAttribute,
  Float32BufferAttribute,
  InterleavedBufferAttribute,
  Uint16BufferAttribute,
  Uint32BufferAttribute,
  type InterleavedBuffer,
} from "./attribute.ts";
import { gather } from "./gather.ts";
import { writeGeometry } from "./json.ts";
import { discard, stir, type Twin } from "./twins.ts";
import type { Wires } from "./wires.ts";

export type NormalBufferAttributes = Record<string, BufferAttribute | InterleavedBufferAttribute>;

/** A stretch that is drawn with a material of its own, where a mesh has a list of them. */
export interface GeometryGroup {
  start: number;
  count: number;
  materialIndex?: number;
}

let count = 0;

/** The points of a thing, what is known about each of them, and, with an index, which of them make its triangles. */
export class BufferGeometry extends EventDispatcher {
  readonly isBufferGeometry = true;
  readonly id = count++;
  readonly type: string = "BufferGeometry";
  name = "";
  index: BufferAttribute | null = null;
  attributes: NormalBufferAttributes = {};
  /** Other shapes that the same points can take on: for `position`, `normal` or `color`, one attribute for each shape. */
  morphAttributes: Record<string, (BufferAttribute | InterleavedBufferAttribute)[]> = {};
  /** Whether those say how far a point is from where it was, and not where it goes. */
  morphTargetsRelative = false;
  groups: GeometryGroup[] = [];
  /** Both are null until they are asked for, and have to be computed again by whoever moves the points. */
  boundingBox: Box3 | null = null;
  boundingSphere: Sphere | null = null;
  /** The part that is drawn, counted in corners. */
  drawRange = { start: 0, count: Infinity };
  /** Set by `setIndirect`. */
  declare indirect: BufferAttribute | null;
  declare indirectOffset: number | number[];
  userData: Record<string, unknown> = {};
  /** What is known about others that are just like it, once it has been drawn. */
  _twin: Twin | null = null;
  /** The edges of its triangles, once somebody has wanted to see them. */
  _wires: Wires | null = null;
  private ownUuid: string | undefined = undefined;

  /** A name that nothing else has, made when it is asked for the first time. */
  get uuid(): string {
    return (this.ownUuid ??= generateUUID());
  }
  set uuid(uuid: string) {
    this.ownUuid = uuid;
  }

  getIndex(): BufferAttribute | null {
    return this.index;
  }
  /** Numbers for a card that decides by itself how much it draws. WebGL2 has no such way of drawing, so they are only kept. */
  setIndirect(indirect: BufferAttribute | null, indirectOffset: number | number[] = 0): this {
    return Object.assign(this, { indirect, indirectOffset });
  }
  getIndirect(): BufferAttribute | null {
    return this.indirect;
  }
  setIndex(index: BufferAttribute | number[] | null): this {
    if (!Array.isArray(index)) this.index = index;
    // 65535 has a meaning of its own on the graphics card (it begins a new strip), so it cannot be the number of a point.
    else this.index = new (index.findLast((i) => i >= 65535) === undefined ? Uint16BufferAttribute : Uint32BufferAttribute)(index, 1);
    stir(this);
    return this;
  }

  getAttribute(name: string): BufferAttribute | InterleavedBufferAttribute {
    return this.attributes[name]!;
  }
  setAttribute(name: string, attribute: BufferAttribute | InterleavedBufferAttribute): this {
    this.attributes[name] = attribute;
    stir(this);
    return this;
  }
  deleteAttribute(name: string): this {
    delete this.attributes[name];
    stir(this);
    return this;
  }
  hasAttribute(name: string): boolean {
    return this.attributes[name] !== undefined;
  }

  addGroup(start: number, count: number, materialIndex = 0): void {
    this.groups.push({ start, count, materialIndex });
    stir(this);
  }
  clearGroups(): void {
    this.groups = [];
    stir(this);
  }
  setDrawRange(start: number, count: number): void {
    this.drawRange.start = start;
    this.drawRange.count = count;
    stir(this);
  }

  /** Moves the points themselves. The other shapes in `morphAttributes` stay as they are. */
  applyMatrix4(matrix: Matrix4): this {
    const { position, normal, tangent } = this.attributes;
    if (position) position.applyMatrix4(matrix).needsUpdate = true;
    if (normal) normal.applyNormalMatrix(new Matrix3().getNormalMatrix(matrix)).needsUpdate = true;
    if (tangent) tangent.transformDirection(matrix).needsUpdate = true;
    if (this.boundingBox) this.computeBoundingBox();
    if (this.boundingSphere) this.computeBoundingSphere();
    return this;
  }
  applyQuaternion(q: Quaternion): this {
    return this.applyMatrix4(new Matrix4().makeRotationFromQuaternion(q));
  }
  rotateX(angle: number): this {
    return this.applyMatrix4(new Matrix4().makeRotationX(angle));
  }
  rotateY(angle: number): this {
    return this.applyMatrix4(new Matrix4().makeRotationY(angle));
  }
  rotateZ(angle: number): this {
    return this.applyMatrix4(new Matrix4().makeRotationZ(angle));
  }
  translate(x: number, y: number, z: number): this {
    return this.applyMatrix4(new Matrix4().makeTranslation(x, y, z));
  }
  scale(x: number, y: number, z: number): this {
    return this.applyMatrix4(new Matrix4().makeScale(x, y, z));
  }
  /** Turns it round the origin until its +z points at a place. */
  lookAt(place: Vector3): this {
    const turn = new Matrix4().lookAt(place, new Vector3(), new Vector3(0, 1, 0));
    return this.applyQuaternion(new Quaternion().setFromRotationMatrix(turn));
  }
  /** Moves it so that the middle of its box is the origin. */
  center(): this {
    this.computeBoundingBox();
    const { x, y, z } = this.boundingBox!.getCenter(new Vector3()).negate();
    return this.translate(x, y, z);
  }

  setFromPoints(points: readonly (Vector3 | Vector2)[]): this {
    const position = this.attributes.position;
    const z = (p: Vector3 | Vector2) => ("z" in p ? p.z : 0);
    if (!position)
      return this.setAttribute(
        "position",
        new Float32BufferAttribute(
          points.flatMap((p) => [p.x, p.y, z(p)]),
          3,
        ),
      );
    if (points.length > position.count) console.warn(`${NAME}: there is no room for ${points.length} points in a geometry made for ${position.count}.`);
    points.slice(0, position.count).forEach((p, i) => position.setXYZ(i, p.x, p.y, z(p)));
    position.needsUpdate = true;
    return this;
  }

  computeBoundingBox(): void {
    this.boundingBox ??= new Box3();
    this.surround(this.boundingBox);
    if (Number.isNaN(this.boundingBox.min.x + this.boundingBox.min.y + this.boundingBox.min.z))
      console.error(`${NAME}: a geometry has positions that are not numbers.`, this);
  }
  computeBoundingSphere(): void {
    this.boundingSphere ??= new Sphere();
    const position = this.attributes.position;
    if (!position) return;
    // The middle of the box is not the best centre there is, but a good one that is found at once.
    const centre = this.surround(new Box3()).getCenter(this.boundingSphere.center);
    const p = new Vector3();
    const home = new Vector3();
    let far = 0;
    for (let i = 0; i < position.count; i++) far = Math.max(far, centre.distanceToSquared(p.fromBufferAttribute(position, i)));
    for (const target of this.morphAttributes.position ?? [])
      for (let i = 0; i < target.count; i++) {
        p.fromBufferAttribute(target, i);
        if (this.morphTargetsRelative) p.add(home.fromBufferAttribute(position, i));
        far = Math.max(far, centre.distanceToSquared(p));
      }
    this.boundingSphere.radius = Math.sqrt(far);
    if (Number.isNaN(far)) console.error(`${NAME}: a geometry has positions that are not numbers.`, this);
  }
  private surround(box: Box3): Box3 {
    const position = this.attributes.position;
    if (!position) return box.makeEmpty();
    box.setFromBufferAttribute(position);
    const other = new Box3();
    for (const target of this.morphAttributes.position ?? []) {
      other.setFromBufferAttribute(target);
      if (this.morphTargetsRelative) {
        // As if every point went as far as the one that goes farthest. Shapes that are added to each other still fit in.
        other.min.add(box.min);
        other.max.add(box.max);
      }
      box.union(other);
    }
    return box;
  }

  /** Points that several triangles share get the mean of their normals, larger triangles counting for more. */
  computeVertexNormals(): void {
    const { index } = this;
    const { position } = this.attributes;
    if (!position) return;
    let { normal } = this.attributes;
    if (normal?.count === position.count) for (let i = 0; i < normal.count; i++) normal.setXYZ(i, 0, 0, 0);
    else this.setAttribute("normal", (normal = new BufferAttribute(new Float32Array(position.count * 3), 3)));

    const a = new Vector3();
    const b = new Vector3();
    const n = new Vector3();
    for (let i = 0; i < (index ?? position).count; i += 3) {
      const ia = index ? index.getX(i) : i;
      const ib = index ? index.getX(i + 1) : i + 1;
      const ic = index ? index.getX(i + 2) : i + 2;
      b.fromBufferAttribute(position, ib);
      a.fromBufferAttribute(position, ia).sub(b);
      n.fromBufferAttribute(position, ic).sub(b).cross(a);
      if (index) {
        addTo(normal, ia, n);
        addTo(normal, ib, n);
        addTo(normal, ic, n);
      } else for (let k = i; k < i + 3; k++) normal.setXYZ(k, n.x, n.y, n.z);
    }
    this.normalizeNormals();
    normal.needsUpdate = true;
  }
  normalizeNormals(): void {
    const { normal } = this.attributes;
    if (!normal) return;
    const n = new Vector3();
    for (let i = 0; i < normal.count; i++) {
      n.fromBufferAttribute(normal, i).normalize();
      normal.setXYZ(i, n.x, n.y, n.z);
    }
  }

  /**
   * For normal maps: the direction in which u grows at every point, and in `w` whether v grows to the left or to the right of it.
   * Eric Lengyel, "Computing Tangent Space Basis Vectors for an Arbitrary Mesh".
   */
  computeTangents(): void {
    const { index } = this;
    const { position, normal, uv } = this.attributes;
    if (!index || !position || !normal || !uv) {
      console.error(`${NAME}: tangents need an index, positions, normals and uvs.`);
      return;
    }
    const { count } = position;
    let { tangent } = this.attributes;
    if (tangent?.count !== count) this.setAttribute("tangent", (tangent = new BufferAttribute(new Float32Array(count * 4), 4)));

    // Three numbers for every point: the sums over its triangles of the directions in which u and v grow.
    const us = new Float64Array(count * 3);
    const vs = new Float64Array(count * 3);
    const used = new Uint8Array(count);
    const a = new Vector3();
    const b = new Vector3();
    const c = new Vector3();
    const uvA = new Vector2();
    const uvB = new Vector2();
    const uvC = new Vector2();
    const u = new Vector3();
    const v = new Vector3();
    for (const group of this.groups.length ? this.groups : [{ start: 0, count: index.count }])
      for (let i = group.start; i < Math.min(index.count, group.start + group.count); i += 3) {
        const ia = index.getX(i);
        const ib = index.getX(i + 1);
        const ic = index.getX(i + 2);
        used[ia] = used[ib] = used[ic] = 1;
        a.fromBufferAttribute(position, ia);
        b.fromBufferAttribute(position, ib).sub(a);
        c.fromBufferAttribute(position, ic).sub(a);
        uvA.fromBufferAttribute(uv, ia);
        uvB.fromBufferAttribute(uv, ib).sub(uvA);
        uvC.fromBufferAttribute(uv, ic).sub(uvA);
        const r = 1 / (uvB.x * uvC.y - uvC.x * uvB.y);
        // A triangle that covers nothing of the picture says nothing about directions.
        if (!Number.isFinite(r)) continue;
        u.copy(b).multiplyScalar(uvC.y).addScaledVector(c, -uvB.y).multiplyScalar(r);
        v.copy(c).multiplyScalar(uvB.x).addScaledVector(b, -uvC.x).multiplyScalar(r);
        for (let k = i; k < i + 3; k++) {
          const at = index.getX(k) * 3;
          us[at]! += u.x;
          us[at + 1]! += u.y;
          us[at + 2]! += u.z;
          vs[at]! += v.x;
          vs[at + 1]! += v.y;
          vs[at + 2]! += v.z;
        }
      }

    const n = new Vector3();
    for (let i = 0; i < count; i++) {
      if (!used[i]) continue;
      n.fromBufferAttribute(normal, i);
      u.fromArray(us, i * 3);
      a.copy(u).addScaledVector(n, -n.dot(u)).normalize();
      // Where the picture gives no direction, any one that lies in the surface will do.
      if (a.lengthSq() === 0) a.crossVectors(n, Math.abs(n.x) < 0.9 ? a.set(1, 0, 0) : a.set(0, 1, 0)).normalize();
      tangent.setXYZW(i, a.x, a.y, a.z, b.crossVectors(n, u).dot(v.fromArray(vs, i * 3)) < 0 ? -1 : 1);
    }
  }

  /** Every triangle with three points of its own. */
  toNonIndexed(): BufferGeometry {
    if (!this.index) {
      console.warn(`${NAME}: a geometry without an index has nothing to take apart.`);
      return this;
    }
    const out = new BufferGeometry();
    const { array } = this.index;
    for (const [name, attribute] of Object.entries(this.attributes)) out.setAttribute(name, gather(attribute, array));
    for (const [name, targets] of Object.entries(this.morphAttributes)) out.morphAttributes[name] = targets.map((target) => gather(target, array));
    out.morphTargetsRelative = this.morphTargetsRelative;
    for (const group of this.groups) out.addGroup(group.start, group.count, group.materialIndex);
    return out;
  }

  clone(): this {
    return new (this.constructor as new () => this)().copy(this);
  }

  copy(from: BufferGeometry): this {
    this.name = from.name;
    this.index = from.index?.clone() ?? null;
    this.attributes = {};
    this.morphAttributes = {};
    const copies = new Map<InterleavedBuffer, InterleavedBuffer>();
    const copyOf = (a: BufferAttribute | InterleavedBufferAttribute) => (a instanceof InterleavedBufferAttribute ? a.clone(copies) : a.clone());
    for (const [name, a] of Object.entries(from.attributes)) this.attributes[name] = copyOf(a);
    for (const [name, targets] of Object.entries(from.morphAttributes)) this.morphAttributes[name] = targets.map(copyOf);
    this.morphTargetsRelative = from.morphTargetsRelative;
    this.groups = from.groups.map((group) => ({ ...group }));
    this.boundingBox = from.boundingBox?.clone() ?? null;
    this.boundingSphere = from.boundingSphere?.clone() ?? null;
    this.drawRange = { ...from.drawRange };
    this.userData = from.userData;
    // What a shape was made from. Its copy was made with the usual sizes a moment ago.
    if ("parameters" in this && "parameters" in from) Object.assign(this, { parameters: { ...(from.parameters as object) } });
    return this;
  }

  /** As plain data, for a file: what it was made with if nobody has changed it since, and otherwise every point of it. */
  toJSON(meta?: Meta): Plain {
    return writeGeometry(this, isAlone(meta) ? undefined : meta);
  }

  /** Its copy on the graphics card is given back. Drawing it again brings it there again. */
  dispose(): void {
    this.dispatchEvent({ type: "dispose" });
    discard(this);
    this._wires?.dispose();
  }
}
// Not in the constructor, because hardly anybody needs them.
Object.assign(BufferGeometry.prototype, { indirect: null, indirectOffset: 0 });

const addTo = (to: BufferAttribute | InterleavedBufferAttribute, i: number, v: Vector3) => to.setXYZ(i, to.getX(i) + v.x, to.getY(i) + v.y, to.getZ(i) + v.z);

/** A geometry that is drawn many times, each time with the next values of its instanced attributes. */
export class InstancedBufferGeometry extends BufferGeometry {
  readonly isInstancedBufferGeometry = true;
  override readonly type = "InstancedBufferGeometry";
  /** Left at Infinity, as often as the instanced attributes have values for. */
  instanceCount = Infinity;

  override copy(from: BufferGeometry): this {
    if (from instanceof InstancedBufferGeometry) this.instanceCount = from.instanceCount;
    return super.copy(from);
  }
}

import { Vector2, type Vector2Like } from "./vector2.ts";

/** A rectangle along the axes, from its lowest corner to its highest. Empty until something is put in. */
export class Box2 {
  min: Vector2;
  max: Vector2;

  constructor(min = new Vector2(Infinity, Infinity), max = new Vector2(-Infinity, -Infinity)) {
    this.min = min;
    this.max = max;
  }

  get isBox2(): true {
    return true;
  }

  set(min: Vector2Like, max: Vector2Like): this {
    this.min.copy(min);
    this.max.copy(max);
    return this;
  }

  setFromPoints(points: readonly Vector2Like[]): this {
    this.makeEmpty();
    for (const point of points) this.expandByPoint(point);
    return this;
  }

  setFromCenterAndSize(center: Vector2Like, size: Vector2Like): this {
    scratch.copy(size).multiplyScalar(0.5);
    this.min.copy(center).sub(scratch);
    this.max.copy(center).add(scratch);
    return this;
  }

  clone(): this {
    return new (this.constructor as new () => this)().copy(this);
  }

  copy(box: Box2): this {
    return this.set(box.min, box.max);
  }

  makeEmpty(): this {
    this.min.setScalar(Infinity);
    this.max.setScalar(-Infinity);
    return this;
  }

  isEmpty(): boolean {
    return this.max.x < this.min.x || this.max.y < this.min.y;
  }

  getCenter(target: Vector2): Vector2 {
    return this.isEmpty() ? target.set(0, 0) : target.addVectors(this.min, this.max).multiplyScalar(0.5);
  }

  getSize(target: Vector2): Vector2 {
    return this.isEmpty() ? target.set(0, 0) : target.subVectors(this.max, this.min);
  }

  expandByPoint(point: Vector2Like): this {
    this.min.min(point);
    this.max.max(point);
    return this;
  }

  expandByVector(vector: Vector2Like): this {
    this.min.sub(vector);
    this.max.add(vector);
    return this;
  }

  expandByScalar(scalar: number): this {
    this.min.addScalar(-scalar);
    this.max.addScalar(scalar);
    return this;
  }

  containsPoint(point: Vector2Like): boolean {
    return point.x >= this.min.x && point.x <= this.max.x && point.y >= this.min.y && point.y <= this.max.y;
  }

  containsBox(box: Box2): boolean {
    return this.min.x <= box.min.x && box.max.x <= this.max.x && this.min.y <= box.min.y && box.max.y <= this.max.y;
  }

  /** Where a point is between the two corners: from (0, 0) in the lowest to (1, 1) in the highest. */
  getParameter(point: Vector2Like, target: Vector2): Vector2 {
    const { min, max } = this;
    return target.set((point.x - min.x) / (max.x - min.x), (point.y - min.y) / (max.y - min.y));
  }

  intersectsBox(box: Box2): boolean {
    return box.max.x >= this.min.x && box.min.x <= this.max.x && box.max.y >= this.min.y && box.min.y <= this.max.y;
  }

  clampPoint(point: Vector2Like, target: Vector2): Vector2 {
    return target.copy(point).clamp(this.min, this.max);
  }

  distanceToPoint(point: Vector2Like): number {
    return this.clampPoint(point, scratch).distanceTo(point);
  }

  /** What both have in common. */
  intersect(box: Box2): this {
    this.min.max(box.min);
    this.max.min(box.max);
    return this.isEmpty() ? this.makeEmpty() : this;
  }

  /** What holds both. */
  union(box: Box2): this {
    this.min.min(box.min);
    this.max.max(box.max);
    return this;
  }

  translate(offset: Vector2Like): this {
    this.min.add(offset);
    this.max.add(offset);
    return this;
  }

  equals(box: Box2): boolean {
    return box.min.equals(this.min) && box.max.equals(this.max);
  }
}

const scratch = new Vector2();

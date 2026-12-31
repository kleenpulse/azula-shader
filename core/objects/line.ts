import { BufferAttribute } from "../geometry/attribute.ts";
import { BufferGeometry } from "../geometry/geometry.ts";
import { LineBasicMaterial } from "../materials/kinds.ts";
import { Vector3 } from "../math/vector3.ts";
import { NAME } from "../name.ts";
import { Drawable, type Materials } from "./drawable.ts";
import { beginShapes, copyShapes } from "./morphing.ts";
import { pickLine } from "./pickline.ts";
import type { Intersection, Raycaster } from "./raycaster.ts";

/** One line through all points of the geometry, in their order. */
export class Line<TGeometry extends BufferGeometry = BufferGeometry, TMaterial extends Materials = Materials> extends Drawable<TGeometry, TMaterial> {
  readonly isLine = true;
  override readonly type: string = "Line";
  /** How much it takes on of each shape in the `morphAttributes` of its geometry, and which of them has which name. */
  morphTargetInfluences?: number[];
  morphTargetDictionary?: Record<string, number>;

  constructor(geometry = new BufferGeometry() as TGeometry, material = new LineBasicMaterial() as Materials as TMaterial) {
    super(geometry, material);
    this.updateMorphTargets();
  }

  /** Begins again with nothing of any shape. Call it when it has got a geometry with other shapes. */
  updateMorphTargets(): void {
    beginShapes(this);
  }

  /** Adds to `hits` every piece that the ray passes closer than `raycaster.params.Line.threshold`. */
  override raycast(raycaster: Raycaster, hits: Intersection[]): void {
    pickLine(this, raycaster, hits);
  }

  /** Tells every point how far along the line it is, as `lineDistance` in the geometry. Dashes need it. Call it again when a point has moved. */
  computeLineDistances(): this {
    measure(this.geometry, false);
    return this;
  }

  override copy(source: Line, recursive?: boolean): this {
    super.copy(source, recursive);
    copyShapes(source, this);
    return this;
  }
}

/** A line of its own for every two points: from the first to the second, from the third to the fourth. */
export class LineSegments<TGeometry extends BufferGeometry = BufferGeometry, TMaterial extends Materials = Materials> extends Line<TGeometry, TMaterial> {
  readonly isLineSegments = true;
  override readonly type: string = "LineSegments";

  /** The way from one line to the next does not count. */
  override computeLineDistances(): this {
    measure(this.geometry, true);
    return this;
  }
}

/** One line that goes on from the last point to the first. */
export class LineLoop<TGeometry extends BufferGeometry = BufferGeometry, TMaterial extends Materials = Materials> extends Line<TGeometry, TMaterial> {
  readonly isLineLoop = true;
  override readonly type: string = "LineLoop";
}

function measure(geometry: BufferGeometry, pairs: boolean): void {
  const { position } = geometry.attributes;
  if (geometry.index) console.warn(`${NAME}: a line whose points have an index can't be measured, because it may come to the same point twice.`);
  if (geometry.index || !position) return;
  const distances = new Float32Array(position.count);
  let far = 0;
  for (let i = 1; i < distances.length; i++) {
    if (!pairs || i % 2 === 1) far += from.fromBufferAttribute(position, i - 1).distanceTo(to.fromBufferAttribute(position, i));
    distances[i] = far;
  }
  geometry.setAttribute("lineDistance", new BufferAttribute(distances, 1));
}

const from = new Vector3();
const to = new Vector3();

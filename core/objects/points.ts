import { BufferGeometry } from "../geometry/geometry.ts";
import { PointsMaterial } from "../materials/kinds.ts";
import { Drawable, type Materials } from "./drawable.ts";
import { beginShapes, copyShapes } from "./morphing.ts";
import { pickPoints } from "./pickline.ts";
import type { Intersection, Raycaster } from "./raycaster.ts";

/** A dot for every point of the geometry. */
export class Points<TGeometry extends BufferGeometry = BufferGeometry, TMaterial extends Materials = Materials> extends Drawable<TGeometry, TMaterial> {
  readonly isPoints = true;
  override readonly type: string = "Points";
  /** How much it takes on of each shape in the `morphAttributes` of its geometry, and which of them has which name. */
  morphTargetInfluences?: number[];
  morphTargetDictionary?: Record<string, number>;

  constructor(geometry = new BufferGeometry() as TGeometry, material = new PointsMaterial() as Materials as TMaterial) {
    super(geometry, material);
    this.updateMorphTargets();
  }

  /** Begins again with nothing of any shape. Call it when it has got a geometry with other shapes. */
  updateMorphTargets(): void {
    beginShapes(this);
  }

  /** Adds to `hits` every point that the ray passes closer than `raycaster.params.Points.threshold`. */
  override raycast(raycaster: Raycaster, hits: Intersection[]): void {
    pickPoints(this, raycaster, hits);
  }

  override copy(source: Points, recursive?: boolean): this {
    super.copy(source, recursive);
    copyShapes(source, this);
    return this;
  }
}

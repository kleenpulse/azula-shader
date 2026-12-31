import type { BufferGeometry } from "../geometry/geometry.ts";
import type { Material } from "../materials/material.ts";
import type { Frustum } from "../math/frustum.ts";
import { Object3D } from "./object3d.ts";
import { places } from "./places.ts";

/** One material, or one for each group of the geometry. */
export type Materials = Material | Material[];

/** What everything that is drawn has: a shape, and what the shape is made of. */
export abstract class Drawable<TGeometry extends BufferGeometry, TMaterial extends Materials> extends Object3D {
  private _geometry: TGeometry;
  private _material: TMaterial;

  constructor(geometry: TGeometry, material: TMaterial) {
    super();
    this._geometry = geometry;
    this._material = material;
  }

  override get _drawn(): boolean {
    return true;
  }
  /** Whether it has a colour of its own in the list of tints. */
  get _tinted(): boolean {
    return false;
  }

  get geometry(): TGeometry {
    return this._geometry;
  }
  set geometry(geometry: TGeometry) {
    if (geometry === this._geometry) return;
    this._geometry = geometry;
    if (this._line >= 0) places.shapes[this._line]!++;
    this._stir();
  }
  /** With a list, only the groups of the geometry are drawn, each with the material whose number it names. */
  get material(): TMaterial {
    return this._material;
  }
  set material(material: TMaterial) {
    if (material === this._material) return;
    this._material = material;
    this._stir();
  }

  override intersectsFrustum(frustum: Frustum): boolean {
    return frustum.intersectsObject(this);
  }

  override copy(source: Drawable<BufferGeometry, Materials>, recursive?: boolean): this {
    super.copy(source, recursive);
    this.geometry = source.geometry as TGeometry;
    this.material = (Array.isArray(source.material) ? source.material.slice() : source.material) as TMaterial;
    return this;
  }
}

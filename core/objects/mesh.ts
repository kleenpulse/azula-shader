import { BufferGeometry } from "../geometry/geometry.ts";
import { MeshBasicMaterial } from "../materials/kinds.ts";
import type { Vector2 } from "../math/vector2.ts";
import { Vector3 } from "../math/vector3.ts";
import type { Vector4 } from "../math/vector4.ts";
import { Drawable, type Materials } from "./drawable.ts";
import { letAim } from "./aim.ts";
import type { Intersection, Raycaster } from "./raycaster.ts";

// Scratch space, so that asking for one point after the other leaves no garbage behind.
const shift = new Vector3();
const there = new Vector3();

/** A surface made of triangles. */
export class Mesh<TGeometry extends BufferGeometry = BufferGeometry, TMaterial extends Materials = Materials> extends Drawable<TGeometry, TMaterial> {
  readonly isMesh = true;
  override readonly type: string = "Mesh";
  /** How much it takes on of each shape in the `morphAttributes` of its geometry: 0 is nothing of it, 1 is all of it. */
  morphTargetInfluences?: number[];
  /** Which of those shapes has which name. */
  morphTargetDictionary?: Record<string, number>;

  constructor(geometry = new BufferGeometry() as TGeometry, material = new MeshBasicMaterial() as Materials as TMaterial) {
    super(geometry, material);
    this.updateMorphTargets();
  }

  /** Begins again with nothing of any shape. Call it when the mesh has got a geometry with other shapes. */
  updateMorphTargets(): void {
    const [shapes] = Object.values(this.geometry.morphAttributes);
    this.morphTargetInfluences = shapes?.map(() => 0);
    this.morphTargetDictionary = shapes && Object.fromEntries(shapes.map(({ name }, i) => [name || String(i), i]));
  }

  /** Where a point of the geometry is, as seen from the mesh, with all that its other shapes do to it. */
  getVertexPosition(index: number, target: Vector3): Vector3 {
    const { geometry, morphTargetInfluences: influences } = this;
    const shapes = geometry.morphAttributes.position;
    target.fromBufferAttribute(geometry.attributes.position!, index);
    if (!shapes || !influences) return target;
    shift.set(0, 0, 0);
    for (let i = 0; i < shapes.length; i++) {
      const influence = influences[i];
      if (!influence) continue;
      there.fromBufferAttribute(shapes[i]!, index);
      shift.addScaledVector(geometry.morphTargetsRelative ? there : there.sub(target), influence);
    }
    return target.add(shift);
  }

  /** What a point has of any attribute, such as "normal", "uv" or "color", with all that the other shapes do to it. */
  getVertexAttribute<T extends Vector2 | Vector3 | Vector4>(name: string, index: number, target: T): T {
    const { geometry, morphTargetInfluences: influences } = this;
    const home = target.fromBufferAttribute(geometry.attributes[name]!, index).clone() as Vector3;
    const other = home.clone();
    geometry.morphAttributes[name]?.forEach((shape, i) => {
      if (!influences?.[i]) return;
      other.fromBufferAttribute(shape, index);
      (target as Vector3).addScaledVector(geometry.morphTargetsRelative ? other : other.sub(home), influences[i]);
    });
    return target;
  }

  /** Adds to `hits` every triangle that the ray goes through, seen from a side that is drawn. */
  override raycast(raycaster: Raycaster, hits: Intersection[]): void;
  override raycast(): void {}

  override copy(source: Mesh, recursive?: boolean): this {
    super.copy(source, recursive);
    this.morphTargetInfluences = source.morphTargetInfluences?.slice();
    this.morphTargetDictionary = source.morphTargetDictionary && { ...source.morphTargetDictionary };
    return this;
  }
}

letAim(Mesh.prototype);

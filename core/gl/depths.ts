import { MeshDepthMaterial } from "../materials/kinds.ts";
import type { Material } from "../materials/material.ts";
import type { Coat } from "./coats.ts";
import type { AnyMaterial } from "./library.ts";

/** What things throw their shadows with: a material that writes nothing but distances. */
export class Depths {
  /** How often something about the shadow of a material has become another. */
  private changes = 0;
  private readonly plain = new MeshDepthMaterial();
  private readonly wired = new MeshDepthMaterial({ wireframe: true });
  /** For whatever has holes, is lifted or is cut: one for each material, with its pictures. */
  private readonly holed = new WeakMap<Material, MeshDepthMaterial>();

  /** `coat` belongs to the material, and `own` to the thing if it has its own. */
  of(material: Material, coat: Coat, own: Material | undefined): Material {
    const { map, alphaMap, displacementMap: lift, wireframe } = material as AnyMaterial;
    if (!own && !coat.cut && !lift && !coat.planes) return wireframe ? this.wired : this.plain;
    let depth = own as AnyMaterial | undefined;
    if (!depth) {
      depth = this.holed.get(material) as AnyMaterial | undefined;
      if (!depth) this.holed.set(material, (depth = new MeshDepthMaterial()) as MeshDepthMaterial);
      if (depth.alphaTest !== coat.cut || depth.map !== map || depth.alphaMap !== alphaMap || depth.wireframe !== wireframe) this.changes++;
      else if (lift && (depth.displacementMap !== lift || depth.displacementScale !== coat.high || depth.displacementBias !== coat.low)) this.changes++;
    }
    // Holes in a leaf are holes in its shadow.
    depth.alphaTest = coat.cut;
    depth.map = map;
    depth.alphaMap = alphaMap;
    depth.wireframe = wireframe ?? false;
    depth.clippingPlanes = coat.planes;
    depth.clipIntersection = coat.crossed;
    if (!lift && !depth.displacementMap) return depth;
    depth.displacementMap = lift;
    depth.displacementScale = coat.high;
    depth.displacementBias = coat.low;
    return depth;
  }

  /** How many of those there have been since somebody last asked. */
  news(): number {
    const { changes } = this;
    this.changes = 0;
    return changes;
  }
}

import { Material, type MaterialParameters } from "./material.ts";
import { tells } from "./settings.ts";

export interface WiredParameters extends MaterialParameters {
  wireframe?: boolean;
  wireframeLinewidth?: number;
  wireframeLinecap?: CanvasLineCap;
  wireframeLinejoin?: CanvasLineJoin;
}

/** Whatever covers triangles, and can leave everything out but their edges. */
export abstract class Wired extends Material {
  static {
    tells(this, "wireframe");
    // They stand here once for all, because hardly anybody ever sets them.
    Object.assign(this.prototype, { wireframeLinewidth: 1, wireframeLinecap: "round", wireframeLinejoin: "round" });
  }

  /** Draws only the edges of the triangles, to see how something is made. */
  declare wireframe: boolean;
  protected _wireframe = false;
  /** Without effect, like the two below: a graphics card draws lines one pixel wide. */
  declare wireframeLinewidth: number;
  declare wireframeLinecap: CanvasLineCap;
  declare wireframeLinejoin: CanvasLineJoin;
}

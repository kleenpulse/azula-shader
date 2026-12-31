import { brought } from "../brought.ts";
import type { Mesh } from "./mesh.ts";
import { places } from "./places.ts";
import type { Intersection, Raycaster } from "./raycaster.ts";

/** How a mesh is met by a ray, unless somebody has given it another way. */
export function usual(this: Mesh, raycaster: Raycaster, hits: Intersection[]): void {
  brought.pickMesh!(this, raycaster, hits);
}
/** Whoever gets another way later on has to be heard. */
export function letAim(prototype: Mesh): void {
  Object.defineProperty(prototype, "raycast", {
    configurable: true,
    get: () => usual,
    set(this: Mesh, own: Mesh["raycast"]) {
      Object.defineProperty(this, "raycast", { value: own, writable: true, enumerable: true, configurable: true });
      if (this._line >= 0) places.shapes[this._line]!++;
    },
  });
}

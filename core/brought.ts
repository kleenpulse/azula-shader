import type { Groups } from "./gl/groups.ts";
import type { Skins } from "./gl/skins.ts";
import type { tilesOf } from "./gl/tiles.ts";
import type { pickCopies, pickMesh } from "./objects/pickmesh.ts";
import type { lobeTable } from "./shaders/areas.ts";

/**
 * Parts of the engine that only some kinds of things need. The file of such a kind puts its part in here, so a page that has none of that
 * kind does not have to load it. That file may arrive long after the renderer was made: look in here only when such a thing is there.
 */
export const brought: {
  /** With `PointLight`: the map on which all lamps have their shadows. */
  tilesOf?: typeof tilesOf;
  /** With `RectAreaLight`: how surfaces mirror a rectangle. */
  lobeTable?: typeof lobeTable;
  /** With `SkinnedMesh`: what the bones do. */
  skins?: Skins;
  /** With `UniformsGroup`: values that several shaders share. */
  Groups?: typeof Groups;
  /** With `Raycaster`: where a ray meets a mesh. */
  pickMesh?: typeof pickMesh;
  pickCopies?: typeof pickCopies;
} = {};

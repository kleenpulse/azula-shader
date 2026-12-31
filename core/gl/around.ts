import { LinearSRGBColorSpace, NoToneMapping, type ColorSpace, type ToneMapping } from "../constants.ts";
import type { Camera } from "../objects/camera.ts";
import type { Object3D } from "../objects/object3d.ts";
import type { Scene } from "../objects/scene.ts";
import type { Texture } from "../textures/texture.ts";
import { Lights } from "./lights.ts";
import type { Cutters } from "./planes.ts";
import type { Table } from "./table.ts";

/** Whatever has a say in how things look without being one of them. */
export interface Around extends Cutters {
  /** Another number for every picture, so that whatever is the same all through one picture is handed over only once. */
  picture: number;
  /** What was handed to the renderer, and the same if it is a real `Scene` with fog and surroundings. */
  root: Object3D;
  scene: Scene | null;
  camera: Camera;
  lights: Lights;
  /** What lights the scene from all sides, ready to be mirrored. */
  environment: Texture | null;
  /** In which numbers colours are written: those of a screen, or plain amounts of light. */
  space: ColorSpace;
  /** The curve that takes them there. Only what goes to the screen has one. */
  tone: ToneMapping;
  shadows: "none" | "hard" | "soft";
  /** Who is drawn, one after the other. */
  list: Table<Uint32Array>;
  /** The depth is written as a logarithm. */
  logDepth: boolean;
  /** Everything solid as it is seen from here, for glass to look through: see `Panes`. */
  behind: Texture | null;
  /** A shadow: nobody is told when something is drawn into it. */
  dark: boolean;
  /** Everything is drawn into tiles, each of which has a camera of its own: see `Tiles`. */
  tiled: boolean;
}

const noLights = new Lights();

/** For a shadow nothing counts but the shape of the thing. `local` says whether planes of single materials cut it. */
export const darkness = (picture: number, camera: Camera, list: Table<Uint32Array>, local: boolean, tiled: boolean): Around => ({
  picture,
  root: camera,
  scene: null,
  camera,
  lights: noLights,
  environment: null,
  space: LinearSRGBColorSpace,
  tone: NoToneMapping,
  shadows: "none",
  list,
  planes: [],
  local,
  logDepth: false,
  behind: null,
  dark: true,
  tiled,
});

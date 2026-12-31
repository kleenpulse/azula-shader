import type { areas } from "./areas.ts";
import { common } from "./common.ts";
import { cuts, reach } from "./cuts.ts";
import { finish } from "./finish.ts";
import { glass } from "./glass.ts";
import { helpers } from "./helpers.ts";
import { lights } from "./lights.ts";
import { maps } from "./maps.ts";
import { models } from "./models.ts";
import { normals } from "./normals.ts";
import { physical } from "./physical.ts";
import { shadows } from "./shadows.ts";
import { shape } from "./shape.ts";
import type { tiles } from "./tiles.ts";
import { tones } from "./tones.ts";

/** These come with the kinds of lights that need them. Until then there is nothing in their places. */
const later: Record<keyof typeof areas | keyof typeof tiles, string> = {
  area_lights_pars_fragment: "",
  area_lights_physical_pars_fragment: "",
  lamp_shadows_pars_fragment: "",
  tile_pars_vertex: "",
  tile_vertex: "",
  tile_pars_fragment: "",
  tile_fragment: "",
};

const pieces = {
  ...common,
  ...cuts,
  ...reach,
  ...shape,
  ...normals,
  ...maps,
  ...lights,
  ...models,
  ...physical,
  ...finish,
  ...glass,
  ...shadows,
  ...later,
  ...tones,
  ...helpers,
};

export type ShaderChunkName = keyof typeof pieces;

/**
 * The pieces that the shaders of all materials are made of, by the name that `#include <name>` calls them. Whatever is put in
 * the place of a piece goes into every shader that is built afterwards.
 */
export const ShaderChunk: Record<ShaderChunkName, string> = pieces;

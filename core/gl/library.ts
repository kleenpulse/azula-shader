import type {
  LineDashedMaterial,
  MeshLambertMaterial,
  MeshMatcapMaterial,
  MeshNormalMaterial,
  MeshPhongMaterial,
  MeshPhysicalMaterial,
  MeshToonMaterial,
  PointsMaterial,
  ShadowMaterial,
  SpriteMaterial,
} from "../materials/kinds.ts";
import type { Material } from "../materials/material.ts";
import type { ShaderMaterial } from "../materials/shader.ts";
import type { ShaderName } from "../shaders/lib.ts";

type Own<T> = Partial<Omit<T, keyof Material>>;
/** Any material at all. What a kind does not have is undefined. */
export type AnyMaterial = Material &
  Own<MeshPhysicalMaterial> &
  Own<MeshLambertMaterial> &
  Own<MeshPhongMaterial> &
  Own<MeshToonMaterial> &
  Own<MeshNormalMaterial> &
  Own<MeshMatcapMaterial> &
  Own<ShadowMaterial> &
  Own<LineDashedMaterial> &
  Own<PointsMaterial> &
  Own<SpriteMaterial> &
  Own<ShaderMaterial> & { isRawShaderMaterial?: boolean };

/**
 * Which of the engine's own shaders a material is drawn with. Lines have no name of their own there: an add-on for thick lines, which many
 * people use, puts its shader under `line`.
 */
export const LIBRARY: Record<string, ShaderName | undefined> = {
  MeshBasicMaterial: "basic",
  MeshLambertMaterial: "lambert",
  MeshPhongMaterial: "phong",
  MeshToonMaterial: "toon",
  MeshStandardMaterial: "standard",
  MeshPhysicalMaterial: "physical",
  MeshNormalMaterial: "normal",
  MeshMatcapMaterial: "matcap",
  ShadowMaterial: "shadow",
  MeshDepthMaterial: "depth",
  MeshDistanceMaterial: "depth",
  PointsMaterial: "points",
  SpriteMaterial: "sprite",
  LineBasicMaterial: "basic",
  LineDashedMaterial: "dashed",
};
/** How many `defines` they come with. One more has been added by somebody. */
export const DEFINES: Record<string, number> = { MeshStandardMaterial: 1, MeshPhysicalMaterial: 2, MeshToonMaterial: 1, MeshMatcapMaterial: 1 };

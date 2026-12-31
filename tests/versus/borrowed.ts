/**
 * Small scenes, each around one add-on of another engine. Nothing in them knows which engine it runs on: whatever the add-ons ask of it,
 * they have to find.
 */
import type { Play } from "./addons.ts";
import { files } from "./borrowed-files.ts";
import { films } from "./borrowed-films.ts";
import { shaped } from "./borrowed-shapes.ts";
import { things } from "./borrowed-things.ts";
import { glass } from "./glass.ts";
import { plain } from "./plain.ts";

export const SCENES: Record<string, Play> = { ...plain, ...glass, ...shaped, ...things, ...films, ...files };

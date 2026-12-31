/** Every file can be the first one that is loaded, and the two halves of the engine do not get in each other's way at its one door. */
import { expect, test } from "bun:test";
import { readdirSync } from "node:fs";
import { join } from "node:path";
import * as azula from "../azula/index.ts";
import * as core from "../core/index.ts";
import * as door from "../index.ts";

const folder = join(import.meta.dir, "..", "azula");
const files = readdirSync(folder).filter((file) => file.endsWith(".ts"));

test.concurrent.each(files)("%s loads first, in a process of its own", async (file) => {
  const { exited, stderr } = Bun.spawn([process.execPath, "-e", `await import(${JSON.stringify(join(folder, file))})`], { stderr: "pipe" });
  expect(await stderr.text()).toBe("");
  expect(await exited).toBe(0);
});

test("no name is in both halves, so nothing is missing at the door", () => {
  const names = Object.keys(azula);
  expect(names.filter((name) => name in core)).toEqual([]);
  expect(names.filter((name) => !(name in door))).toEqual([]);
});

/** What scenes and pages that exist already are built with. A name that goes away here stops them. */
const relied = [
  "again pack unpack createAssets Director bump clamp damp in2 inOut lerp out2 out3 plateau range rng smooth smoother wander",
  "COMMON FULLSCREEN NOISE createGovernor ago createMemory forget createMirror RINGS createRipples EQUIRECT backdrop bake defocus",
  "createSound createStage newPointer createTimeline CameraTrack aim STAY createTypeLayer defaultLook proper running measure ribbon words",
  "createShow startControls createClick setTypeface TYPE_STYLE silence",
].flatMap((line) => line.split(" "));

test("everything that others rely on is there", () => {
  expect(relied.filter((name) => !(name in azula))).toEqual([]);
});

/** Modules import each other in circles. Whichever is asked for first, no class may be needed before it is there. */
import { expect, test } from "bun:test";
import { readdirSync } from "node:fs";
import { join } from "node:path";

const core = join(import.meta.dir, "../core");
const files = ["", "gl", "materials", "shaders", "textures"].flatMap((folder) =>
  readdirSync(join(core, folder))
    .filter((file) => file.endsWith(".ts"))
    .map((file) => join(folder, file).replaceAll("\\", "/")),
);
/** A process starts in a tenth of a second, unless the machine is busy with something else. */
const PATIENCE = 60_000;

test.concurrent.each(files)(
  "%s can be the first to load",
  async (file) => {
    const { exited, stderr } = Bun.spawn([process.execPath, "-e", `await import(${JSON.stringify(join(core, file))})`], { stderr: "pipe" });
    expect(await stderr.text()).toBe("");
    expect(await exited).toBe(0);
  },
  PATIENCE,
);

/** A tool only sets to work when it is started itself. Loaded by a test or another tool, it stays quiet. */
import { expect, test } from "bun:test";
import { readdirSync } from "node:fs";
import { join } from "node:path";

const folder = join(import.meta.dir, "../tools");
/** A process starts in a tenth of a second, unless the machine is busy with something else. */
const PATIENCE = 60_000;

test.concurrent.each(readdirSync(folder))(
  "%s can be the first to load, and does nothing",
  async (file) => {
    const { exited, stdout, stderr } = Bun.spawn([process.execPath, "-e", `await import(${JSON.stringify(join(folder, file))})`], { stderr: "pipe" });
    expect((await stdout.text()) + (await stderr.text())).toBe("");
    // A server would keep it alive.
    expect(await exited).toBe(0);
  },
  PATIENCE,
);

/** Every file of the sound can be loaded first in a program, which is only true as long as none of them needs another one in a circle. */
import { expect, test } from "bun:test";
import { readdirSync } from "node:fs";
import { join } from "node:path";

const audio = join(import.meta.dir, "../core/audio");
const files = readdirSync(audio).filter((file) => file.endsWith(".ts"));

// Each of them is a process of its own, and a busy machine takes its time.
const PATIENCE = 60_000;
test.concurrent.each(files)(
  "%s can be the first to load",
  async (file) => {
    const load = `await import(${JSON.stringify(join(audio, file))})`;
    const { exited, stderr } = Bun.spawn([process.execPath, "-e", load], { stderr: "pipe" });
    expect(await stderr.text()).toBe("");
    expect(await exited).toBe(0);
  },
  PATIENCE,
);

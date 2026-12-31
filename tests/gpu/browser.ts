/**
 * Runs the checks of this folder without anybody watching: `bun run gpu`, or `bun run gpu shadow,glass` for those with one of these
 * words in their file or name. It opens /_gpu/ in the Chrome of this computer, which draws in software. So it needs no graphics card
 * and says nothing about one. BUN_CHROME_PATH names a Chrome that is not found by itself.
 */
import { serve } from "../../tools/dev.ts";
import type { Result } from "./frame.ts";

/** Longer than all checks take on a slow computer. A browser that hangs must not hold up everything else. */
const PATIENCE = 10 * 60_000;
/** How many seconds one check may take. Without a card a film in full HD needs more than the 20 that are usual. */
const EACH = 90;

const FLAGS = [
  "--use-angle=swiftshader",
  "--enable-unsafe-swiftshader",
  "--ignore-gpu-blocklist",
  // Chrome fetches quite a lot for a new profile, and none of it is of use here.
  "--disable-background-networking",
  "--disable-component-update",
  "--disable-sync",
  "--disable-features=OptimizationGuideModelDownloading,OptimizationHints",
];

const CARD = `(() => {
  const gl = document.createElement("canvas").getContext("webgl2");
  return gl ? String(gl.getParameter(gl.getExtension("WEBGL_debug_renderer_info")?.UNMASKED_RENDERER_WEBGL ?? gl.RENDERER)) : "none with WebGL2";
})()`;

async function check(only: string): Promise<boolean> {
  const { url, stop } = serve({ port: 4390 });
  // `url: false`: a Chrome that somebody is working with is left alone.
  const view = new Bun.WebView({ width: 1024, height: 768, backend: { type: "chrome", url: false, argv: FLAGS } });
  try {
    await view.navigate(`${url}_gpu/?stay&patience=${EACH}&only=${encodeURIComponent(only)}`);
    console.log(`Graphics card: ${await view.evaluate<string>(CARD)}`);
    const results = await Promise.race([view.evaluate<Result[]>("window.finished"), Bun.sleep(PATIENCE).then(() => null)]);
    if (!results) throw new Error(`The checks are still running after ${PATIENCE / 60_000} minutes.`);
    if (!results.length) throw new Error(`No check has "${only}" in its name.`);
    const bad = results.filter(({ pass }) => !pass);
    for (const { file, name, message } of bad) console.error(`FAILED: ${name} (${file})\n  ${message.replaceAll("\n", "\n  ")}`);
    const slow = results.toSorted((a, b) => b.ms - a.ms).slice(0, 5);
    console.log(`The slowest: ${slow.map(({ name, ms }) => `${name} ${(ms / 1000).toFixed(1)} s`).join(", ")}`);
    console.log(bad.length ? `${bad.length} of ${results.length} failed` : `All ${results.length} passed`);
    return !bad.length;
  } finally {
    view.close();
    await stop();
  }
}

if (import.meta.main) {
  const good = await check(process.argv[2] ?? "").catch((e: Error) => console.error(e.message));
  process.exit(good ? 0 : 1);
}

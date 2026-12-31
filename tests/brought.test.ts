import { expect, test } from "bun:test";
import { join } from "node:path";
import { gzipSync } from "bun";

const DOOR = join(import.meta.dir, "../index.ts").replaceAll("\\", "/");

/** What a page has to load that uses these names and nothing else, as a bundler puts it together. */
async function page(names: string[], small = false): Promise<string> {
  const made = await Bun.build({
    entrypoints: ["page.ts"],
    files: { "page.ts": `import { ${names.join(", ")} } from "${DOOR}"; console.log(${names.join(", ")});` },
    target: "browser",
    minify: small || { whitespace: true, syntax: true },
  });
  return made.outputs[0]!.text();
}

const LITTLE = ["WebGLRenderer", "Scene", "PerspectiveCamera", "Mesh", "BoxGeometry", "MeshStandardMaterial", "DirectionalLight"];
/** Who brings something along, and how one can see that it is there. */
const LUGGAGE: [who: string, what: RegExp][] = [
  ["PointLight", /class Tiles\b/],
  ["PointLight", /uniform highp sampler2DShadow lampShadows/],
  ["RectAreaLight", /function lobeTable\b/],
  ["RectAreaLight", /uniform sampler2D lobeTable/],
  ["SkinnedMesh", /class Skins\b/],
  ["UniformsGroup", /class Groups\b/],
  ["Raycaster", /function pickMesh\b/],
];

test("a page does not load what comes with things that it does not have", async () => {
  const little = await page(LITTLE);
  for (const [who, what] of LUGGAGE) expect(what.test(little), `${who} brings ${what}`).toBe(false);
});

test.each([...new Set(LUGGAGE.map(([who]) => who))])("%s brings along what it needs, and nothing else", async (who) => {
  const text = await page([...LITTLE, who]);
  for (const [other, what] of LUGGAGE) expect(what.test(text), `${other} brings ${what}`).toBe(other === who);
});

test("a small page stays small", async () => {
  const text = await page(LITTLE, true);
  expect(gzipSync(text).length).toBeLessThan(132_000);
});

/** During a handover a scene is left out only while nothing of it can be seen. */
import { expect, test } from "bun:test";
import { HANDOVER, KIND, visible } from "../azula/finish.ts";

const smoothstep = (a: number, b: number, x: number) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
/** How much of each scene the shader lets through. */
const share = {
  dark: (p: number) => (p < 0.5 ? [1 - p * 2, 0] : [0, p * 2 - 1]),
  white: (p: number) => [1 - smoothstep(0.35, 0.65, p), smoothstep(0.35, 0.65, p)],
};

test("the shader still blends as this file says", () => {
  expect(HANDOVER).toContain("uP < 0.5 ? a * (1.0 - uP * 2.0) : b * (uP * 2.0 - 1.0)");
  expect(HANDOVER).toContain("mix(a, b, smoothstep(0.35, 0.65, uP))");
});

test("what is left out has no share in the picture, and one scene is always drawn", () => {
  for (const how of ["dark", "white"] as const)
    for (let p = 0; p <= 1; p += 1 / 512) {
      const [a, b] = visible(how, p);
      const [ofA, ofB] = share[how](p);
      expect(a || ofA === 0).toBe(true);
      expect(b || ofB === 0).toBe(true);
      expect(a || b).toBe(true);
    }
});

test("every other handover needs both scenes all the time", () => {
  for (const how of Object.keys(KIND) as (keyof typeof KIND)[]) if (how !== "dark" && how !== "white") expect(visible(how, 0.2)).toEqual([true, true]);
});

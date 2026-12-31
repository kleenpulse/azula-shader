/** Lacquer, fuzz, films and brushed metal: few materials have any of it, so only those have numbers for it in the table. */
import { describe, expect, test } from "bun:test";
import { Coats, type Coat } from "../core/gl/coats.ts";
import type { State } from "../core/gl/state.ts";
import { BackSide, Color, MeshPhysicalMaterial, Texture, Vector2, type MeshPhysicalMaterialParameters } from "../core/index.ts";
import { FINE } from "./fine.ts";

/** Nothing is sent to a card here, so none is needed. */
const renderer = (): Coats => new Coats({} as WebGL2RenderingContext, {} as State, () => {});
const row = ({ home, row }: Coat): number[] => [...home.palette.numbers.subarray(row * 32, row * 32 + 32)];
/** The last eight numbers of a material: what it is covered with. */
const cover = (coat: Coat): number[] => row(coat).slice(24);
const made = (settings: MeshPhysicalMaterialParameters): Coat => renderer().of(new MeshPhysicalMaterial(settings));
const near = (numbers: number[], expected: number[]): void => expected.forEach((n, i) => expect(numbers[i]!).toBeCloseTo(n, 6));

describe("what lies on a surface", () => {
  test.each(Object.entries(FINE))("(%s) has a say in how it is drawn only as long as there is some of it", (much, names) => {
    for (const name of names.split(" ")) {
      for (const share of [0, 0.5]) {
        const coats = renderer();
        const [plain, changed] = [new MeshPhysicalMaterial({ [much]: share }), new MeshPhysicalMaterial({ [much]: share })];
        // Whoever knows how a coat is bent asks for a picture of that first.
        if (name === "clearcoatNormalScale") plain.clearcoatNormalMap = changed.clearcoatNormalMap = new Texture();
        const loose = changed as unknown as Record<string, unknown>;
        const value = loose[name];
        if (value instanceof Color) value.set(0xff8844);
        else if (value instanceof Vector2) value.set(3, 4);
        else loose[name] = value === null ? new Texture() : (value as number) + 1;
        const [one, other] = [coats.of(plain), coats.of(changed)];
        const same = one.kind === other.kind && row(one).join() === row(other).join();
        expect([name, share, same]).toEqual([name, share, share === 0]);
      }
    }
  });

  test.each(Object.values(FINE))("needs no shader of its own while there is none of it, also if something else is rare about the surface (%s)", (names) => {
    for (const name of names.split(" ")) {
      const coats = renderer();
      const lightMap = new Texture();
      const [plain, changed] = [new MeshPhysicalMaterial({ lightMap }), new MeshPhysicalMaterial({ lightMap })];
      const loose = changed as unknown as Record<string, unknown>;
      if (loose[name] === null) loose[name] = new Texture();
      expect([name, coats.of(changed).kind]).toEqual([name, coats.of(plain).kind]);
    }
  });

  test("is written down where the shaders look for it", () => {
    near(cover(made({ sheen: 0.5, sheenColor: new Color(1, 0.5, 0), sheenRoughness: 0.25 })), [0.5, 0.25, 0, 0.25]);
    const film = { iridescence: 0.5, iridescenceIOR: 1.75, iridescenceThicknessMinimum: 200, iridescenceThicknessMaximum: 600 };
    near(cover(made(film)).slice(4), [0.5, 1.75, 200, 600]);
    const brushed = { anisotropy: 0.5, anisotropyRotation: Math.PI / 6, clearcoatNormalScale: new Vector2(2, 3) };
    near(cover(made(brushed)).slice(4), [0.5 * Math.cos(Math.PI / 6), 0.25, 2, 3]);
    // Seen from behind, bumps are hollows.
    near(cover(made({ ...brushed, side: BackSide })).slice(6), [-2, -3]);
    near(cover(made({ diffuseRoughness: 0.5, retroreflectivity: 0.25, clearcoatNormalScale: new Vector2(2, 3) })).slice(4), [0.5, 0.25, 2, 3]);
  });

  test("is written down at once when only a number of it is another one", () => {
    const coats = renderer();
    const material = new MeshPhysicalMaterial({ sheen: 1, anisotropy: 1, clearcoat: 1, clearcoatNormalMap: new Texture() });
    const coat = coats.of(material);
    material.sheenColor.setRGB(0.25, 0.5, 0.75);
    material.sheenRoughness = 0.5;
    material.anisotropyRotation = Math.PI / 2;
    material.clearcoatNormalScale.y = 2;
    expect(coats.news).toEqual([]);
    near(cover(coat), [0.25, 0.5, 0.75, 0.5, 0, 1, 1, 2]);
  });

  test("leaves most materials as they are: with nothing on it, one is of the same kind as any other", () => {
    const coats = renderer();
    const [one, other] = [new MeshPhysicalMaterial(), new MeshPhysicalMaterial({ sheenColor: 0xff0000, iridescenceIOR: 2, anisotropyRotation: 1 })].map(
      (material) => coats.of(material),
    );
    expect([one!.rare, other!.rare, one!.kind === other!.kind]).toEqual([null, null, true]);
  });

  test("is too much for the table when something brushed has a film on it as well, so that is drawn alone", () => {
    const pictures = { clearcoat: 1, clearcoatNormalMap: new Texture() };
    const kinds = [{ iridescence: 1 }, { anisotropy: 1 }, pictures, { iridescence: 1, anisotropy: 1 }, { iridescence: 1, ...pictures }];
    expect(kinds.map((settings) => made(settings).kind >= 0)).toEqual([true, true, true, false, false]);
  });

  test("is too much as well when either of them has rough paint or shines back, but both of these fit in together with a bent coat", () => {
    const [clay, sign] = [{ diffuseRoughness: 1 }, { retroreflectivity: 1 }];
    const pictures = { clearcoat: 1, clearcoatNormalMap: new Texture() };
    expect([clay, sign, { ...clay, ...sign, ...pictures }].map((settings) => made(settings).kind >= 0)).toEqual([true, true, true]);
    for (const rough of [clay, sign]) for (const more of [{ iridescence: 1 }, { anisotropy: 1 }]) expect(made({ ...rough, ...more }).kind).toBeLessThan(0);
  });
});

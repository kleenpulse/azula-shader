/** Colour spaces, what a colour can do with them, and light from all around in nine colours. */
import { afterEach, describe, expect, spyOn, test } from "bun:test";
import { LinearSRGBColorSpace, NoColorSpace, SRGBColorSpace } from "../core/constants.ts";
import { MeshBasicMaterial } from "../core/materials/kinds.ts";
import { Color, LinearToSRGB, SRGBToLinear, type HSL } from "../core/math/color.ts";
import { ColorManagement } from "../core/math/colormanagement.ts";
import { SphericalHarmonics3 } from "../core/math/harmonics.ts";
import { Matrix3 } from "../core/math/matrix3.ts";
import { Vector3 } from "../core/math/vector3.ts";

const near = (numbers: readonly number[], digits = 9) => numbers.map((n) => expect.closeTo(n, digits));
const numbersOf = ({ r, g, b }: { r: number; g: number; b: number }) => [r, g, b];

afterEach(() => {
  ColorManagement.enabled = true;
  delete ColorManagement.spaces.swapped;
});

describe("the management of colours", () => {
  test("changes numbers from one space into another, in the colour itself", () => {
    const colour = new Color(0.5, 0.25, 1);
    expect(ColorManagement.workingToColorSpace(colour, SRGBColorSpace)).toBe(colour);
    expect(numbersOf(colour)).toEqual([0.5, 0.25, 1].map(LinearToSRGB));
    ColorManagement.colorSpaceToWorking(colour, SRGBColorSpace);
    expect(numbersOf(colour)).toEqual(near([0.5, 0.25, 1], 4));
  });
  test("leaves a colour alone when nobody has said which space it is in", () => {
    expect(numbersOf(ColorManagement.convert(new Color(0.5, 0.25, 1), NoColorSpace, SRGBColorSpace))).toEqual([0.5, 0.25, 1]);
    expect(ColorManagement.getTransfer(NoColorSpace)).toBe("linear");
  });
  test("knows how bright red, green and blue look", () => {
    expect(ColorManagement.getLuminanceCoefficients(new Vector3()).toArray()).toEqual([0.2126, 0.7152, 0.0722]);
    expect(ColorManagement.getPrimaries(SRGBColorSpace)).toBe(ColorManagement.getPrimaries(LinearSRGBColorSpace));
    expect([ColorManagement.getTransfer(SRGBColorSpace), ColorManagement.getToneMappingMode(SRGBColorSpace)]).toEqual(["srgb", "standard"]);
  });
  test("learns of another space, and then a colour can be read and written in it", () => {
    // Its red is our green, and the other way round.
    const swap = new Matrix3(0, 1, 0, 1, 0, 0, 0, 0, 1);
    const { toXYZ, fromXYZ, ...ours } = ColorManagement.spaces[LinearSRGBColorSpace]!;
    const swapped = { ...ours, primaries: [0.3, 0.6, 0.64, 0.33, 0.15, 0.06], toXYZ: toXYZ.clone().multiply(swap), fromXYZ: swap.clone().multiply(fromXYZ) };
    ColorManagement.define({ swapped });
    const colour = new Color().setRGB(1, 0.5, 0.25, "swapped");
    expect(numbersOf(colour)).toEqual(near([0.5, 1, 0.25], 5));
    expect(numbersOf(colour.getRGB({ r: 0, g: 0, b: 0 }, "swapped"))).toEqual(near([1, 0.5, 0.25], 5));
    expect(() => new Color().setRGB(1, 1, 1, "unheard of")).toThrow("unheard of");
  });
  test("always works in linear sRGB, and says so to whoever wants something else", () => {
    const warn = spyOn(console, "warn").mockImplementation(() => {});
    ColorManagement.workingColorSpace = "display-p3-linear";
    ColorManagement.workingColorSpace = LinearSRGBColorSpace;
    expect(ColorManagement.workingColorSpace).toBe(LinearSRGBColorSpace);
    expect(warn).toHaveBeenCalledTimes(1);
    warn.mockRestore();
  });
  test("converts nothing when it is switched off, also not for the colours of materials", () => {
    ColorManagement.enabled = false;
    const grey = [0x80 / 255, 0x80 / 255, 0x80 / 255];
    for (const colour of [new Color(0x808080), new Color("#808080"), new Color("grey"), new MeshBasicMaterial({ color: 0x808080 }).color]) {
      expect(numbersOf(colour)).toEqual(near(grey));
      expect(colour.getHexString()).toBe("808080");
      expect(colour.getStyle()).toBe("rgb(128,128,128)");
    }
    expect(new Color().setRGB(0.5, 0.5, 0.5, SRGBColorSpace).r).toBe(0.5);
    // Who asks for it by name still gets it.
    expect(new Color(0.5, 0.5, 0.5).convertSRGBToLinear().r).toBe(SRGBToLinear(0.5));
  });
});

describe("a colour", () => {
  test("is found by its name, and stays what it was when nobody knows the name", () => {
    const warn = spyOn(console, "warn").mockImplementation(() => {});
    const colour = new Color().setColorName("RebeccaPurple");
    expect(colour.getHexString()).toBe("663399");
    expect(colour.setColorName("#ff0000").getHexString()).toBe("663399");
    expect(warn).toHaveBeenCalledTimes(1);
    warn.mockRestore();
  });
  test("takes over another one bent for a screen, or straight again", () => {
    const other = { r: 0.5, g: 0.1, b: 1 };
    expect(numbersOf(new Color().copyLinearToSRGB(other))).toEqual(numbersOf(other).map(LinearToSRGB));
    expect(numbersOf(new Color().copySRGBToLinear(other))).toEqual(numbersOf(other).map(SRGBToLinear));
  });
  test("goes round the circle of hues, and not through grey", () => {
    const hsl = (colour: Color): HSL => colour.getHSL({ h: 0, s: 0, l: 0 });
    const red = () => new Color(1, 0, 0);
    expect(hsl(red().offsetHSL(0.25, -0.5, 0.1))).toEqual({ h: expect.closeTo(0.25, 9), s: expect.closeTo(0.5, 9), l: expect.closeTo(0.6, 9) });
    const middle = hsl(red().lerpHSL(new Color(0, 1, 0), 0.5));
    expect([middle.h, middle.s, middle.l]).toEqual(near([1 / 6, 1, 0.5]));
  });
  test("is made of a vector, and changed by a small matrix", () => {
    const colour = new Color().setFromVector3(new Vector3(1, 2, 3));
    expect(numbersOf(colour.applyMatrix3(new Matrix3(1, 0, 0, 0, 0, 1, 1, 1, 1)))).toEqual([1, 3, 6]);
  });
});

describe("light from all around in nine colours", () => {
  const up = new Vector3(0, 1, 0);
  const some = () => new SphericalHarmonics3().fromArray(Array.from({ length: 27 }, (_, i) => Math.sin(i + 1)));
  test("is the same on every side when only the first one is set", () => {
    const light = new SphericalHarmonics3();
    light.coefficients[0]!.set(1, 2, 3);
    const seen = light.getAt(up, new Vector3()).toArray();
    expect(seen).toEqual(near([0.282095, 0.56419, 0.846285]));
    expect(light.getAt(new Vector3(0.6, 0, -0.8), new Vector3()).toArray()).toEqual(near(seen));
    // A surface gets π times as much as comes from one direction, because its half of the sky is full of it.
    expect(light.getIrradianceAt(up, new Vector3()).x / seen[0]!).toBeCloseTo(Math.PI, 5);
  });
  test("falls most on what looks to the side it comes from", () => {
    const light = new SphericalHarmonics3();
    light.coefficients[1]!.setScalar(1);
    const on = (normal: Vector3) => light.getIrradianceAt(normal, new Vector3()).x;
    expect(on(up)).toBeGreaterThan(on(new Vector3(1, 0, 0)));
    expect(on(new Vector3(0, -1, 0))).toBeCloseTo(-on(up), 12);
  });
  test("is the sum of nine waves", () => {
    const normal = new Vector3(0.36, 0.48, 0.8);
    const waves: number[] = [];
    SphericalHarmonics3.getBasisAt(normal, waves);
    expect(waves).toHaveLength(9);
    const sum = waves.reduce((all, wave, i) => all.addScaledVector(some().coefficients[i]!, wave), new Vector3());
    expect(some().getAt(normal, new Vector3()).toArray()).toEqual(near(sum.toArray()));
  });
  test("can be added, scaled, blended, copied and written down", () => {
    const list = some().toArray();
    expect(list).toHaveLength(27);
    expect(some().add(some()).toArray()).toEqual(near(list.map((n) => 2 * n)));
    expect(some().addScaledSH(some(), 3).toArray()).toEqual(near(list.map((n) => 4 * n)));
    expect(some().scale(0.5).equals(some())).toBe(false);
    expect(some().lerp(new SphericalHarmonics3(), 0.25).toArray()).toEqual(near(list.map((n) => 0.75 * n)));
    const copy = some().clone();
    expect(copy.equals(some())).toBe(true);
    expect(copy.coefficients[0]).not.toBe(some().coefficients[0]);
    expect(copy.zero().toArray()).toEqual(list.map(() => 0));
    expect(new SphericalHarmonics3().set(some().coefficients).toArray([7], 1)).toEqual([7, ...list]);
  });
});

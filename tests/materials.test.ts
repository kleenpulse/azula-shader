/** Settings of surfaces: how they are given, what a copy takes over, and what it does not. */
import { afterEach, describe, expect, spyOn, test } from "bun:test";
import {
  AdditiveBlending,
  cloneUniforms,
  Color,
  DoubleSide,
  FrontSide,
  LinearSRGBColorSpace,
  LineBasicMaterial,
  LineDashedMaterial,
  Material,
  Matrix3,
  MeshBasicMaterial,
  MeshDepthMaterial,
  MeshLambertMaterial,
  MeshMatcapMaterial,
  MeshNormalMaterial,
  MeshPhongMaterial,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  MeshToonMaterial,
  NormalBlending,
  Plane,
  PointsMaterial,
  RawShaderMaterial,
  ShaderMaterial,
  ShadowMaterial,
  SpriteMaterial,
  SRGBColorSpace,
  Texture,
  Vector2,
  Vector3,
} from "../core/index.ts";
import { ColorManagement } from "../core/math/colormanagement.ts";

const warned = spyOn(console, "warn").mockImplementation(() => {});
afterEach(() => void warned.mockClear());

const kinds = [
  MeshBasicMaterial,
  MeshLambertMaterial,
  MeshPhongMaterial,
  MeshToonMaterial,
  MeshStandardMaterial,
  MeshPhysicalMaterial,
  MeshNormalMaterial,
  MeshMatcapMaterial,
  ShadowMaterial,
  MeshDepthMaterial,
  PointsMaterial,
  SpriteMaterial,
  LineBasicMaterial,
  LineDashedMaterial,
  ShaderMaterial,
  RawShaderMaterial,
];

test.each(kinds.map((Kind) => [Kind.name, Kind] as const))("%s says what it is, and so does its copy", (name, Kind) => {
  const material = new Kind();
  expect(material.type).toBe(name);
  expect((material as unknown as Record<string, unknown>)[`is${name}`]).toBe(true);
  // Sprites are mostly pictures with holes, and of a shadow the ground is seen as well.
  const transparent = Kind === SpriteMaterial || Kind === ShadowMaterial;
  expect([material.side, material.blending, material.opacity, material.transparent]).toEqual([FrontSide, NormalBlending, 1, transparent]);
  const copy = material.clone();
  expect(copy).toBeInstanceOf(Kind);
  expect(copy.id).not.toBe(material.id);
});

describe("giving settings", () => {
  test("a colour can be written in every usual way", () => {
    for (const color of [0xff8000, "#ff8000", "rgb(255, 128, 0)", new Color(0xff8000)]) expect(new MeshBasicMaterial({ color }).color.getHex()).toBe(0xff8000);
  });
  test("a colour and a pair of numbers are copied, a picture is not", () => {
    const [color, normalScale, map] = [new Color(1, 0, 0), new Vector2(2, 3), new Texture()];
    const material = new MeshStandardMaterial({ color, normalScale, map });
    color.set(0, 1, 0);
    normalScale.set(9, 9);
    expect(material.color.getHex()).toBe(0xff0000);
    expect(material.normalScale.toArray()).toEqual([2, 3]);
    expect(material.map).toBe(map);
  });
  test("a word that a material does not know is named, and the rest is taken", () => {
    const material = new MeshBasicMaterial({ roughness: 0.3, opacity: 0.5 } as object);
    expect(material.opacity).toBe(0.5);
    expect(warned.mock.calls.flat().join()).toContain('a MeshBasicMaterial has no "roughness"');
  });
  test("what is undefined changes nothing", () => {
    expect(new MeshBasicMaterial({ opacity: undefined, color: undefined }).opacity).toBe(1);
    expect(warned).not.toHaveBeenCalled();
  });
});

/** The numbers that three.js r188 begins with. */
describe("a new material", () => {
  test("shines and mirrors as in three.js", () => {
    const phong = new MeshPhongMaterial();
    expect([phong.specular.getHex(), phong.shininess, phong.specular.r]).toEqual([0x111111, 30, new Color(0x111111).r]);
    for (const { combine, reflectivity, refractionRatio, envMapIntensity } of [phong, new MeshLambertMaterial(), new MeshBasicMaterial()])
      expect([combine, reflectivity, refractionRatio, envMapIntensity]).toEqual([0, 1, 0.98, 1]);
  });
  test("lifts and bends nothing", () => {
    for (const Kind of [MeshLambertMaterial, MeshPhongMaterial, MeshToonMaterial, MeshStandardMaterial, MeshNormalMaterial, MeshMatcapMaterial]) {
      const { bumpMap, bumpScale, normalMapType, displacementMap, displacementScale, displacementBias } = new Kind();
      expect([bumpMap, bumpScale, normalMapType, displacementMap, displacementScale, displacementBias]).toEqual([null, 1, 0, null, 1, 0]);
    }
  });
  test("has nothing on it: no fuzz, no film, no lacquer and no lines", () => {
    const { sheen, sheenColor, sheenRoughness, iridescence, iridescenceIOR, iridescenceThicknessRange, ...rest } = everything(new MeshPhysicalMaterial());
    expect([sheen, (sheenColor as Color).getHex(), sheenRoughness]).toEqual([0, 0x000000, 1]);
    expect([iridescence, iridescenceIOR, iridescenceThicknessRange]).toEqual([0, 1.3, [100, 400]]);
    expect([rest.anisotropy, rest.anisotropyRotation, (rest.clearcoatNormalScale as Vector2).toArray()]).toEqual([0, 0, [1, 1]]);
    expect([rest.diffuseRoughness, rest.retroreflectivity]).toEqual([0, 0]);
    const maps = Object.keys(rest).filter((name) => /^[a-z]\w*Map$/.test(name));
    expect([maps.includes("sheenColorMap"), maps.filter((name) => rest[name] !== null)]).toEqual([true, []]);
  });
  test("of a shadow is black, and a dashed line has dashes three times as long as the gaps", () => {
    expect(new ShadowMaterial().color.getHex()).toBe(0x000000);
    const { scale, dashSize, gapSize } = new LineDashedMaterial();
    expect([scale, dashSize, gapSize]).toEqual([1, 3, 1]);
  });
  test("says what others ask about it", () => {
    expect([new MeshToonMaterial().defines, new MeshMatcapMaterial().defines]).toEqual([{ TOON: "" }, { MATCAP: "" }]);
    expect(new LineDashedMaterial()).toBeInstanceOf(LineBasicMaterial);
    expect([new LineDashedMaterial().isLineBasicMaterial, "fog" in new MeshNormalMaterial(), "envMap" in new MeshToonMaterial()]).toEqual([true, false, false]);
  });
});

/** Everything that a material has, under the names that everybody uses. */
function everything(material: Material): Record<string, unknown> {
  const all: Record<string, unknown> = {};
  for (const name in material) all[name] = material[name as keyof Material];
  if (material instanceof MeshPhysicalMaterial) all.iridescenceThicknessRange = material.iridescenceThicknessRange;
  return all;
}

describe("lines", () => {
  test("can be all that is drawn of what covers triangles", () => {
    for (const Kind of kinds) {
      const material = new Kind();
      const isWired = /^Mesh|ShaderMaterial$/.test(material.type);
      expect([material.type, "wireframe" in material]).toEqual([material.type, isWired]);
      if (isWired) expect(new MeshStandardMaterial({ wireframe: true }).clone().wireframe).toBe(true);
    }
  });
  test("may be asked to be thick, though a graphics card draws none that are", () => {
    const thick = { wireframeLinewidth: 3, wireframeLinecap: "butt", wireframeLinejoin: "bevel" } as const;
    const { wireframe, wireframeLinewidth, wireframeLinecap, wireframeLinejoin } = new MeshBasicMaterial();
    expect([wireframe, wireframeLinewidth, wireframeLinecap, wireframeLinejoin]).toEqual([false, 1, "round", "round"]);
    expect(new MeshBasicMaterial(thick).clone()).toMatchObject(thick);
    const { linewidth, linecap, linejoin } = new LineBasicMaterial();
    expect([linewidth, linecap, linejoin]).toEqual([1, "round", "round"]);
    expect(new LineDashedMaterial({ linewidth: 2, linecap: "square" }).clone()).toMatchObject({ linewidth: 2, linecap: "square" });
    expect(warned).not.toHaveBeenCalled();
  });
});

describe("a colour of a material", () => {
  afterEach(() => {
    ColorManagement.enabled = true;
    delete ColorManagement.spaces.swapped;
  });
  const written = (color: Color, space: string): number[] => color.setRGB(0.2, 0.4, 0.6, space).toArray();
  test("can be written in every colour space that somebody has made known, as any other colour can", () => {
    // Its red is our green, and the other way round.
    const swap = new Matrix3(0, 1, 0, 1, 0, 0, 0, 0, 1);
    const ours = ColorManagement.spaces[LinearSRGBColorSpace]!;
    const primaries = [0.3, 0.6, 0.64, 0.33, 0.15, 0.06];
    const swapped = { ...ours, primaries, toXYZ: ours.toXYZ.clone().multiply(swap), fromXYZ: swap.clone().multiply(ours.fromXYZ) };
    ColorManagement.define({ swapped });
    for (const space of [SRGBColorSpace, LinearSRGBColorSpace, "swapped"])
      expect([space, written(new MeshBasicMaterial().color, space)]).toEqual([space, written(new Color(), space)]);
    expect(written(new MeshBasicMaterial().color, "swapped")[0]!).toBeCloseTo(0.4, 5);
  });
  test("is taken as it is written when nobody wants colours to be converted", () => {
    ColorManagement.enabled = false;
    expect(written(new MeshBasicMaterial().color, SRGBColorSpace)).toEqual([0.2, 0.4, 0.6]);
  });
});

describe("a physical material", () => {
  test("can be told how much it mirrors instead of how much it slows light down", () => {
    const material = new MeshPhysicalMaterial();
    expect(material.reflectivity).toBeCloseTo(0.5, 10);
    material.reflectivity = 1;
    expect(material.ior).toBeCloseTo(1.4 / 0.6, 10);
    expect(new MeshPhysicalMaterial({ reflectivity: 0.25 }).ior).toBeCloseTo(1.1 / 0.9, 10);
    material.ior = 1;
    expect([material.reflectivity, material.clone().ior]).toEqual([0, 1]);
  });
  test("takes both ends of a film at once, as older code has them", () => {
    const material = new MeshPhysicalMaterial({ iridescenceThicknessRange: [200, 800], sheenColor: 0x336699, clearcoatNormalScale: new Vector2(2, 3) });
    expect([material.iridescenceThicknessMinimum, material.iridescenceThicknessMaximum]).toEqual([200, 800]);
    const copy = material.clone();
    expect([copy.iridescenceThicknessRange, copy.sheenColor.getHex(), copy.clearcoatNormalScale.toArray()]).toEqual([[200, 800], 0x336699, [2, 3]]);
    expect([copy.sheenColor === material.sheenColor, copy.clearcoatNormalScale === material.clearcoatNormalScale]).toEqual([false, false]);
    expect(warned).not.toHaveBeenCalled();
  });
});

describe("looking at a material from outside", () => {
  test.each(kinds.map((Kind) => [Kind.name, Kind] as const))("finds every setting of a %s under its usual name", (_, Kind) => {
    const material = new Kind();
    const names = new Set<string>();
    for (const name in material) names.add(name);
    const usual = ["side", "blending", "opacity", "transparent", "alphaTest", "depthTest", "visible", "version", "userData", "stencilWrite"];
    if ("map" in material) usual.push("map");
    if ("emissive" in material) usual.push("color", "emissive", "normalScale", "lightMap", "bumpMap", "displacementScale");
    expect(usual.filter((name) => !names.has(name) || !(name in material))).toEqual([]);
    // Whatever stands behind a name with a dash is the same thing.
    const loose = material as unknown as Record<string, unknown>;
    for (const name of names) if (names.has(`_${name}`)) expect([name, loose[`_${name}`]]).toEqual([name, loose[name]]);
  });
  test("finds its pictures in the list of all that it has", () => {
    const [map, normalMap] = [new Texture(), new Texture()];
    const pictures = Object.values(new MeshStandardMaterial({ map, normalMap })).filter((value) => value instanceof Texture);
    expect(new Set(pictures)).toEqual(new Set([map, normalMap]));
  });
  test("a new one can be made of all that another one has, and is not mixed up with it", () => {
    const from = new MeshStandardMaterial({ color: 0x336699, roughness: 0.3, map: new Texture(), side: DoubleSide });
    from.addEventListener("dispose", () => {});
    const made = new MeshStandardMaterial({ ...from });
    expect([made.color.getHex(), made.roughness, made.map, made.side]).toEqual([0x336699, 0.3, from.map, DoubleSide]);
    expect(made.color).not.toBe(from.color);
    expect([made.id === from.id, made.uuid === from.uuid]).toEqual([false, false]);
    expect(warned).not.toHaveBeenCalled();
  });
  test("its colours can be written down like any others", () => {
    const { color, normalScale } = new MeshStandardMaterial({ color: new Color(0.25, 0.5, 1) });
    expect(JSON.parse(JSON.stringify([color, normalScale]))).toEqual([color.getHex(), { x: 1, y: 1 }]);
  });
  test("it has a name that nothing else has, and always the same one", () => {
    const material = new MeshBasicMaterial();
    const { uuid } = material;
    expect(uuid).toMatch(/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/);
    expect([material.uuid === uuid, material.clone().uuid === uuid]).toEqual([true, false]);
  });
});

describe("copies", () => {
  test("take over every setting, with colours of their own and the same pictures", () => {
    const from = new MeshPhysicalMaterial({
      color: 0x336699,
      map: new Texture(),
      side: DoubleSide,
      blending: AdditiveBlending,
      clearcoat: 0.7,
      ior: 1.33,
      specularColor: 0x112233,
      transparent: true,
      userData: { of: ["glass"] },
      name: "lens",
    });
    from.defines.WAVY = 1;
    const copy = from.clone();
    expect([copy.side, copy.blending, copy.clearcoat, copy.ior, copy.transparent, copy.name]).toEqual([DoubleSide, AdditiveBlending, 0.7, 1.33, true, "lens"]);
    expect([copy.color.getHex(), copy.specularColor.getHex()]).toEqual([0x336699, 0x112233]);
    expect(copy.map).toBe(from.map);
    expect(copy.color).not.toBe(from.color);
    copy.defines.WAVY = 2;
    (copy.userData.of as string[]).push("water");
    expect(from.defines.WAVY).toBe(1);
    expect(from.userData).toEqual({ of: ["glass"] });
  });
  test("do not take over what belongs to one material alone", () => {
    const from = new MeshBasicMaterial();
    from.onBeforeCompile = () => {};
    from.customProgramCacheKey = () => "own";
    from.needsUpdate = true;
    const copy = from.clone();
    expect(copy.onBeforeCompile).toBe(Material.prototype.onBeforeCompile);
    expect(copy.customProgramCacheKey()).toBe("");
    expect(copy.version).toBe(0);
  });
  test("have planes of their own that cut them off", () => {
    const from = new MeshBasicMaterial({ clippingPlanes: [new Plane(new Vector3(0, 1, 0), 2)], stencilWrite: true, stencilRef: 3, blendColor: 0xff0000 });
    const copy = from.clone();
    from.clippingPlanes![0]!.constant = 9;
    expect([copy.clippingPlanes![0]!.constant, copy.stencilWrite, copy.stencilRef, copy.blendColor.getHex()]).toEqual([2, true, 3, 0xff0000]);
    expect(new MeshBasicMaterial().copy(new MeshBasicMaterial()).clippingPlanes).toBeNull();
  });
  test("of a shader have values of their own, but look at the same pictures", () => {
    const picture = new Texture();
    const from = new ShaderMaterial({
      uniforms: { at: { value: new Vector3(1, 2, 3) }, all: { value: [new Vector2(4, 5)] }, picture: { value: picture }, on: { value: true } },
    });
    const copy = from.clone();
    copy.uniforms.at!.value.set(0, 0, 0);
    copy.uniforms.all!.value[0].set(0, 0);
    expect(from.uniforms.at!.value.toArray()).toEqual([1, 2, 3]);
    expect(from.uniforms.all!.value[0].toArray()).toEqual([4, 5]);
    expect(copy.uniforms.picture!.value).toBe(picture);
    expect(cloneUniforms(from.uniforms).on).toEqual({ value: true });
    expect(cloneUniforms(from.uniforms).on).not.toBe(from.uniforms.on);
  });
});

describe("the shader of a material", () => {
  test("is told apart by the text of the hook, unless the material has a word of its own", () => {
    const material = new MeshStandardMaterial();
    expect(material.customProgramCacheKey()).toBe("");
    material.onBeforeCompile = (shader) => void shader.vertexShader;
    expect(material.customProgramCacheKey()).toContain("shader.vertexShader");
  });
  test("is asked for again when the material says so", () => {
    const material = new MeshStandardMaterial();
    material.needsUpdate = true;
    material.needsUpdate = false;
    expect(material.version).toBe(1);
  });
  test("is let go of when the material is", () => {
    const material = new MeshStandardMaterial();
    let gone = 0;
    material.addEventListener("dispose", ({ target }) => (gone += Number(target === material)));
    material.dispose();
    expect(gone).toBe(1);
  });
});

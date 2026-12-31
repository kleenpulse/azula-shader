/** Small things that code written for three.js reaches for: numbers with a name, values of a shader, and words on the console. */
import { afterAll, afterEach, expect, spyOn, test } from "bun:test";
import * as azula from "../core/index.ts";
import { Color, DataTexture, Uniform, UniformsUtils, Vector2, cloneUniforms, error, log, mergeUniforms, warn, warnOnce } from "../core/index.ts";

const names: Record<string, unknown> = azula;

test("a number with a name is the number that it is in three.js", () => {
  const numbers = {
    REVISION: "188",
    // Which sides are left out, how pictures are laid over each other, and which shadows are soft.
    CullFaceNone: 0,
    CullFaceBack: 1,
    CullFaceFront: 2,
    CullFaceFrontBack: 3,
    MultiplyOperation: 0,
    MixOperation: 1,
    AddOperation: 2,
    PCFShadowMap: 1,
    // Stencils.
    ZeroStencilOp: 0,
    KeepStencilOp: 7680,
    ReplaceStencilOp: 7681,
    IncrementStencilOp: 7682,
    DecrementStencilOp: 7683,
    IncrementWrapStencilOp: 34055,
    DecrementWrapStencilOp: 34056,
    InvertStencilOp: 5386,
    NeverStencilFunc: 512,
    LessStencilFunc: 513,
    EqualStencilFunc: 514,
    LessEqualStencilFunc: 515,
    GreaterStencilFunc: 516,
    NotEqualStencilFunc: 517,
    GreaterEqualStencilFunc: 518,
    AlwaysStencilFunc: 519,
    // Pictures.
    CubeRefractionMapping: 302,
    EquirectangularRefractionMapping: 304,
    NearestMipMapNearestFilter: 1004,
    NearestMipMapLinearFilter: 1005,
    LinearMipMapNearestFilter: 1007,
    LinearMipMapLinearFilter: 1008,
    LinearTransfer: "linear",
    SRGBTransfer: "srgb",
    // Triangles, depths and pictures of the depth.
    TrianglesDrawMode: 0,
    TriangleStripDrawMode: 1,
    TriangleFanDrawMode: 2,
    BasicDepthPacking: 3200,
    RGBADepthPacking: 3201,
    RGBDepthPacking: 3202,
    RGDepthPacking: 3203,
    WebGLCoordinateSystem: 2000,
    WebGPUCoordinateSystem: 2001,
  };
  expect(Object.fromEntries(Object.keys(numbers).map((name) => [name, names[name]]))).toEqual(numbers);
});

test("a packed format is the number that WebGL has for it", () => {
  const said = (pattern: RegExp) =>
    Object.keys(names)
      .filter((name) => pattern.test(name))
      .map((name) => names[name] as number)
      .sort();
  expect(said(/_S3TC_/)).toEqual([0x83f0, 0x83f1, 0x83f2, 0x83f3]);
  expect(said(/_PVRTC_/)).toEqual([0x8c00, 0x8c01, 0x8c02, 0x8c03]);
  expect(said(/_ETC1_/)).toEqual([0x8d64]);
  expect(said(/_ETC2_|_EAC_/)).toEqual([0x9270, 0x9271, 0x9272, 0x9273, 0x9274, 0x9278]);
  expect(said(/_ASTC_/)).toEqual(Array.from({ length: 14 }, (_, i) => 0x93b0 + i));
  expect(said(/_BPTC_/)).toEqual([0x8e8c, 0x8e8e, 0x8e8f]);
  expect(said(/_RGTC\d_/)).toEqual([0x8dbb, 0x8dbc, 0x8dbd, 0x8dbe]);
});

test("the values of a shader are copied, but not their pictures", () => {
  const picture = new DataTexture();
  const uniforms = { tint: { value: new Color("red") }, map: { value: picture }, places: { value: [new Vector2(1, 2)] }, strength: { value: 3 } };
  const copy = UniformsUtils.clone(uniforms) as typeof uniforms;
  expect([copy.tint.value === uniforms.tint.value, copy.tint.value.equals(uniforms.tint.value), copy.map.value === picture]).toEqual([false, true, true]);
  copy.places.value[0]!.x = 9;
  copy.strength.value = 4;
  expect([uniforms.places.value[0]!.x, uniforms.strength.value]).toEqual([1, 3]);
  expect([UniformsUtils.clone, UniformsUtils.merge]).toEqual([cloneUniforms, mergeUniforms]);
});

test("several lists of values become one, and the later one counts", () => {
  const [first, second] = [{ size: { value: 1 }, tint: { value: new Color("red") } }, { size: { value: 2 } }];
  const both = mergeUniforms([first, second]);
  expect([both.size!.value, Object.keys(both), both.tint!.value === first.tint.value]).toEqual([2, ["size", "tint"], false]);
  both.size!.value = 7;
  expect(second.size.value).toBe(2);
  // Add-ons ask for lists that may not be there.
  expect(mergeUniforms([undefined, second])).toEqual({ size: { value: 2 } });
});

test("a value can be copied by itself", () => {
  const [tint, map] = [new Uniform(new Color("red")), new Uniform(new DataTexture())];
  const copy = tint.clone();
  expect([copy instanceof Uniform, copy.value === tint.value, copy.value.equals(tint.value), map.clone().value === map.value]).toEqual([
    true,
    false,
    true,
    true,
  ]);
});

const [onLog, onWarn, onError] = (["log", "warn", "error"] as const).map((how) => spyOn(console, how).mockImplementation(() => {}));
afterEach(() => {
  for (const said of [onLog, onWarn, onError]) said!.mockClear();
});
afterAll(() => {
  for (const said of [onLog, onWarn, onError]) said!.mockRestore();
});

test("what an add-on has to say begins with the name of the engine", () => {
  const cause = new Error("no light");
  log("ready", 3);
  warn("too large:", { size: 9 });
  error(cause);
  expect([onLog, onWarn, onError].map((said) => said!.mock.lastCall)).toEqual([
    ["Azula.shader: ready", 3],
    ["Azula.shader: too large:", { size: 9 }],
    ["Azula.shader:", cause],
  ]);
});

test("what is wrong in every picture is told once", () => {
  for (let i = 0; i < 3; i++) warnOnce("the picture is", "too large");
  warnOnce("the picture is", "too small");
  expect(onWarn!.mock.calls).toEqual([
    ["Azula.shader: the picture is", "too large"],
    ["Azula.shader: the picture is", "too small"],
  ]);
});

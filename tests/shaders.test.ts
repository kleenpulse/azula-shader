/** What the graphics card is given to build: that every piece is found, every loop written out and every number put in. */
import { describe, expect, test } from "bun:test";
import { ACESFilmicToneMapping, GLSL3, HalfFloatType, LinearFilter, LinearSRGBColorSpace, NoToneMapping, RGFormat, SRGBColorSpace } from "../core/constants.ts";
import { LAMPS } from "../core/gl/lights.ts";
import type { Variant } from "../core/gl/variant.ts";
import { DataUtils } from "../core/math/index.ts";
import { assemble, dfgTable, ShaderChunk, ShaderLib, UniformsLib } from "../core/shaders/index.ts";

/** The plainest surface there is, with some things changed. */
const variant = (changes: Partial<Variant> = {}): Variant => ({
  name: "a surface",
  raw: false,
  glslVersion: null,
  defines: undefined,
  map: false,
  alphaMap: false,
  aoMap: false,
  emissiveMap: false,
  normalMap: false,
  roughnessMap: false,
  metalnessMap: false,
  envMap: 0,
  clearcoat: false,
  normals: true,
  tangents: false,
  vertexColors: false,
  vertexAlphas: false,
  instancing: false,
  instancingColor: false,
  crowd: false,
  coated: false,
  shapes: false,
  tiles: false,
  clips: false,
  skinning: false,
  morphing: false,
  morphNormals: false,
  flatShading: false,
  doubleSided: false,
  flipSided: false,
  fog: false,
  alphaTest: false,
  alphaToCoverage: false,
  opaque: true,
  premultipliedAlpha: false,
  sizeAttenuation: false,
  pointsUvs: false,
  shadows: false,
  hardShadows: false,
  dirLights: 0,
  dirLightShadows: 0,
  spotLights: 0,
  spotLightShadows: 0,
  pointLights: 0,
  hemiLights: 0,
  lamps: false,
  lampShadows: false,
  toneMapping: NoToneMapping,
  outputColorSpace: LinearSRGBColorSpace,
  ...changes,
});
/** With everything on that can be on at once. */
const rich = variant({
  map: "uv",
  alphaMap: "uv",
  aoMap: "uv1",
  emissiveMap: "uv",
  normalMap: "uv",
  roughnessMap: "uv2",
  metalnessMap: "uv",
  lightMap: "uv1",
  bumpMap: "uv",
  displacementMap: "uv2",
  specularMap: "uv",
  specularColorMap: "uv",
  specularIntensityMap: "uv",
  clearcoatMap: "uv",
  clearcoatNormalMap: "uv1",
  clearcoatRoughnessMap: "uv",
  sheenColorMap: "uv",
  sheenRoughnessMap: "uv",
  iridescenceMap: "uv",
  iridescenceThicknessMap: "uv",
  anisotropyMap: "uv",
  transmissionMap: "uv",
  thicknessMap: "uv",
  diffuseRoughnessMap: "uv",
  diffuseRoughness: true,
  retroreflectivity: true,
  sheen: true,
  iridescence: true,
  anisotropy: true,
  matcap: true,
  gradientMap: true,
  envMap: 6,
  clearcoat: true,
  tangents: true,
  vertexColors: true,
  vertexAlphas: true,
  instancing: true,
  instancingColor: true,
  doubleSided: true,
  fog: "exp2",
  alphaTest: true,
  shadows: true,
  cascades: true,
  dirLights: 2,
  dirLightShadows: 1,
  spotLights: 2,
  spotLightShadows: 2,
  pointLights: 1,
  hemiLights: 1,
  lamps: true,
  lampShadows: true,
  toneMapping: ACESFilmicToneMapping,
  outputColorSpace: SRGBColorSpace,
});
const names = Object.keys(ShaderLib) as (keyof typeof ShaderLib)[];

describe("putting a shader together", () => {
  test.each(names.flatMap((name) => [["plain", name, variant()] as const, ["rich", name, rich] as const]))(
    "%s %s: nothing is left to fill in",
    (_, name, v) => {
      const { vertexShader, fragmentShader } = ShaderLib[name];
      const { vertex, fragment } = assemble(v, vertexShader, fragmentShader);
      for (const text of [vertex, fragment]) {
        expect(text.startsWith("#version 300 es\n")).toBe(true);
        expect(text).not.toMatch(/#include|#pragma unroll|NUM_[A-Z_]*(LIGHT|SHADOW)|UNROLLED_LOOP_INDEX|undefined|\[object/);
        expect(text.split("{").length).toBe(text.split("}").length);
        expect(text.match(/^\s*#\s*if/gm)?.length).toBe(text.match(/^\s*#\s*endif/gm)?.length);
      }
    },
  );

  test("a piece may hold other pieces, and one that does not exist is named", () => {
    const { fragment } = assemble(variant(), "void main() {}", "#include <common>\n  #include <fog_pars_fragment>\nvoid main() {}");
    expect(fragment).toContain(ShaderChunk.common);
    expect(() => assemble(variant(), "#include <nothing_like_it>", "")).toThrow("nothing_like_it");
  });

  test("a loop over the lights is written out", () => {
    const loop = `#pragma unroll_loop_start
    for ( int i = 0; i < NUM_POINT_LIGHTS; i ++ ) { a += lamps[ i ] * weight[i]; b = UNROLLED_LOOP_INDEX; }
    #pragma unroll_loop_end`;
    const { fragment } = assemble(variant({ pointLights: 2 }), "", loop);
    const written = fragment.slice(fragment.lastIndexOf("a +=") - 80).replace(/\s+/g, " ");
    expect(written).toContain("a += lamps[ 0 ] * weight[ 0 ]; b = 0; a += lamps[ 1 ] * weight[ 1 ]; b = 1;");
    expect(assemble(variant(), "", loop).fragment).not.toContain("lamps");
  });

  test("words of one's own that only look like a number of lights stay", () => {
    expect(assemble(variant(), "", "int NUM_STEPS = 3;").fragment).toContain("int NUM_STEPS = 3;");
  });

  test("a raw shader gets its version and its defines, and nothing else", () => {
    const own = { STEPS: 4, OFF: false };
    expect(assemble(variant({ raw: true, glslVersion: GLSL3, defines: own }), "a", "b")).toEqual({
      vertex: "#version 300 es\n#define STEPS 4\na",
      fragment: "#version 300 es\n#define STEPS 4\nb",
    });
    expect(assemble(variant({ raw: true }), "a", "b").vertex).toBe("a");
  });

  test("a shader that names its own output does not get another one", () => {
    expect(assemble(variant(), "", "").fragment).toContain("#define gl_FragColor pc_fragColor");
    expect(assemble(variant({ glslVersion: GLSL3 }), "", "").fragment).not.toContain("pc_fragColor");
  });

  test("only what is read is asked of a geometry", () => {
    const { vertex } = assemble(variant(), "", "");
    for (const always of ["vec3 position", "vec3 normal", "vec2 uv"]) expect(vertex).toContain(`attribute ${always};`);
    for (const sometimes of ["uv1", "uv2", "uv3", "tangent", "color", "instanceMatrix", "instanceColor"])
      expect(vertex).not.toMatch(new RegExp(`attribute \\w+ ${sometimes};`));
    const more = assemble(rich, "", "").vertex;
    for (const word of ["vec2 uv1", "vec2 uv2", "vec4 tangent", "vec4 color", "mat4 instanceMatrix", "vec3 instanceColor"])
      expect(more).toContain(`attribute ${word};`);
    expect(more).not.toContain("attribute vec2 uv3;");
  });

  test("colours are written for the screen or as plain light", () => {
    expect(assemble(variant({ outputColorSpace: SRGBColorSpace }), "", "").fragment).toContain("return sRGBTransferOETF( value );");
    expect(assemble(variant(), "", "").fragment).toContain("return value;");
  });

  test("the copies of the surroundings are counted from 0", () => {
    expect(assemble(variant({ envMap: 6 }), "", "").fragment).toContain("#define ENVMAP_MAX_LOD 5.0\n");
    expect(assemble(variant(), "", "").fragment).not.toContain("ENVMAP");
  });
});

/** Scenes cut into the shaders of materials in `onBeforeCompile`, by these words. A shader without one of them would quietly stay as it is. */
describe("the places where scenes cut in", () => {
  const everywhere = [
    "common",
    "fog_pars_fragment",
    "map_fragment",
    "color_fragment",
    "opaque_fragment",
    "colorspace_fragment",
    "fog_fragment",
    "premultiplied_alpha_fragment",
  ];
  const lit = [
    "normal_fragment_begin",
    "normal_fragment_maps",
    "emissivemap_fragment",
    "lights_fragment_begin",
    "lights_fragment_maps",
    "lights_fragment_end",
    "aomap_fragment",
    "shadowmap_pars_fragment",
  ];
  const points = [
    "common",
    "uv_vertex",
    "beginnormal_vertex",
    "defaultnormal_vertex",
    "normal_vertex",
    "begin_vertex",
    "project_vertex",
    "worldpos_vertex",
    "shadowmap_vertex",
    "fog_vertex",
  ];
  test.each([
    ["basic", everywhere],
    ["lambert", [...everywhere, ...lit, "lights_lambert_pars_fragment", "lights_lambert_fragment"]],
    ["phong", [...everywhere, ...lit, "bsdfs", "specularmap_fragment", "envmap_fragment", "lights_phong_pars_fragment", "lights_phong_fragment"]],
    ["toon", [...everywhere, ...lit, "gradientmap_pars_fragment", "lights_toon_pars_fragment", "lights_toon_fragment"]],
    [
      "standard",
      [
        ...everywhere,
        ...lit,
        "roughnessmap_fragment",
        "metalnessmap_fragment",
        "clearcoat_normal_fragment_maps",
        "lights_physical_fragment",
        "lights_physical_pars_fragment",
      ],
    ],
  ] as const)("%s: in the fragment shader", (name, pieces) => {
    for (const piece of pieces) expect(ShaderLib[name].fragmentShader).toContain(`#include <${piece}>`);
  });
  test.each(["lambert", "phong", "toon", "standard", "physical"] as const)("%s: in the vertex shader", (name) => {
    for (const piece of points) expect(ShaderLib[name].vertexShader).toContain(`#include <${piece}>`);
    expect(ShaderLib[name].vertexShader).toContain("void main() {");
  });
  test("in the loop over the lights", () => {
    for (const words of [
      "getDirectionalLightInfo( directionalLight, directLight );",
      "getSpotLightInfo( spotLight, geometryPosition, directLight );",
      "getShadow( directionalShadowMap[ i ], directionalLightShadow.shadowMapSize, directionalLightShadow.shadowIntensity, directionalLightShadow.shadowBias, directionalLightShadow.shadowRadius, vDirectionalShadowCoord[ i ] )",
      "getShadow( spotShadowMap[ i ], spotLightShadow.shadowMapSize, spotLightShadow.shadowIntensity, ",
    ])
      expect(ShaderChunk.lights_fragment_begin).toContain(words);
  });
});

describe("the values that the shaders read", () => {
  /** What the renderer hands to every shader by itself. */
  const OWN = [
    "modelMatrix",
    "modelViewMatrix",
    "projectionMatrix",
    "viewMatrix",
    "normalMatrix",
    "cameraPosition",
    "isOrthographic",
    "toneMappingExposure",
    "receiveShadow",
    "logDepthBufFC",
    "clippingPlanes",
  ];
  /** The tables that it keeps on the card. */
  const TABLES = ["lampTable", "lampList", "lampShadows", "tintTable"];

  test.each(names)("%s: each has somebody who sets it", (name) => {
    const { vertexShader, fragmentShader } = ShaderLib[name];
    // The standard shader is the physical one with a part of it switched off.
    const { uniforms } = ShaderLib[name === "standard" ? "physical" : name];
    const maps = Object.fromEntries(
      Object.entries(rich)
        .filter(([key]) => /map$/i.test(key) && !(key in uniforms))
        .map(([key]) => [key, false]),
    );
    const { vertex, fragment } = assemble({ ...rich, ...maps, envMap: "envMap" in uniforms ? 6 : 0 }, vertexShader, fragmentShader);
    const read = [...`${vertex}${fragment}`.matchAll(/^\s*uniform\s+(?:(?:highp|mediump|lowp)\s+)?\w+\s+(\w+)/gm)].map(([, word]) => word!);
    // Of maps that it cannot have, a shader still holds the lines that move them, but switched off.
    const off = Object.keys(maps).map((map) => `${map}Transform`);
    if (!("envMap" in uniforms)) off.push("refractionRatio");
    if (!("displacementMap" in uniforms)) off.push("displacementMap", "displacementScale", "displacementBias");
    const known = new Set([...Object.keys(uniforms), ...OWN, ...TABLES, ...LAMPS, ...off]);
    expect(read.filter((word) => !known.has(word))).toEqual([]);
    expect(read.length).toBeGreaterThan(OWN.length);
  });

  test("those of the lights are the ones that the renderer fills in", () => {
    expect(Object.keys(UniformsLib.lights).sort()).toEqual([...LAMPS].sort());
  });
});

/** How much a surface mirrors, by roughness and angle. The numbers in the corners and in the first row are those of three.js r188. */
describe("the table of mirroring", () => {
  const table = dfgTable();
  const at = (x: number, y: number) => [0, 1].map((k) => DataUtils.fromHalfFloat((table.image.data as Uint16Array)[(y * 16 + x) * 2 + k]!));

  test("is made once, as a small smooth picture", () => {
    expect(dfgTable()).toBe(table);
    expect([table.image.width, table.image.height, table.format, table.type]).toEqual([16, 16, RGFormat, HalfFloatType]);
    expect([table.magFilter, table.minFilter]).toEqual([LinearFilter, LinearFilter]);
    expect(table.version).toBeGreaterThan(0);
  });
  test("holds the right shares", () => {
    const scale = [
      0.14709, 0.16553, 0.24438, 0.37085, 0.49683, 0.60205, 0.68408, 0.74609, 0.79053, 0.82227, 0.84326, 0.85645, 0.86328, 0.86572, 0.86426, 0.85986,
    ];
    const shift = [
      0.85205, 0.7876, 0.63867, 0.51953, 0.41553, 0.32642, 0.25391, 0.19751, 0.1543, 0.12164, 0.09698, 0.07843, 0.06439, 0.05371, 0.04544, 0.03903,
    ];
    for (let x = 0; x < 16; x++) {
      expect(at(x, 0)[0]!).toBeCloseTo(scale[x]!, 4);
      expect(at(x, 0)[1]!).toBeCloseTo(shift[x]!, 4);
    }
    expect(at(15, 15)[0]!).toBeCloseTo(0.34521, 4);
    // Nothing mirrors more light than it gets.
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) expect(at(x, y)[0]! + at(x, y)[1]!).toBeLessThan(1.001);
  });
});

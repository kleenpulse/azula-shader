import { GLSL3, SRGBColorSpace, type ColorSpace, type ToneMapping } from "../constants.ts";
import type { Variant } from "../gl/variant.ts";
import { ShaderChunk } from "./chunk.ts";
import { coat, first, looked, place } from "./crowd.ts";
import { ALL_MAPS, loud } from "./maps.ts";
import { CAMERA_OF_TILE } from "./tiles.ts";

const line = (yes: boolean, text: string): string => (yes ? `${text}\n` : "");
const define = (yes: boolean, name: string, value: unknown = ""): string => line(yes, `#define ${name} ${value}`);

/** Shaders are written in the words of WebGL1, which most of them are found in. These are the words of WebGL2 for them. */
const VERTEX_WORDS = `#define attribute in
#define varying out
#define texture2D texture
`;
const FRAGMENT_WORDS = `#define varying in
#define gl_FragDepthEXT gl_FragDepth
#define texture2D texture
#define textureCube texture
#define texture2DProj textureProj
#define texture2DLodEXT textureLod
#define texture2DProjLodEXT textureProjLod
#define textureCubeLodEXT textureLod
#define texture2DGradEXT textureGrad
#define texture2DProjGradEXT textureProjGrad
#define textureCubeGradEXT textureGrad
`;
/** What a fragment shader writes to, unless it says itself what that is. */
const ONE_PICTURE = `layout(location = 0) out highp vec4 pc_fragColor;
#define gl_FragColor pc_fragColor
`;

const SAMPLERS = ["", "i", "u"].flatMap((kind) => ["2D", "3D", "Cube", "2DArray"].map((shape) => `${kind}sampler${shape}`));
const PRECISION = ["float", "int", ...SAMPLERS, "sampler2DShadow", "samplerCubeShadow", "sampler2DArrayShadow"]
  .map((type) => `precision highp ${type};\n`)
  .join("");

/** Rec. 709: how bright a colour looks. */
const LUMINANCE = "float luminance( const in vec3 rgb ) { return dot( vec3( 0.2126, 0.7152, 0.0722 ), rgb ); }\n";

const CURVES: Record<ToneMapping, string> = { 0: "", 1: "Linear", 2: "Reinhard", 3: "Cineon", 4: "ACESFilmic", 5: "Custom", 6: "AgX", 7: "Neutral" };
/** The curve that light goes through on its way to the screen, by the name that `tonemapping_fragment` calls it. */
const curve = (tone: ToneMapping): string =>
  line(
    tone !== 0,
    `#define TONE_MAPPING${ShaderChunk.tonemapping_pars_fragment}vec3 toneMapping( vec3 color ) { return ${CURVES[tone]}ToneMapping( color ); }`,
  );
/** What becomes of a colour at the very end: into the numbers that a screen wants, or into a texture as it is. And the curve before that. */
export const ending = (space: ColorSpace, tone: ToneMapping): string =>
  `${ShaderChunk.colorspace_pars_fragment}vec4 linearToOutputTexel( vec4 value ) { return ${space === SRGBColorSpace ? "sRGBTransferOETF( value )" : "value"}; }\n${curve(tone)}`;

const BLENDED = ["MULTIPLY", "MIX", "ADD"];

const own = (v: Variant): string =>
  Object.entries(v.defines ?? {})
    .map(([name, value]) => define(value !== false, name, value))
    .join("");

/** What both shaders have to know about the surface, the thing it is on and the scene. */
function facts(v: Variant): string {
  return (
    define(v.fog !== false, "USE_FOG") +
    define(v.fog === "exp2", "FOG_EXP2") +
    ALL_MAPS.map((map) => define(!!v[map], `USE_${loud(map)}`)).join("") +
    define(v.normalMap !== false, `USE_NORMALMAP_${v.objectSpace ? "OBJECT" : "TANGENT"}SPACE`) +
    define(v.envMap > 0 || !!v.mirror, "USE_ENVMAP") +
    line(!!v.mirror, `#define ENVMAP_TYPE_CUBE\n#define ENVMAP_MODE_${String(v.mirror).toUpperCase()}\n#define ENVMAP_BLENDING_${BLENDED[v.combine ?? 0]}`) +
    define(!!v.sharp, "ENVMAP_SHARP") +
    define(!!v.sheen, "USE_SHEEN") +
    define(!!v.iridescence, "USE_IRIDESCENCE") +
    define(!!v.anisotropy, "USE_ANISOTROPY") +
    define(!!v.transmission, "USE_TRANSMISSION") +
    define(!!v.dispersion, "USE_DISPERSION") +
    define(!!v.diffuseRoughness, "USE_DIFFUSE_ROUGHNESS") +
    define(!!v.retroreflectivity, "USE_RETROREFLECTION") +
    define(hasTangents(v), "USE_TANGENT") +
    define(v.vertexAlphas, "USE_COLOR_ALPHA") +
    define(v.pointsUvs, "USE_POINTS_UV") +
    define(v.flatShading, "FLAT_SHADED") +
    define(v.doubleSided, "DOUBLE_SIDED") +
    define(v.flipSided, "FLIP_SIDED") +
    define(v.tiles, "USE_TILES") +
    define(v.clips, "CLIP_TILES") +
    define(!!v.hashed, "USE_ALPHAHASH") +
    define(!!v.logDepth, "USE_LOGARITHMIC_DEPTH_BUFFER") +
    define(v.shadows, "USE_SHADOWMAP") +
    define(v.shadows && v.hardShadows, "SHADOWMAP_TYPE_BASIC") +
    define(v.shadows && !!v.cascades, "USE_CASCADES")
  );
}
const hasTangents = (v: Variant): boolean => v.tangents && !v.flatShading && ((v.normalMap !== false && !v.objectSpace) || !!v.anisotropy);

const CAMERA = `uniform mat4 projectionMatrix;
uniform mat4 viewMatrix;
uniform vec3 cameraPosition;
`;
/** Where a single thing is. */
const ALONE = `uniform mat4 modelMatrix;
uniform mat4 modelViewMatrix;
uniform mat3 normalMatrix;
`;

/** What the other shapes of a mesh do to a point: to where it is, or with 1 to its normal. See `Morphs`. */
const MORPH = `uniform highp sampler2D morphTable;
uniform vec2 morphs[ 64 ];
uniform int morphCount;
uniform int morphPoints;
vec3 morphShift( const in int kind ) {
  vec3 sum = vec3( 0.0 );
  for ( int i = 0; i < morphCount; i ++ ) {
    int at = ( int( morphs[ i ].x ) * 2 + kind ) * morphPoints + gl_VertexID;
    sum += texelFetch( morphTable, ivec2( at & 1023, at >> 10 ), 0 ).xyz * morphs[ i ].y;
  }
  return sum;
}
`;

/** `coats` are the places of its material that the other shader wants to know. */
function vertexHead(v: Variant, coats: string[]): string {
  // Further sets are declared only where a map is read with them, so that a shader of one's own may declare them itself.
  const reads = (uv: string): boolean => ALL_MAPS.some((map) => v[map] === uv);
  return (
    VERTEX_WORDS +
    PRECISION +
    own(v) +
    facts(v) +
    ALL_MAPS.map((map) => define(!!v[map], `${loud(map)}_UV`, v[map])).join("") +
    define(v.instancing, "USE_INSTANCING") +
    define(v.instancingColor, "USE_INSTANCING_COLOR") +
    define(!!v.tinted, "USE_BATCHING_COLOR") +
    define(v.normals, "HAS_NORMAL") +
    define(v.vertexColors, "USE_COLOR") +
    define(v.sizeAttenuation, "USE_SIZEATTENUATION") +
    define(v.skinning, "USE_SKINNING") +
    define(v.morphing, "USE_MORPHTARGETS") +
    define(v.morphing && v.morphNormals, "USE_MORPHNORMALS") +
    `${v.tiles ? CAMERA_OF_TILE : CAMERA}uniform bool isOrthographic;
${v.crowd ? place(v, coats) : ALONE}attribute vec3 position;
attribute vec3 normal;
attribute vec2 uv;
` +
    ["uv1", "uv2", "uv3"].map((uv) => line(reads(uv), `attribute vec2 ${uv};`)).join("") +
    line(hasTangents(v), "attribute vec4 tangent;") +
    line(v.morphing, MORPH) +
    line(v.vertexColors, `attribute ${v.vertexAlphas ? "vec4" : "vec3"} color;`) +
    line(v.instancing, "attribute mat4 instanceMatrix;") +
    line(v.instancingColor, "attribute vec3 instanceColor;")
  );
}

function fragmentHead(v: Variant): string {
  return (
    line(v.glslVersion !== GLSL3, ONE_PICTURE) +
    FRAGMENT_WORDS +
    PRECISION +
    own(v) +
    facts(v) +
    define(v.envMap > 0, "ENVMAP_TYPE_PMREM") +
    define(v.envMap > 0, "ENVMAP_MAX_LOD", `${v.envMap - 1}.0`) +
    define(v.clearcoat, "USE_CLEARCOAT") +
    define(!!v.matcap, "USE_MATCAP") +
    define(!!v.gradientMap, "USE_GRADIENTMAP") +
    define(v.vertexColors || v.instancingColor || !!v.tinted, "USE_COLOR") +
    define(v.alphaTest, "USE_ALPHATEST") +
    define(v.alphaToCoverage, "ALPHA_TO_COVERAGE") +
    define(v.premultipliedAlpha, "PREMULTIPLIED_ALPHA") +
    define(v.opaque, "OPAQUE") +
    define(!!v.dithering, "DITHERING") +
    define(v.lamps, "USE_LAMPS") +
    define(v.lampShadows, "USE_LAMP_SHADOWS") +
    define(!!v.probes, "USE_LIGHT_PROBES") +
    `uniform mat4 viewMatrix;
uniform vec3 cameraPosition;
uniform bool isOrthographic;
` +
    ending(v.outputColorSpace, v.toneMapping) +
    LUMINANCE
  );
}

const include = (text: string): string =>
  text.replace(/^[ \t]*#include +<([\w./]+)>/gm, (_, name: string) => {
    const piece = (ShaderChunk as Record<string, string | undefined>)[name];
    if (piece === undefined) throw new Error(`A shader asks for #include <${name}>, but there is no piece of that name.`);
    return include(piece);
  });

/** A list of lights or shadow maps can only be read with a fixed number, so a loop over them is written out. */
const unroll = (text: string): string =>
  text.replace(
    /#pragma unroll_loop_start\s+for\s*\(\s*int\s+i\s*=\s*(\d+)\s*;\s*i\s*<\s*(\d+)\s*;\s*i\s*\+\+\s*\)\s*{([\s\S]+?)}\s+#pragma unroll_loop_end/g,
    (_, from: string, to: string, body: string) => {
      let all = "";
      for (let i = Number(from); i < Number(to); i++) all += body.replace(/\[\s*i\s*\]/g, `[ ${i} ]`).replaceAll("UNROLLED_LOOP_INDEX", String(i));
      return all;
    },
  );

/** Shaders from elsewhere count these too, and there are never any of them. */
const NONE = Object.fromEntries(["SUN_LIGHTS", "SUN_LIGHT_SHADOWS", "POINT_LIGHT_SHADOWS", "LIGHT_PROBES"].map((name) => [`NUM_${name}`, 0]));

type Coated = ReturnType<typeof coat>;

/** Makes the texts that the graphics card gets: what every shader may rely on in front, then the shader with everything filled in. */
export function assemble(variant: Variant, vertexShader: string, fragmentShader: string): { vertex: string; fragment: string } {
  const { spotLightMaps: slides = 0, spotLightShadowsWithMaps: both = 0 } = variant;
  const counts: Record<string, number> = {
    ...NONE,
    NUM_DIR_LIGHTS: variant.dirLights,
    NUM_DIR_LIGHT_SHADOWS: variant.dirLightShadows,
    NUM_SPOT_LIGHTS: variant.spotLights,
    NUM_SPOT_LIGHT_SHADOWS: variant.spotLightShadows,
    NUM_SPOT_LIGHT_MAPS: slides,
    NUM_SPOT_LIGHT_SHADOWS_WITH_MAPS: both,
    // Of so many it has to be known where on their picture or their shadow a point is.
    NUM_SPOT_LIGHT_COORDS: variant.shadows || slides ? variant.spotLightShadows + slides - both : 0,
    NUM_POINT_LIGHTS: variant.pointLights,
    NUM_HEMI_LIGHTS: variant.hemiLights,
    NUM_RECT_AREA_LIGHTS: variant.areaLights ?? 0,
    NUM_CLIPPING_PLANES: variant.planes ?? 0,
    UNION_CLIPPING_PLANES: (variant.planes ?? 0) - (variant.crossed ?? 0),
  };
  const fill = (text: string): string => unroll(include(text).replace(/\b(?:NUM|UNION)_[A-Z_]+\b/g, (name) => String(counts[name] ?? name)));
  const version = variant.raw ? variant.glslVersion : GLSL3;
  const head = version ? `#version ${version}\n` : "";
  if (variant.raw) return { vertex: head + own(variant) + fill(vertexShader), fragment: head + own(variant) + fill(fragmentShader) };
  // Many things that differ in the numbers of their materials: whatever would be a uniform is looked up.
  const [points, surface] = [vertexShader, fragmentShader].map((text) => (variant.coated ? coat(fill(text)) : { text: fill(text), reads: [], fill: "" })) as [
    Coated,
    Coated,
  ];
  const reads = [...new Set([...points.reads, ...surface.reads])].sort();
  const wants =
    line(variant.shapes, "#extension GL_ANGLE_multi_draw : require\n#define MANY_SHAPES") +
    line(variant.clips, "#extension GL_ANGLE_clip_cull_distance : require");
  return {
    vertex: head + wants + vertexHead(variant, reads) + (variant.crowd ? first(points.text, `standInPlace();${points.fill}`) : points.text),
    fragment: head + fragmentHead(variant) + (variant.coated ? looked(reads) + first(surface.text, surface.fill) : surface.text),
  };
}

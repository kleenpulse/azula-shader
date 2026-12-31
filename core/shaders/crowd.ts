import { TILE } from "../gl/ledger.ts";
import type { Variant } from "../gl/variant.ts";

/**
 * Where a thing is, when many of them are drawn in one go. The renderer has a list of all that are drawn, with the lines in which the
 * place and the material of each are written (see `Places` and `Coats`). From that come the same three matrices that a single thing
 * is handed as uniforms, under the same names. With `MANY_SHAPES` the list also says where the things of each shape begin. With
 * `USE_SKINNING` every point has a place of its own, which is what its bones make of it: see `Skins`. With `USE_BATCHING_COLOR` each
 * thing has a colour of its own: see `Tints`.
 */
const PLACE = /* glsl */ `
uniform highp sampler2D placeTable;
uniform highp usampler2D crowdList;
uniform int crowdAt;
#ifndef USE_TILES
  uniform vec3 cameraRest;
#endif
#ifdef USE_SKINNING
  uniform highp sampler2D boneTable;
  attribute vec4 skinIndex;
  attribute vec4 skinWeight;
#endif
#ifdef USE_BATCHING_COLOR
  uniform highp sampler2D tintTable;
  vec4 batchingColor;
#endif
mat4 modelMatrix;
mat4 modelViewMatrix;
mat3 normalMatrix;
void standInPlace() {
#ifdef MANY_SHAPES
  int begin = crowdAt + gl_DrawID;
  int number = int( texelFetch( crowdList, ivec2( begin & 1023, begin >> 10 ), 0 ).x ) + gl_InstanceID;
#else
  int number = crowdAt + gl_InstanceID;
#endif
  uvec2 lines = texelFetch( crowdList, ivec2( number & 1023, number >> 10 ), 0 ).xy;
#ifdef USE_TILES
  lookFromTile( int( lines.y >> ${TILE}u ) );
  lines.y &= ${(1 << TILE) - 1}u;
#endif
#ifdef USE_BATCHING_COLOR
  batchingColor = texelFetch( tintTable, ivec2( int( lines.x ) & 1023, int( lines.x ) >> 10 ), 0 );
#endif
  int first = int( lines.x ) * 4;
  ivec2 at = ivec2( first & 1023, first >> 10 );
  vec4 a = texelFetch( placeTable, at, 0 );
  vec4 b = texelFetch( placeTable, at + ivec2( 1, 0 ), 0 );
  vec4 c = texelFetch( placeTable, at + ivec2( 2, 0 ), 0 );
  vec4 rest = texelFetch( placeTable, at + ivec2( 3, 0 ), 0 );
  vec3 middle = vec3( a.w, b.w, c.w );
  // Large numbers first, so that small steps are not lost far from where the world begins.
  vec3 way = ( middle - cameraPosition ) + ( rest.xyz - cameraRest );
#ifdef USE_SKINNING
  vec4 u = vec4( 0.0 ), v = vec4( 0.0 ), w = vec4( 0.0 );
  for ( int i = 0; i < 4; i ++ ) {
    if ( skinWeight[ i ] == 0.0 ) continue;
    int bone = int( rest.w ) + int( skinIndex[ i ] );
    ivec2 row = ivec2( ( bone % 341 ) * 3, bone / 341 );
    u += texelFetch( boneTable, row, 0 ) * skinWeight[ i ];
    v += texelFetch( boneTable, row + ivec2( 1, 0 ), 0 ) * skinWeight[ i ];
    w += texelFetch( boneTable, row + ivec2( 2, 0 ), 0 ) * skinWeight[ i ];
  }
  a.xyz = vec3( u.x, v.x, w.x );
  b.xyz = vec3( u.y, v.y, w.y );
  c.xyz = vec3( u.z, v.z, w.z );
  // The bones say where the point is as seen from the middle.
  vec3 shift = vec3( u.w, v.w, w.w );
  middle += shift;
  way += shift;
#endif
  modelMatrix = mat4( vec4( a.xyz, 0.0 ), vec4( b.xyz, 0.0 ), vec4( c.xyz, 0.0 ), vec4( middle, 1.0 ) );
  mat3 turn = mat3( viewMatrix );
  vec3 x = turn * a.xyz, y = turn * b.xyz, z = turn * c.xyz;
  modelViewMatrix = mat4( vec4( x, 0.0 ), vec4( y, 0.0 ), vec4( z, 0.0 ), vec4( turn * way, 1.0 ) );
  // The inverse transpose, column by column.
  vec3 yz = cross( y, z );
  float size = dot( x, yz );
  normalMatrix = mat3( yz, cross( z, x ), cross( x, y ) ) * ( size == 0.0 ? 1.0 : 1.0 / size );
`;

/** The numbers in which materials of one kind may differ, with their places in the line of a material. See `Palette.put`. No kind has two of one place. */
const COAT: Record<string, string> = {
  diffuse: "0.rgb",
  color: "0.rgb",
  opacity: "0.a",
  emissive: "1.rgb",
  roughness: "1.a",
  metalness: "2.r",
  // Nothing that is lit has one.
  rotation: "2.r",
  alphaTest: "2.g",
  aoMapIntensity: "2.b",
  clearcoat: "2.a",
  normalScale: "3.rg",
  clearcoatRoughness: "3.b",
  ior: "3.a",
  specularColor: "4.rgb",
  specularIntensity: "4.a",
  specular: "4.rgb",
  shininess: "4.a",
  lightMapIntensity: "5.r",
  displacementScale: "5.g",
  displacementBias: "5.b",
  bumpScale: "5.a",
  scale: "5.r",
  dashSize: "5.g",
  totalSize: "5.b",
  sheenColor: "6.rgb",
  sheenRoughness: "6.a",
  // Something with a film on it is not brushed as well, nor is its paint rough, or it is drawn alone.
  iridescence: "7.r",
  iridescenceIOR: "7.g",
  iridescenceThicknessMinimum: "7.b",
  iridescenceThicknessMaximum: "7.a",
  anisotropyVector: "7.rg",
  diffuseRoughness: "7.r",
  retroreflectivity: "7.g",
  clearcoatNormalScale: "7.ba",
};

/** The beginning of a vertex shader that draws many things. `reads` are the places of its material that it needs itself or that the other shader wants. */
export const place = (v: Variant, reads: string[]): string =>
  (v.coated ? `uniform highp sampler2D coatTable;\n${looked(reads)}` : "") +
  PLACE +
  (v.coated
    ? `  int coat = int( lines.y ) * 8;
  ivec2 line = ivec2( coat & 1023, coat >> 10 );
${reads.map((n) => `  vCoat${n} = texelFetch( coatTable, line + ivec2( ${n}, 0 ), 0 );\n`).join("")}`
    : "") +
  "}\n";

/** Runs something before anything else that a shader does. */
export const first = (text: string, call: string): string => text.replace(/\bvoid\s+main\s*\(\s*(?:void\s*)?\)\s*\{/, `$&\n  ${call}`);

/** What the vertex shader has looked up for the other one. */
export const looked = (reads: string[]): string => reads.map((n) => `flat varying vec4 vCoat${n};\n`).join("");

/**
 * Makes a shader read the numbers of its material from what the vertex shader has looked up, instead of from uniforms. They keep their
 * names. Says which places of a material it reads, and what has to be done for that before anything else.
 */
export function coat(text: string): { text: string; reads: string[]; fill: string } {
  const reads = new Set<string>();
  let fill = "";
  const plain = text.replace(/^([ \t]*)uniform (float|vec2|vec3) (\w+);/gm, (all: string, space: string, type: string, name: string) => {
    const where = COAT[name];
    if (!where) return all;
    reads.add(where[0]!);
    // The line may be switched off by an #ifdef, and then there is nothing to fill in.
    fill += `\n#ifdef COAT_${name}\n  COAT_${name}\n#endif`;
    return `${space}${type} ${name};\n#define COAT_${name} ${name} = vCoat${where};`;
  });
  return { text: plain, reads: [...reads], fill: `${fill}\n` };
}

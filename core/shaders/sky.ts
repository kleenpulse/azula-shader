import type { ColorSpace, ToneMapping } from "../constants.ts";
import { ShaderChunk } from "./chunk.ts";
import { ending } from "./program.ts";

/** One large triangle that covers the whole picture. What lies outside is cut off. */
export const SKY_VERTEX = /* glsl */ `#version 300 es
precision highp float;
uniform mat3 way;
out vec3 vWay;
void main() {
  vec2 corner = vec2( gl_VertexID & 1, gl_VertexID >> 1 ) * 4.0 - 1.0;
  vWay = way * vec3( corner, 1.0 );
  gl_Position = vec4( corner, 1.0, 1.0 );
}
`;

/** How each kind of picture is read. */
export const SKIES = {
  /** A picture that fills the view. */
  flat: /* glsl */ `
uniform sampler2D picture;
vec4 sky() { return texture( picture, vWay.xy ); }
`,
  /** Six pictures round the world. */
  cube: /* glsl */ `
uniform samplerCube picture;
vec4 sky() { return texture( picture, vWay ); }
`,
  /** Six pictures that have been made ready to be mirrored: each smaller copy of them is out of focus some more. */
  ready: /* glsl */ `
uniform samplerCube picture;
uniform float copy;
vec4 sky() { return textureLod( picture, vWay, copy ); }
`,
  /** One picture of the whole world round, as maps show the globe. It is read as it is, so nothing of it is lost. */
  round: /* glsl */ `
uniform sampler2D picture;
vec4 texel( ivec2 at, ivec2 size ) {
  return texelFetch( picture, ivec2( ( at.x + size.x ) % size.x, clamp( at.y, 0, size.y - 1 ) ), 0 );
}
vec4 look( vec3 to ) {
  vec2 at = equirectUv( normalize( to ) );
  ivec2 size = textureSize( picture, 0 );
  vec2 p = at * vec2( size ) - 0.5;
  if ( p.x > 0.0 && p.x < float( size.x - 1 ) ) return textureLod( picture, at, 0.0 );
  // Where its two ends meet, the card does not know what comes next.
  ivec2 i = ivec2( floor( p ) );
  vec2 f = fract( p );
  return mix(
    mix( texel( i, size ), texel( i + ivec2( 1, 0 ), size ), f.x ),
    mix( texel( i + ivec2( 0, 1 ), size ), texel( i + ivec2( 1, 1 ), size ), f.x ),
    f.y
  );
}
vec4 sky() {
  // Four looks for each point, so that a small sun does not sparkle when the picture is finer than the screen.
  vec3 to = normalize( vWay );
  vec3 dx = dFdx( to ) * 0.25, dy = dFdy( to ) * 0.25;
  return ( look( to - dx - dy ) + look( to + dx - dy ) + look( to - dx + dy ) + look( to + dx + dy ) ) * 0.25;
}
`,
};

/** The shader for one kind of picture, for a screen or for a texture that keeps all light. */
export const skyFragment = (kind: keyof typeof SKIES, space: ColorSpace, tone: ToneMapping): string => `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
precision highp samplerCube;
in vec3 vWay;
uniform float intensity;
layout(location = 0) out highp vec4 colour;
${ShaderChunk.common}${ending(space, tone)}${SKIES[kind]}
void main() {
  colour = sky();
  colour.rgb *= intensity;
  ${tone ? "colour.rgb = toneMapping( colour.rgb );" : ""}
  colour = linearToOutputTexel( colour );
}
`;

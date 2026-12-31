import { Matrix3 } from "../math/matrix3.ts";

/** The point farthest away in the direction of each corner: the box or ball that carries a sky is never in front of anything. */
const AROUND = /* glsl */ `
varying vec3 vWorldDirection;
#include <common>
void main() {
  vWorldDirection = transformDirection( position, modelMatrix );
  #include <begin_vertex>
  #include <project_vertex>
  gl_Position.z = gl_Position.w;
}
`;
const END = /* glsl */ `
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

/**
 * Skies for whoever hangs one up by hand, as a box or a ball with a `ShaderMaterial`. The engine itself does not need them: see
 * `scene.background` and `backdrop()`.
 */
export const skies = {
  /** One picture that fills the view. */
  background: {
    uniforms: { uvTransform: { value: new Matrix3() }, t2D: { value: null }, backgroundIntensity: { value: 1 } },
    vertexShader: /* glsl */ `
varying vec2 vUv;
uniform mat3 uvTransform;
void main() {
  vUv = ( uvTransform * vec3( uv, 1.0 ) ).xy;
  gl_Position = vec4( position.xy, 1.0, 1.0 );
}
`,
    fragmentShader: /* glsl */ `
uniform sampler2D t2D;
uniform float backgroundIntensity;
varying vec2 vUv;
void main() {
  gl_FragColor = texture2D( t2D, vUv );
  gl_FragColor.rgb *= backgroundIntensity;${END}`,
  },
  /** Six pictures, or what has been made ready to be mirrored from them. Only that can be shown out of focus. */
  backgroundCube: {
    uniforms: { envMap: { value: null }, backgroundBlurriness: { value: 0 }, backgroundIntensity: { value: 1 }, backgroundRotation: { value: new Matrix3() } },
    vertexShader: AROUND,
    fragmentShader: /* glsl */ `
uniform samplerCube envMap;
uniform float backgroundBlurriness;
uniform float backgroundIntensity;
uniform mat3 backgroundRotation;
varying vec3 vWorldDirection;
void main() {
  float last = log2( float( textureSize( envMap, 0 ).x ) );
  gl_FragColor = textureLod( envMap, backgroundRotation * vWorldDirection, last * backgroundBlurriness * ( 2.0 - backgroundBlurriness ) );
  gl_FragColor.rgb *= backgroundIntensity;${END}`,
  },
  /** Six pictures. They are taken by somebody who looks at the cube from outside, so left and right are the other way round. */
  cube: {
    uniforms: { tCube: { value: null }, tFlip: { value: -1 }, opacity: { value: 1 } },
    vertexShader: AROUND,
    fragmentShader: /* glsl */ `
uniform samplerCube tCube;
uniform float tFlip;
uniform float opacity;
varying vec3 vWorldDirection;
void main() {
  gl_FragColor = textureCube( tCube, vec3( tFlip * vWorldDirection.x, vWorldDirection.yz ) );
  gl_FragColor.a *= opacity;${END}`,
  },
  /** One picture of the whole world round, as maps show the globe. */
  equirect: {
    uniforms: { tEquirect: { value: null } },
    vertexShader: AROUND,
    fragmentShader: /* glsl */ `
uniform sampler2D tEquirect;
varying vec3 vWorldDirection;
#include <common>
void main() {
  gl_FragColor = texture2D( tEquirect, equirectUv( normalize( vWorldDirection ) ) );${END}`,
  },
};

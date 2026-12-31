import {
  AdditiveBlending,
  BackSide,
  Color,
  IcosahedronGeometry,
  InstancedBufferGeometry,
  Mesh,
  Scene,
  ShaderMaterial,
  Vector2,
  type IUniform,
  type PerspectiveCamera,
  type WebGLRenderer,
  type WebGLRenderTarget,
} from "../core/index.ts";
import type { Look } from "./types.ts";

/** How bright the air has to be so that anybody would see it. A lamp without an end is followed only as far as that. */
const FAINT = 0.002;

/**
 * Every lamp in the table is a ball that its light fills, or what comes close to one. Only the far sides are drawn, so it does no harm to
 * stand in it. What the table says about the lamp is looked up here, once for all the points of the picture.
 */
const VERT = /* glsl */ `
uniform highp sampler2D lampTable;
uniform float uThick;
uniform int uLooks;
flat varying vec4 vSpot;
flat varying vec4 vGlow;
flat varying vec4 vCone;
flat varying ivec4 vShadow;
flat varying vec4 vRange;
flat varying vec4 vTile;
#include <lamp_shadows_pars_fragment>
void main() {
  ivec2 at = ivec2( ( gl_InstanceID & 255 ) * 4, gl_InstanceID >> 8 );
  vSpot = texelFetch( lampTable, at, 0 );
  vGlow = texelFetch( lampTable, at + ivec2( 1, 0 ), 0 );
  vCone = texelFetch( lampTable, at + ivec2( 2, 0 ), 0 );
  float seen = max( vGlow.r, max( vGlow.g, vGlow.b ) ) * uThick / ${(4 * FAINT).toFixed(4)};
  float reach = vSpot.w > 0.0 ? min( vSpot.w, seen ) : seen;
  vSpot.w = reach;
  LampShadow lampShadow = getLampShadowInfo( gl_InstanceID );
  // What is small in the picture is seen well enough with fewer looks.
  vShadow = ivec4( lampShadow.row, clamp( int( ceil( float( uLooks ) * reach * 1.6 / max( length( vSpot.xyz ), reach ) ) ), 2, uLooks ) );
  vRange = lampShadow.range;
  vTile = lampShadow.tile;
  gl_Position = projectionMatrix * vec4( vSpot.xyz + position * reach, 1.0 );
  // Nothing is too far away for the picture.
  gl_Position.z = 0.0;
}
`;

/**
 * How much light of one lamp the air sends to the eye on the way to what is seen there. Along a line of sight it grows and falls like
 * 1 / (h² + x²), where h is how far the line passes from the lamp. That part is known exactly. So the looks are spread evenly over the
 * angle at the lamp, where every one of them counts as much as the next, and only ask for what else there is: shadows, the end of the
 * light, and how thick the mist is. Kulla and Fajardo, "Importance Sampling Techniques for Path Tracing in Participating Media" (2012).
 */
const FRAG = /* glsl */ `
uniform highp sampler2D tDepth;
uniform highp sampler2D lampTable;
uniform vec2 uNearFar;
uniform vec2 uInvProj;
uniform vec2 uTexel;
uniform float uThick;
uniform float uHeight;
uniform float uTime;
flat varying vec4 vSpot;
flat varying vec4 vGlow;
flat varying vec4 vCone;
flat varying ivec4 vShadow;
flat varying vec4 vRange;
flat varying vec4 vTile;
#include <lamp_shadows_pars_fragment>
void main() {
  vec2 uv = gl_FragCoord.xy * uTexel;
  vec3 ray = vec3( ( uv * 2.0 - 1.0 ) * uInvProj, - 1.0 );
  float slant = length( ray );
  ray /= slant;
  // Where the line of sight comes nearest to the lamp, and where it enters and leaves its light.
  float middle = dot( vSpot.xyz, ray );
  float h2 = max( dot( vSpot.xyz, vSpot.xyz ) - middle * middle, 0.0 );
  float half2 = vSpot.w * vSpot.w - h2;
  if ( half2 <= 0.0 ) discard;
  float z = textureLod( tDepth, uv, 0.0 ).x * 2.0 - 1.0;
  float deep = 2.0 * uNearFar.x * uNearFar.y / ( uNearFar.y + uNearFar.x - z * ( uNearFar.y - uNearFar.x ) );
  float start = max( middle - sqrt( half2 ), 0.0 );
  float end = min( middle + sqrt( half2 ), deep * slant );
  if ( end <= start ) discard;
  // No lamp is only a point.
  float h = sqrt( h2 + 0.01 );
  float angle = atan( ( start - middle ) / h );
  float turn = atan( ( end - middle ) / h ) - angle;
  float grain = fract( 52.9829189 * fract( dot( gl_FragCoord.xy, vec2( 0.06711056, 0.00583715 ) ) ) );
  LampShadow lampShadow = LampShadow( vShadow.xyz, vRange, vTile );
  float sum = 0.0;
  for ( int i = 0; i < vShadow.w; i ++ ) {
    float x = h * tan( angle + turn * ( float( i ) + grain ) / float( vShadow.w ) );
    vec3 p = ray * ( middle + x );
    vec3 way = vSpot.xyz - p;
    float away = length( way );
    way /= max( away, 1e-4 );
    float share = away / vSpot.w;
    share *= share;
    share = max( 1.0 - share * share, 0.0 );
    float inCone = clamp( dot( way, vCone.xyz ) + vCone.w, 0.0, 1.0 );
    float tall = max( cameraPosition.y + dot( viewMatrix[ 1 ].xyz, p ), 0.0 );
    // Mist throws most of the light on in the direction in which it came: Henyey and Greenstein (1941), with g = 0.4.
    float side = 1.16 - 0.8 * dot( way, ray );
    float light = share * share * inCone * inCone * ( 3.0 - 2.0 * inCone ) * exp( - tall / uHeight ) * 0.84 / ( side * sqrt( side ) );
    if ( vGlow.w != 2.0 ) light *= pow( max( away, 0.1 ), 2.0 - vGlow.w );
    if ( light > 0.0 ) sum += light * getLampShadowInAir( lampShadow, - away * way );
  }
  // It hangs in wisps that drift slowly: waves that bend each other, because real noise would cost more than all the rest.
  vec3 wisp = cameraPosition + ( vec4( ray * clamp( middle, start, end ), 0.0 ) * viewMatrix ).xyz;
  float drift = sin( wisp.x * 0.7 + uTime * 0.11 + 1.7 * sin( wisp.z * 0.53 - uTime * 0.07 ) );
  float thick = uThick * ( 1.0 + 0.45 * drift * sin( wisp.z * 0.81 + wisp.y * 1.9 - uTime * 0.09 + 1.3 * sin( wisp.x * 0.37 + wisp.y ) ) );
  gl_FragColor = vec4( vGlow.rgb * ( sum / float( vShadow.w ) * turn / h * thick / 12.5663706 ), 1.0 );
}
`;

export interface Mist {
  /** Draws the light that hangs in the air after a scene with lamps. Says whether there is any. */
  draw(camera: PerspectiveCamera, target: WebGLRenderTarget, look: Look, life: number, quality: number): boolean;
}

/** `depth` are the values with which the other passes find out how far away something is. */
export function createMist(renderer: WebGLRenderer, depth: Record<string, IUniform>): Mist {
  const shape = new InstancedBufferGeometry().copy(new IcosahedronGeometry(1.071, 1));
  const material = new ShaderMaterial({
    vertexShader: VERT,
    fragmentShader: FRAG,
    defines: { USE_LAMP_SHADOWS: "" },
    uniforms: { ...depth, uTexel: { value: new Vector2() }, uThick: { value: 0 }, uHeight: { value: 1 }, uTime: { value: 0 }, uLooks: { value: 8 } },
    side: BackSide,
    blending: AdditiveBlending,
    transparent: true,
    depthTest: false,
    depthWrite: false,
  });
  const mesh = new Mesh(shape, material);
  mesh.frustumCulled = false;
  const air = new Scene().add(mesh);
  const paper = new Color();
  return {
    draw(camera, target, look, life, quality) {
      const { lamps } = renderer.info.render;
      if (!(look.mist > 0) || !lamps) return false;
      shape.instanceCount = lamps;
      const { uTexel, uThick, uHeight, uTime, uLooks } = material.uniforms;
      (uTexel!.value as Vector2).set(1 / target.width, 1 / target.height);
      uThick!.value = look.mist;
      uHeight!.value = Math.max(look.mistHeight, 1e-3);
      uTime!.value = life;
      uLooks!.value = quality > 0.8 ? 8 : 5;
      renderer.getClearColor(paper);
      const alpha = renderer.getClearAlpha();
      renderer.setClearColor(0x000000, 0);
      renderer.setRenderTarget(target);
      renderer.render(air, camera);
      renderer.setClearColor(paper, alpha);
      return true;
    },
  };
}

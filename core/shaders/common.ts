/**
 * Shaders that were written for three.js ask for these pieces too. There is nothing to do in them: bones move a point before the shader
 * begins (see `crowd.ts`), and the rest belongs to things that do not exist here.
 */
const SILENT = [
  "batching_pars_vertex",
  "batching_vertex",
  "morphcolor_vertex",
  "morphinstance_vertex",
  "morphtarget_pars_vertex",
  "skinbase_vertex",
  "skinning_pars_vertex",
  "skinning_vertex",
  "skinnormal_vertex",
] as const;

/** Numbers, small functions and the two records in which light is gathered, then everything that happens to a colour once it is known. */
export const common = {
  common: /* glsl */ `
#define PI 3.141592653589793
#define PI2 6.283185307179586
#define PI_HALF 1.5707963267948966
#define RECIPROCAL_PI 0.3183098861837907
#define RECIPROCAL_PI2 0.15915494309189535
#define EPSILON 1e-6
#ifndef saturate
#define saturate( a ) clamp( a, 0.0, 1.0 )
#endif
#define whiteComplement( a ) ( 1.0 - saturate( a ) )
#ifdef USE_ALPHAHASH
  varying vec3 vPosition;
#endif

float pow2( const in float x ) { return x * x; }
vec3 pow2( const in vec3 x ) { return x * x; }
float pow3( const in float x ) { return x * x * x; }
float pow4( const in float x ) { return pow2( x * x ); }
float max3( const in vec3 v ) { return max( max( v.x, v.y ), v.z ); }
float average( const in vec3 v ) { return dot( v, vec3( 0.3333333 ) ); }
// Chance for each place in a picture. The sine is taken of a small number, because some cards are bad at large ones.
highp float rand( const in vec2 uv ) { return fract( sin( mod( dot( uv, vec2( 12.9898, 78.233 ) ), PI ) ) * 43758.5453 ); }
// How long a long arrow is, where numbers are too short for its square.
float precisionSafeLength( vec3 v ) {
  float most = max3( abs( v ) );
  return length( v / most ) * most;
}

struct IncidentLight {
  vec3 color;
  vec3 direction;
  bool visible;
};
struct ReflectedLight {
  vec3 directDiffuse;
  vec3 directSpecular;
  vec3 indirectDiffuse;
  vec3 indirectSpecular;
};

// From the camera's axes to those of the world. The matrix only turns and shifts, so its transpose turns back.
vec3 transformDirectionByInverseViewMatrix( in vec3 dir, in mat4 viewMatrix ) {
  return normalize( ( vec4( dir, 0.0 ) * viewMatrix ).xyz );
}
vec3 transformNormalByInverseViewMatrix( in vec3 normal, in mat4 viewMatrix ) { return transformDirectionByInverseViewMatrix( normal, viewMatrix ); }
vec3 transformDirection( in vec3 dir, in mat4 matrix ) { return normalize( ( matrix * vec4( dir, 0.0 ) ).xyz ); }
#define inverseTransformDirection transformDirectionByInverseViewMatrix

bool isPerspectiveMatrix( mat4 m ) { return m[ 2 ][ 3 ] == - 1.0; }

// Where a direction lies in a picture that shows the whole world round, as a map shows the globe.
vec2 equirectUv( in vec3 dir ) {
  return vec2( atan( dir.z, dir.x ) * RECIPROCAL_PI2, asin( clamp( dir.y, - 1.0, 1.0 ) ) * RECIPROCAL_PI ) + 0.5;
}

vec3 BRDF_Lambert( const in vec3 diffuseColor ) { return RECIPROCAL_PI * diffuseColor; }

// Schlick, "An Inexpensive BRDF Model for Physically-based Rendering" (1994), with the fifth power as Karis replaced it in
// "Real Shading in Unreal Engine 4" (2013).
vec3 F_Schlick( const in vec3 f0, const in float f90, const in float dotVH ) {
  float fresnel = exp2( ( - 5.55473 * dotVH - 6.98316 ) * dotVH );
  return f0 * ( 1.0 - fresnel ) + f90 * fresnel;
}
float F_Schlick( const in float f0, const in float f90, const in float dotVH ) { return F_Schlick( vec3( f0 ), f90, dotVH ).x; }
`,

  colorspace_pars_fragment: /* glsl */ `
// IEC 61966-2-1, from light to the numbers a screen wants.
vec4 sRGBTransferOETF( in vec4 value ) {
  vec3 dark = value.rgb * 12.92, bright = pow( value.rgb, vec3( 0.41666 ) ) * 1.055 - 0.055;
  return vec4( mix( bright, dark, vec3( lessThanEqual( value.rgb, vec3( 0.0031308 ) ) ) ), value.a );
}
// And back.
vec4 sRGBTransferEOTF( in vec4 value ) {
  vec3 dark = value.rgb * 0.0773993808, bright = pow( value.rgb * 0.9478672986 + 0.0521327014, vec3( 2.4 ) );
  return vec4( mix( bright, dark, vec3( lessThanEqual( value.rgb, vec3( 0.04045 ) ) ) ), value.a );
}
vec4 LinearTransferOETF( in vec4 value ) { return value; }
`,
  colorspace_fragment: /* glsl */ `
gl_FragColor = linearToOutputTexel( gl_FragColor );
`,

  opaque_fragment: /* glsl */ `
#ifdef OPAQUE
  diffuseColor.a = 1.0;
#endif
#ifdef USE_TRANSMISSION
  diffuseColor.a *= material.transmissionAlpha;
#endif
gl_FragColor = vec4( outgoingLight, diffuseColor.a );
`,
  premultiplied_alpha_fragment: /* glsl */ `
#ifdef PREMULTIPLIED_ALPHA
  gl_FragColor.rgb *= gl_FragColor.a;
#endif
`,

  fog_pars_vertex: /* glsl */ `
#ifdef USE_FOG
  varying float vFogDepth;
#endif
`,
  fog_vertex: /* glsl */ `
#ifdef USE_FOG
  vFogDepth = - mvPosition.z;
#endif
`,
  fog_pars_fragment: /* glsl */ `
#ifdef USE_FOG
  uniform vec3 fogColor;
  varying float vFogDepth;
  #ifdef FOG_EXP2
    uniform float fogDensity;
  #else
    uniform float fogNear;
    uniform float fogFar;
  #endif
#endif
`,
  fog_fragment: /* glsl */ `
#ifdef USE_FOG
  #ifdef FOG_EXP2
    float fogFactor = 1.0 - exp( - pow2( fogDensity * vFogDepth ) );
  #else
    float fogFactor = smoothstep( fogNear, fogFar, vFogDepth );
  #endif
  gl_FragColor.rgb = mix( gl_FragColor.rgb, fogColor, fogFactor );
#endif
`,

  ...(Object.fromEntries(SILENT.map((name) => [name, ""])) as Record<(typeof SILENT)[number], string>),
};

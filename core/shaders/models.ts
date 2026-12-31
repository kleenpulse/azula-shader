/** The arguments of a function that says how a surface answers one light, after the light itself. */
const PLACE = "const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal";

/** Surfaces that answer to light as painters and early computers had it, and the one that shows nothing but shadows. */
export const models = {
  lights_phong_pars_fragment: /* glsl */ `
varying vec3 vViewPosition;
struct BlinnPhongMaterial {
  vec3 diffuseColor;
  vec3 specularColor;
  float specularShininess;
  float specularStrength;
};
void RE_Direct_BlinnPhong( const in IncidentLight directLight, ${PLACE}, const in BlinnPhongMaterial material, inout ReflectedLight reflectedLight ) {
  vec3 irradiance = saturate( dot( geometryNormal, directLight.direction ) ) * directLight.color;
  reflectedLight.directDiffuse += irradiance * BRDF_Lambert( material.diffuseColor );
  reflectedLight.directSpecular += irradiance * BRDF_BlinnPhong( directLight.direction, geometryViewDir, geometryNormal, material.specularColor, material.specularShininess ) * material.specularStrength;
}
void RE_IndirectDiffuse_BlinnPhong( const in vec3 irradiance, ${PLACE}, const in BlinnPhongMaterial material, inout ReflectedLight reflectedLight ) {
  reflectedLight.indirectDiffuse += irradiance * BRDF_Lambert( material.diffuseColor );
}
#define RE_Direct RE_Direct_BlinnPhong
#define RE_IndirectDiffuse RE_IndirectDiffuse_BlinnPhong
`,
  lights_phong_fragment: /* glsl */ `
BlinnPhongMaterial material = BlinnPhongMaterial( diffuseColor.rgb, specular, shininess, specularStrength );
`,

  // Light in a few steps, as in a drawn film: which ones, a narrow picture says from dark on the left to bright on the right.
  gradientmap_pars_fragment: /* glsl */ `
#ifdef USE_GRADIENTMAP
  uniform sampler2D gradientMap;
#endif
vec3 getGradientIrradiance( vec3 normal, vec3 lightDirection ) {
  float facing = dot( normal, lightDirection ) * 0.5 + 0.5;
  #ifdef USE_GRADIENTMAP
    return vec3( textureLod( gradientMap, vec2( facing, 0.0 ), 0.0 ).r );
  #else
    float halfPixel = fwidth( facing ) * 0.5;
    return vec3( mix( 0.7, 1.0, smoothstep( 0.7 - halfPixel, 0.7 + halfPixel, facing ) ) );
  #endif
}
`,
  lights_toon_pars_fragment: /* glsl */ `
varying vec3 vViewPosition;
struct ToonMaterial {
  vec3 diffuseColor;
};
void RE_Direct_Toon( const in IncidentLight directLight, ${PLACE}, const in ToonMaterial material, inout ReflectedLight reflectedLight ) {
  reflectedLight.directDiffuse += getGradientIrradiance( geometryNormal, directLight.direction ) * directLight.color * BRDF_Lambert( material.diffuseColor );
}
void RE_IndirectDiffuse_Toon( const in vec3 irradiance, ${PLACE}, const in ToonMaterial material, inout ReflectedLight reflectedLight ) {
  reflectedLight.indirectDiffuse += irradiance * BRDF_Lambert( material.diffuseColor );
}
#define RE_Direct RE_Direct_Toon
#define RE_IndirectDiffuse RE_IndirectDiffuse_Toon
`,
  lights_toon_fragment: /* glsl */ `
ToonMaterial material = ToonMaterial( diffuseColor.rgb );
`,

  // A whole world on a cube, mirrored on top of everything else. Where a surface is bent within its triangles, each pixel of it looks for
  // itself, and otherwise each corner does.
  envmap_pars_vertex: /* glsl */ `
#ifdef ENVMAP_TYPE_CUBE
  #if defined( USE_BUMPMAP ) || defined( USE_NORMALMAP ) || defined( PHONG ) || defined( LAMBERT )
    #define ENV_WORLDPOS
    varying vec3 vWorldPosition;
  #else
    varying vec3 vReflect;
    uniform float refractionRatio;
  #endif
#endif
`,
  envmap_vertex: /* glsl */ `
#ifdef ENVMAP_TYPE_CUBE
  #ifdef ENV_WORLDPOS
    vWorldPosition = worldPosition.xyz;
  #else
    vec3 cameraToVertex = isOrthographic ? - vec3( viewMatrix[ 0 ][ 2 ], viewMatrix[ 1 ][ 2 ], viewMatrix[ 2 ][ 2 ] ) : worldPosition.xyz - cameraPosition;
    vec3 worldNormal = transformDirectionByInverseViewMatrix( transformedNormal, viewMatrix );
    #ifdef ENVMAP_MODE_REFLECTION
      vReflect = reflect( normalize( cameraToVertex ), worldNormal );
    #else
      vReflect = refract( normalize( cameraToVertex ), worldNormal, refractionRatio );
    #endif
  #endif
#endif
`,
  envmap_pars_fragment: /* glsl */ `
#ifdef ENVMAP_TYPE_CUBE
  uniform float reflectivity;
  #if defined( USE_BUMPMAP ) || defined( USE_NORMALMAP ) || defined( PHONG ) || defined( LAMBERT )
    #define ENV_WORLDPOS
    varying vec3 vWorldPosition;
    uniform float refractionRatio;
  #else
    varying vec3 vReflect;
  #endif
#endif
`,
  envmap_fragment: /* glsl */ `
#ifdef ENVMAP_TYPE_CUBE
  #ifdef ENV_WORLDPOS
    vec3 cameraToFrag = isOrthographic ? - vec3( viewMatrix[ 0 ][ 2 ], viewMatrix[ 1 ][ 2 ], viewMatrix[ 2 ][ 2 ] ) : vWorldPosition - cameraPosition;
    vec3 worldNormal = transformDirectionByInverseViewMatrix( normal, viewMatrix );
    #ifdef ENVMAP_MODE_REFLECTION
      vec3 reflectVec = reflect( normalize( cameraToFrag ), worldNormal );
    #else
      vec3 reflectVec = refract( normalize( cameraToFrag ), worldNormal, refractionRatio );
    #endif
  #else
    vec3 reflectVec = vReflect;
  #endif
  #ifdef ENVMAP_SHARP
    // Only the first of its copies is the picture itself.
    vec3 envColor = textureCubeLodEXT( envMap, envMapRotation * reflectVec, 0.0 ).rgb;
  #else
    vec3 envColor = textureCube( envMap, envMapRotation * reflectVec ).rgb;
  #endif
  float envShare = specularStrength * reflectivity;
  #ifdef ENVMAP_BLENDING_MULTIPLY
    outgoingLight = mix( outgoingLight, outgoingLight * envColor, envShare );
  #elif defined( ENVMAP_BLENDING_MIX )
    outgoingLight = mix( outgoingLight, envColor, envShare );
  #else
    outgoingLight += envColor * envShare;
  #endif
#endif
`,
};

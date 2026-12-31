import { LAYERED, SHEEN } from "./finish.ts";

/** How rough things, metals and clear coats answer to light. */
export const physical = {
  lights_physical_pars_fragment: /* glsl */ `
// How much of white light GGX facets send back towards the eye, for every roughness (x) and angle (y): red with F0 = 1,
// green what is added where F90 = 1. See dfg.ts.
uniform sampler2D dfgLUT;

struct PhysicalMaterial {
  // What the surface is painted with, and how much of that is left for the diffuse light of a part metal.
  vec3 diffuseColor;
  vec3 diffuseContribution;
  // F0 of the part that is no metal, and of both together.
  vec3 specularColor;
  vec3 specularColorBlended;
  float specularF90;
  float roughness;
  float metalness;
  vec2 dfg;
  vec3 multiScatteringCompensation;
  #ifdef USE_CLEARCOAT
    float clearcoat;
    float clearcoatRoughness;
  #endif
  #ifdef USE_SHEEN
    vec3 sheenColor;
    float sheenRoughness;
  #endif
  #ifdef USE_IRIDESCENCE
    float iridescence;
    float iridescenceIOR;
    float iridescenceThickness;
    // What the film makes of the surface: for this angle, and as if one looked at it head-on.
    vec3 iridescenceFresnel;
    vec3 iridescenceF0Dielectric;
    vec3 iridescenceF0Metallic;
  #endif
  #ifdef USE_ANISOTROPY
    // How strongly it is brushed, how rough it is along that, and the directions along and across.
    float anisotropy;
    float alphaT;
    vec3 anisotropyT;
    vec3 anisotropyB;
  #endif
  #ifdef USE_DIFFUSE_ROUGHNESS
    float diffuseRoughness;
  #endif
  #ifdef USE_RETROREFLECTION
    float retroreflectivity;
  #endif
  #ifdef USE_TRANSMISSION
    // How much of its light comes from behind, how thick it is there, and what is left of its alpha.
    float transmission;
    float transmissionAlpha;
    float thickness;
  #endif
};

// A coat is lacquer: an index of refraction of 1.5.
const vec3 CLEARCOAT_F0 = vec3( 0.04 );
vec3 clearcoatSpecularDirect = vec3( 0.0 );
vec3 clearcoatSpecularIndirect = vec3( 0.0 );

// Heitz, "Understanding the Masking-Shadowing Function in Microfacet-Based BRDFs" (2014): facets that hide each other from the
// eye and from the light at once. The 4 NL NV below the line of the BRDF is in it already.
float V_GGX_SmithCorrelated( const in float alpha, const in float dotNL, const in float dotNV ) {
  float a2 = pow2( alpha );
  float gv = dotNL * sqrt( a2 + ( 1.0 - a2 ) * pow2( dotNV ) );
  float gl = dotNV * sqrt( a2 + ( 1.0 - a2 ) * pow2( dotNL ) );
  return 0.5 / max( gv + gl, EPSILON );
}

// Walter et al., "Microfacet Models for Refraction through Rough Surfaces" (2007), equation 33.
float D_GGX( const in float alpha, const in float dotNH ) {
  float a2 = pow2( alpha );
  return RECIPROCAL_PI * a2 / pow2( pow2( dotNH ) * ( a2 - 1.0 ) + 1.0 );
}

// A lamp is a point here. On anything smoother than this it would have no highlight at all.
#define MIN_ROUGHNESS 0.045

vec3 BRDF_GGX( const in vec3 lightDir, const in vec3 viewDir, const in vec3 normal, const in vec3 f0, const in float f90, const in float roughness ) {
  float alpha = pow2( max( roughness, MIN_ROUGHNESS ) );
  vec3 halfDir = normalize( lightDir + viewDir );
  float V = V_GGX_SmithCorrelated( alpha, saturate( dot( normal, lightDir ) ), saturate( dot( normal, viewDir ) ) );
  float D = D_GGX( alpha, saturate( dot( normal, halfDir ) ) );
  return F_Schlick( f0, f90, saturate( dot( viewDir, halfDir ) ) ) * ( V * D );
}

${LAYERED}${SHEEN}
// The other way round: what must be thrown back head-on, if it is so much at this angle.
vec3 Schlick_to_F0( const in vec3 f, const in float f90, const in float dotVH ) {
  float x = clamp( pow( clamp( 1.0 - dotVH, 0.0, 1.0 ), 5.0 ), 0.0, 0.9999 );
  return ( f - f90 * x ) / ( 1.0 - x );
}

// Fdez-Agueera, "A Multiple-Scattering Microfacet Model for Real-Time Image Based Lighting" (JCGT 2019): the share of the
// surroundings that leaves again after one facet and after several.
vec3 environmentShare( const in vec2 fab, const in vec3 f0, const in float f90 ) {
  vec3 FssEss = f0 * fab.x + f90 * fab.y;
  float Ems = 1.0 - ( fab.x + fab.y );
  vec3 Favg = f0 + ( 1.0 - f0 ) * 0.047619; // 1 / 21
  return FssEss + FssEss * Favg / ( 1.0 - Ems * Favg ) * Ems;
}
#ifdef USE_IRIDESCENCE
  #define UNDER_FILM( f0, film ) mix( f0, film, material.iridescence )
#else
  #define UNDER_FILM( f0, film ) f0
#endif

#ifdef USE_DIFFUSE_ROUGHNESS
  // Portsmouth, Kutz and Hill, "EON: A Practical Energy-Preserving Rough Diffuse BRDF" (JCGT 2025): paint that is made of small matt walls and
  // ditches. Some of its light leaves at once, and the rest goes to and fro between them and takes on more of the colour each time.
  #define PAINT_SCALE( roughness ) ( 1.0 / ( 1.0 + ( 0.5 - 2.0 / ( 3.0 * PI ) ) * roughness ) )
  // How much leaves at once towards one side.
  float getPaintShare( const in float dotNX, const in float roughness ) {
    float m = 1.0 - dotNX;
    return PAINT_SCALE( roughness ) * ( 1.0 + roughness * m * ( 0.0571085289 + m * ( 0.491881867 + m * ( - 0.332181442 + m * 0.0714429953 ) ) ) );
  }
  // How much does so towards all sides together, and what becomes of the rest.
  float getPaintShareOfAll( const in float roughness ) {
    return PAINT_SCALE( roughness ) * ( 1.0 + ( 2.0 / 3.0 - 28.0 / ( 15.0 * PI ) ) * roughness );
  }
  vec3 getPaintLater( const in vec3 color, const in float all ) {
    return color * color * all / max( vec3( 1.0 ) - color * ( 1.0 - all ), vec3( 1e-7 ) );
  }
#endif
// What the paint sends to the eye of the light of one lamp,
vec3 BRDF_Paint( const in vec3 lightDir, const in vec3 viewDir, const in vec3 normal, const in PhysicalMaterial material ) {
#ifdef USE_DIFFUSE_ROUGHNESS
  float roughness = material.diffuseRoughness;
  vec3 color = saturate( material.diffuseColor );
  float dotNL = saturate( dot( normal, lightDir ) ), dotNV = saturate( dot( normal, viewDir ) );
  // Seen from where the light comes from, no ditch lies in the dark.
  float s = dot( lightDir, viewDir ) - dotNL * dotNV;
  float atOnce = PAINT_SCALE( roughness ) * ( 1.0 + roughness * ( s > 0.0 ? s / max( max( dotNL, dotNV ), 1e-7 ) : s ) );
  float all = getPaintShareOfAll( roughness );
  float later = max( 1.0 - getPaintShare( dotNV, roughness ), 1e-7 ) * max( 1.0 - getPaintShare( dotNL, roughness ), 1e-7 ) / max( 1.0 - all, 1e-7 );
  return RECIPROCAL_PI * ( 1.0 - material.metalness ) * ( color * atOnce + getPaintLater( color, all ) * later );
#else
  return BRDF_Lambert( material.diffuseContribution );
#endif
}
// and of light that comes from all sides alike.
vec3 BRDF_PaintAround( const in vec3 viewDir, const in vec3 normal, const in PhysicalMaterial material ) {
#ifdef USE_DIFFUSE_ROUGHNESS
  vec3 color = saturate( material.diffuseColor );
  float atOnce = getPaintShare( saturate( dot( normal, viewDir ) ), material.diffuseRoughness );
  return RECIPROCAL_PI * ( 1.0 - material.metalness ) * ( color * atOnce + getPaintLater( color, getPaintShareOfAll( material.diffuseRoughness ) ) * ( 1.0 - atOnce ) );
#else
  return BRDF_Lambert( material.diffuseContribution );
#endif
}

void RE_Direct_Physical( const in IncidentLight directLight, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in PhysicalMaterial material, inout ReflectedLight reflectedLight ) {
  vec3 L = directLight.direction;
  vec3 irradiance = saturate( dot( geometryNormal, L ) ) * directLight.color;
  #ifdef USE_CLEARCOAT
    clearcoatSpecularDirect += saturate( dot( geometryClearcoatNormal, L ) ) * directLight.color * BRDF_GGX( L, geometryViewDir, geometryClearcoatNormal, CLEARCOAT_F0, 1.0, material.clearcoatRoughness );
  #endif
  #ifdef USE_SHEEN
    sheenSpecularDirect += irradiance * BRDF_Sheen( L, geometryViewDir, geometryNormal, material.sheenColor, material.sheenRoughness );
    // What the fuzz catches never gets to the surface, or not away from it.
    float caught = max( IBLSheenBRDF( geometryNormal, geometryViewDir, material.sheenRoughness ), IBLSheenBRDF( geometryNormal, L, material.sheenRoughness ) );
    irradiance *= 1.0 - max3( material.sheenColor ) * caught;
  #endif
  vec3 specular = BRDF_GGX_Base( L, geometryViewDir, geometryNormal, material );
  // What bounces off the surface never reaches the paint below it.
  vec3 F = F_Schlick( material.specularColor, material.specularF90, saturate( dot( geometryViewDir, normalize( L + geometryViewDir ) ) ) );
  #ifdef USE_RETROREFLECTION
    // Portsmouth, Raab, Belcour and Liu, "The Minimal Retroreflective Microfacet Model" (JCGT 2026): it is the same mirror, looked at from
    // where it would send what comes from the eye.
    vec3 W = reflect( - geometryViewDir, geometryNormal );
    specular = mix( specular, BRDF_GGX_Base( L, W, geometryNormal, material ), material.retroreflectivity );
    F = mix( F, F_Schlick( material.specularColor, material.specularF90, saturate( dot( W, normalize( L + W ) ) ) ), material.retroreflectivity );
  #endif
  reflectedLight.directSpecular += irradiance * specular * material.multiScatteringCompensation;
  reflectedLight.directDiffuse += irradiance * BRDF_Paint( L, geometryViewDir, geometryNormal, material ) * ( 1.0 - F );
}

#include <area_lights_physical_pars_fragment>

void RE_IndirectDiffuse_Physical( const in vec3 irradiance, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in PhysicalMaterial material, inout ReflectedLight reflectedLight ) {
  vec3 mirrored = environmentShare( material.dfg, UNDER_FILM( material.specularColor, material.iridescenceF0Dielectric ), material.specularF90 );
  vec3 diffuse = irradiance * BRDF_PaintAround( geometryViewDir, geometryNormal, material ) * ( 1.0 - mirrored );
  #ifdef USE_SHEEN
    float caught = IBLSheenBRDF( geometryNormal, geometryViewDir, material.sheenRoughness );
    sheenSpecularIndirect += irradiance * material.sheenColor * caught * RECIPROCAL_PI;
    diffuse *= 1.0 - max3( material.sheenColor ) * caught;
  #endif
  reflectedLight.indirectDiffuse += diffuse;
}

void RE_IndirectSpecular_Physical( const in vec3 radiance, const in vec3 clearcoatRadiance, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in PhysicalMaterial material, inout ReflectedLight reflectedLight ) {
  #ifdef USE_CLEARCOAT
    vec2 fab = textureLod( dfgLUT, vec2( material.clearcoatRoughness, saturate( dot( geometryClearcoatNormal, geometryViewDir ) ) ), 0.0 ).rg;
    clearcoatSpecularIndirect += clearcoatRadiance * ( CLEARCOAT_F0 * fab.x + fab.y );
  #endif
  vec3 dielectric = environmentShare( material.dfg, UNDER_FILM( material.specularColor, material.iridescenceF0Dielectric ), material.specularF90 );
  vec3 metallic = environmentShare( material.dfg, UNDER_FILM( material.diffuseColor, material.iridescenceF0Metallic ), material.specularF90 );
  vec3 specular = radiance * mix( dielectric, metallic, material.metalness );
  #ifdef USE_SHEEN
    specular *= 1.0 - max3( material.sheenColor ) * IBLSheenBRDF( geometryNormal, geometryViewDir, material.sheenRoughness );
  #endif
  reflectedLight.indirectSpecular += specular;
}

#define RE_Direct RE_Direct_Physical
#define RE_IndirectDiffuse RE_IndirectDiffuse_Physical
#define RE_IndirectSpecular RE_IndirectSpecular_Physical

// Lagarde and de Rousiers (2014): a crevice hides less of what a smooth surface mirrors than of what a rough one does.
float computeSpecularOcclusion( const in float dotNV, const in float ambientOcclusion, const in float roughness ) {
  return saturate( pow( dotNV + ambientOcclusion, exp2( - 16.0 * roughness - 1.0 ) ) - 1.0 + ambientOcclusion );
}

// Jimenez et al., "Practical Realtime Strategies for Accurate Indirect Occlusion" (2016): bright walls light up their own crevices.
vec3 computeMultiBounceOcclusion( const in float visibility, const in vec3 albedo ) {
  vec3 a = 2.0404 * albedo - 0.3324;
  vec3 b = - 4.7951 * albedo + 0.6417;
  vec3 c = 2.7552 * albedo + 0.6903;
  return max( vec3( visibility ), ( ( visibility * a + b ) * visibility + c ) * visibility );
}
`,

  lights_physical_fragment: /* glsl */ `
PhysicalMaterial material;
material.diffuseColor = diffuseColor.rgb;
material.diffuseContribution = diffuseColor.rgb * ( 1.0 - metalnessFactor );
material.metalness = metalnessFactor;

// Where the surface turns a lot within one pixel, that pixel is rougher than the surface.
vec3 dxy = max( abs( dFdx( nonPerturbedNormal ) ), abs( dFdy( nonPerturbedNormal ) ) );
float geometryRoughness = max( max( dxy.x, dxy.y ), dxy.z );
material.roughness = min( max( roughnessFactor, MIN_ROUGHNESS ) + geometryRoughness, 1.0 );

#ifdef PHYSICAL
  float specularIntensityFactor = specularIntensity;
  vec3 specularColorFactor = specularColor;
  #ifdef USE_SPECULAR_INTENSITYMAP
    specularIntensityFactor *= texture2D( specularIntensityMap, vSpecularIntensityMapUv ).a;
  #endif
  #ifdef USE_SPECULAR_COLORMAP
    specularColorFactor *= texture2D( specularColorMap, vSpecularColorMapUv ).rgb;
  #endif
  material.specularF90 = mix( specularIntensityFactor, 1.0, metalnessFactor );
  material.specularColor = min( pow2( ( ior - 1.0 ) / ( ior + 1.0 ) ) * specularColorFactor, vec3( 1.0 ) ) * specularIntensityFactor;
#else
  material.specularF90 = 1.0;
  material.specularColor = vec3( 0.04 );
#endif
material.specularColorBlended = mix( material.specularColor, diffuseColor.rgb, metalnessFactor );

#ifdef USE_CLEARCOAT
  material.clearcoat = clearcoat;
  material.clearcoatRoughness = clearcoatRoughness;
  #ifdef USE_CLEARCOATMAP
    material.clearcoat *= texture2D( clearcoatMap, vClearcoatMapUv ).x;
  #endif
  #ifdef USE_CLEARCOAT_ROUGHNESSMAP
    material.clearcoatRoughness *= texture2D( clearcoatRoughnessMap, vClearcoatRoughnessMapUv ).y;
  #endif
  material.clearcoat = saturate( material.clearcoat );
  material.clearcoatRoughness = min( max( material.clearcoatRoughness, MIN_ROUGHNESS ) + geometryRoughness, 1.0 );
#endif

#ifdef USE_SHEEN
  material.sheenColor = sheenColor;
  #ifdef USE_SHEEN_COLORMAP
    material.sheenColor *= texture2D( sheenColorMap, vSheenColorMapUv ).rgb;
  #endif
  material.sheenRoughness = clamp( sheenRoughness, 0.0001, 1.0 );
  #ifdef USE_SHEEN_ROUGHNESSMAP
    material.sheenRoughness *= texture2D( sheenRoughnessMap, vSheenRoughnessMapUv ).a;
  #endif
#endif

#ifdef USE_IRIDESCENCE
  material.iridescence = iridescence;
  material.iridescenceIOR = iridescenceIOR;
  material.iridescenceThickness = iridescenceThicknessMaximum;
  #ifdef USE_IRIDESCENCEMAP
    material.iridescence *= texture2D( iridescenceMap, vIridescenceMapUv ).r;
  #endif
  #ifdef USE_IRIDESCENCE_THICKNESSMAP
    material.iridescenceThickness = mix( iridescenceThicknessMinimum, iridescenceThicknessMaximum, texture2D( iridescenceThicknessMap, vIridescenceThicknessMapUv ).g );
  #endif
  material.iridescenceFresnel = material.iridescenceF0Dielectric = material.iridescenceF0Metallic = vec3( 0.0 );
#endif

#ifdef USE_DIFFUSE_ROUGHNESS
  material.diffuseRoughness = diffuseRoughness;
  #ifdef USE_DIFFUSE_ROUGHNESSMAP
    material.diffuseRoughness *= texture2D( diffuseRoughnessMap, vDiffuseRoughnessMapUv ).r;
  #endif
  material.diffuseRoughness = saturate( material.diffuseRoughness );
#endif
#ifdef USE_RETROREFLECTION
  material.retroreflectivity = saturate( retroreflectivity );
#endif

#ifdef USE_ANISOTROPY
  // Along the lines of the picture, or all in one direction. How long the arrow is says how strongly it is brushed.
  vec2 brushed = anisotropyVector;
  #ifdef USE_ANISOTROPYMAP
    vec3 anisotropyPolar = texture2D( anisotropyMap, vAnisotropyMapUv ).rgb;
    brushed = mat2( brushed, - brushed.y, brushed.x ) * normalize( 2.0 * anisotropyPolar.rg - 1.0 ) * anisotropyPolar.b;
  #endif
  float strength = length( brushed );
  brushed = strength == 0.0 ? vec2( 1.0, 0.0 ) : brushed / strength;
  material.anisotropy = saturate( strength );
  material.alphaT = mix( pow2( material.roughness ), 1.0, pow2( material.anisotropy ) );
  material.anisotropyT = tbn[ 0 ] * brushed.x + tbn[ 1 ] * brushed.y;
  material.anisotropyB = tbn[ 1 ] * brushed.x - tbn[ 0 ] * brushed.y;
#endif
`,
};

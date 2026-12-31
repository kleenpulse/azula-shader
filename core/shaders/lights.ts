/** The lights, one after the other, and the surroundings. How a surface answers them is up to its `RE_...` functions. */
export const lights = {
  lights_pars_begin: /* glsl */ `
uniform bool receiveShadow;
uniform vec3 ambientLightColor;
vec3 getAmbientLightIrradiance( const in vec3 ambientLightColor ) { return ambientLightColor; }

// Lagarde and de Rousiers, "Moving Frostbite to Physically Based Rendering 3.0" (2014), equation 26.
float getDistanceAttenuation( const in float lightDistance, const in float cutoffDistance, const in float decayExponent ) {
  float falloff = 1.0 / max( pow( lightDistance, decayExponent ), 0.01 );
  if ( cutoffDistance > 0.0 ) falloff *= pow2( saturate( 1.0 - pow4( lightDistance / cutoffDistance ) ) );
  return falloff;
}

#if NUM_DIR_LIGHTS > 0
  struct DirectionalLight {
    vec3 direction;
    vec3 color;
  };
  uniform DirectionalLight directionalLights[ NUM_DIR_LIGHTS ];
  void getDirectionalLightInfo( const in DirectionalLight directionalLight, out IncidentLight light ) {
    light = IncidentLight( directionalLight.color, directionalLight.direction, true );
  }
#endif

#if NUM_POINT_LIGHTS > 0
  struct PointLight {
    vec3 position;
    vec3 color;
    float distance;
    float decay;
  };
  uniform PointLight pointLights[ NUM_POINT_LIGHTS ];
  void getPointLightInfo( const in PointLight pointLight, const in vec3 geometryPosition, out IncidentLight light ) {
    vec3 way = pointLight.position - geometryPosition;
    light.direction = normalize( way );
    light.color = pointLight.color * getDistanceAttenuation( length( way ), pointLight.distance, pointLight.decay );
    light.visible = light.color != vec3( 0.0 );
  }
#endif

#if NUM_SPOT_LIGHTS > 0
  struct SpotLight {
    vec3 position;
    vec3 direction;
    vec3 color;
    float distance;
    float decay;
    float coneCos;
    float penumbraCos;
  };
  uniform SpotLight spotLights[ NUM_SPOT_LIGHTS ];
  void getSpotLightInfo( const in SpotLight spotLight, const in vec3 geometryPosition, out IncidentLight light ) {
    vec3 way = spotLight.position - geometryPosition;
    light.direction = normalize( way );
    light.color = vec3( 0.0 );
    float inCone = smoothstep( spotLight.coneCos, spotLight.penumbraCos, dot( light.direction, spotLight.direction ) );
    if ( inCone > 0.0 ) light.color = spotLight.color * inCone * getDistanceAttenuation( length( way ), spotLight.distance, spotLight.decay );
    light.visible = light.color != vec3( 0.0 );
  }
#endif

#ifdef USE_LAMPS
  // Lamps stand in a table. What the camera sees is cut into cells, and a list says for each of them which lamps shine into it:
  // see lamps.ts.
  uniform highp sampler2D lampTable;
  uniform highp usampler2D lampList;
  uniform vec4 lampView;
  uniform vec3 lampDepth;
  uniform vec4 lampCells;

  uint getLampEntry( const in int number ) { return texelFetch( lampList, ivec2( number & 1023, number >> 10 ), 0 ).r; }
  // Where in the list the lamps for a place begin, and how many they are.
  ivec2 getLampsNearby( const in vec3 geometryPosition ) {
    float away = - geometryPosition.z;
    float layer = ( lampDepth.z > 0.0 ? log2( away ) : away ) * lampDepth.x + lampDepth.y;
    if ( ! ( layer < lampCells.z ) ) return ivec2( 0 );
    vec2 tile = geometryPosition.xy / ( lampDepth.z > 0.0 ? away : 1.0 ) * lampView.xy + lampView.zw;
    vec3 cell = clamp( floor( vec3( tile, layer ) ), vec3( 0.0 ), lampCells.xyz - 1.0 );
    uint entry = getLampEntry( int( ( cell.z * lampCells.y + cell.y ) * lampCells.x + cell.x ) );
    return ivec2( entry >> 10u, entry & 1023u );
  }
  void getLampInfo( const in int number, const in vec3 geometryPosition, out IncidentLight light ) {
    ivec2 place = ivec2( ( number & 255 ) * 4, number >> 8 );
    vec4 spot = texelFetch( lampTable, place, 0 );
    vec3 way = spot.xyz - geometryPosition;
    light = IncidentLight( vec3( 0.0 ), normalize( way ), false );
    // It shines somewhere in this cell, but not as far as here.
    if ( spot.w > 0.0 && dot( way, way ) >= spot.w * spot.w ) return;
    vec4 glow = texelFetch( lampTable, place + ivec2( 1, 0 ), 0 );
    // A cone, or something that every direction lies in.
    vec4 cone = texelFetch( lampTable, place + ivec2( 2, 0 ), 0 );
    float inCone = saturate( dot( light.direction, cone.xyz ) + cone.w );
    light.color = glow.rgb * ( inCone * inCone * ( 3.0 - 2.0 * inCone ) * getDistanceAttenuation( length( way ), spot.w, glow.w ) );
    light.visible = light.color != vec3( 0.0 );
  }
#endif
#include <lamp_shadows_pars_fragment>
#include <area_lights_pars_fragment>

#ifdef USE_LIGHT_PROBES
  // What arrives from all around, as nine waves that go round the world. Ramamoorthi and Hanrahan, "An Efficient Representation for Irradiance
  // Environment Maps" (2001), equation 13.
  uniform vec3 lightProbe[ 9 ];
  vec3 shGetIrradianceAt( const in vec3 normal, const in vec3 waves[ 9 ] ) {
    vec3 even = waves[ 0 ] * 0.886227 + ( waves[ 1 ] * normal.y + waves[ 2 ] * normal.z + waves[ 3 ] * normal.x ) * 1.023328;
    vec3 mixed = waves[ 4 ] * normal.x * normal.y + waves[ 5 ] * normal.y * normal.z + waves[ 7 ] * normal.x * normal.z;
    return even + mixed * 0.858086 + waves[ 6 ] * ( 0.743125 * normal.z * normal.z - 0.247708 ) + waves[ 8 ] * 0.429043 * ( normal.x * normal.x - normal.y * normal.y );
  }
  vec3 getLightProbeIrradiance( const in vec3 waves[ 9 ], const in vec3 normal ) {
    return shGetIrradianceAt( transformDirectionByInverseViewMatrix( normal, viewMatrix ), waves );
  }
#endif

#if NUM_HEMI_LIGHTS > 0
  struct HemisphereLight {
    vec3 direction;
    vec3 skyColor;
    vec3 groundColor;
  };
  uniform HemisphereLight hemisphereLights[ NUM_HEMI_LIGHTS ];
  vec3 getHemisphereLightIrradiance( const in HemisphereLight hemiLight, const in vec3 normal ) {
    return mix( hemiLight.groundColor, hemiLight.skyColor, 0.5 * dot( normal, hemiLight.direction ) + 0.5 );
  }
  // What a surface of some roughness mirrors of a sky that ends at a sharp horizon. Cut across the horizon, the GGX lobe is a
  // Student t curve (Walter et al. 2007), and the part of it above the horizon has this closed form. It is averaged over the
  // width of a pixel, so that the horizon has no stairs in a mirror.
  vec3 getHemisphereLightRadiance( const in HemisphereLight hemiLight, const in vec3 radianceVec, const in float roughness ) {
    float alpha = pow2( roughness );
    float dotRL = dot( radianceVec, hemiLight.direction );
    float halfPixel = 0.5 * length( vec2( dFdx( dotRL ), dFdy( dotRL ) ) );
    float lobe = pow2( 2.0 * alpha / ( 1.0 + alpha ) ) * ( 1.0 - pow2( dotRL ) );
    float ends = sqrt( pow2( dotRL + halfPixel ) + lobe ) + sqrt( pow2( dotRL - halfPixel ) + lobe );
    return mix( hemiLight.groundColor, hemiLight.skyColor, saturate( dotRL / max( ends, 2e-4 ) + 0.5 ) ) * RECIPROCAL_PI;
  }
#endif

// Light that comes from everywhere is mirrored too, as surroundings without a picture. Rough surfaces look it up nearer to
// their normal, as in getIBLRadiance.
vec3 getIndirectLightRadiance( const in vec3 lookupVec, const in vec3 lookupNormal, const in float roughness ) {
  vec3 radiance = ambientLightColor * RECIPROCAL_PI;
  #if NUM_HEMI_LIGHTS > 0
    vec3 radianceVec = normalize( mix( lookupVec, lookupNormal, pow4( roughness ) ) );
    #pragma unroll_loop_start
    for ( int i = 0; i < NUM_HEMI_LIGHTS; i ++ ) {
      radiance += getHemisphereLightRadiance( hemisphereLights[ i ], radianceVec, roughness );
    }
    #pragma unroll_loop_end
  #endif
  return radiance;
}
`,

  lights_fragment_begin: /* glsl */ `
vec3 geometryPosition = - vViewPosition;
vec3 geometryNormal = normal;
vec3 geometryViewDir = isOrthographic ? vec3( 0.0, 0.0, 1.0 ) : normalize( vViewPosition );
vec3 geometryClearcoatNormal = vec3( 0.0 );
#ifdef USE_CLEARCOAT
  geometryClearcoatNormal = clearcoatNormal;
#endif

#ifdef USE_IRIDESCENCE
  // What a film does to the light only depends on where one looks from. So it is worked out once for all lamps.
  material.iridescence = material.iridescenceThickness == 0.0 ? 0.0 : saturate( material.iridescence );
  if ( material.iridescence > 0.0 ) {
    float dotNVi = saturate( dot( normal, geometryViewDir ) );
    vec3 onDielectric = evalIridescence( 1.0, material.iridescenceIOR, dotNVi, material.iridescenceThickness, material.specularColor );
    vec3 onMetal = evalIridescence( 1.0, material.iridescenceIOR, dotNVi, material.iridescenceThickness, material.diffuseColor );
    material.iridescenceFresnel = mix( onDielectric, onMetal, material.metalness );
    material.iridescenceF0Dielectric = Schlick_to_F0( onDielectric, 1.0, dotNVi );
    material.iridescenceF0Metallic = Schlick_to_F0( onMetal, 1.0, dotNVi );
  }
#endif
#ifdef STANDARD
  material.dfg = textureLod( dfgLUT, vec2( material.roughness, saturate( dot( geometryNormal, geometryViewDir ) ) ), 0.0 ).rg;
  // Turquin, "Practical Multiple Scattering Compensation for Microfacet Models" (2019), equation 16: light that hits more
  // than one facet before it leaves is not lost.
  material.multiScatteringCompensation = 1.0 + material.specularColorBlended * ( 1.0 / ( material.dfg.x + material.dfg.y ) - 1.0 );
#endif

IncidentLight directLight;

// What looks away from a light gets nothing from it, so nobody needs to know whether it lies in a shadow too.
#ifdef TOON
  // In a drawn world even what looks away is lit a little.
  #define FACES( light ) true
#elif defined( USE_CLEARCOAT )
  #define FACES( light ) ( max( dot( geometryNormal, light.direction ), dot( geometryClearcoatNormal, light.direction ) ) > 0.0 )
#else
  #define FACES( light ) ( dot( geometryNormal, light.direction ) > 0.0 )
#endif

#if ( NUM_POINT_LIGHTS > 0 ) && defined( RE_Direct )
  PointLight pointLight;
  #pragma unroll_loop_start
  for ( int i = 0; i < NUM_POINT_LIGHTS; i ++ ) {
    pointLight = pointLights[ i ];
    getPointLightInfo( pointLight, geometryPosition, directLight );
    RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
  }
  #pragma unroll_loop_end
#endif

#if defined( USE_LAMPS ) && defined( RE_Direct )
  // First the lamps that shine everywhere, then those that shine here.
  int lampsEverywhere = int( lampCells.w );
  ivec2 lampsNearby = getLampsNearby( geometryPosition );
  int lampsInAll = lampsEverywhere + lampsNearby.y;
  for ( int lamp = 0; lamp < lampsInAll; lamp ++ ) {
    int entry = lamp < lampsEverywhere ? int( lampCells.x * lampCells.y * lampCells.z ) + lamp : lampsNearby.x + lamp - lampsEverywhere;
    int number = int( getLampEntry( entry ) );
    getLampInfo( number, geometryPosition, directLight );
    #ifdef USE_LAMP_SHADOWS
      if ( directLight.visible && receiveShadow && FACES( directLight ) ) {
        float light = max( directLight.color.r, max( directLight.color.g, directLight.color.b ) ) * saturate( dot( geometryNormal, directLight.direction ) );
        directLight.color *= getLampShadow( number, geometryPosition, nonPerturbedNormal, light );
      }
    #endif
    if ( directLight.visible ) RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
  }
#endif

#if ( NUM_SPOT_LIGHTS > 0 ) && defined( RE_Direct )
  SpotLight spotLight;
  #if defined( USE_SHADOWMAP ) && NUM_SPOT_LIGHT_SHADOWS > 0
    SpotLightShadow spotLightShadow;
  #endif
  #pragma unroll_loop_start
  for ( int i = 0; i < NUM_SPOT_LIGHTS; i ++ ) {
    spotLight = spotLights[ i ];
    getSpotLightInfo( spotLight, geometryPosition, directLight );
    // Those with a picture come first among those with a shadow, and first among those without.
    #if UNROLLED_LOOP_INDEX < NUM_SPOT_LIGHT_SHADOWS_WITH_MAPS
      directLight.color *= getSlide( spotLightMap[ i ], vSpotLightCoord[ i ] );
    #elif UNROLLED_LOOP_INDEX >= NUM_SPOT_LIGHT_SHADOWS && UNROLLED_LOOP_INDEX < NUM_SPOT_LIGHT_COORDS
      directLight.color *= getSlide( spotLightMap[ UNROLLED_LOOP_INDEX - NUM_SPOT_LIGHT_SHADOWS + NUM_SPOT_LIGHT_SHADOWS_WITH_MAPS ], vSpotLightCoord[ i ] );
    #endif
    #if defined( USE_SHADOWMAP ) && ( UNROLLED_LOOP_INDEX < NUM_SPOT_LIGHT_SHADOWS )
      spotLightShadow = spotLightShadows[ i ];
      directLight.color *= ( directLight.visible && receiveShadow && FACES( directLight ) ) ? getShadow( spotShadowMap[ i ], spotLightShadow.shadowMapSize, spotLightShadow.shadowIntensity, spotLightShadow.shadowBias, spotLightShadow.shadowRadius, vSpotLightCoord[ i ] ) : 1.0;
    #endif
    RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
  }
  #pragma unroll_loop_end
#endif

#if ( NUM_DIR_LIGHTS > 0 ) && defined( RE_Direct )
  DirectionalLight directionalLight;
  #if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0
    DirectionalLightShadow directionalLightShadow;
  #endif
  #pragma unroll_loop_start
  for ( int i = 0; i < NUM_DIR_LIGHTS; i ++ ) {
    directionalLight = directionalLights[ i ];
    getDirectionalLightInfo( directionalLight, directLight );
    #if defined( USE_SHADOWMAP ) && ( UNROLLED_LOOP_INDEX < NUM_DIR_LIGHT_SHADOWS )
      directionalLightShadow = directionalLightShadows[ i ];
      #ifdef USE_CASCADES
        directLight.color *= getSunShadow( directionalShadowMap[ i ], UNROLLED_LOOP_INDEX, directionalLightShadow, vDirectionalShadowCoord[ i ].xyz, directLight.visible && receiveShadow && FACES( directLight ) );
      #else
        directLight.color *= ( directLight.visible && receiveShadow && FACES( directLight ) ) ? getShadow( directionalShadowMap[ i ], directionalLightShadow.shadowMapSize, directionalLightShadow.shadowIntensity, directionalLightShadow.shadowBias, directionalLightShadow.shadowRadius, vDirectionalShadowCoord[ i ] ) : 1.0;
      #endif
    #endif
    RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
  }
  #pragma unroll_loop_end
#endif

#if ( NUM_RECT_AREA_LIGHTS > 0 ) && defined( RE_Direct_RectArea )
  #pragma unroll_loop_start
  for ( int i = 0; i < NUM_RECT_AREA_LIGHTS; i ++ ) {
    RE_Direct_RectArea( rectAreaLights[ i ], geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
  }
  #pragma unroll_loop_end
#endif

#ifdef RE_IndirectDiffuse
  vec3 irradiance = ambientLightColor;
  #ifdef USE_LIGHT_PROBES
    irradiance += getLightProbeIrradiance( lightProbe, geometryNormal );
  #endif
  #pragma unroll_loop_start
  for ( int i = 0; i < NUM_HEMI_LIGHTS; i ++ ) {
    irradiance += getHemisphereLightIrradiance( hemisphereLights[ i ], geometryNormal );
  }
  #pragma unroll_loop_end
#endif
#ifdef RE_IndirectSpecular
  #ifdef USE_ANISOTROPY
    vec3 radianceNormal = getAnisotropyBentNormal( geometryViewDir, geometryNormal, material.roughness, material.anisotropyB, material.anisotropy );
  #else
    vec3 radianceNormal = geometryNormal;
  #endif
  vec3 radiance = getIndirectLightRadiance( reflect( - geometryViewDir, radianceNormal ), radianceNormal, material.roughness );
  #ifdef USE_RETROREFLECTION
    // Looked at from the other side, it mirrors what is behind the one who looks.
    vec3 otherViewDir = reflect( - geometryViewDir, radianceNormal );
    radiance = mix( radiance, getIndirectLightRadiance( geometryViewDir, radianceNormal, material.roughness ), material.retroreflectivity );
  #endif
  vec3 clearcoatRadiance = vec3( 0.0 );
  #ifdef USE_CLEARCOAT
    clearcoatRadiance = getIndirectLightRadiance( reflect( - geometryViewDir, geometryClearcoatNormal ), geometryClearcoatNormal, material.clearcoatRoughness );
  #endif
#endif
`,
  lights_fragment_maps: /* glsl */ `
#if defined( USE_LIGHTMAP ) && defined( RE_IndirectDiffuse )
  irradiance += texture2D( lightMap, vLightMapUv ).rgb * lightMapIntensity;
#endif
#ifdef ENVMAP_TYPE_PMREM
  #ifdef RE_IndirectDiffuse
    irradiance += getIBLIrradiance( geometryNormal );
  #endif
  #ifdef RE_IndirectSpecular
    vec3 iblRadiance = getIBLRadiance( geometryViewDir, radianceNormal, material.roughness );
    #ifdef USE_RETROREFLECTION
      iblRadiance = mix( iblRadiance, getIBLRadiance( otherViewDir, radianceNormal, material.roughness ), material.retroreflectivity );
    #endif
    radiance += iblRadiance;
    #ifdef USE_CLEARCOAT
      clearcoatRadiance += getIBLRadiance( geometryViewDir, geometryClearcoatNormal, material.clearcoatRoughness );
    #endif
  #endif
#endif
`,
  lights_fragment_end: /* glsl */ `
#ifdef RE_IndirectDiffuse
  RE_IndirectDiffuse( irradiance, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
#endif
#ifdef RE_IndirectSpecular
  RE_IndirectSpecular( radiance, clearcoatRadiance, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
#endif
`,

  // The surroundings are a cube that is blurrier in every smaller copy: see PMREMGenerator, which decides how blurred each one is.
  envmap_common_pars_fragment: /* glsl */ `
#ifdef USE_ENVMAP
  uniform float envMapIntensity;
  uniform mat3 envMapRotation;
  uniform samplerCube envMap;
#endif
`,
  envmap_physical_pars_fragment: /* glsl */ `
#ifdef USE_ANISOTROPY
  // Brushed metal draws what it mirrors out across its lines, as if its normal leaned towards the eye.
  vec3 getAnisotropyBentNormal( const in vec3 viewDir, const in vec3 normal, const in float roughness, const in vec3 bitangent, const in float anisotropy ) {
    vec3 bentNormal = normalize( cross( cross( bitangent, viewDir ), bitangent ) );
    return normalize( mix( bentNormal, normal, pow4( 1.0 - anisotropy * ( 1.0 - roughness ) ) ) );
  }
#endif
#ifdef ENVMAP_TYPE_PMREM
  // The smallest copy holds what arrives at a surface from the whole half of the world it faces.
  vec3 getIBLIrradiance( const in vec3 normal ) {
    vec3 worldNormal = transformDirectionByInverseViewMatrix( normal, viewMatrix );
    return PI * textureLod( envMap, envMapRotation * worldNormal, ENVMAP_MAX_LOD ).rgb * envMapIntensity;
  }
  vec3 getIBLRadiance( const in vec3 viewDir, const in vec3 normal, const in float roughness ) {
    // The rougher a surface, the nearer to its normal lies most of what it mirrors.
    vec3 reflectVec = normalize( mix( reflect( - viewDir, normal ), normal, pow4( roughness ) ) );
    reflectVec = transformDirectionByInverseViewMatrix( reflectVec, viewMatrix );
    float r = saturate( roughness );
    return textureLod( envMap, envMapRotation * reflectVec, ENVMAP_MAX_LOD * r * ( 2.0 - r ) ).rgb * envMapIntensity;
  }
#endif
`,

  // The dull material: every bit of light goes out again in all directions alike.
  lights_lambert_pars_fragment: /* glsl */ `
varying vec3 vViewPosition;
struct LambertMaterial {
  vec3 diffuseColor;
};
void RE_Direct_Lambert( const in IncidentLight directLight, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in LambertMaterial material, inout ReflectedLight reflectedLight ) {
  reflectedLight.directDiffuse += saturate( dot( geometryNormal, directLight.direction ) ) * directLight.color * BRDF_Lambert( material.diffuseColor );
}
void RE_IndirectDiffuse_Lambert( const in vec3 irradiance, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in LambertMaterial material, inout ReflectedLight reflectedLight ) {
  reflectedLight.indirectDiffuse += irradiance * BRDF_Lambert( material.diffuseColor );
}
#define RE_Direct RE_Direct_Lambert
#define RE_IndirectDiffuse RE_IndirectDiffuse_Lambert
`,
  lights_lambert_fragment: /* glsl */ `
LambertMaterial material;
material.diffuseColor = diffuseColor.rgb;
`,
};

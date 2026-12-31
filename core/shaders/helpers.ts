/**
 * Pieces that no shader of this engine needs, but that many shaders from elsewhere ask for by these names: numbers packed into colours,
 * depths in and out of a camera's own measure, the shine of old-fashioned plastic, and all shadows at once.
 */
export const helpers = {
  packing: /* glsl */ `
vec3 packNormalToRGB( const in vec3 normal ) { return normalize( normal ) * 0.5 + 0.5; }
vec3 unpackRGBToNormal( const in vec3 rgb ) { return rgb.xyz * 2.0 - 1.0; }

// A number from 0 to 1 in colours of eight bits each. The roughest part comes first, and the last colour keeps what is left over.
const float PackUpscale = 256.0 / 255.0;
const float UnpackDownscale = 255.0 / 256.0;
vec4 packDepthToRGBA( const in float v ) {
  if ( v <= 0.0 ) return vec4( 0.0 );
  if ( v >= 1.0 ) return vec4( 1.0 );
  float whole;
  float rest = modf( v * 16777216.0, whole );
  float fine = modf( whole / 256.0, whole );
  float rough = modf( whole / 256.0, whole );
  return vec4( whole / 255.0, rough * PackUpscale, fine * PackUpscale, rest );
}
vec3 packDepthToRGB( const in float v ) {
  if ( v <= 0.0 ) return vec3( 0.0 );
  if ( v >= 1.0 ) return vec3( 1.0 );
  float whole;
  float rest = modf( v * 65536.0, whole );
  float rough = modf( whole / 256.0, whole );
  return vec3( whole / 255.0, rough * PackUpscale, rest );
}
vec2 packDepthToRG( const in float v ) {
  if ( v <= 0.0 ) return vec2( 0.0 );
  if ( v >= 1.0 ) return vec2( 1.0 );
  float whole;
  float rest = modf( v * 256.0, whole );
  return vec2( whole / 255.0, rest );
}
float unpackRGBAToDepth( const in vec4 v ) { return dot( v, vec4( UnpackDownscale, UnpackDownscale / 256.0, UnpackDownscale / 65536.0, 1.0 / 16777216.0 ) ); }
float unpackRGBToDepth( const in vec3 v ) { return dot( v, vec3( UnpackDownscale, UnpackDownscale / 256.0, 1.0 / 65536.0 ) ); }
float unpackRGToDepth( const in vec2 v ) { return dot( v, vec2( UnpackDownscale, 1.0 / 256.0 ) ); }
vec4 pack2HalfToRGBA( const in vec2 v ) {
  vec2 rest = fract( v * 255.0 );
  return vec4( v.x - rest.x / 255.0, rest.x, v.y - rest.y / 255.0, rest.y );
}
vec2 unpackRGBATo2Half( const in vec4 v ) { return v.xz + v.yw / 255.0; }

// A depth is 0 right in front of the camera and 1 as far as it sees. The z of a point as the camera sees it is below zero.
float viewZToOrthographicDepth( const in float viewZ, const in float near, const in float far ) { return ( viewZ + near ) / ( near - far ); }
float orthographicDepthToViewZ( const in float depth, const in float near, const in float far ) { return depth * ( near - far ) - near; }
float viewZToPerspectiveDepth( const in float viewZ, const in float near, const in float far ) { return ( ( near + viewZ ) * far ) / ( ( far - near ) * viewZ ); }
float perspectiveDepthToViewZ( const in float depth, const in float near, const in float far ) { return ( near * far ) / ( ( far - near ) * depth - far ); }
`,

  /** Blinn, "Models of Light Reflection for Computer Synthesized Pictures" (1977), made so that no light is won. */
  bsdfs: /* glsl */ `
float G_BlinnPhong_Implicit() { return 0.25; }
float D_BlinnPhong( const in float shininess, const in float dotNH ) { return RECIPROCAL_PI * ( shininess * 0.5 + 1.0 ) * pow( dotNH, shininess ); }
vec3 BRDF_BlinnPhong( const in vec3 lightDir, const in vec3 viewDir, const in vec3 normal, const in vec3 specularColor, const in float shininess ) {
  vec3 halfDir = normalize( lightDir + viewDir );
  vec3 fresnel = F_Schlick( specularColor, 1.0, saturate( dot( viewDir, halfDir ) ) );
  return fresnel * ( G_BlinnPhong_Implicit() * D_BlinnPhong( shininess, saturate( dot( normal, halfDir ) ) ) );
}
`,

  /** How much of all lights together gets through. For surfaces that show nothing but shadows. */
  shadowmask_pars_fragment: /* glsl */ `
float getShadowMask() {
  float shadow = 1.0;
  #ifdef USE_SHADOWMAP
    #ifdef USE_CASCADES
    #pragma unroll_loop_start
    for ( int i = 0; i < NUM_DIR_LIGHT_SHADOWS; i ++ ) {
      shadow *= getSunShadow( directionalShadowMap[ i ], UNROLLED_LOOP_INDEX, directionalLightShadows[ i ], vDirectionalShadowCoord[ i ].xyz, receiveShadow );
    }
    #pragma unroll_loop_end
    #else
    #pragma unroll_loop_start
    for ( int i = 0; i < NUM_DIR_LIGHT_SHADOWS; i ++ ) {
      shadow *= receiveShadow ? getShadow( directionalShadowMap[ i ], directionalLightShadows[ i ].shadowMapSize, directionalLightShadows[ i ].shadowIntensity, directionalLightShadows[ i ].shadowBias, directionalLightShadows[ i ].shadowRadius, vDirectionalShadowCoord[ i ] ) : 1.0;
    }
    #pragma unroll_loop_end
    #endif
    #pragma unroll_loop_start
    for ( int i = 0; i < NUM_SPOT_LIGHT_SHADOWS; i ++ ) {
      shadow *= receiveShadow ? getShadow( spotShadowMap[ i ], spotLightShadows[ i ].shadowMapSize, spotLightShadows[ i ].shadowIntensity, spotLightShadows[ i ].shadowBias, spotLightShadows[ i ].shadowRadius, vSpotLightCoord[ i ] ) : 1.0;
    }
    #pragma unroll_loop_end
    #if defined( SHADOW ) && defined( USE_LAMPS ) && defined( USE_LAMP_SHADOWS )
      // Of the lamps that stand in a table only those count that shine here.
      vec3 place = - vViewPosition;
      vec3 facing = normalize( vNormal );
      int everywhere = int( lampCells.w );
      ivec2 nearby = getLampsNearby( place );
      IncidentLight light;
      for ( int lamp = 0; lamp < everywhere + nearby.y; lamp ++ ) {
        int number = int( getLampEntry( lamp < everywhere ? int( lampCells.x * lampCells.y * lampCells.z ) + lamp : nearby.x + lamp - everywhere ) );
        getLampInfo( number, place, light );
        if ( receiveShadow && light.visible ) shadow *= getLampShadow( number, place, facing, 1.0 );
      }
    #endif
  #endif
  return shadow;
}
`,
};

/** What is known about the shadow of one light. Both shaders must have the same words here. */
const shadow = (light: string): string => `
  struct ${light}LightShadow {
    float shadowIntensity;
    float shadowBias;
    float shadowNormalBias;
    float shadowRadius;
    vec2 shadowMapSize;
  };`;

/** Whether a light gets through to a point. */
export const shadows = {
  shadowmap_pars_vertex: /* glsl */ `
#if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0
  ${shadow("Directional")}
  uniform DirectionalLightShadow directionalLightShadows[ NUM_DIR_LIGHT_SHADOWS ];
  uniform mat4 directionalShadowMatrix[ NUM_DIR_LIGHT_SHADOWS ];
  varying vec4 vDirectionalShadowCoord[ NUM_DIR_LIGHT_SHADOWS ];
#endif
#if defined( USE_SHADOWMAP ) && NUM_SPOT_LIGHT_SHADOWS > 0
  ${shadow("Spot")}
  uniform SpotLightShadow spotLightShadows[ NUM_SPOT_LIGHT_SHADOWS ];
#endif
#if NUM_SPOT_LIGHT_COORDS > 0
  uniform mat4 spotLightMatrix[ NUM_SPOT_LIGHT_COORDS ];
  varying vec4 vSpotLightCoord[ NUM_SPOT_LIGHT_COORDS ];
#endif
`,
  shadowmap_vertex: /* glsl */ `
#if ( defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0 ) || NUM_SPOT_LIGHT_COORDS > 0
  // Asked a little way out along the normal, a surface does not lie in its own shadow.
  #ifdef HAS_NORMAL
    vec3 shadowWorldNormal = transformDirectionByInverseViewMatrix( transformedNormal, viewMatrix );
  #else
    vec3 shadowWorldNormal = vec3( 0.0 );
  #endif
  #ifdef USE_SHADOWMAP
  #pragma unroll_loop_start
  for ( int i = 0; i < NUM_DIR_LIGHT_SHADOWS; i ++ ) {
    vDirectionalShadowCoord[ i ] = directionalShadowMatrix[ i ] * ( worldPosition + vec4( shadowWorldNormal * directionalLightShadows[ i ].shadowNormalBias, 0.0 ) );
  }
  #pragma unroll_loop_end
  #endif
  #pragma unroll_loop_start
  for ( int i = 0; i < NUM_SPOT_LIGHT_COORDS; i ++ ) {
    #if defined( USE_SHADOWMAP ) && ( UNROLLED_LOOP_INDEX < NUM_SPOT_LIGHT_SHADOWS )
      vSpotLightCoord[ i ] = spotLightMatrix[ i ] * ( worldPosition + vec4( shadowWorldNormal * spotLightShadows[ i ].shadowNormalBias, 0.0 ) );
    #else
      vSpotLightCoord[ i ] = spotLightMatrix[ i ] * worldPosition;
    #endif
  }
  #pragma unroll_loop_end
#endif
`,

  /**
   * A soft shadow after Fernando, "Percentage-Closer Soft Shadows" (2005). First it looks around for what stands in the way,
   * then it blurs by how far away that is, so a shadow is sharp where a thing touches the ground and soft farther off. The
   * grain this leaves is fine and even, and the film removes it. `light.shadow.radius` is the size of the light: 1 is a hard
   * sun, 6 is a window.
   */
  shadowmap_pars_fragment: /* glsl */ `
#if NUM_SPOT_LIGHT_COORDS > 0
  varying vec4 vSpotLightCoord[ NUM_SPOT_LIGHT_COORDS ];
#endif
#if NUM_SPOT_LIGHT_MAPS > 0
  uniform sampler2D spotLightMap[ NUM_SPOT_LIGHT_MAPS ];
  // What a picture in front of a lamp lets through. It is read in any case, so that the card knows which of its smaller copies it needs.
  vec3 getSlide( sampler2D slide, vec4 coord ) {
    vec3 at = coord.xyz / coord.w;
    vec3 colour = texture2D( slide, at.xy ).rgb;
    return all( lessThan( abs( at * 2.0 - 1.0 ), vec3( 1.0 ) ) ) ? colour : vec3( 1.0 );
  }
#endif
#ifdef USE_SHADOWMAP
  #if NUM_DIR_LIGHT_SHADOWS > 0
    ${shadow("Directional")}
    uniform DirectionalLightShadow directionalLightShadows[ NUM_DIR_LIGHT_SHADOWS ];
    uniform sampler2D directionalShadowMap[ NUM_DIR_LIGHT_SHADOWS ];
    varying vec4 vDirectionalShadowCoord[ NUM_DIR_LIGHT_SHADOWS ];
  #endif
  #if NUM_SPOT_LIGHT_SHADOWS > 0
    ${shadow("Spot")}
    uniform SpotLightShadow spotLightShadows[ NUM_SPOT_LIGHT_SHADOWS ];
    uniform sampler2D spotShadowMap[ NUM_SPOT_LIGHT_SHADOWS ];
  #endif

  float shadowNoise( vec2 p ) { return fract( 52.9829189 * fract( dot( p, vec2( 0.06711056, 0.00583715 ) ) ) ); }
  vec2 shadowDisk( int i, int n, float phi ) {
    float r = sqrt( ( float( i ) + 0.5 ) / float( n ) );
    float a = float( i ) * 2.399963229728653 + phi;
    return vec2( cos( a ), sin( a ) ) * r;
  }
  float getShadow( sampler2D shadowMap, vec2 shadowMapSize, float shadowIntensity, float shadowBias, float shadowRadius, vec4 shadowCoord ) {
    shadowCoord.xyz /= shadowCoord.w;
    shadowCoord.z += shadowBias;
    if ( shadowCoord.x < 0.0 || shadowCoord.x > 1.0 || shadowCoord.y < 0.0 || shadowCoord.y > 1.0 || shadowCoord.z > 1.0 ) return 1.0;
    #ifdef SHADOWMAP_TYPE_BASIC
      return mix( 1.0, step( shadowCoord.z, textureLod( shadowMap, shadowCoord.xy, 0.0 ).r ), shadowIntensity );
    #else
      float phi = shadowNoise( gl_FragCoord.xy ) * 6.2831853;
      vec2 texel = 1.0 / shadowMapSize;
      vec2 search = texel * ( 2.0 + shadowRadius * 7.0 );
      float blockers = 0.0, depthSum = 0.0;
      for ( int i = 0; i < 12; i ++ ) {
        float d = textureLod( shadowMap, shadowCoord.xy + shadowDisk( i, 12, phi ) * search, 0.0 ).r;
        if ( d < shadowCoord.z - 0.00002 ) { blockers += 1.0; depthSum += d; }
      }
      if ( blockers < 0.5 ) return 1.0;
      float gap = shadowCoord.z - depthSum / blockers;
      vec2 blur = texel * clamp( 0.9 + gap * shadowRadius * 260.0, 0.9, 1.0 + shadowRadius * 9.0 );
      float lit = 0.0;
      for ( int i = 0; i < 24; i ++ ) {
        lit += step( shadowCoord.z, textureLod( shadowMap, shadowCoord.xy + shadowDisk( i, 24, phi ) * blur, 0.0 ).r );
      }
      return mix( 1.0, lit / 24.0, shadowIntensity );
    #endif
  }

  #ifdef USE_CASCADES
    // Some suns follow the camera and have up to four maps side by side, each of a larger part of the world than the one before: see Cascades.
    // For each sun: how many (0 for one that does not do so), how wide the first of them is, how deep all of them are, and up to where each is used.
    uniform vec4 sunSizes[ NUM_DIR_LIGHT_SHADOWS ];
    // For each of its maps: where on it the camera is, how much smaller everything is there than on the first, and how far down the camera is.
    uniform vec4 sunPlaces[ NUM_DIR_LIGHT_SHADOWS * 4 ];

    // How much of a sun gets through, if anybody wants to know. With such maps the place is counted from the camera: near to it the card has to be
    // exact, and towards the horizon it loses the last digits of whatever is counted from farther away.
    float getSunShadow( sampler2D shadowMap, const in int sun, const in DirectionalLightShadow light, const in vec3 coord, const in bool wanted ) {
      vec4 size = sunSizes[ sun ];
      // How the surface goes on to the right and up. This asks the neighbours, so all of them have to do it. A compiler likes to put it off until it is
      // needed, and by then those beyond the horizon are gone. So the very first decision asks for it.
      vec3 right = dFdx( coord ) * size.yyz, up = dFdy( coord ) * size.yyz;
      float pixel = max( length( right ), length( up ) );
      if ( ! wanted || pixel > 1e9 ) return 1.0;
      int count = int( size.x );
      if ( count == 0 ) return getShadow( shadowMap, light.shadowMapSize, light.shadowIntensity, light.shadowBias, light.shadowRadius, vec4( coord, 1.0 ) );
      vec4 place;
      vec2 at;
      float rim = 1.0;
      int part = 0;
      for ( ; part < count; part ++ ) {
        place = sunPlaces[ sun * 4 + part ];
        at = coord.xy * place.z + place.xy;
        rim = max( abs( at.x - 0.5 ), abs( at.y - 0.5 ) ) * 2.0 / size.w;
        if ( rim < 1.0 ) break;
      }
      if ( part == count || coord.z + place.w > 1.0 ) return 1.0;
      // Towards its edge more and more points take the next one, so that nobody sees where one of them ends.
      if ( part < count - 1 && rim > 0.9 + 0.1 * shadowNoise( gl_FragCoord.xy + 47.0 ) ) {
        vec4 other = sunPlaces[ sun * 4 + part + 1 ];
        vec2 there = coord.xy * other.z + other.xy;
        if ( max( abs( there.x - 0.5 ), abs( there.y - 0.5 ) ) * 2.0 < size.w ) {
          place = other;
          at = there;
          part ++;
        }
      }
      float intensity = light.shadowIntensity;
      if ( part == count - 1 ) intensity *= saturate( ( 1.0 - max( abs( at.x - 0.5 ), abs( at.y - 0.5 ) ) * 2.0 / size.w ) * 10.0 );

      // From here on, across is measured in points of the map, and away from the sun in the measures of the world.
      float width = size.y / ( place.z * min( light.shadowMapSize.x, light.shadowMapSize.y ) );
      // How much farther away this surface is one point farther to the right, and one higher up. If all points of it are compared with that, however
      // steep it is, it never lies in its own shadow. What is left is that a point on the map only knows its own middle, that the card moves corners
      // to the nearest of 256 places in a point, the last digit, and that the card does not know better than this where on the surface it is.
      vec3 facing = cross( right, up );
      vec2 lean = facing.z == 0.0 ? vec2( 0.0 ) : clamp( - facing.xy / facing.z, - 100.0, 100.0 ) * width;
      float slip = 2e-7 * size.z + 0.005 * pixel;
      float deep = ( coord.z + place.w + light.shadowBias ) * size.z - slip - ( 0.52 + slip / width ) * ( abs( lean.x ) + abs( lean.y ) );
      vec2 corner = vec2( part & 1, part >> 1 );
      vec2 share = vec2( count > 1 ? 0.5 : 1.0, count > 2 ? 0.5 : 1.0 );
      vec2 point = 1.0 / light.shadowMapSize;
      #define SUN_DEPTH( off ) textureLod( shadowMap, ( corner + clamp( at + ( off ) * point, 0.5 * point, 1.0 - 0.5 * point ) ) * share, 0.0 ).r * size.z
      #ifdef SHADOWMAP_TYPE_BASIC
        return mix( 1.0, step( deep, SUN_DEPTH( 0.0 ) ), intensity );
      #else
        float phi = shadowNoise( gl_FragCoord.xy ) * 6.2831853;
        // What throws a shadow is looked for as far around as its edge could be blurred, if it stood thirty measures away.
        float search = clamp( 0.3 * light.shadowRadius / width, 2.0, 2.0 + 7.0 * light.shadowRadius );
        float blockers = 0.0, gaps = 0.0;
        for ( int i = 0; i < 12; i ++ ) {
          vec2 off = shadowDisk( i, 12, phi ) * search;
          float gap = deep + dot( lean, off ) - SUN_DEPTH( off );
          if ( gap > 0.0 ) {
            blockers += 1.0;
            gaps += gap;
          }
        }
        if ( blockers < 0.5 ) return 1.0;
        float blur = clamp( 0.01 * light.shadowRadius * gaps / ( blockers * width ), 0.9, 1.0 + 9.0 * light.shadowRadius );
        float lit = 0.0;
        for ( int i = 0; i < 24; i ++ ) {
          vec2 off = shadowDisk( i, 24, phi ) * blur;
          lit += step( deep + dot( lean, off ), SUN_DEPTH( off ) );
        }
        return mix( 1.0, lit / 24.0, intensity );
      #endif
    }
  #endif
#endif
`,
};

/** Light that goes through a surface. After Khronos, "KHR_materials_transmission" and "KHR_materials_volume", and their glTF Sample Viewer. */
export const glass = {
  glass_pars_vertex: /* glsl */ `
#ifdef USE_TRANSMISSION
  flat varying vec3 vModelScale;
#endif
`,
  glass_vertex: /* glsl */ `
#ifdef USE_TRANSMISSION
  vModelScale = vec3( length( modelMatrix[ 0 ].xyz ), length( modelMatrix[ 1 ].xyz ), length( modelMatrix[ 2 ].xyz ) );
#endif
`,
  transmission_pars_fragment: /* glsl */ `
#ifdef USE_TRANSMISSION
  uniform float transmission;
  uniform float thickness;
  uniform float attenuationDistance;
  uniform vec3 attenuationColor;
  #ifdef USE_TRANSMISSIONMAP
    uniform sampler2D transmissionMap;
  #endif
  #ifdef USE_THICKNESSMAP
    uniform sampler2D thicknessMap;
  #endif
  #ifdef USE_DISPERSION
    uniform float dispersion;
  #endif
  // Everything solid as it is seen from here, and copies of that, each half as large as the one before.
  uniform sampler2D transmissionSamplerMap;
  uniform mat4 projectionMatrix;
  flat varying vec3 vModelScale;

  // Four by four points of one copy, weighed by a cubic spline, so that nobody sees them as squares. The card mixes neighbours by itself, so
  // four looks at the right places do it: Sigg and Hadwiger, "Fast Third-Order Texture Filtering" (GPU Gems 2, 2005).
  vec4 smoothCopy( const in vec2 uv, const in int copy ) {
    vec2 size = vec2( textureSize( transmissionSamplerMap, copy ) );
    vec2 at = uv * size + 0.5;
    vec2 a = fract( at ), b = 1.0 - a;
    vec2 w0 = b * b * b / 6.0, w1 = ( 4.0 + a * a * ( 3.0 * a - 6.0 ) ) / 6.0, w3 = a * a * a / 6.0;
    vec2 near = w0 + w1, far = 1.0 - near;
    vec2 p = ( floor( at ) - 1.5 + w1 / near ) / size;
    vec2 q = ( floor( at ) + 0.5 + w3 / far ) / size;
    float lod = float( copy );
    return near.y * ( near.x * textureLod( transmissionSamplerMap, p, lod ) + far.x * textureLod( transmissionSamplerMap, vec2( q.x, p.y ), lod ) )
      + far.y * ( near.x * textureLod( transmissionSamplerMap, vec2( p.x, q.y ), lod ) + far.x * textureLod( transmissionSamplerMap, q, lod ) );
  }

  // What is seen through it along this way, which begins where the camera looks at it. All of it is as the camera sees it.
  vec4 lookThrough( const in vec3 way, const in float roughness, const in float ior ) {
    vec4 place = projectionMatrix * vec4( way - vViewPosition, 1.0 );
    vec2 uv = place.xy / place.w * 0.5 + 0.5;
    // Facets that bend nothing blur nothing either.
    float widest = log2( float( textureSize( transmissionSamplerMap, 0 ).x ) );
    float copy = min( widest * roughness * clamp( ior * 2.0 - 2.0, 0.0, 1.0 ), floor( widest ) );
    return mix( smoothCopy( uv, int( copy ) ), smoothCopy( uv, int( ceil( copy ) ) ), fract( copy ) );
  }

  // The way of the light from where it leaves it again. How large the thing is counts along the axes of the world.
  vec3 wayThrough( const in vec3 normal, const in vec3 viewDir, const in float thickness, const in float ior ) {
    vec3 way = ( vec4( normalize( refract( - viewDir, normal, 1.0 / ior ) ), 0.0 ) * viewMatrix ).xyz * thickness * vModelScale;
    return ( viewMatrix * vec4( way, 0.0 ) ).xyz;
  }

  // Beer's law: with every step the same share of each colour is lost.
  vec3 leftAfter( const in float way, const in vec3 color, const in float distance ) {
    float steps = way / distance;
    return steps == 0.0 ? vec3( 1.0 ) : exp( log( color ) * steps );
  }
#endif
`,
  // Rough glass keeps back what it mirrors. Where the page behind the canvas can be seen, coloured glass hides some of that.
  transmission_fragment: /* glsl */ `
#ifdef USE_TRANSMISSION
  material.transmission = transmission;
  material.thickness = thickness;
  #ifdef USE_TRANSMISSIONMAP
    material.transmission *= texture2D( transmissionMap, vTransmissionMapUv ).r;
  #endif
  #ifdef USE_THICKNESSMAP
    material.thickness *= texture2D( thicknessMap, vThicknessMapUv ).g;
  #endif
  vec4 behind = vec4( 0.0 );
  vec3 tint;
  #ifdef USE_DISPERSION
    // Each colour is bent by another angle.
    for ( int i = 0; i < 3; i ++ ) {
      float bend = ior + float( i - 1 ) * ( ior - 1.0 ) * 0.025 * dispersion;
      vec3 way = wayThrough( normal, geometryViewDir, material.thickness, bend );
      vec4 seen = lookThrough( way, material.roughness, bend );
      behind[ i ] = seen[ i ];
      behind.a += seen.a / 3.0;
      tint[ i ] = material.diffuseContribution[ i ] * leftAfter( length( way ), attenuationColor, attenuationDistance )[ i ];
    }
  #else
    vec3 way = wayThrough( normal, geometryViewDir, material.thickness, ior );
    behind = lookThrough( way, material.roughness, ior );
    tint = material.diffuseContribution * leftAfter( length( way ), attenuationColor, attenuationDistance );
  #endif
  vec3 kept = material.specularColorBlended * material.dfg.x + material.specularF90 * material.dfg.y;
  totalDiffuse = mix( totalDiffuse, ( 1.0 - kept ) * tint * behind.rgb, material.transmission );
  material.transmissionAlpha = mix( 1.0, 1.0 - ( 1.0 - behind.a ) * ( tint.r + tint.g + tint.b ) / 3.0, material.transmission );
#endif
`,
};

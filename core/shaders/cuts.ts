/** What leaves out points of a surface: planes that cut it, and chance where it is only half there. */
export const cuts = {
  clipping_planes_pars_vertex: /* glsl */ `
#if NUM_CLIPPING_PLANES > 0
  varying vec3 vClipPosition;
#endif
`,
  clipping_planes_vertex: /* glsl */ `
#if NUM_CLIPPING_PLANES > 0
  #ifdef USE_TILES
    // Every tile has a camera of its own, so the planes are told as they lie in the world.
    vClipPosition = - ( inverse( viewMatrix ) * mvPosition ).xyz;
  #else
    vClipPosition = - mvPosition.xyz;
  #endif
#endif
`,
  clipping_planes_pars_fragment: /* glsl */ `
#if NUM_CLIPPING_PLANES > 0
  varying vec3 vClipPosition;
  uniform vec4 clippingPlanes[ NUM_CLIPPING_PLANES ];
#endif
`,
  // The first planes cut each for itself. What the others cut away has to lie behind all of them.
  clipping_planes_fragment: /* glsl */ `
#if NUM_CLIPPING_PLANES > 0
  float uncut = 1.0, behindAll = float( UNION_CLIPPING_PLANES < NUM_CLIPPING_PLANES );
  for ( int i = 0; i < NUM_CLIPPING_PLANES; i ++ ) {
    float inFront = clippingPlanes[ i ].w - dot( vClipPosition, clippingPlanes[ i ].xyz );
    #ifdef ALPHA_TO_COVERAGE
      // Over the width of one pixel the edge fades out, and the card makes it smooth.
      float width = fwidth( inFront ) * 0.5;
      float there = smoothstep( - width, width, inFront );
    #else
      float there = float( inFront >= 0.0 );
    #endif
    if ( i < UNION_CLIPPING_PLANES ) uncut *= there;
    else behindAll *= 1.0 - there;
  }
  uncut *= 1.0 - behindAll;
  if ( uncut == 0.0 ) discard;
  #ifdef ALPHA_TO_COVERAGE
    diffuseColor.a *= uncut;
    if ( diffuseColor.a == 0.0 ) discard;
  #endif
#endif
`,

  // Wyman and McGuire, "Hashed Alpha Testing" (2017): the less there is of a surface, the fewer of its points are drawn. Chance decides which,
  // and it clings to the surface: the dice are thrown for small cubes in it that are about as large as a pixel.
  alphahash_pars_fragment: /* glsl */ `
#ifdef USE_ALPHAHASH
  float hashOf( const in vec2 v ) { return fract( 1.0e4 * sin( 17.0 * v.x + 0.1 * v.y ) * ( 0.1 + abs( sin( 13.0 * v.y + v.x ) ) ) ); }
  float hashOf( const in vec3 v ) { return hashOf( vec2( hashOf( v.xy ), v.z ) ); }
  float getAlphaHashThreshold( const in vec3 position ) {
    float fine = log2( 1.0 / ( 0.05 * max( length( dFdx( position ) ), length( dFdy( position ) ) ) ) );
    // Between two sizes of cubes the one goes over into the other.
    float over = fract( fine );
    float x = mix( hashOf( floor( exp2( floor( fine ) ) * position ) ), hashOf( floor( exp2( ceil( fine ) ) * position ) ), over );
    // A mixture of two dice falls into the middle too often. This makes every number equally likely again.
    float a = min( over, 1.0 - over );
    float even = x < a ? x * x / ( 2.0 * a * ( 1.0 - a ) ) : x < 1.0 - a ? ( x - 0.5 * a ) / ( 1.0 - a ) : 1.0 - ( 1.0 - x ) * ( 1.0 - x ) / ( 2.0 * a * ( 1.0 - a ) );
    return clamp( even, 1.0e-6, 1.0 );
  }
#endif
`,
  alphahash_fragment: /* glsl */ `
#ifdef USE_ALPHAHASH
  if ( diffuseColor.a < getAlphaHashThreshold( vPosition ) ) discard;
#endif
`,
};

/** What makes numbers go further than they do: colours between two steps of a screen, and depths over a very long way. */
export const reach = {
  dithering_pars_fragment: /* glsl */ `
#ifdef DITHERING
  // Half a step up or down by chance, and the green one the other way, which is seen even less.
  vec3 dithering( const in vec3 color ) {
    return color + vec3( 0.5, - 0.5, 0.5 ) / 255.0 * ( 1.0 - 2.0 * rand( gl_FragCoord.xy ) );
  }
#endif
`,
  dithering_fragment: /* glsl */ `
#ifdef DITHERING
  gl_FragColor.rgb = dithering( gl_FragColor.rgb );
#endif
`,

  // The depth is written as a logarithm, so that it is as exact far away as it is near, measured by how far away it is.
  logdepthbuf_pars_vertex: /* glsl */ `
#ifdef USE_LOGARITHMIC_DEPTH_BUFFER
  varying float vFragDepth;
  varying float vIsPerspective;
#endif
`,
  logdepthbuf_vertex: /* glsl */ `
#ifdef USE_LOGARITHMIC_DEPTH_BUFFER
  vFragDepth = 1.0 + gl_Position.w;
  vIsPerspective = float( isPerspectiveMatrix( projectionMatrix ) );
#endif
`,
  logdepthbuf_pars_fragment: /* glsl */ `
#ifdef USE_LOGARITHMIC_DEPTH_BUFFER
  uniform float logDepthBufFC;
  varying float vFragDepth;
  varying float vIsPerspective;
#endif
`,
  logdepthbuf_fragment: /* glsl */ `
#ifdef USE_LOGARITHMIC_DEPTH_BUFFER
  gl_FragDepth = vIsPerspective == 0.0 ? gl_FragCoord.z : log2( vFragDepth ) * logDepthBufFC * 0.5;
#endif
`,
};

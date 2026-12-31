const VARYINGS = /* glsl */ `
#ifndef FLAT_SHADED
  varying vec3 vNormal;
  #ifdef USE_TANGENT
    varying vec3 vTangent;
    varying vec3 vBitangent;
  #endif
#endif
#ifdef USE_NORMALMAP_OBJECTSPACE
  varying mat3 vNormalMatrix;
#endif
`;

/** Which way a surface faces at each point of the picture. */
export const normals = {
  normal_pars_vertex: VARYINGS,
  normal_pars_fragment: VARYINGS,

  normal_fragment_begin: /* glsl */ `
float faceDirection = gl_FrontFacing ? 1.0 : - 1.0;
#ifdef FLAT_SHADED
  vec3 normal = normalize( cross( dFdx( vViewPosition ), dFdy( vViewPosition ) ) );
  // At its horizon the neighbour of a point may lie behind whoever looks, and that turns it round. But whatever one sees looks back.
  if ( ! isOrthographic && dot( normal, vViewPosition ) < 0.0 ) normal = - normal;
#else
  vec3 normal = normalize( vNormal );
  #ifdef DOUBLE_SIDED
    normal *= faceDirection;
  #endif
#endif
#if defined( USE_NORMALMAP_TANGENTSPACE ) || defined( USE_CLEARCOAT_NORMALMAP ) || defined( USE_ANISOTROPY )
  #ifdef USE_TANGENT
    mat3 tbn = mat3( normalize( vTangent ), normalize( vBitangent ), normal );
  #elif defined( USE_NORMALMAP )
    mat3 tbn = getTangentFrame( - vViewPosition, normal, vNormalMapUv );
  #elif defined( USE_CLEARCOAT_NORMALMAP )
    mat3 tbn = getTangentFrame( - vViewPosition, normal, vClearcoatNormalMapUv );
  #else
    mat3 tbn = getTangentFrame( - vViewPosition, normal, vUv );
  #endif
  #ifdef DOUBLE_SIDED
    tbn[ 0 ] *= faceDirection;
    tbn[ 1 ] *= faceDirection;
  #endif
#endif
#ifdef USE_CLEARCOAT_NORMALMAP
  // The lacquer has a picture of its own.
  #ifdef USE_TANGENT
    mat3 tbn2 = tbn;
  #else
    mat3 tbn2 = getTangentFrame( - vViewPosition, normal, vClearcoatNormalMapUv );
    #ifdef DOUBLE_SIDED
      tbn2[ 0 ] *= faceDirection;
      tbn2[ 1 ] *= faceDirection;
    #endif
  #endif
#endif
vec3 nonPerturbedNormal = normal;
`,

  normalmap_pars_fragment: /* glsl */ `
#ifdef USE_NORMALMAP
  uniform sampler2D normalMap;
  uniform vec2 normalScale;
#endif
#if ( defined( USE_NORMALMAP_TANGENTSPACE ) || defined( USE_CLEARCOAT_NORMALMAP ) || defined( USE_ANISOTROPY ) ) && ! defined( USE_TANGENT )
  // Mikkelsen, "Bump Mapping Unparametrized Surfaces on the GPU" (2010), in the form of Schueler, "Normal Mapping Without
  // Precomputed Tangents" (ShaderX5, 2006): the directions in which the picture runs, from how it changes between neighbouring pixels.
  mat3 getTangentFrame( vec3 eye_pos, vec3 surf_norm, vec2 uv ) {
    vec2 across = dFdx( uv ), down = dFdy( uv );
    vec3 toX = cross( dFdy( eye_pos ), surf_norm ), toY = cross( surf_norm, dFdx( eye_pos ) );
    vec3 T = toX * across.x + toY * down.x;
    vec3 B = toX * across.y + toY * down.y;
    float det = max( dot( T, T ), dot( B, B ) );
    float scale = det == 0.0 ? 0.0 : inversesqrt( det );
    return mat3( T * scale, B * scale, surf_norm );
  }
#endif
`,
  bumpmap_pars_fragment: /* glsl */ `
#ifdef USE_BUMPMAP
  uniform sampler2D bumpMap;
  uniform float bumpScale;

  // Mikkelsen, "Bump Mapping Unparametrized Surfaces on the GPU" (2010), listing 2: how much higher the next pixel is, to the right and upwards.
  vec2 dHdxy_fwd() {
    float here = texture2D( bumpMap, vBumpMapUv ).x;
    vec2 there = vec2( texture2D( bumpMap, vBumpMapUv + dFdx( vBumpMapUv ) ).x, texture2D( bumpMap, vBumpMapUv + dFdy( vBumpMapUv ) ).x );
    return ( there - here ) * bumpScale;
  }
  // Listing 1. The steps are made equally long, so that bumps are as deep from near as from far.
  vec3 perturbNormalArb( vec3 surf_pos, vec3 surf_norm, vec2 dHdxy, float faceDirection ) {
    vec3 across = normalize( dFdx( surf_pos ) ), up = normalize( dFdy( surf_pos ) );
    vec3 toX = cross( up, surf_norm ), toY = cross( surf_norm, across );
    float area = dot( across, toX ) * faceDirection;
    return normalize( abs( area ) * surf_norm - sign( area ) * ( dHdxy.x * toX + dHdxy.y * toY ) );
  }
#endif
`,
  normal_fragment_maps: /* glsl */ `
#ifdef USE_NORMALMAP_OBJECTSPACE
  normal = texture2D( normalMap, vNormalMapUv ).xyz * 2.0 - 1.0;
  #ifdef FLIP_SIDED
    normal = - normal;
  #endif
  #ifdef DOUBLE_SIDED
    normal *= faceDirection;
  #endif
  normal = normalize( vNormalMatrix * normal );
#elif defined( USE_NORMALMAP_TANGENTSPACE )
  vec3 mapN = texture2D( normalMap, vNormalMapUv ).xyz * 2.0 - 1.0;
  mapN.xy *= normalScale;
  normal = normalize( tbn * mapN );
#elif defined( USE_BUMPMAP )
  normal = perturbNormalArb( - vViewPosition, normal, dHdxy_fwd(), faceDirection );
#endif
`,

  // A clear coat lies smoothly over the bumps under it, unless it has its own.
  clearcoat_normal_fragment_begin: /* glsl */ `
#ifdef USE_CLEARCOAT
  vec3 clearcoatNormal = nonPerturbedNormal;
#endif
`,
  clearcoat_normal_fragment_maps: /* glsl */ `
#ifdef USE_CLEARCOAT_NORMALMAP
  vec3 clearcoatMapN = texture2D( clearcoatNormalMap, vClearcoatNormalMapUv ).xyz * 2.0 - 1.0;
  clearcoatMapN.xy *= clearcoatNormalScale;
  clearcoatNormal = normalize( tbn2 * clearcoatMapN );
#endif
`,
};

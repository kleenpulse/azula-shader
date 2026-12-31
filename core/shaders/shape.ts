/** Where a point is and which way it faces, on its way from the geometry to the screen. */
export const shape = {
  begin_vertex: /* glsl */ `
vec3 transformed = vec3( position );
#ifdef USE_ALPHAHASH
  vPosition = transformed;
#endif
`,
  morphtarget_vertex: /* glsl */ `
#ifdef USE_MORPHTARGETS
  transformed += morphShift( 0 );
#endif
`,
  // A picture says how far each point is lifted off the surface.
  displacementmap_pars_vertex: /* glsl */ `
#ifdef USE_DISPLACEMENTMAP
  uniform sampler2D displacementMap;
  uniform float displacementScale;
  uniform float displacementBias;
#endif
`,
  displacementmap_vertex: /* glsl */ `
#ifdef USE_DISPLACEMENTMAP
  transformed += normalize( objectNormal ) * ( texture2D( displacementMap, vDisplacementMapUv ).x * displacementScale + displacementBias );
#endif
`,
  morphnormal_vertex: /* glsl */ `
#ifdef USE_MORPHNORMALS
  objectNormal += morphShift( 1 );
#endif
`,
  project_vertex: /* glsl */ `
vec4 mvPosition = vec4( transformed, 1.0 );
#ifdef USE_INSTANCING
  mvPosition = instanceMatrix * mvPosition;
#endif
mvPosition = modelViewMatrix * mvPosition;
gl_Position = projectionMatrix * mvPosition;
`,
  worldpos_vertex: /* glsl */ `
#if defined( USE_ENVMAP ) || defined( USE_SHADOWMAP ) || NUM_SPOT_LIGHT_COORDS > 0
  vec4 worldPosition = vec4( transformed, 1.0 );
  #ifdef USE_INSTANCING
    worldPosition = instanceMatrix * worldPosition;
  #endif
  worldPosition = modelMatrix * worldPosition;
#endif
`,

  beginnormal_vertex: /* glsl */ `
vec3 objectNormal = vec3( normal );
#ifdef USE_TANGENT
  vec3 objectTangent = tangent.xyz;
#endif
`,
  defaultnormal_vertex: /* glsl */ `
vec3 transformedNormal = objectNormal;
#ifdef USE_TANGENT
  vec3 transformedTangent = objectTangent;
#endif
#ifdef USE_INSTANCING
  // Dividing by the squared scales does the work of an inverse transpose, as long as nothing is sheared.
  mat3 im = mat3( instanceMatrix );
  transformedNormal = im * ( transformedNormal / vec3( dot( im[ 0 ], im[ 0 ] ), dot( im[ 1 ], im[ 1 ] ), dot( im[ 2 ], im[ 2 ] ) ) );
  #ifdef USE_TANGENT
    transformedTangent = im * transformedTangent;
  #endif
#endif
transformedNormal = normalMatrix * transformedNormal;
#ifdef FLIP_SIDED
  transformedNormal = - transformedNormal;
#endif
#ifdef USE_TANGENT
  transformedTangent = ( modelViewMatrix * vec4( transformedTangent, 0.0 ) ).xyz;
#endif
`,
  normal_vertex: /* glsl */ `
#ifndef FLAT_SHADED
  vNormal = normalize( transformedNormal );
  #ifdef USE_TANGENT
    vTangent = normalize( transformedTangent );
    vBitangent = normalize( cross( vNormal, vTangent ) * tangent.w );
    #ifdef FLIP_SIDED
      vBitangent = - vBitangent;
    #endif
  #endif
#endif
#ifdef USE_NORMALMAP_OBJECTSPACE
  // The picture says which way the thing itself looks there, so it has to be turned with the thing.
  vNormalMatrix = normalMatrix;
  #ifdef USE_INSTANCING
    vNormalMatrix *= mat3( im[ 0 ] / dot( im[ 0 ], im[ 0 ] ), im[ 1 ] / dot( im[ 1 ], im[ 1 ] ), im[ 2 ] / dot( im[ 2 ], im[ 2 ] ) );
  #endif
#endif
`,
};

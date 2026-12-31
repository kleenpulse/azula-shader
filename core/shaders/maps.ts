/** The usual pictures that lie on a surface. In a shader `map` goes with `USE_MAP`, `MAP_UV`, `mapTransform` and `vMapUv`, and the others likewise. */
export const MAPS = ["map", "alphaMap", "aoMap", "normalMap", "emissiveMap", "metalnessMap", "roughnessMap"] as const;
/** Those that few surfaces have. */
// prettier-ignore
export const SELDOM = [
  "lightMap", "bumpMap", "displacementMap", "specularMap", "specularColorMap", "specularIntensityMap", "clearcoatMap", "clearcoatNormalMap",
  "clearcoatRoughnessMap", "sheenColorMap", "sheenRoughnessMap", "iridescenceMap", "iridescenceThicknessMap", "anisotropyMap",
  "transmissionMap", "thicknessMap", "diffuseRoughnessMap",
] as const;
export const ALL_MAPS = [...MAPS, ...SELDOM] as const;

/** `SPECULAR_COLORMAP` for `specularColorMap`: that is how such names are written in shaders. */
export const loud = (map: string): string => map.replace(/[A-Z](?!ap$)/g, "_$&").toUpperCase();

const each = (text: (map: string, define: string, varying: string) => string): string =>
  ALL_MAPS.map((map) => `#ifdef USE_${loud(map)}${text(map, loud(map), `v${map[0]!.toUpperCase()}${map.slice(1)}Uv`)}\n#endif\n`).join("");

const COLOURED = "#if defined( USE_COLOR ) || defined( USE_COLOR_ALPHA )";

/** Pictures on a surface and what is read from them. */
export const maps = {
  // `vUv`, the coordinates as the geometry has them, is for shaders that ask for it with a define of their own.
  uv_pars_vertex: `
#if defined( USE_UV ) || defined( USE_ANISOTROPY )
  varying vec2 vUv;
#endif
${each((map, _, varying) => `\n  uniform mat3 ${map}Transform;\n  varying vec2 ${varying};`)}`,
  uv_vertex: `
#if defined( USE_UV ) || defined( USE_ANISOTROPY )
  vUv = uv;
#endif
${each((map, define, varying) => `\n  ${varying} = ( ${map}Transform * vec3( ${define}_UV, 1 ) ).xy;`)}`,
  uv_pars_fragment: `
#if defined( USE_UV ) || defined( USE_ANISOTROPY )
  varying vec2 vUv;
#endif
${each((_map, _define, varying) => `\n  varying vec2 ${varying};`)}`,

  color_pars_vertex: /* glsl */ `
${COLOURED} || defined( USE_INSTANCING_COLOR ) || defined( USE_BATCHING_COLOR )
  varying vec4 vColor;
#endif
`,
  color_vertex: /* glsl */ `
${COLOURED} || defined( USE_INSTANCING_COLOR ) || defined( USE_BATCHING_COLOR )
  vColor = vec4( 1.0 );
#endif
#ifdef USE_COLOR_ALPHA
  vColor *= color;
#elif defined( USE_COLOR )
  vColor.rgb *= color;
#endif
#ifdef USE_INSTANCING_COLOR
  vColor.rgb *= instanceColor;
#endif
#ifdef USE_BATCHING_COLOR
  vColor *= batchingColor;
#endif
`,
  color_pars_fragment: /* glsl */ `
${COLOURED}
  varying vec4 vColor;
#endif
`,
  color_fragment: /* glsl */ `
${COLOURED}
  diffuseColor *= vColor;
#endif
`,

  map_pars_fragment: /* glsl */ `
#ifdef USE_MAP
  uniform sampler2D map;
#endif
`,
  map_fragment: /* glsl */ `
#ifdef USE_MAP
  vec4 sampledDiffuseColor = texture2D( map, vMapUv );
  diffuseColor *= sampledDiffuseColor;
#endif
`,

  // The pictures of points, which either lie on the point itself or are read with the coordinates of the geometry.
  map_particle_pars_fragment: /* glsl */ `
#ifdef USE_POINTS_UV
  varying vec2 vUv;
#elif defined( USE_MAP ) || defined( USE_ALPHAMAP )
  uniform mat3 uvTransform;
#endif
#ifdef USE_MAP
  uniform sampler2D map;
#endif
#ifdef USE_ALPHAMAP
  uniform sampler2D alphaMap;
#endif
`,
  map_particle_fragment: /* glsl */ `
#ifdef USE_POINTS_UV
  vec2 uv = vUv;
#elif defined( USE_MAP ) || defined( USE_ALPHAMAP )
  vec2 uv = ( uvTransform * vec3( gl_PointCoord.x, 1.0 - gl_PointCoord.y, 1 ) ).xy;
#endif
#ifdef USE_MAP
  diffuseColor *= texture2D( map, uv );
#endif
#ifdef USE_ALPHAMAP
  diffuseColor.a *= texture2D( alphaMap, uv ).g;
#endif
`,

  alphamap_pars_fragment: /* glsl */ `
#ifdef USE_ALPHAMAP
  uniform sampler2D alphaMap;
#endif
`,
  alphamap_fragment: /* glsl */ `
#ifdef USE_ALPHAMAP
  diffuseColor.a *= texture2D( alphaMap, vAlphaMapUv ).g;
#endif
`,
  alphatest_pars_fragment: /* glsl */ `
#ifdef USE_ALPHATEST
  uniform float alphaTest;
#endif
`,
  alphatest_fragment: /* glsl */ `
#ifdef USE_ALPHATEST
  #ifdef ALPHA_TO_COVERAGE
    // The edge is one pixel wide, and the samples of that pixel share it between them.
    diffuseColor.a = smoothstep( alphaTest, alphaTest + fwidth( diffuseColor.a ), diffuseColor.a );
    if ( diffuseColor.a == 0.0 ) discard;
  #else
    if ( diffuseColor.a < alphaTest ) discard;
  #endif
#endif
`,

  // Occlusion, roughness and metalness are read from red, green and blue, so that one picture can hold all three.
  aomap_pars_fragment: /* glsl */ `
#ifdef USE_AOMAP
  uniform sampler2D aoMap;
  uniform float aoMapIntensity;
#endif
`,
  aomap_fragment: /* glsl */ `
#ifdef USE_AOMAP
  float ambientOcclusion = ( texture2D( aoMap, vAoMapUv ).r - 1.0 ) * aoMapIntensity + 1.0;
  #ifdef STANDARD
    float specularOcclusion = computeSpecularOcclusion( saturate( dot( geometryNormal, geometryViewDir ) ), ambientOcclusion, material.roughness );
    reflectedLight.indirectDiffuse *= computeMultiBounceOcclusion( ambientOcclusion, material.diffuseContribution );
    reflectedLight.indirectSpecular *= computeMultiBounceOcclusion( specularOcclusion, material.specularColorBlended );
    #ifdef USE_SHEEN
      sheenSpecularIndirect *= ambientOcclusion;
    #endif
    #ifdef USE_CLEARCOAT
      clearcoatSpecularIndirect *= computeSpecularOcclusion( saturate( dot( geometryClearcoatNormal, geometryViewDir ) ), ambientOcclusion, material.clearcoatRoughness );
    #endif
  #else
    reflectedLight.indirectDiffuse *= ambientOcclusion;
  #endif
#endif
`,
  roughnessmap_pars_fragment: /* glsl */ `
#ifdef USE_ROUGHNESSMAP
  uniform sampler2D roughnessMap;
#endif
`,
  roughnessmap_fragment: /* glsl */ `
float roughnessFactor = roughness;
#ifdef USE_ROUGHNESSMAP
  roughnessFactor *= texture2D( roughnessMap, vRoughnessMapUv ).g;
#endif
`,
  metalnessmap_pars_fragment: /* glsl */ `
#ifdef USE_METALNESSMAP
  uniform sampler2D metalnessMap;
#endif
`,
  metalnessmap_fragment: /* glsl */ `
float metalnessFactor = metalness;
#ifdef USE_METALNESSMAP
  metalnessFactor *= texture2D( metalnessMap, vMetalnessMapUv ).b;
#endif
`,

  // Light that has been worked out beforehand and lies on the surface like paint, and how much of a surface mirrors.
  lightmap_pars_fragment: /* glsl */ `
#ifdef USE_LIGHTMAP
  uniform sampler2D lightMap;
  uniform float lightMapIntensity;
#endif
`,
  specularmap_pars_fragment: /* glsl */ `
#ifdef USE_SPECULARMAP
  uniform sampler2D specularMap;
#endif
`,
  specularmap_fragment: /* glsl */ `
float specularStrength = 1.0;
#ifdef USE_SPECULARMAP
  specularStrength = texture2D( specularMap, vSpecularMapUv ).r;
#endif
`,

  emissivemap_pars_fragment: /* glsl */ `
#ifdef USE_EMISSIVEMAP
  uniform sampler2D emissiveMap;
#endif
`,
  emissivemap_fragment: /* glsl */ `
#ifdef USE_EMISSIVEMAP
  totalEmissiveRadiance *= texture2D( emissiveMap, vEmissiveMapUv ).rgb;
#endif
`,
};

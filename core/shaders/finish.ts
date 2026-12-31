/**
 * What can lie on a surface besides paint: a film as thin as that of a soap bubble, fuzz as on velvet, lines as in brushed steel, and
 * lacquer with pictures.
 */
export const finish = {
  /**
   * Belcour and Barla, "A Practical Extension to Microfacet Theory for the Modeling of Varying Iridescence" (2017). Light that is thrown back
   * by the film meets light that went through it and came back later. Which colours that puts out depends on how thick it is, and from where
   * one looks.
   */
  iridescence_fragment: /* glsl */ `
#ifdef USE_IRIDESCENCE
  const mat3 XYZ_TO_REC709 = mat3( 3.2404542, - 0.9692660, 0.0556434, - 1.5371385, 1.8760108, - 0.2040259, - 0.4985314, 0.0415560, 1.0572252 );

  // How much is thrown back head-on where one thing touches another, and the other way round. Next to air the index is 1.
  vec3 Fresnel0ToIor( const in vec3 fresnel0 ) {
    vec3 root = sqrt( fresnel0 );
    return ( 1.0 + root ) / ( 1.0 - root );
  }
  vec3 IorToFresnel0( const in vec3 below, const in float above ) { return pow2( ( below - above ) / ( below + above ) ); }

  // The colour of a path that is longer by so many nanometres, as the eye takes it: a sum of four bells, seen as waves.
  vec3 evalSensitivity( const in float OPD, const in vec3 shift ) {
    float phase = 2.0 * PI * OPD * 1.0e-9;
    vec3 val = vec3( 5.4856e-13, 4.4201e-13, 5.2481e-13 );
    vec3 pos = vec3( 1.6810e+06, 1.7953e+06, 2.2084e+06 );
    vec3 var = vec3( 4.3278e+09, 9.3046e+09, 6.6121e+09 );
    vec3 xyz = val * sqrt( 2.0 * PI * var ) * cos( pos * phase + shift ) * exp( - pow2( phase ) * var );
    xyz.x += 9.7470e-14 * sqrt( 2.0 * PI * 4.5282e+09 ) * cos( 2.2399e+06 * phase + shift.x ) * exp( - 4.5282e+09 * pow2( phase ) );
    return XYZ_TO_REC709 * ( xyz / 1.0685e-7 );
  }

  vec3 evalIridescence( const in float outsideIOR, const in float eta2, const in float cosTheta1, const in float thinFilmThickness, const in vec3 baseF0 ) {
    // A film that is hardly there bends nothing.
    float filmIOR = mix( outsideIOR, eta2, smoothstep( 0.0, 0.03, thinFilmThickness ) );
    float cosTheta2Sq = 1.0 - pow2( outsideIOR / filmIOR ) * ( 1.0 - pow2( cosTheta1 ) );
    // Nothing gets in at so flat an angle.
    if ( cosTheta2Sq < 0.0 ) return vec3( 1.0 );
    float cosTheta2 = sqrt( cosTheta2Sq );

    // Where the air touches the film, and where the film touches the surface. Whoever is turned back by something denser lags half a wave.
    float R12 = F_Schlick( pow2( ( filmIOR - outsideIOR ) / ( filmIOR + outsideIOR ) ), 1.0, cosTheta1 );
    float T121 = 1.0 - R12;
    vec3 baseIOR = Fresnel0ToIor( clamp( baseF0, 0.0, 0.9999 ) );
    vec3 R23 = F_Schlick( IorToFresnel0( baseIOR, filmIOR ), 1.0, cosTheta2 );
    vec3 phi = vec3( filmIOR < outsideIOR ? 0.0 : PI ) + PI * vec3( lessThan( baseIOR, vec3( filmIOR ) ) );

    vec3 R123 = clamp( R12 * R23, 1e-5, 0.9999 );
    vec3 r123 = sqrt( R123 );
    vec3 Rs = pow2( T121 ) * R23 / ( 1.0 - R123 );
    float OPD = 2.0 * filmIOR * thinFilmThickness * cosTheta2;
    // All that comes back whatever its colour, and then the first two waves of it.
    vec3 sum = R12 + Rs;
    vec3 Cm = Rs - T121;
    for ( int m = 1; m <= 2; m ++ ) {
      Cm *= r123;
      sum += Cm * 2.0 * evalSensitivity( float( m ) * OPD, float( m ) * phi );
    }
    return max( sum, vec3( 0.0 ) );
  }
#endif
`,
  iridescence_pars_fragment: /* glsl */ `
#ifdef USE_IRIDESCENCEMAP
  uniform sampler2D iridescenceMap;
#endif
#ifdef USE_IRIDESCENCE_THICKNESSMAP
  uniform sampler2D iridescenceThicknessMap;
#endif
`,
  clearcoat_pars_fragment: /* glsl */ `
#ifdef USE_CLEARCOATMAP
  uniform sampler2D clearcoatMap;
#endif
#ifdef USE_CLEARCOAT_NORMALMAP
  uniform sampler2D clearcoatNormalMap;
  uniform vec2 clearcoatNormalScale;
#endif
#ifdef USE_CLEARCOAT_ROUGHNESSMAP
  uniform sampler2D clearcoatRoughnessMap;
#endif
`,
};

/** The fuzz of cloth, for the functions of the physical material. */
export const SHEEN = /* glsl */ `
vec3 sheenSpecularDirect = vec3( 0.0 );
vec3 sheenSpecularIndirect = vec3( 0.0 );
#ifdef USE_SHEEN
  // Estevez and Kulla, "Production Friendly Microfacet Sheen BRDF" (2017): fibres that stand on end. Those hide each other as Neubelt and
  // Pettineo have it in "Crafting a Next-gen Material Pipeline for The Order: 1886" (2013).
  vec3 BRDF_Sheen( const in vec3 lightDir, const in vec3 viewDir, const in vec3 normal, const in vec3 sheenColor, const in float sheenRoughness ) {
    float dotNL = saturate( dot( normal, lightDir ) ), dotNV = saturate( dot( normal, viewDir ) );
    float sin2h = max( 1.0 - pow2( saturate( dot( normal, normalize( lightDir + viewDir ) ) ) ), 0.0078125 );
    float invAlpha = 1.0 / pow2( sheenRoughness );
    float D = ( 2.0 + invAlpha ) * pow( sin2h, invAlpha * 0.5 ) / ( 2.0 * PI );
    return sheenColor * ( D * saturate( 1.0 / ( 4.0 * ( dotNL + dotNV - dotNL * dotNV ) ) ) );
  }
  // A curve that comes close to how much of white light from all sides they send this way.
  float IBLSheenBRDF( const in vec3 normal, const in vec3 viewDir, const in float roughness ) {
    float r2 = roughness * roughness, rInv = 1.0 / ( roughness + 0.1 );
    float a = - 1.9362 + 1.0678 * roughness + 0.4573 * r2 - 0.8469 * rInv;
    float b = - 0.6014 + 0.5538 * roughness - 0.4670 * r2 - 0.1255 * rInv;
    return saturate( exp( a * saturate( dot( normal, viewDir ) ) + b ) );
  }
#endif
`;
/** The same for a surface that is brushed or has a film on it. */
export const LAYERED = /* glsl */ `
vec3 BRDF_GGX_Base( const in vec3 lightDir, const in vec3 viewDir, const in vec3 normal, const in PhysicalMaterial material ) {
#if ! defined( USE_IRIDESCENCE ) && ! defined( USE_ANISOTROPY )
  return BRDF_GGX( lightDir, viewDir, normal, material.specularColorBlended, material.specularF90, material.roughness );
#else
  float alpha = pow2( max( material.roughness, MIN_ROUGHNESS ) );
  vec3 halfDir = normalize( lightDir + viewDir );
  float dotNL = saturate( dot( normal, lightDir ) ), dotNV = saturate( dot( normal, viewDir ) ), dotNH = saturate( dot( normal, halfDir ) );
  vec3 F = F_Schlick( material.specularColorBlended, material.specularF90, saturate( dot( viewDir, halfDir ) ) );
  #ifdef USE_IRIDESCENCE
    F = mix( F, material.iridescenceFresnel, material.iridescence );
  #endif
  #ifdef USE_ANISOTROPY
    // Burley, "Physically Based Shading at Disney" (2012), and Heitz (2014): facets that lean over more to one side than to the other.
    vec3 T = material.anisotropyT, B = material.anisotropyB;
    float alphaT = max( material.alphaT, alpha );
    float gv = dotNL * length( vec3( alphaT * dot( T, viewDir ), alpha * dot( B, viewDir ), dotNV ) );
    float gl = dotNV * length( vec3( alphaT * dot( T, lightDir ), alpha * dot( B, lightDir ), dotNL ) );
    float V = 0.5 / max( gv + gl, EPSILON );
    float a2 = alphaT * alpha;
    highp vec3 v = vec3( alpha * dot( T, halfDir ), alphaT * dot( B, halfDir ), a2 * dotNH );
    float D = RECIPROCAL_PI * a2 * pow2( a2 / dot( v, v ) );
  #else
    float V = V_GGX_SmithCorrelated( alpha, dotNL, dotNV );
    float D = D_GGX( alpha, dotNH );
  #endif
  return F * ( V * D );
#endif
}
`;

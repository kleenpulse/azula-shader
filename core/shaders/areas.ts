import { LinearFilter } from "../constants.ts";
import { DataTexture } from "../textures/kinds.ts";

/** The table has so many places on each side, and these are the numbers that its largest bytes stand for. */
export const LOBES = 16;
export const LOBE_TOPS = [2.2, 1, 1.5, 5.1] as const;
/** Worked out by tools/lobes.ts, which says what is in it. */
// prettier-ignore
const TABLE =
  "dP8AAHT/AAB0/wAAdP8AAHT/AABz/QAAcvsAAHH4AABu8gAAaukAAGXeAABf0AAAV8AAAFCwAABJoAAAQZAAAHT+AAB0/gAAdP4AAHT+AAB0/gAAc/wAAHL6AgFx9wIBbvEDAmrpAwNl3QMDX9ADBF" +
  "jAAgRQsAEFSaABBUGQAAV0+gAAdPoAAHT6AAB0+wAAdPsBAXP5AQBy9wQCcfQFA27uBgRq5gcGZdwGB1/PBQhYwAQJULADCUmgAQpBkAAJdPUAAHT1AAB09QAAdPUAAHT1BANz8wMCcvIGBHDuBwVt" +
  "6QkHaeIKCWPYCQtezAgMV78GDVCvBA5JoAIOQpAADnTtAAB07QAAdO0AAHTtAQF07QYDc+wHBHLqCAVw5wsHbOMNCmjdDQxi1AwPXMkKEVa9BxJQrwUTSaACE0KRABN04wAAdOMAAHTjAQB04wIBdO" +
  "IHBHPiCgZx4AsHb94OCmvbEQ1m1hEQYM8QE1vFDRZVugkXUK4GGEqgAxhCkQAYdNYAAHTWAAB01gEBdNYDAnTWCQVz1g0IcdQOCm7TEw5p0RURZM4WFV/IFBhZwRAbVbcLHFCtBx1KoAMdQpIAHXTH" +
  "AAB0xwEAdMcCAXTIBQN0xwwHc8cRC3HGFQ5txRgSaMUbFmLEGxpdwRgeWLwTIFS0DSJQrAgiSqAEIkOTACJ0tgAAdLYBAXS2AwJ0tgoGc7YQCnK2Fg5wthwTbLYfF2a4IhxguiAgXLkcJFe3FiZTsQ" +
  "8oUKoJKEugBChDlAAndKMAAHSjAQF0owUDdKMOCXOjFg5yox0Tb6QkGWqmKB5kqikjX64nKFqxIStXsRotU64RLlCpCi5MoQUtRJYALHSOAAB0jgIBdI4HBXSOEwxzjh0Tco4nGm6QLyFolDMnYpox" +
  "LF6iLTBaqCYzV6sdNVSqFDVRqAs0TaIFM0WYADF0dgEAdHYDAnR2CwdzdhoRc3YoGnF3NCNseT8sZoJAM2GLPDhclTQ7Wp8rPVelIT1UpxY8UacMO06kBjlGmwA3dFwBAXRcBAN0XBILc1wmGHJcOS" +
  "VuXkgxaGVPO2VvT0JgfEhHXoo9SVuWMUhYnyRHVqUYRVOnDUJQpwY/SJ8APHQ/AQF0PwcEdD8dEnM/OiVwQVQ3aUZkR2VPaFJiXmFYZXBaWmlyRllfjjdWWZkrUlejGk5VqQ5KUqsGRkulAEJ0IQMC" +
  "dCEOCXMhOSRwIWlFZiaLYmUvlnNsOol5bkhrd2tVZHNqY1RtY409Zl6TNGBepRxZW7EQU1i2B05RsQBI1gCQZKoB/9anBP/7pQf0+JkO4uaTHNfOgymVtoM3cKJ3SWyRc3VQg3B+QXZpmi9rYaokYl" +
  "7EElpizQhTYNEATQ==";

let table: DataTexture | undefined;
/** What the shaders read as `lobeTable`. */
export function lobeTable(): DataTexture {
  if (!table) {
    table = new DataTexture(
      Uint8Array.from(atob(TABLE), (letter) => letter.charCodeAt(0)),
      LOBES,
      LOBES,
    );
    table.name = "LOBES";
    table.minFilter = table.magFilter = LinearFilter;
    table.needsUpdate = true;
  }
  return table;
}

/** Glowing rectangles. */
export const areas = {
  area_lights_pars_fragment: /* glsl */ `
#if NUM_RECT_AREA_LIGHTS > 0
  struct RectAreaLight {
    vec3 color;
    vec3 position;
    vec3 halfWidth;
    vec3 halfHeight;
  };
  uniform RectAreaLight rectAreaLights[ NUM_RECT_AREA_LIGHTS ];
  uniform sampler2D lobeTable;

  // The angle between two directions divided by its sine. Abramowitz and Stegun, "Handbook of Mathematical Functions" (1964), 4.4.45.
  float getAngleOverSine( const in float cosine ) {
    float x = abs( cosine );
    float narrow = ( 1.5707288 + x * ( - 0.2121144 + x * ( 0.0742610 - 0.0187293 * x ) ) ) * inversesqrt( 1.0 + x );
    return cosine > 0.0 ? narrow : PI * inversesqrt( max( 1.0 - x * x, 1e-7 ) ) - narrow;
  }
  float getEdgeShare( const in vec3 a, const in vec3 b ) {
    return ( a.x * b.y - a.y * b.x ) * getAngleOverSine( dot( a, b ) );
  }
  // How much of what a matt surface sees is taken up by a polygon. The surface looks along z. Lambert, "Photometria" (1760): the sum over all
  // edges of the angle that each takes up. Whatever lies below the horizon is cut off, and there the way back along it counts as an edge.
  float getShareOfView( const in vec3 corners[ 4 ] ) {
    float sum = 0.0;
    vec3 down = vec3( 0.0 );
    vec3 up = vec3( 0.0 );
    for ( int i = 0; i < 4; i ++ ) {
      vec3 a = corners[ i ];
      vec3 b = corners[ ( i + 1 ) & 3 ];
      if ( a.z <= 0.0 && b.z <= 0.0 ) continue;
      if ( a.z <= 0.0 ) a = up = vec3( normalize( mix( a.xy, b.xy, a.z / ( a.z - b.z ) ) ), 0.0 );
      else if ( b.z <= 0.0 ) b = down = vec3( normalize( mix( a.xy, b.xy, a.z / ( a.z - b.z ) ) ), 0.0 );
      sum += getEdgeShare( normalize( a ), normalize( b ) );
    }
    sum += getEdgeShare( down, up );
    return max( sum * RECIPROCAL_PI * 0.5, 0.0 );
  }

  // The corners from where the light arrives: x towards the eye along the surface, z away from it.
  void getCorners( const in RectAreaLight area, const in vec3 position, const in vec3 normal, const in vec3 viewDir, out vec3 corners[ 4 ] ) {
    vec3 along = viewDir - normal * dot( normal, viewDir );
    float away = length( along );
    // Seen head-on any direction will do.
    along = away > 1e-4 ? along / away : normalize( cross( normal, abs( normal.x ) < 0.5 ? vec3( 1.0, 0.0, 0.0 ) : vec3( 0.0, 1.0, 0.0 ) ) );
    mat3 frame = mat3( along, cross( normal, along ), normal );
    vec3 middle = area.position - position;
    corners[ 0 ] = ( middle - area.halfWidth - area.halfHeight ) * frame;
    corners[ 1 ] = ( middle + area.halfWidth - area.halfHeight ) * frame;
    corners[ 2 ] = ( middle + area.halfWidth + area.halfHeight ) * frame;
    corners[ 3 ] = ( middle - area.halfWidth + area.halfHeight ) * frame;
  }

  // The same for what GGX facets mirror, which looks like a cosine that is narrowed, leant and tilted. Heitz, Dupuy, Hill and Neubelt, "Real-Time
  // Polygonal-Light Shading with Linearly Transformed Cosines" (2016): undo that to the corners, and they are seen by a matt surface again.
  float getShareOfMirror( const in vec3 corners[ 4 ], const in float roughness, const in float dotNV ) {
    vec2 place = ( vec2( roughness, sqrt( 1.0 - dotNV ) ) * ${LOBES - 1}.0 + 0.5 ) / ${LOBES}.0;
    vec4 lobe = textureLod( lobeTable, place, 0.0 ) * vec4( ${LOBE_TOPS.map((top) => top.toFixed(1)).join(", ")} );
    float alpha = pow2( roughness );
    // The middle of it is where a mirror looks, a little nearer to the normal.
    float back = lobe.w * alpha;
    vec2 tilt = mat2( cos( back ), - sin( back ), sin( back ), cos( back ) ) * vec2( dotNV, sqrt( 1.0 - dotNV * dotNV ) );
    vec3 changed[ 4 ];
    for ( int i = 0; i < 4; i ++ ) {
      vec3 corner = corners[ i ];
      float z = corner.z * tilt.x - corner.x * tilt.y;
      float x = ( corner.x * tilt.x + corner.z * tilt.y ) / ( 2.0 * alpha );
      changed[ i ] = vec3( ( x + lobe.z * z ) / lobe.x, corner.y / ( 2.0 * alpha * max( lobe.y, 0.002 ) ), z );
    }
    return getShareOfView( changed );
  }
#endif
`,

  area_lights_physical_pars_fragment: /* glsl */ `
#if NUM_RECT_AREA_LIGHTS > 0
  void RE_Direct_RectArea_Physical( const in RectAreaLight rectAreaLight, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in PhysicalMaterial material, inout ReflectedLight reflectedLight ) {
    vec3 corners[ 4 ];
    #ifdef USE_CLEARCOAT
      float dotNVcc = saturate( dot( geometryClearcoatNormal, geometryViewDir ) );
      vec2 fab = textureLod( dfgLUT, vec2( material.clearcoatRoughness, dotNVcc ), 0.0 ).rg;
      getCorners( rectAreaLight, geometryPosition, geometryClearcoatNormal, geometryViewDir, corners );
      clearcoatSpecularDirect += rectAreaLight.color * ( CLEARCOAT_F0 * fab.x + fab.y ) * getShareOfMirror( corners, material.clearcoatRoughness, dotNVcc );
    #endif
    getCorners( rectAreaLight, geometryPosition, geometryNormal, geometryViewDir, corners );
    vec3 irradiance = PI * getShareOfView( corners ) * rectAreaLight.color;
    // In whatever is left it is taken for a lamp in its own middle.
    vec3 L = normalize( rectAreaLight.position - geometryPosition );
    vec3 light = rectAreaLight.color;
    #ifdef USE_SHEEN
      sheenSpecularDirect += irradiance * BRDF_Sheen( L, geometryViewDir, geometryNormal, material.sheenColor, material.sheenRoughness );
      float caught = 1.0 - max3( material.sheenColor ) * max( IBLSheenBRDF( geometryNormal, geometryViewDir, material.sheenRoughness ), IBLSheenBRDF( geometryNormal, L, material.sheenRoughness ) );
      irradiance *= caught;
      light *= caught;
    #endif
    vec3 f0 = UNDER_FILM( material.specularColorBlended, mix( material.iridescenceF0Dielectric, material.iridescenceF0Metallic, material.metalness ) );
    vec3 share = ( f0 * material.dfg.x + material.specularF90 * material.dfg.y ) * material.multiScatteringCompensation;
    float dotNV = saturate( dot( geometryNormal, geometryViewDir ) );
    float seen = getShareOfMirror( corners, material.roughness, dotNV );
    vec3 F = F_Schlick( material.specularColor, material.specularF90, saturate( dot( geometryViewDir, normalize( L + geometryViewDir ) ) ) );
    #ifdef USE_RETROREFLECTION
      vec3 W = reflect( - geometryViewDir, geometryNormal );
      getCorners( rectAreaLight, geometryPosition, geometryNormal, W, corners );
      seen = mix( seen, getShareOfMirror( corners, material.roughness, dotNV ), material.retroreflectivity );
      F = mix( F, F_Schlick( material.specularColor, material.specularF90, saturate( dot( W, normalize( L + W ) ) ) ), material.retroreflectivity );
    #endif
    reflectedLight.directSpecular += light * share * seen;
    reflectedLight.directDiffuse += irradiance * BRDF_Paint( L, geometryViewDir, geometryNormal, material ) * ( 1.0 - F );
  }
  #define RE_Direct_RectArea RE_Direct_RectArea_Physical
#endif
`,
};

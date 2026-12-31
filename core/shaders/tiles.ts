/**
 * Where a tile lies on its map, from the number that says so: see `codeOf`. The first two are its lower left corner, the third its side, as
 * parts of the map.
 */
const PLACE_OF_TILE = /* glsl */ `
vec3 placeOfTile( const in int code ) {
  float side = 1.0 / float( 1 << ( code >> 14 ) );
  return vec3( vec2( code & 127, ( code >> 7 ) & 127 ) * side, side );
}
`;

/**
 * Things that are drawn into tiles have no common camera. Each finds that of its tile in a table (see `Tiles`), under the names that a
 * shader is used to, and with a projection that ends in the tile.
 */
export const CAMERA_OF_TILE = /* glsl */ `
uniform highp sampler2D tileTable;
mat4 projectionMatrix;
mat4 viewMatrix;
vec3 cameraPosition;
vec3 cameraRest;
// The middle of the tile, and half of its side, on a map that goes from -1 to 1.
vec3 tileOnMap;
${PLACE_OF_TILE}
void lookFromTile( const in int number ) {
  ivec2 at = ivec2( ( number & 255 ) * 4, number >> 8 );
  vec4 middle = texelFetch( tileTable, at, 0 );
  vec4 rest = texelFetch( tileTable, at + ivec2( 1, 0 ), 0 );
  vec4 right = texelFetch( tileTable, at + ivec2( 2, 0 ), 0 );
  vec4 up = texelFetch( tileTable, at + ivec2( 3, 0 ), 0 );
  vec3 back = cross( right.xyz, up.xyz );
  cameraPosition = middle.xyz;
  cameraRest = rest.xyz;
  mat3 turn = transpose( mat3( right.xyz, up.xyz, back ) );
  viewMatrix = mat4( vec4( turn[ 0 ], 0.0 ), vec4( turn[ 1 ], 0.0 ), vec4( turn[ 2 ], 0.0 ), vec4( - ( turn * ( middle.xyz + rest.xyz ) ), 1.0 ) );
  vec3 place = placeOfTile( int( rest.w ) );
  tileOnMap = vec3( place.xy * 2.0 + place.z - 1.0, place.z );
  float narrow = middle.w * place.z;
  projectionMatrix = mat4( vec4( narrow, 0.0, 0.0, 0.0 ), vec4( 0.0, narrow, 0.0, 0.0 ), vec4( - tileOnMap.xy, right.w, - 1.0 ), vec4( 0.0, 0.0, up.w, 0.0 ) );
}
`;

/**
 * How much of the light of a lamp gets to a point: softly for a point on a surface, with one look for one in the air. A shader of one's own
 * can use it too. It has to define `USE_LAMP_SHADOWS` and to declare `lampTable`.
 */
const LAMP_SHADOWS = /* glsl */ `
#ifdef USE_LAMP_SHADOWS
  // The shadows of all lamps are on one map. Each has up to six tiles of it, one for each direction in the world: see tiles.ts.
  uniform highp sampler2DShadow lampShadows;
  ${PLACE_OF_TILE}
  // Where more is written about the shadow of a lamp. The first number is 0 if it throws none.
  ivec3 getLampShadowPlace( const in int number ) {
    int row = int( texelFetch( lampTable, ivec2( ( number & 255 ) * 4 + 3, number >> 8 ), 0 ).x );
    return ivec3( row, ( row & 255 ) * 4, row >> 8 );
  }
  // Where on the map a point is, and how far away it may be there without lying in a shadow. p goes from the lamp to the point, along
  // the axes of the world. Below zero, nothing stands in the way in this direction.
  vec3 findOnLampMap( const in ivec2 place, const in vec3 p, const in vec4 range, const in vec4 tile ) {
    vec3 far = abs( p );
    float away = max( far.x, max( far.y, far.z ) );
    int face;
    vec2 q;
    if ( far.x == away ) { face = p.x > 0.0 ? 0 : 1; q = vec2( p.x > 0.0 ? p.z : - p.z, p.y ); }
    else if ( far.y == away ) { face = p.y > 0.0 ? 2 : 3; q = vec2( p.x, p.y > 0.0 ? p.z : - p.z ); }
    else { face = p.z > 0.0 ? 4 : 5; q = vec2( p.z > 0.0 ? - p.x : p.x, p.y ); }
    int code = int( texelFetch( lampTable, place + ivec2( face >> 2, 0 ), 0 )[ face & 3 ] );
    if ( code < 0 ) return vec3( - 1.0 );
    vec3 onMap = placeOfTile( code );
    return vec3( onMap.xy + onMap.z * ( 0.5 + q / away * tile.z ), range.x + range.y / away + range.z );
  }
  // For whoever looks at many points in the light of one lamp. What is written about its shadow is the same for all of them.
  struct LampShadow { ivec3 row; vec4 range; vec4 tile; };
  LampShadow getLampShadowInfo( const in int number ) {
    ivec3 row = getLampShadowPlace( number );
    if ( row.x == 0 ) return LampShadow( row, vec4( 0.0 ), vec4( 0.0 ) );
    return LampShadow( row, texelFetch( lampTable, row.yz + ivec2( 2, 0 ), 0 ), texelFetch( lampTable, row.yz + ivec2( 3, 0 ), 0 ) );
  }
  // way goes from the lamp to the point in the air, as the camera sees it.
  float getLampShadowInAir( const in LampShadow lampShadow, const in vec3 way ) {
    if ( lampShadow.row.x == 0 ) return 1.0;
    vec3 onMap = findOnLampMap( lampShadow.row.yz, ( vec4( way, 0.0 ) * viewMatrix ).xyz, lampShadow.range, lampShadow.tile );
    return onMap.x < 0.0 ? 1.0 : mix( 1.0, textureLod( lampShadows, onMap, 0.0 ), lampShadow.tile.x );
  }
  // How much light it is that may get there decides how closely one looks.
  float getLampShadow( const in int number, const in vec3 geometryPosition, const in vec3 surfaceNormal, const in float light ) {
    ivec3 row = getLampShadowPlace( number );
    if ( row.x == 0 ) return 1.0;
    vec4 range = texelFetch( lampTable, row.yz + ivec2( 2, 0 ), 0 );
    vec4 tile = texelFetch( lampTable, row.yz + ivec2( 3, 0 ), 0 );
    vec3 way = geometryPosition - texelFetch( lampTable, ivec2( ( number & 255 ) * 4, number >> 8 ), 0 ).xyz;
    vec3 p = ( vec4( way, 0.0 ) * viewMatrix ).xyz;
    // Asked a little way out along the normal, by as much as a point of the map covers there, a surface does not lie in its own shadow.
    vec3 far = abs( p );
    p += ( vec4( surfaceNormal, 0.0 ) * viewMatrix ).xyz * ( range.w + max( far.x, max( far.y, far.z ) ) * tile.y );
    vec3 onMap = findOnLampMap( row.yz, p, range, tile );
    if ( onMap.x < 0.0 ) return 1.0;
    // Of light as faint as this nobody sees whether its shadow has a soft edge. In a crowd of lamps that is most of them.
    if ( light < 0.02 ) return mix( 1.0, textureLod( lampShadows, onMap, 0.0 ), tile.x );
    float depth = onMap.z;
    vec2 points = vec2( textureSize( lampShadows, 0 ) );
    vec2 at = onMap.xy * points;
    vec2 corner = floor( at + 0.5 );
    vec2 s = at + 0.5 - corner;
    // Five points of the map across and five up, those in the middle with more weight. The card mixes four neighbours by itself, so
    // nine looks at the right places do it, or four for three points across: Castano, "Shadow Mapping Summary" (2013).
    if ( light < 0.15 ) {
      vec4 weight = vec4( 3.0 - 2.0 * s, 1.0 + 2.0 * s );
      vec4 side = vec4( ( 2.0 - s ) / weight.xy - 1.0, s / weight.zw + 1.0 );
      vec4 near = ( corner - 0.5 ).xyxy + side;
      near /= points.xyxy;
      float some = weight.x * weight.y * textureLod( lampShadows, vec3( near.xy, depth ), 0.0 )
        + weight.z * weight.y * textureLod( lampShadows, vec3( near.zy, depth ), 0.0 )
        + weight.x * weight.w * textureLod( lampShadows, vec3( near.xw, depth ), 0.0 )
        + weight.z * weight.w * textureLod( lampShadows, vec3( near.zw, depth ), 0.0 );
      return mix( 1.0, some / 16.0, tile.x );
    }
    vec3 weightX = vec3( 4.0 - 3.0 * s.x, 7.0, 1.0 + 3.0 * s.x );
    vec3 weightY = vec3( 4.0 - 3.0 * s.y, 7.0, 1.0 + 3.0 * s.y );
    vec3 stepX = vec3( ( 3.0 - 2.0 * s.x ) / weightX.x - 2.0, ( 3.0 + s.x ) / 7.0, s.x / weightX.z + 2.0 );
    vec3 stepY = vec3( ( 3.0 - 2.0 * s.y ) / weightY.x - 2.0, ( 3.0 + s.y ) / 7.0, s.y / weightY.z + 2.0 );
    float lit = 0.0;
    for ( int i = 0; i < 3; i ++ ) {
      for ( int k = 0; k < 3; k ++ ) {
        lit += weightX[ i ] * weightY[ k ] * textureLod( lampShadows, vec3( ( corner - 0.5 + vec2( stepX[ i ], stepY[ k ] ) ) / points, depth ), 0.0 );
      }
    }
    return mix( 1.0, lit / 144.0, tile.x );
  }
#endif
`;

/** Whatever reaches over the edge of its tile would be seen in the one beside it. So it is cut off there, by the card or else point by point. */
export const tiles = {
  lamp_shadows_pars_fragment: LAMP_SHADOWS,
  tile_pars_vertex: /* glsl */ `
#ifdef CLIP_TILES
  out highp float gl_ClipDistance[ 4 ];
#elif defined( USE_TILES )
  varying vec4 vTileEdge;
#endif
`,
  tile_vertex: /* glsl */ `
#ifdef USE_TILES
  vec2 fromMiddle = gl_Position.xy - tileOnMap.xy * gl_Position.w;
  vec4 fromEdge = tileOnMap.z * gl_Position.w + vec4( fromMiddle, - fromMiddle );
  #ifdef CLIP_TILES
    gl_ClipDistance[ 0 ] = fromEdge.x;
    gl_ClipDistance[ 1 ] = fromEdge.y;
    gl_ClipDistance[ 2 ] = fromEdge.z;
    gl_ClipDistance[ 3 ] = fromEdge.w;
  #else
    vTileEdge = fromEdge;
  #endif
#endif
`,
  tile_pars_fragment: /* glsl */ `
#if defined( USE_TILES ) && ! defined( CLIP_TILES )
  varying vec4 vTileEdge;
#endif
`,
  tile_fragment: /* glsl */ `
#if defined( USE_TILES ) && ! defined( CLIP_TILES )
  if ( any( lessThan( vTileEdge, vec4( 0.0 ) ) ) ) discard;
#endif
`,
};

/** Empties tiles, all with one order: whatever is as far away as can be is nothing. */
export const WIPE_VERTEX = /* glsl */ `#version 300 es
precision highp float;
precision highp int;
uniform highp sampler2D tileTable;
${PLACE_OF_TILE}
void main() {
  int code = int( texelFetch( tileTable, ivec2( ( gl_InstanceID & 255 ) * 4 + 1, gl_InstanceID >> 8 ), 0 ).w );
  vec3 place = placeOfTile( max( code, 0 ) );
  vec2 corner = place.xy + place.z * vec2( gl_VertexID & 1, gl_VertexID >> 1 );
  gl_Position = code < 0 ? vec4( 2.0, 2.0, 2.0, 1.0 ) : vec4( corner * 2.0 - 1.0, 1.0, 1.0 );
}
`;
export const WIPE_FRAGMENT = /* glsl */ `#version 300 es
void main() {}
`;

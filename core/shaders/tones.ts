/**
 * Curves that bring any amount of light into what a screen can show. They have the names that three.js knows them by and the numbers
 * that their makers gave them, so a picture looks here as it does there. Whoever wants a curve of their own puts it in the place of the
 * line `CustomToneMapping`, before anything is drawn.
 */
export const tones = {
  tonemapping_pars_fragment: /* glsl */ `
#ifndef saturate
#define saturate( a ) clamp( a, 0.0, 1.0 )
#endif
uniform float toneMappingExposure;

// Nothing but the exposure.
vec3 LinearToneMapping( vec3 color ) { return saturate( color * toneMappingExposure ); }

// Reinhard, Stark, Shirley and Ferwerda, "Photographic Tone Reproduction for Digital Images" (2002), equation 3.
vec3 ReinhardToneMapping( vec3 color ) {
  vec3 light = color * toneMappingExposure;
  return saturate( light / ( 1.0 + light ) );
}

// Hejl and Burgess-Dawson, "Filmic Color Grading" (2010): the look of a print on film. It is made for a screen with a gamma of 2.2, which
// is taken out again here.
vec3 CineonToneMapping( vec3 color ) {
  vec3 light = max( color * toneMappingExposure - 0.004, vec3( 0.0 ) );
  vec3 paper = light * ( 6.2 * light + 0.5 ) / ( light * ( 6.2 * light + 1.7 ) + 0.06 );
  return pow( paper, vec3( 2.2 ) );
}

// Stephen Hill's short form (2017) of what the Academy's system (ACES) does to a picture on its way to a screen: into its colours, through
// its curve, and back. Everybody has got used to seeing it a little brighter than it was meant, by 1 / 0.6.
vec3 ACESFilmicToneMapping( vec3 color ) {
  const mat3 into = mat3( 0.59719, 0.07600, 0.02840, 0.35458, 0.90834, 0.13383, 0.04823, 0.01566, 0.83777 );
  const mat3 back = mat3( 1.60475, - 0.10208, - 0.00327, - 0.53108, 1.10813, - 0.07276, - 0.07367, - 0.00605, 1.07602 );
  vec3 light = into * ( color * toneMappingExposure / 0.6 );
  light = ( light * ( light + 0.0245786 ) - 0.000090537 ) / ( light * ( 0.983729 * light + 0.4329510 ) + 0.238081 );
  return saturate( back * light );
}

// Troy Sobotka's AgX: 16.5 stops of light on a curve that lets bright colours fade to white. In the primaries of Rec. 2020 as in Blender
// and Filament, with Benjamin Wrensch's polynomial (2023) in place of the table.
vec3 AgXToneMapping( vec3 color ) {
  const mat3 widen = mat3( 0.6274, 0.0691, 0.0164, 0.3293, 0.9195, 0.0880, 0.0433, 0.0113, 0.8956 );
  const mat3 narrow = mat3( 1.6605, - 0.1246, - 0.0182, - 0.5876, 1.1329, - 0.1006, - 0.0728, - 0.0083, 1.1187 );
  const mat3 inset = mat3(
    0.856627153315983, 0.137318972929847, 0.11189821299995,
    0.0951212405381588, 0.761241990602591, 0.0767994186031903,
    0.0482516061458583, 0.101439036467562, 0.811302368396859
  );
  const mat3 outset = mat3(
    1.1271005818144368, - 0.1413297634984383, - 0.14132976349843826,
    - 0.11060664309660323, 1.157823702216272, - 0.11060664309660294,
    - 0.016493938717834573, - 0.016493938717834257, 1.2519364065950405
  );
  const float darkest = - 12.47393;
  const float brightest = 4.026069;
  vec3 light = inset * ( widen * ( color * toneMappingExposure ) );
  vec3 x = saturate( ( log2( max( light, vec3( 1e-10 ) ) ) - darkest ) / ( brightest - darkest ) );
  x = ( ( ( ( ( 15.5 * x - 40.14 ) * x + 31.96 ) * x - 6.868 ) * x + 0.4298 ) * x + 0.1191 ) * x - 0.00232;
  return saturate( narrow * pow( max( outset * x, vec3( 0.0 ) ), vec3( 2.2 ) ) );
}

// "Khronos PBR Neutral Tone Mapper" (2024): colours stay what they are up to 0.76, and only what is brighter gives way.
vec3 NeutralToneMapping( vec3 color ) {
  const float knee = 0.8 - 0.04;
  const float room = 1.0 - knee;
  vec3 light = color * toneMappingExposure;
  float least = min( light.r, min( light.g, light.b ) );
  light -= least < 0.08 ? least - 6.25 * least * least : 0.04;
  float peak = max( light.r, max( light.g, light.b ) );
  if ( peak < knee ) return light;
  float lower = 1.0 - room * room / ( peak + room - knee );
  return mix( light * ( lower / peak ), vec3( lower ), 1.0 - 1.0 / ( 0.15 * ( peak - lower ) + 1.0 ) );
}

vec3 CustomToneMapping( vec3 color ) { return color; }
`,
  tonemapping_fragment: /* glsl */ `
#ifdef TONE_MAPPING
  gl_FragColor.rgb = toneMapping( gl_FragColor.rgb );
#endif
`,
};

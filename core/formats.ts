// Pictures that stay packed on the graphics card. Each card can read some of these formats, and hardly any can read all of them.
// The numbers are those that WebGL has for them, as in three.js.

/** S3TC, for desktop computers: DXT1 has no alpha or one bit of it, DXT3 and DXT5 have more. */
export const RGB_S3TC_DXT1_Format = 33776 as const;
export const RGBA_S3TC_DXT1_Format = 33777 as const;
export const RGBA_S3TC_DXT3_Format = 33778 as const;
export const RGBA_S3TC_DXT5_Format = 33779 as const;

/** PVRTC, for older telephones of Apple. The pictures have to be square, and their size a power of two. */
export const RGB_PVRTC_4BPPV1_Format = 35840 as const;
export const RGB_PVRTC_2BPPV1_Format = 35841 as const;
export const RGBA_PVRTC_4BPPV1_Format = 35842 as const;
export const RGBA_PVRTC_2BPPV1_Format = 35843 as const;

/** ETC, for most other telephones. */
export const RGB_ETC1_Format = 36196 as const;
export const RGB_ETC2_Format = 37492 as const;
export const RGBA_ETC2_EAC_Format = 37496 as const;
export const R11_EAC_Format = 37488 as const;
export const SIGNED_R11_EAC_Format = 37489 as const;
export const RG11_EAC_Format = 37490 as const;
export const SIGNED_RG11_EAC_Format = 37491 as const;

/** ASTC, for newer ones. The larger the block, the smaller the file, and the less is left of the picture. */
export const RGBA_ASTC_4x4_Format = 37808 as const;
export const RGBA_ASTC_5x4_Format = 37809 as const;
export const RGBA_ASTC_5x5_Format = 37810 as const;
export const RGBA_ASTC_6x5_Format = 37811 as const;
export const RGBA_ASTC_6x6_Format = 37812 as const;
export const RGBA_ASTC_8x5_Format = 37813 as const;
export const RGBA_ASTC_8x6_Format = 37814 as const;
export const RGBA_ASTC_8x8_Format = 37815 as const;
export const RGBA_ASTC_10x5_Format = 37816 as const;
export const RGBA_ASTC_10x6_Format = 37817 as const;
export const RGBA_ASTC_10x8_Format = 37818 as const;
export const RGBA_ASTC_10x10_Format = 37819 as const;
export const RGBA_ASTC_12x10_Format = 37820 as const;
export const RGBA_ASTC_12x12_Format = 37821 as const;

/** BPTC, for newer desktop computers. The two without alpha hold more light than a screen can show. */
export const RGBA_BPTC_Format = 36492 as const;
export const RGB_BPTC_SIGNED_Format = 36494 as const;
export const RGB_BPTC_UNSIGNED_Format = 36495 as const;

/** RGTC, for one or two colours: masks and normal maps. */
export const RED_RGTC1_Format = 36283 as const;
export const SIGNED_RED_RGTC1_Format = 36284 as const;
export const RED_GREEN_RGTC2_Format = 36285 as const;
export const SIGNED_RED_GREEN_RGTC2_Format = 36286 as const;

export type CompressedPixelFormat =
  | typeof RGB_S3TC_DXT1_Format
  | typeof RGBA_S3TC_DXT1_Format
  | typeof RGBA_S3TC_DXT3_Format
  | typeof RGBA_S3TC_DXT5_Format
  | typeof RGB_PVRTC_4BPPV1_Format
  | typeof RGB_PVRTC_2BPPV1_Format
  | typeof RGBA_PVRTC_4BPPV1_Format
  | typeof RGBA_PVRTC_2BPPV1_Format
  | typeof RGB_ETC1_Format
  | typeof RGB_ETC2_Format
  | typeof RGBA_ETC2_EAC_Format
  | typeof R11_EAC_Format
  | typeof SIGNED_R11_EAC_Format
  | typeof RG11_EAC_Format
  | typeof SIGNED_RG11_EAC_Format
  | typeof RGBA_ASTC_4x4_Format
  | typeof RGBA_ASTC_5x4_Format
  | typeof RGBA_ASTC_5x5_Format
  | typeof RGBA_ASTC_6x5_Format
  | typeof RGBA_ASTC_6x6_Format
  | typeof RGBA_ASTC_8x5_Format
  | typeof RGBA_ASTC_8x6_Format
  | typeof RGBA_ASTC_8x8_Format
  | typeof RGBA_ASTC_10x5_Format
  | typeof RGBA_ASTC_10x6_Format
  | typeof RGBA_ASTC_10x8_Format
  | typeof RGBA_ASTC_10x10_Format
  | typeof RGBA_ASTC_12x10_Format
  | typeof RGBA_ASTC_12x12_Format
  | typeof RGBA_BPTC_Format
  | typeof RGB_BPTC_SIGNED_Format
  | typeof RGB_BPTC_UNSIGNED_Format
  | typeof RED_RGTC1_Format
  | typeof SIGNED_RED_RGTC1_Format
  | typeof RED_GREEN_RGTC2_Format
  | typeof SIGNED_RED_GREEN_RGTC2_Format;

import type { CompressedPixelFormat } from "./formats.ts";

// The numbers are the ones three.js uses, so that a scene which writes `side: 2` means the same thing here. `as const` keeps
// each of them exact in expressions such as `far ? BackSide : FrontSide`, which would be any number otherwise.

/** The release of three.js whose names and numbers are used here. */
export const REVISION = "188" as const;

export const FrontSide = 0 as const;
export const BackSide = 1 as const;
export const DoubleSide = 2 as const;
export type Side = typeof FrontSide | typeof BackSide | typeof DoubleSide;

/** The same choice from the other end: which side is left out. */
export const CullFaceNone = 0 as const;
export const CullFaceBack = 1 as const;
export const CullFaceFront = 2 as const;
export const CullFaceFrontBack = 3 as const;
export type CullFace = typeof CullFaceNone | typeof CullFaceBack | typeof CullFaceFront | typeof CullFaceFrontBack;

export const NoBlending = 0 as const;
export const NormalBlending = 1 as const;
export const AdditiveBlending = 2 as const;
export const SubtractiveBlending = 3 as const;
export const MultiplyBlending = 4 as const;
export const CustomBlending = 5 as const;
export type Blending =
  typeof NoBlending | typeof NormalBlending | typeof AdditiveBlending | typeof SubtractiveBlending | typeof MultiplyBlending | typeof CustomBlending;
/** Not for a material: three.js has it for a picture that is laid over another one the way its own material says. */
export const MaterialBlending = 6 as const;

export const AddEquation = 100 as const;
export const SubtractEquation = 101 as const;
export const ReverseSubtractEquation = 102 as const;
export const MinEquation = 103 as const;
export const MaxEquation = 104 as const;
export type BlendingEquation = typeof AddEquation | typeof SubtractEquation | typeof ReverseSubtractEquation | typeof MinEquation | typeof MaxEquation;

export const ZeroFactor = 200 as const;
export const OneFactor = 201 as const;
export const SrcColorFactor = 202 as const;
export const OneMinusSrcColorFactor = 203 as const;
export const SrcAlphaFactor = 204 as const;
export const OneMinusSrcAlphaFactor = 205 as const;
export const DstAlphaFactor = 206 as const;
export const OneMinusDstAlphaFactor = 207 as const;
export const DstColorFactor = 208 as const;
export const OneMinusDstColorFactor = 209 as const;
export const SrcAlphaSaturateFactor = 210 as const;
/** These four stand for the `blendColor` and the `blendAlpha` of a material. */
export const ConstantColorFactor = 211 as const;
export const OneMinusConstantColorFactor = 212 as const;
export const ConstantAlphaFactor = 213 as const;
export const OneMinusConstantAlphaFactor = 214 as const;
export type BlendingDstFactor =
  | typeof ZeroFactor
  | typeof OneFactor
  | typeof SrcColorFactor
  | typeof OneMinusSrcColorFactor
  | typeof SrcAlphaFactor
  | typeof OneMinusSrcAlphaFactor
  | typeof DstAlphaFactor
  | typeof OneMinusDstAlphaFactor
  | typeof DstColorFactor
  | typeof OneMinusDstColorFactor
  | typeof ConstantColorFactor
  | typeof OneMinusConstantColorFactor
  | typeof ConstantAlphaFactor
  | typeof OneMinusConstantAlphaFactor;
export type BlendingSrcFactor = BlendingDstFactor | typeof SrcAlphaSaturateFactor;

export const NeverDepth = 0 as const;
export const AlwaysDepth = 1 as const;
export const LessDepth = 2 as const;
export const LessEqualDepth = 3 as const;
export const EqualDepth = 4 as const;
export const GreaterEqualDepth = 5 as const;
export const GreaterDepth = 6 as const;
export const NotEqualDepth = 7 as const;
export type DepthModes =
  | typeof NeverDepth
  | typeof AlwaysDepth
  | typeof LessDepth
  | typeof LessEqualDepth
  | typeof EqualDepth
  | typeof GreaterEqualDepth
  | typeof GreaterDepth
  | typeof NotEqualDepth;

/** Which pixels are drawn where a stencil has been laid: what is compared is `stencilRef` with the number that is there. */
export const NeverStencilFunc = 512 as const;
export const LessStencilFunc = 513 as const;
export const EqualStencilFunc = 514 as const;
export const LessEqualStencilFunc = 515 as const;
export const GreaterStencilFunc = 516 as const;
export const NotEqualStencilFunc = 517 as const;
export const GreaterEqualStencilFunc = 518 as const;
export const AlwaysStencilFunc = 519 as const;
export type StencilFunc =
  | typeof NeverStencilFunc
  | typeof LessStencilFunc
  | typeof EqualStencilFunc
  | typeof LessEqualStencilFunc
  | typeof GreaterStencilFunc
  | typeof NotEqualStencilFunc
  | typeof GreaterEqualStencilFunc
  | typeof AlwaysStencilFunc;

/** What becomes of the number in the stencil. The two with `Wrap` begin again at the other end instead of stopping. */
export const ZeroStencilOp = 0 as const;
export const KeepStencilOp = 7680 as const;
export const ReplaceStencilOp = 7681 as const;
export const IncrementStencilOp = 7682 as const;
export const DecrementStencilOp = 7683 as const;
export const IncrementWrapStencilOp = 34055 as const;
export const DecrementWrapStencilOp = 34056 as const;
export const InvertStencilOp = 5386 as const;
export type StencilOp =
  | typeof ZeroStencilOp
  | typeof KeepStencilOp
  | typeof ReplaceStencilOp
  | typeof IncrementStencilOp
  | typeof DecrementStencilOp
  | typeof IncrementWrapStencilOp
  | typeof DecrementWrapStencilOp
  | typeof InvertStencilOp;

/** How what a surface mirrors is put together with its own colour. */
export const MultiplyOperation = 0 as const;
export const MixOperation = 1 as const;
export const AddOperation = 2 as const;
export type Combine = typeof MultiplyOperation | typeof MixOperation | typeof AddOperation;

/** What the colours of a normal map mean: how the surface is bent there, or which way the thing itself looks. */
export const TangentSpaceNormalMap = 0 as const;
export const ObjectSpaceNormalMap = 1 as const;
export type NormalMapType = typeof TangentSpaceNormalMap | typeof ObjectSpaceNormalMap;

/** Which colours of a normal map say how a surface is bent: all three, red and green, or green and alpha. The third number follows from two. */
export const NoNormalPacking = "" as const;
export const NormalRGPacking = "rg" as const;
export const NormalGAPacking = "ga" as const;

/** How the edge of a shadow is drawn: as the bare points of its map, or as soft as the size of the lamp makes it. */
export const BasicShadowMap = 0 as const;
/** Another name for the soft one, which is the only one of its kind here. */
export const PCFShadowMap = 1 as const;
export const PCFSoftShadowMap = 2 as const;
/** In three.js another way to make them soft. Here it is one more name for the soft ones. */
export const VSMShadowMap = 3 as const;
export type ShadowMapType = typeof BasicShadowMap | typeof PCFShadowMap | typeof PCFSoftShadowMap | typeof VSMShadowMap;

/** How light that is too bright for a screen is brought into what it can show: see `shaders/tones.ts`. A show has a film curve of its own. */
export const NoToneMapping = 0 as const;
export const LinearToneMapping = 1 as const;
export const ReinhardToneMapping = 2 as const;
export const CineonToneMapping = 3 as const;
export const ACESFilmicToneMapping = 4 as const;
export const CustomToneMapping = 5 as const;
export const AgXToneMapping = 6 as const;
export const NeutralToneMapping = 7 as const;
export type ToneMapping =
  | typeof NoToneMapping
  | typeof LinearToneMapping
  | typeof ReinhardToneMapping
  | typeof CineonToneMapping
  | typeof ACESFilmicToneMapping
  | typeof CustomToneMapping
  | typeof AgXToneMapping
  | typeof NeutralToneMapping;

export const UVMapping = 300 as const;
export const CubeReflectionMapping = 301 as const;
export const CubeRefractionMapping = 302 as const;
export const EquirectangularReflectionMapping = 303 as const;
export const EquirectangularRefractionMapping = 304 as const;
export type Mapping =
  | typeof UVMapping
  | typeof CubeReflectionMapping
  | typeof CubeRefractionMapping
  | typeof EquirectangularReflectionMapping
  | typeof EquirectangularRefractionMapping;

export const RepeatWrapping = 1000 as const;
export const ClampToEdgeWrapping = 1001 as const;
export const MirroredRepeatWrapping = 1002 as const;
export type Wrapping = typeof RepeatWrapping | typeof ClampToEdgeWrapping | typeof MirroredRepeatWrapping;

export const NearestFilter = 1003 as const;
export const NearestMipmapNearestFilter = 1004 as const;
export const NearestMipmapLinearFilter = 1005 as const;
export const LinearFilter = 1006 as const;
export const LinearMipmapNearestFilter = 1007 as const;
export const LinearMipmapLinearFilter = 1008 as const;
/** The same four, as they were written before. */
export const NearestMipMapNearestFilter = NearestMipmapNearestFilter;
export const NearestMipMapLinearFilter = NearestMipmapLinearFilter;
export const LinearMipMapNearestFilter = LinearMipmapNearestFilter;
export const LinearMipMapLinearFilter = LinearMipmapLinearFilter;
export type MagnificationTextureFilter = typeof NearestFilter | typeof LinearFilter;
export type MinificationTextureFilter =
  | typeof NearestFilter
  | typeof NearestMipmapNearestFilter
  | typeof NearestMipmapLinearFilter
  | typeof LinearFilter
  | typeof LinearMipmapNearestFilter
  | typeof LinearMipmapLinearFilter;

export const UnsignedByteType = 1009 as const;
export const ByteType = 1010 as const;
export const ShortType = 1011 as const;
export const UnsignedShortType = 1012 as const;
export const IntType = 1013 as const;
export const UnsignedIntType = 1014 as const;
export const FloatType = 1015 as const;
export const HalfFloatType = 1016 as const;
/** A whole colour in two bytes: four bits for each of its numbers, or five and one for the alpha. */
export const UnsignedShort4444Type = 1017 as const;
export const UnsignedShort5551Type = 1018 as const;
export const UnsignedInt248Type = 1020 as const;
export const UnsignedInt5999Type = 35902 as const;
export const UnsignedInt101111Type = 35899 as const;
export type TextureDataType =
  | typeof UnsignedByteType
  | typeof ByteType
  | typeof ShortType
  | typeof UnsignedShortType
  | typeof IntType
  | typeof UnsignedIntType
  | typeof FloatType
  | typeof HalfFloatType
  | typeof UnsignedShort4444Type
  | typeof UnsignedShort5551Type
  | typeof UnsignedInt248Type
  | typeof UnsignedInt5999Type
  | typeof UnsignedInt101111Type;

export const AlphaFormat = 1021 as const;
export const RGBFormat = 1022 as const;
export const RGBAFormat = 1023 as const;
export const DepthFormat = 1026 as const;
export const DepthStencilFormat = 1027 as const;
export const RedFormat = 1028 as const;
export const RedIntegerFormat = 1029 as const;
export const RGFormat = 1030 as const;
export const RGIntegerFormat = 1031 as const;
export const RGBIntegerFormat = 1032 as const;
export const RGBAIntegerFormat = 1033 as const;
export type PixelFormat =
  | typeof AlphaFormat
  | typeof RGBFormat
  | typeof RGBAFormat
  | typeof DepthFormat
  | typeof DepthStencilFormat
  | typeof RedFormat
  | typeof RedIntegerFormat
  | typeof RGFormat
  | typeof RGIntegerFormat
  | typeof RGBIntegerFormat
  | typeof RGBAIntegerFormat
  | CompressedPixelFormat;
export type DepthTexturePixelFormat = typeof DepthFormat | typeof DepthStencilFormat;

export const NoColorSpace = "" as const;
export const SRGBColorSpace = "srgb" as const;
export const LinearSRGBColorSpace = "srgb-linear" as const;
export type ColorSpace = typeof NoColorSpace | typeof SRGBColorSpace | typeof LinearSRGBColorSpace;

/** How the numbers of a colour space grow with the light: in step with it, or with more of them for the dark. */
export const LinearTransfer = "linear" as const;
export const SRGBTransfer = "srgb" as const;
export type ColorSpaceTransfer = typeof LinearTransfer | typeof SRGBTransfer;

export const NeverCompare = 512 as const;
export const LessCompare = 513 as const;
export const EqualCompare = 514 as const;
export const LessEqualCompare = 515 as const;
export const GreaterCompare = 516 as const;
export const NotEqualCompare = 517 as const;
export const GreaterEqualCompare = 518 as const;
export const AlwaysCompare = 519 as const;
export type TextureComparisonFunction =
  | typeof NeverCompare
  | typeof LessCompare
  | typeof EqualCompare
  | typeof LessEqualCompare
  | typeof GreaterCompare
  | typeof NotEqualCompare
  | typeof GreaterEqualCompare
  | typeof AlwaysCompare;

export const StaticDrawUsage = 35044 as const;
export const DynamicDrawUsage = 35048 as const;
export const StreamDrawUsage = 35040 as const;
/** For numbers that the graphics card writes: to be read by the page, or to be used by the card itself. */
export const StaticReadUsage = 35045 as const;
export const DynamicReadUsage = 35049 as const;
export const StreamReadUsage = 35041 as const;
export const StaticCopyUsage = 35046 as const;
export const DynamicCopyUsage = 35050 as const;
export const StreamCopyUsage = 35042 as const;
export type Usage =
  | typeof StaticDrawUsage
  | typeof DynamicDrawUsage
  | typeof StreamDrawUsage
  | typeof StaticReadUsage
  | typeof DynamicReadUsage
  | typeof StreamReadUsage
  | typeof StaticCopyUsage
  | typeof DynamicCopyUsage
  | typeof StreamCopyUsage;

/** How the corners of triangles follow each other: three for each, in a strip with one more for each, or round the first one. */
export const TrianglesDrawMode = 0 as const;
export const TriangleStripDrawMode = 1 as const;
export const TriangleFanDrawMode = 2 as const;
export type TrianglesDrawModes = typeof TrianglesDrawMode | typeof TriangleStripDrawMode | typeof TriangleFanDrawMode;

/** How a depth is written into the colours of a picture: into one of them, or spread over four, three or two so that it keeps more digits. */
export const BasicDepthPacking = 3200 as const;
export const RGBADepthPacking = 3201 as const;
export const RGBDepthPacking = 3202 as const;
export const RGDepthPacking = 3203 as const;
export type DepthPackingStrategies = typeof BasicDepthPacking | typeof RGBADepthPacking | typeof RGBDepthPacking | typeof RGDepthPacking;

/** Whether the depth in a picture runs from −1 to 1, as in WebGL and everywhere here, or from 0 to 1. */
export const WebGLCoordinateSystem = 2000 as const;
export const WebGPUCoordinateSystem = 2001 as const;
export type CoordinateSystem = typeof WebGLCoordinateSystem | typeof WebGPUCoordinateSystem;

/** How often a movement is played: once, again and again, or there and back. */
export const LoopOnce = 2200 as const;
export const LoopRepeat = 2201 as const;
export const LoopPingPong = 2202 as const;
export type AnimationActionLoopStyles = typeof LoopOnce | typeof LoopRepeat | typeof LoopPingPong;

/** What happens between two keys: a jump, a straight line, or a curve. The last one is that of glTF, where each key says how steep it is. */
export const InterpolateDiscrete = 2300 as const;
export const InterpolateLinear = 2301 as const;
export const InterpolateSmooth = 2302 as const;
export const InterpolateBezier = 2303 as const;
export const InterpolateCubicSpline = 2304 as const;
export type InterpolationModes =
  typeof InterpolateDiscrete | typeof InterpolateLinear | typeof InterpolateSmooth | typeof InterpolateBezier | typeof InterpolateCubicSpline;

/** How a smooth curve ends: straight, flat, or going on where it begins. */
export const ZeroCurvatureEnding = 2400 as const;
export const ZeroSlopeEnding = 2401 as const;
export const WrapAroundEnding = 2402 as const;
export type InterpolationEndingModes = typeof ZeroCurvatureEnding | typeof ZeroSlopeEnding | typeof WrapAroundEnding;

/** Whether a movement takes the place of others, or is added on top of them. */
export const NormalAnimationBlendMode = 2500 as const;
export const AdditiveAnimationBlendMode = 2501 as const;
export type AnimationBlendMode = typeof NormalAnimationBlendMode | typeof AdditiveAnimationBlendMode;

/** A skinned mesh is where its bones are. Detached, its own place is added to that, so that several can share a skeleton. */
export const AttachedBindMode = "attached" as const;
export const DetachedBindMode = "detached" as const;
export type BindMode = typeof AttachedBindMode | typeof DetachedBindMode;

/** A shader written for GLSL ES 3.00 that declares its own outputs. Without it, `gl_FragColor` and `varying` are understood. */
export const GLSL3 = "300 es" as const;
/** A shader of before that. */
export const GLSL1 = "100" as const;
export type GLSLVersion = typeof GLSL1 | typeof GLSL3;

// Lists of choices that three.js has for its renderer for WebGPU. They are here so that code which names them can be loaded. The renderer
// here draws with WebGL2 alone and asks for none of them.

/** What the time is taken of: the sums, or the drawing. */
export const TimestampQuery = { COMPUTE: "compute", RENDER: "render" } as const;
export type TimestampQueryType = (typeof TimestampQuery)[keyof typeof TimestampQuery];

/** How a value changes from one corner of a triangle to the next: the way an eye would see it, evenly on the screen, or not at all. */
export const InterpolationSamplingType = { PERSPECTIVE: "perspective", LINEAR: "linear", FLAT: "flat" } as const;
export type InterpolationSampling = (typeof InterpolationSamplingType)[keyof typeof InterpolationSamplingType];

/** At which place of a pixel that value is taken. The last two are for values that do not change: from the first corner, or from any. */
export const InterpolationSamplingMode = { NORMAL: "normal", CENTROID: "centroid", SAMPLE: "sample", FIRST: "first", EITHER: "either" } as const;
export type InterpolationMode = (typeof InterpolationSamplingMode)[keyof typeof InterpolationSamplingMode];

/** What a graphics card may not be able to do. */
export const Compatibility = { TEXTURE_COMPARE: "depthTextureCompare" } as const;

/** How much has to be looked at again before a thing is drawn: nothing, what it shares with others, or all of it. */
export const RenderObjectRefreshType = { NONE: 0, SHARED: 1, FULL: 2 } as const;

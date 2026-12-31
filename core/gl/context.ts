export interface WebGLRendererParameters {
  canvas?: HTMLCanvasElement | OffscreenCanvas;
  context?: WebGL2RenderingContext;
  /** Whether the page behind the canvas can be seen where nothing is drawn. */
  alpha?: boolean;
  depth?: boolean;
  stencil?: boolean;
  antialias?: boolean;
  premultipliedAlpha?: boolean;
  preserveDrawingBuffer?: boolean;
  powerPreference?: WebGLPowerPreference;
  failIfMajorPerformanceCaveat?: boolean;
  /** For scenes that are very small and very large at once: the depth is written as a logarithm. It costs time, because every point has to write its own. */
  logarithmicDepthBuffer?: boolean;
}

/** What a card can do. */
export interface Capabilities {
  readonly isWebGL2: true;
  readonly precision: "highp";
  readonly logarithmicDepthBuffer: boolean;
  readonly reversedDepthBuffer: false;
  readonly maxTextures: number;
  readonly maxVertexTextures: number;
  readonly maxTextureSize: number;
  readonly maxCubemapSize: number;
  readonly maxAttributes: number;
  readonly maxVertexUniforms: number;
  readonly maxVaryings: number;
  readonly maxFragmentUniforms: number;
  readonly maxSamples: number;
  /** How many samples each point of the canvas has. */
  readonly samples: number;
  getMaxAnisotropy(): number;
  getMaxPrecision(): "highp";
}
export function capabilitiesOf(gl: WebGL2RenderingContext, maxAnisotropy: number, o: WebGLRendererParameters): Capabilities {
  const most = (what: number): number => gl.getParameter(what) as number;
  return {
    isWebGL2: true,
    precision: "highp",
    logarithmicDepthBuffer: o.logarithmicDepthBuffer ?? false,
    reversedDepthBuffer: false,
    maxTextures: most(gl.MAX_TEXTURE_IMAGE_UNITS),
    maxVertexTextures: most(gl.MAX_VERTEX_TEXTURE_IMAGE_UNITS),
    maxTextureSize: most(gl.MAX_TEXTURE_SIZE),
    maxCubemapSize: most(gl.MAX_CUBE_MAP_TEXTURE_SIZE),
    maxAttributes: most(gl.MAX_VERTEX_ATTRIBS),
    maxVertexUniforms: most(gl.MAX_VERTEX_UNIFORM_VECTORS),
    maxVaryings: most(gl.MAX_VARYING_VECTORS),
    maxFragmentUniforms: most(gl.MAX_FRAGMENT_UNIFORM_VECTORS),
    maxSamples: most(gl.MAX_SAMPLES),
    samples: most(gl.SAMPLES),
    getMaxAnisotropy: () => maxAnisotropy,
    getMaxPrecision: () => "highp",
  };
}

/** Asks the browser for the graphics card. Without a canvas a new one is made. */
export function openContext(o: WebGLRendererParameters): WebGL2RenderingContext {
  let canvas = o.canvas ?? o.context?.canvas;
  if (!canvas) {
    canvas = document.createElement("canvas");
    canvas.style.display = "block";
  }
  const gl =
    o.context ??
    (canvas.getContext("webgl2", {
      // Always with alpha, so that a page can change its mind with `setClearAlpha`.
      alpha: true,
      depth: o.depth ?? true,
      stencil: o.stencil ?? false,
      antialias: o.antialias ?? false,
      premultipliedAlpha: o.premultipliedAlpha ?? true,
      preserveDrawingBuffer: o.preserveDrawingBuffer ?? false,
      powerPreference: o.powerPreference ?? "default",
      failIfMajorPerformanceCaveat: o.failIfMajorPerformanceCaveat ?? false,
    }) as WebGL2RenderingContext | null);
  if (!gl) throw new Error("This browser gives no WebGL2 context: it is too old, or the graphics card is switched off or busy.");
  return gl;
}

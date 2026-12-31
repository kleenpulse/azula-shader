import {
  CanvasTexture,
  Color,
  DataTexture,
  DataUtils,
  DepthTexture,
  GLSL3,
  HalfFloatType,
  LinearFilter,
  LinearMipmapLinearFilter,
  LinearSRGBColorSpace,
  Mesh,
  MeshBasicMaterial,
  NearestFilter,
  OrthographicCamera,
  PerspectiveCamera,
  PlaneGeometry,
  RGBAFormat,
  RGBAIntegerFormat,
  Scene,
  ShaderMaterial,
  SRGBColorSpace,
  UnsignedIntType,
  WebGL3DRenderTarget,
  WebGLCubeRenderTarget,
  WebGLRenderer,
  WebGLRenderTarget,
  type Material,
} from "../../index.ts";
import { near, pixel, type Checks } from "./frame.ts";

const flat = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
const wall = (material: Material) => new Mesh(new PlaneGeometry(2, 2), material);
/** A shader that fills the whole picture. */
const all = (fragmentShader: string, uniforms = {}, more = {}) =>
  wall(
    new ShaderMaterial({
      uniforms,
      fragmentShader,
      vertexShader: "varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4( position.xy, 0.0, 1.0 ); }",
      depthTest: false,
      ...more,
    }),
  );
/** Four squares: red and green above, blue and white below. */
function squares(): HTMLCanvasElement {
  const paper = Object.assign(document.createElement("canvas"), { width: 2, height: 2 });
  const pen = paper.getContext("2d")!;
  for (const [i, colour] of ["#f00", "#0f0", "#00f", "#fff"].entries()) {
    pen.fillStyle = colour;
    pen.fillRect(i % 2, i >> 1, 1, 1);
  }
  return paper;
}

export default {
  "a colour arrives on the canvas with the numbers that it was written with": ({ canvas }) => {
    const renderer = new WebGLRenderer({ canvas });
    renderer.setClearColor(0x336699);
    renderer.clear();
    near(pixel(renderer.getContext(), 3, 3), [0x33, 0x66, 0x99, 255], 1, "The empty picture");
    renderer.render(wall(new MeshBasicMaterial({ color: 0xc08040 })), flat);
    near(pixel(renderer.getContext(), 32, 32), [0xc0, 0x80, 0x40, 255], 1, "The wall");
    renderer.outputColorSpace = LinearSRGBColorSpace;
    renderer.render(wall(new MeshBasicMaterial({ color: 0x808080 })), flat);
    near(pixel(renderer.getContext(), 32, 32), [55, 55, 55, 255], 1, "The same as plain amounts of light");
  },

  "a picture stands upright and keeps its colours": ({ canvas }) => {
    const renderer = new WebGLRenderer({ canvas });
    const map = new CanvasTexture(squares());
    map.colorSpace = SRGBColorSpace;
    map.magFilter = NearestFilter;
    renderer.render(wall(new MeshBasicMaterial({ map })), flat);
    const gl = renderer.getContext();
    const seen = [pixel(gl, 16, 48), pixel(gl, 48, 48), pixel(gl, 16, 16), pixel(gl, 48, 16)].map((p) => p.slice(0, 3));
    near(seen.flat(), [255, 0, 0, 0, 255, 0, 0, 0, 255, 255, 255, 255], 0, "Above, then below");
  },

  "from far away a picture is as bright as all of it together": ({ canvas }) => {
    const renderer = new WebGLRenderer({ canvas });
    renderer.outputColorSpace = LinearSRGBColorSpace;
    const board = new Uint8Array(64 * 64 * 4).map((_, i) => (i % 4 === 3 || ((i >> 2) + (i >> 8)) % 2 ? 255 : 0));
    const map = new DataTexture(board, 64, 64);
    Object.assign(map, { generateMipmaps: true, minFilter: LinearMipmapLinearFilter, magFilter: LinearFilter, needsUpdate: true });
    const small = wall(new MeshBasicMaterial({ map }));
    small.scale.setScalar(0.1);
    renderer.render(small, flat);
    near(pixel(renderer.getContext(), 32, 32), [128, 128, 128, 255], 3, "A board of black and white squares");
  },

  "numbers beyond 1 are kept in half floats": ({ canvas }) => {
    const renderer = new WebGLRenderer({ canvas });
    const target = new WebGLRenderTarget(2, 2, { type: HalfFloatType });
    renderer.setRenderTarget(target);
    renderer.render(all("void main() { gl_FragColor = vec4( 40.0, -3.0, 0.001, 0.5 ); }"), flat);
    const back = new Uint16Array(4);
    renderer.readRenderTargetPixels(target, 0, 0, 1, 1, back);
    near(Array.from(back, DataUtils.fromHalfFloat), [40, -3, 0.001, 0.5], 1e-5, "What was drawn");
  },

  "one shader fills two pictures and leaves the depth in a third": ({ canvas }) => {
    const renderer = new WebGLRenderer({ canvas });
    renderer.outputColorSpace = LinearSRGBColorSpace;
    const target = new WebGLRenderTarget(8, 8, { count: 2, depthTexture: new DepthTexture(8, 8) });
    const camera = new PerspectiveCamera(90, 1, 1, 3);
    const thing = new Mesh(
      new PlaneGeometry(9, 9),
      new ShaderMaterial({
        glslVersion: GLSL3,
        fragmentShader: "layout( location = 0 ) out vec4 a; layout( location = 1 ) out vec4 b; void main() { a = vec4( 1, 0, 0, 1 ); b = vec4( 0, 1, 0, 1 ); }",
      }),
    );
    thing.position.z = -1.5;
    renderer.setRenderTarget(target);
    renderer.render(thing, camera);
    renderer.setRenderTarget(null);
    const show = all(
      "uniform sampler2D a, b, d; varying vec2 vUv; void main() { gl_FragColor = vec4( texture2D( a, vUv ).r, texture2D( b, vUv ).g, texture2D( d, vUv ).r, 1.0 ); }",
      {
        a: { value: target.textures[0] },
        b: { value: target.textures[1] },
        d: { value: target.depthTexture },
      },
    );
    renderer.render(show, flat);
    // At half way between 1 and 2 of a room from 1 to 3 the depth is already 1/2.
    near(pixel(renderer.getContext(), 32, 32), [255, 255, 128, 255], 1, "First, second, depth");
  },

  "a slice of a block and a side of a cube are drawn by themselves": ({ canvas }) => {
    const renderer = new WebGLRenderer({ canvas });
    renderer.outputColorSpace = LinearSRGBColorSpace;
    const level = { value: 0 };
    const paint = all("uniform float level; void main() { gl_FragColor = vec4( vec3( level ), 1.0 ); }", { level });
    const block = new WebGL3DRenderTarget(4, 4, 3, { depthBuffer: false });
    const cube = new WebGLCubeRenderTarget(4, { depthBuffer: false });
    for (let i = 0; i < 6; i++) {
      level.value = i / 5;
      if (i < 3) {
        renderer.setRenderTarget(block, i);
        renderer.render(paint, flat);
      }
      renderer.setRenderTarget(cube, i);
      renderer.render(paint, flat);
    }
    renderer.setRenderTarget(null);
    const show = all(
      `precision highp sampler3D; uniform sampler3D block; uniform samplerCube cube;
       void main() { gl_FragColor = vec4( texture( block, vec3( 0.5, 0.5, 0.5 ) ).r, textureCube( cube, vec3( 0, -1, 0 ) ).r, textureCube( cube, vec3( 0, 0, 1 ) ).r, 1.0 ); }`,
      { block: { value: block.texture }, cube: { value: cube.texture } },
    );
    renderer.render(show, flat);
    near(pixel(renderer.getContext(), 32, 32), [51, 153, 204, 255], 1, "The middle slice, the side below and the one in front");
  },

  "whole numbers come back as they went in": ({ canvas }) => {
    const renderer = new WebGLRenderer({ canvas });
    const target = new WebGLRenderTarget(4, 4, {
      format: RGBAIntegerFormat,
      type: UnsignedIntType,
      minFilter: NearestFilter,
      magFilter: NearestFilter,
      depthBuffer: false,
    });
    renderer.setRenderTarget(target);
    renderer.setClearColor(new Color(1, 2, 3), 4);
    renderer.clear();
    const back = new Uint32Array(4);
    renderer.readRenderTargetPixels(target, 0, 0, 1, 1, back);
    near(back, [1, 2, 3, 4], 0, "Cleared");
    renderer.render(
      all("layout( location = 0 ) out uvec4 n; void main() { n = uvec4( 4000000000u, gl_FragCoord.xy, 7u ); }", {}, { glslVersion: GLSL3 }),
      flat,
    );
    renderer.readRenderTargetPixels(target, 2, 3, 1, 1, back);
    near(back, [4000000000, 2, 3, 7], 0, "Drawn");
  },

  "with several samples to a point an edge is smooth": ({ canvas }) => {
    const renderer = new WebGLRenderer({ canvas });
    const half = new Mesh(new PlaneGeometry(4, 4).rotateZ(0.3).translate(-2.05, 0, 0), new MeshBasicMaterial());
    const between = [0, 4].map((samples) => {
      const target = new WebGLRenderTarget(32, 32, { samples });
      renderer.setRenderTarget(target);
      renderer.render(new Scene().add(half), flat);
      const back = new Uint8Array(32 * 32 * 4);
      renderer.readRenderTargetPixels(target, 0, 0, 32, 32, back);
      return back.filter((n, i) => i % 4 === 0 && n > 0 && n < 255).length;
    });
    if (between[0] !== 0 || between[1]! < 20) throw new Error(`Grey points along the edge: ${between[0]} without and ${between[1]} with samples`);
  },

  "only the window is drawn on": ({ canvas }) => {
    const renderer = new WebGLRenderer({ canvas });
    renderer.setClearColor(0x0000ff);
    renderer.clear();
    renderer.setViewport(0, 0, 32, 32);
    renderer.setScissor(0, 0, 16, 64);
    renderer.setScissorTest(true);
    renderer.autoClear = false;
    renderer.render(wall(new MeshBasicMaterial({ color: 0xff0000 })), flat);
    const gl = renderer.getContext();
    near(
      [pixel(gl, 8, 8), pixel(gl, 24, 8), pixel(gl, 8, 48)].map((p) => p[0]!),
      [255, 0, 0],
      0,
      "Red inside, right of it and above it",
    );
  },

  "what is laid over something lets as much through as it says": ({ canvas }) => {
    const renderer = new WebGLRenderer({ canvas });
    renderer.outputColorSpace = LinearSRGBColorSpace;
    const behind = wall(new MeshBasicMaterial({ color: new Color(1, 0, 0) }));
    const glass = wall(new MeshBasicMaterial({ color: new Color(0, 0, 1), transparent: true, opacity: 0.25 }));
    glass.position.z = 0.5;
    behind.position.z = -0.5;
    renderer.render(new Scene().add(glass, behind), new OrthographicCamera(-1, 1, 1, -1, -1, 1));
    near(pixel(renderer.getContext(), 32, 32), [191, 0, 64, 255], 1, "A quarter of blue over red");
  },

  "the format of numbers in memory is free": ({ canvas }) => {
    const renderer = new WebGLRenderer({ canvas });
    renderer.outputColorSpace = LinearSRGBColorSpace;
    const map = new DataTexture(new Uint16Array([0.25, 0.5, 0.75, 1].map(DataUtils.toHalfFloat)), 1, 1, RGBAFormat, HalfFloatType);
    map.needsUpdate = true;
    renderer.render(wall(new MeshBasicMaterial({ map })), flat);
    near(pixel(renderer.getContext(), 32, 32), [64, 128, 191, 255], 1, "The one point");
  },
} satisfies Checks;

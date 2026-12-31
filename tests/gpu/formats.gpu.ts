import {
  AlphaFormat,
  Color,
  ConstantAlphaFactor,
  ConstantColorFactor,
  CubeTexture,
  CustomBlending,
  DataTexture,
  GLSL3,
  LinearMipmapNearestFilter,
  Mesh,
  OneMinusConstantAlphaFactor,
  OneMinusConstantColorFactor,
  OrthographicCamera,
  PlaneGeometry,
  RGBAFormat,
  RGBIntegerFormat,
  Scene,
  ShaderMaterial,
  UnsignedByteType,
  UnsignedShort4444Type,
  UnsignedShort5551Type,
  UnsignedShortType,
  VideoFrameTexture,
  WebGLRenderer,
  type PixelFormat,
  type Texture,
  type TextureDataType,
} from "../../index.ts";
import { near, pixel, type Checks } from "./frame.ts";

const flat = new OrthographicCamera(-1, 1, 1, -1, 0, 1);

/** Fills the picture with what a line of GLSL makes of a texture. */
function seen(canvas: HTMLCanvasElement, map: Texture, line: string, sampler = "sampler2D", at: [number, number] = [32, 32]): number[] {
  const renderer = new WebGLRenderer({ canvas });
  const fragmentShader = `uniform highp ${sampler} map; in vec2 vUv; out vec4 colour; void main() { colour = ${line}; }`;
  const vertexShader = "out vec2 vUv; void main() { vUv = uv; gl_Position = vec4( position.xy, 0.0, 1.0 ); }";
  renderer.render(
    new Mesh(new PlaneGeometry(2, 2), new ShaderMaterial({ uniforms: { map: { value: map } }, vertexShader, fragmentShader, glslVersion: GLSL3 })),
    flat,
  );
  return pixel(renderer.getContext(), ...at);
}
const point = (numbers: ArrayBufferView, format: PixelFormat, type: TextureDataType): DataTexture =>
  Object.assign(new DataTexture(numbers, 1, 1, format, type), { needsUpdate: true });

export default {
  "pictures with four bits for each colour, or five and one for alpha": ({ canvas }) => {
    near(seen(canvas, point(new Uint16Array([0xf80f]), RGBAFormat, UnsignedShort4444Type), "texture( map, vUv )"), [255, 136, 0, 255], 1, "Four bits");
    const five = (31 << 11) | (16 << 6) | 1;
    near(seen(canvas, point(new Uint16Array([five]), RGBAFormat, UnsignedShort5551Type), "texture( map, vUv )"), [255, 132, 0, 255], 1, "Five bits");
  },

  "pictures of whole numbers with three to a point, and of nothing but alpha": ({ canvas }) => {
    const whole = point(new Uint8Array([10, 200, 30]), RGBIntegerFormat, UnsignedByteType);
    near(seen(canvas, whole, "vec4( vec3( texelFetch( map, ivec2( 0 ), 0 ).rgb ) / 255.0, 1.0 )", "usampler2D"), [10, 200, 30, 255], 0, "Whole numbers");
    near(seen(canvas, point(new Uint8Array([90]), AlphaFormat, UnsignedByteType), "vec4( texture( map, vUv ).aaa, 1.0 )"), [90, 90, 90, 255], 0, "Alpha");
  },

  "numbers of 16 bits that are read as shares of one": ({ canvas, gl }) => {
    if (!gl.getExtension("EXT_texture_norm16")) return;
    const shares = point(new Uint16Array([65535, 32768, 0, 65535]), RGBAFormat, UnsignedShortType);
    shares.normalized = true;
    near(seen(canvas, shares, "texture( map, vUv )"), [255, 128, 0, 255], 1, "The shares");
  },

  "a picture of a film that the page has taken apart itself": ({ canvas }) => {
    const paper = new OffscreenCanvas(32, 16);
    const pen = paper.getContext("2d")!;
    pen.fillStyle = "#20c040";
    pen.fillRect(0, 0, 32, 16);
    const frame = new VideoFrame(paper, { timestamp: 0 });
    const map = new VideoFrameTexture();
    map.setFrame(frame);
    near(seen(canvas, map, "texture( map, vUv )"), [0x20, 0xc0, 0x40, 255], 3, "The picture");
    near([map.width, map.height], [32, 16], 0, "Its size");
    frame.close();
  },

  "a cube with sides made of numbers, and with smaller copies of its own": ({ canvas }) => {
    const side = (size: number, k: number, blue: number) =>
      new DataTexture(new Uint8Array(Array.from({ length: size * size }, () => [k * 40, 255 - k * 40, blue, 255]).flat()), size, size);
    const cube = new CubeTexture(Array.from({ length: 6 }, (_, k) => side(2, k, 0)) as never);
    cube.mipmaps = [{ image: Array.from({ length: 6 }, (_, k) => side(1, k, 200)) }] as never;
    cube.minFilter = LinearMipmapNearestFilter;
    cube.needsUpdate = true;
    const look = (direction: string, level: number) => seen(canvas, cube, `textureLod( map, vec3( ${direction} ), ${level}.0 )`, "samplerCube");
    near(look("1.0, 0.0, 0.0", 0), [0, 255, 0, 255], 0, "The first side");
    near(look("0.0, 0.0, -1.0", 0), [200, 55, 0, 255], 0, "The last side");
    near(look("0.0, 1.0, 0.0", 1), [80, 175, 200, 255], 0, "The smaller copy of the third");
  },

  "a material mixes with a colour that it brings along": ({ canvas }) => {
    const renderer = new WebGLRenderer({ canvas });
    const wall = (colour: string, more: object) => {
      const vertexShader = "void main() { gl_Position = vec4( position.xy, 0.0, 1.0 ); }";
      const mesh = new Mesh(
        new PlaneGeometry(2, 2),
        new ShaderMaterial({ vertexShader, fragmentShader: `void main() { gl_FragColor = vec4( ${colour} ); }`, depthTest: false, ...more }),
      );
      return mesh;
    };
    const scene = new Scene();
    const behind = wall("0.0, 1.0, 0.0, 1.0", {});
    const front = wall("1.0, 0.0, 1.0, 1.0", {
      transparent: true,
      blending: CustomBlending,
      blendSrc: ConstantColorFactor,
      blendDst: OneMinusConstantColorFactor,
      blendColor: new Color(0.2, 0.4, 0.6),
    });
    const last = wall("1.0, 1.0, 1.0, 1.0", {
      transparent: true,
      blending: CustomBlending,
      blendSrc: ConstantAlphaFactor,
      blendDst: OneMinusConstantAlphaFactor,
      blendAlpha: 0.5,
    });
    front.renderOrder = 1;
    last.renderOrder = 2;
    last.visible = false;
    scene.add(behind, front, last);
    renderer.render(scene, flat);
    near(pixel(renderer.getContext(), 32, 32).slice(0, 3), [51, 153, 153], 1, "With a colour");
    last.visible = true;
    renderer.render(scene, flat);
    near(pixel(renderer.getContext(), 32, 32).slice(0, 3), [153, 204, 204], 1, "And with a share on top");
    front.material.blendColor.set(1, 1, 1);
    renderer.render(scene, flat);
    near(pixel(renderer.getContext(), 32, 32).slice(0, 3), [255, 128, 255], 1, "After the colour has changed");
  },
} satisfies Checks;

import {
  CompressedArrayTexture,
  CompressedCubeTexture,
  CompressedTexture,
  Mesh,
  MeshBasicMaterial,
  NearestFilter,
  NearestMipmapNearestFilter,
  OrthographicCamera,
  PlaneGeometry,
  RGB_ETC2_Format,
  RGB_PVRTC_4BPPV1_Format,
  RGBA_S3TC_DXT5_Format,
  RGB_S3TC_DXT1_Format,
  RGBAFormat,
  Scene,
  ShaderMaterial,
  SRGBColorSpace,
  Vector3,
  WebGLRenderer,
  type Material,
  type Texture,
} from "../../index.ts";
import { near, pixel, type Checks, type Place } from "./frame.ts";

type Colour = readonly [number, number, number];
const RED: Colour = [255, 0, 0];
const GREEN: Colour = [0, 255, 0];
const BLUE: Colour = [0, 0, 255];
const WHITE: Colour = [255, 255, 255];
const BLACK: Colour = [0, 0, 0];
const seen = (colour: Colour): number[] => [...colour, 255];

/** Four by four points of one colour, packed as S3TC does it: two colours of 16 bits, and for each point which of the two it has. */
function block([r, g, b]: Colour): number[] {
  const first = ((r >> 3) << 11) | ((g >> 2) << 5) | (b >> 3);
  return [first & 255, first >> 8, 0, 0, 0, 0, 0, 0];
}
const blocks = (...colours: Colour[]): Uint8Array => new Uint8Array(colours.flatMap(block));
const camera = new OrthographicCamera(-1, 1, 1, -1, 0, 10);

function stage({ canvas, gl }: Place): {
  show: (material: Material, size?: number) => void;
  at: (x: number, y: number) => number[];
  can: (name: string) => boolean;
} {
  const renderer = new WebGLRenderer({ canvas, antialias: false });
  return {
    show(material, size = 2) {
      const sheet = new Mesh(new PlaneGeometry(size, size), material);
      sheet.position.z = -5;
      renderer.render(new Scene().add(sheet), camera);
      const wrong = gl.getError();
      if (wrong) throw new Error(`WebGL says ${wrong}.`);
    },
    at: (x, y) => pixel(gl, x, y),
    can: (name) => gl.getExtension(name) !== null,
  };
}
function sharp<T extends Texture>(texture: T): T {
  texture.magFilter = NearestFilter;
  texture.minFilter = NearestMipmapNearestFilter;
  texture.needsUpdate = true;
  return texture;
}

export default {
  "a packed picture is read as it is, with its smaller copies": (place) => {
    const { show, at, can } = stage(place);
    if (!can("WEBGL_compressed_texture_s3tc")) return;
    const levels = [
      { data: blocks(RED, GREEN, BLUE, WHITE), width: 8, height: 8 },
      { data: blocks(GREEN), width: 4, height: 4 },
      { data: blocks(BLUE), width: 2, height: 2 },
      { data: blocks(RED), width: 1, height: 1 },
    ];
    const map = sharp(new CompressedTexture(levels, 8, 8, RGB_S3TC_DXT1_Format));
    const material = new MeshBasicMaterial({ map });
    show(material);
    // Nobody turns it over, so its first line is at the bottom.
    near([...at(16, 16), ...at(48, 16), ...at(16, 48), ...at(48, 48)], [RED, GREEN, BLUE, WHITE].flatMap(seen), 0, "Large");
    show(material, 4 / 32);
    near(at(32, 32), seen(GREEN), 0, "Half as large");
    show(material, 2 / 32);
    near(at(32, 32), seen(BLUE), 0, "A quarter");
    // Another one of the same size, in its place.
    levels[0]!.data = blocks(WHITE, WHITE, WHITE, RED);
    map.needsUpdate = true;
    show(material);
    near([...at(16, 16), ...at(48, 48)], [WHITE, RED].flatMap(seen), 0, "After a change");
  },

  "a packed picture may hold screen colours, and alpha": (place) => {
    const { show, at, can } = stage(place);
    if (!can("WEBGL_compressed_texture_s3tc") || !can("WEBGL_compressed_texture_s3tc_srgb")) return;
    // 16 of 31 and 32 of 63 become these numbers when there are eight bits again.
    const grey: Colour = [128, 128, 128];
    const whole = [132, 130, 132, 255];
    const one = (colorSpace: typeof SRGBColorSpace | ""): CompressedTexture => {
      const map = sharp(new CompressedTexture([{ data: blocks(grey), width: 4, height: 4 }], 4, 4, RGB_S3TC_DXT1_Format));
      map.colorSpace = colorSpace;
      return map;
    };
    show(new MeshBasicMaterial({ map: one(SRGBColorSpace) }));
    near(at(32, 32), whole, 1, "Screen colours come out as they went in");
    show(new MeshBasicMaterial({ map: one("") }));
    const light = (n: number): number => Math.round((1.055 * (n / 255) ** (1 / 2.4) - 0.055) * 255);
    near(at(32, 32), [light(132), light(130), light(132), 255], 1, "Amounts of light");
    // The first half of a block is its alpha: two numbers, and for each point which one it has.
    const faint = new Uint8Array([51, 0, 0, 0, 0, 0, 0, 0, ...block(WHITE)]);
    show(new MeshBasicMaterial({ map: sharp(new CompressedTexture([{ data: faint, width: 4, height: 4 }], 4, 4, RGBA_S3TC_DXT5_Format)), alphaTest: 0.25 }));
    near(at(32, 32), seen(BLACK), 0, "With a fifth of alpha");
    show(new MeshBasicMaterial({ map: sharp(new CompressedTexture([{ data: faint, width: 4, height: 4 }], 4, 4, RGBA_S3TC_DXT5_Format)), alphaTest: 0.15 }));
    near(at(32, 32), seen(WHITE), 0, "With less asked for");
  },

  "six packed pictures make a sky, and several make a stack": (place) => {
    const { show, at, can } = stage(place);
    if (!can("WEBGL_compressed_texture_s3tc")) return;
    const vertexShader = "void main() { gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }";
    const sides = [RED, GREEN, BLUE, WHITE, BLACK, [255, 255, 0] as const];
    const sky = sharp(
      new CompressedCubeTexture(
        sides.map((side) => ({ mipmaps: [{ data: blocks(side), width: 4, height: 4 }], width: 4, height: 4 })),
        RGB_S3TC_DXT1_Format,
      ),
    );
    const way = new Vector3();
    const look = new ShaderMaterial({
      uniforms: { sky: { value: sky }, way: { value: way } },
      vertexShader,
      fragmentShader: "uniform samplerCube sky; uniform vec3 way; void main() { gl_FragColor = textureCube(sky, way); }",
    });
    [
      [1, 0, 0],
      [-1, 0, 0],
      [0, 1, 0],
      [0, -1, 0],
      [0, 0, 1],
      [0, 0, -1],
    ].forEach((to, i) => {
      way.fromArray(to);
      show(look);
      near(at(32, 32), seen(sides[i]!), 0, `Side ${i}`);
    });
    const data = new Uint8Array([...blocks(RED), ...blocks(GREEN), ...blocks(BLUE)]);
    const stack = sharp(new CompressedArrayTexture([{ data, width: 4, height: 4 }], 4, 4, 3, RGB_S3TC_DXT1_Format));
    const page = { value: 0 };
    const leaf = new ShaderMaterial({
      uniforms: { stack: { value: stack }, page },
      vertexShader,
      fragmentShader: "uniform sampler2DArray stack; uniform float page; void main() { gl_FragColor = texture(stack, vec3(0.5, 0.5, page)); }",
    });
    for (const [i, colour] of [RED, GREEN, BLUE].entries()) {
      page.value = i;
      show(leaf);
      near(at(32, 32), seen(colour), 0, `Page ${i}`);
    }
  },

  "what a card cannot read is left out, and it says so once": (place) => {
    const { show, at, can } = stage(place);
    const { warn } = console;
    const said: string[] = [];
    console.warn = (text: string) => said.push(text);
    try {
      const strange = [
        ["WEBGL_compressed_texture_pvrtc", RGB_PVRTC_4BPPV1_Format],
        ["WEBGL_compressed_texture_etc", RGB_ETC2_Format],
      ] as const;
      for (const [name, format] of strange) {
        if (can(name)) continue;
        said.length = 0;
        const map = sharp(new CompressedTexture([{ data: new Uint8Array(32), width: 8, height: 8 }], 8, 8, format));
        for (let i = 0; i < 3; i++) show(new MeshBasicMaterial({ map }));
        near(at(32, 32), seen(BLACK), 0, name);
        if (said.length > 1 || !said.every((text) => text.includes(name))) throw new Error(`It says: ${said.join(" / ")}`);
      }
    } finally {
      console.warn = warn;
    }
  },

  "the same kind of file may hold a picture that is not packed": (place) => {
    const { show, at } = stage(place);
    const flat = (colour: Colour, size: number): Uint8Array => new Uint8Array(Array.from({ length: size * size }, () => seen(colour)).flat());
    const levels = [
      { data: flat(RED, 4), width: 4, height: 4 },
      { data: flat(BLUE, 2), width: 2, height: 2 },
      { data: flat(GREEN, 1), width: 1, height: 1 },
    ];
    const material = new MeshBasicMaterial({ map: sharp(new CompressedTexture(levels, 4, 4, RGBAFormat)) });
    show(material);
    near(at(32, 32), seen(RED), 0, "Large");
    show(material, 2 / 32);
    near(at(32, 32), seen(BLUE), 0, "Small");
  },
} satisfies Checks;

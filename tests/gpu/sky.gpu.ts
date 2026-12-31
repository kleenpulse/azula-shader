import {
  ACESFilmicToneMapping,
  AgXToneMapping,
  CanvasTexture,
  CineonToneMapping,
  Color,
  CubeTexture,
  CustomToneMapping,
  DataTexture,
  DataUtils,
  EquirectangularReflectionMapping,
  HalfFloatType,
  LinearFilter,
  LinearSRGBColorSpace,
  LinearToneMapping,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  NeutralToneMapping,
  NoToneMapping,
  OrthographicCamera,
  PerspectiveCamera,
  PlaneGeometry,
  ReinhardToneMapping,
  RGBAFormat,
  Scene,
  SphereGeometry,
  SRGBColorSpace,
  Vector3,
  WebGLRenderer,
  WebGLRenderTarget,
  type ToneMapping,
} from "../../index.ts";
import { near, pixel, type Checks } from "./frame.ts";

/** Amounts of light, from none to far too much. */
const LIGHTS: Three[] = [
  [0, 0, 0],
  [0.002, 0.002, 0.002],
  [0.02, 0.01, 0.04],
  [0.18, 0.18, 0.18],
  [0.5, 0.2, 0.05],
  [0.75, 0.75, 0.75],
  [1, 1, 1],
  [1, 0, 0],
  [0, 1, 0.1],
  [0.1, 0.2, 1],
  [2, 1, 0.5],
  [4, 4, 4],
  [8, 0.5, 0.1],
  [0.3, 6, 12],
  [40, 30, 20],
  [0.9, 0.7, 0.1],
];
/** What three.js r188 makes of them at an exposure of 0.6, on a screen. */
const SEEN: [ToneMapping, string][] = [
  [NoToneMapping, "000000 070707 271938 767676 bc7c3f e1e1e1 ffffff ff0000 00ff59 597cff ffffbc ffffff ffbc59 95ffff ffffff f3da59"],
  [LinearToneMapping, "000000 040404 1d122b 5c5c5c 956130 b3b3b3 cbcbcb cb0000 00cb45 4561cb ffcb95 ffffff ff9545 76ffff ffffff c2ad45"],
  [ReinhardToneMapping, "000000 040404 1c122a 585858 845c30 979797 a5a5a5 a50000 00a543 435ca5 c3a584 dbdbdb eb8443 6de5f1 faf9f6 a09443"],
  [CineonToneMapping, "000000 000000 07001b 646464 a16a24 b6b6b6 c4c4c4 c40000 00c443 436ac4 ddc4a1 ededed f5a143 83f2f9 fdfcfb bfb343"],
  [ACESFilmicToneMapping, "000000 000000 0a0417 5b5b5b a36429 bfbfbf cecece d80009 5acf5b 4464cc ebd0af f4f4f4 ffcd89 eaf9fd ffffff cabb58"],
  [CustomToneMapping, "000000 070707 271938 767676 bc7c3f e1e1e1 ffffff ff0000 00ff59 597cff ffffbc ffffff ffbc59 95ffff ffffff f3da59"],
  [AgXToneMapping, "000000 000000 140d2b 686868 9a6c42 aaaaaa b6b6b6 c54132 69b465 597dbf d3b69f e4e4e4 ffbca1 d2f0fa fffffd b3a468"],
  [NeutralToneMapping, "000000 000000 120125 4a4a4a 8f5711 acacac c5c5c5 cb0000 00cb45 2951c6 f5b484 fbfbfb fda8a2 b9defe fff8f2 bca629"],
];

const SIZE = 48;
/** Draws a scene into a texture that keeps plain amounts of light, and hands over its pixels from below. */
function light(renderer: WebGLRenderer, scene: Scene, camera: PerspectiveCamera): Uint8Array {
  const target = new WebGLRenderTarget(SIZE, SIZE);
  renderer.setRenderTarget(target);
  renderer.render(scene, camera);
  const all = new Uint8Array(SIZE * SIZE * 4);
  renderer.readRenderTargetPixels(target, 0, 0, SIZE, SIZE, all);
  renderer.setRenderTarget(null);
  target.dispose();
  return all;
}
/** The direction in which each pixel lies. */
function* ways(camera: PerspectiveCamera): Generator<[at: number, way: Vector3]> {
  camera.updateMatrixWorld();
  for (let i = 0; i < SIZE * SIZE; i += 7) {
    const way = new Vector3((((i % SIZE) + 0.5) / SIZE) * 2 - 1, ((Math.floor(i / SIZE) + 0.5) / SIZE) * 2 - 1, 0.5);
    yield [i * 4, way.unproject(camera).sub(camera.position).normalize()];
  }
}
type Three = [number, number, number];
const eye = (...[x, y, z]: Three) => {
  const camera = new PerspectiveCamera(80, 1, 0.1, 10);
  camera.rotation.set(x, y, z);
  camera.position.set(4, -2, 7);
  return camera;
};
/** A picture of a world in which every direction has a colour of its own. */
function globe(colour: (way: Vector3) => number[], width = 256): DataTexture {
  const height = width / 2;
  const data = new Uint16Array(width * height * 4);
  for (let i = 0; i < width * height; i++) {
    const a = ((i % width) + 0.5 - width / 2) * ((2 * Math.PI) / width);
    const b = (Math.floor(i / width) + 0.5 - height / 2) * (Math.PI / height);
    data.set([...colour(new Vector3(Math.cos(a) * Math.cos(b), Math.sin(b), Math.sin(a) * Math.cos(b))), 1].map(DataUtils.toHalfFloat), i * 4);
  }
  const texture = new DataTexture(data, width, height, RGBAFormat, HalfFloatType, EquirectangularReflectionMapping);
  return Object.assign(texture, { magFilter: LinearFilter, minFilter: LinearFilter, colorSpace: LinearSRGBColorSpace, needsUpdate: true });
}
const mix = ({ x, y, z }: Vector3) => [x * 0.5 + 0.5, y * 0.5 + 0.5, z * 0.5 + 0.5];
const paper = (colour: string) => {
  const canvas = Object.assign(document.createElement("canvas"), { width: 16, height: 16 });
  const pen = canvas.getContext("2d")!;
  pen.fillStyle = colour;
  pen.fillRect(0, 0, 16, 16);
  return canvas;
};

export default {
  "every curve for bright light gives the colours that it is known for": ({ canvas }) => {
    canvas.width = LIGHTS.length;
    const renderer = new WebGLRenderer({ canvas });
    const scene = new Scene();
    const camera = new OrthographicCamera(0, LIGHTS.length, 1, 0, -1, 1);
    LIGHTS.forEach((rgb, i) => {
      const square = new Mesh(new PlaneGeometry(1, 1), new MeshBasicMaterial({ color: new Color(...rgb) }));
      square.position.set(i + 0.5, 0.5, 0);
      scene.add(square);
    });
    renderer.toneMappingExposure = 0.6;
    for (const [curve, colours] of SEEN) {
      renderer.toneMapping = curve;
      renderer.render(scene, camera);
      colours.split(" ").forEach((hex, i) =>
        near(
          pixel(renderer.getContext(), i, 5).slice(0, 3),
          [16, 8, 0].map((by) => (parseInt(hex, 16) >> by) & 255),
          2,
          `Curve ${curve}, colour ${i}`,
        ),
      );
    }
  },

  "a curve bends nothing that goes into a texture, and no material that does not want it": ({ canvas }) => {
    const renderer = new WebGLRenderer({ canvas });
    const scene = new Scene();
    const material = new MeshBasicMaterial({ color: new Color(0.5, 0.5, 0.5) });
    const wall = new Mesh(new PlaneGeometry(9, 9), material);
    wall.position.set(4, -2, 4);
    scene.add(wall);
    const camera = eye(0, 0, 0);
    renderer.toneMapping = LinearToneMapping;
    renderer.toneMappingExposure = 0.5;
    near(light(renderer, scene, camera).slice(0, 3), [128, 128, 128], 1, "In a texture");
    renderer.render(scene, camera);
    near(pixel(renderer.getContext(), 9, 9).slice(0, 3), [137, 137, 137], 1, "On the canvas");
    renderer.toneMappingExposure = 1;
    renderer.render(scene, camera);
    near(pixel(renderer.getContext(), 9, 9).slice(0, 3), [188, 188, 188], 1, "With another exposure");
    renderer.toneMappingExposure = 0.5;
    wall.material = Object.assign(new MeshBasicMaterial({ color: new Color(0.5, 0.5, 0.5) }), { toneMapped: false });
    renderer.render(scene, camera);
    near(pixel(renderer.getContext(), 9, 9).slice(0, 3), [188, 188, 188], 1, "With a material that does not want it");
  },

  "in a picture of the world round every direction has its colour, also where its ends meet": ({ canvas }) => {
    const renderer = new WebGLRenderer({ canvas });
    const scene = new Scene();
    scene.background = globe(mix);
    // Straight at the seam, at both poles, and askew.
    const turns: Three[] = [
      [0, Math.PI / 2, 0],
      [1.5, 0.3, 0],
      [-1.4, 1, 0.2],
      [0.4, -2, 0.7],
    ];
    for (const turn of turns) {
      const camera = eye(...turn);
      const seen = light(renderer, scene, camera);
      for (const [at, way] of ways(camera))
        near(
          seen.subarray(at, at + 3),
          mix(way).map((c) => c * 255),
          3,
          `Looking ${turn}, towards ${way.toArray().map((n) => n.toFixed(2))}`,
        );
    }
    scene.backgroundIntensity = 0.5;
    scene.backgroundRotation.set(0.5, -0.8, 0.3);
    const camera = eye(0.2, 0.4, 0);
    const seen = light(renderer, scene, camera);
    // Turning the world is looking at it the other way round.
    const back = new Mesh();
    back.rotation.copy(scene.backgroundRotation);
    back.updateMatrixWorld();
    for (const [at, way] of ways(camera))
      near(
        seen.subarray(at, at + 3),
        mix(way.transformDirection(back.matrixWorld.clone().invert())).map((c) => c * 127.5),
        3,
        "Turned and half as bright",
      );
  },

  "six pictures lie round the world as they do elsewhere, and light it": ({ canvas }) => {
    const renderer = new WebGLRenderer({ canvas });
    const scene = new Scene();
    const sky = new CubeTexture(["#f00", "#0f0", "#00f", "#ff0", "#f0f", "#0ff"].map(paper));
    sky.colorSpace = SRGBColorSpace;
    scene.background = sky;
    near(light(renderer, scene, eye(0, 0, 0)).slice(0, 4), [0, 0, 0, 255], 0, "As long as they have not arrived");
    sky.needsUpdate = true;
    const middle = (SIZE * SIZE + SIZE) * 2;
    // Ahead (−z), behind, to the right (+x), to the left, up and down.
    const half = Math.PI / 2;
    const looks: [turn: Three, colour: Three][] = [
      [
        [0, 0, 0],
        [0, 255, 255],
      ],
      [
        [0, Math.PI, 0],
        [255, 0, 255],
      ],
      [
        [0, -half, 0],
        [0, 255, 0],
      ],
      [
        [0, half, 0],
        [255, 0, 0],
      ],
      [
        [half, 0, 0],
        [0, 0, 255],
      ],
      [
        [-half, 0, 0],
        [255, 255, 0],
      ],
    ];
    for (const [turn, colour] of looks) near(light(renderer, scene, eye(...turn)).subarray(middle, middle + 3), colour, 1, `Looking ${turn}`);
    // A ball of steel shows whoever looks at it from the front what is behind them.
    scene.background = null;
    scene.environment = sky;
    const ball = new Mesh(new SphereGeometry(1, 48, 32), new MeshStandardMaterial({ metalness: 1, roughness: 0 }));
    ball.position.set(4, -2, 4.5);
    scene.add(ball);
    near(light(renderer, scene, eye(0, 0, 0)).subarray(middle, middle + 3), [255, 0, 255], 3, "In the ball");
  },

  "a picture that is out of focus keeps its light and loses its edges": ({ canvas }) => {
    const renderer = new WebGLRenderer({ canvas });
    const scene = new Scene();
    // Bright above the horizon, and dark below.
    scene.background = globe(({ y }) => (y > 0 ? [0.8, 0.8, 0.8] : [0.2, 0.2, 0.2]), 1024);
    const camera = eye(0, 0.3, 0);
    // How far away from the horizon it has got from one to the other, as a blur of this width does it.
    for (const [blurriness, sigma] of [
      [0, 0],
      [0.2, 2 ** 0.8 / 64],
      [0.4, 2 ** 2.6 / 64],
    ] as const) {
      scene.backgroundBlurriness = blurriness;
      const seen = light(renderer, scene, camera);
      for (const [at, { y }] of ways(camera)) {
        const away = Math.asin(y);
        if (!sigma && Math.abs(away) < 0.03) continue;
        // The error function, after Abramowitz and Stegun, 7.1.27.
        const x = Math.abs(away) / ((sigma || 1e-6) * Math.SQRT2);
        const share = 1 - 1 / (1 + 0.278393 * x + 0.230389 * x ** 2 + 0.000972 * x ** 3 + 0.078108 * x ** 4) ** 4;
        near([seen[at]!], [(0.5 + 0.3 * Math.sign(away) * share) * 255], 7, `Blurriness ${blurriness}, ${away.toFixed(3)} above the horizon`);
      }
    }
  },

  "a flat picture fills the view, and one made for a screen is not bent by a curve": ({ canvas, gl }) => {
    const renderer = new WebGLRenderer({ canvas });
    const scene = new Scene();
    const picture = new CanvasTexture(Object.assign(document.createElement("canvas"), { width: 2, height: 2 }));
    const pen = (picture.image as HTMLCanvasElement).getContext("2d")!;
    ["#c08040", "#4080c0", "#20c020", "#808080"].forEach((colour, i) => {
      pen.fillStyle = colour;
      pen.fillRect(i % 2, i >> 1, 1, 1);
    });
    Object.assign(picture, { colorSpace: SRGBColorSpace, magFilter: LinearFilter, minFilter: LinearFilter, generateMipmaps: false });
    scene.background = picture;
    renderer.toneMapping = ACESFilmicToneMapping;
    renderer.render(scene, eye(1, 2, 3));
    near(
      [
        [2, 61],
        [61, 61],
        [2, 2],
        [61, 2],
      ].flatMap(([x, y]) => pixel(gl, x!, y!).slice(0, 3)),
      [0xc0, 0x80, 0x40, 0x40, 0x80, 0xc0, 0x20, 0xc0, 0x20, 0x80, 0x80, 0x80],
      2,
    );
    // Things stand in front of it.
    const wall = new Mesh(new PlaneGeometry(9, 9), Object.assign(new MeshBasicMaterial({ color: 0xffffff }), { toneMapped: false }));
    const camera = eye(0, 0, 0);
    wall.position.set(4, -2, 0);
    scene.add(wall);
    renderer.render(scene, camera);
    near(pixel(gl, 32, 32).slice(0, 3), [255, 255, 255], 0, "In front of it");
  },
} satisfies Checks;

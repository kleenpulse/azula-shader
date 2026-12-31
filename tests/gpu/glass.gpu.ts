/** Light that goes through things. */
import {
  BoxGeometry,
  Color,
  DoubleSide,
  FrontSide,
  LinearSRGBColorSpace,
  Mesh,
  MeshBasicMaterial,
  MeshPhysicalMaterial,
  OrthographicCamera,
  PerspectiveCamera,
  PlaneGeometry,
  Scene,
  WebGLRenderer,
  WebGLRenderTarget,
  type MeshPhysicalMaterialParameters,
} from "../../index.ts";
import { near, pixel, type Checks } from "./frame.ts";

/** Looks straight at a square of four by four. On the left the wall is red, on the right it is as good as white. */
function room(canvas: HTMLCanvasElement) {
  const renderer = new WebGLRenderer({ canvas });
  // Plain amounts of light, so that they can be multiplied.
  renderer.outputColorSpace = LinearSRGBColorSpace;
  const camera = new OrthographicCamera(-2, 2, 2, -2, 0.1, 100);
  camera.position.z = 10;
  const scene = new Scene();
  const half = new PlaneGeometry(2, 4);
  const [red, white] = [new MeshBasicMaterial({ color: new Color(0.8, 0, 0) }), new MeshBasicMaterial({ color: new Color(0.8, 0.8, 0.8) })];
  for (const [x, material] of [
    [-1, red],
    [1, white],
  ] as const) {
    const mesh = new Mesh(half, material);
    mesh.position.set(x, 0, -2);
    scene.add(mesh);
  }
  return { renderer, gl: renderer.getContext() as WebGL2RenderingContext, camera, scene };
}
/** Glass that neither mirrors nor bends anything: whatever is seen comes from behind it. */
const clear = (more: MeshPhysicalMaterialParameters = {}): MeshPhysicalMaterial =>
  new MeshPhysicalMaterial({ transmission: 1, roughness: 0, ior: 1, specularIntensity: 0, ...more });
const of = (...light: number[]): number[] => [...light.map((n) => Math.round(n * 255)), 255];

export default {
  "glass shows what is behind it, in its own colour": ({ canvas }) => {
    const { renderer, gl, camera, scene } = room(canvas);
    const pane = new Mesh(new PlaneGeometry(4, 2), clear());
    pane.position.y = 1;
    scene.add(pane);
    const look = (what: string, left: number[], right: number[]): void => {
      renderer.render(scene, camera);
      near(pixel(gl, 8, 48), left, 1, `${what}, before red`);
      near(pixel(gl, 56, 48), right, 1, `${what}, before white`);
      near(pixel(gl, 8, 16), of(0.8, 0, 0), 1, `${what}, beside it`);
    };
    look("Clear", of(0.8, 0, 0), of(0.8, 0.8, 0.8));
    pane.material.color.setRGB(0.5, 1, 0.25);
    look("Coloured", of(0.4, 0, 0), of(0.4, 0.8, 0.2));
    // Whatever does not go through it is thrown back, and here nothing shines.
    pane.material.transmission = 0.5;
    look("Half of it", of(0.2, 0, 0), of(0.2, 0.4, 0.1));
    pane.material.transmission = 0;
    look("No glass", of(0, 0, 0), of(0, 0, 0));
    pane.material.transmission = 1;
    look("Glass again", of(0.4, 0, 0), of(0.4, 0.8, 0.2));
  },
  "the thicker it is, the more of each colour is lost": ({ canvas }) => {
    const { renderer, gl, camera, scene } = room(canvas);
    const pane = new Mesh(new PlaneGeometry(4, 4), clear({ attenuationColor: new Color(0.5, 0.25, 1), attenuationDistance: 1, thickness: 1 }));
    scene.add(pane);
    const look = (what: string, ...light: number[]): void => {
      renderer.render(scene, camera);
      near(pixel(gl, 56, 32), of(...light), 1, what);
    };
    look("After one step", 0.4, 0.2, 0.8);
    pane.material.thickness = 2;
    look("After two", 0.2, 0.05, 0.8);
    pane.material.attenuationDistance = 2;
    look("With steps twice as long", 0.4, 0.2, 0.8);
    // A larger thing is thicker.
    pane.scale.set(1, 1, 2);
    look("Twice as large", 0.2, 0.05, 0.8);
    pane.material.attenuationDistance = Infinity;
    look("Without losses", 0.8, 0.8, 0.8);
  },
  "rough glass blurs what is behind it, and bent light comes from somewhere else": ({ canvas }) => {
    const { renderer, gl, camera, scene } = room(canvas);
    const pane = new Mesh(new PlaneGeometry(4, 4), clear({ ior: 1.5, specularIntensity: 0 }));
    scene.add(pane);
    const green = (x: number): number => (renderer.render(scene, camera), pixel(gl, x, 32)[1]!);
    near([green(29), green(35)], [0, 204], 2, "Smooth, on both sides of the edge");
    pane.material.roughness = 0.5;
    const soft = green(29);
    if (soft < 20 || soft > 184) throw new Error(`Beside the edge there are ${soft} of green: it is not blurred.`);
    near([green(2)], [0], 3, "Far from the edge");
    // Turned to the side and thick, it shows the wall beside what is behind it.
    pane.material.roughness = 0;
    pane.material.thickness = 2;
    pane.rotation.y = 0.7;
    const [left, right] = [green(26), green(38)];
    if (left === 0 && right === 204) throw new Error("Nothing was bent.");
  },
  "the near side of a bottle shows its far side": ({ canvas }) => {
    const { renderer, gl, camera, scene } = room(canvas);
    const box = new Mesh(new BoxGeometry(2, 2, 2), clear({ color: new Color(0.5, 0.5, 0.5), side: DoubleSide }));
    scene.add(box);
    const look = (what: string, light: number): void => {
      renderer.render(scene, camera);
      near(pixel(gl, 40, 32), of(light, light, light), 1, what);
    };
    look("Both sides", 0.2);
    box.material.side = FrontSide;
    look("One side", 0.4);
    // One that wants to be told when it is drawn is drawn by itself.
    let calls = 0;
    box.material.side = DoubleSide;
    box.onBeforeRender = () => void calls++;
    look("Both sides of one that is told", 0.2);
    near([calls], [2], 0, "Times that it was told");
  },
  "many pieces of glass are drawn in one go": ({ canvas }) => {
    const { renderer, gl, scene, camera } = room(canvas);
    const shape = new PlaneGeometry(0.4, 0.4);
    const material = clear({ color: new Color(0.5, 0.5, 0.5) });
    renderer.render(scene, camera);
    const { calls } = renderer.info.render;
    for (let i = 0; i < 64; i++) {
      const mesh = new Mesh(shape, material);
      mesh.position.set((i % 8) * 0.5 - 1.75, Math.floor(i / 8) * 0.5 - 1.75, 0);
      scene.add(mesh);
    }
    renderer.render(scene, camera);
    renderer.render(scene, camera);
    near(pixel(gl, 36, 36), of(0.4, 0.4, 0.4), 1, "One of them");
    // The wall once for the glass and once for the canvas, and all the glass.
    near([renderer.info.render.calls], [2 * calls + 1], 0, "Orders");
  },
  "glass can be drawn into a texture, and everything can be built before": async ({ canvas }) => {
    const { renderer, gl, camera, scene } = room(canvas);
    renderer.outputColorSpace = "srgb";
    scene.background = new Color(0.1, 0.2, 0.3);
    const box = new Mesh(new BoxGeometry(2, 2, 2), clear({ color: new Color(0.5, 0.5, 0.5), side: DoubleSide }));
    scene.add(box);
    await renderer.compileAsync(scene, camera);
    const built = renderer.info.programs.length;
    renderer.render(scene, camera);
    near([renderer.info.programs.length], [built], 0, "Shaders");
    const target = new WebGLRenderTarget(32, 32);
    renderer.setRenderTarget(target);
    renderer.render(scene, camera);
    if (renderer.getRenderTarget() !== target) throw new Error("The renderer has forgotten what it was drawing on.");
    const dot = new Uint8Array(4);
    renderer.readRenderTargetPixels(target, 20, 16, 1, 1, dot);
    near(dot, of(0.2, 0.2, 0.2), 1, "In the texture");
    renderer.setRenderTarget(null);
    renderer.render(scene, camera);
    // The same as the screen wants it.
    near(pixel(gl, 40, 32), [124, 124, 124, 255], 1, "On the canvas");
  },
  "glass before nothing shows the colour behind everything, and more finely or less": ({ canvas }) => {
    const { renderer, gl } = room(canvas);
    const scene = new Scene();
    const camera = new PerspectiveCamera(50, 1, 0.1, 10);
    camera.position.z = 3;
    scene.background = new Color(0.2, 0.4, 0.6);
    scene.add(new Mesh(new BoxGeometry(1, 1, 1), clear({ thickness: 1 })));
    for (const scale of [1, 0.5, 0.01]) {
      renderer.transmissionResolutionScale = scale;
      renderer.render(scene, camera);
      near(pixel(gl, 32, 32), of(0.2, 0.4, 0.6), 1, `With a picture ${scale} times as fine`);
    }
    scene.background = null;
    renderer.setClearColor(new Color(0.3, 0.3, 0.3));
    renderer.render(scene, camera);
    near(pixel(gl, 32, 32), of(0.3, 0.3, 0.3), 1, "The clear colour");
  },
} satisfies Checks;

/** Planes that cut, chance that thins out, colours that are shaken, and depths that reach very far. */
import {
  BoxGeometry,
  Color,
  DoubleSide,
  HalfFloatType,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshDepthMaterial,
  MeshLambertMaterial,
  OrthographicCamera,
  PerspectiveCamera,
  Plane,
  PlaneGeometry,
  PointLight,
  Scene,
  ShadowMaterial,
  SphereGeometry,
  Vector3,
  WebGLRenderer,
  WebGLRenderTarget,
} from "../../index.ts";
import { near, pixel, type Checks } from "./frame.ts";

const WHITE = [255, 255, 255, 255];
const BLACK = [0, 0, 0, 255];
/** Looks straight at a square of four by four. */
function flat(): OrthographicCamera {
  const camera = new OrthographicCamera(-2, 2, 2, -2, 0.1, 100);
  camera.position.z = 10;
  return camera;
}

export default {
  "planes cut everything, or only what brings them along": ({ canvas }) => {
    const renderer = new WebGLRenderer({ canvas });
    const gl = renderer.getContext() as WebGL2RenderingContext;
    const board = new PlaneGeometry(4, 2);
    const [above, below] = [new MeshBasicMaterial(), new MeshBasicMaterial()];
    const scene = new Scene();
    for (const [y, material] of [
      [1, above],
      [-1, below],
    ] as const) {
      const mesh = new Mesh(board, material);
      mesh.position.y = y;
      scene.add(mesh);
    }
    const camera = flat();
    const look = (what: string, ...lit: boolean[]): void => {
      renderer.render(scene, camera);
      const places = [
        [12, 48],
        [52, 48],
        [12, 16],
        [52, 16],
      ] as const;
      places.forEach(([x, y], i) =>
        near(pixel(gl, x, y), lit[i] ? WHITE : BLACK, 0, `${what}, ${["above left", "above right", "below left", "below right"][i]}`),
      );
    };
    look("Without a plane", true, true, true, true);
    const right = new Plane(new Vector3(1, 0, 0), 0);
    const calls = renderer.info.render.calls;
    renderer.clippingPlanes = [right];
    look("One for all", false, true, false, true);
    // They are still drawn in one go.
    near([renderer.info.render.calls], [calls], 0, "Orders");
    right.negate();
    look("The other way round", true, false, true, false);
    renderer.clippingPlanes = [];
    above.clippingPlanes = [right];
    look("One of its own, but nobody has switched those on", true, true, true, true);
    renderer.localClippingEnabled = true;
    look("One of its own", true, false, true, true);
    // Two that leave a quarter, and the same two that only take one away.
    below.clippingPlanes = [new Plane(new Vector3(1, 0, 0), 0), new Plane(new Vector3(0, 1, 0), 3)];
    look("Two of its own", true, false, false, true);
    below.clipIntersection = true;
    look("Together they leave all of it", true, false, true, true);
    below.clippingPlanes[1]!.constant = -3;
    look("Together", true, false, false, true);
    below.clippingPlanes.pop();
    below.clippingPlanes[0]!.constant = -1.9;
    look("One is left", true, false, false, false);
    above.clippingPlanes = below.clippingPlanes = null;
    look("Without a plane again", true, true, true, true);
  },

  "planes cut copies, and shadows nobody casts": ({ canvas }) => {
    const renderer = new WebGLRenderer({ canvas });
    const gl = renderer.getContext() as WebGL2RenderingContext;
    const copies = new InstancedMesh(new PlaneGeometry(1, 1), new MeshBasicMaterial({ clippingPlanes: [new Plane(new Vector3(0, -1, 0), 0)] }), 2);
    copies.setMatrixAt(0, new Matrix4().makeTranslation(1, 1, 0));
    copies.setMatrixAt(1, new Matrix4().makeTranslation(-1, -1, 0));
    const scene = new Scene().add(copies);
    renderer.localClippingEnabled = true;
    renderer.render(scene, flat());
    near(pixel(gl, 48, 48), BLACK, 0, "The copy that is cut away");
    near(pixel(gl, 16, 16), WHITE, 0, "The other copy");
    // A ground that shows nothing but shadows is cut like everything else.
    const ground = new Mesh(new PlaneGeometry(4, 4), new ShadowMaterial({ clippingPlanes: [new Plane(new Vector3(1, 0, 0), 0)] }));
    renderer.setClearColor(0x336699);
    renderer.render(new Scene().add(ground), flat());
    near(pixel(gl, 16, 32), pixel(gl, 48, 32), 0, "Nothing throws a shadow");
  },

  "a plane cuts the shadow of a lamp as well, if it is asked to": ({ canvas }) => {
    const renderer = new WebGLRenderer({ canvas });
    const gl = renderer.getContext() as WebGL2RenderingContext;
    renderer.localClippingEnabled = true;
    const lamp = new PointLight(0xffffff, 200, 0, 2);
    lamp.position.set(0, 0, 6);
    lamp.castShadow = true;
    const wall = new Mesh(new PlaneGeometry(8, 8), new MeshLambertMaterial());
    wall.receiveShadow = true;
    // Between the lamp and the wall, and too small to hide its own shadow from this camera.
    const board = new Mesh(new BoxGeometry(1, 1, 0.1), new MeshBasicMaterial({ color: 0xff0000, side: DoubleSide }));
    board.position.z = 3;
    board.castShadow = true;
    const scene = new Scene().add(lamp, wall, board);
    const camera = flat();
    const shadow = (what: string, left: boolean, right: boolean): void => {
      for (let i = 0; i < 2; i++) renderer.render(scene, camera);
      // The board covers the middle half, and its shadow is twice as wide.
      const [a, b] = [pixel(gl, 20, 32)[0]!, pixel(gl, 44, 32)[0]!];
      if (a < 20 !== left || b < 20 !== right) throw new Error(`${what}: ${a} on the left and ${b} on the right.`);
    };
    shadow("Whole", true, true);
    const plane = new Plane(new Vector3(1, 0, 0), 0);
    board.material.clippingPlanes = [plane];
    shadow("Only the board is cut", true, true);
    board.material.clipShadows = true;
    shadow("Its shadow too", false, true);
    // Nobody says so when a plane moves.
    plane.negate();
    shadow("The plane was turned", true, false);
    renderer.localClippingEnabled = false;
    shadow("Switched off", true, true);
    renderer.localClippingEnabled = true;
    board.material.clippingPlanes = [new Plane(new Vector3(0, 1, 0), -9)];
    shadow("Nothing of it is left", false, false);
    board.material.clipShadows = false;
    shadow("Its shadow is whole again", true, true);
  },

  "by chance about as many points are drawn as the alpha says": ({ canvas }) => {
    const renderer = new WebGLRenderer({ canvas });
    const target = new WebGLRenderTarget(256, 256);
    const board = new Mesh(new PlaneGeometry(4, 4), new MeshBasicMaterial({ alphaHash: true }));
    const scene = new Scene().add(board);
    const all = new Uint8Array(256 * 256 * 4);
    for (const opacity of [0.1, 0.3, 0.5, 0.8, 1]) {
      board.material.opacity = opacity;
      renderer.setRenderTarget(target);
      renderer.render(scene, flat());
      renderer.readRenderTargetPixels(target, 0, 0, 256, 256, all);
      let there = 0;
      for (let i = 0; i < all.length; i += 4) if (all[i] === 255) there++;
      near([there / 65536], [opacity], 0.03, `With an opacity of ${opacity}`);
    }
    renderer.setRenderTarget(null);
  },

  "shaken colours are right on average, where others are one step off": ({ canvas }) => {
    const renderer = new WebGLRenderer({ canvas });
    const target = new WebGLRenderTarget(64, 64);
    const colour = new Color().setRGB(100.4 / 255, 100.4 / 255, 100.4 / 255);
    const board = new Mesh(new PlaneGeometry(4, 4), new MeshBasicMaterial({ color: colour }));
    const scene = new Scene().add(board);
    const all = new Uint8Array(64 * 64 * 4);
    const average = (): number => {
      renderer.setRenderTarget(target);
      renderer.render(scene, flat());
      renderer.readRenderTargetPixels(target, 0, 0, 64, 64, all);
      renderer.setRenderTarget(null);
      let sum = 0;
      for (let i = 0; i < all.length; i += 4) sum += all[i]! + all[i + 1]!;
      return sum / (all.length / 2);
    };
    near([average()], [100], 0, "As it is");
    board.material.dithering = true;
    near([average()], [100.4], 0.1, "Shaken");
  },

  "with a logarithmic depth, what is near hides what is far, over any distance": ({ canvas }) => {
    const camera = new PerspectiveCamera(40, 1, 1e-3, 1e8);
    const scene = new Scene();
    // Two walls close behind one another, very far away: the near one is green.
    for (const [z, color] of [
      [-1e6, 0x00ff00],
      [-1.0005e6, 0xff0000],
    ] as const) {
      const wall = new Mesh(new PlaneGeometry(1e6, 1e6), new MeshBasicMaterial({ color }));
      wall.position.z = z;
      wall.renderOrder = color === 0xff0000 ? 1 : 0;
      scene.add(wall);
    }
    const seen = (logarithmicDepthBuffer: boolean): number[] => {
      const renderer = new WebGLRenderer({ canvas: Object.assign(document.createElement("canvas"), { width: 64, height: 64 }), logarithmicDepthBuffer });
      if (renderer.capabilities.logarithmicDepthBuffer !== logarithmicDepthBuffer) throw new Error("The renderer does not say how it writes its depth.");
      renderer.render(scene, camera);
      const colour = pixel(renderer.getContext() as WebGL2RenderingContext, 32, 32);
      renderer.dispose();
      return colour;
    };
    near(seen(true), [0, 255, 0, 255], 0, "Logarithmic");
    near(seen(false), [255, 0, 0, 255], 0, "Without it, the depth is not exact enough");
    // A camera without perspective needs none of it.
    const renderer = new WebGLRenderer({ canvas, logarithmicDepthBuffer: true });
    const ball = new Mesh(new SphereGeometry(1), new MeshDepthMaterial());
    renderer.render(new Scene().add(ball), flat());
    near(pixel(renderer.getContext() as WebGL2RenderingContext, 32, 32).slice(0, 1), [232], 1, "Seen without perspective");
    const deep = new WebGLRenderTarget(4, 4, { type: HalfFloatType });
    renderer.initRenderTarget(deep);
    deep.dispose();
  },
} satisfies Checks;

import {
  AmbientLight,
  BasicShadowMap,
  BoxGeometry,
  CanvasTexture,
  Color,
  DirectionalLight,
  Fog,
  LinearSRGBColorSpace,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  MeshStandardMaterial,
  OrthographicCamera,
  PCFSoftShadowMap,
  PerspectiveCamera,
  PlaneGeometry,
  PMREMGenerator,
  PointLight,
  Scene,
  SphereGeometry,
  SpotLight,
  WebGLRenderer,
  WebGLRenderTarget,
  type Material,
} from "../../index.ts";
import { dice } from "./alike.ts";
import { near, pixel, type Checks } from "./frame.ts";

/** A canvas that is given plain amounts of light, so that 255 is 1. */
const plain = (canvas: HTMLCanvasElement) => {
  const renderer = new WebGLRenderer({ canvas });
  renderer.outputColorSpace = LinearSRGBColorSpace;
  return renderer;
};
/** A wall that fills the picture and looks at the camera. */
const wall = (material: Material) => new Mesh(new PlaneGeometry(2, 2), material);
const flat = () => {
  const camera = new OrthographicCamera(-1, 1, 1, -1, 0.1, 10);
  camera.position.z = 5;
  return camera;
};
const grey = (n: number) => [n, n, n, 255];

export default {
  "a dull white wall that faces a sun of strength π is as bright as white": ({ canvas }) => {
    const renderer = plain(canvas);
    const sun = new DirectionalLight(0xffffff, Math.PI / 2);
    sun.position.set(0, 0, 1);
    renderer.render(new Scene().add(wall(new MeshLambertMaterial()), sun), flat());
    // It sends out in every direction what it gets, divided by π. Half the strength is half of white.
    near(pixel(renderer.getContext(), 32, 32), grey(128), 1, "The wall");
  },

  "light that falls on it at 60 degrees counts half": ({ canvas }) => {
    const renderer = plain(canvas);
    const sun = new DirectionalLight(0xffffff, Math.PI);
    sun.position.set(Math.sqrt(3), 0, 1);
    renderer.render(new Scene().add(wall(new MeshLambertMaterial()), sun), flat());
    near(pixel(renderer.getContext(), 32, 32), grey(128), 1, "The wall");
  },

  "a lamp at twice the distance gives a quarter": ({ canvas }) => {
    const renderer = plain(canvas);
    const lamp = new PointLight(0xffffff, Math.PI);
    const scene = new Scene().add(wall(new MeshLambertMaterial()), lamp);
    const seen = [1, 2].map((distance) => {
      lamp.position.set(0, 0, distance);
      renderer.render(scene, flat());
      return pixel(renderer.getContext(), 32, 32)[0]!;
    });
    near(seen, [255, 64], 1, "The middle of the wall");
  },

  "a spot light is bright in its cone and dark outside": ({ canvas }) => {
    const renderer = plain(canvas);
    const spot = new SpotLight(0xffffff, Math.PI, 0, Math.atan(0.5), 0);
    spot.position.set(0, 0, 1);
    renderer.render(new Scene().add(wall(new MeshLambertMaterial()), spot), flat());
    const gl = renderer.getContext();
    near([pixel(gl, 32, 32)[0]!, pixel(gl, 32 + 20, 32)[0]!], [255, 0], 1, "Inside and outside");
  },

  "in a world of one brightness a white thing cannot be seen, however rough or metallic it is": ({ canvas }) => {
    const renderer = plain(canvas);
    const world = new Scene();
    world.background = new Color(0.5, 0.5, 0.5);
    const scene = new Scene();
    scene.environment = new PMREMGenerator(renderer).fromScene(world).texture;
    const ball = new Mesh(new SphereGeometry(0.9, 48, 32), new MeshStandardMaterial());
    scene.add(ball);
    for (const metalness of [0, 1])
      for (const roughness of [0.05, 0.35, 0.7, 1]) {
        Object.assign(ball.material, { metalness, roughness });
        renderer.render(scene, flat());
        for (const x of [32, 45, 55])
          near(
            pixel(renderer.getContext(), x, 32).slice(0, 3),
            [128, 128, 128],
            4,
            `Roughness ${roughness}, metal ${metalness}, ${x - 32} points from the middle`,
          );
      }
  },

  "where a thing stands in the light it is dark behind it, and the rest is as bright as before": ({ canvas }) => {
    const renderer = plain(canvas);
    const sun = new DirectionalLight(0xffffff, Math.PI);
    sun.position.set(2, 0, 2);
    sun.castShadow = true;
    sun.shadow.camera.far = 10;
    sun.shadow.radius = 0.2;
    const ground = wall(new MeshLambertMaterial());
    ground.receiveShadow = true;
    const block = new Mesh(new BoxGeometry(0.2, 1, 0.2), new MeshBasicMaterial());
    block.position.set(0.3, 0, 1);
    block.castShadow = true;
    const scene = new Scene().add(ground, block, sun);
    const camera = flat();
    for (const type of [BasicShadowMap, PCFSoftShadowMap] as const) {
      renderer.shadowMap.type = type;
      renderer.render(scene, camera);
      const gl = renderer.getContext();
      // The light comes from the right at 45 degrees, so the shadow lies as far to the left as the block is high up.
      const lit = Math.round(255 * Math.SQRT1_2);
      near(
        [pixel(gl, 32 - Math.round(0.7 * 32), 32)[0]!, pixel(gl, 0, 32)[0]!, pixel(gl, 32, 32)[0]!],
        [0, lit, lit],
        2,
        type === BasicShadowMap ? "Hard" : "Soft",
      );
    }
  },

  "a shadow is sharp near the thing that throws it and soft far from it": ({ canvas }) => {
    const renderer = plain(canvas);
    const sun = new DirectionalLight(0xffffff, Math.PI);
    sun.position.set(0, 0, 8);
    sun.castShadow = true;
    sun.shadow.radius = 6;
    sun.shadow.camera.far = 10;
    const ground = wall(new MeshLambertMaterial());
    ground.receiveShadow = true;
    const edge = new Mesh(new BoxGeometry(1, 4, 0.01), new MeshBasicMaterial({ colorWrite: false, depthWrite: false }));
    edge.position.x = 0.5;
    edge.castShadow = true;
    const scene = new Scene().add(ground, edge, sun);
    const soft = [0.006, 3].map((height) => {
      edge.position.z = height;
      renderer.render(scene, flat());
      const row = new Uint8Array(64 * 4);
      const gl = renderer.getContext();
      gl.readPixels(0, 32, 64, 1, gl.RGBA, gl.UNSIGNED_BYTE, row);
      return Array.from({ length: 64 }, (_, x) => row[x * 4]!).filter((n) => n > 8 && n < 247).length;
    });
    if (!(soft[0]! <= 4 && soft[1]! >= 24)) throw new Error(`Points that are half in the shadow: ${soft.join(" near, ")} far`);
  },

  "flat ground is as bright at its horizon as at one's feet": ({ canvas }) => {
    const renderer = plain(canvas);
    const target = new WebGLRenderTarget(256, 256);
    const ground = new Mesh(new PlaneGeometry(400, 400), new MeshLambertMaterial({ flatShading: true }));
    const sun = new DirectionalLight(0xffffff, 40);
    const scene = new Scene().add(ground, sun);
    scene.background = new Color(1, 0, 0);
    const camera = new PerspectiveCamera(60, 1, 0.05, 500);
    sun.position.set(1, 1, 3);
    const roll = dice(5);
    const all = new Uint8Array(256 * 256 * 4);
    let [seen, dark] = [0, 0];
    for (let i = 0; i < 60; i++) {
      camera.position.set(roll() * 20, roll() * 20, 0.2 + roll() * 6);
      camera.up.set(roll() - 0.5, roll() - 0.5, 0.1);
      camera.lookAt(roll() * 80, roll() * 80, 0);
      renderer.setRenderTarget(target);
      renderer.render(scene, camera);
      renderer.readRenderTargetPixels(target, 0, 0, 256, 256, all);
      for (let k = 0; k < all.length; k += 4) {
        if (all[k] !== all[k + 1]) continue;
        seen++;
        if (all[k]! < 250) dark++;
      }
    }
    if (seen < 1e6 || dark > 0) throw new Error(`${dark} of ${seen} points are too dark.`);
  },

  "what is far away is lost in the fog": ({ canvas }) => {
    const renderer = plain(canvas);
    const scene = new Scene();
    scene.fog = new Fog(new Color(0, 0, 1), 1, 5);
    const camera = new PerspectiveCamera(20, 1, 0.1, 20);
    const thing = wall(new MeshBasicMaterial({ color: new Color(1, 0, 0) }));
    scene.add(thing);
    const seen = [1, 3, 6].map((distance) => {
      thing.position.z = -distance;
      renderer.render(scene, camera);
      return pixel(renderer.getContext(), 32, 32);
    });
    near(seen.flat(), [255, 0, 0, 255, 128, 0, 128, 255, 0, 0, 255, 255], 1, "Near, half way and far");
  },

  "light that comes from everywhere reaches everything, and a map can keep it out": ({ canvas }) => {
    const renderer = plain(canvas);
    const material = new MeshLambertMaterial();
    const scene = new Scene().add(wall(material), new AmbientLight(0xffffff, Math.PI));
    renderer.render(scene, flat());
    near(pixel(renderer.getContext(), 32, 32), grey(255), 0, "Without a map");
    const paper = Object.assign(document.createElement("canvas"), { width: 1, height: 1 });
    const pen = paper.getContext("2d")!;
    pen.fillStyle = "rgb(51,51,51)";
    pen.fillRect(0, 0, 1, 1);
    material.aoMap = new CanvasTexture(paper);
    renderer.render(scene, flat());
    near(pixel(renderer.getContext(), 32, 32), grey(51), 1, "With a map that lets a fifth through");
  },
} satisfies Checks;

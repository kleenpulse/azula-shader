import {
  BoxGeometry,
  FloatType,
  LinearSRGBColorSpace,
  Mesh,
  MeshLambertMaterial,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  OrthographicCamera,
  PerspectiveCamera,
  PlaneGeometry,
  PointLight,
  Scene,
  SphereGeometry,
  SpotLight,
  WebGLRenderer,
  WebGLRenderTarget,
  type Camera,
  type Material,
} from "../../index.ts";
import { near, type Checks } from "./frame.ts";

/** The same numbers in the same order on every run. */
function dice(seed: number): () => number {
  let s = seed;
  return () => {
    s = (Math.imul(s, 1103515245) + 12345) >>> 0;
    return ((s >>> 8) & 0xffffff) / 0x1000000;
  };
}
type Lamp = PointLight | SpotLight;

/** Lamps of every sort, scattered over a floor. Every seventh shines everywhere. */
function scatter(n: number, seed = 5, wide = 24): Lamp[] {
  const roll = dice(seed);
  return Array.from({ length: n }, (_, i) => {
    const distance = i % 7 === 3 ? 0 : 1 + roll() * 6;
    const strength = distance ? 4 + roll() * 10 : 0.5;
    const lamp = i % 3 ? new PointLight(0xffffff, strength, distance) : new SpotLight(0xffffff, strength, distance, 0.2 + roll() * 1.3, roll());
    lamp.color.setRGB(roll(), roll(), roll());
    lamp.position.set((roll() - 0.5) * wide, 0.3 + roll() * 3, (roll() - 0.5) * wide);
    if ("target" in lamp) lamp.target.position.set((roll() - 0.5) * wide, 0, (roll() - 0.5) * wide);
    return lamp;
  });
}
function room(lamps: readonly Lamp[], materials: readonly Material[]): Scene {
  const scene = new Scene();
  const floor = new Mesh(new PlaneGeometry(40, 40), materials[0]!);
  floor.rotation.x = -Math.PI / 2;
  scene.add(floor);
  const roll = dice(11);
  for (let i = 0; i < 30; i++) {
    const thing = new Mesh(i % 2 ? new SphereGeometry(0.8, 16, 12) : new BoxGeometry(), materials[i % materials.length]!);
    thing.position.set((roll() - 0.5) * 20, 0.8, (roll() - 0.5) * 20);
    scene.add(thing);
  }
  for (const lamp of lamps) scene.add(lamp, ...("target" in lamp ? [lamp.target] : []));
  return scene;
}
const paints = () => [new MeshStandardMaterial({ roughness: 0.4 }), new MeshLambertMaterial(), new MeshPhysicalMaterial({ clearcoat: 1, metalness: 0.5 })];
/** The same with a shader that says that it wants to know every lamp by its number. Then nothing is looked up in tables. */
const knowing = (materials: Material[]) => {
  for (const material of materials) material.onBeforeCompile = (parts) => void (parts.fragmentShader = `// pointLights\n${parts.fragmentShader}`);
  return materials;
};

/** What a scene looks like, as plain amounts of light. */
function look(renderer: WebGLRenderer, scene: Scene, camera: Camera, size = 64): Float32Array {
  const target = new WebGLRenderTarget(size, size, { type: FloatType });
  renderer.setRenderTarget(target);
  renderer.render(scene, camera);
  const all = new Float32Array(size * size * 4);
  renderer.readRenderTargetPixels(target, 0, 0, size, size, all);
  renderer.setRenderTarget(null);
  target.dispose();
  return all;
}
/** Throws if two pictures differ by more than a card's rounding, and also if they are dark, because then they would say nothing. */
function alike(a: Float32Array, b: Float32Array, what: string): void {
  let worst = 0;
  let where = 0;
  let sum = 0;
  for (let i = 0; i < a.length; i++) {
    const off = Math.abs(a[i]! - b[i]!) / (0.05 + Math.abs(b[i]!));
    if (!(off <= worst)) [worst, where] = [off, i];
    if (i % 4 !== 3) sum += b[i]!;
  }
  const at = `at ${(where >> 2) % 64}, ${where >> 8}: ${a[where]} and ${b[where]}`;
  if (!(worst < 0.02)) throw new Error(`${what}: the pictures differ by ${(worst * 100).toFixed(1)} % ${at}`);
  if (!(sum / a.length > 0.02)) throw new Error(`${what}: it is dark (${sum / a.length}).`);
}
const cameras = () => {
  const wide = new PerspectiveCamera(60, 1.7, 0.1, 100);
  wide.position.set(0, 5, 14);
  wide.lookAt(0, 0, 0);
  const amid = new PerspectiveCamera(90, 1, 0.05, 60);
  amid.position.set(1, 1.2, 2);
  amid.lookAt(6, 0.5, -8);
  const flat = new OrthographicCamera(-12, 12, 12, -12, 0.1, 60);
  flat.position.set(5, 20, 5);
  flat.lookAt(0, 0, 0);
  const part = new PerspectiveCamera(60, 1.7, 0.1, 100);
  part.copy(wide);
  part.setViewOffset(100, 100, 40, 30, 50, 50);
  return { "from outside": wide, "from among them": amid, "from above, with nothing smaller in the distance": flat, "a part of a picture": part };
};

export default {
  "lamps in tables shine exactly as if the shader knew each of them": ({ canvas }) => {
    const renderer = new WebGLRenderer({ canvas });
    const lamps = scatter(48);
    const [quick, slow] = [room(lamps, paints()), room(lamps, knowing(paints()))];
    for (const [what, camera] of Object.entries(cameras())) {
      quick.add(...lamps, ...lamps.flatMap((l) => ("target" in l ? [l.target] : [])));
      const seen = look(renderer, quick, camera);
      slow.add(...lamps, ...lamps.flatMap((l) => ("target" in l ? [l.target] : [])));
      alike(seen, look(renderer, slow, camera), what);
    }
  },

  "a thousand lamps come to the sum of all of them": ({ canvas }) => {
    const renderer = new WebGLRenderer({ canvas });
    const lamps = scatter(1000, 9);
    const scene = room(lamps, paints());
    const camera = cameras()["from outside"];
    const all = look(renderer, scene, camera);
    const sum = new Float32Array(all.length);
    for (let i = 0; i < lamps.length; i += 50) {
      lamps.forEach((lamp, k) => void (lamp.visible = k >= i && k < i + 50));
      look(renderer, scene, camera).forEach((n, k) => void (sum[k]! += n));
    }
    for (let i = 3; i < sum.length; i += 4) sum[i] = all[i]!;
    alike(all, sum, "The thousand");
  },

  "one more lamp needs no other shader": ({ canvas }) => {
    const renderer = new WebGLRenderer({ canvas });
    renderer.outputColorSpace = LinearSRGBColorSpace;
    const [first, ...others] = scatter(60);
    const scene = room([first!], paints());
    const camera = cameras()["from outside"];
    renderer.render(scene, camera);
    const before = renderer.info.programs.length;
    const gl = renderer.getContext();
    const { createProgram } = gl;
    let built = 0;
    gl.createProgram = () => {
      built++;
      return createProgram.call(gl);
    };
    for (const lamp of others) {
      scene.add(lamp);
      renderer.render(scene, camera);
    }
    near([renderer.info.programs.length, built], [before, 0], 0, "Shaders in use, and built for the new lamps");
  },
} satisfies Checks;

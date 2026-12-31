/** What the scenes with borrowed add-ons have in common: a few shapes in plain light, a sky, and a way to lay something over the picture. */
import type * as Azula from "../../index.ts";
import type { Play, Stage } from "./addons.ts";

// biome-ignore lint/suspicious/noExplicitAny: nobody here knows what is in an add-on
export type Any = any;

/** A few shapes on a floor in plain light, as a stage for whatever is laid over the picture. */
export function table({ T, scene }: Stage, floor = true): Azula.Mesh[] {
  scene.background = new T.Color(0x223344);
  scene.add(new T.HemisphereLight(0xaaccff, 0x554433, 1.5));
  const sun = new T.DirectionalLight(0xffeedd, 3);
  sun.position.set(4, 7, 5);
  scene.add(sun);
  const paint = (color: number, roughness = 0.5, metalness = 0) => new T.MeshStandardMaterial({ color, roughness, metalness });
  const shapes = [
    new T.BoxGeometry(1.6, 1.6, 1.6),
    new T.SphereGeometry(1, 32, 20),
    new T.TorusKnotGeometry(0.7, 0.25, 90, 14),
    new T.ConeGeometry(0.9, 2, 28),
  ];
  const all = shapes.map((shape, i) => {
    const mesh = new T.Mesh(shape, paint([0xdd5533, 0x33aadd, 0xffcc44, 0x66cc55][i]!, 0.25 + i * 0.2, i === 2 ? 1 : 0));
    mesh.position.set(i * 2.7 - 4, 1, i % 2 ? -1 : 0.6);
    mesh.rotation.set(0.3 * i, 0.5 + i, 0);
    scene.add(mesh);
    return mesh;
  });
  const lamp = new T.Mesh(new T.SphereGeometry(0.4, 20, 12), new T.MeshStandardMaterial({ color: 0x000000, emissive: 0xffaa55, emissiveIntensity: 6 }));
  lamp.position.set(0.2, 3.2, -1);
  scene.add(lamp);
  if (!floor) return all;
  const ground = new T.Mesh(new T.PlaneGeometry(40, 40), paint(0x888899, 0.9));
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.2;
  scene.add(ground);
  return all;
}

/** The table with something laid over the picture. `more` gets the add-on and everything it may want to know. */
export const over =
  (path: string, more: (addon: Any, stage: Stage, things: Azula.Mesh[]) => Any | Any[], last = true): Play =>
  async (stage) => {
    const { T, renderer, scene, camera, get } = stage;
    const things = table(stage);
    const { EffectComposer } = await get("postprocessing/EffectComposer.js");
    const { RenderPass } = await get("postprocessing/RenderPass.js");
    const { OutputPass } = await get("postprocessing/OutputPass.js");
    renderer.toneMapping = T.ACESFilmicToneMapping;
    const composer = new EffectComposer(renderer);
    composer.addPass(new RenderPass(scene, camera));
    for (const pass of [await more(await get(path), stage, things)].flat()) composer.addPass(pass);
    if (last) composer.addPass(new OutputPass());
    return () => composer.render(1 / 60);
  };

export const size = ({ T }: Stage) => new T.Vector2(640, 360);

/** Shapes of an add-on, side by side in plain light. */
export const shapes =
  (make: (stage: Stage) => Promise<Azula.BufferGeometry[]>, scale = 1): Play =>
  async (stage) => {
    const { T, scene } = stage;
    table(stage, false).forEach((mesh) => mesh.removeFromParent());
    const all = await make(stage);
    all.forEach((shape, i) => {
      const mesh = new T.Mesh(shape, new T.MeshStandardMaterial({ color: new T.Color().setHSL(i / all.length, 0.6, 0.5), roughness: 0.4, side: T.DoubleSide }));
      mesh.position.set((i - (all.length - 1) / 2) * 3, 0.6, 0);
      mesh.rotation.set(0.4, 0.5, 0);
      mesh.scale.setScalar(scale);
      scene.add(mesh);
    });
  };

/** A sky to be mirrored, painted by hand. */
export function sky({ T }: Stage): Azula.Texture {
  const [w, h] = [256, 128];
  const data = new Uint8Array(w * h * 4).fill(255);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) data.set([60 + (y / h) * 120, 90 + (y / h) * 130 + 20 * Math.sin((x / w) * 25), 120 + (y / h) * 135], (y * w + x) * 4);
  const map = new T.DataTexture(data, w, h);
  Object.assign(map, {
    mapping: T.EquirectangularReflectionMapping,
    colorSpace: T.SRGBColorSpace,
    magFilter: T.LinearFilter,
    minFilter: T.LinearFilter,
    needsUpdate: true,
  });
  return map;
}

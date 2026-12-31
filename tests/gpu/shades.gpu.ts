import {
  BoxGeometry,
  DoubleSide,
  FloatType,
  InstancedMesh,
  Mesh,
  MeshDepthMaterial,
  MeshLambertMaterial,
  PerspectiveCamera,
  PointLight,
  Raycaster,
  Scene,
  SphereGeometry,
  TorusGeometry,
  Vector3,
  WebGLRenderer,
  WebGLRenderTarget,
  type Camera,
} from "../../index.ts";
import { dice } from "./alike.ts";
import type { Checks } from "./frame.ts";

const SIZE = 128;

/** What a scene looks like, as plain amounts of light. */
function look(renderer: WebGLRenderer, scene: Scene, camera: Camera): Float32Array {
  const target = new WebGLRenderTarget(SIZE, SIZE, { type: FloatType });
  renderer.setRenderTarget(target);
  renderer.render(scene, camera);
  const all = new Float32Array(SIZE * SIZE * 4);
  renderer.readRenderTargetPixels(target, 0, 0, SIZE, SIZE, all);
  renderer.setRenderTarget(null);
  target.dispose();
  return all;
}

/** A closed room with things floating in it on all sides of the middle. */
function chamber(seed: number, many = 45): { scene: Scene; things: Mesh[]; walls: Mesh } {
  const scene = new Scene();
  const roll = dice(seed);
  const paint = new MeshLambertMaterial({ color: 0xffffff });
  const walls = new Mesh(new BoxGeometry(16, 12, 14), new MeshLambertMaterial({ side: DoubleSide }));
  walls.receiveShadow = true;
  scene.add(walls);
  const shapes = [new BoxGeometry(), new SphereGeometry(0.6, 24, 16), new TorusGeometry(0.6, 0.2, 12, 24)];
  const things: Mesh[] = [];
  for (let i = 0; i < many; i++) {
    const thing = new Mesh(shapes[i % 3]!, paint);
    do thing.position.set((roll() - 0.5) * 13, (roll() - 0.5) * 9, (roll() - 0.5) * 11);
    while (thing.position.length() < 2.4);
    thing.rotation.set(roll() * 6, roll() * 6, roll() * 6);
    thing.castShadow = thing.receiveShadow = true;
    things.push(thing);
    scene.add(thing);
  }
  return { scene, things, walls };
}
/** Lamps in the room, each of which throws shadows. `far` is how far they shine. */
function lights(scene: Scene, many: number, seed: number, far = 12): PointLight[] {
  const roll = dice(seed);
  return Array.from({ length: many }, () => {
    const lamp = new PointLight(0xffffff, 6 + roll() * 6, far);
    lamp.color.setRGB(roll(), roll(), roll());
    lamp.position.set((roll() - 0.5) * 12, (roll() - 0.5) * 8, (roll() - 0.5) * 10);
    lamp.castShadow = true;
    lamp.shadow.camera.near = 0.1;
    // So its tiles have the same size, whoever else wants some.
    lamp.shadow.mapSize.set(128, 128);
    scene.add(lamp);
    return lamp;
  });
}
/** Throws unless two pictures are as good as the same. Along edges a few points may differ. */
function same(a: Float32Array, b: Float32Array, what: string, tolerance = 0.03): void {
  let wrong = 0;
  let light = 0;
  for (let i = 0; i < a.length; i++) {
    if (i % 4 === 3) continue;
    light += b[i]!;
    if (Math.abs(a[i]! - b[i]!) > 0.01 + tolerance * Math.abs(b[i]!)) wrong++;
  }
  const part = wrong / (SIZE * SIZE * 3);
  if (part > 0.004) throw new Error(`${what}: ${(part * 100).toFixed(2)} % of the picture are not the same.`);
  if (light < SIZE * SIZE * 0.05) throw new Error(`${what}: it is dark.`);
}
/** Someone who stands somewhere in the room and looks in each of the six directions in turn. */
function* around(x: number, y: number, z: number): Generator<[string, PerspectiveCamera]> {
  const camera = new PerspectiveCamera(90, 1, 0.05, 60);
  camera.position.set(x, y, z);
  for (const [what, dx, dy, dz] of [
    ["right", 1, 0, 0],
    ["left", -1, 0, 0],
    ["up", 0, 1, 0.001],
    ["down", 0, -1, 0.001],
    ["back", 0, 0, 1],
    ["ahead", 0, 0, -1],
  ] as const) {
    camera.lookAt(x + dx, y + dy, z + dz);
    yield [what, camera];
  }
}

export default {
  "a lamp throws its shadows where a ray from it is stopped, in all directions": ({ canvas }) => {
    const renderer = new WebGLRenderer({ canvas });
    const { scene, things, walls } = chamber(3);
    const lamp = new PointLight(0xffffff, 60, 30);
    lamp.position.set(0.3, -0.2, 0.1);
    lamp.castShadow = true;
    lamp.shadow.camera.near = 0.1;
    scene.add(lamp);
    const ray = new Raycaster();
    const eye = new Raycaster();
    const way = new Vector3();
    let shaded = 0;
    for (const [what, camera] of around(-1, 1.5, 2)) {
      const seen = look(renderer, scene, camera);
      camera.updateMatrixWorld();
      let wrong = 0;
      let asked = 0;
      for (let y = 4; y < SIZE; y += 5)
        for (let x = 4; x < SIZE; x += 5) {
          const to = (dx: number, dy: number) => ({ x: ((x + 0.5 + dx) / SIZE) * 2 - 1, y: ((y + 0.5 + dy) / SIZE) * 2 - 1 });
          // Only where all around agrees, because an edge may fall on either side.
          const stopped = [
            [0, 0],
            [-1.5, 0],
            [1.5, 0],
            [0, -1.5],
            [0, 1.5],
          ].map(([dx, dy]) => {
            eye.setFromCamera(to(dx!, dy!) as never, camera);
            const hit = eye.intersectObjects([walls, ...things], false)[0]!;
            if (hit.object !== walls) return null;
            way.copy(hit.point).sub(lamp.position);
            ray.set(lamp.position, way.clone().normalize());
            ray.far = way.length() - 0.01;
            return ray.intersectObjects(things, false).length > 0;
          });
          if (stopped.some((s) => s === null || s !== stopped[0])) continue;
          asked++;
          if (stopped[0]) shaded++;
          const light = seen[(y * SIZE + x) * 4]!;
          if (light > 0.005 === stopped[0]) wrong++;
        }
      if (wrong > asked * 0.02) throw new Error(`Looking ${what}, ${wrong} of ${asked} points are wrong.`);
      if (asked < 200) throw new Error(`Looking ${what}, only ${asked} points say anything.`);
    }
    if (shaded < 150) throw new Error(`Only ${shaded} points lie in a shadow.`);
  },

  "the shadows of many lamps are those that each of them throws alone": ({ canvas }) => {
    const renderer = new WebGLRenderer({ canvas });
    const { scene } = chamber(8);
    const lamps = lights(scene, 24, 4);
    const [, camera] = [...around(-3, 1.5, 4)][3]!;
    for (const what of ["where they are", "after all have moved"]) {
      const all = look(renderer, scene, camera);
      const sum = new Float32Array(all.length);
      for (const lamp of lamps) {
        for (const other of lamps) other.visible = other === lamp;
        look(renderer, scene, camera).forEach((n, i) => void (sum[i]! += n));
      }
      for (const lamp of lamps) lamp.visible = true;
      same(all, sum, what);
      for (const lamp of lamps) lamp.position.multiplyScalar(-0.8);
    }
  },

  "whatever is drawn in another way throws the same shadow": ({ canvas }) => {
    const renderer = new WebGLRenderer({ canvas });
    const { scene, things } = chamber(5);
    lights(scene, 6, 9);
    const views = [...around(-3, 1.5, 4)];
    const plain = views.map(([, camera]) => look(renderer, scene, camera));
    const compare = (what: string) => views.forEach(([where, camera], i) => same(look(renderer, scene, camera), plain[i]!, `${what}, looking ${where}`));
    // As copies of one thing.
    const copies = things.filter((thing) => thing.geometry === things[0]!.geometry);
    const many = new InstancedMesh(things[0]!.geometry, things[0]!.material, copies.length);
    copies.forEach((thing, i) => {
      many.setMatrixAt(i, thing.matrixWorld);
      scene.remove(thing);
    });
    many.castShadow = many.receiveShadow = true;
    scene.add(many);
    compare("Copies");
    // With a shader for its shadow that somebody has written, and with one that has to be told of everything by itself.
    for (const thing of things) thing.customDepthMaterial = new MeshDepthMaterial();
    compare("Shaders of one's own");
    // As one shape that has grown out of another.
    const ball = things[1]!.geometry;
    const small = ball.clone();
    const position = small.attributes.position!;
    small.morphAttributes.position = [position.clone()];
    small.morphTargetsRelative = false;
    for (let i = 0; i < position.count; i++) position.setXYZ(i, 0, 0, 0);
    for (const thing of things)
      if (thing.geometry === ball) {
        thing.geometry = small;
        thing.updateMorphTargets();
        thing.morphTargetInfluences![0] = 1;
      }
    small.boundingSphere = ball.boundingSphere;
    compare("Another shape");
  },

  "a card that knows fewer tricks draws the same shadows": ({ canvas }) => {
    const pictures = [[], ["WEBGL_clip_cull_distance"], ["WEBGL_multi_draw"], ["WEBGL_clip_cull_distance", "WEBGL_multi_draw"]].map((missing) => {
      const own = missing.length ? document.createElement("canvas") : canvas;
      const gl = own.getContext("webgl2")!;
      const ask = gl.getExtension.bind(gl);
      gl.getExtension = ((name: string) => (missing.includes(name) ? null : ask(name))) as typeof gl.getExtension;
      const renderer = new WebGLRenderer({ canvas: own });
      const { scene } = chamber(5);
      lights(scene, 6, 9);
      const [, camera] = [...around(-3, 1.5, 4)][0]!;
      const seen = look(renderer, scene, camera);
      if (missing.length) ask("WEBGL_lose_context")?.loseContext();
      return { missing, seen };
    });
    for (const { missing, seen } of pictures) same(seen, pictures[0]!.seen, `Without ${missing.join(" and ")}`);
  },

  "only lamps around which something has changed look again": ({ canvas }) => {
    const renderer = new WebGLRenderer({ canvas });
    const { scene, things } = chamber(5);
    const lamps = lights(scene, 12, 9, 3);
    const [, camera] = [...around(-3, 1.5, 4)][1]!;
    camera.position.set(7.5, 0, 0);
    camera.lookAt(0, 0, 0);
    const drawn = () => {
      look(renderer, scene, camera);
      return renderer.info.render.things;
    };
    const first = drawn();
    const still = drawn();
    if (!(still < first)) throw new Error(`${first} things were drawn at first, and ${still} when nothing had moved.`);
    // The one that is nearest to a lamp.
    const near = [...things].sort((a, b) => a.position.distanceTo(lamps[0]!.position) - b.position.distanceTo(lamps[0]!.position))[0]!;
    near.position.y += 0.1;
    const moved = drawn();
    if (!(moved > still && moved < first)) throw new Error(`${moved} things were drawn after one had moved, ${still} without, ${first} at first.`);
    if (drawn() !== still) throw new Error("It was drawn once more, after nothing had moved.");
    // What is far from every lamp changes nothing.
    const away = new Mesh(new BoxGeometry(), new MeshLambertMaterial());
    away.position.set(200, 0, 0);
    away.castShadow = true;
    scene.add(away);
    if (drawn() !== still) throw new Error("Something far away was drawn into the shadows.");
    away.position.x = 220;
    if (drawn() !== still) throw new Error("Something far away has moved, and shadows were drawn again.");
    lamps[0]!.position.x += 0.1;
    if (!(drawn() > still)) throw new Error("A lamp has moved, and its shadows have not.");
    things[0]!.parent!.remove(near);
    if (!(drawn() > still - 1)) throw new Error("Something is gone, and its shadow is not.");
  },

  "hundreds of lamps have room for their shadows": ({ canvas }) => {
    const renderer = new WebGLRenderer({ canvas });
    const { scene } = chamber(5);
    const lamps = lights(scene, 700, 9, 5);
    const [, camera] = [...around(-3, 1.5, 4)][0]!;
    const all = look(renderer, scene, camera);
    const sum = new Float32Array(all.length);
    for (let group = 0; group < 7; group++) {
      lamps.forEach((lamp, i) => void (lamp.visible = i % 7 === group));
      look(renderer, scene, camera).forEach((n, i) => void (sum[i]! += n));
    }
    // All together they have less room, so their shadows are a little softer.
    same(all, sum, "All of them at once", 0.08);
    renderer.shadowMap.enabled = false;
    for (const lamp of lamps) lamp.visible = true;
    const without = look(renderer, scene, camera);
    const [dark, bright] = [all, without].map((picture) => picture.reduce((total, n, i) => total + (i % 4 === 3 ? 0 : n), 0));
    if (!(dark! < bright! * 0.98)) throw new Error(`With shadows there is ${dark} of light in all, and ${bright} without.`);
  },
} satisfies Checks;

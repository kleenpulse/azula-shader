/** Suns whose shadow follows whoever looks, against rays that go from every point of the picture to the sun. */
import * as Azula from "../../index.ts";
import { dice } from "./alike.ts";
import { near, pixel, type Checks } from "./frame.ts";

const SIZE = 192;
const white = new Azula.MeshBasicMaterial({ color: 0xffffff });

interface World {
  scene: Azula.Scene;
  camera: Azula.PerspectiveCamera;
  sun: Azula.DirectionalLight;
  things: Azula.Mesh[];
}
/** Posts and blocks on wide ground, from right in front of the camera to far away. Nothing is lit but by the sun. */
function world(cascades: number, distance: number): World {
  const scene = new Azula.Scene();
  const camera = new Azula.PerspectiveCamera(50, 1, 0.1, 1000);
  camera.position.set(0, 3, 0);
  camera.lookAt(0, 0.5, -12);
  const roll = dice(11);
  const material = new Azula.MeshLambertMaterial();
  // In pieces, because a card that draws in software loses the last digits across a triangle that is two kilometres long.
  const ground = new Azula.Mesh(new Azula.PlaneGeometry(2000, 2000, 20, 20), material);
  ground.rotation.x = -Math.PI / 2;
  const things: Azula.Mesh[] = [ground];
  const shapes = [new Azula.BoxGeometry(1, 1, 1), new Azula.CylinderGeometry(0.5, 0.5, 1, 12)];
  for (let i = 0; i < 260; i++) {
    const far = 3 + (i / 260) ** 2 * 130;
    const thing = new Azula.Mesh(shapes[i % 2]!, material);
    const size = 0.3 + far * 0.03;
    thing.scale.set(size * (0.3 + roll()), size * (0.5 + roll() * 2), size * (0.3 + roll()));
    thing.position.set((roll() - 0.5) * far * 1.1, thing.scale.y / 2, -far);
    thing.rotation.y = roll() * 6;
    things.push(thing);
  }
  for (const thing of things) thing.castShadow = thing.receiveShadow = true;
  const sun = new Azula.DirectionalLight(0xffffff, Math.PI);
  sun.position.set(-5, 6, 2);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  Object.assign(sun.shadow, { cascades, distance });
  scene.add(sun, ...things);
  return { scene, camera, sun, things };
}

/** Compares each point of the picture with a ray: how many of a thousand are wrong, and that are not at the edge of a shadow or of a thing. */
function wrong({ scene, camera, sun, things }: World, picture: Uint8Array, distance: number): { wrong: number; dark: number } {
  const rays = new Azula.Raycaster();
  const towards = sun.position.clone().normalize();
  const at = new Azula.Vector2();
  /** 1 in the light, 0 in a shadow, and -1 where the sun does not get to anyway or nothing is said. */
  const truth = new Int8Array(SIZE * SIZE).fill(-1);
  scene.updateMatrixWorld();
  for (let y = 0; y < SIZE; y++)
    for (let x = 0; x < SIZE; x++) {
      rays.setFromCamera(at.set(((x + 0.5) / SIZE) * 2 - 1, ((y + 0.5) / SIZE) * 2 - 1), camera);
      const [hit] = rays.intersectObjects(things, false);
      if (!hit || hit.point.distanceTo(camera.position) > distance * 0.8) continue;
      const normal = hit.face!.normal.clone().transformDirection(hit.object.matrixWorld);
      if (normal.dot(towards) < 0.05) continue;
      rays.set(hit.point.addScaledVector(normal, 1e-4), towards);
      truth[y * SIZE + x] = rays.intersectObjects(things, false).length ? 0 : 1;
    }
  let [bad, all, dark] = [0, 0, 0];
  for (let y = 1; y < SIZE - 1; y++)
    for (let x = 1; x < SIZE - 1; x++) {
      const said = truth[y * SIZE + x]!;
      const around = [-1, 0, 1].flatMap((v) => [-1, 0, 1].map((h) => truth[(y + v) * SIZE + x + h]));
      if (said < 0 || around.some((other) => other !== said)) continue;
      all++;
      if (said === 0) dark++;
      if (picture[(y * SIZE + x) * 4]! > 8 !== (said === 1)) bad++;
    }
  return { wrong: (bad / all) * 1000, dark: dark / all };
}

function look(renderer: Azula.WebGLRenderer, { scene, camera }: World): Uint8Array {
  const target = new Azula.WebGLRenderTarget(SIZE, SIZE);
  const all = new Uint8Array(SIZE * SIZE * 4);
  renderer.setRenderTarget(target);
  renderer.render(scene, camera);
  renderer.readRenderTargetPixels(target, 0, 0, SIZE, SIZE, all);
  renderer.setRenderTarget(null);
  target.dispose();
  return all;
}

const checks: Checks = {};
for (const [cascades, distance, limit] of [
  [4, 120, 4],
  [3, 60, 4],
  [2, 40, 4],
  [1, 20, 6],
] as const)
  checks[`with ${cascades} of its maps a sun gets everywhere where a ray gets, up to ${distance} measures away`] = ({ canvas }) => {
    const renderer = new Azula.WebGLRenderer({ canvas, antialias: false });
    renderer.shadowMap.type = Azula.BasicShadowMap;
    const all = world(cascades, distance);
    const { wrong: bad, dark } = wrong(all, look(renderer, all), distance);
    if (dark < 0.05) throw new Error(`Only ${(dark * 100).toFixed(1)} % of it lie in a shadow, which proves nothing.`);
    if (bad > limit) throw new Error(`${bad.toFixed(1)} of a thousand points are lit where they should be dark, or the other way round.`);
  };

checks["what the sun shines on has no stripes, however steep it is and however near one goes"] = ({ canvas, gl }) => {
  const renderer = new Azula.WebGLRenderer({ canvas, antialias: false });
  const roll = dice(5);
  const scene = new Azula.Scene();
  const wall = new Azula.Mesh(new Azula.PlaneGeometry(400, 400), new Azula.MeshLambertMaterial({ side: Azula.DoubleSide }));
  const sun = new Azula.DirectionalLight(0xffffff, 40);
  sun.castShadow = wall.castShadow = wall.receiveShadow = true;
  sun.shadow.cascades = 4;
  scene.add(wall, sun);
  const camera = new Azula.PerspectiveCamera(60, 1, 0.05, 500);
  for (let i = 0; i < 200; i++) {
    // The points of a map need not be square either.
    if (i === 100) sun.shadow.mapSize.set(1024, 256);
    if (i === 150) sun.shadow.mapSize.set(256, 1024);
    wall.rotation.set(roll() * 6, roll() * 6, 0);
    wall.updateMatrixWorld();
    const out = new Azula.Vector3(0, 0, 1).transformDirection(wall.matrixWorld);
    // The light grazes it, up to 86 degrees from straight on.
    const along = new Azula.Vector3(roll() - 0.5, roll() - 0.5, 0).normalize().transformDirection(wall.matrixWorld);
    const steep = roll() * 1.5;
    sun.position.set(0, 0, 0).addScaledVector(out, Math.cos(steep)).addScaledVector(along, Math.sin(steep));
    camera.position
      .set(0, 0, 0)
      .addScaledVector(out, 0.2 + roll() ** 3 * 40)
      .addScaledVector(along, roll() * 30);
    camera.lookAt(along.multiplyScalar(roll() * 60));
    renderer.render(scene, camera);
    const all = new Uint8Array(64 * 64 * 4);
    gl.readPixels(0, 0, 64, 64, gl.RGBA, gl.UNSIGNED_BYTE, all);
    let [dark, lit] = [0, 0];
    for (let k = 0; k < all.length; k += 4) {
      if (all[k + 3] === 0 || all[k + 1]! === 0) continue;
      lit++;
      if (all[k]! < 250) dark++;
    }
    // At 40 times the light of a sunny day even a grazed wall is white.
    if (dark > 0)
      throw new Error(
        `From ${camera.position.length().toFixed(1)} away and at ${((steep * 180) / Math.PI).toFixed(0)}°, ${dark} of ${lit} points are not white.`,
      );
  }
};

checks["the maps are not drawn again while nothing moves, not even when somebody walks on by a few steps"] = ({ canvas }) => {
  const renderer = new Azula.WebGLRenderer({ canvas, antialias: false });
  const all = world(4, 120);
  const calls = (): number => {
    renderer.render(all.scene, all.camera);
    return renderer.info.render.calls;
  };
  const [first, second] = [calls(), calls()];
  // What is seen takes the same number of orders each time, and the rest of the first picture were the maps.
  if (second >= first) throw new Error(`${second} orders for the second picture, and ${first} for the first.`);
  let more = 0;
  for (let i = 0; i < 40; i++) {
    all.camera.position.z -= 0.02;
    more += calls() - second;
  }
  // Without that it would be 40 pictures of 4 maps.
  if (more > (first - second) * 6) throw new Error(`${more} orders for maps while somebody walked 80 centimetres.`);
  all.things[3]!.position.x += 0.5;
  if (calls() === second) throw new Error("Something has moved, and its shadow has not.");
};

checks["beside a sun that has only its box, and on ground that shows nothing but shadows, each keeps to its own maps"] = ({ canvas, gl }) => {
  const renderer = new Azula.WebGLRenderer({ canvas, antialias: false, alpha: true });
  const scene = new Azula.Scene();
  const camera = new Azula.OrthographicCamera(-4, 4, 4, -4, 0.1, 50);
  camera.position.z = 10;
  const block = new Azula.Mesh(new Azula.BoxGeometry(1, 1, 1), white.clone());
  Object.assign(block.material, { colorWrite: false, depthWrite: false });
  block.position.z = 2;
  block.castShadow = true;
  const floor = new Azula.Mesh(new Azula.PlaneGeometry(8, 8), new Azula.ShadowMaterial({ opacity: 1 }));
  floor.receiveShadow = true;
  scene.add(block, floor);
  // The shadow of one falls to the right, and that of the other to the left.
  for (const [x, cascades] of [
    [-2, 2],
    [2, 0],
  ] as const) {
    const sun = new Azula.DirectionalLight(0xffffff, 1);
    sun.position.set(x, 0, 2);
    sun.castShadow = true;
    sun.shadow.cascades = cascades;
    sun.shadow.camera.near = -10;
    sun.shadow.camera.updateProjectionMatrix();
    scene.add(sun);
  }
  renderer.render(scene, camera);
  const dark = (x: number): number => pixel(gl, 32 + x * 8, 32)[3]!;
  near([dark(2), dark(-2), dark(0), dark(3)], [255, 255, 0, 0], 2, "Right, left, between them and outside");
};

export default checks;

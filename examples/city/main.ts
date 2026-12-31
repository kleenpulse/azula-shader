/**
 * Two hundred cars drive through a city at night, and each of them is a point lamp that throws shadows to all sides. Where a renderer
 * gives every lamp a place in its shader and six pictures for its shadow, a dozen are many. Here nobody has to choose which ones matter.
 */
import {
  ACESFilmicToneMapping,
  BoxGeometry,
  Color,
  Fog,
  HemisphereLight,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PerspectiveCamera,
  PlaneGeometry,
  PointLight,
  Scene,
  SphereGeometry,
  WebGLRenderer,
} from "../../index.ts";

const HOUSES = 40;
const CARS = 200;
/** From one house to the next, and how much wider the gap is where there is a street, which is after every second one. */
const [STEP, STREET] = [2.1, 1.2];
const place = (i: number) => (i - HOUSES / 2) * STEP + (Math.floor(i / 2) - HOUSES / 4) * STREET;
const EDGE = place(HOUSES);

/** The same numbers on every visit. */
let seed = 7;
const chance = () => ((seed = (Math.imul(seed, 1103515245) + 12345) >>> 0) >>> 8) / 0x1000000;

const renderer = new WebGLRenderer({ antialias: true });
renderer.toneMapping = ACESFilmicToneMapping;
document.body.append(renderer.domElement);

const scene = new Scene();
scene.background = new Color(0x05070d);
scene.fog = new Fog(0x05070d, 50, 120);
scene.add(new HemisphereLight(0x7f98ff, 0x181c2c, 0.6));
const camera = new PerspectiveCamera(34, 1, 1, 200);

const ground = new Mesh(new PlaneGeometry(400, 400).rotateX(-Math.PI / 2), new MeshStandardMaterial({ color: 0x5b6270, roughness: 0.45 }));
ground.receiveShadow = true;
scene.add(ground);

const house = new BoxGeometry(1.7, 1, 1.7).translate(0, 0.5, 0);
const walls = [0xb9bfcc, 0xa89f97, 0x8f9bb0, 0xc7b8a6].map((color) => new MeshStandardMaterial({ color, roughness: 0.8 }));
for (let i = 0; i < HOUSES * HOUSES; i++) {
  const [x, z] = [place(i % HOUSES), place(Math.floor(i / HOUSES))];
  const mesh = new Mesh(house, walls[i % walls.length]);
  mesh.position.set(x, 0, z);
  // Tall in the middle of the town, low at its edge.
  mesh.scale.y = 1 + chance() ** 2 * (2 + 7 * Math.exp(-(x * x + z * z) / 500));
  mesh.castShadow = mesh.receiveShadow = true;
  scene.add(mesh);
}

const bulb = new SphereGeometry(0.13, 12, 8);
const cars = Array.from({ length: CARS }, () => {
  const color = new Color().setHSL(chance() < 0.55 ? 0.09 : 0.5 + chance() * 0.45, 0.9, 0.6);
  const lamp = new PointLight(color, 40, 12);
  lamp.castShadow = true;
  lamp.add(new Mesh(bulb, new MeshBasicMaterial({ color: color.clone().multiplyScalar(4) })));
  scene.add(lamp);
  const street = place(2 * Math.floor(chance() * (HOUSES / 2))) - (STEP + STREET) / 2;
  return { lamp, street, across: chance() < 0.5, start: chance() * 2 * EDGE, speed: (3 + chance() * 5) * (chance() < 0.5 ? 1 : -1) };
});

const fit = () => {
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.setSize(innerWidth, innerHeight);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
};
addEventListener("resize", fit);
fit();

renderer.setAnimationLoop((time) => {
  const now = time / 1000;
  for (const { lamp, street, across, start, speed } of cars) {
    const length = 2 * EDGE;
    const along = ((((start + now * speed) % length) + length) % length) - EDGE;
    // Everybody keeps to one side of the street.
    const lane = street + Math.sign(speed) * 0.35;
    lamp.position.set(across ? along : lane, 0.6, across ? lane : along);
  }
  camera.position.set(Math.sin(now * 0.05 + 0.6) * 38, 35, Math.cos(now * 0.05 + 0.6) * 38);
  camera.lookAt(0, 0, 0);
  renderer.render(scene, camera);
});

const count = document.querySelector("#count")!;
setInterval(
  () => (count.textContent = `${CARS} lamps with shadows, ${(HOUSES ** 2).toLocaleString("en")} houses, ${renderer.info.render.calls} draw calls`),
  500,
);

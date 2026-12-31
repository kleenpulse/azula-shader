/**
 * Ten thousand cells, each a mesh with a material of its own. For every picture all of them move and take on another colour. That would
 * be ten thousand draw calls, and twice as many with shadows. Here it is one, and one more for the shadows, though nothing in these lines
 * asks for it. The mouse makes waves.
 */
import {
  ACESFilmicToneMapping,
  Color,
  CylinderGeometry,
  DirectionalLight,
  Fog,
  HemisphereLight,
  Mesh,
  MeshStandardMaterial,
  PerspectiveCamera,
  Plane,
  Raycaster,
  Scene,
  Vector2,
  Vector3,
  WebGLRenderer,
} from "../../index.ts";

const WIDE = 100;
/** How far it is from one row to the next in a honeycomb whose cells are 1 wide. */
const ROW = Math.sqrt(3) / 2;

const renderer = new WebGLRenderer({ antialias: true });
renderer.toneMapping = ACESFilmicToneMapping;
document.body.append(renderer.domElement);

const scene = new Scene();
scene.background = new Color(0x070b1c);
scene.fog = new Fog(0x070b1c, 50, 110);
const camera = new PerspectiveCamera(32, 1, 1, 200);

const sun = new DirectionalLight(0xffe6cc, 3.4);
sun.position.set(-40, 30, 12);
sun.castShadow = true;
sun.shadow.mapSize.set(4096, 4096);
Object.assign(sun.shadow.camera, { left: -60, right: 60, top: 60, bottom: -60, near: 1, far: 130 });
scene.add(sun, new HemisphereLight(0x7f9cff, 0x101838, 1.4));

const cell = new CylinderGeometry(0.55, 0.55, 12, 6);
const cells = Array.from({ length: WIDE * WIDE }, (_, i) => {
  const [column, row] = [i % WIDE, Math.floor(i / WIDE)];
  const mesh = new Mesh(cell, new MeshStandardMaterial({ roughness: 0.55 }));
  mesh.position.set(column + (row % 2) / 2 - WIDE / 2, 0, (row - WIDE / 2) * ROW);
  mesh.castShadow = mesh.receiveShadow = true;
  scene.add(mesh);
  return mesh;
});

/** The colours of the sea in 100 steps, from its deepest place to the highest crest. */
const DEPTHS = [0x0a1a5c, 0x1348c8, 0x2f9bff, 0xffd28a, 0xff9a3c].map((color) => new Color(color));
const COLORS = Array.from({ length: 100 }, (_, i) => new Color().lerpColors(DEPTHS[Math.floor(i / 25)]!, DEPTHS[Math.floor(i / 25) + 1]!, (i % 25) / 25));
const color = (y: number) => COLORS[Math.floor(Math.min(Math.max((y + 2.4) * 14.7, 0), 99))]!;

/** Where something has fallen in, and when. Each makes a ring that grows and fades. */
let drops: { x: number; z: number; since: number; wide: number; high: number }[] = [];
let now = 0;
let next = 0;
const drop = (x: number, z: number) => void drops.push({ x, z, since: now, wide: 0, high: 0 });
function height(x: number, z: number): number {
  let y = Math.sin(x * 0.11 + now * 0.9) * 0.9 + Math.sin(z * 0.13 - now * 0.7 + x * 0.04) * 0.9;
  for (const { x: cx, z: cz, wide, high } of drops) {
    const off = Math.sqrt((x - cx) ** 2 + (z - cz) ** 2) - wide;
    if (off > -8 && off < 8) y += high * Math.cos(off * 0.75) * Math.exp(-off * off * 0.05);
  }
  return y;
}

const ray = new Raycaster();
const ground = new Plane(new Vector3(0, 1, 0), -6);
addEventListener("pointermove", ({ clientX, clientY, movementX, movementY }) => {
  if (Math.hypot(movementX, movementY) < 12) return;
  ray.setFromCamera(new Vector2((clientX / innerWidth) * 2 - 1, 1 - (clientY / innerHeight) * 2), camera);
  const at = ray.ray.intersectPlane(ground, new Vector3());
  if (at) drop(at.x, at.z);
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
  now = time / 1000;
  if (now > next) {
    drop(Math.sin(now * 2.3) * 24, Math.cos(now * 1.7) * 20);
    next = now + 1.3;
  }
  drops = drops.filter(({ since }) => now - since < 5).slice(-8);
  for (const ring of drops) Object.assign(ring, { wide: (now - ring.since) * 11, high: 2.6 * Math.exp((ring.since - now) * 0.75) });
  for (const { position, material } of cells) {
    const y = height(position.x, position.z);
    position.y = y;
    material.color.copy(color(y));
  }
  camera.position.set(Math.sin(now * 0.08) * 46, 34, Math.cos(now * 0.08) * 46);
  camera.lookAt(0, 3, 0);
  renderer.render(scene, camera);
});

const count = document.querySelector("#count")!;
setInterval(() => (count.textContent = `${cells.length.toLocaleString("en")} meshes and materials, ${renderer.info.render.calls} draw calls`), 500);

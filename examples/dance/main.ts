/**
 * Five hundred dancers with bones of their own, all in one draw call. A figure is made of capsules here, and each hangs on one bone. One
 * from a file works in the same way: `GLTFLoader` hands over the same kinds of things.
 */
import {
  AmbientLight,
  AnimationClip,
  AnimationMixer,
  Bone,
  CapsuleGeometry,
  Color,
  DirectionalLight,
  Euler,
  Fog,
  Mesh,
  mergeGeometries,
  MeshStandardMaterial,
  PerspectiveCamera,
  PlaneGeometry,
  Quaternion,
  QuaternionKeyframeTrack,
  Scene,
  Skeleton,
  SkinnedMesh,
  Uint16BufferAttribute,
  Float32BufferAttribute,
  VectorKeyframeTrack,
  WebGLRenderer,
} from "../../index.ts";

const DANCERS = 500;
const SECONDS = 2;

/** How a bone is turned at a moment of the dance. `a` goes round once, `s` is its sine and `step` how far this foot is off the ground. */
type Move = (a: number, s: number) => [x: number, y: number, z: number];
const up = (s: number) => Math.max(0, s);
/** The bone each one hangs on, where it begins as seen from there, how thick and how long its flesh is, and how it dances. */
const BODY: [parent: number, x: number, y: number, thick: number, long: number, move: Move][] = [
  [-1, 0, 0.92, 0.13, 0.06, (_, s) => [0, 0.3 * s, 0.1 * s]], // hips
  [0, 0, 0.16, 0.12, 0.1, (a, s) => [0.08 * Math.sin(2 * a), 0, -0.16 * s]], // belly
  [1, 0, 0.2, 0.15, 0.12, (a, s) => [0.06 * Math.sin(2 * a), -0.4 * s, 0]], // chest
  [2, 0, 0.36, 0.115, 0.06, (a, s) => [0.18 * Math.sin(2 * a), 0, 0.2 * s]], // head
  [2, 0.21, 0.13, 0.055, 0.24, (_, s) => [0, 0, 1.6 + 1.2 * s]], // arms
  [4, 0, -0.28, 0.045, 0.24, (a, s) => [0, 0, 0.6 + 0.5 * Math.cos(2 * a) - 0.3 * s]],
  [2, -0.21, 0.13, 0.055, 0.24, (_, s) => [0, 0, -1.6 + 1.2 * s]],
  [6, 0, -0.28, 0.045, 0.24, (a, s) => [0, 0, -0.6 - 0.5 * Math.cos(2 * a) - 0.3 * s]],
  [0, 0.1, -0.06, 0.075, 0.34, (_, s) => [-0.9 * up(s), 0, 0.08]], // legs
  [8, 0, -0.41, 0.06, 0.34, (_, s) => [1.3 * up(s), 0, 0]],
  [0, -0.1, -0.06, 0.075, 0.34, (_, s) => [-0.9 * up(-s), 0, -0.08]],
  [10, 0, -0.41, 0.06, 0.34, (_, s) => [1.3 * up(-s), 0, 0]],
];

const homes: [x: number, y: number][] = [];
const flesh = BODY.map(([parent, x, y, thick, long], bone) => {
  const [px, py] = homes[parent] ?? [0, 0];
  homes.push([px + x, py + y]);
  const piece = new CapsuleGeometry(thick, long, 6, 12);
  // Arms and legs hang down from where they begin. The rest stands on it.
  piece.translate(px + x, py + y + (bone > 3 ? -long / 2 : long / 2), 0);
  const points = piece.attributes.position!.count;
  piece.setAttribute("skinIndex", new Uint16BufferAttribute(Array(points).fill([bone, 0, 0, 0]).flat(), 4));
  piece.setAttribute("skinWeight", new Float32BufferAttribute(Array(points).fill([1, 0, 0, 0]).flat(), 4));
  return piece;
});
const figure = mergeGeometries(flesh)!;

const times = Array.from({ length: 17 }, (_, i) => (i / 16) * SECONDS);
const angle = (time: number) => (time / SECONDS) * Math.PI * 2;
const clip = new AnimationClip("dance", SECONDS, [
  ...BODY.map(([, , , , , move], bone) => {
    const turns = times.flatMap((time) => new Quaternion().setFromEuler(new Euler(...move(angle(time), Math.sin(angle(time))))).toArray());
    return new QuaternionKeyframeTrack(`bone${bone}.quaternion`, times, turns);
  }),
  new VectorKeyframeTrack(
    "bone0.position",
    times,
    times.flatMap((time) => [0.1 * Math.sin(angle(time)), 0.9 + 0.05 * Math.cos(2 * angle(time)), 0]),
  ),
]);

const renderer = new WebGLRenderer({ antialias: true });
document.body.append(renderer.domElement);
const scene = new Scene();
scene.background = new Color(0xf1dfd0);
scene.fog = new Fog(0xf1dfd0, 26, 70);
const camera = new PerspectiveCamera(30, 1, 0.5, 120);
const ground = new Mesh(new PlaneGeometry(300, 300).rotateX(-Math.PI / 2), new MeshStandardMaterial({ color: 0xf3dfcf, roughness: 1 }));
ground.receiveShadow = true;
const sun = new DirectionalLight(0xffe8d0, 3.4);
sun.position.set(-13, 13, 6);
sun.castShadow = true;
sun.shadow.mapSize.set(4096, 4096);
Object.assign(sun.shadow.camera, { left: -20, right: 20, top: 20, bottom: -20, near: 1, far: 50 });
scene.add(ground, sun, new AmbientLight(0xcfd8ff, 1.5));

const mixers = Array.from({ length: DANCERS }, (_, i) => {
  const bones = BODY.map(([, x, y], bone) => {
    const one = new Bone();
    one.name = `bone${bone}`;
    one.position.set(x, y, 0);
    return one;
  });
  BODY.forEach(([parent], bone) => parent >= 0 && bones[parent]!.add(bones[bone]!));
  const dancer = new SkinnedMesh(figure, new MeshStandardMaterial({ color: new Color().setHSL((i * 0.6180339) % 1, 0.8, 0.52), roughness: 0.55 }));
  dancer.add(bones[0]!);
  dancer.bind(new Skeleton(bones));
  dancer.castShadow = dancer.receiveShadow = true;
  // As the seeds stand in a sunflower, and all of them look to the middle.
  const [away, round] = [0.62 * Math.sqrt(i + 6), i * 2.399963];
  dancer.position.set(Math.cos(round) * away, 0, Math.sin(round) * away);
  dancer.rotation.y = -round - Math.PI / 2;
  scene.add(dancer);
  const mixer = new AnimationMixer(dancer);
  mixer.clipAction(clip).play();
  // The further out, the later: the dance runs through the crowd in rings.
  mixer.update(SECONDS * 4 - away * 0.16);
  return mixer;
});

const fit = () => {
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.setSize(innerWidth, innerHeight);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
};
addEventListener("resize", fit);
fit();

let last = 0;
renderer.setAnimationLoop((time) => {
  const now = time / 1000;
  for (const mixer of mixers) mixer.update(now - last);
  last = now;
  camera.position.set(Math.sin(now * 0.1) * 23, 11, Math.cos(now * 0.1) * 23);
  camera.lookAt(0, 0.2, 0);
  renderer.render(scene, camera);
});

const count = document.querySelector("#count")!;
setInterval(
  () => (count.textContent = `${DANCERS} figures, ${(DANCERS * BODY.length).toLocaleString("en")} bones, ${renderer.info.render.calls} draw calls`),
  500,
);

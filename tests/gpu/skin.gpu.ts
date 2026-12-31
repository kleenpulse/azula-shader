import {
  Bone,
  BufferAttribute,
  Color,
  CylinderGeometry,
  DetachedBindMode,
  DirectionalLight,
  Group,
  HemisphereLight,
  Matrix3,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  MeshStandardMaterial,
  PerspectiveCamera,
  Scene,
  Skeleton,
  SkinnedMesh,
  Vector3,
  WebGLRenderer,
  type BufferGeometry,
  type Material,
} from "../../index.ts";
import { alike, dice, draw } from "./alike.ts";
import { near, type Checks } from "./frame.ts";

const JOINTS = 6;
const LONG = 3;

/** A worm that stands upright, with the numbers that say on which of its joints each point hangs. It can also grow fat, or turn into a screw. */
function worm(shapes: "none" | "ways" | "places" = "none"): BufferGeometry {
  const geometry = new CylinderGeometry(0.2, 0.35, LONG, 9, 18);
  if (shapes !== "none") {
    const others: ((p: Vector3) => Vector3)[] = [
      (p) => p.set(p.x * (2 + Math.sin(p.y * 3)), p.y, p.z * (2 + Math.sin(p.y * 3))),
      (p) => p.applyAxisAngle(new Vector3(0, 1, 0), p.y * 0.8).setX(p.x + 0.3 * Math.sin(p.y * 2)),
      (p) => p.set(p.x, p.y * 0.4, p.z),
    ];
    geometry.morphTargetsRelative = shapes === "ways";
    geometry.morphAttributes = { position: [], normal: [] };
    for (const other of others) {
      const changed = geometry.clone();
      changed.morphAttributes = {};
      const { position } = changed.attributes as Record<string, BufferAttribute>;
      const p = new Vector3();
      for (let i = 0; i < position!.count; i++) position!.setXYZ(i, ...other(p.fromBufferAttribute(position!, i)).toArray());
      changed.computeVertexNormals();
      for (const name of ["position", "normal"]) {
        const [home, there] = [geometry.attributes[name] as BufferAttribute, changed.attributes[name] as BufferAttribute];
        const numbers = there.array.map((n, i) => (shapes === "ways" ? n - home.array[i]! : n)) as Float32Array;
        geometry.morphAttributes[name]!.push(new BufferAttribute(numbers, 3));
      }
    }
  }
  const position = geometry.attributes.position!;
  const [index, weight]: [number[], number[]] = [[], []];
  for (let i = 0; i < position.count; i++) {
    const at = Math.min(Math.max((position.getY(i) / LONG + 0.5) * (JOINTS - 1), 0), JOINTS - 1.001);
    const below = Math.floor(at);
    index.push(below, below + 1, 0, 0);
    weight.push(1 - (at - below), at - below, 0, 0);
  }
  geometry.setAttribute("skinIndex", new BufferAttribute(new Uint8Array(index), 4));
  geometry.setAttribute("skinWeight", new BufferAttribute(new Float32Array(weight), 4));
  return geometry;
}
function spine(): Bone[] {
  const bones = Array.from({ length: JOINTS }, () => new Bone());
  bones.forEach((bone, i) => {
    bone.position.y = i ? LONG / (JOINTS - 1) : -LONG / 2;
    if (i) bones[i - 1]!.add(bone);
  });
  return bones;
}

/** Which way a point looks once the mesh has taken on some of its other shapes. */
function normalOf({ geometry, morphTargetInfluences: influences }: Mesh, i: number, into: Vector3): Vector3 {
  const [n, other] = [new Vector3(), new Vector3()];
  into.fromBufferAttribute(geometry.attributes.normal!, i);
  geometry.morphAttributes.normal?.forEach((shape, k) => {
    other.fromBufferAttribute(shape, i);
    if (!geometry.morphTargetsRelative) other.sub(n.fromBufferAttribute(geometry.attributes.normal!, i));
    into.addScaledVector(other, influences![k]!);
  });
  return into;
}

/** A mesh without bones or other shapes whose points stand where those of a skin are now. */
function cast(skin: SkinnedMesh | Mesh): Mesh {
  const geometry = skin.geometry.clone();
  const { position, normal } = geometry.attributes as Record<string, BufferAttribute>;
  const [p, o, x, y, z] = Array.from({ length: 5 }, () => new Vector3()) as [Vector3, Vector3, Vector3, Vector3, Vector3];
  const turn = new Matrix3();
  for (let i = 0; i < position!.count; i++) {
    skin.getVertexPosition(i, p);
    const bend = (v: Vector3): Vector3 => ("isSkinnedMesh" in skin ? skin.applyBoneTransform(i, v) : v);
    bend(o.set(0, 0, 0));
    for (const [axis, to] of [
      [[1, 0, 0], x],
      [[0, 1, 0], y],
      [[0, 0, 1], z],
    ] as [[number, number, number], Vector3][])
      bend(to.set(...axis)).sub(o);
    turn.set(x.x, y.x, z.x, x.y, y.y, z.y, x.z, y.z, z.z).invert().transpose();
    position!.setXYZ(i, p.x, p.y, p.z);
    const n = normalOf(skin, i, o).applyMatrix3(turn).normalize();
    normal!.setXYZ(i, n.x, n.y, n.z);
  }
  geometry.boundingSphere = null;
  geometry.morphAttributes = {};
  const mesh = new Mesh(geometry, skin.material);
  mesh.castShadow = skin.castShadow;
  mesh.receiveShadow = skin.receiveShadow;
  mesh.matrixAutoUpdate = false;
  mesh.matrix.copy(skin.matrixWorld);
  return mesh;
}

/** Many worms, each of which bends in its own way. Some of them can take on `other` shapes. */
function world(seed: number, count = 24, other = false) {
  const roll = dice(seed);
  const [scene, camera] = [new Scene(), new PerspectiveCamera(50, 1, 0.1, 60)];
  camera.position.z = 13;
  const sun = new DirectionalLight(0xffffff, 2);
  sun.position.set(6, 9, 8);
  sun.castShadow = true;
  Object.assign(sun.shadow.camera, { left: -10, right: 10, top: 10, bottom: -10, near: 1, far: 40 });
  const lights = [sun, new HemisphereLight(0x8899ff, 0x443322, 1)];
  scene.add(...lights);
  const paints: Material[] = [
    ...Array.from({ length: 4 }, () => new MeshStandardMaterial({ color: new Color(roll(), roll(), roll()), roughness: 0.4 })),
    new MeshLambertMaterial({ color: 0xccaa77 }),
    new MeshStandardMaterial({ color: 0x77aacc, transparent: true, opacity: 0.6 }),
  ];
  const shape = worm();
  const others = other ? [worm("ways"), worm("places")] : [];
  const skins: (SkinnedMesh | Mesh)[] = [];
  for (let i = 0; i < count; i++) {
    const bones = spine();
    const model = new Group();
    const paint = paints[Math.floor(roll() * paints.length)]!;
    const skin = new SkinnedMesh(other ? others[i % 2]! : roll() < 0.7 ? shape : worm(), paint);
    model.add(bones[0]!, skin);
    // Some are laid around their bones while they stand somewhere else, and some do not go where those go.
    if (i % 5 === 1) skin.bind(new Skeleton(bones), new Matrix4().makeRotationX(0.2).setPosition(0.1, 0.2, 0));
    else skin.bind(new Skeleton(bones));
    if (i % 7 === 3) skin.bindMode = DetachedBindMode;
    if (i % 6 === 2) skin.position.set(3, 1, 0);
    model.position.set((roll() - 0.5) * 9, (roll() - 0.5) * 9, (roll() - 0.5) * 6);
    model.rotation.set(roll() * 6, roll() * 6, roll() * 6);
    model.scale.setScalar(0.6 + roll() * 0.6);
    for (const bone of bones) bone.rotation.set(roll() - 0.5, 0, roll() - 0.5);
    if (i % 4 === 0) bones[2]!.scale.set(1.6, 1, 0.8);
    let thing: SkinnedMesh | Mesh = skin;
    // Some have no bones.
    if (other && i % 3 === 0) model.remove(skin).add((thing = new Mesh(skin.geometry, paint)));
    if (thing.morphTargetInfluences) thing.morphTargetInfluences = [roll(), roll(), roll() < 0.5 ? 0 : roll()];
    thing.castShadow = roll() < 0.7;
    thing.receiveShadow = roll() < 0.7;
    scene.add(model);
    skins.push(thing);
  }
  return { scene, camera, skins, lights };
}
/** The same picture without a single bone. */
function still({ scene, camera, skins, lights }: ReturnType<typeof world>) {
  scene.updateMatrixWorld();
  const other = new Scene();
  other.add(...skins.map(cast));
  // A lamp can only be in one place, so they are handed back afterwards.
  return { scene: other, camera, take: () => void other.add(...lights), back: () => void scene.add(...lights) };
}
async function compare(renderer: WebGLRenderer, all: ReturnType<typeof world>, what: string): Promise<void> {
  const moved = await draw(renderer, all);
  const other = still(all);
  other.take();
  const cast = await draw(renderer, other);
  other.back();
  alike(moved, cast, what, 0.2);
}

export default {
  "a skin looks like a mesh whose points somebody has moved by hand": async ({ canvas }) => {
    const renderer = new WebGLRenderer({ canvas });
    for (const seed of [1, 2, 3]) {
      const all = world(seed);
      await compare(renderer, all, `World ${seed}`);
      const roll = dice(seed + 50);
      all.scene.traverse((bone) => {
        if (bone instanceof Bone && roll() < 0.5) bone.rotation.z += roll() - 0.5;
      });
      await compare(renderer, all, `World ${seed}, later`);
    }
  },

  "so it does when it takes on other shapes as well": async ({ canvas }) => {
    const renderer = new WebGLRenderer({ canvas });
    for (const seed of [4, 5]) {
      const all = world(seed, 24, true);
      await compare(renderer, all, `World ${seed}`);
      const roll = dice(seed + 50);
      for (const { morphTargetInfluences } of all.skins) for (let k = 0; k < 3; k++) if (roll() < 0.6) morphTargetInfluences![k] = roll() * 1.5 - 0.5;
      await compare(renderer, all, `World ${seed}, later`);
    }
  },

  "many skins that all move in another way are drawn in one go": async ({ canvas }) => {
    const renderer = new WebGLRenderer({ canvas });
    renderer.shadowMap.enabled = false;
    const { scene, camera, skins } = world(9, 60);
    for (const [i, skin] of skins.entries()) {
      skin.geometry = skins[0]!.geometry;
      skin.material = new MeshBasicMaterial({ color: i * 1000 });
      skin.receiveShadow = false;
    }
    await draw(renderer, { scene, camera });
    const { calls, things } = renderer.info.render;
    if (calls !== 1 || things < 50) throw new Error(`${things} skins were drawn with ${calls} calls.`);
  },

  "a skin is seen wherever its bones take it": ({ canvas }) => {
    const renderer = new WebGLRenderer({ canvas });
    const scene = new Scene();
    const camera = new PerspectiveCamera(50, 1, 0.1, 100);
    camera.position.z = 10;
    const bones = spine();
    const skin = new SkinnedMesh(worm(), new MeshBasicMaterial());
    skin.add(bones[0]!);
    skin.bind(new Skeleton(bones));
    scene.add(skin);
    skin.position.x = 50;
    renderer.render(scene, camera);
    near([renderer.info.render.things], [0], 0, "Skins in sight while it stands aside");
    bones[0]!.position.x = -50;
    renderer.render(scene, camera);
    near([renderer.info.render.things], [1], 0, "Skins in sight when its bones are in the middle");
    bones[0]!.position.x = 50;
    renderer.render(scene, camera);
    near([renderer.info.render.things], [0], 0, "Skins in sight when they have gone the other way");
  },
} satisfies Checks;

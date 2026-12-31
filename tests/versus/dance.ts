import type * as Azula from "../../index.ts";
import { dice, world, type Engine, type Race } from "./scenes.ts";

/** For each bone the one it hangs on, and where it begins as seen from there: the hips, the back up to the head, two arms and two legs. */
const BONES: [parent: number, x: number, y: number, z: number][] = [
  [-1, 0, 1, 0],
  [0, 0, 0.18, 0],
  [1, 0, 0.18, 0],
  [2, 0, 0.18, 0],
  [3, 0, 0.12, 0],
  [2, 0.12, 0.12, 0],
  [5, 0.12, 0, 0],
  [6, 0.26, 0, 0],
  [7, 0.24, 0, 0],
  [2, -0.12, 0.12, 0],
  [9, -0.12, 0, 0],
  [10, -0.26, 0, 0],
  [11, -0.24, 0, 0],
  [0, 0.1, -0.05, 0],
  [13, 0, -0.42, 0],
  [14, 0, -0.42, 0],
  [15, 0, -0.04, 0.12],
  [0, -0.1, -0.05, 0],
  [17, 0, -0.42, 0],
  [18, 0, -0.42, 0],
  [19, 0, -0.04, 0.12],
];
const KEYS = 9;

/** One body for all: a tube around every bone, whose points hang on that bone and on the one before it. */
function body(E: Engine): Azula.BufferGeometry {
  const points: number[] = [];
  const normals: number[] = [];
  const corners: number[] = [];
  const joints: number[] = [];
  const weights: number[] = [];
  const homes: Azula.Vector3[] = [];
  const p = new E.Vector3();
  BONES.forEach(([parent, x, y, z], bone) => {
    const home = new E.Vector3(x, y, z);
    const from = homes[parent] ?? home;
    homes.push(home.add(from.clone().multiplyScalar(parent < 0 ? 0 : 1)));
    const length = Math.max(home.distanceTo(from), 0.1);
    const tube = new E.CylinderGeometry(0.05, 0.07, length, 10, 4);
    const { position, normal } = tube.attributes as Record<string, Azula.BufferAttribute>;
    const turn = new E.Quaternion().setFromUnitVectors(new E.Vector3(0, 1, 0), parent < 0 ? new E.Vector3(0, 1, 0) : home.clone().sub(from).normalize());
    const first = points.length / 3;
    for (let i = 0; i < position!.count; i++) {
      const along = position!.getY(i) / length + 0.5;
      p.fromBufferAttribute(position!, i).applyQuaternion(turn).add(from).lerp(p.clone().add(home).sub(from), 0.5);
      points.push(p.x, p.y, p.z);
      p.fromBufferAttribute(normal!, i).applyQuaternion(turn);
      normals.push(p.x, p.y, p.z);
      joints.push(Math.max(parent, 0), bone, 0, 0);
      weights.push(1 - along * 0.5, along * 0.5, 0, 0);
    }
    for (let i = 0; i < tube.index!.count; i++) corners.push(first + tube.index!.getX(i));
  });
  const geometry = new E.BufferGeometry();
  geometry.setAttribute("position", new E.BufferAttribute(new Float32Array(points), 3));
  geometry.setAttribute("normal", new E.BufferAttribute(new Float32Array(normals), 3));
  geometry.setAttribute("skinIndex", new E.BufferAttribute(new Uint16Array(joints), 4));
  geometry.setAttribute("skinWeight", new E.BufferAttribute(new Float32Array(weights), 4));
  geometry.setIndex(corners);
  return geometry;
}

/** A dance: for every bone nine turns, of which the last is the first again. */
function steps(E: Engine, name: string, roll: () => number): Azula.AnimationClip {
  const times = Array.from({ length: KEYS }, (_, i) => i / 4);
  const tracks: Azula.KeyframeTrack[] = BONES.map((_, bone) => {
    const [a, b, c, wide] = [roll() * 6, roll() * 6, roll() * 6, bone < 5 ? 0.15 : 0.6];
    const turns = times.flatMap((_, i) => {
      const at = (i / (KEYS - 1)) * Math.PI * 2;
      return new E.Quaternion().setFromEuler(new E.Euler(Math.sin(at + a) * wide, Math.sin(at + b) * wide * 0.5, Math.sin(at + c) * wide)).toArray();
    });
    return new E.QuaternionKeyframeTrack(`b${bone}.quaternion`, times, turns);
  });
  tracks.push(
    new E.VectorKeyframeTrack(
      "b0.position",
      times,
      times.flatMap((_, i) => [0, 1 + 0.08 * Math.sin(i * Math.PI), 0]),
    ),
  );
  return new E.AnimationClip(name, -1, tracks);
}

/** `n` figures with 21 bones each. They all dance, but no two do it in step. */
export function dance(E: Engine, n: number): Race {
  const race = world(E);
  const roll = dice(5);
  race.camera.position.set(0, 11, 24);
  race.camera.lookAt(0, 0, -2);
  const shape = body(E);
  const clips = ["slow", "wild", "shy"].map((name) => steps(E, name, roll));
  const paints = Array.from({ length: 6 }, (_, i) => new E.MeshStandardMaterial({ color: new E.Color().setHSL(i / 6, 0.6, 0.5), roughness: 0.6 }));
  const mixers: Azula.AnimationMixer[] = [];
  const wide = Math.ceil(Math.sqrt(n * 1.6));
  for (let i = 0; i < n; i++) {
    const bones = BONES.map(([, x, y, z], k) => {
      const bone = new E.Bone();
      bone.name = `b${k}`;
      bone.position.set(x, y, z);
      return bone;
    });
    BONES.forEach(([parent], k) => parent >= 0 && bones[parent]!.add(bones[k]!));
    const figure = new E.Group();
    const skin = new E.SkinnedMesh(shape, paints[i % paints.length]!);
    figure.add(bones[0]!, skin);
    skin.bind(new E.Skeleton(bones));
    figure.position.set(((i % wide) - wide / 2) * 0.9, 0, -Math.floor(i / wide) * 0.9 + 9);
    race.scene.add(figure);
    const mixer = new E.AnimationMixer(figure);
    const action = mixer.clipAction(clips[i % clips.length]!);
    action.timeScale = 0.7 + roll() * 0.6;
    action.play();
    mixer.update(roll() * 2);
    mixers.push(mixer);
  }
  let last = 0;
  race.step = (time) => {
    for (const mixer of mixers) mixer.update(time - last);
    last = time;
  };
  return race;
}

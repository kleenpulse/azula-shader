/**
 * Scenes for a race between two engines. The same lines build them on both, so an engine is handed over as a whole: whatever is
 * different in the numbers is the work of the engine. They are written the plain way, one object for every thing, because that is how
 * most scenes are written.
 */
import type * as Azula from "../../index.ts";
import { dance } from "./dance.ts";
import { passes } from "./passes.ts";

/** All that a race needs from an engine. Another one with the same names will do as well. */
export type Engine = Pick<
  typeof Azula,
  | "AnimationClip"
  | "AnimationMixer"
  | "BatchedMesh"
  | "Bone"
  | "BoxGeometry"
  | "BufferAttribute"
  | "BufferGeometry"
  | "Color"
  | "ConeGeometry"
  | "CylinderGeometry"
  | "DataTexture"
  | "DirectionalLight"
  | "Euler"
  | "Fog"
  | "Group"
  | "HemisphereLight"
  | "IcosahedronGeometry"
  | "Matrix4"
  | "Mesh"
  | "MeshBasicMaterial"
  | "MeshStandardMaterial"
  | "OrthographicCamera"
  | "PerspectiveCamera"
  | "PlaneGeometry"
  | "PointLight"
  | "Quaternion"
  | "QuaternionKeyframeTrack"
  | "Scene"
  | "ShaderMaterial"
  | "Skeleton"
  | "SkinnedMesh"
  | "SphereGeometry"
  | "Sprite"
  | "SpriteMaterial"
  | "TorusGeometry"
  | "Vector2"
  | "Vector3"
  | "VectorKeyframeTrack"
  | "WebGLRenderer"
  | "WebGLRenderTarget"
> & { CSM?: new (settings: object) => Follower };

/** What three.js needs for a sun whose shadow follows the camera: an add-on that has to be told of every material and of every picture. */
interface Follower {
  readonly lights: Azula.DirectionalLight[];
  setupMaterial(material: Azula.Material): void;
  updateFrustums(): void;
  update(): void;
}

/** Another engine by its address, with that add-on if it has it, or this one. */
export async function engineOf(entry?: string): Promise<Engine> {
  if (!entry) return import("../../index.ts") as Promise<Engine>;
  const load = (path: string) => import(path) as Promise<Engine>;
  const [engine, addon] = await Promise.all([load(`/_other/${entry}`), load("/_other/examples/jsm/csm/CSM.js").catch(() => null)]);
  return { ...engine, ...(addon && { CSM: addon.CSM }) };
}

export interface Race {
  scene: Azula.Scene;
  camera: Azula.PerspectiveCamera;
  /** Moves everything to where it is at a time, in seconds. */
  step(time: number): void;
}

/** The same numbers in the same order on every run. */
export function dice(seed = 1): () => number {
  let s = seed;
  return () => {
    s = (Math.imul(s, 1103515245) + 12345) >>> 0;
    return ((s >>> 8) & 0xffffff) / 0x1000000;
  };
}

export function world(E: Engine): Race {
  const scene = new E.Scene();
  const camera = new E.PerspectiveCamera(50, 16 / 9, 0.1, 400);
  camera.position.set(0, 30, 90);
  camera.lookAt(0, 0, 0);
  scene.add(new E.HemisphereLight(0x8899bb, 0x332211, 1));
  const sun = new E.DirectionalLight(0xffeedd, 3);
  sun.position.set(40, 60, 30);
  scene.add(sun);
  return { scene, camera, step() {} };
}

/**
 * A crowd of `n` meshes in front of the camera. `shapes` and `materials` say how many of those there are for all of them together. With
 * `sizes` no two shapes are the same, as in a model of a building or a machine.
 */
function crowd(E: Engine, n: number, shapes: number, materials: number, moving: boolean, sizes = false): Race {
  const race = world(E);
  const roll = dice(7);
  const size = sizes ? () => 0.5 + roll() : () => 1;
  const make = [
    () => new E.BoxGeometry(size(), size(), size()),
    () => new E.SphereGeometry(0.6 * size(), 12, 8),
    () => new E.ConeGeometry(0.6 * size(), 1.2 * size(), 12),
    () => new E.CylinderGeometry(0.4 * size(), 0.4 * size(), 1.2, 12),
    () => new E.TorusGeometry(0.5 * size(), 0.2, 8, 14),
  ];
  const forms = Array.from({ length: shapes }, (_, i) => make[i % make.length]!());
  const coats = Array.from({ length: materials }, (_, i) => {
    const color = new E.Color().setHSL(i / materials, 0.7, 0.5);
    return new E.MeshStandardMaterial({ color, roughness: 0.2 + 0.7 * roll(), metalness: roll() < 0.3 ? 1 : 0 });
  });
  const all: Azula.Mesh[] = [];
  for (let i = 0; i < n; i++) {
    const mesh = new E.Mesh(forms[i % forms.length]!, coats[i % coats.length]!);
    mesh.position.set((roll() - 0.5) * 110, (roll() - 0.5) * 50, (roll() - 0.5) * 90);
    mesh.rotation.set(roll() * 6, roll() * 6, 0);
    race.scene.add(mesh);
    all.push(mesh);
  }
  race.step = (time) => {
    race.camera.position.x = Math.sin(time * 0.3) * 10;
    if (moving) for (let i = 0; i < all.length; i++) all[i]!.rotation.y = time + i;
  };
  return race;
}

/** The same crowd as one `BatchedMesh`, which is what one has to write elsewhere to have it drawn in one go. It has one material, and a colour for each. */
function batch(E: Engine, n: number): Race {
  const race = world(E);
  const roll = dice(7);
  const all = new E.BatchedMesh(n, 2000, 6000, new E.MeshStandardMaterial({ roughness: 0.5 }));
  const forms = [
    new E.BoxGeometry(1, 1, 1),
    new E.SphereGeometry(0.6, 12, 8),
    new E.ConeGeometry(0.6, 1.2, 12),
    new E.CylinderGeometry(0.4, 0.4, 1.2, 12),
    new E.TorusGeometry(0.5, 0.2, 8, 14),
  ].map((form) => all.addGeometry(form));
  const color = new E.Color();
  const places = Array.from({ length: n }, (_, i) => {
    all.addInstance(forms[i % forms.length]!);
    all.setColorAt(i, color.setHSL((i % 20) / 20, 0.7, 0.5));
    return { position: new E.Vector3((roll() - 0.5) * 110, (roll() - 0.5) * 50, (roll() - 0.5) * 90), turn: new E.Euler(roll() * 6, roll() * 6, 0) };
  });
  race.scene.add(all);
  const [matrix, rotation, scale] = [new E.Matrix4(), new E.Quaternion(), new E.Vector3(1, 1, 1)];
  race.step = (time) => {
    race.camera.position.x = Math.sin(time * 0.3) * 10;
    for (let i = 0; i < n; i++) {
      const { position, turn } = places[i]!;
      turn.y = time + i;
      all.setMatrixAt(i, matrix.compose(position, rotation.setFromEuler(turn), scale));
    }
  };
  return race;
}

/** A floor with pillars and `n` small lamps wandering over it. */
function lamps(E: Engine, n: number): Race {
  const race = world(E);
  const roll = dice(3);
  const stone = new E.MeshStandardMaterial({ color: 0x999999, roughness: 0.6 });
  const floor = new E.Mesh(new E.PlaneGeometry(160, 160), stone);
  floor.rotation.x = -Math.PI / 2;
  race.scene.add(floor);
  const pillar = new E.CylinderGeometry(1, 1.2, 9, 20);
  for (let i = 0; i < 200; i++) {
    const mesh = new E.Mesh(pillar, stone);
    mesh.position.set((roll() - 0.5) * 140, 4.5, (roll() - 0.5) * 140);
    race.scene.add(mesh);
  }
  const all: Azula.PointLight[] = [];
  for (let i = 0; i < n; i++) {
    const lamp = new E.PointLight(new E.Color().setHSL(roll(), 0.8, 0.5), 60, 9);
    lamp.position.set((roll() - 0.5) * 140, 1 + roll() * 4, (roll() - 0.5) * 140);
    race.scene.add(lamp);
    all.push(lamp);
  }
  race.step = (time) => {
    for (let i = 0; i < all.length; i++) all[i]!.position.y = 2.5 + 1.5 * Math.sin(time * 1.3 + i);
  };
  return race;
}

/** The same hall with 2,000 things standing about in it, and every lamp throws shadows in all directions. */
function night(E: Engine, n: number): Race {
  const race = lamps(E, n);
  const roll = dice(5);
  const forms = [new E.BoxGeometry(1, 1.4, 1), new E.SphereGeometry(0.6, 16, 12), new E.ConeGeometry(0.6, 1.4, 16), new E.CylinderGeometry(0.5, 0.5, 1.4, 16)];
  const coats = Array.from({ length: 12 }, (_, i) => new E.MeshStandardMaterial({ color: new E.Color().setHSL(i / 12, 0.3, 0.6), roughness: 0.7 }));
  for (let i = 0; i < 2000; i++) {
    const mesh = new E.Mesh(forms[i % 4]!, coats[i % 12]!);
    mesh.position.set((roll() - 0.5) * 140, 0.7, (roll() - 0.5) * 140);
    mesh.rotation.y = roll() * 6;
    race.scene.add(mesh);
  }
  // A few that shine far, or many that do not.
  const far = n < 20 ? 45 : 16;
  race.scene.traverse((o) => {
    const { isPointLight, isMesh, isLight } = o as { isPointLight?: boolean; isMesh?: boolean; isLight?: boolean };
    if (isPointLight) Object.assign(o, { distance: far, intensity: far * far * 0.6 });
    else if (isLight) (o as Azula.HemisphereLight).intensity = 0.05;
    if (isPointLight || isMesh) o.castShadow = o.receiveShadow = true;
  });
  return race;
}

/** `n` moving things that all throw a shadow. */
function shade(E: Engine, n: number): Race {
  const race = crowd(E, n, 5, 20, true);
  const sun = race.scene.children.find((o): o is Azula.DirectionalLight => (o as Azula.DirectionalLight).isDirectionalLight === true)!;
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -70, right: 70, top: 60, bottom: -60, near: 1, far: 200 });
  race.scene.traverse((o) => void (o.castShadow = o.receiveShadow = true));
  return race;
}

/** `n` trees in a low sun, which throw shadows as far as one can see. Somebody walks through between them. */
function wood(E: Engine, n: number): Race {
  const race = world(E);
  const { scene, camera } = race;
  const roll = dice(9);
  const [far, size] = [200, 1024];
  scene.background = new E.Color(0x9fc4e8);
  scene.fog = new E.Fog(0x9fc4e8, 60, 260);
  const coats = [0x9aa56a, 0x6b4a2f, 0x4f8a3c, 0x6d9a3f, 0x3f7447].map((color) => new E.MeshStandardMaterial({ color, roughness: 1 }));
  const add = (form: Azula.BufferGeometry, coat: number, x: number, y: number, z: number): Azula.Mesh => {
    const mesh = new E.Mesh(form, coats[coat]);
    mesh.position.set(x, y, z);
    mesh.castShadow = mesh.receiveShadow = true;
    scene.add(mesh);
    return mesh;
  };
  add(new E.PlaneGeometry(900, 900), 0, 0, 0, 0).rotation.x = -Math.PI / 2;
  const [trunk, crown] = [new E.CylinderGeometry(0.12, 0.2, 2, 10), new E.IcosahedronGeometry(1.1, 1)];
  for (let i = 0; i < n; i++) {
    // The path stays free.
    const x = (2 + roll() * 150) * (roll() < 0.5 ? -1 : 1);
    const z = -roll() * 340;
    add(trunk, 1, x, 1, z);
    const leaves = add(crown, 2 + (i % 3), x, 2.6, z);
    leaves.scale.setScalar(0.7 + roll() * 0.7);
    leaves.rotation.y = roll() * 6;
  }
  const sun = scene.children.find((o): o is Azula.DirectionalLight => (o as Azula.DirectionalLight).isDirectionalLight === true)!;
  sun.position.set(-6, 5, -3);
  let maps: Follower | undefined;
  if (E.CSM) {
    scene.remove(sun);
    const lightDirection = sun.position.clone().negate().normalize();
    maps = new E.CSM({ camera, parent: scene, cascades: 4, maxFar: far, shadowMapSize: size, lightDirection, lightIntensity: sun.intensity });
    for (const coat of coats) maps.setupMaterial(coat);
    for (const light of maps.lights) light.color.copy(sun.color);
  } else {
    sun.castShadow = true;
    sun.shadow.mapSize.set(size, size);
    Object.assign(sun.shadow, { cascades: 4, distance: far });
  }
  let aspect = 0;
  race.step = (time) => {
    camera.position.set(Math.sin(time * 0.3), 1.7, -((time * 3) % 120));
    camera.rotation.set(0, Math.sin(time * 0.2) * 0.3, 0);
    if (camera.aspect !== aspect) maps?.updateFrustums();
    aspect = camera.aspect;
    camera.updateMatrixWorld();
    maps?.update();
  };
  return race;
}

/** `n` puffs of smoke that rise, each of them a sprite of its own. */
function smoke(E: Engine, n: number): Race {
  const race = world(E);
  const roll = dice(11);
  const size = 32;
  const soft = new Uint8Array(size * size * 4).fill(255);
  for (let i = 0; i < size * size; i++) {
    const away = Math.hypot((i % size) + 0.5 - size / 2, Math.floor(i / size) + 0.5 - size / 2) / (size / 2);
    soft[i * 4 + 3] = 255 * Math.max(0, 1 - away) ** 2;
  }
  const map = new E.DataTexture(soft, size, size);
  map.needsUpdate = true;
  const coats = Array.from(
    { length: 20 },
    (_, i) => new E.SpriteMaterial({ map, color: new E.Color().setHSL(i / 20, 0.5, 0.6), rotation: i, opacity: 0.6, depthWrite: false }),
  );
  const all: Azula.Sprite[] = [];
  for (let i = 0; i < n; i++) {
    const sprite = new E.Sprite(coats[i % coats.length]);
    sprite.position.set((roll() - 0.5) * 110, (roll() - 0.5) * 50, (roll() - 0.5) * 90);
    sprite.scale.setScalar(1 + roll());
    race.scene.add(sprite);
    all.push(sprite);
  }
  race.step = (time) => {
    for (let i = 0; i < all.length; i++) all[i]!.position.y = ((time * 2 + i * 0.37) % 50) - 25;
  };
  return race;
}

export const RACES: Record<string, { what: string; n: number; make: (E: Engine, n: number) => Race; shadows?: boolean }> = {
  same: { what: "moving meshes, one shape, one material", n: 10000, make: (E, n) => crowd(E, n, 1, 1, true) },
  mixed: { what: "moving meshes, 5 shapes, 20 materials", n: 10000, make: (E, n) => crowd(E, n, 5, 20, true) },
  batch: { what: "moving things in one BatchedMesh, 5 shapes, a colour for each", n: 10000, make: batch },
  own: { what: "moving meshes, 5 shapes, a material for each", n: 10000, make: (E, n) => crowd(E, n, 5, n, true) },
  twins: { what: "moving meshes, a shape and a material for each, but only 5 are different", n: 10000, make: (E, n) => crowd(E, n, n, n, true) },
  parts: { what: "parts that stand still, no two alike, 20 materials", n: 5000, make: (E, n) => crowd(E, n, n, 20, false, true) },
  still: { what: "meshes that stand still, 5 shapes, 20 materials", n: 10000, make: (E, n) => crowd(E, n, 5, 20, false) },
  shade: { what: "moving meshes with shadows", n: 4000, make: shade, shadows: true },
  wood: { what: "trees in a low sun, with shadows to the horizon", n: 3000, make: wood, shadows: true },
  few: { what: "lamps over a hall of pillars", n: 32, make: lamps },
  lamps: { what: "lamps over a hall of pillars", n: 1000, make: lamps },
  dusk: { what: "lamps that throw shadows of 2,000 things", n: 8, make: night, shadows: true },
  night: { what: "lamps that throw shadows of 2,000 things", n: 200, make: night, shadows: true },
  smoke: { what: "sprites that rise, 20 materials", n: 10000, make: smoke },
  dance: { what: "dancing figures with 21 bones each", n: 500, make: dance },
  passes: { what: "passes of an effect, one after the other", n: 40, make: passes },
};

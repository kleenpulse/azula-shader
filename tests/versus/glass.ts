/** Scenes with something that light goes through. */
import type * as Azula from "../../index.ts";
import type { Play, Stage } from "./addons.ts";
import { another } from "./another.ts";

/** A wall with squares and bars in many colours: whatever bends or blurs the light is seen before it. */
function wall({ T, scene, camera }: Stage): Azula.Mesh {
  camera.position.set(0, 1.4, 7);
  camera.lookAt(0, 1.4, 0);
  const size = 128;
  const dots = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const light = ((x >> 3) + (y >> 3)) % 2 ? 230 : 40;
      dots.set([light, (x * 2) & 255, 255 - ((y * 2) & 255), 255], (y * size + x) * 4);
    }
  const picture = new T.DataTexture(dots, size, size);
  Object.assign(picture, { magFilter: T.LinearFilter, colorSpace: T.SRGBColorSpace, needsUpdate: true });
  const back = new T.Mesh(new T.PlaneGeometry(14, 8), new T.MeshBasicMaterial({ map: picture }));
  back.position.set(0, 1.4, -2.5);
  const sun = new T.DirectionalLight(0xffffff, 3);
  sun.position.set(2, 4, 5);
  scene.add(back, sun, new T.AmbientLight(0xffffff, 0.6));
  return back;
}

const row = ({ T, scene }: Stage, shape: Azula.BufferGeometry, y: number, settings: Azula.MeshPhysicalMaterialParameters[]): Azula.Mesh[] =>
  settings.map((more, i) => {
    const mesh = new T.Mesh(shape, new T.MeshPhysicalMaterial({ roughness: 0, transmission: 1, ...more }));
    mesh.position.set((i - (settings.length - 1) / 2) * 1.9, y, 0);
    mesh.rotation.set(0.3, 0.4, 0);
    scene.add(mesh);
    return mesh;
  });

export const glass: Record<string, Play> = {
  "glass: smooth and rough, thin and thick, clear and coloured": async (stage) => {
    const { T, scene, renderer, camera } = stage;
    wall(stage);
    const ball = new T.SphereGeometry(0.8, 48, 32);
    row(stage, ball, 2.6, [{}, { roughness: 0.2 }, { roughness: 0.5 }, { roughness: 0.9 }, { transmission: 0.5, color: 0xff8844 }]);
    const blocks = row(stage, new T.BoxGeometry(1.1, 1.1, 1.1), 0.4, [
      { thickness: 0.5, ior: 1.33 },
      { thickness: 1.2, ior: 1.5, roughness: 0.15 },
      { thickness: 1.5, ior: 2.2, color: 0x88ccff },
      { thickness: 1.5, attenuationColor: new T.Color(0x22cc66), attenuationDistance: 0.6 },
      { thickness: 1.5, attenuationColor: new T.Color(0xcc3311), attenuationDistance: 1.2, roughness: 0.35, metalness: 0.3 },
    ]);
    blocks[2]!.scale.set(0.7, 1.4, 1);
    renderer.toneMapping = T.ACESFilmicToneMapping;
    return (time) => {
      for (const mesh of blocks) mesh.rotation.y = 0.4 + time * 2;
      renderer.render(scene, camera);
    };
  },
  "glass: from both sides, one behind the other, among what is seen through": async (stage) => {
    const { T, scene, renderer, camera } = stage;
    wall(stage);
    const open = new T.CylinderGeometry(0.7, 0.5, 1.6, 40, 1, true);
    const cups = row(stage, open, 1.4, [
      { side: T.DoubleSide, thickness: 0.2 },
      { side: T.DoubleSide, thickness: 0.4, roughness: 0.2, color: 0xffcc88 },
      { side: T.BackSide, thickness: 0.4 },
      { side: T.DoubleSide, thickness: 0.3, transparent: true, opacity: 0.7 },
    ]);
    const behind = row(stage, new T.SphereGeometry(0.5, 32, 20), 1.4, [{ thickness: 1 }, { thickness: 1, color: 0x55aaff }]);
    for (const mesh of behind) mesh.position.z = -1;
    const thin = new T.Mesh(new T.PlaneGeometry(6, 0.8), new T.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.4, side: T.DoubleSide }));
    thin.position.set(0, 1.2, 0.2);
    const solid = new T.Mesh(new T.TorusKnotGeometry(0.4, 0.12, 80, 12), new T.MeshStandardMaterial({ color: 0xffaa00, roughness: 0.4 }));
    solid.position.set(0, 1.4, -0.8);
    scene.add(thin, solid);
    return (time) => {
      for (const mesh of cups) mesh.rotation.x = 0.3 + time;
      solid.rotation.y = time * 4;
      renderer.render(scene, camera);
    };
  },
  "glass: pictures of how clear and how thick it is, and colours that part": async (stage) => {
    const { T, scene, renderer, camera } = stage;
    wall(stage);
    const size = 32;
    const dots = new Uint8Array(size * size * 4);
    for (let i = 0; i < size * size; i++) dots.set([(i % size) * 8, Math.floor(i / size) * 8, 128, 255], i * 4);
    const slope = new T.DataTexture(dots, size, size);
    Object.assign(slope, { magFilter: T.LinearFilter, minFilter: T.LinearFilter, wrapS: T.RepeatWrapping, wrapT: T.RepeatWrapping, needsUpdate: true });
    const again = slope.clone();
    again.repeat.set(3, 2);
    again.needsUpdate = true;
    row(stage, new T.SphereGeometry(0.8, 48, 32), 2.6, [
      { transmissionMap: slope },
      { thickness: 2, thicknessMap: again },
      { thickness: 2, transmissionMap: again, thicknessMap: slope, attenuationColor: new T.Color(0x3366ff), attenuationDistance: 0.8 },
      { thickness: 1.5, roughness: 0.4, roughnessMap: slope, clearcoat: 1 },
    ]);
    row(stage, new T.IcosahedronGeometry(0.85, 0), 0.4, [
      { thickness: 1.5, ior: 1.8, dispersion: 5, flatShading: true },
      { thickness: 1.5, ior: 1.6, dispersion: 10, roughness: 0.15 },
      { thickness: 2, ior: 1.7, dispersion: 3, attenuationColor: new T.Color(0xff66aa), attenuationDistance: 1, transmissionMap: slope },
      { thickness: 1, sheen: 1, sheenColor: new T.Color(0x4466ff), iridescence: 1, transmission: 0.8 },
    ]);
    return () => renderer.render(scene, camera);
  },
  "glass: before a picture of the world, in fog, many at once, seen from far away": async (stage) => {
    const { T, scene, renderer } = stage;
    // Without hard edges: the other engine puts it on a cube first, whose points are larger.
    const across = 64;
    const dots = new Float32Array(across * across * 2 * 4);
    for (let y = 0; y < across; y++)
      for (let x = 0; x < across * 2; x++)
        dots.set([0.7 + 0.5 * Math.sin((x / across) * Math.PI * 3), 0.3 + y / across, 1.2 - y / across, 1], (y * across * 2 + x) * 4);
    const world = new T.DataTexture(dots, across * 2, across, T.RGBAFormat, T.FloatType);
    Object.assign(world, { mapping: T.EquirectangularReflectionMapping, magFilter: T.LinearFilter, minFilter: T.LinearFilter, needsUpdate: true });
    scene.background = scene.environment = world;
    scene.fog = new T.Fog(0x99aabb, 4, 14);
    const camera = new T.PerspectiveCamera(35, 640 / 360, 0.1, 60);
    camera.position.set(0, 1.5, 9);
    camera.lookAt(0, 0.5, 0);
    const block = new T.Mesh(new T.BoxGeometry(9, 0.5, 2), new T.MeshStandardMaterial({ color: 0xff7755, roughness: 0.6 }));
    block.position.set(0, 0, -2);
    scene.add(block, new T.DirectionalLight(0xffffff, 1));
    const shape = new T.IcosahedronGeometry(0.4, 3);
    const material = new T.MeshPhysicalMaterial({ transmission: 1, roughness: 0.08, thickness: 0.6, color: 0xddffee });
    for (let i = 0; i < 24; i++) {
      const mesh = new T.Mesh(shape, material);
      mesh.position.set((i % 8) - 3.5, Math.floor(i / 8) * 0.9 - 0.4, 0);
      scene.add(mesh);
    }
    const copies = new T.InstancedMesh(shape, material, 6);
    for (let i = 0; i < 6; i++) copies.setMatrixAt(i, new T.Matrix4().makeScale(1, 1.3, 1).setPosition(i * 1.2 - 3, 2.6, -1));
    scene.add(copies);
    return () => renderer.render(scene, camera);
  },
  "glass: on a canvas that one can see the page through": async (stage) => {
    const { T, scene, camera } = stage;
    const { own, show } = another(stage, { alpha: true, antialias: true });
    const back = wall(stage);
    back.scale.setScalar(0.25);
    row(stage, new T.SphereGeometry(0.8, 48, 32), 2.2, [{}, { color: 0xff8844 }, { roughness: 0.4, color: 0x4488ff }]);
    row(stage, new T.BoxGeometry(1.1, 1.1, 1.1), 0.4, [
      { thickness: 1 },
      { thickness: 1, transmission: 0.5 },
      { thickness: 1, transparent: true, opacity: 0.6 },
    ]);
    return () => show(() => own.render(scene, camera));
  },
};

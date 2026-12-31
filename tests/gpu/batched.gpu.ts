/** A `BatchedMesh` looks like single meshes that each have a material of their own. */
import {
  BatchedMesh,
  BoxGeometry,
  Color,
  ConeGeometry,
  DirectionalLight,
  DoubleSide,
  HemisphereLight,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  MeshStandardMaterial,
  PerspectiveCamera,
  PlaneGeometry,
  Scene,
  SphereGeometry,
  Vector4,
  WebGLRenderer,
  type BufferGeometry,
} from "../../index.ts";
import { alike, dice, draw } from "./alike.ts";
import type { Checks } from "./frame.ts";

type Paint = MeshBasicMaterial | MeshLambertMaterial | MeshStandardMaterial;
interface Thing {
  shape: number;
  place: Matrix4;
  colour: Vector4;
}
const SHAPES = (): BufferGeometry[] => [new BoxGeometry(), new SphereGeometry(0.6, 16, 10), new ConeGeometry(0.5, 1, 12)];

/** Things of three shapes, somewhere in front of the camera. */
function throwDice(count: number, seed: number): Thing[] {
  const random = dice(seed);
  return Array.from({ length: count }, () => {
    const place = new Matrix4().makeRotationX(random() * 6).multiply(new Matrix4().makeRotationY(random() * 6));
    place.scale({ x: 0.5 + random(), y: 0.5 + random(), z: (0.5 + random()) * (random() < 0.2 ? -1 : 1) } as never);
    place.setPosition(random() * 8 - 4, random() * 8 - 4, random() * 6 - 5);
    return { shape: Math.floor(random() * 3), place, colour: new Vector4(random(), random(), random(), 0.3 + random() * 0.7) };
  });
}
function world() {
  const scene = new Scene();
  scene.background = new Color(0x112233);
  const sun = new DirectionalLight(0xffffff, 2);
  sun.position.set(3, 4, 6);
  Object.assign(sun.shadow.camera, { left: -8, right: 8, top: 8, bottom: -8 });
  scene.add(sun, new HemisphereLight(0x8899ff, 0x332211, 1));
  const camera = new PerspectiveCamera(50, 1, 0.1, 50);
  camera.position.z = 9;
  return { scene, camera, sun };
}
/** All of them in one mesh. */
function batched(things: Thing[], material: Paint): BatchedMesh {
  const mesh = new BatchedMesh(things.length + 5, 1000, 3000, material);
  for (const shape of SHAPES()) mesh.addGeometry(shape);
  for (const { shape, place, colour } of things) {
    const id = mesh.addInstance(shape);
    mesh.setMatrixAt(id, place);
    mesh.setColorAt(id, colour);
  }
  return mesh;
}
/** Each of them by itself. */
function single(things: Thing[], material: Paint): Mesh[] {
  const shapes = SHAPES();
  return things.map(({ shape, place, colour: { x, y, z, w } }) => {
    const own = material.clone();
    own.color.multiply(new Color().setRGB(x, y, z));
    own.opacity *= w;
    const mesh = new Mesh(shapes[shape], own);
    mesh.applyMatrix4(place);
    return mesh;
  });
}

export default {
  "it is drawn in one go, and each thing in its own colour": async ({ canvas }) => {
    const renderer = new WebGLRenderer({ canvas });
    for (const material of [
      new MeshBasicMaterial({ color: 0xffeedd }),
      new MeshStandardMaterial({ color: 0xddeeff, roughness: 0.4 }),
      new MeshLambertMaterial(),
    ]) {
      const things = throwDice(150, 7);
      const [one, many] = [world(), world()];
      one.scene.add(batched(things, material));
      many.scene.add(...single(things, material));
      const first = await draw(renderer, one);
      const { calls } = renderer.info.render;
      // Those that are turned inside out need an order of their own.
      if (calls > 2) throw new Error(`It took ${calls} orders.`);
      alike(first, await draw(renderer, many), material.type);
    }
  },

  "everything about it may change after the first picture": async ({ canvas }) => {
    const renderer = new WebGLRenderer({ canvas });
    const things = throwDice(80, 11);
    const material = new MeshLambertMaterial();
    const one = world();
    const mesh = batched(things, material);
    one.scene.add(mesh);
    const same = async (what: string): Promise<void> => {
      const many = world();
      const all = single(things, mesh.material as Paint);
      many.scene.add(...all);
      for (const thing of all) {
        thing.applyMatrix4(mesh.matrix);
        if (mesh.scale.x < 0) thing.matrixAutoUpdate = false;
      }
      alike(await draw(renderer, one), await draw(renderer, many), what);
    };
    await same("At first");
    things.forEach(({ place, colour }, i) => {
      if (i % 3 === 0) mesh.setMatrixAt(i, place.premultiply(new Matrix4().makeTranslation(1.5, -0.5, 0)));
      if (i % 5 === 0) mesh.setColorAt(i, colour.set(1, 0.2, 0.1, 1));
    });
    await same("Moved and painted");
    for (let i = 0; i < 80; i += 4) mesh.setGeometryIdAt(i, (things[i]!.shape = 1));
    await same("Of another shape");
    mesh.position.set(-1, 0.5, 0);
    mesh.rotation.z = 0.7;
    mesh.updateMatrix();
    await same("Moved together");
    mesh.material = new MeshStandardMaterial({ color: 0xffccaa, metalness: 0.3 });
    await same("Of another material");
    // Whoever is gone leaves room for the next one.
    for (let i = 79; i >= 60; i--) mesh.deleteInstance(i);
    things.length = 60;
    await same("With a quarter gone");
    const [more] = throwDice(1, 99);
    things.push(more!);
    const id = mesh.addInstance(more!.shape);
    if (id !== 60) throw new Error(`The new one has the number ${id}.`);
    mesh.setMatrixAt(id, more!.place).setColorAt(id, more!.colour);
    await same("With a new one");
    mesh.setVisibleAt(5, false);
    things.splice(5, 1);
    await same("With one hidden");
  },

  "one sees through its things from the front to the back, as much as each of them says": async ({ canvas }) => {
    const renderer = new WebGLRenderer({ canvas });
    for (const side of [0, DoubleSide] as const) {
      const material = new MeshBasicMaterial({ transparent: true, opacity: 0.8, side });
      const things = throwDice(40, 23);
      const [one, many] = [world(), world()];
      one.scene.add(batched(things, material));
      many.scene.add(...single(things, material));
      alike(await draw(renderer, one), await draw(renderer, many), side ? "With both sides" : "With one side");
    }
  },

  "its things throw shadows, on each other as well": async ({ canvas }) => {
    const renderer = new WebGLRenderer({ canvas });
    const things = throwDice(60, 31);
    const material = new MeshLambertMaterial();
    const [one, many] = [world(), world()];
    const mesh = batched(things, material);
    const all = single(things, material);
    one.scene.add(mesh);
    many.scene.add(...all);
    for (const { scene, sun } of [one, many]) {
      sun.castShadow = true;
      const wall = new Mesh(new PlaneGeometry(20, 20), new MeshLambertMaterial());
      wall.position.z = -6;
      wall.receiveShadow = true;
      scene.add(wall);
    }
    const bright = await draw(renderer, one);
    alike(bright, await draw(renderer, many), "Without shadows");
    for (const thing of [mesh, ...all]) thing.castShadow = thing.receiveShadow = true;
    const dark = await draw(renderer, one);
    alike(dark, await draw(renderer, many), "With shadows");
    if (dark.every((n, i) => n === bright[i])) throw new Error("Nothing throws a shadow.");
  },
} satisfies Checks;

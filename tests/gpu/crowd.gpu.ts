import {
  BoxGeometry,
  BufferAttribute,
  Color,
  ConeGeometry,
  DataTexture,
  DirectionalLight,
  DoubleSide,
  HemisphereLight,
  LineBasicMaterial,
  LineSegments,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  PerspectiveCamera,
  PlaneGeometry,
  Points,
  PointsMaterial,
  Scene,
  SphereGeometry,
  TorusGeometry,
  WebGLRenderer,
  type BufferGeometry,
  type Material,
} from "../../index.ts";
import { alike, dice, draw } from "./alike.ts";
import { near, type Checks } from "./frame.ts";

const NOTHING = (): void => {};

type Thing = Mesh<BufferGeometry, Material | Material[]>;

/**
 * Things of every sort in front of a camera. With `alone` each of them wants to be called when it is drawn, so that it is drawn by itself,
 * from arrays of its own and with uniforms of its own.
 */
class World {
  readonly scene = new Scene();
  readonly camera = new PerspectiveCamera(50, 1, 0.1, 60);
  readonly things: Thing[] = [];
  readonly roll: () => number;
  private readonly paints: Material[];
  private readonly shapes: BufferGeometry[];

  constructor(
    seed: number,
    readonly alone: boolean,
    count = 120,
  ) {
    const roll = (this.roll = dice(seed));
    this.camera.position.z = 16;
    const sun = new DirectionalLight(0xffffff, 2);
    sun.position.set(6, 9, 8);
    sun.castShadow = true;
    Object.assign(sun.shadow.camera, { left: -12, right: 12, top: 12, bottom: -12, near: 1, far: 40 });
    this.scene.add(sun, new HemisphereLight(0x8899ff, 0x443322, 1));
    const map = new DataTexture(
      new Uint8Array(8 * 8 * 4).map((_, i) => (i % 4 === 3 ? 255 : 80 + ((i * 53) % 176))),
      8,
      8,
    );
    map.needsUpdate = true;
    const color = () => new Color(roll(), roll(), roll());
    this.paints = [
      ...Array.from({ length: 5 }, () => new MeshStandardMaterial({ color: color(), roughness: 0.3 + roll() * 0.7, metalness: roll() })),
      ...Array.from({ length: 2 }, () => new MeshLambertMaterial({ color: color(), emissive: color().multiplyScalar(0.2) })),
      new MeshBasicMaterial({ color: color(), map }),
      new MeshPhysicalMaterial({ color: color(), clearcoat: 1, side: DoubleSide }),
      new MeshStandardMaterial({ color: color(), map, flatShading: true }),
      new MeshStandardMaterial({ color: color(), transparent: true, opacity: 0.5 }),
      new MeshBasicMaterial({ color: color(), transparent: true, opacity: 0.4, side: DoubleSide }),
    ];
    this.shapes = [
      new BoxGeometry(),
      new SphereGeometry(0.7, 14, 9),
      new ConeGeometry(0.6, 1.4, 11),
      new TorusGeometry(0.6, 0.25, 7, 15),
      new PlaneGeometry(1.6, 1.6),
    ];
    for (let i = 0; i < count; i++) this.come(i);
  }

  one<T>(list: readonly T[]): T {
    return list[Math.floor(this.roll() * list.length)]!;
  }
  come(i = this.things.length): void {
    const { roll } = this;
    const kind = roll();
    const shape = kind < 0.4 ? this.one(this.shapes) : kind < 0.7 ? this.one(this.shapes).clone() : new BoxGeometry(0.4 + roll(), 0.4 + roll(), 0.4 + roll());
    let thing: Thing;
    if (i % 17 === 5)
      thing = new Mesh(
        this.shapes[0]!,
        Array.from({ length: 6 }, () => this.one(this.paints)),
      );
    else if (i % 23 === 7) thing = new LineSegments(shape, new LineBasicMaterial({ color: 0xffffff })) as unknown as Thing;
    else if (i % 23 === 9) thing = new Points(shape, new PointsMaterial({ size: 3, sizeAttenuation: false })) as unknown as Thing;
    else thing = new Mesh(shape, this.one(this.paints));
    thing.position.set((roll() - 0.5) * 13, (roll() - 0.5) * 13, (roll() - 0.5) * 10);
    thing.rotation.set(roll() * 6, roll() * 6, roll() * 6);
    thing.scale.setScalar(0.5 + roll());
    if (roll() < 0.2) thing.scale.x *= -1;
    thing.castShadow = roll() < 0.6;
    thing.receiveShadow = roll() < 0.6;
    if (this.alone) thing.onBeforeRender = NOTHING;
    this.scene.add(thing);
    this.things.push(thing);
  }
}

/** Draws the same world in crowds and one by one. */
async function compare(renderer: WebGLRenderer, seed: number): Promise<void> {
  renderer.shadowMap.enabled = true;
  const together = await draw(renderer, new World(seed, false));
  const { calls, things } = renderer.info.render;
  const single = await draw(renderer, new World(seed, true));
  if (calls * 2 > things) throw new Error(`${things} things were drawn with ${calls} calls, which is not together.`);
  alike(together, single, `World ${seed}`);
}

export default {
  "what is drawn together looks the same as when it is drawn one by one": async ({ canvas }) => {
    const renderer = new WebGLRenderer({ canvas });
    for (const seed of [1, 2, 3, 4]) await compare(renderer, seed);
  },

  "so it does where a browser cannot draw many shapes with one order": async ({ canvas, gl }) => {
    const { getExtension } = gl;
    gl.getExtension = ((name: string) => (name === "WEBGL_multi_draw" ? null : getExtension.call(gl, name as "WEBGL_multi_draw"))) as typeof getExtension;
    const renderer = new WebGLRenderer({ canvas, context: gl });
    renderer.shadowMap.enabled = true;
    const together = await draw(renderer, new World(5, false));
    alike(together, await draw(renderer, new World(5, true)), "Without the extension");
  },

  "shapes may change, come and go": async ({ canvas }) => {
    const renderer = new WebGLRenderer({ canvas });
    renderer.shadowMap.enabled = true;
    const [together, single] = [new World(6, false), new World(6, true)];
    await draw(renderer, together);
    const changes: ((world: World) => void)[] = [
      // One of many that are alike, with and without a word.
      ({ things }) => {
        for (const { geometry } of things.slice(0, 40)) {
          geometry.attributes.position!.setX(1, 1.5);
          geometry.attributes.position!.needsUpdate = true;
        }
      },
      ({ things }) => {
        for (const { geometry } of things.slice(40, 60)) geometry.attributes.position = (geometry.attributes.position as BufferAttribute).clone().setY(2, -1.5);
      },
      ({ things }) => {
        for (const { geometry } of things.slice(60, 80)) geometry.drawRange.count = 12;
      },
      // More than there was room for.
      (world) => {
        for (let i = 0; i < 300; i++) world.come();
      },
      ({ scene, things }) => {
        for (const thing of things.splice(20, 250)) {
          scene.remove(thing);
          thing.geometry.dispose();
        }
      },
      (world) => {
        for (let i = 0; i < 200; i++) world.come();
      },
      // Thrown away, but still in sight.
      ({ things }) => {
        for (const { geometry } of things) geometry.dispose();
      },
    ];
    for (const [i, change] of changes.entries()) {
      change(together);
      change(single);
      alike(await draw(renderer, together), await draw(renderer, single), `Change ${i + 1}`);
    }
  },

  "shapes that are alike are on the card only once": ({ canvas }) => {
    const renderer = new WebGLRenderer({ canvas });
    const { info } = renderer;
    const scene = new Scene();
    const camera = new PerspectiveCamera(50, 1, 0.1, 100);
    camera.position.z = 30;
    // No other check has a shape with these numbers.
    const boxes = Array.from({ length: 50 }, (_, i) => {
      const box = new Mesh(new BoxGeometry(0.61, 0.62, 0.63), new MeshBasicMaterial({ color: i * 5000 }));
      box.position.set((i % 10) - 5, Math.floor(i / 10) - 2, 0);
      return box;
    });
    scene.add(...boxes);
    renderer.render(scene, camera);
    near([info.memory.geometries, info.render.things], [1, 50], 0, "Shapes on the card, and things that were drawn");
    boxes[7]!.geometry.attributes.position!.setX(0, 2);
    boxes[7]!.geometry.attributes.position!.needsUpdate = true;
    renderer.render(scene, camera);
    near([info.memory.geometries, info.render.things], [2, 50], 0, "The same after one of them has changed");
    for (const box of boxes) box.geometry.dispose();
    near([info.memory.geometries], [0], 0, "Shapes on the card when all of them have been thrown away");
    renderer.render(scene, camera);
    near([info.render.things], [50], 0, "Things that are drawn all the same");
  },
} satisfies Checks;

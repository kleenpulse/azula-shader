import {
  Color,
  DataTexture,
  DoubleSide,
  Fog,
  Mesh,
  MeshBasicMaterial,
  PerspectiveCamera,
  PlaneGeometry,
  Quaternion,
  Scene,
  Sprite,
  SpriteMaterial,
  Vector3,
  WebGLRenderer,
  type Texture,
} from "../../index.ts";
import { alike, dice, draw } from "./alike.ts";
import { near, type Checks } from "./frame.ts";

/** A picture with a hole in the middle, and no two corners alike. */
function badge(): Texture {
  const data = new Uint8Array(16 * 16 * 4);
  for (let i = 0; i < 256; i++) {
    const [x, y] = [i % 16, i >> 4];
    data.set([x * 16, y * 16, 255 - x * 8, Math.hypot(x - 7.5, y - 7.5) < 3 ? 0 : 255], i * 4);
  }
  const map = new DataTexture(data, 16, 16);
  map.needsUpdate = true;
  return map;
}

const NOTHING = (): void => {};
const map = badge();

/** Sprites of every sort in front of a camera that looks at them from the side. */
class World {
  readonly scene = new Scene();
  readonly camera = new PerspectiveCamera(50, 1, 0.1, 60);
  readonly sprites: Sprite[] = [];

  constructor(seed: number) {
    const roll = dice(seed);
    this.scene.fog = new Fog(0x335577, 8, 30);
    this.camera.position.set(9, 6, 14);
    this.camera.lookAt(0, 0, 0);
    this.camera.updateMatrixWorld();
    const color = (): Color => new Color(roll(), roll(), roll());
    const coats = Array.from({ length: 12 }, (_, i) => {
      const material = new SpriteMaterial({ color: color(), rotation: i % 4 ? roll() * 6 : 0, opacity: 0.4 + roll() * 0.6, depthWrite: i % 2 === 0 });
      if (i % 3) material.map = map;
      if (i % 5 === 1) material.alphaTest = 0.3;
      if (i % 6 === 5) material.sizeAttenuation = false;
      return material;
    });
    for (let i = 0; i < 160; i++) {
      const material = coats[i % coats.length]!;
      const sprite = new Sprite(material);
      sprite.position.set((roll() - 0.5) * 13, (roll() - 0.5) * 13, (roll() - 0.5) * 10);
      sprite.scale.set(0.5 + roll() * 2, 0.5 + roll() * 2, 1).multiplyScalar(material.sizeAttenuation ? 1 : 0.05);
      if (i % 7 === 3) sprite.scale.x *= -1;
      if (i % 4 === 1) sprite.center.set(0.5, 0);
      if (i % 9 === 2) sprite.center.set(roll(), roll());
      this.scene.add(sprite);
      this.sprites.push(sprite);
    }
  }

  /** The same world with rectangles that somebody has turned towards the camera. */
  byHand(): { scene: Scene; camera: PerspectiveCamera } {
    const scene = new Scene();
    scene.fog = this.scene.fog;
    for (const { material: m, center, position, scale } of this.sprites) {
      const { color, opacity, depthWrite, alphaTest } = m;
      const material = new MeshBasicMaterial({ color, map: m.map, opacity, depthWrite, alphaTest, transparent: true, side: DoubleSide });
      const mesh = new Mesh(new PlaneGeometry().translate(0.5 - center.x, 0.5 - center.y, 0), material);
      mesh.position.copy(position);
      mesh.quaternion.copy(this.camera.quaternion).multiply(new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), m.rotation));
      // Seen in a mirror, a sprite is still what it was.
      mesh.scale.set(Math.abs(scale.x), scale.y, 1);
      if (!m.sizeAttenuation) mesh.scale.multiplyScalar(-position.clone().applyMatrix4(this.camera.matrixWorldInverse).z);
      scene.add(mesh);
    }
    return { scene, camera: this.camera };
  }
}

export default {
  "sprites look like rectangles that somebody has turned towards the camera": async ({ canvas }) => {
    const renderer = new WebGLRenderer({ canvas });
    for (const seed of [1, 2, 3]) {
      const world = new World(seed);
      alike(await draw(renderer, world), await draw(renderer, world.byHand()), `World ${seed}`);
    }
  },

  "so they do when each is drawn by itself, and after they have changed": async ({ canvas }) => {
    const renderer = new WebGLRenderer({ canvas });
    const world = new World(4);
    await draw(renderer, world);
    for (const [i, sprite] of world.sprites.entries()) {
      if (i < 12) {
        sprite.material.rotation += 1;
        sprite.material.color.setHSL(i / 12, 0.8, 0.5);
      }
      if (i % 3 === 0) sprite.center.set(0.1, 0.8);
      if (i % 3 === 1) sprite.scale.y *= 1.5;
    }
    alike(await draw(renderer, world), await draw(renderer, world.byHand()), "After the changes");
    for (const sprite of world.sprites) sprite.onBeforeRender = NOTHING;
    alike(await draw(renderer, world), await draw(renderer, world.byHand()), "One by one");
  },

  "thousands of sprites are drawn with one call": ({ canvas }) => {
    const renderer = new WebGLRenderer({ canvas });
    const scene = new Scene();
    const camera = new PerspectiveCamera(50, 1, 0.1, 100);
    camera.position.z = 20;
    const coats = Array.from({ length: 30 }, (_, i) => new SpriteMaterial({ map, color: i * 5000, rotation: i }));
    for (let i = 0; i < 3000; i++) {
      const sprite = new Sprite(coats[i % 30]);
      sprite.position.set((i % 50) / 5 - 5, Math.floor(i / 50) / 6 - 5, (i % 7) - 3);
      sprite.center.y = (i % 3) / 2;
      scene.add(sprite);
    }
    renderer.render(scene, camera);
    const { calls, things, triangles } = renderer.info.render;
    near([calls, things, triangles], [1, 3000, 6000], 0, "Calls, sprites and triangles");
  },
} satisfies Checks;

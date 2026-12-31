import {
  BoxGeometry,
  defaultLook,
  DepthTexture,
  FloatType,
  Mesh,
  MeshBasicMaterial,
  PerspectiveCamera,
  PlaneGeometry,
  PointLight,
  Raycaster,
  Scene,
  SpotLight,
  Vector2,
  Vector3,
  WebGLRenderer,
  WebGLRenderTarget,
} from "../../index.ts";
import { createMist } from "../../azula/mist.ts";
import type { Checks } from "./frame.ts";

const SIZE = 64;
const THICK = 0.1;
const HIGH = 5;

/** The light that hangs in the air of a scene, without the scene. It drifts in wisps, so it is the middle of many moments. */
function air(renderer: WebGLRenderer, scene: Scene, camera: PerspectiveCamera, mist = THICK, moments = 120): Float32Array {
  const depthTexture = new DepthTexture(SIZE, SIZE, FloatType);
  const target = new WebGLRenderTarget(SIZE, SIZE, { depthTexture });
  const seen = new WebGLRenderTarget(SIZE, SIZE, { type: FloatType });
  const { elements } = camera.projectionMatrix;
  const painter = createMist(renderer, {
    tDepth: { value: depthTexture },
    uNearFar: { value: new Vector2(camera.near, camera.far) },
    uInvProj: { value: new Vector2(1 / elements[0]!, 1 / elements[5]!) },
  });
  const all = new Float32Array(SIZE * SIZE * 4);
  const once = new Float32Array(SIZE * SIZE * 4);
  for (let i = 0; i < moments; i++) {
    renderer.setRenderTarget(target);
    renderer.render(scene, camera);
    if (!painter.draw(camera, seen, { ...defaultLook(), mist, mistHeight: HIGH }, i * 41.7, 1)) break;
    renderer.readRenderTargetPixels(seen, 0, 0, SIZE, SIZE, once);
    for (let k = 0; k < all.length; k++) all[k]! += once[k]! / moments;
  }
  renderer.setRenderTarget(null);
  for (const it of [target, seen, depthTexture]) it.dispose();
  return all;
}

/** The same, added up in many small steps on every line of sight as far as the wall, or the `board` that throws a shadow. */
function byHand(camera: PerspectiveCamera, lamp: PointLight, wall: number, board?: Mesh): Float32Array {
  const all = new Float32Array(SIZE * SIZE);
  const to = new Vector3();
  const p = new Vector3();
  const way = new Vector3();
  const ray = new Raycaster();
  const steps = 400;
  camera.updateMatrixWorld();
  for (let y = 0; y < SIZE; y++)
    for (let x = 0; x < SIZE; x++) {
      to.set(((x + 0.5) / SIZE) * 2 - 1, ((y + 0.5) / SIZE) * 2 - 1, 0.5)
        .unproject(camera)
        .sub(camera.position)
        .normalize();
      ray.far = wall / -to.z;
      ray.set(camera.position, to);
      const end = (board && ray.intersectObject(board)[0]?.distance) ?? ray.far;
      for (let i = 0; i < steps; i++) {
        p.copy(camera.position).addScaledVector(to, ((i + 0.5) / steps) * end);
        way.copy(lamp.position).sub(p);
        const away = way.length();
        if (away > lamp.distance) continue;
        if (board) {
          ray.far = away;
          ray.set(p, way.clone().divideScalar(away));
          if (ray.intersectObject(board).length) continue;
        }
        const forward = way.dot(to) / away;
        const phase = 0.84 / (1.16 - 0.8 * forward) ** 1.5 / (4 * Math.PI);
        const window = (1 - (away / lamp.distance) ** 4) ** 2;
        all[y * SIZE + x]! += ((lamp.intensity * window * phase * THICK * Math.exp(-Math.max(p.y, 0) / HIGH)) / (away * away + 0.01)) * (end / steps);
      }
    }
  return all;
}

/** The middle of each field of 8 by 8 points. */
const fields = (all: Float32Array, stride: number): number[] =>
  Array.from({ length: 64 }, (_, n) => {
    let sum = 0;
    for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) sum += all[(((n >> 3) * 8 + y) * SIZE + (n & 7) * 8 + x) * stride]!;
    return sum / 64;
  });

function compare(renderer: WebGLRenderer, scene: Scene, camera: PerspectiveCamera, lamp: PointLight, wall: number, board?: Mesh): void {
  const seen = fields(air(renderer, scene, camera), 4);
  const right = fields(byHand(camera, lamp, wall, board), 1);
  const most = Math.max(...right);
  let sum = 0;
  let whole = 0;
  for (let i = 0; i < 64; i++) {
    sum += seen[i]!;
    whole += right[i]!;
    const off = Math.abs(seen[i]! - right[i]!);
    if (off > 0.18 * right[i]! + 0.02 * most) throw new Error(`Field ${i}: ${seen[i]!.toFixed(4)} instead of ${right[i]!.toFixed(4)}.`);
  }
  if (Math.abs(sum / whole - 1) > 0.08) throw new Error(`All in all it is ${(sum / whole).toFixed(3)} times as much light as it should be.`);
}

/** Someone at a height of 1.5 looks at a black wall 9 away. */
function room(): { scene: Scene; camera: PerspectiveCamera } {
  const scene = new Scene();
  const camera = new PerspectiveCamera(70, 1, 0.1, 50);
  camera.position.y = 1.5;
  const wall = new Mesh(new PlaneGeometry(60, 60), new MeshBasicMaterial({ color: 0 }));
  wall.position.z = -9;
  scene.add(wall);
  return { scene, camera };
}

export default {
  "the air around a lamp glows as much as all the light that it sends to the eye": ({ canvas }) => {
    const renderer = new WebGLRenderer({ canvas });
    for (const [x, y, z, far] of [
      [0.5, 2, -5, 12],
      [-2, 0.4, -3, 5],
      [0.3, 1.8, 1.5, 9],
    ] as const) {
      const { scene, camera } = room();
      const lamp = new PointLight(0xffffff, 40, far);
      lamp.position.set(x, y, z);
      scene.add(lamp);
      compare(renderer, scene, camera, lamp, 9);
    }
  },

  "behind a thing the air is dark, for whoever looks from the side": ({ canvas }) => {
    const renderer = new WebGLRenderer({ canvas });
    const { scene, camera } = room();
    const lamp = new PointLight(0xffffff, 40, 14);
    lamp.position.set(-2.2, 1.6, -5);
    lamp.castShadow = true;
    lamp.shadow.camera.near = 0.1;
    const board = new Mesh(new BoxGeometry(0.1, 1.2, 2.4), new MeshBasicMaterial({ color: 0 }));
    board.position.set(-1.1, 1.6, -5);
    board.castShadow = true;
    scene.add(lamp, board);
    scene.updateMatrixWorld();
    compare(renderer, scene, camera, lamp, 9, board);
  },

  "what stands in front of the light hides it, and lamps add up": ({ canvas }) => {
    const renderer = new WebGLRenderer({ canvas });
    const { scene, camera } = room();
    const lamps = Array.from({ length: 5 }, (_, i) => {
      const lamp = i % 2 ? new SpotLight(0xffffff, 60, 10, 0.5, 0.4) : new PointLight(0xffffff, 12 + i, 8);
      lamp.position.set(i * 1.3 - 2.6, 1 + (i % 3) * 0.7, -4.5 - (i % 2));
      if (lamp instanceof SpotLight) lamp.target.position.set(lamp.position.x + 1, 0, lamp.position.z + 0.5);
      return lamp;
    });
    const total = new Float32Array(SIZE * SIZE * 4);
    for (const lamp of lamps) {
      const alone = room();
      alone.scene.add(lamp, ...(lamp instanceof SpotLight ? [lamp.target] : []));
      air(renderer, alone.scene, alone.camera, THICK, 1).forEach((n, i) => void (total[i]! += n));
    }
    scene.add(...lamps, ...lamps.flatMap((lamp) => (lamp instanceof SpotLight ? [lamp.target] : [])));
    const all = air(renderer, scene, camera, THICK, 1);
    let light = 0;
    for (let i = 0; i < all.length; i += 4) {
      light += all[i]!;
      if (Math.abs(all[i]! - total[i]!) > 0.001 + 0.01 * total[i]!) throw new Error(`Point ${i / 4}: ${all[i]} instead of ${total[i]}.`);
    }
    if (light < SIZE) throw new Error("There is hardly any light.");

    const screen = new Mesh(new PlaneGeometry(1, 3), new MeshBasicMaterial({ color: 0 }));
    screen.position.set(0, 1.5, -1);
    scene.add(screen);
    const less = air(renderer, scene, camera);
    screen.visible = false;
    const more = air(renderer, scene, camera);
    screen.visible = true;
    const middle = (SIZE / 2) * SIZE + SIZE / 2;
    // The air between the eye and the screen still glows a little.
    if (less[middle * 4]! > more[middle * 4]! * 0.1) throw new Error("The screen does not hide the light behind it.");
    if (Math.abs(less[(middle - SIZE / 2 + 2) * 4]! - more[(middle - SIZE / 2 + 2) * 4]!) > 0.001) throw new Error("The screen changes what is beside it.");
    if (air(renderer, scene, camera, 0, 1).some((n) => n > 0)) throw new Error("There is light in clear air.");
  },
} satisfies Checks;

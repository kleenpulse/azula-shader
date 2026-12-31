/** Glowing rectangles, and light that arrives from all around. */
import {
  Color,
  LinearSRGBColorSpace,
  LightProbe,
  Mesh,
  MeshLambertMaterial,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  OrthographicCamera,
  PlaneGeometry,
  PointLight,
  RectAreaLight,
  Scene,
  SphereGeometry,
  Vector3,
  WebGLRenderer,
  type Material,
} from "../../index.ts";
import { near, pixel, type Checks } from "./frame.ts";

/** Looks at a square of four by four from above, as steeply as `lean` says. */
function room(canvas: HTMLCanvasElement, material: Material, lean = 0) {
  const renderer = new WebGLRenderer({ canvas });
  renderer.outputColorSpace = LinearSRGBColorSpace;
  const camera = new OrthographicCamera(-2, 2, 2, -2, 0.1, 100);
  camera.position.set(0, -Math.sin(lean) * 20, Math.cos(lean) * 20);
  camera.lookAt(0, 0, 0);
  camera.updateMatrixWorld();
  const scene = new Scene();
  scene.add(new Mesh(new PlaneGeometry(40, 40), material));
  /** Which place on the ground is seen at a point of the picture. */
  const place = (x: number, y: number): Vector3 => new Vector3(((x + 0.5) / 64) * 4 - 2, (((y + 0.5) / 64) * 4 - 2) / Math.cos(lean), 0);
  return { renderer, gl: renderer.getContext() as WebGL2RenderingContext, camera, scene, place, eye: new Vector3(0, -Math.sin(lean), Math.cos(lean)) };
}

/** What arrives at a place on the ground from every point of a light, one after the other, times what `sent` says of its direction. */
function sum(light: RectAreaLight, place: Vector3, sent: (way: Vector3) => number, steps = 300): number {
  light.updateWorldMatrix(true, false);
  const front = new Vector3(0, 0, -1).transformDirection(light.matrixWorld);
  const way = new Vector3();
  let all = 0;
  for (let i = 0; i < steps * steps; i++) {
    way.set((((i % steps) + 0.5) / steps - 0.5) * light.width, ((Math.floor(i / steps) + 0.5) / steps - 0.5) * light.height, 0);
    way.applyMatrix4(light.matrixWorld).sub(place);
    const far = way.length();
    way.divideScalar(far);
    const turned = -front.dot(way);
    if (turned > 0 && way.z > 0) all += (sent(way) * turned) / far ** 2;
  }
  return (all * light.width * light.height) / steps ** 2;
}
/** What rough metal sends from `way` to the eye, as in the shader of the engine, with the cosine. */
const metal =
  (roughness: number, eye: Vector3) =>
  (way: Vector3): number => {
    const a2 = roughness ** 4;
    const nh = new Vector3().addVectors(way, eye).normalize().z;
    const hidden = way.z * Math.sqrt(a2 + (1 - a2) * eye.z ** 2) + eye.z * Math.sqrt(a2 + (1 - a2) * way.z ** 2);
    return ((a2 / (Math.PI * (nh * nh * (a2 - 1) + 1) ** 2)) * 0.5 * way.z) / hidden;
  };
/** How much of light from everywhere that is. The engine gives back what is lost between the facets. */
function whole(sent: (way: Vector3) => number): number {
  let all = 0;
  const steps = 400;
  for (let i = 0; i < steps * steps; i++) {
    const z = ((i % steps) + 0.5) / steps;
    const [r, turn] = [Math.sqrt(1 - z * z), (Math.floor(i / steps) / steps) * 2 * Math.PI];
    all += sent(new Vector3(r * Math.cos(turn), r * Math.sin(turn), z));
  }
  return (all * 2 * Math.PI) / steps ** 2;
}
const PLACES = [
  [10, 12],
  [32, 32],
  [50, 20],
  [40, 55],
  [20, 45],
] as const;

/** In front of the ground, beside it, and half below it. */
const lights = (): RectAreaLight[] => {
  const all = [new RectAreaLight(0xffffff, 1, 2, 1), new RectAreaLight(0xffffff, 2, 3, 1.5), new RectAreaLight(0xffffff, 1.5, 4, 3)];
  all[0]!.position.set(0.5, 0.4, 1.5);
  all[0]!.lookAt(0, 0, 0);
  all[1]!.position.set(-3, 1, 0.8);
  all[1]!.lookAt(0, 0, 0.5);
  all[2]!.position.set(0, 3.2, 0.3);
  all[2]!.rotation.set(Math.PI / 2 + 0.2, 0.3, 0.4, "XYZ");
  all[2]!.lookAt(0.3, 0, 0.2);
  return all;
};

export default {
  "a matt surface gets from a glowing rectangle what all its points give together": ({ canvas }) => {
    const { renderer, gl, scene, camera, place } = room(canvas, new MeshPhysicalMaterial({ roughness: 1, specularIntensity: 0 }));
    lights().forEach((light, i) => {
      scene.add(light);
      renderer.render(scene, camera);
      for (const [x, y] of PLACES) {
        const wanted = (sum(light, place(x, y), (way) => way.z / Math.PI) * light.intensity * 255) as number;
        near([pixel(gl, x, y)[0]!], [wanted], 0.8, `Light ${i} at ${x}, ${y}`);
      }
      light.removeFromParent();
    });
  },
  "rough metal mirrors a glowing rectangle as all its points together": ({ canvas }) => {
    for (const roughness of [0.35, 0.6, 0.9]) {
      const { renderer, gl, scene, camera, place, eye } = room(canvas, new MeshStandardMaterial({ roughness, metalness: 1 }), 0.7);
      const sent = metal(roughness, eye);
      const share = whole(sent);
      lights().forEach((light, i) => {
        light.intensity = 0.6;
        scene.add(light);
        renderer.render(scene, camera);
        for (const [x, y] of PLACES) {
          const wanted = (sum(light, place(x, y), sent) * light.intensity * 255) / share;
          // The changed cosine is not quite the lobe, and that is as near as it comes.
          near([pixel(gl, x, y)[0]!], [Math.min(wanted, 255)], 10, `Light ${i} at ${x}, ${y} on a roughness of ${roughness}`);
        }
        light.removeFromParent();
      });
    }
  },
  "a small rectangle far away is a lamp like any other": ({ canvas }) => {
    const { renderer, gl, scene, camera } = room(
      canvas,
      new MeshPhysicalMaterial({ color: 0xff8844, roughness: 0.5, metalness: 0.3, clearcoat: 0.6, clearcoatRoughness: 0.4 }),
      0.5,
    );
    const area = new RectAreaLight(0xffeedd, 6000, 0.2, 0.1);
    area.position.set(1, 6, 7);
    area.lookAt(0, 0, 0);
    const lamp = new PointLight(0xffeedd, 6000 * 0.2 * 0.1);
    lamp.position.copy(area.position);
    const look = (light: PointLight | RectAreaLight): number[][] => {
      scene.add(light);
      renderer.render(scene, camera);
      light.removeFromParent();
      return PLACES.map(([x, y]) => pixel(gl, x, y));
    };
    const [one, other] = [look(area), look(lamp)];
    one.forEach((colour, i) => near(colour, other[i]!, 4, `At ${PLACES[i]}`));
    if (other[1]![0]! < 40) throw new Error("It is too dark to say anything.");
  },
  "it shines to one side, and only on what can be lit by it": ({ canvas }) => {
    const { renderer, gl, scene, camera } = room(canvas, new MeshStandardMaterial({ roughness: 0.4 }));
    const light = new RectAreaLight(0xffffff, 5, 2, 2);
    light.position.set(0, 0, 1);
    light.lookAt(0, 0, 0);
    scene.add(light);
    const middle = (): number => (renderer.render(scene, camera), pixel(gl, 32, 32)[1]!);
    if (middle() < 100) throw new Error("Nothing is lit before it.");
    light.lookAt(0, 0, 5);
    near([middle()], [0], 0, "Behind it");
    light.lookAt(0, 0, 0);
    (scene.children[0] as Mesh).material = new MeshLambertMaterial();
    near([middle()], [0], 0, "On a material that knows nothing of it");
    // How large it is does not depend on the scale.
    (scene.children[0] as Mesh).material = new MeshStandardMaterial({ roughness: 1 });
    const before = middle();
    light.scale.setScalar(3);
    near([middle()], [before], 0, "Three times as large");
    light.power = 5 * 4 * Math.PI;
    near([light.intensity], [5], 1e-9, "Its strength");
  },
  "a probe lights each side with what arrives there": ({ canvas }) => {
    const renderer = new WebGLRenderer({ canvas });
    renderer.outputColorSpace = LinearSRGBColorSpace;
    const gl = renderer.getContext() as WebGL2RenderingContext;
    const probe = new LightProbe(undefined, 0.8);
    probe.sh.coefficients.forEach((wave, i) => wave.set(0.9 - i * 0.05, Math.sin(i) * 0.2, 0.1 + i * 0.03).multiplyScalar(i ? 0.5 : 1));
    const ball = new Mesh(new SphereGeometry(1, 64, 48), new MeshLambertMaterial({ color: new Color(1, 1, 1) }));
    const scene = new Scene();
    scene.add(ball, probe);
    const camera = new OrthographicCamera(-1, 1, 1, -1, 0.1, 10);
    camera.position.set(2, 1, 2);
    camera.lookAt(0, 0, 0);
    renderer.render(scene, camera);
    for (const [x, y] of [
      [32, 32],
      [15, 40],
      [45, 20],
      [30, 52],
    ] as const) {
      const [a, b] = [((x + 0.5) / 64) * 2 - 1, ((y + 0.5) / 64) * 2 - 1];
      const normal = new Vector3(a, b, Math.sqrt(1 - a * a - b * b)).transformDirection(camera.matrixWorld);
      const light = probe.sh.getIrradianceAt(normal, new Vector3()).multiplyScalar((0.8 / Math.PI) * 255);
      near(
        pixel(gl, x, y).slice(0, 3),
        light.toArray().map((n) => Math.max(0, n)),
        2,
        `At ${x}, ${y}`,
      );
    }
  },
} satisfies Checks;

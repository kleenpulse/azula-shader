/**
 * Every kind of surface, compared with colours that three.js r188 gives in the same scene. A scene is told which engine it is for, so the
 * same words have run there: whoever adds one takes the colours from there as well.
 */
import * as Azula from "../../index.ts";
import { alike, dice, draw } from "./alike.ts";
import { near, pixel, type Checks } from "./frame.ts";
import { COLOURS } from "./surfaces-colours.ts";

type Engine = typeof Azula;
type Make = (T: Engine) => Azula.Material;

/** A small picture: `at` says how bright each point is, from 0 to 1, and perhaps how solid. */
export function picture(T: Engine, at: (x: number, y: number) => number[], size = 32): Azula.Texture {
  const data = new Uint8Array(size * size * 4);
  for (let i = 0; i < size * size; i++)
    data.set(
      [...at((i % size) / size, Math.floor(i / size) / size), 1].slice(0, 4).map((n) => Math.round(n * 255)),
      i * 4,
    );
  const map = new T.DataTexture(data, size, size);
  map.wrapS = map.wrapT = T.RepeatWrapping;
  map.magFilter = map.minFilter = T.LinearFilter;
  map.needsUpdate = true;
  return map;
}
/** Between white and black, and with `clear` between solid and as clear as that. */
const waves = (T: Engine, clear = 1): Azula.Texture =>
  picture(T, (x, y) => {
    const high = 0.5 + 0.5 * Math.sin(x * 4 * Math.PI) * Math.cos(y * 4 * Math.PI);
    return [high, high, high, clear + (1 - clear) * high];
  });
const dents = (T: Engine): Azula.Texture => picture(T, (x, y) => [0.5 + 0.3 * Math.cos(x * 6 * Math.PI), 0.5 + 0.3 * Math.cos(y * 6 * Math.PI), 0.9]);
/** Six walls, each in a colour of its own, with a lighter corner. */
function room(T: Engine, mapping: Azula.Mapping = T.CubeReflectionMapping): Azula.Texture {
  const walls = ["#a33", "#3a3", "#33a", "#aa3", "#3aa", "#a3a"].map((colour) => {
    const canvas = Object.assign(document.createElement("canvas"), { width: 32, height: 32 });
    const pen = canvas.getContext("2d")!;
    pen.fillStyle = colour;
    pen.fillRect(0, 0, 32, 32);
    pen.fillStyle = "#eee";
    pen.fillRect(0, 0, 16, 12);
    return canvas;
  });
  const cube = new T.CubeTexture(walls as unknown as ConstructorParameters<typeof Azula.CubeTexture>[0]);
  cube.mapping = mapping;
  cube.colorSpace = T.SRGBColorSpace;
  cube.needsUpdate = true;
  return cube;
}

const amber = 0xcc8844;
// prettier-ignore
export const SURFACES: Record<string, Make> = {
  "a varnished one": (T) => new T.MeshPhongMaterial({ color: amber, specular: 0x88aaff, shininess: 12 }),
  "a varnished one with a picture of where it shines": (T) => new T.MeshPhongMaterial({ color: amber, specular: 0xffffff, shininess: 6, specularMap: waves(T) }),
  "a varnished one that mirrors a room": (T) => new T.MeshPhongMaterial({ color: amber, envMap: room(T), reflectivity: 0.7 }),
  "a dull one that mirrors a room a little": (T) => new T.MeshLambertMaterial({ color: amber, envMap: room(T), combine: T.MixOperation, reflectivity: 0.4 }),
  "a flat colour that mirrors a room": (T) => new T.MeshBasicMaterial({ color: 0x335577, envMap: room(T), combine: T.AddOperation, reflectivity: 0.5 }),
  "a glass ball": (T) => new T.MeshBasicMaterial({ envMap: room(T, T.CubeRefractionMapping), refractionRatio: 0.15 }),
  "a drawn one": (T) => new T.MeshToonMaterial({ color: amber }),
  "a drawn one in steps": (T) => {
    const gradientMap = picture(T, (x) => [0.2 + x, 0, 0], 4);
    gradientMap.magFilter = gradientMap.minFilter = T.NearestFilter;
    return new T.MeshToonMaterial({ color: amber, gradientMap });
  },
  "one that shows which way it looks": (T) => new T.MeshNormalMaterial(),
  "a painted ball": (T) => new T.MeshMatcapMaterial({ color: amber }),
  "one that takes its colours from a painted ball": (T) => new T.MeshMatcapMaterial({ matcap: picture(T, (x, y) => [x, y, 0.5]) }),
  "one with bumps": (T) => new T.MeshStandardMaterial({ color: amber, bumpMap: waves(T), bumpScale: 3 }),
  "one with bumps, from behind": (T) => new T.MeshPhongMaterial({ color: amber, bumpMap: waves(T), bumpScale: 3, side: T.BackSide }),
  "one that is lifted by a picture": (T) => new T.MeshNormalMaterial({ displacementMap: waves(T), displacementScale: -0.5, displacementBias: 0.1 }),
  "one with light painted on it": (T) => new T.MeshStandardMaterial({ color: amber, lightMap: waves(T), lightMapIntensity: 3 }),
  "a flat colour with painted light and crevices": (T) => new T.MeshBasicMaterial({ color: amber, lightMap: waves(T), lightMapIntensity: 4, aoMap: dents(T), aoMapIntensity: 0.6 }),
  "one whose picture says which way the thing itself looks": (T) => new T.MeshLambertMaterial({ color: amber, normalMap: dents(T), normalMapType: T.ObjectSpaceNormalMap }),
  "one with pictures of how strongly it mirrors": (T) => new T.MeshPhysicalMaterial({ color: 0x223344, roughness: 0.3, ior: 2, envMap: room(T), specularColorMap: dents(T), specularIntensityMap: waves(T, 0.2) }),
  "lacquer with bumps of its own": (T) => new T.MeshPhysicalMaterial({ color: amber, clearcoat: 0.9, clearcoatRoughness: 0.6, envMap: room(T), clearcoatNormalMap: dents(T), clearcoatNormalScale: new T.Vector2(0.5, 1), clearcoatMap: waves(T), clearcoatRoughnessMap: waves(T) }),
  "velvet": (T) => new T.MeshPhysicalMaterial({ color: 0x551122, sheen: 0.8, sheenColor: 0xffaacc, sheenRoughness: 0.4, envMap: room(T), sheenColorMap: dents(T), sheenRoughnessMap: waves(T, 0.5) }),
  "a soap bubble": (T) => new T.MeshPhysicalMaterial({ color: 0x334455, roughness: 0.3, metalness: 0.4, iridescence: 1, iridescenceIOR: 1.6, envMap: room(T), iridescenceMap: dents(T), iridescenceThicknessMap: waves(T), iridescenceThicknessMinimum: 200, iridescenceThicknessMaximum: 700 }),
  "brushed metal": (T) => new T.MeshPhysicalMaterial({ color: amber, roughness: 0.3, metalness: 1, anisotropy: 0.9, anisotropyRotation: 0.6, envMap: room(T) }),
  "metal that is brushed along the lines of a picture": (T) => new T.MeshPhysicalMaterial({ color: amber, roughness: 0.4, metalness: 0.8, anisotropy: 1, anisotropyMap: dents(T) }),
  "clay": (T) => new T.MeshPhysicalMaterial({ color: amber, roughness: 0.8, diffuseRoughness: 1, envMap: room(T) }),
  "clay that is polished here and there": (T) => new T.MeshPhysicalMaterial({ color: 0xeeddcc, metalness: 0.3, roughness: 0.6, diffuseRoughness: 0.9, diffuseRoughnessMap: waves(T) }),
  "a road sign": (T) => new T.MeshPhysicalMaterial({ color: amber, roughness: 0.35, metalness: 0.5, retroreflectivity: 0.8, envMap: room(T) }),
  "brushed metal that shines back": (T) => new T.MeshPhysicalMaterial({ color: amber, roughness: 0.3, metalness: 0.7, anisotropy: 0.8, retroreflectivity: 0.6, diffuseRoughness: 0.5, envMap: room(T) }),
};

/** A ball and a box, half in front of each other, in the light of a sun, a sky and a lamp. */
export function stage(T: Engine, make: Make): { scene: Azula.Scene; camera: Azula.PerspectiveCamera } {
  const scene = new T.Scene();
  const material = make(T);
  const ball = new T.Mesh(new T.SphereGeometry(1, 48, 32), material);
  ball.position.x = -0.5;
  const box = new T.Mesh(new T.BoxGeometry(1.3, 1.3, 1.3), material);
  box.position.set(0.8, -0.2, 0.3);
  box.rotation.set(0.5, 0.7, 0.1);
  const sun = new T.DirectionalLight(0xffeedd, 2.5);
  sun.position.set(2, 3, 4);
  const lamp = new T.PointLight(0x88aaff, 12, 20);
  lamp.position.set(-2, 0, 2);
  scene.add(ball, box, sun, lamp, new T.HemisphereLight(0x8899aa, 0x443322, 1));
  const camera = new T.PerspectiveCamera(40, 1, 0.1, 50);
  camera.position.set(0, 0.5, 4.4);
  camera.lookAt(0, 0, 0);
  return { scene, camera };
}
/** Three points on the ball and three on the box. */
export const POINTS = [[14, 38], [24, 46], [26, 24], [44, 34], [50, 24], [40, 20]] as const; // prettier-ignore

/** One point of this one lies where two colours of the room run into each other. There three.js itself is 5 apart from one card to another. */
const BLURRED = "a flat colour that mirrors a room";

const checks: Checks = {};
for (const [name, make] of Object.entries(SURFACES))
  checks[`${name} looks as it does in three.js`] = ({ canvas }) => {
    const renderer = new Azula.WebGLRenderer({ canvas, antialias: false });
    const { scene, camera } = stage(Azula, make);
    renderer.render(scene, camera);
    const colours = POINTS.map(([x, y]) => pixel(renderer.getContext() as WebGL2RenderingContext, x, y).slice(0, 3));
    near(colours.flat(), COLOURS[name]!, name === BLURRED ? 5 : 2, name);
  };

/** Many things, each with numbers of its own. `alone` has every one of them drawn by itself, so none of them looks anything up in a table. */
function crowd(alone: boolean): { scene: Azula.Scene; camera: Azula.PerspectiveCamera } {
  const { scene, camera } = stage(Azula, () => new Azula.MeshBasicMaterial({ color: 0x222222 }));
  const roll = dice(5);
  const [height, light] = [waves(Azula), dents(Azula)];
  const shapes = [new Azula.SphereGeometry(0.3, 24, 16), new Azula.BoxGeometry(0.45, 0.45, 0.45)];
  const { MeshPhongMaterial, MeshToonMaterial, MeshMatcapMaterial, MeshStandardMaterial, MeshLambertMaterial, MeshPhysicalMaterial } = Azula;
  for (let i = 0; i < 128; i++) {
    const color = new Azula.Color(roll(), roll(), roll());
    const [a, b, c] = [roll(), roll(), roll()];
    const material = [
      () => new MeshPhongMaterial({ color, specular: new Azula.Color(a, b, c), shininess: 2 + a * 60 }),
      () => new MeshToonMaterial({ color, emissive: new Azula.Color(0, a * 0.2, 0) }),
      () => new MeshMatcapMaterial({ color, bumpMap: height, bumpScale: a * 4 }),
      () => new MeshStandardMaterial({ color, lightMap: light, lightMapIntensity: a * 3, bumpMap: height, bumpScale: b * 4 - 2 }),
      () => new MeshLambertMaterial({ color, displacementMap: height, displacementScale: a * 0.4, displacementBias: b * 0.2 - 0.1 }),
      () => new MeshPhysicalMaterial({ color, sheen: a, sheenColor: new Azula.Color(1, b, c), sheenRoughness: 0.2 + b * 0.8 }),
      () => new MeshPhysicalMaterial({ color, roughness: b, iridescence: a, iridescenceIOR: 1.2 + c, iridescenceThicknessMaximum: 200 + b * 500 }),
      () => new MeshPhysicalMaterial({ color, roughness: 0.2 + b * 0.8, diffuseRoughness: a, retroreflectivity: c }),
      () =>
        new MeshPhysicalMaterial({
          ...{ color, roughness: 0.3, metalness: a, anisotropy: b, anisotropyRotation: c * 6 },
          ...{ clearcoat: 1, clearcoatNormalMap: light, clearcoatNormalScale: new Azula.Vector2(a, b) },
        }),
    ][i % 9]!();
    const thing = new Azula.Mesh(shapes[Math.floor(i / 9) % 2]!, material);
    thing.position.set((i % 12) * 0.3 - 1.6, Math.floor(i / 12) * 0.3 - 1.4, 0.6 + roll());
    thing.rotation.set(roll() * 6, roll() * 6, 0);
    scene.add(thing);
  }
  for (let i = 0; i < 12; i++) {
    const shape = new Azula.BufferGeometry().setFromPoints([new Azula.Vector3(-2, i * 0.3 - 1.7, 1.8), new Azula.Vector3(2, i * 0.3 - 1.5, 1.8)]);
    shape.setAttribute("lineDistance", new Azula.BufferAttribute(new Float32Array([0, 4]), 1));
    scene.add(
      new Azula.Line(shape, new Azula.LineDashedMaterial({ color: 0xffffff, dashSize: 0.1 + roll() * 0.3, gapSize: 0.1 + roll() * 0.2, scale: 1 + roll() })),
    );
  }
  if (alone) scene.traverse((thing) => void (thing.onBeforeRender = () => {}));
  return { scene, camera };
}
checks["surfaces that differ in their numbers look the same drawn together as one by one"] = async ({ canvas }) => {
  const renderer = new Azula.WebGLRenderer({ canvas, antialias: false });
  const together = await draw(renderer, crowd(false));
  const orders = renderer.info.render.calls;
  alike(together, await draw(renderer, crowd(true)), "together and one by one");
  if (orders > 30) throw new Error(`${orders} orders were needed to draw them together.`);
};

checks["a floor that shows only shadows is as dark as the shadow says, and clear elsewhere"] = ({ canvas }) => {
  const renderer = new Azula.WebGLRenderer({ canvas, antialias: false, alpha: true });
  renderer.shadowMap.enabled = true;
  const scene = new Azula.Scene();
  const block = new Azula.Mesh(new Azula.BoxGeometry(1, 1, 1), new Azula.MeshBasicMaterial({ colorWrite: false, depthWrite: false }));
  block.position.z = 1;
  block.castShadow = true;
  const floor = new Azula.Mesh(new Azula.PlaneGeometry(4, 4), new Azula.ShadowMaterial({ color: 0xffffff, opacity: 0.5 }));
  floor.receiveShadow = true;
  scene.add(block, floor);
  const camera = new Azula.OrthographicCamera(-2, 2, 2, -2, 0.1, 10);
  camera.position.z = 5;
  const gl = renderer.getContext() as WebGL2RenderingContext;
  const look = (light: Azula.DirectionalLight | Azula.SpotLight): void => {
    light.position.set(0, 0, 4);
    light.castShadow = true;
    scene.add(light);
    renderer.render(scene, camera);
    near(pixel(gl, 32, 32).slice(3), [128], 2, `the middle of the shadow of a ${light.type}`);
    near(pixel(gl, 8, 32), [0, 0, 0, 0], 0, `beside the shadow of a ${light.type}`);
    light.removeFromParent();
  };
  look(new Azula.DirectionalLight(0xffffff, 3));
  look(new Azula.SpotLight(0xffffff, 60, 20, 0.9));
};

checks["what is lifted by a picture throws a larger shadow, as soon as it is lifted higher"] = ({ canvas }) => {
  const renderer = new Azula.WebGLRenderer({ canvas, antialias: false });
  renderer.shadowMap.enabled = true;
  const scene = new Azula.Scene();
  const white = picture(Azula, () => [1, 1, 1], 4);
  // Nothing is seen of the ball itself.
  const lifted = new Azula.MeshLambertMaterial({ displacementMap: white, displacementScale: 0, colorWrite: false, depthWrite: false });
  const ball = new Azula.Mesh(new Azula.SphereGeometry(0.4, 24, 16), lifted);
  ball.position.z = 1.5;
  ball.castShadow = true;
  const floor = new Azula.Mesh(new Azula.PlaneGeometry(4, 4), new Azula.MeshLambertMaterial());
  floor.receiveShadow = true;
  const sun = new Azula.DirectionalLight(0xffffff, 3);
  sun.position.set(0, 0, 5);
  sun.castShadow = true;
  scene.add(ball, floor, sun);
  const camera = new Azula.OrthographicCamera(-2, 2, 2, -2, 0.1, 10);
  camera.position.z = 5;
  const width = (): number => {
    renderer.render(scene, camera);
    let count = 0;
    for (let x = 0; x < 64; x++) if (pixel(renderer.getContext() as WebGL2RenderingContext, x, 32)[0]! < 128) count++;
    return count;
  };
  near([width()], [13], 2, "the shadow of a ball of 0.4");
  lifted.displacementScale = 0.5;
  near([width()], [29], 2, "the shadow of the same ball lifted by 0.5");
  lifted.displacementBias = -0.3;
  near([width()], [19], 2, "the shadow of the same ball let down by 0.3");
  lifted.displacementMap = null;
  near([width()], [13], 2, "its shadow without the picture");
};

export default checks;

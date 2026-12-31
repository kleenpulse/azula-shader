import {
  aim,
  bake,
  CameraTrack,
  Color,
  createMirror,
  CylinderGeometry,
  damp,
  defaultLook,
  DoubleSide,
  EquirectangularReflectionMapping,
  FogExp2,
  HemisphereLight,
  InstancedMesh,
  lerp,
  Matrix4,
  Mesh,
  PerspectiveCamera,
  PlaneGeometry,
  PointLight,
  Quaternion,
  range,
  rng,
  Scene,
  smooth,
  SpotLight,
  Vector3,
  wander,
  type SceneFactory,
} from "../../index.ts";
import { createFlames, type Hearth } from "./flames.ts";
import { noiseBlock } from "./noise.ts";
import { bowlShape, columnShape, lumpShape } from "./shapes.ts";
import { createSparks } from "./sparks.ts";
import { bronze, coal, column, floor, wall } from "./stuff.ts";

const turn = (degrees: number, radius: number, y = 0) => {
  const a = (degrees * Math.PI) / 180;
  return new Vector3(Math.sin(a) * radius, y, Math.cos(a) * radius);
};

/** The large bowl in the middle, and six small ones between the columns, in the order in which they catch fire. */
const MIDDLE: Hearth = { at: new Vector3(0, 1.14, 0), radius: 0.62 };
const RING: Hearth[] = [0, 1, 2, 3, 4, 5].map((i) => ({ at: turn(-5 - 60 * (i + 1) + 360, 5.3, 0.65), radius: 0.35 }));
const HEARTHS = [MIDDLE, ...RING];
/** A spark needs so many seconds from one fire to the next, and is followed by the next one after so many. */
const FLIGHT = 0.8;
const STEP = 1.05;

const ORANGE = new Color(1, 0.4, 0.1);
const BLUE = new Color(0.13, 0.36, 1);
const NIGHT = new Color(0.3, 0.42, 0.7);

export const hall: SceneFactory = ({ renderer, timeline }) => {
  const scene = new Scene();
  scene.background = new Color(0x000000);
  scene.fog = new FogExp2(0x020205, 0.03);
  const camera = new PerspectiveCamera(35, 16 / 9, 0.05, 60);
  const look = { ...defaultLook(), exposure: 1, bloom: 0.13, vignette: 0.35, aoRadius: 0.35 };
  const noise = noiseBlock(renderer);
  const uLife = { value: 0 };
  const uGlow = { value: 0 };

  // Bronze has to see something. This is the hall as a blur: dark, with a little light round the fire and from the open roof.
  const around = bake(
    renderer,
    256,
    128,
    "void main() { float high = (vUv.y - 0.5) * 2.0; gl_FragColor = vec4(vec3(0.9, 0.95, 1.0) * (0.05 + 0.5 * exp(-high * high * 30.0) + 1.6 * smoothstep(0.75, 1.0, high) + 0.25 * pow(vnoise(vec2(vUv.x * 12.0, 1.0)), 3.0)), 1.0); }",
    {},
    { repeat: false, mips: false },
  );
  around.mapping = EquirectangularReflectionMapping;
  scene.environment = around;

  const mirror = createMirror({ size: 600 });
  const ground = new Mesh(new PlaneGeometry(24, 24).rotateX(-Math.PI / 2), floor(noise, mirror));
  ground.receiveShadow = true;
  mirror.hide.push(ground);
  const round = new Mesh(new CylinderGeometry(10.8, 10.8, 11, 120, 1, true).translate(0, 5.5, 0), wall(noise));
  round.material.side = DoubleSide;
  round.receiveShadow = true;
  scene.add(ground, round);

  const place = new Matrix4();
  const columns = new InstancedMesh(columnShape(), column(noise), 12);
  for (let i = 0; i < 12; i++) columns.setMatrixAt(i, place.makeRotationY(((30 * i + 10) * Math.PI) / 180).setPosition(turn(30 * i + 10, 7.2)));
  columns.castShadow = columns.receiveShadow = true;
  const bowls = new InstancedMesh(bowlShape(), bronze(noise), HEARTHS.length);
  HEARTHS.forEach(({ at, radius }, i) => bowls.setMatrixAt(i, place.makeScale(radius, radius, radius).setPosition(at)));
  bowls.castShadow = bowls.receiveShadow = true;

  const random = rng(5);
  const PIECES = 74;
  const coals = new InstancedMesh(lumpShape(), coal(noise, uGlow, uLife), PIECES * HEARTHS.length);
  const quaternion = new Quaternion();
  for (const [h, { at, radius }] of HEARTHS.entries())
    for (let i = 0; i < PIECES; i++) {
      const r = Math.sqrt((i + 0.5) / PIECES) * 0.86;
      const a = i * 2.39996 + random() * 0.5;
      const size = radius * lerp(0.09, 0.15, random());
      quaternion.set(random() - 0.5, random() - 0.5, random() - 0.5, random() - 0.5).normalize();
      const where = new Vector3(Math.sin(a) * r, -0.17 + (1 - r * r) * 0.12 + random() * 0.07, Math.cos(a) * r).multiplyScalar(radius).add(at);
      coals.setMatrixAt(h * PIECES + i, place.compose(where, quaternion, new Vector3(size, size, size)));
    }
  coals.receiveShadow = true;
  scene.add(columns, bowls, coals);

  const flames = createFlames(noise, HEARTHS);
  const sparks = createSparks(new Vector3(0, MIDDLE.at.y - 0.06, 0));
  scene.add(flames.mesh, sparks.mesh);

  // A fire shines to all sides. Four lamps back to back make one that throws shadows everywhere but straight up and down.
  const lamps = [0, 1, 2, 3].map((i) => {
    const lamp = new SpotLight(0xffffff, 0, 24, (65 * Math.PI) / 180, 0.8, 2);
    lamp.castShadow = true;
    lamp.shadow.mapSize.set(1024, 1024);
    lamp.shadow.camera.near = 0.2;
    lamp.shadow.bias = -0.0012;
    lamp.shadow.normalBias = 0.02;
    lamp.shadow.radius = 3;
    scene.add(lamp, lamp.target);
    return { lamp, way: turn(i * 90 + 10, 1) };
  });
  const small = RING.map(({ at }) => {
    const lamp = new PointLight(BLUE, 0, 9, 2);
    lamp.position.copy(at).setY(at.y + 0.55);
    scene.add(lamp);
    return lamp;
  });
  const sky = new HemisphereLight(0x5b7196, 0x0a0908, 0);
  scene.add(sky);

  const track = new CameraTrack(timeline, [
    { beat: "spark", at: 0, pos: [0.62, 1.95, 1.35], look: [-0.12, 1.07, 0], fov: 30, focus: 1.62, aperture: 15 },
    { beat: "spark", at: 1, pos: [0.62, 1.95, 1.35], look: [-0.12, 1.07, 0], fov: 30, focus: 1.62, aperture: 15, hold: true },
    { beat: "air", at: 1, pos: [1.55, 1.32, 3.75], look: [-0.25, 1.95, 0], fov: 38, aperture: 1.2, hold: true },
    { beat: "blue", at: 1, pos: [-2.35, 1.02, 3.3], look: [-0.15, 2.0, 0], fov: 38, aperture: 1.2, hold: true },
    { beat: "ring", at: 0.35, pos: [-3.5, 2.5, 4.9], look: [0, 1.5, 0], fov: 46, aperture: 2 },
    { beat: "ring", at: 1, pos: [-3.75, 6.3, 5.35], look: [0.35, 0.35, -0.5], fov: 62, aperture: 0, hold: true },
    { beat: "name", at: 1, pos: [-3.35, 0.42, 4.78], look: [-1.35, 1.72, -0.95], fov: 46, focus: 5.7, aperture: 1, hold: true },
  ]);

  // The hand: it leans the flames, and a right click blows into them.
  let wind = 0;
  let blown = -1e3;
  const colour = new Color();

  return {
    scene,
    camera,
    look,
    update(f) {
      const { life } = f;
      const shot = track.at(f.T);
      aim(camera, shot, f);
      look.focus = shot.focus;
      look.aperture = shot.aperture;
      uLife.value = life;

      const air = smooth(range(f.p("air"), 0.12, 0.8));
      const heat = smooth(range(f.p("blue"), 0.2, 0.85));
      const gust = Math.exp(-Math.max(0, life - blown) * 1.4) * (life > blown ? 1 : 0);
      const breath = 1 + 0.07 * wander(life * 1.7, 1) + 0.05 * wander(life * 4.3, 2);
      const lit = air * lerp(0.9, 1, heat) * breath + gust * 0.55 * air;
      flames.feed(0, lit);
      flames.uniforms.uTime.value = life;
      flames.uniforms.uHeat.value = heat;
      wind = f.dt ? damp(wind, f.pointer.vx * 0.5, 3, f.dt) : wind;
      flames.uniforms.uWind.value.set(Math.cos(camera.rotation.y) * wind, -Math.sin(camera.rotation.y) * wind);
      uGlow.value = 0.17 + 0.02 * wander(life * 0.9, 4) + 9 * air;

      const shine = lit * (1 + 0.16 * wander(life * 7.1, 5) + 0.1 * wander(life * 13.7, 6));
      colour.lerpColors(ORANGE, BLUE, heat);
      for (const { lamp, way } of lamps) {
        lamp.color.copy(colour);
        lamp.intensity = shine * lerp(46, 74, heat) + 0.05;
        // The fire dances, and all the shadows with it.
        lamp.position.set(wander(life * 2.3, 7) * 0.07, MIDDLE.at.y + 0.55 + wander(life * 3.1, 8) * 0.08, wander(life * 2.6, 9) * 0.07);
        lamp.target.position.copy(lamp.position).add(way);
      }

      // One fire lights the next. The first spark flies as soon as the camera is on its way.
      const since = f.s("ring") - 1.6;
      const { uFrom, uTo, uFlight, uMany } = sparks.uniforms;
      const now = Math.min(RING.length - 1, Math.max(0, Math.floor(since / STEP)));
      const from = now ? RING[now - 1]! : MIDDLE;
      uFrom.value.copy(from.at).setY(from.at.y + from.radius * 0.7);
      uTo.value.copy(RING[now]!.at);
      uFlight.value = since > 0 ? (since - now * STEP) / FLIGHT : -1;
      let ring = 0;
      RING.forEach((_, i) => {
        const age = since - i * STEP - FLIGHT * 0.94;
        // It catches with a leap and settles down.
        const own = smooth(range(age, 0, 0.5)) * (1 + 0.5 * Math.exp(-Math.max(0, age) * 2.2)) * (1 + 0.09 * wander(life * 2.1, 20 + i));
        flames.feed(i + 1, own * 0.95);
        small[i]!.intensity = own * 13 * (1 + 0.14 * wander(life * 8.3, 30 + i));
        ring += own / RING.length;
      });
      uMany.value = 0.05 + 0.6 * air + gust;

      sky.intensity = 0.3 + 0.12 * lit + 0.3 * ring;
      sky.color.copy(NIGHT).lerp(colour, 0.6 * air);
      scene.environmentIntensity = 0.14 + 0.22 * lit + 0.25 * ring;
      look.exposure = lerp(1.35, 1, air);
    },
    before(_, renderer) {
      mirror.render(renderer, scene, camera);
    },
    touch(_, f) {
      blown = f.life;
      return true;
    },
    reset() {
      blown = -1e3;
      wind = 0;
    },
  };
};

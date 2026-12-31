import {
  aim,
  CameraTrack,
  Color,
  createMirror,
  defaultLook,
  FogExp2,
  HemisphereLight,
  lerp,
  PerspectiveCamera,
  range,
  rng,
  Scene,
  smooth,
  Vector3,
  wander,
  type SceneFactory,
} from "../../index.ts";
import { noiseBlock } from "../blue-fire/noise.ts";
import { floating, rising, type Lantern } from "./paper.ts";
import { person } from "./people.ts";
import { mountains, sky, water } from "./water.ts";
import { DECK, END, gate, pier, shore, village, WIDE } from "./wood.ts";

const BLUE = new Color(0.1, 0.34, 1);
/** How many lie on the lake, how many are in the sky, and how many of those are low enough to light something. */
const AFLOAT = 340;
const ALOFT = 1500;
const LOW = 170;
/** The sky is a lift: what leaves at the top comes in again below. */
const CEILING = 62;

export const lake: SceneFactory = ({ renderer, timeline }) => {
  const scene = new Scene();
  scene.background = new Color(0x02040a);
  scene.fog = new FogExp2(0x0a1626, 0.0105);
  const camera = new PerspectiveCamera(38, 16 / 9, 0.05, 900);
  const look = { ...defaultLook(), bloom: 0.15, vignette: 0.32, aoRadius: 0.4, halation: 0.2 };
  const uLife = { value: 0 };
  const random = rng(11);

  const mirror = createMirror({ size: 640 });
  const ground = water(noiseBlock(renderer), mirror, uLife);
  mirror.hide.push(ground);
  const torii = gate();
  torii.position.set(3.2, -0.6, -37);
  torii.rotation.y = -0.1;
  scene.add(ground, sky(uLife), ...mountains(), pier(random), torii, village(random, 90), shore(random, 260));
  scene.add(new HemisphereLight(0x3a5688, 0x0a1016, 0.32));

  const amber = (): Color => {
    const kind = random();
    if (kind < 0.09) return new Color(1, 0.3, 0.26);
    if (kind < 0.2) return new Color(1, 0.66, 0.34);
    return new Color(1, 0.44 + random() * 0.1, 0.13 + random() * 0.06);
  };

  // Those who came: along both sides of the pier, and at its end. The first to hold a light stands nearest to the one on the water.
  const crowd = Array.from({ length: 34 }, (_, i) => {
    const ahead = i < 4;
    const side = i % 2 ? 1 : -1;
    const row = (i - 4) >> 1;
    // There is a gap in the rows where we stand ourselves when they let go.
    const gap = row < 8 ? 0 : 2.6;
    const robe = new Color().setHSL([0.62, 0.58, 0.02, 0.09, 0.75][i % 5]!, 0.2 + random() * 0.25, 0.16 + random() * 0.2);
    const who = person(robe, 0.93 + random() * 0.12, i * 7);
    who.thing.position.set(
      ahead ? -0.99 + i * 0.66 : side * (WIDE / 2 - 0.4 - random() * 0.16),
      DECK,
      ahead ? END + 0.42 + random() * 0.15 : END + 1.75 + gap + row * 1.45 + random() * 0.5,
    );
    who.thing.rotation.y = (ahead ? Math.PI : (side * Math.PI) / 2) + (random() - 0.5) * 0.5 + (ahead ? 0 : side * 0.35);
    scene.add(who.thing);
    const lantern = rising(amber(), i + 0.3, true, 3.2, 6.5);
    who.hands.add(lantern.thing);
    return { who, lantern, turn: i };
  });

  // The first one is blue. The others lie where a river would carry them: from the pier through the gate, and out onto the lake.
  const first = floating(BLUE, 3, 5.5, 11);
  first.thing.position.set(0.75, 0, END - 2.6);
  scene.add(first.thing);
  const afloat = Array.from({ length: AFLOAT }, (_, i) => {
    const along = ((i + random()) / AFLOAT) ** 0.8;
    const z = lerp(6, -66, along);
    const bend = 4.6 * Math.sin((z + 4) * 0.105) + 0.5;
    const spread = (random() + random() + random() - 1.5) * (7 + 13 * along);
    let x = bend + spread;
    // Nobody can put one down where the pier is.
    if (z > END - 1.2 && Math.abs(x) < WIDE / 2 + 0.8) x = Math.sign(x || 1) * (WIDE / 2 + 0.8 + random() * 3);
    const lantern = floating(amber(), i * 1.7, 2.6, 4.8);
    const size = 0.8 + random() * 0.45;
    lantern.thing.scale.setScalar(size);
    lantern.thing.visible = false;
    scene.add(lantern.thing);
    return { lantern, x, z, turn: random() * 6.28, seed: i, away: Math.hypot(x - 0.75, z - END + 2.6) };
  });

  const aloft = Array.from({ length: ALOFT }, (_, i) => {
    const far = random() ** 0.7;
    const angle = (random() - 0.5) * 2.5;
    const lantern = rising(amber(), i * 2.3, i < LOW, 3, 7);
    const size = 0.85 + random() * 0.4;
    lantern.thing.visible = false;
    scene.add(lantern.thing);
    // Those with a lamp start close by, where one sees what they light.
    const away = i < LOW ? 9 + far * 26 : 14 + far * 92;
    return {
      lantern,
      x: Math.sin(angle) * away + 1.5,
      z: END + 3 - Math.cos(angle) * away,
      start: random() * CEILING,
      pace: 0.55 + random() * 0.4,
      seed: i,
      size,
    };
  });

  const track = new CameraTrack(timeline, [
    { beat: "one", at: 0, pos: [2.9, 0.5, -15.6], look: [-0.15, 1.22, -8.2], fov: 32, focus: 5.4, aperture: 4 },
    { beat: "one", at: 1, pos: [2.9, 0.5, -15.6], look: [-0.15, 1.22, -8.2], fov: 32, focus: 5.4, aperture: 4, hold: true },
    { beat: "another", at: 1, pos: [-5.4, 1.85, -14.6], look: [0.5, 1.25, -4.2], fov: 38, focus: 8, aperture: 2, hold: true },
    { beat: "lake", at: 0.5, pos: [-5.2, 3.6, -3], look: [-0.5, 1.6, -18], fov: 42, focus: 15, aperture: 0.6 },
    { beat: "lake", at: 1, pos: [-3.4, 5.2, 7.5], look: [0.9, 1.2, -19], fov: 44, focus: 22, aperture: 0.4, hold: true },
    { beat: "go", at: 1, pos: [-0.3, 3.05, 6.7], look: [0.15, 4.35, -14], fov: 51, focus: 12, aperture: 0.6, hold: true },
    { beat: "name", at: 0.45, pos: [-5.5, 3.4, -4], look: [0.6, 6.4, -30], fov: 50, focus: 22, aperture: 0.8 },
    { beat: "name", at: 1, pos: [-10.4, 1.2, -11], look: [-1.6, 6.3, -37], fov: 47, focus: 22, aperture: 1.2, hold: true },
  ]);
  const up = new Vector3();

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

      const bob = (thing: Lantern["thing"], x: number, z: number, seed: number, turn: number) => {
        thing.position.set(x + 0.12 * wander(life * 0.16, seed), 0.012 * Math.sin(life * 1.3 + seed), z + 0.12 * wander(life * 0.14, seed + 0.4));
        thing.rotation.set(0.03 * wander(life * 0.5, seed + 0.2), turn + 0.4 * wander(life * 0.06, seed), 0.03 * wander(life * 0.55, seed + 0.7));
      };
      bob(first.thing, 0.75, END - 2.6, 1, 0.5);
      first.burn(1, life);

      // The light goes from hand to hand, and then out over the water.
      const handed = f.s("another") - 1.4;
      const spread = f.s("lake") - 1;
      const gone = f.s("go") - 5.8;
      for (const { who, lantern, turn } of crowd) {
        const lift = smooth(range(gone + 2.6, turn * 0.045, turn * 0.045 + 1.9));
        const down = smooth(range(gone - turn * 0.06, 1.2, 4.2));
        who.pose(lift * (1 - 0.72 * down), life);
        lantern.burn(smooth(range(handed, turn * 0.19, turn * 0.19 + 0.5)), life);
        // Once let go, it goes its own way. The hands are still where it came from.
        const free = Math.max(0, gone - turn * 0.06);
        const rise = 0.34 * free * free * Math.exp(-free * 0.16);
        up.set(0.5 * wander(free * 0.3, turn) * Math.min(1, free), rise, 0.6 * Math.min(1, free * 0.4) * wander(free * 0.25, turn + 0.5));
        lantern.thing.position.copy(up);
        // Nobody can hold one as large as those in the sky without hiding behind it.
        lantern.thing.scale.setScalar(lerp(0.52, 1, smooth(range(rise, 0.5, 7))));
        lantern.thing.visible = rise < 40;
      }
      for (const { lantern, x, z, turn, seed, away } of afloat) {
        const lit = smooth(range(spread, away * 0.12, away * 0.12 + 0.7));
        lantern.thing.visible = lit > 0;
        if (!lit) continue;
        bob(lantern.thing, x, z, seed, turn);
        lantern.burn(lit, life);
      }
      // They come up from everywhere at once, and the first of them climb ahead of the rest.
      const front = Math.max(0, gone - 0.5) * 3.2;
      for (const { lantern, x, z, start, pace, seed, size } of aloft) {
        const { thing } = lantern;
        const y = (start + life * pace) % CEILING;
        const there = smooth(range(front - y, 0, 6)) * smooth(range(y, 0.2, 2.2)) * (1 - smooth(range(y, CEILING - 14, CEILING)));
        thing.visible = there > 0.01;
        if (!thing.visible) continue;
        thing.position.set(x + 1.6 * wander(life * 0.05, seed) + y * 0.05, y, z + 1.6 * wander(life * 0.045, seed + 0.3));
        thing.rotation.set(0.12 * wander(life * 0.2, seed + 0.1), seed, 0.12 * wander(life * 0.22, seed + 0.6));
        // Hot air fills them while they catch light.
        thing.scale.setScalar(size * (0.35 + 0.65 * there));
        lantern.burn(0.3 + 0.7 * there, life);
        if (lantern.lamp && y > 9) lantern.lamp.visible = false;
      }

      const many = smooth(range(spread, 0, 6));
      look.mist = lerp(0.07, 0.036, many);
      look.mistHeight = lerp(1.6, 2.4, many);
      look.exposure = lerp(1.25, 1.0, many);
    },
    before(_, renderer) {
      mirror.render(renderer, scene, camera);
    },
  };
};

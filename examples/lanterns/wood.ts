import {
  BoxGeometry,
  BufferAttribute,
  Color,
  ConeGeometry,
  CylinderGeometry,
  Group,
  mergeGeometries,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  SphereGeometry,
  type BufferGeometry,
} from "../../index.ts";

/** How high people stand above the water, and how wide and how long the pier is. It runs along z and ends at `END`. */
export const DECK = 0.9;
export const WIDE = 2.7;
export const END = -8;
const START = 22;

const solid = (shape: BufferGeometry, material: MeshLambertMaterial): Mesh => {
  const thing = new Mesh(shape, material);
  thing.castShadow = thing.receiveShadow = true;
  return thing;
};

/** Every plank is a thing of its own, with a colour of its own, and none lies quite straight. */
export function pier(random: () => number): Group {
  const all = new Group();
  const plank = new BoxGeometry(1, 0.055, 0.225);
  const colour = new Color();
  for (let z = END + 0.12; z < START; z += 0.24) {
    const material = new MeshLambertMaterial({ color: colour.setHSL(0.07 + random() * 0.03, 0.22 + random() * 0.12, 0.17 + random() * 0.12) });
    const thing = solid(plank, material);
    thing.position.set((random() - 0.5) * 0.06, DECK - 0.03 + random() * 0.008, z);
    thing.rotation.set((random() - 0.5) * 0.02, (random() - 0.5) * 0.012, (random() - 0.5) * 0.006);
    thing.scale.x = WIDE + (random() - 0.5) * 0.12;
    all.add(thing);
  }
  const old = new MeshLambertMaterial({ color: 0x3a2c20 });
  const post = new CylinderGeometry(0.085, 0.1, 2.9, 14);
  const rope = new CylinderGeometry(0.1, 0.1, 0.12, 14);
  const beam = new BoxGeometry(0.14, 0.18, START - END);
  const across = new BoxGeometry(WIDE + 0.25, 0.14, 0.12);
  const pale = new MeshLambertMaterial({ color: 0x8b7a5a });
  for (const side of [-1, 1]) {
    const under = solid(beam, old);
    under.position.set(side * (WIDE / 2 - 0.25), DECK - 0.15, (START + END) / 2);
    all.add(under);
    for (let z = END + 0.1; z < START; z += 2.5) {
      const stands = solid(post, old);
      stands.position.set(side * (WIDE / 2 + 0.06), DECK - 1.06 + random() * 0.05, z);
      stands.rotation.set((random() - 0.5) * 0.03, 0, (random() - 0.5) * 0.03);
      const tied = solid(rope, pale);
      tied.position.copy(stands.position).setY(DECK + 0.26);
      all.add(stands, tied);
    }
  }
  for (let z = END + 0.1; z < START; z += 2.5) {
    const bar = solid(across, old);
    bar.position.set(0, DECK - 0.3, z);
    all.add(bar);
  }
  return all;
}

/** A gate that stands in the water, red, with four small posts that hold up the large ones. */
export function gate(): Group {
  const red = new MeshLambertMaterial({ color: 0xb23318 });
  const dark = new MeshLambertMaterial({ color: 0x1b1614 });
  const pillars: BufferGeometry[] = [];
  const caps: BufferGeometry[] = [];
  /** A beam whose ends rise. */
  const curved = (long: number, high: number, deep: number, rise: number) => {
    const beam = new BoxGeometry(long, high, deep, 40, 1, 1);
    const at = beam.attributes.position!;
    for (let i = 0; i < at.count; i++) {
      const out = Math.abs(at.getX(i)) / (long / 2);
      at.setY(i, at.getY(i) + rise * out ** 3);
      at.setX(i, at.getX(i) * (1 + 0.035 * (at.getY(i) > 0 ? 1 : 0)));
    }
    beam.computeVertexNormals();
    return beam;
  };
  for (const side of [-1, 1]) {
    pillars.push(new CylinderGeometry(0.42, 0.52, 10.6, 28).rotateZ(side * 0.035).translate(side * 4.2, 4.3, 0));
    caps.push(new CylinderGeometry(0.62, 0.66, 0.5, 28).translate(side * 4.36, 0.12, 0));
    for (const front of [-1, 1]) {
      pillars.push(new CylinderGeometry(0.2, 0.24, 5.2, 18).translate(side * 4.36, 1.6, front * 2.3));
      caps.push(new BoxGeometry(0.62, 0.12, 0.62).translate(side * 4.36, 4.25, front * 2.3));
    }
    for (const y of [1.6, 3.5]) pillars.push(new BoxGeometry(0.16, 0.3, 5.6).translate(side * 4.3, y, 0));
  }
  pillars.push(
    new BoxGeometry(10.8, 0.52, 0.34).translate(0, 7.1, 0),
    new BoxGeometry(0.62, 1.55, 0.3).translate(0, 8.1, 0),
    curved(12.6, 0.5, 0.62, 0.42).translate(0, 9.1, 0),
  );
  caps.push(curved(14.2, 0.42, 1.0, 0.6).translate(0, 9.56, 0));
  return new Group().add(solid(mergeGeometries(pillars), red), solid(mergeGeometries(caps), dark));
}

/** The land from which the pier starts, with pines on it, and more of them along both sides of the lake. */
export function shore(random: () => number, many: number): Group {
  const all = new Group();
  const earth = new MeshLambertMaterial({ color: 0x0d120f });
  for (const [x, z, wide, high, deep] of [
    [0, 58, 110, 3.4, 34],
    [-96, 6, 40, 4, 60],
    [98, 0, 42, 4.4, 66],
  ] as const) {
    const land = new Mesh(new SphereGeometry(1, 48, 12), earth);
    land.position.set(x, -0.6, z);
    land.scale.set(wide, high, deep);
    all.add(land);
  }
  /** Boughs in rings, each a little smaller than the one below it, and none of them quite round. */
  const pines = [0, 1, 2].map(() => {
    const rings = Array.from({ length: 11 }, (_, i) => {
      const up = i / 11;
      const ring = new ConeGeometry((1.55 * (1 - up) ** 0.85 + 0.12) * (0.82 + random() * 0.36), 1.5 - up * 0.5, 11, 1, true);
      const at = ring.attributes.position!;
      for (let k = 0; k < at.count; k++) if (at.getY(k) < 0) at.setY(k, at.getY(k) - 0.3 * Math.abs(Math.sin(k * 2.4 + i)));
      return ring
        .rotateY(random() * 6)
        .rotateZ((random() - 0.5) * 0.12)
        .translate(0, 1.2 + up * 7.4, 0);
    });
    return mergeGeometries([...rings, new CylinderGeometry(0.1, 0.2, 2, 7).translate(0, 0.6, 0)]);
  });
  const colour = new Color();
  for (let i = 0; i < many; i++) {
    const tree = new Mesh(pines[i % 3]!, new MeshLambertMaterial({ color: colour.setHSL(0.38, 0.25, 0.05 + random() * 0.05) }));
    const side = i % 5;
    const x = side < 3 ? (random() - 0.5) * 190 : (side === 3 ? -1 : 1) * (62 + random() * 34);
    const z = side < 3 ? 27.5 + random() ** 1.4 * 26 + Math.abs(x) * 0.06 : 26 - random() * 78;
    tree.position.set(x, side < 3 ? 0.9 : 0.4, z);
    tree.rotation.set((random() - 0.5) * 0.08, random() * 6, (random() - 0.5) * 0.08);
    tree.scale.setScalar(0.8 + random() * 1.1).multiply({ x: 1, y: 0.9 + random() * 0.5, z: 1 } as never);
    all.add(tree);
  }
  return all;
}

/** A house on the far shore: walls, a roof, and a window or two with light behind them. */
export function village(random: () => number, many: number): Group {
  const all = new Group();
  const roof = new BoxGeometry(1, 1, 1);
  const at = roof.attributes.position as BufferAttribute;
  for (let i = 0; i < at.count; i++) if (at.getY(i) > 0) at.setX(i, 0).setZ(i, at.getZ(i) * 0.82);
  roof.computeVertexNormals();
  const walls = new BoxGeometry(1, 1, 1);
  const pane = new BoxGeometry(1, 1, 0.1);
  const colour = new Color();
  for (let i = 0; i < many; i++) {
    const wide = 3 + random() * 2.4;
    const high = 1.7 + random() * 1.2;
    const house = new Group();
    const body = new Mesh(walls, new MeshLambertMaterial({ color: colour.setHSL(0.08, 0.2, 0.08 + random() * 0.05) }));
    body.scale.set(wide, high, 3.4);
    body.position.y = high / 2;
    const top = new Mesh(roof, new MeshLambertMaterial({ color: 0x10131a }));
    top.scale.set(wide * 1.35, 1.5 + random() * 0.6, 4.6);
    top.position.y = high + top.scale.y / 2;
    house.add(body, top);
    for (let k = 0; k < 1 + random() * 2; k++) {
      if (random() < 0.25) continue;
      const window = new Mesh(
        pane,
        new MeshBasicMaterial({ color: colour.setRGB(1, 0.5 + random() * 0.12, 0.17 + random() * 0.1).multiplyScalar(0.7 + random() * 1.5) }),
      );
      window.scale.set(0.5 + random() * 0.5, 0.65, 1);
      window.position.set((k - 0.5) * wide * 0.42, high * 0.52, 1.75);
      house.add(window);
    }
    const x = ((i + random()) / many - 0.5) * 190;
    // They climb up from the water, one row behind the other.
    const back = random() ** 1.6;
    house.position.set(x, 0.2 + back * 8, -90 - back * 22 + Math.abs(x) * 0.14);
    house.rotation.y = (random() - 0.5) * 0.7 - x * 0.004;
    all.add(house);
  }
  return all;
}

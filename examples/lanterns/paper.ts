import {
  BoxGeometry,
  BufferAttribute,
  CatmullRomCurve3,
  Color,
  CylinderGeometry,
  DoubleSide,
  Group,
  LatheGeometry,
  mergeGeometries,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  PointLight,
  SphereGeometry,
  Vector2,
  Vector3,
  wander,
  type BufferGeometry,
} from "../../index.ts";

/**
 * Gives every point of a sheet of paper the light that a flame behind it sends through. The flame burns at `height`, `near` away
 * from the nearest paper. What gets less light is redder as well.
 */
function shineThrough(paper: BufferGeometry, height: number, near: number): BufferGeometry {
  const at = paper.attributes.position!;
  const colours = new Float32Array(at.count * 3);
  for (let i = 0; i < at.count; i++) {
    const away = Math.hypot(at.getX(i), at.getY(i) - height, at.getZ(i));
    const light = Math.min(1.15, 0.1 + 0.95 * (near / away) ** 2.1);
    colours.set([light, light ** 1.3, light ** 1.75], i * 3);
  }
  paper.setAttribute("color", new BufferAttribute(colours, 3));
  return paper;
}

/** The flame, for whoever looks in from above or below. */
function flame(height: number, size: number): BufferGeometry {
  const shape = new SphereGeometry(size, 8, 6).scale(1, 2.1, 1).translate(0, height, 0);
  shape.setAttribute("color", new BufferAttribute(new Float32Array(shape.attributes.position!.count * 3).fill(3), 3));
  return shape;
}

/** Half the width of the box that floats, how high it is, and where its flame is. */
const HALF = 0.17;
const TALL = 0.4;
const FLAME = 0.17;

/** Four sheets of paper round a candle. They stand on a board and lean out a little. */
function boxOfPaper(): BufferGeometry {
  const box = new CylinderGeometry(1, 1, TALL, 24, 6, true).translate(0, TALL / 2 + 0.03, 0);
  const at = box.attributes.position!;
  for (let i = 0; i < at.count; i++) {
    const x = at.getX(i);
    const z = at.getZ(i);
    const size = (HALF * (1 + (0.16 * at.getY(i)) / TALL)) / Math.max(Math.abs(x), Math.abs(z));
    at.setX(i, x * size).setZ(i, z * size);
  }
  return mergeGeometries([shineThrough(box, FLAME, HALF), flame(FLAME, 0.018)]);
}

/** The board and the sticks that hold the paper. They are what throws the shadows. */
function frame(): BufferGeometry {
  const stick = 0.016;
  const top = HALF * 1.17;
  const parts: BufferGeometry[] = [new BoxGeometry(0.5, 0.035, 0.5).translate(0, 0.012, 0), new CylinderGeometry(0.03, 0.03, 0.1, 10).translate(0, 0.07, 0)];
  for (let i = 0; i < 4; i++) {
    const turn = (i * Math.PI) / 2;
    parts.push(
      new BoxGeometry(stick, TALL + 0.03, stick)
        .rotateZ(-0.07)
        .rotateX(0.07)
        .translate(HALF * 1.09, TALL / 2 + 0.03, HALF * 1.09)
        .rotateY(turn),
      new BoxGeometry(top * 2, stick, stick).translate(0, TALL + 0.03, top).rotateY(turn),
    );
  }
  return mergeGeometries(parts);
}

/** A bag of thin paper, open below, that hot air carries up. Those that come close to the camera have more sides. */
function bagOfPaper(sides: number, rows: number): BufferGeometry {
  const profile = new CatmullRomCurve3(
    [
      [0.25, 0],
      [0.33, 0.24],
      [0.39, 0.45],
      [0.415, 0.6],
      [0.4, 0.73],
      [0.33, 0.84],
      [0.2, 0.91],
      [0.001, 0.94],
    ].map(([r, y]) => new Vector3(r, y)),
  );
  const bag = new LatheGeometry(
    profile.getPoints(rows).map(({ x, y }) => new Vector2(x, y)),
    sides,
  );
  return mergeGeometries([shineThrough(bag, 0.06, 0.26), flame(0.045, 0.03)]);
}

/** Something of paper with a flame in it. `lamp` is what the flame does to everything else. */
export interface Lantern {
  readonly thing: Mesh | Group;
  readonly lamp: PointLight | null;
  /** How bright it burns, 0…1. It flickers by itself. Without any light it is not there. */
  burn(amount: number, life: number): void;
}

const shapes = { box: boxOfPaper(), frame: frame(), bag: bagOfPaper(40, 16), far: bagOfPaper(14, 9) };
const wood = new MeshLambertMaterial({ color: 0x4a2f1c });

function light(paper: Mesh<BufferGeometry, MeshBasicMaterial>, lamp: PointLight | null, thing: Mesh | Group, seed: number, power: number): Lantern {
  // Blue that is as bright as all the others would no longer look blue.
  const tint = paper.material.color.clone();
  if (tint.b > tint.r) tint.multiply(new Color(0.55, 0.62, 0.85));
  return {
    thing,
    lamp,
    burn(amount, life) {
      const now = amount * (1 + 0.1 * wander(life * 5.3, seed) + 0.07 * wander(life * 11.9, seed + 0.5));
      paper.material.color.copy(tint).multiplyScalar(0.004 + 2.7 * now);
      if (!lamp) return;
      lamp.visible = now > 0.01;
      lamp.intensity = now * power;
    },
  };
}

/** The light of a flame behind paper. */
const lampOf = (tint: Color, far: number): PointLight => {
  const lamp = new PointLight(tint, 0, far);
  lamp.castShadow = true;
  lamp.shadow.camera.near = 0.03;
  lamp.shadow.normalBias = 0.01;
  return lamp;
};

/** One that floats. Its middle is where it meets the water. */
export function floating(tint: Color, seed: number, power = 2.6, far = 7): Lantern {
  const paper = new Mesh(shapes.box, new MeshBasicMaterial({ color: tint, vertexColors: true, side: DoubleSide }));
  const sticks = new Mesh(shapes.frame, wood);
  // They stand around a flame. No shadow of anybody else's would be seen on them.
  sticks.castShadow = true;
  const lamp = lampOf(tint, far);
  lamp.position.y = FLAME + 0.02;
  return light(paper, lamp, new Group().add(paper, sticks, lamp), seed, power);
}

/** One that rises. Most of them are too far up to light anything, and have no lamp. */
export function rising(tint: Color, seed: number, lit: boolean, power = 3.4, far = 8): Lantern {
  const paper = new Mesh(lit ? shapes.bag : shapes.far, new MeshBasicMaterial({ color: tint, vertexColors: true, side: DoubleSide }));
  if (!lit) return light(paper, null, paper, seed, power);
  const lamp = lampOf(tint, far);
  lamp.position.y = 0.05;
  paper.add(lamp);
  return light(paper, lamp, paper, seed, power);
}

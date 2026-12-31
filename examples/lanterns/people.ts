import {
  Bone,
  BufferAttribute,
  Color,
  ConeGeometry,
  CylinderGeometry,
  Group,
  mergeGeometries,
  Mesh,
  MeshLambertMaterial,
  Skeleton,
  SkinnedMesh,
  SphereGeometry,
  Vector3,
  wander,
  type BufferGeometry,
} from "../../index.ts";

/** Where the joints are when somebody stands straight, with the arms down. */
const SHOULDER = new Vector3(0.21, 1.33, 0);
const UPPER = 0.27;
const LOWER = 0.31;
const JOINTS = { root: [0, 0, 0], hips: [0, 0.92, 0], chest: [0, 1.14, 0], head: [0, 1.45, 0] } as const;
/** The numbers of the bones, in the order in which they are made below. */
const [ROOT, HIPS, CHEST, , ARM] = [0, 1, 2, 3, 4];

/** Lays a skin round the bones: `hold` says for a height which two bones hold a point there, and how much the second one does. */
function hung(shape: BufferGeometry, hold: (y: number) => [number, number, number], colour: (y: number) => number): BufferGeometry {
  const { count } = shape.attributes.position!;
  const bones = new Uint16Array(count * 4);
  const weights = new Float32Array(count * 4);
  const colours = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    const y = shape.attributes.position!.getY(i);
    const [a, b, share] = hold(y);
    bones.set([a, b], i * 4);
    weights.set([1 - share, share], i * 4);
    colours.fill(colour(y), i * 3, i * 3 + 3);
  }
  shape.setAttribute("skinIndex", new BufferAttribute(bones, 4));
  shape.setAttribute("skinWeight", new BufferAttribute(weights, 4));
  shape.setAttribute("color", new BufferAttribute(colours, 3));
  return shape;
}
/** A tube with an oval waist: rows of [height, half its width, half its depth, how far back its middle lies]. */
function tube(rows: readonly (readonly [number, number, number, number?])[], around: number, folds = 0): BufferGeometry {
  const shape = new CylinderGeometry(1, 1, 1, around, rows.length - 1, true);
  const at = shape.attributes.position!;
  for (let i = 0; i < at.count; i++) {
    const [y, wide, deep, back = 0] = rows[Math.floor(i / (around + 1))]!;
    const angle = Math.atan2(at.getZ(i), at.getX(i));
    const fold = 1 + folds * Math.max(0, 1 - y) * Math.sin(angle * 7);
    at.setXYZ(i, Math.cos(angle) * wide * fold, y, Math.sin(angle) * deep * fold - back);
  }
  shape.computeVertexNormals();
  return shape;
}
const between = (y: number, a: number, b: number) => Math.min(1, Math.max(0, (y - a) / (b - a)));

/** A long robe with a sash and wide sleeves. */
function robe(): BufferGeometry {
  const gown = tube(
    [
      [1.47, 0.05, 0.05],
      [1.42, 0.085, 0.075],
      [1.385, 0.17, 0.1],
      [1.33, 0.205, 0.12],
      [1.2, 0.195, 0.135],
      [1.07, 0.168, 0.13],
      [0.95, 0.172, 0.135],
      [0.75, 0.2, 0.165],
      [0.4, 0.23, 0.195],
      [0.02, 0.27, 0.235],
    ],
    28,
    0.05,
  );
  const body = hung(
    gown,
    (y) => (y < 0.92 ? [ROOT, HIPS, between(y, 0.35, 0.9)] : [HIPS, CHEST, between(y, 0.95, 1.2)]),
    (y) => (y > 0.94 && y < 1.08 ? 0.35 : 1),
  );
  const sleeves = [0, 1].map((side) => {
    const sleeve = tube(
      [
        [0.03, 0.05, 0.06],
        [0, 0.075, 0.075],
        [-0.14, 0.078, 0.078],
        [-0.27, 0.08, 0.085, 0.01],
        [-0.36, 0.085, 0.125, 0.04],
        [-0.47, 0.09, 0.19, 0.1],
        [-0.52, 0.088, 0.2, 0.11],
        [-0.5, 0.05, 0.12, 0.08],
      ],
      14,
    );
    const hand = new SphereGeometry(0.042, 8, 6).scale(0.8, 1.5, 0.7).translate(0, -UPPER - LOWER + 0.02, 0);
    const bone = ARM + side * 2;
    const hold = (y: number): [number, number, number] => [bone, bone + 1, between(-y, UPPER - 0.07, UPPER + 0.07)];
    const x = side ? -SHOULDER.x : SHOULDER.x;
    return mergeGeometries([hung(sleeve, hold, (y) => (y < -0.485 ? 0.5 : 1)), hung(hand, hold, () => 2.2)]).translate(x, SHOULDER.y, 0);
  });
  return mergeGeometries([body, ...sleeves]);
}

/** A head under a wide hat of straw, and a knot of hair. */
function head(): BufferGeometry {
  const skin = new SphereGeometry(0.1, 16, 12).scale(0.88, 1.18, 0.98).translate(0, 0.12, 0.01);
  const hair = new SphereGeometry(0.104, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.62).scale(0.92, 1.12, 1).rotateX(-0.45).translate(0, 0.135, -0.008);
  const hat = new ConeGeometry(0.33, 0.17, 56, 4, true).translate(0, 0.255, 0);
  const at = hat.attributes.position!;
  // It curves like a bell, and not like a funnel.
  for (let i = 0; i < at.count; i++) at.setY(i, at.getY(i) + 0.03 * Math.sin(Math.min(1, Math.hypot(at.getX(i), at.getZ(i)) / 0.33) * Math.PI));
  hat.computeVertexNormals();
  const paint = (shape: BufferGeometry, colour: number, shade: (i: number) => number = () => 1) => {
    const { r, g, b } = new Color(colour);
    const colours = new Float32Array(shape.attributes.position!.count * 3);
    for (let i = 0; i < colours.length / 3; i++) colours.set([r * shade(i), g * shade(i), b * shade(i)], i * 3);
    return shape.setAttribute("color", new BufferAttribute(colours, 3));
  };
  // The straw is laid in strips from the tip to the brim.
  return mergeGeometries([
    paint(skin, 0xc08a68),
    paint(hair, 0x0d0a09),
    paint(hat, 0xa07c48, (i) => (i % 2 ? 1.1 : 0.62) * (0.75 + 0.08 * Math.floor(i / 57))),
  ]);
}

const shapes = { robe: robe(), head: head() };
const skin = new MeshLambertMaterial({ vertexColors: true, side: 2 });

export interface Person {
  readonly thing: Group;
  /** Where the hands meet, as the person sees it: what they hold is hung on this. */
  readonly hands: Group;
  /** `lift` is 0 when what they hold is in front of the chest, and 1 when the arms are stretched up. */
  pose(lift: number, life: number): void;
}

/** Somebody who holds something with both hands. They look along z. */
export function person(colour: Color, tall: number, seed: number): Person {
  const bone = (x: number, y: number, z: number) => {
    const it = new Bone();
    it.position.set(x, y, z);
    return it;
  };
  const [root, hips, chest, neck] = Object.values(JOINTS).map(([x, y, z]) => bone(x, y, z)) as [Bone, Bone, Bone, Bone];
  // Every joint is where it is as seen from the one before.
  neck.position.sub(chest.position);
  chest.position.sub(hips.position);
  root.add(hips.add(chest.add(neck)));
  const arms = [1, -1].map((side) => {
    const upper = bone(SHOULDER.x * side, SHOULDER.y - JOINTS.chest[1], 0);
    const lower = bone(0, -UPPER, 0);
    chest.add(upper.add(lower));
    return { upper, lower, side };
  });
  const body = new SkinnedMesh(shapes.robe, new MeshLambertMaterial({ color: colour, vertexColors: true, side: 2 }));
  body.add(root);
  body.updateMatrixWorld(true);
  body.bind(new Skeleton([root, hips, chest, neck, ...arms.flatMap(({ upper, lower }) => [upper, lower])]));
  const face = new Mesh(shapes.head, skin);
  neck.add(face);
  body.castShadow = body.receiveShadow = face.castShadow = face.receiveShadow = true;
  const hands = new Group();
  const thing = new Group().add(body, hands);
  thing.scale.setScalar(tall);
  return {
    thing,
    hands,
    pose(lift, life) {
      const breath = wander(life * 0.45, seed);
      const upper = 0.3 + 2.4 * lift + 0.03 * breath;
      const lower = 1.05 - 0.75 * lift + 0.05 * wander(life * 0.37, seed + 1);
      hips.rotation.z = 0.018 * wander(life * 0.3, seed + 2);
      chest.rotation.set(0.05 - 0.13 * lift + 0.015 * breath, 0.04 * wander(life * 0.23, seed + 3), 0);
      neck.rotation.set(0.12 - 0.75 * lift, 0.12 * wander(life * 0.19, seed + 4), 0);
      for (const { upper: a, lower: b, side } of arms) {
        // The hands come together in front, so the arms lean in.
        a.rotation.set(-upper, 0, -0.18 * side);
        b.rotation.set(-lower, 0, -0.32 * side);
      }
      const z = UPPER * Math.sin(upper) + LOWER * Math.sin(upper + lower);
      const y = SHOULDER.y - UPPER * Math.cos(upper) - LOWER * Math.cos(upper + lower);
      hands.position.set(0, y - 0.01, z + 0.05);
    },
  };
}

/** The tree of boxes that finds what a ray meets among many triangles. It has to find exactly what trying every single one finds. */
import { describe, expect, spyOn, test } from "bun:test";
import { BackSide, DoubleSide, FrontSide, type Side } from "../core/constants.ts";
import { BufferAttribute, InterleavedBuffer, InterleavedBufferAttribute } from "../core/geometry/attribute.ts";
import { computeBoundsTree, treeOf } from "../core/geometry/bvh.ts";
import { PlaneGeometry } from "../core/geometry/flat.ts";
import { BufferGeometry } from "../core/geometry/geometry.ts";
import { SphereGeometry, TorusKnotGeometry } from "../core/geometry/round.ts";
import { BoxGeometry } from "../core/geometry/solid.ts";
import { MeshBasicMaterial } from "../core/materials/kinds.ts";
import { seededRandom as random } from "../core/math/mathutils.ts";
import { Ray } from "../core/math/ray.ts";
import { Sphere } from "../core/math/sphere.ts";
import { Vector3 } from "../core/math/vector3.ts";
import { Mesh } from "../core/objects/mesh.ts";
import { Raycaster, type Intersection } from "../core/objects/raycaster.ts";

const spread = (size: number) => (random() * 2 - 1) * size;
const corners = ({ index, attributes }: BufferGeometry) => (index ?? attributes.position!).count;

/** Triangles without an index, each made of nine numbers. */
function triangles(count: number, make: (i: number) => number[]): BufferGeometry {
  const numbers = Array.from({ length: count }, (_, i) => make(i)).flat();
  return new BufferGeometry().setAttribute("position", new BufferAttribute(new Float32Array(numbers), 3));
}
const around = (size: number) => {
  const at = [spread(1), spread(1), spread(1)];
  return Array.from({ length: 9 }, (_, k) => at[k % 3]! + spread(size));
};
function hills(): BufferGeometry {
  const geometry = new PlaneGeometry(2, 2, 40, 30);
  const { position } = geometry.attributes;
  for (let i = 0; i < position!.count; i++) position!.setZ(i, 0.2 * Math.sin(position!.getX(i) * 7) * Math.cos(position!.getY(i) * 5));
  return geometry;
}
/** The same shape in whole numbers of 16 bits, of which 32767 stands for 1. */
function quantized(from: BufferGeometry): BufferGeometry {
  const whole = Int16Array.from(from.attributes.position!.array, (x) => Math.round((x / 2) * 32767));
  return new BufferGeometry().setIndex(from.index).setAttribute("position", new BufferAttribute(whole, 3, true));
}
/** The same shape with other numbers between its points. */
function interleaved(from: BufferGeometry): BufferGeometry {
  const { position, normal } = from.attributes;
  const buffer = new InterleavedBuffer(new Float32Array(position!.count * 7).fill(99), 7);
  const [points, normals] = [new InterleavedBufferAttribute(buffer, 3, 1), new InterleavedBufferAttribute(buffer, 3, 4)];
  for (let i = 0; i < position!.count; i++) {
    points.setXYZ(i, position!.getX(i), position!.getY(i), position!.getZ(i));
    normals.setXYZ(i, normal!.getX(i), normal!.getY(i), normal!.getZ(i));
  }
  return new BufferGeometry().setIndex(from.index).setAttribute("position", points).setAttribute("normal", normals);
}

const shapes: Record<string, () => BufferGeometry> = {
  "a ball": () => new SphereGeometry(1, 40, 24),
  "a knot": () => new TorusKnotGeometry(1, 0.3, 120, 10),
  hills: () => hills(),
  "a plane as flat as can be": () => new PlaneGeometry(2, 2, 24, 24),
  "splinters of all sizes": () => triangles(900, () => around(10 ** (random() * -3))),
  // Rounded, so that many share corners and edges, and with two corners in one place now and then.
  "triangles that are only lines or points": () =>
    triangles(700, (i) => {
      const t = around(0.6).map((x) => Math.round(x * 4) / 4);
      return i % 5 === 0 ? [...t.slice(0, 3), ...t.slice(0, 6)] : i % 97 === 0 ? [...t.slice(0, 3), ...t.slice(0, 3), ...t.slice(0, 3)] : t;
    }),
  "the same triangle over and over": () => triangles(300, () => [-1, -1, 0, 1, -1, 0, 0, 1, 0.5]),
  "triangles that get smaller and smaller": () => triangles(400, (i) => [0, 0, 0, 1, 0, 0.2, 0, 1, 0.1].map((x) => (x + 1) * 0.85 ** i)),
  "triangles of which some are not numbers": () => {
    const geometry = triangles(500, (i) => (i % 7 ? around(0.4) : [NaN, 0, 0, 0, NaN, 0, 0, 0, 1]));
    geometry.boundingSphere = new Sphere(new Vector3(), 3);
    return geometry;
  },
  "whole numbers of 16 bits": () => quantized(new TorusKnotGeometry(1, 0.3, 100, 8)),
  "an interleaved buffer": () => interleaved(new TorusKnotGeometry(1, 0.3, 100, 8)),
};
const places: Record<string, (mesh: Mesh) => void> = {
  "at the origin": () => {},
  "turned and stretched": (mesh) => {
    mesh.position.set(1, -2, 0.5);
    mesh.rotation.set(0.4, 1.1, -0.7);
    mesh.scale.set(0.4, 2, 1.3);
  },
  mirrored: (mesh) => {
    mesh.rotation.set(-0.8, 0.3, 2);
    mesh.scale.set(-1, 1.5, 0.7);
  },
  // So far that the world has only a few digits left for it.
  "tiny and far away": (mesh) => {
    mesh.position.set(20_000_000, -7_000_000, 3_000_000);
    mesh.rotation.set(1, 2, 3);
    mesh.scale.setScalar(0.001);
  },
};

/** A hit as plain numbers. */
const row = ({ distance, point, face, faceIndex, uv, normal, barycoord }: Intersection) => [
  faceIndex,
  face!.materialIndex,
  distance,
  ...[point, face!.normal, barycoord!, normal ?? point].flatMap(({ x, y, z }) => [x, y, z]),
  uv?.x,
  uv?.y,
];

/** Tries every triangle: 48 at a time, because so few get no tree. Where there are several materials, one group after the other. */
function tryAll(mesh: Mesh, raycaster: Raycaster): Intersection[] {
  const { geometry } = mesh;
  const { groups } = geometry;
  const { start, count } = geometry.drawRange;
  const end = Math.min(corners(geometry), start + count);
  const hits: Intersection[] = [];
  for (const group of Array.isArray(mesh.material) ? groups : [undefined]) {
    if (group) geometry.groups = [group];
    for (let at = start; at < end; at += 144) {
      geometry.setDrawRange(at, Math.min(144, end - at));
      mesh.raycast(raycaster, hits);
    }
  }
  geometry.groups = groups;
  geometry.setDrawRange(start, count);
  return hits.sort((a, b) => a.distance - b.distance);
}

/** Sends rays from everywhere: past the mesh, from inside it, along its axes and right at its corners. */
function compare(mesh: Mesh, rays: number): number {
  mesh.updateMatrixWorld();
  const raycaster = new Raycaster();
  const { origin, direction } = raycaster.ray;
  const { position } = mesh.geometry.attributes;
  const [found, first, all]: [unknown[], unknown[], Intersection[][]] = [[], [], []];
  const cast = () => {
    raycaster.firstHitOnly = false;
    found.push(raycaster.intersectObject(mesh).map(row));
    all.push(tryAll(mesh, raycaster));
    raycaster.firstHitOnly = true;
    first.push(raycaster.intersectObject(mesh).map(row));
    return all.at(-1)!;
  };
  for (let i = 0; i < rays; i++) {
    // At a corner, a little beside one, or anywhere.
    direction.fromBufferAttribute(position!, Math.floor(random() * position!.count));
    if (Number.isNaN(direction.x + direction.y + direction.z)) direction.set(0, 0, 0);
    if (i % 3 === 1) direction.addScaledVector(origin.set(spread(1), spread(1), spread(1)), 0.05);
    if (i % 3 === 2) direction.set(spread(1.2), spread(1.2), spread(1.2));
    if (i % 6 === 0) origin.copy(direction).setComponent(i % 9 === 0 ? 0 : 2, i % 4 ? 3 : -3);
    else origin.set(spread(1), spread(1), spread(1)).setLength(i % 5 === 1 ? 0.5 : 4);
    mesh.localToWorld(origin);
    mesh.localToWorld(direction).sub(origin).normalize();
    raycaster.near = 0;
    raycaster.far = Infinity;
    const hits = cast();
    if (!hits.length) continue;
    // What lies right at one of the two limits still counts.
    raycaster.near = hits[Math.floor(random() * hits.length)]!.distance;
    if (i % 2) raycaster.far = raycaster.near + random() * (hits.at(-1)!.distance - raycaster.near);
    if (i % 4 === 0) [raycaster.near, raycaster.far] = [0, raycaster.near];
    cast();
  }
  expect(found).toEqual(all.map((hits) => hits.map(row)));
  expect(first).toEqual(all.map((hits) => hits.slice(0, 1).map(row)));
  return all.flat().length;
}

describe("the tree finds what trying every triangle finds, in the same order and to the last digit", () => {
  for (const [shape, make] of Object.entries(shapes))
    test.each(Object.entries(places))(`${shape}, %s`, (_, put) => {
      random(7);
      const geometry = make();
      expect(treeOf(geometry)).not.toBeNull();
      let hits = 0;
      for (const side of [FrontSide, BackSide, DoubleSide]) {
        const mesh = new Mesh(geometry, new MeshBasicMaterial({ side }));
        put(mesh);
        hits += compare(mesh, 40);
      }
      expect(hits).toBeGreaterThan(10);
    });

  test("groups that are seen from different sides, overlap, or have no material", () => {
    random(3);
    const geometry = new TorusKnotGeometry(1, 0.3, 120, 10);
    const count = corners(geometry);
    geometry.addGroup(0, 900, 0);
    geometry.addGroup(600, 1500, 1);
    geometry.addGroup(600, 1500, 0);
    geometry.addGroup(2100, 600, 3);
    // This one goes on past the end.
    geometry.addGroup(2700, count, 2);
    const mesh = new Mesh(
      geometry,
      ([FrontSide, BackSide, DoubleSide] as Side[]).map((side) => new MeshBasicMaterial({ side })),
    );
    expect(compare(mesh, 200)).toBeGreaterThan(200);
    places.mirrored!(mesh);
    expect(compare(mesh, 200)).toBeGreaterThan(200);
  });

  test("only a part of the geometry is drawn", () => {
    random(5);
    const geometry = new SphereGeometry(1, 40, 24);
    const mesh = new Mesh(geometry, new MeshBasicMaterial({ side: DoubleSide }));
    geometry.setDrawRange(900, 1800);
    expect(compare(mesh, 100)).toBeGreaterThan(40);
    // Beginning in the middle of a triangle and ending in the middle of another, the range makes different ones.
    geometry.setDrawRange(1000, 2003);
    expect(compare(mesh, 100)).toBeGreaterThan(40);
  });
});

test("a group that begins in the middle of a triangle is made of other triangles", () => {
  random(9);
  const geometry = triangles(200, () => around(0.5));
  const shifted = new BufferGeometry().setAttribute("position", new BufferAttribute(geometry.attributes.position!.array.slice(3), 3));
  geometry.addGroup(1, 599);
  const material = new MeshBasicMaterial({ side: DoubleSide });
  const raycaster = new Raycaster();
  const distances = (mesh: Mesh) => raycaster.intersectObject(mesh).map((hit) => hit.distance);
  let hits = 0;
  for (let i = 0; i < 100; i++) {
    raycaster.ray.origin.set(spread(1), spread(1), spread(1)).setLength(4);
    raycaster.ray.lookAt(new Vector3(spread(0.8), spread(0.8), spread(0.8)));
    const found = distances(new Mesh(geometry, [material]));
    expect(found).toEqual(distances(new Mesh(shifted, material)));
    hits += found.length;
  }
  expect(hits).toBeGreaterThan(100);
});

test("a point that is not a number does not hide the other triangles", () => {
  const complaint = spyOn(console, "error").mockImplementation(() => {});
  const geometry = new SphereGeometry(1, 20, 12);
  geometry.attributes.position!.setX(5, NaN);
  const raycaster = new Raycaster(new Vector3(0.1, 0.2, 5), new Vector3(0, 0, -1));
  expect(raycaster.intersectObject(new Mesh(geometry))).toHaveLength(1);
  expect(complaint).toHaveBeenCalled();
  complaint.mockRestore();
});

test("rays that run within the plane of a triangle find the same with a tree", () => {
  random(11);
  const geometry = triangles(400, () => around(0.5));
  const { position } = geometry.attributes;
  const mesh = new Mesh(geometry, new MeshBasicMaterial({ side: DoubleSide }));
  const [a, b, c] = [new Vector3(), new Vector3(), new Vector3()];
  const raycaster = new Raycaster();
  const { origin, direction } = raycaster.ray;
  for (let i = 0; i < 1200; i++) {
    const [p, q, r] = [a, b, c].map((v, k) => v.fromBufferAttribute(position!, (i % 400) * 3 + k)) as [Vector3, Vector3, Vector3];
    const place = (v: Vector3) => v.copy(p).addScaledVector(q, spread(2)).addScaledVector(r, spread(2)).addScaledVector(p, -1);
    q.sub(p);
    r.sub(p);
    place(origin).add(p);
    place(direction).add(p).sub(origin).normalize();
    expect(raycaster.intersectObject(mesh).map(row)).toEqual(tryAll(mesh, raycaster).map(row));
  }
});

test("no ray slips through where triangles meet", () => {
  // Its sides are closed to the last digit, which those of a ball are not.
  const box = new Mesh(new BoxGeometry(2, 2, 2, 8, 8, 8), new MeshBasicMaterial({ side: BackSide }));
  box.rotation.set(0.3, 0.5, 0.7);
  box.updateMatrixWorld();
  const index = box.geometry.index!;
  const raycaster = new Raycaster();
  raycaster.firstHitOnly = true;
  raycaster.ray.origin.set(0.2, -0.1, 0.3);
  const [a, b] = [new Vector3(), new Vector3()];
  const corner = (v: Vector3, i: number) => v.fromBufferAttribute(box.geometry.attributes.position!, index.getX(i));
  for (let i = 0; i < index.count; i++) {
    corner(a, i).lerp(corner(b, i % 3 === 2 ? i - 2 : i + 1), (i % 5) / 4);
    raycaster.ray.lookAt(a.applyMatrix4(box.matrixWorld));
    expect(raycaster.intersectObject(box)).toHaveLength(1);
  }
});

test("every triangle is in one box and in no other", () => {
  for (const make of Object.values(shapes)) {
    random(1);
    const geometry = make();
    const seen: number[] = [];
    // A direction that is not a number says nothing against any box.
    treeOf(geometry)!.cast(new Ray(new Vector3(), new Vector3(NaN, NaN, NaN)), 0, Infinity, (triangle) => seen.push(triangle) && Infinity);
    expect(seen.sort((a, b) => a - b)).toEqual(Array.from({ length: corners(geometry) / 3 }, (_, i) => i));
  }
});

test("of a hundred thousand triangles a ray tries a few dozen, and fewer when the first hit is enough", () => {
  random(1);
  const geometry = new TorusKnotGeometry(1, 0.3, 1000, 50);
  const mesh = new Mesh(geometry, new MeshBasicMaterial());
  const tree = treeOf(geometry)!;
  const { cast } = tree;
  let tried = 0;
  tree.cast = (ray, from, to, look) => cast.call(tree, ray, from, to, (triangle) => (tried++, look(triangle)));
  const raycaster = new Raycaster();
  const count = () => {
    tried = 0;
    for (let i = 0; i < 300; i++) {
      raycaster.ray.origin.set(spread(1), spread(1), spread(1)).setLength(4);
      raycaster.ray.lookAt(new Vector3(spread(0.8), spread(0.8), spread(0.8)));
      raycaster.intersectObject(mesh);
    }
    return tried / 300;
  };
  const all = count();
  raycaster.firstHitOnly = true;
  expect(all).toBeWithin(5, 100);
  expect(count()).toBeLessThan(all * 0.6);
});

/** So many rays are worth a tree. */
const use = (geometry: BufferGeometry) => Array.from({ length: 10 }, () => treeOf(geometry)).at(-1)!;

test("a tree is kept until the points, the index or the drawn part change", () => {
  const geometry = interleaved(new SphereGeometry(1, 20, 12));
  const changes: (() => void)[] = [
    () => (geometry.attributes.position!.needsUpdate = true),
    () => geometry.setAttribute("position", new SphereGeometry(2, 20, 12).attributes.position!),
    () => (geometry.attributes.position!.needsUpdate = true),
    () => (geometry.index!.needsUpdate = true),
    () => geometry.setIndex(geometry.index!.clone()),
    () => geometry.setDrawRange(0, 300),
    () => geometry.setDrawRange(3, 300),
    () => geometry.setIndex(null).setDrawRange(0, 225),
  ];
  let tree = use(geometry);
  for (const change of changes) {
    expect(treeOf(geometry)).toBe(tree);
    change();
    expect(treeOf(geometry)).not.toBe(tree);
    tree = use(geometry);
    expect(tree).not.toBeNull();
  }
  // Another normal does not move a triangle, and another range that covers the same ones changes nothing.
  geometry.deleteAttribute("normal").setDrawRange(-0, 225);
  expect(treeOf(geometry)).toBe(tree);
});

test("a geometry that changes for every picture has no tree until it keeps still", () => {
  const geometry = new SphereGeometry(1, 20, 12);
  expect(treeOf(geometry)).not.toBeNull();
  for (let picture = 0; picture < 5; picture++) {
    geometry.attributes.position!.needsUpdate = true;
    expect([treeOf(geometry), treeOf(geometry)]).toEqual([null, null]);
  }
  for (let ray = 2; ray < 10; ray++) expect(treeOf(geometry)).toBeNull();
  expect(treeOf(geometry)).not.toBeNull();
});

test("a tree can be made ahead of time", () => {
  const geometry = new SphereGeometry(1, 20, 12);
  computeBoundsTree(geometry);
  const tree = treeOf(geometry);
  geometry.attributes.position!.needsUpdate = true;
  computeBoundsTree(geometry);
  expect(treeOf(geometry)).not.toBeNull();
  expect(treeOf(geometry)).not.toBe(tree);
});

test("a few triangles, or none at all, need no tree", () => {
  expect(treeOf(new BufferGeometry())).toBeNull();
  expect(treeOf(triangles(48, () => around(1)))).toBeNull();
  expect(treeOf(triangles(49, () => around(1)))).not.toBeNull();
  const geometry = new SphereGeometry(1, 20, 12);
  geometry.setDrawRange(0, 144);
  expect(treeOf(geometry)).toBeNull();
});

test("points that have been moved are found where they are now, with and without a tree", () => {
  const geometry = new PlaneGeometry(2, 2, 10, 10);
  const mesh = new Mesh(geometry);
  const raycaster = new Raycaster(new Vector3(0.05, 0.03, 5), new Vector3(0, 0, -1));
  const distance = () => raycaster.intersectObject(mesh)[0]!.distance;
  expect(distance()).toBeCloseTo(5, 12);
  const { position } = geometry.attributes;
  for (let round = 1; round <= 3; round++) {
    for (let i = 0; i < position!.count; i++) position!.setZ(i, round / 4);
    position!.needsUpdate = true;
    geometry.computeBoundingSphere();
    for (let ray = 0; ray < 12; ray++) expect(distance()).toBeCloseTo(5 - round / 4, 12);
  }
});

test("a geometry that nobody needs any more goes, and its tree with it", async () => {
  const raycaster = new Raycaster(new Vector3(0.1, 0.2, 5), new Vector3(0, 0, -1));
  const gone = Array.from({ length: 40 }, () => {
    const mesh = new Mesh(new SphereGeometry(1, 20, 12));
    expect(raycaster.intersectObject(mesh)).toHaveLength(1);
    return [new WeakRef(mesh.geometry), new WeakRef(treeOf(mesh.geometry)!)];
  });
  await Bun.sleep(0);
  (Bun as unknown as { gc(force: boolean): void }).gc(true);
  // The garbage collector may take an old number on the stack for one of them.
  expect(gone.flat().filter((it) => it.deref()).length).toBeLessThan(20);
});

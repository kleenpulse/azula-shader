/** Shapes as lines. Two points in a row are one line, as `LineSegments` draws them. */
import { expect, test } from "bun:test";
import { BoxGeometry, BufferAttribute, BufferGeometry, CylinderGeometry, EdgesGeometry, PlaneGeometry, WireframeGeometry } from "../core/geometry/index.ts";

/** Each line as two places, the smaller one first, and all of them in order: which way it is drawn does not matter. */
const lines = ({ attributes }: BufferGeometry) => {
  const { array } = attributes.position!;
  const place = (i: number) => [...array.slice(i * 3, i * 3 + 3)].map((n) => Math.round(n * 1e3) / 1e3 + 0).join(" ");
  return Array.from({ length: array.length / 6 }, (_, k) => [place(k * 2), place(k * 2 + 1)].sort().join(" — ")).sort();
};
const triangles = (...points: number[]) => new BufferGeometry().setAttribute("position", new BufferAttribute(Float32Array.from(points), 3));

test("a box has twelve edges, and a line across each of its six sides besides", () => {
  const box = new BoxGeometry(2, 2, 2);
  const [edges, wires] = [lines(new EdgesGeometry(box)), lines(new WireframeGeometry(box))];
  expect([edges.length, new Set(edges).size, wires.length, new Set(wires).size]).toEqual([12, 12, 18, 18]);
  // Along an edge only one number changes, and across a side two.
  const changes = (line: string) => {
    const [one, other] = line.split(" — ").map((place) => place.split(" "));
    return one!.filter((n, i) => n !== other![i]).length;
  };
  expect(edges.map(changes)).toEqual(new Array(12).fill(1));
  expect(wires.map(changes).sort()).toEqual([...new Array(12).fill(1), ...new Array(6).fill(2)]);
  expect(wires).toEqual(expect.arrayContaining(edges));
});

test("flat ground has no lines on it, only round it", () => {
  const edges = lines(new EdgesGeometry(new PlaneGeometry(2, 2, 2, 2)));
  expect(edges).toHaveLength(8);
  for (const line of edges) expect(line).not.toContain("0 0 0");
  expect(lines(new WireframeGeometry(new PlaneGeometry(2, 2, 2, 2)))).toHaveLength(16);
});

test("how sharp an edge has to be is up to whoever asks", () => {
  // From one side to the next a column of 32 sides turns by 11.25 degrees.
  const column = new CylinderGeometry(1, 1, 2, 32);
  expect(new EdgesGeometry(column, 11).getAttribute("position").count).toBe(2 * 96);
  expect(new EdgesGeometry(column, 12).getAttribute("position").count).toBe(2 * 64);
  expect(new EdgesGeometry(column, 91).getAttribute("position").count).toBe(0);
});

test("points that are a hair's breadth apart count as one", () => {
  const nearly = 0.00001;
  const square = triangles(0, 0, 0, 1, 0, 0, 1, 1, 0, nearly, 0, 0, 1, 1, nearly, 0, 1, 0);
  expect(lines(new EdgesGeometry(square))).toHaveLength(4);
  const apart = triangles(0, 0, 0, 1, 0, 0, 1, 1, 0, 0.01, 0, 0, 1, 1, 0.01, 0, 1, 0);
  expect(lines(new EdgesGeometry(apart))).toHaveLength(6);
});

test("a triangle without a surface has no edges", () => {
  expect(new EdgesGeometry(triangles(0, 0, 0, 1, 0, 0, 1, 0, 0)).getAttribute("position").count).toBe(0);
});

test("of a shape with groups, only what is in them becomes lines", () => {
  const box = new BoxGeometry();
  box.clearGroups();
  box.addGroup(6, 6);
  // One side, and a line across it.
  expect(lines(new WireframeGeometry(box))).toHaveLength(5);
});

test("both know what they were made of, and are empty without a shape", () => {
  const box = new BoxGeometry();
  const [edges, wires] = [new EdgesGeometry(box, 30), new WireframeGeometry(box)];
  expect([edges.type, edges.parameters, wires.type, wires.parameters]).toEqual([
    "EdgesGeometry",
    { geometry: box, thresholdAngle: 30 },
    "WireframeGeometry",
    { geometry: box },
  ]);
  expect([new EdgesGeometry().parameters, new EdgesGeometry().attributes, new WireframeGeometry().attributes]).toEqual([
    { geometry: null, thresholdAngle: 1 },
    {},
    {},
  ]);
});

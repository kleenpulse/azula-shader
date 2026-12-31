/** Rarer things that objects, geometries and cameras can do. */
import { afterAll, beforeEach, expect, mock, spyOn, test } from "bun:test";
import * as A from "../index.ts";
import { warn } from "../core/tell.ts";

const warned = spyOn(console, "warn");
beforeEach(() => void warned.mockClear().mockImplementation(() => {}));
afterAll(() => warned.mockRestore());

const round = (numbers: readonly number[]) => numbers.map((n) => Math.round(n * 1e6) / 1e6 + 0);
/** Three points, and another shape in which each of them is a unit higher. */
function flag(): A.BufferGeometry {
  const geometry = new A.BufferGeometry();
  geometry.setAttribute("position", new A.Float32BufferAttribute([0, 0, 0, 1, 0, 0, 0, 1, 0], 3));
  geometry.setAttribute("normal", new A.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 0, 0, 1], 3));
  geometry.setAttribute("uv", new A.Float32BufferAttribute([0, 0, 1, 0, 0, 1], 2));
  geometry.morphAttributes.position = [Object.assign(new A.Float32BufferAttribute([0, 0, 1, 1, 0, 1, 0, 1, 1], 3), { name: "up" })];
  geometry.morphAttributes.normal = [new A.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0], 3)];
  return geometry;
}

test("whether new objects keep their matrices up to date by themselves can be said for all of them", () => {
  A.Object3D.DEFAULT_MATRIX_AUTO_UPDATE = false;
  A.Object3D.DEFAULT_MATRIX_WORLD_AUTO_UPDATE = false;
  try {
    expect(new A.Mesh()).toMatchObject({ matrixAutoUpdate: false, matrixWorldAutoUpdate: false });
  } finally {
    A.Object3D.DEFAULT_MATRIX_AUTO_UPDATE = true;
    A.Object3D.DEFAULT_MATRIX_WORLD_AUTO_UPDATE = true;
  }
  expect(new A.Mesh()).toMatchObject({ matrixAutoUpdate: true, matrixWorldAutoUpdate: true });
});

test("any attribute of a point can be asked for, with its other shapes in it", () => {
  const mesh = new A.Mesh(flag());
  expect(mesh.getVertexAttribute("uv", 1, new A.Vector2()).toArray()).toEqual([1, 0]);
  mesh.morphTargetInfluences![0] = 0.5;
  expect(mesh.getVertexAttribute("position", 1, new A.Vector3()).toArray()).toEqual([1, 0, 0.5]);
  expect(mesh.getVertexAttribute("position", 1, new A.Vector3())).toEqual(mesh.getVertexPosition(1, new A.Vector3()));
  expect(mesh.getVertexAttribute("normal", 1, new A.Vector3()).toArray()).toEqual([0, 0.5, 0.5]);
});

test("the bones turn the directions of a skin, and move its points", () => {
  const geometry = flag();
  geometry.setAttribute("skinIndex", new A.Uint16BufferAttribute(new Uint16Array(12), 4));
  geometry.setAttribute("skinWeight", new A.Float32BufferAttribute([1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0], 4));
  const skin = new A.SkinnedMesh(geometry);
  const bone = new A.Bone();
  skin.add(bone);
  skin.bind(new A.Skeleton([bone]));
  bone.position.x = 5;
  bone.rotation.x = -Math.PI / 2;
  skin.updateMatrixWorld(true);
  expect(round(skin.getVertexAttribute("normal", 2, new A.Vector3()).toArray())).toEqual([0, 1, 0]);
  expect(round(skin.getVertexAttribute("position", 2, new A.Vector3()).toArray())).toEqual([5, 0, -1]);
  expect(skin.getVertexAttribute("uv", 2, new A.Vector2()).toArray()).toEqual([0, 1]);
});

test("lines and points can take on other shapes, too", () => {
  for (const Kind of [A.Line, A.LineSegments, A.Points]) {
    const drawn = new Kind(flag());
    expect([drawn.morphTargetInfluences, drawn.morphTargetDictionary]).toEqual([[0], { up: 0 }]);
    drawn.morphTargetInfluences![0] = 0.7;
    const copy = drawn.clone();
    expect(copy.morphTargetInfluences).toEqual([0.7]);
    copy.updateMorphTargets();
    expect([copy.morphTargetInfluences, drawn.morphTargetInfluences]).toEqual([[0], [0.7]]);
  }
  expect(new A.Points().morphTargetInfluences).toBeUndefined();
});

test("what the bones do can be had as a picture that is kept up to date", () => {
  const bones = Array.from({ length: 5 }, () => new A.Bone());
  const skeleton = new A.Skeleton(bones);
  expect(skeleton.boneTexture).toBeNull();
  const { boneTexture } = skeleton.computeBoneTexture();
  // Four points for each of five bones, in a square of a size that is a multiple of four.
  expect(boneTexture!.image).toMatchObject({ width: 8, height: 8 });
  bones[1]!.position.y = 3;
  bones[1]!.updateMatrixWorld();
  skeleton.update();
  expect((boneTexture!.image.data as Float32Array).slice(16 + 12, 16 + 16)).toEqual(new Float32Array([0, 3, 0, 1]));
  expect(boneTexture!.version).toBe(2);
  skeleton.update();
  expect(boneTexture!.version).toBe(2);
  // More bones than there is room for.
  skeleton.bones.push(...Array.from({ length: 20 }, () => new A.Bone()));
  skeleton.boneInverses = [];
  skeleton.init();
  skeleton.update();
  expect(skeleton.boneInverses).toHaveLength(25);
  expect(skeleton.boneTexture!.image).toMatchObject({ width: 12, height: 12 });
  skeleton.dispose();
  expect(skeleton.boneTexture).toBeNull();
});

test("the six sides of a camera for skies can be set right again", () => {
  const camera = new A.CubeCamera(0.1, 10, new A.WebGLCubeRenderTarget(4));
  const looks = () => camera.children.map((side) => side.getWorldDirection(new A.Vector3()).toArray()).map(round);
  const sides = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]; // prettier-ignore
  camera.updateMatrixWorld();
  expect(looks()).toEqual(sides);
  camera.children[2]!.rotation.set(1, 2, 3);
  camera.updateCoordinateSystem();
  camera.updateMatrixWorld();
  expect(looks()).toEqual(sides);
});

test("a ray can point where a controller points", () => {
  const hand = new A.Group();
  hand.position.set(1, 2, 3);
  hand.rotation.y = Math.PI / 2;
  hand.scale.setScalar(3);
  hand.updateMatrixWorld();
  const { ray } = new A.Raycaster().setFromXRController(hand);
  expect([ray.origin.toArray(), round(ray.direction.toArray())]).toEqual([[1, 2, 3], [-1, 0, 0]]); // prettier-ignore
});

test("several cameras see together what one of them sees", () => {
  const cameras = [-1, 1].map((side) => {
    const camera = new A.PerspectiveCamera(60, 1, 0.1, 100);
    camera.position.x = side * 10;
    camera.updateMatrixWorld();
    return camera;
  });
  const both = new A.FrustumArray().setFromArrayCamera({ cameras });
  const sees = (x: number, what = both) => what.containsPoint(new A.Vector3(x, 0, -5));
  expect([-10, 0, 10].map((x) => sees(x))).toEqual([true, false, true]);
  const box = new A.Mesh(new A.BoxGeometry());
  box.position.set(10, 0, -5);
  box.updateMatrixWorld();
  expect(both.intersectsObject(box)).toBe(true);
  expect(both.intersectsBox(new A.Box3().setFromObject(box))).toBe(true);
  expect(both.intersectsSphere(new A.Sphere(new A.Vector3(0, 0, -5), 1))).toBe(false);
  // A copy does not follow the first one.
  const copy = both.clone();
  both.setFromArrayCamera({ cameras: cameras.slice(1) });
  expect([sees(-10), sees(-10, copy), both.getFrustum(1)]).toEqual([false, true, undefined]);
});

test("attributes say when nobody needs them any more", () => {
  const position = new A.Float32BufferAttribute([0, 0, 0], 3);
  const heard = mock();
  position.addEventListener("dispose", heard);
  position.dispose();
  expect(heard).toHaveBeenCalledTimes(1);
  expect(heard.mock.calls[0]![0].target).toBe(position);
});

test("numbers for a card that decides by itself how much it draws are kept", () => {
  const geometry = new A.BufferGeometry();
  expect([geometry.getIndirect(), geometry.indirectOffset]).toEqual([null, 0]);
  const numbers = new A.Uint32BufferAttribute([3, 1, 0, 0], 1);
  expect(geometry.setIndirect(numbers, 4)).toBe(geometry);
  expect([geometry.getIndirect(), geometry.indirectOffset, new A.BufferGeometry().indirect]).toEqual([numbers, 4, null]);
});

test("numbers that lie on the card already say what they are", () => {
  const [first, second] = [{ first: true }, { second: true }] as WebGLBuffer[];
  const attribute = new A.GLBufferAttribute(first!, 5126, 3, 4, 100);
  expect(attribute).toMatchObject({ isGLBufferAttribute: true, buffer: first, type: 5126, itemSize: 3, elementSize: 4, count: 100, normalized: false });
  attribute.setBuffer(second!).setType(5123, 2).setItemSize(2).setCount(7).needsUpdate = true;
  expect(attribute).toMatchObject({ buffer: second, type: 5123, elementSize: 2, itemSize: 2, count: 7, version: 1 });
});

test("a shadow by itself is written as it stands in its lamp", () => {
  const sun = new A.DirectionalLight();
  sun.shadow.radius = 4;
  const { uuid: _, ...camera } = sun.shadow.toJSON().camera as Record<string, unknown>;
  expect(sun.shadow.toJSON()).toMatchObject({ radius: 4, mapSize: [512, 512] });
  expect((sun.toJSON().object.shadow as { camera: object }).camera).toMatchObject(camera);
});

test("somebody else can listen to what the engine has to say", () => {
  const heard = mock();
  A.setConsoleFunction(heard);
  try {
    expect(A.getConsoleFunction() as unknown).toBe(heard);
    warn("the lamp is off.");
    expect(heard.mock.calls[0]!.join(" ")).toContain("the lamp is off.");
    expect(warned).not.toHaveBeenCalled();
  } finally {
    A.setConsoleFunction(null as never);
  }
  warn("the lamp is on.");
  expect(warned.mock.calls.flat().join()).toContain("the lamp is on.");
});

test("the constants have the numbers that three.js has for them", () => {
  const { AlphaFormat, RGBIntegerFormat, UnsignedShort4444Type, UnsignedShort5551Type } = A;
  expect([AlphaFormat, RGBIntegerFormat, UnsignedShort4444Type, UnsignedShort5551Type]).toEqual([1021, 1032, 1017, 1018]);
  expect([A.ConstantColorFactor, A.OneMinusConstantColorFactor, A.ConstantAlphaFactor, A.OneMinusConstantAlphaFactor]).toEqual([211, 212, 213, 214]);
  expect([A.StaticReadUsage, A.DynamicReadUsage, A.StreamReadUsage, A.StaticCopyUsage, A.DynamicCopyUsage, A.StreamCopyUsage]).toEqual([
    35045, 35049, 35041, 35046, 35050, 35042,
  ]);
  expect([A.VSMShadowMap, A.GLSL1, A.MaterialBlending]).toEqual([3, "100", 6]);
  expect([A.NoNormalPacking, A.NormalRGPacking, A.NormalGAPacking]).toEqual(["", "rg", "ga"]);
  expect([A.TimestampQuery, A.InterpolationSamplingType.PERSPECTIVE, A.InterpolationSamplingMode.CENTROID]).toEqual([
    { COMPUTE: "compute", RENDER: "render" },
    "perspective",
    "centroid",
  ]);
});

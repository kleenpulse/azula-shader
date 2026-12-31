import { expect, spyOn, test } from "bun:test";
import {
  Euler,
  Frustum,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  Object3D,
  OrthographicCamera,
  PerspectiveCamera,
  PlaneGeometry,
  Quaternion,
  Raycaster,
  Sprite,
  SpriteMaterial,
  Vector2,
  Vector3,
  DoubleSide,
} from "../index.ts";

function dice(seed: number): () => number {
  let s = seed;
  return () => {
    s = (Math.imul(s, 1103515245) + 12345) >>> 0;
    return ((s >>> 8) & 0xffffff) / 0x1000000;
  };
}

/** A rectangle that is turned the way a sprite turns by itself, so that what is true for it has to be true for the sprite. */
function likeness(sprite: Sprite, camera: PerspectiveCamera | OrthographicCamera): Mesh {
  const { rotation, sizeAttenuation } = sprite.material;
  const plane = new PlaneGeometry().translate(0.5 - sprite.center.x, 0.5 - sprite.center.y, 0);
  const mesh = new Mesh(plane, new MeshBasicMaterial({ side: DoubleSide }));
  mesh.position.copy(sprite.getWorldPosition(new Vector3()));
  mesh.quaternion.copy(camera.quaternion).multiply(new Quaternion().setFromEuler(new Euler(0, 0, rotation)));
  mesh.scale.copy(sprite.getWorldScale(new Vector3()));
  if (!sizeAttenuation && "isPerspectiveCamera" in camera) mesh.scale.multiplyScalar(-mesh.position.clone().applyMatrix4(camera.matrixWorldInverse).z);
  // The picture is turned after it has been stretched.
  mesh.updateMatrixWorld();
  return mesh;
}

test("a ray meets a sprite where it would meet a rectangle that looks at the camera", () => {
  const roll = dice(4);
  const raycaster = new Raycaster();
  let met = 0;
  for (let i = 0; i < 4000; i++) {
    const camera = i % 3 ? new PerspectiveCamera(60, 1.5, 0.1, 100) : new OrthographicCamera(-6, 6, 4, -4, 0.1, 100);
    camera.position.set(roll() * 8 - 4, roll() * 8 - 4, 10);
    camera.lookAt(roll() * 2 - 1, roll() * 2 - 1, 0);
    camera.updateMatrixWorld();
    const group = new Object3D();
    group.position.set(roll() - 0.5, roll() - 0.5, roll() - 0.5);
    group.rotation.set(roll() * 6, roll() * 6, roll() * 6);
    const attenuated = i % 5 > 0;
    const sprite = new Sprite(new SpriteMaterial({ rotation: roll() * 7, sizeAttenuation: attenuated }));
    sprite.center.set(roll() * 1.4 - 0.2, roll() * 1.4 - 0.2);
    sprite.position.set(roll() * 4 - 2, roll() * 4 - 2, roll() * 4 - 2);
    sprite.scale.set(roll() * 4, roll() * 4, 1).multiplyScalar(attenuated ? 1 : 0.1);
    group.add(sprite);
    group.updateMatrixWorld();
    const aim = sprite.getWorldPosition(new Vector3()).project(camera);
    raycaster.setFromCamera(new Vector2(aim.x + roll() * 0.4 - 0.2, aim.y + roll() * 0.4 - 0.2), camera);
    const [hit] = raycaster.intersectObject(sprite);
    const [other] = raycaster.intersectObject(likeness(sprite, camera));
    expect(hit === undefined).toBe(other === undefined);
    if (!hit || !other) continue;
    met++;
    expect(hit.object).toBe(sprite);
    expect(hit.distance).toBeCloseTo(other.distance, 8);
    expect(hit.point.distanceTo(other.point)).toBeLessThan(1e-8);
    expect(hit.uv!.distanceTo(other.uv!)).toBeLessThan(1e-6);
  }
  expect(met).toBeGreaterThan(500);
});

test("a ray only finds sprites between its two ends, and none behind it", () => {
  const camera = new PerspectiveCamera(60, 1, 0.1, 100);
  camera.position.z = 5;
  camera.updateMatrixWorld();
  const sprite = new Sprite();
  const raycaster = new Raycaster();
  raycaster.setFromCamera(new Vector2(), camera);
  expect(raycaster.intersectObject(sprite)[0]!.distance).toBeCloseTo(5, 12);
  raycaster.far = 4.9;
  expect(raycaster.intersectObject(sprite)).toHaveLength(0);
  Object.assign(raycaster, { near: 5.1, far: Infinity });
  expect(raycaster.intersectObject(sprite)).toHaveLength(0);
  raycaster.near = 0;
  sprite.position.z = 9;
  sprite.updateMatrixWorld();
  expect(raycaster.intersectObject(sprite)).toHaveLength(0);
});

test("looking for a sprite without a camera says what is missing", () => {
  const said = spyOn(console, "error").mockImplementation(() => {});
  expect(new Raycaster(new Vector3(0, 0, 5), new Vector3(0, 0, -1)).intersectObject(new Sprite())).toHaveLength(0);
  expect(said.mock.calls[0]![0]).toContain("raycaster.camera");
  said.mockRestore();
});

test("sprites share one square as long as they hang on the same point of it", () => {
  const [a, b] = [new Sprite(), new Sprite()];
  expect(a.geometry).toBe(b.geometry);
  a.center.set(0.5, 0);
  expect(a.geometry).not.toBe(b.geometry);
  b.center.y = 0;
  expect(a.geometry).toBe(b.geometry);
  expect([...a.geometry.attributes.position!.array]).toEqual([-0.5, 0, 0, 0.5, 0, 0, 0.5, 1, 0, -0.5, 1, 0]);
  a.center = new Vector2(0.5, 0.5);
  expect(a.geometry).toBe(new Sprite().geometry);
});

test("the ball around a sprite has room for it whichever way it looks", () => {
  const sprite = new Sprite();
  expect(sprite.geometry.boundingSphere!.radius).toBeCloseTo(Math.SQRT1_2, 12);
  sprite.center.set(0, 1);
  const { center, radius } = sprite.geometry.boundingSphere!;
  expect(center.length()).toBe(0);
  expect(radius).toBeCloseTo(Math.SQRT2, 12);
  // It hangs below the edge of the picture, but it reaches up into it.
  const camera = new PerspectiveCamera(90, 1, 0.1, 100);
  const frustum = new Frustum().setFromProjectionMatrix(new Matrix4().copy(camera.projectionMatrix));
  sprite.position.set(0, -11, -10);
  sprite.updateMatrixWorld();
  expect(sprite.intersectsFrustum(frustum)).toBe(true);
  sprite.position.y = -13;
  sprite.updateMatrixWorld();
  expect(sprite.intersectsFrustum(frustum)).toBe(false);
});

test("a copy of a sprite hangs on the same point and has the same material, but goes its own way", () => {
  const sprite = new Sprite(new SpriteMaterial({ color: 0xff0000, rotation: 1 }));
  sprite.center.set(0.2, 0.3);
  sprite.scale.set(3, 4, 1);
  const copy = sprite.clone();
  expect(copy).toBeInstanceOf(Sprite);
  expect(copy.center.toArray()).toEqual([0.2, 0.3]);
  expect(copy.material).toBe(sprite.material);
  expect(copy.scale.toArray()).toEqual([3, 4, 1]);
  copy.center.x = 0.9;
  expect(sprite.center.x).toBe(0.2);
  const vector = sprite.center.clone();
  vector.x = 7;
  expect(sprite.center.x).toBe(0.2);
  expect(vector).toBeInstanceOf(Vector2);
});

test("a sprite throws no shadow", () => {
  const sprite = new Sprite();
  sprite.castShadow = true;
  expect(sprite.castShadow).toBe(false);
});

test("the material of a sprite can be seen through from the start", () => {
  const material = new SpriteMaterial({ rotation: 0.5 });
  expect(material.type).toBe("SpriteMaterial");
  expect([material.isSpriteMaterial, material.transparent, material.sizeAttenuation, material.fog, material.rotation]).toEqual([true, true, true, true, 0.5]);
  const copy = material.clone();
  expect(copy).toBeInstanceOf(SpriteMaterial);
  expect(copy.rotation).toBe(0.5);
});

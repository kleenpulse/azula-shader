/** Skins that hang on bones: where the bones take each point, and what a copy of a model needs to move by itself. */
import { expect, spyOn, test } from "bun:test";
import { AttachedBindMode, DetachedBindMode } from "../core/constants.ts";
import { BufferAttribute } from "../core/geometry/attribute.ts";
import { BufferGeometry } from "../core/geometry/geometry.ts";
import { Frustum } from "../core/math/frustum.ts";
import { Matrix4 } from "../core/math/matrix4.ts";
import { Vector3 } from "../core/math/vector3.ts";
import { Vector4 } from "../core/math/vector4.ts";
import { Bone } from "../core/objects/bone.ts";
import { PerspectiveCamera } from "../core/objects/camera.ts";
import { cloneSkinned } from "../core/objects/cloneskinned.ts";
import { Group } from "../core/objects/group.ts";
import { Object3D } from "../core/objects/object3d.ts";
import { Scene } from "../core/objects/scene.ts";
import { Skeleton } from "../core/objects/skeleton.ts";
import { SkinnedMesh } from "../core/objects/skinnedmesh.ts";
import { watchOf } from "../core/objects/watch.ts";

const QUARTER = Math.PI / 2;
const IDENTITY = new Matrix4().elements;
const near = (numbers: readonly number[], digits = 9) => numbers.map((n) => expect.closeTo(n, digits));
const named = <T extends Object3D>(object: T, name: string, ...inside: Object3D[]): T => Object.assign(object, { name }).add(...inside);

/** A shoulder at 0, and an elbow two above it. */
function bones() {
  const elbow = named(new Bone(), "elbow");
  elbow.position.y = 2;
  const shoulder = named(new Bone(), "shoulder", elbow);
  shoulder.updateMatrixWorld();
  return { shoulder, elbow };
}
/** An arm of three points: one on the shoulder, one on the elbow, and one that hangs on both. */
function arm() {
  const { shoulder, elbow } = bones();
  const geometry = new BufferGeometry()
    .setAttribute("position", new BufferAttribute(Float32Array.of(0, 1, 0, 0, 3, 0, 0.5, 2, 0), 3))
    .setAttribute("skinIndex", new BufferAttribute(Uint16Array.of(0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0), 4))
    .setAttribute("skinWeight", new BufferAttribute(Float32Array.of(1, 0, 0, 0, 1, 0, 0, 0, 0.5, 0.5, 0, 0), 4));
  const mesh = named(new SkinnedMesh(geometry), "arm");
  const model = new Group().add(shoulder, mesh);
  mesh.bind(new Skeleton([shoulder, elbow]));
  return { model, mesh, shoulder, elbow };
}
/** Where the points of a mesh are in the world. */
function points(mesh: SkinnedMesh): number[][] {
  let top: Object3D = mesh;
  while (top.parent) top = top.parent;
  top.updateMatrixWorld();
  return [0, 1, 2].map((i) => mesh.getVertexPosition(i, new Vector3()).applyMatrix4(mesh.matrixWorld).toArray());
}

test("a bone is a thing like any other", () => {
  const { shoulder } = bones();
  expect([shoulder.isBone, shoulder.type, shoulder.clone() instanceof Bone, shoulder.clone().children[0] instanceof Bone]).toEqual([true, "Bone", true, true]);
});

test("a skeleton says what each bone does to the points that hang on it", () => {
  const { shoulder, elbow } = bones();
  const skeleton = new Skeleton([shoulder, elbow]);
  expect(skeleton.boneMatrices).toHaveLength(32);
  skeleton.update();
  expect([...skeleton.boneMatrices]).toEqual([...IDENTITY, ...IDENTITY]);
  shoulder.position.set(1, 2, 3);
  elbow.rotation.z = QUARTER;
  shoulder.updateMatrixWorld();
  skeleton.update();
  // Column by column. What is at the elbow stays there while the rest turns around it.
  expect([...skeleton.boneMatrices.subarray(0, 16)]).toEqual([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 1, 2, 3, 1]);
  expect([...skeleton.boneMatrices.subarray(16)]).toEqual(near([0, 1, 0, 0, -1, 0, 0, 0, 0, 0, 1, 0, 3, 4, 3, 1], 6));
});

test("its version only goes up when a number has changed", () => {
  const { shoulder, elbow } = bones();
  const skeleton = new Skeleton([shoulder, elbow]);
  const next = () => {
    shoulder.updateMatrixWorld();
    skeleton.update();
    return skeleton.version;
  };
  expect([next(), next(), next()]).toEqual([1, 1, 1]);
  elbow.position.x = 1;
  expect([next(), next()]).toEqual([2, 2]);
  // There and back is no change.
  elbow.position.x = 5;
  elbow.position.x = 1;
  expect(next()).toBe(2);
  elbow.quaternion.set(0, 0, 0.6, 0.8);
  expect([next(), next()]).toEqual([3, 3]);
});

test("bones can be exchanged, added or missing", () => {
  const { shoulder, elbow } = bones();
  const skeleton = new Skeleton([shoulder, undefined as unknown as Bone]);
  shoulder.position.x = 4;
  shoulder.updateMatrixWorld();
  skeleton.update();
  expect([...skeleton.boneMatrices]).toEqual([...new Matrix4().makeTranslation(4, 0, 0).elements, ...IDENTITY]);
  skeleton.bones[1] = elbow;
  skeleton.update();
  expect([...skeleton.boneMatrices.subarray(28)]).toEqual([4, 2, 0, 1]);
  skeleton.bones.push(shoulder);
  skeleton.boneInverses.push(new Matrix4());
  const { version } = skeleton;
  skeleton.update();
  expect([...skeleton.boneMatrices.subarray(44)]).toEqual([4, 0, 0, 1]);
  expect(skeleton.version).toBe(version + 1);
});

test("as long as no bone moves, nothing is worked out", () => {
  const { shoulder, elbow } = bones();
  const skeleton = new Skeleton([shoulder, elbow]);
  skeleton.update();
  // Nobody else should write there, but so one can see whether the skeleton does.
  skeleton.boneMatrices[0] = 7;
  const next = () => {
    shoulder.updateMatrixWorld();
    skeleton.update();
    return skeleton.boneMatrices[0];
  };
  expect([next(), next()]).toEqual([7, 7]);
  elbow.position.x = 1;
  expect(next()).toBe(1);
  // Another list has to be filled from the start.
  skeleton.boneMatrices = new Float32Array(32);
  expect(next()).toBe(1);
  expect([...skeleton.boneMatrices.subarray(28)]).toEqual([1, 0, 0, 1]);
});

test("a skeleton notices whatever else changes what its bones do", () => {
  const { shoulder, elbow } = bones();
  const skeleton = new Skeleton([shoulder, elbow], [new Matrix4(), new Matrix4()]);
  const other = skeleton.clone();
  const heights = () => {
    shoulder.updateMatrixWorld();
    return [skeleton, other].map((each) => {
      each.update();
      return each.boneMatrices[29];
    });
  };
  expect(heights()).toEqual([2, 2]);
  skeleton.boneInverses = [new Matrix4(), new Matrix4().makeTranslation(0, 1, 0)];
  expect(heights()).toEqual([3, 2]);
  skeleton.boneInverses[1] = new Matrix4().makeTranslation(0, 10, 0);
  expect(heights()).toEqual([12, 2]);
  // Both kinds of matrices may be filled by hand.
  elbow.matrixAutoUpdate = false;
  elbow.matrix.makeTranslation(0, 5, 0);
  expect(heights()).toEqual([15, 5]);
  elbow.matrixWorldAutoUpdate = false;
  elbow.matrixWorld.makeTranslation(0, 8, 0);
  expect(heights()).toEqual([18, 8]);
  skeleton.calculateInverses();
  expect(heights()).toEqual([0, 8]);
});

test("bones can be put back where they belong", () => {
  const { shoulder, elbow } = bones();
  const holder = new Group().add(shoulder);
  holder.position.set(5, 0, 0);
  const skeleton = new Skeleton([shoulder, elbow]);
  shoulder.rotation.set(1, 2, 3);
  elbow.position.set(7, 7, 7);
  elbow.scale.setScalar(2);
  skeleton.pose();
  expect([...elbow.position.toArray(), ...elbow.scale.toArray(), ...shoulder.position.toArray()]).toEqual(near([0, 2, 0, 1, 1, 1, 0, 0, 0]));
  expect(Math.abs(shoulder.quaternion.w)).toBeCloseTo(1, 9);
  // They belong there as seen from the thing that holds them, wherever that is.
  holder.updateMatrixWorld();
  expect(elbow.getWorldPosition(new Vector3()).toArray()).toEqual(near([5, 2, 0]));
});

test("bones that are put back can go where they were before", () => {
  const { shoulder, elbow } = bones();
  const skeleton = new Skeleton([shoulder, elbow]);
  const shift = () => {
    skeleton.update();
    return skeleton.boneMatrices[28];
  };
  const move = () => {
    elbow.position.x = 3;
    shoulder.updateMatrixWorld();
  };
  move();
  expect(shift()).toBe(3);
  // It is enough to put them back. Nobody has to work out first where they are in the world.
  skeleton.pose();
  expect(shift()).toBe(0);
  move();
  expect(shift()).toBe(3);
});

test("a skeleton follows its bones through a scene that is drawn", () => {
  const { shoulder, elbow } = bones();
  const watch = watchOf(new Scene().add(shoulder));
  // Until now nobody has asked these bones for their matrices.
  const skeleton = new Skeleton([shoulder, elbow], [new Matrix4(), new Matrix4()]);
  const next = () => {
    watch.settle();
    skeleton.update();
    return [...skeleton.boneMatrices.subarray(28, 30), skeleton.version];
  };
  expect([next(), next()].flat()).toEqual([0, 2, 1, 0, 2, 1]);
  elbow.position.x = 3;
  expect([next(), next()].flat()).toEqual([3, 2, 2, 3, 2, 2]);
  shoulder.position.y = 1;
  expect(next()).toEqual([3, 3, 3]);
});

test("a skeleton that is given its inverse matrices does not look where the bones are", () => {
  const { shoulder, elbow } = bones();
  const inverses = [new Matrix4(), new Matrix4().makeTranslation(0, -5, 0)];
  const skeleton = new Skeleton([shoulder, elbow], inverses);
  expect(skeleton.boneInverses).toBe(inverses);
  skeleton.update();
  expect([...skeleton.boneMatrices.subarray(28)]).toEqual([0, -3, 0, 1]);
  const warned = spyOn(console, "warn").mockImplementation(() => {});
  expect(new Skeleton([shoulder, elbow], [new Matrix4()]).boneInverses.map(({ elements }) => elements)).toEqual([IDENTITY, IDENTITY]);
  expect(warned.mock.calls).toEqual([["Azula.shader: a skeleton of 2 bones was given 1 inverse matrices, which are not used."]]);
  warned.mockRestore();
});

test("a copy of a skeleton has the same bones, and matrices of its own", () => {
  const { shoulder, elbow } = bones();
  const skeleton = new Skeleton([shoulder, elbow]);
  const copy = skeleton.clone();
  expect([copy.bones, copy.boneInverses]).toEqual([skeleton.bones, skeleton.boneInverses]);
  expect(copy.bones).not.toBe(skeleton.bones);
  expect(copy.boneMatrices).not.toBe(skeleton.boneMatrices);
  expect(copy.uuid).not.toBe(skeleton.uuid);
  expect([copy.getBoneByName("elbow"), copy.getBoneByName("knee")]).toEqual([elbow, undefined]);
  // To say where the bones of one belong now does not change the other.
  elbow.position.y = 9;
  shoulder.updateMatrixWorld();
  copy.calculateInverses();
  expect(skeleton.boneInverses[1]!.elements[13]).toBe(-2);
  let told = 0;
  skeleton.addEventListener("dispose", () => told++);
  skeleton.dispose();
  expect(told).toBe(1);
});

test("points go where their bones go, and stay in between when they hang on two", () => {
  const { mesh, shoulder, elbow } = arm();
  expect([mesh.isSkinnedMesh, mesh.isMesh, mesh.type, mesh.bindMode]).toEqual([true, true, "SkinnedMesh", AttachedBindMode]);
  // prettier-ignore
  expect(points(mesh)).toEqual([[0, 1, 0], [0, 3, 0], [0.5, 2, 0]].map((p) => near(p)));
  elbow.rotation.z = QUARTER;
  // prettier-ignore
  expect(points(mesh)).toEqual([[0, 1, 0], [-1, 2, 0], [0.25, 2.25, 0]].map((p) => near(p)));
  shoulder.position.x = 10;
  // prettier-ignore
  expect(points(mesh)).toEqual([[10, 1, 0], [9, 2, 0], [10.25, 2.25, 0]].map((p) => near(p)));
  mesh.pose();
  // prettier-ignore
  expect(points(mesh)).toEqual([[0, 1, 0], [0, 3, 0], [0.5, 2, 0]].map((p) => near(p)));
});

test("a direction is only turned", () => {
  const { model, mesh, elbow } = arm();
  elbow.rotation.z = QUARTER;
  elbow.position.x = 3;
  model.updateMatrixWorld();
  expect(mesh.applyBoneTransform(1, new Vector4(1, 0, 0, 0)).toArray()).toEqual(near([0, 1, 0, 0]));
  expect(mesh.applyBoneTransform(1, new Vector4(0, 3, 0, 1)).toArray()).toEqual(near([2, 2, 0, 1]));
});

test("an attached skin is where its bones are, and to a detached one the place of the mesh is added", () => {
  const { mesh } = arm();
  mesh.position.x = 100;
  mesh.scale.setScalar(3);
  expect(points(mesh)[1]).toEqual(near([0, 3, 0]));
  mesh.bindMode = DetachedBindMode;
  expect(points(mesh)[1]).toEqual(near([100, 9, 0]));
});

test("a mesh may have been anywhere when its skin was laid around the bones", () => {
  const { mesh, elbow } = arm();
  mesh.position.set(0, 0, 7);
  mesh.bind(mesh.skeleton);
  expect(mesh.bindMatrix.elements.slice(12)).toEqual([0, 0, 7, 1]);
  expect(points(mesh)[1]).toEqual(near([0, 3, 7]));
  elbow.rotation.x = QUARTER;
  // Seven in front of the elbow becomes seven below it.
  expect(points(mesh)[1]).toEqual(near([0, -5, 1]));
  // With a matrix of its own, nobody looks where the mesh is.
  mesh.bind(mesh.skeleton, new Matrix4());
  expect(points(mesh)[1]).toEqual(near([0, 2, 1]));
});

test("the weights of a point can be made to add up to one", () => {
  const { mesh } = arm();
  const weigh = (weights: BufferAttribute) => {
    mesh.geometry.setAttribute("skinWeight", weights);
    mesh.normalizeSkinWeights();
    return [...weights.array];
  };
  const floats = new BufferAttribute(Float32Array.of(2, 1, 1, 0, 0, 0, 0, 0, 0.25, 0.25, 0, 0), 4);
  expect(weigh(floats)).toEqual([0.5, 0.25, 0.25, 0, 1, 0, 0, 0, 0.5, 0.5, 0, 0]);
  expect(floats.version).toBe(1);
  const bytes = Uint8Array.of(51, 0, 0, 0, 60, 20, 0, 0, 255, 255, 255, 255);
  expect(weigh(new BufferAttribute(bytes, 4, true))).toEqual([255, 0, 0, 0, 191, 64, 0, 0, 64, 64, 64, 64]);
});

test("a skin has a box and a ball of its own, around where its bones hold it", () => {
  const { model, mesh, elbow } = arm();
  expect([mesh.boundingBox, mesh.boundingSphere]).toEqual([null, null]);
  elbow.rotation.z = QUARTER;
  model.updateMatrixWorld();
  mesh.computeBoundingBox();
  expect([...mesh.boundingBox!.min.toArray(), ...mesh.boundingBox!.max.toArray()]).toEqual(near([-1, 1, 0, 0.25, 2.25, 0]));
  mesh.computeBoundingSphere();
  const { center, radius } = mesh.boundingSphere!;
  for (const p of points(mesh)) expect(center.distanceTo(new Vector3().fromArray(p))).toBeLessThanOrEqual(radius + 1e-9);
  expect(radius).toBeLessThan(1);
});

test("whether a skin is in sight goes by its bones, not by its geometry", () => {
  const { model, mesh, shoulder } = arm();
  const camera = new PerspectiveCamera(50, 1, 0.1, 100);
  camera.position.set(50, 2, 10);
  camera.updateMatrixWorld();
  const frustum = new Frustum().setFromProjectionMatrix(new Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
  model.updateMatrixWorld();
  expect(mesh.intersectsFrustum(frustum)).toBe(false);
  shoulder.position.x = 50;
  model.updateMatrixWorld();
  // The ball is made once and then kept, because to make it means to ask every point.
  expect(mesh.intersectsFrustum(frustum)).toBe(false);
  mesh.computeBoundingSphere();
  expect(mesh.intersectsFrustum(frustum)).toBe(true);
});

test("without bones, a skin is a mesh like any other", () => {
  const { geometry } = arm().mesh;
  const mesh = new SkinnedMesh(geometry);
  expect(mesh.getVertexPosition(1, new Vector3()).toArray()).toEqual([0, 3, 0]);
  mesh.computeBoundingBox();
  expect(mesh.boundingBox!.max.toArray()).toEqual([0.5, 3, 0]);
});

test("a copy of a skinned mesh hangs on the same bones, and has the rest for itself", () => {
  const { model, mesh, elbow } = arm();
  mesh.bindMode = DetachedBindMode;
  mesh.bindMatrix.makeTranslation(1, 0, 0);
  mesh.computeBoundingSphere();
  const copy = mesh.clone();
  expect(copy).toBeInstanceOf(SkinnedMesh);
  expect(copy.skeleton).toBe(mesh.skeleton);
  expect([copy.bindMode, copy.bindMatrix, copy.boundingBox]).toEqual([DetachedBindMode, mesh.bindMatrix, null]);
  expect(copy.bindMatrix).not.toBe(mesh.bindMatrix);
  expect(copy.boundingSphere).toEqual(mesh.boundingSphere);
  expect(copy.boundingSphere).not.toBe(mesh.boundingSphere);
  elbow.rotation.z = QUARTER;
  model.updateMatrixWorld();
  expect(points(copy)[1]).toEqual(near([-2, 3, 0]));
  expect(points(mesh)[1]).toEqual(near([-2, 3, 0]));
});

test("a copy of a whole model moves by itself", () => {
  const { model, mesh, shoulder, elbow } = arm();
  const glove = named(new SkinnedMesh(mesh.geometry), "glove");
  glove.bind(mesh.skeleton, new Matrix4());
  model.add(glove);
  const copy = cloneSkinned(model);
  const [upper, second, third] = copy.children as [Bone, SkinnedMesh, SkinnedMesh];
  const lower = upper.children[0] as Bone;
  expect([upper.name, lower.name, second.name, third.name]).toEqual(["shoulder", "elbow", "arm", "glove"]);
  expect(second.skeleton).not.toBe(mesh.skeleton);
  expect(second.skeleton.bones).toEqual([upper, lower]);
  expect([second.skeleton.bones[0] === upper, second.skeleton.bones[1] === lower]).toEqual([true, true]);
  // What shared a skeleton shares one again.
  expect(third.skeleton).toBe(second.skeleton);
  expect([second.geometry === mesh.geometry, second.material === mesh.material]).toEqual([true, true]);
  lower.rotation.z = QUARTER;
  upper.position.x = 10;
  // prettier-ignore
  expect(points(second)).toEqual([[10, 1, 0], [9, 2, 0], [10.25, 2.25, 0]].map((p) => near(p)));
  expect(points(mesh)[1]).toEqual(near([0, 3, 0]));
  expect([shoulder.position.x, elbow.rotation.z]).toEqual([0, 0]);
  // The ball around a skin is worked out once for all copies.
  expect(second.boundingSphere).toEqual(mesh.boundingSphere);
  expect(second.boundingSphere).not.toBeNull();
});

test("a bone that is not part of the model stays in the skeleton of its copy", () => {
  const { mesh, shoulder, elbow } = arm();
  const alone = cloneSkinned(mesh);
  expect(alone.skeleton).toBe(mesh.skeleton);
  const hand = new Group().add(elbow, mesh);
  const [lower, copy] = cloneSkinned(hand).children as [Bone, SkinnedMesh];
  expect([copy.skeleton.bones[0] === shoulder, copy.skeleton.bones[1] === lower]).toEqual([true, true]);
});

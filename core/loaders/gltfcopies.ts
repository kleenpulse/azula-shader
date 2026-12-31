import { BufferAttribute, InstancedBufferAttribute } from "../geometry/attribute.ts";
import { BufferGeometry } from "../geometry/geometry.ts";
import { Matrix4 } from "../math/matrix4.ts";
import { Quaternion } from "../math/quaternion.ts";
import { Vector3 } from "../math/vector3.ts";
import { InstancedMesh } from "../objects/instancedmesh.ts";
import { Mesh } from "../objects/mesh.ts";
import { Object3D } from "../objects/object3d.ts";
import type { Attribute, Data } from "./gltfdata.ts";
import { pick, type Json } from "./gltfjson.ts";

/** What a file says about each copy of a mesh, by the names that it has for it. */
type Told = Record<string, Attribute>;

/** Finds the nodes that show their mesh many times over (EXT_mesh_gpu_instancing), and reads what is said about each time. */
export async function readCopies({ nodes = [], meshes }: Json, data: Data, shown: Iterable<number>, skipped: Set<string>): Promise<Map<number, Told>> {
  const found = new Map<number, Told>();
  const read = async (i: number) => {
    const { mesh, skin, extensions } = nodes[i]!;
    const named = Object.entries(extensions?.EXT_mesh_gpu_instancing?.attributes ?? {});
    if (mesh === undefined || !named.length) return;
    if (pick(meshes, mesh, "mesh").primitives.some(({ mode = 4 }) => mode < 4)) {
      skipped.add("copies of points and lines");
      return;
    }
    if (skin !== undefined) skipped.add("bones of a mesh with copies");
    found.set(i, Object.fromEntries(await Promise.all(named.map(async ([name, index]) => [name, await data.accessor(index)] as const))));
  };
  await Promise.all(Array.from(shown, read));
  return found;
}

/** What a node draws, but as many times as the file says. */
export function multiply(whole: Object3D, told: Told): Object3D {
  if (whole instanceof Mesh) return many(whole, told);
  const parts = whole.children.map((part) => many(part as Mesh, told));
  return whole.clear().add(...parts);
}

function many(mesh: Mesh, told: Told): InstancedMesh {
  const { geometry, material, morphTargetDictionary } = mesh;
  const { TRANSLATION: place, ROTATION: turn, SCALE: size, _COLOR_0: colour, ...others } = told;
  // Every one of the lists has something to say about each copy.
  const { count } = Object.values(told)[0]!;
  const out = new InstancedMesh(geometry, material, count);
  const p = new Vector3();
  const q = new Quaternion();
  const s = new Vector3(1, 1, 1);
  const m = new Matrix4();
  for (let i = 0; i < count; i++) {
    if (place) p.fromBufferAttribute(place, i);
    if (turn) q.fromBufferAttribute(turn, i);
    if (size) s.fromBufferAttribute(size, i);
    out.setMatrixAt(i, m.compose(p, q, s));
  }
  if (colour) {
    // Three fractions each, as `setColorAt` writes them, whatever the file has.
    const colours = Float32Array.from({ length: count * 3 }, (_, i) => colour.getComponent(Math.floor(i / 3), i % 3));
    out.instanceColor = new InstancedBufferAttribute(colours, 3);
  }
  if (Object.keys(others).length) out.geometry = tell(geometry, others);
  Object3D.prototype.copy.call(out, mesh);
  out.morphTargetDictionary = morphTargetDictionary;
  return out;
}

/** The same shape with more that a shader can ask for, one value for each copy. Its points stay shared with whoever else has them. */
function tell(geometry: BufferGeometry, others: Told): BufferGeometry {
  const { name, index, attributes, morphAttributes, morphTargetsRelative, boundingBox, boundingSphere, userData } = geometry;
  const own = Object.assign(new BufferGeometry(), { name, index, morphAttributes, morphTargetsRelative, userData: { ...userData } });
  own.boundingBox = boundingBox && boundingBox.clone();
  own.boundingSphere = boundingSphere && boundingSphere.clone();
  own.attributes = { ...attributes };
  for (const [key, told] of Object.entries(others)) {
    // Among others in one array, it has gaps. A clone has none.
    const { array, itemSize, normalized } = told instanceof BufferAttribute ? told : told.clone();
    own.setAttribute(key, new InstancedBufferAttribute(array, itemSize, normalized));
  }
  return own;
}

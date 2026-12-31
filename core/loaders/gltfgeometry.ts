import { BufferAttribute } from "../geometry/attribute.ts";
import { BufferGeometry } from "../geometry/geometry.ts";
import { Box3 } from "../math/box3.ts";
import { Sphere } from "../math/sphere.ts";
import { Vector3 } from "../math/vector3.ts";
import { once, type Attribute, type Data } from "./gltfdata.ts";
import { note, pick, type AccessorJson, type Json, type PrimitiveJson } from "./gltfjson.ts";
import { unpackMesh, type DracoReader } from "./gltfpacked.ts";

/** What shaders call them. All others keep their name in small letters. */
// prettier-ignore
const NAMES: Record<string, string> = {
  TEXCOORD_0: "uv", TEXCOORD_1: "uv1", TEXCOORD_2: "uv2", TEXCOORD_3: "uv3", COLOR_0: "color", JOINTS_0: "skinIndex", WEIGHTS_0: "skinWeight",
};
const nameOf = (name: string) => NAMES[name] ?? name.toLowerCase();
/** What can be another in each of the other shapes. */
const MORPHED = ["POSITION", "NORMAL", "COLOR_0"];
/** A point hangs on four bones at most. This is what says more. */
export const MORE_BONES = /^(?:JOINTS|WEIGHTS)_[1-9]/;
/** The whole number that stands for 1. */
const ONE: Record<number, number> = { 5120: 127, 5121: 255, 5122: 32767, 5123: 65535 };

const STRIP = 5;
const FAN = 6;

/** Makes the shapes of a file. Two that are made of the same numbers are one. Without a `draco`, packed ones are read from what lies beside them. */
export function createGeometries(json: Json, data: Data, draco: DracoReader | null): (def: PrimitiveJson) => Promise<BufferGeometry> {
  /** What of a primitive is packed. The other shapes that it can take on never are. */
  const unpack = async ({ attributes, extensions }: PrimitiveJson, names: string[]) => {
    const packed = extensions?.KHR_draco_mesh_compression;
    if (!draco || !packed) return null;
    const inside = names.filter((name) => packed.attributes[name] !== undefined);
    const wanted = inside.map((name) => ({ name: nameOf(name), id: packed.attributes[name]!, accessor: pick(json.accessors, attributes[name]!, "accessor") }));
    return unpackMesh(draco, await data.view(packed.bufferView), wanted);
  };

  return once(
    async (def) => {
      const geometry = new BufferGeometry();
      note(geometry, { extras: def.extras });
      const names = Object.keys(def.attributes).filter((name) => !MORE_BONES.test(name));
      const unpacked = await unpack(def, names);
      const [index, ...attributes] = await Promise.all([
        unpacked?.index ?? (def.indices === undefined ? null : data.accessor(def.indices)),
        ...names.map((name) => unpacked?.attributes[nameOf(name)] ?? data.accessor(def.attributes[name]!)),
      ]);
      names.forEach((name, i) => geometry.setAttribute(nameOf(name), attributes[i]!));
      // Unpacked, a strip has become plain triangles already.
      const joined = !unpacked && (def.mode === STRIP || def.mode === FAN);
      if (joined) geometry.setIndex(corners(index ?? null, geometry.attributes.position?.count ?? 0, def.mode === FAN));
      // An index never takes turns with anything else.
      else geometry.setIndex((index ?? null) as BufferAttribute | null);
      if (def.targets) await reshape(geometry, def.targets, data);
      surround(geometry, json, def);
      return geometry;
    },
    ({ indices, attributes, mode, targets, extensions }) =>
      JSON.stringify([indices, mode, Object.entries(attributes).sort(), targets, extensions?.KHR_draco_mesh_compression]),
  );
}

/** Adds the other shapes. The file tells how far each point moves, not where it goes. */
async function reshape(geometry: BufferGeometry, targets: Record<string, number>[], data: Data): Promise<void> {
  for (const name of MORPHED) {
    const base = geometry.attributes[nameOf(name)];
    if (!base || !targets.some((target) => target[name] !== undefined)) continue;
    // A shape that does not mention it leaves it as it is.
    const still = new BufferAttribute(new Float32Array(base.count * base.itemSize), base.itemSize);
    const shapes = targets.map(({ [name]: index }) => (index === undefined ? still : data.accessor(index)));
    geometry.morphAttributes[nameOf(name)] = await Promise.all(shapes);
    geometry.morphTargetsRelative = true;
  }
}

/** The three corners of every triangle in a strip or a fan, which name only one for each. All of them go round the same way. */
function corners(index: Attribute | null, points: number, fan: boolean): number[] {
  const at = (i: number) => (index ? index.getX(i) : i);
  const out: number[] = [];
  for (let i = 0; i < (index?.count ?? points) - 2; i++) {
    if (fan) out.push(at(0), at(i + 1), at(i + 2));
    else if (i % 2) out.push(at(i + 2), at(i + 1), at(i));
    else out.push(at(i), at(i + 1), at(i + 2));
  }
  return out;
}

/** How far the numbers of an accessor reach, if the file says so. */
function reach(accessor: AccessorJson | undefined): Box3 | null {
  if (!accessor?.min || !accessor.max) return null;
  const unit = accessor.normalized ? 1 / (ONE[accessor.componentType] ?? 1) : 1;
  return new Box3(new Vector3().fromArray(accessor.min).multiplyScalar(unit), new Vector3().fromArray(accessor.max).multiplyScalar(unit));
}

/** The file says how far its points reach, which is quicker than looking at each of them. */
function surround(geometry: BufferGeometry, { accessors = [] }: Json, { attributes, targets = [] }: PrimitiveJson): void {
  const box = reach(accessors[attributes.POSITION!]);
  if (!box) return;
  // Any shape may be there in full, or as much the other way. That all of them are at once hardly ever happens.
  const most = new Vector3();
  for (const { POSITION: position } of targets) {
    if (position === undefined) continue;
    const way = reach(accessors[position]);
    if (!way) return;
    most.max(way.max).max(way.min.negate());
  }
  box.expandByVector(most);
  geometry.boundingBox = box;
  geometry.boundingSphere = new Sphere(box.getCenter(new Vector3()), box.min.distanceTo(box.max) / 2);
}

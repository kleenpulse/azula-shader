import type { BufferAttribute, InterleavedBuffer, InterleavedBufferAttribute } from "../geometry/attribute.ts";
import type { BufferGeometry } from "../geometry/geometry.ts";
import type { Happening } from "../events.ts";
import type { InstancedMesh } from "../objects/instancedmesh.ts";
import type { Object3D } from "../objects/object3d.ts";
import type { Program } from "./programs.ts";
import type { State } from "./state.ts";

type GL = WebGL2RenderingContext;
type Attribute = BufferAttribute | InterleavedBufferAttribute;

interface Store {
  gl: WebGLBuffer;
  type: number;
  bytes: number;
  size: number;
  version: number;
}

/** How the arrays of one thing are wired to the inputs of one kind of program. */
export interface Wiring {
  gl: WebGLVertexArrayObject;
  attributes: (Attribute | undefined)[];
  stores: (Store | undefined)[];
  index: Store | undefined;
  /** So many instances the arrays have values for. */
  instances: number;
}

const typeOf = (array: ArrayBufferView): number => {
  // By name, because not every browser has every one of them.
  const type = {
    Float32Array: 0x1406,
    Float16Array: 0x140b,
    Uint32Array: 0x1405,
    Int32Array: 0x1404,
    Uint16Array: 0x1403,
    Int16Array: 0x1402,
    Uint8Array: 0x1401,
    Uint8ClampedArray: 0x1401,
    Int8Array: 0x1400,
  }[array.constructor.name];
  if (!type) throw new Error(`A graphics card cannot read the numbers of a ${array.constructor.name}.`);
  return type;
};

/** Keeps the points of things on the graphics card, and wires them to the inputs of the shaders. */
export class Vertices {
  private readonly stores = new WeakMap<BufferAttribute | InterleavedBuffer, Store>();
  private readonly wirings = new WeakMap<BufferGeometry | Object3D, Map<string, Wiring>>();
  private readonly known = new WeakSet<BufferGeometry | Object3D>();

  constructor(
    private readonly gl: GL,
    private readonly state: State,
    private readonly memory: { geometries: number },
  ) {
    // What a shader reads where a thing has no colours of its own.
    gl.vertexAttrib4f(COLOUR, 1, 1, 1, 1);
    gl.vertexAttrib4f(INSTANCE_COLOUR, 1, 1, 1, 1);
  }

  /** Makes a thing ready to be drawn by a program. */
  bind(object: Object3D, geometry: BufferGeometry, program: Program): Wiring {
    const instanced = (object as InstancedMesh).isInstancedMesh === true;
    // Each instanced mesh brings matrices of its own, so it is wired by itself even when it shares its geometry.
    const owner = instanced ? object : geometry;
    const there = this.wirings.get(owner)?.get(program.layout);
    if (there && this.fits(there, object, geometry, program)) {
      this.state.arrays(there.gl);
      return there;
    }
    if (!this.known.has(geometry)) {
      this.known.add(geometry);
      this.memory.geometries++;
      geometry.addEventListener("dispose", this.forgetGeometry);
    }
    if (instanced && !this.known.has(object)) {
      this.known.add(object);
      object.addEventListener("dispose", this.forgetInstances);
    }
    let all = this.wirings.get(owner);
    if (!all) this.wirings.set(owner, (all = new Map()));
    if (there) this.cut(there);
    const fresh = this.wire(object, geometry, program);
    all.set(program.layout, fresh);
    return fresh;
  }

  /** Whether a thing still has the arrays that it was wired with. Those that have changed are sent. */
  private fits({ attributes, stores, index }: Wiring, object: Object3D, geometry: BufferGeometry, { inputs }: Program): boolean {
    for (let i = 0; i < inputs.length; i++) {
      const attribute = this.find(object, geometry, inputs[i]!.name);
      if (attribute !== attributes[i] || !this.current(attribute, stores[i], this.gl.ARRAY_BUFFER)) return false;
    }
    return this.current(geometry.index, index, this.gl.ELEMENT_ARRAY_BUFFER);
  }
  private current(attribute: Attribute | null | undefined, store: Store | undefined, target: number): boolean {
    if (!attribute || !store) return !attribute && !store;
    const { version } = "data" in attribute ? attribute.data : attribute;
    return store.version === version || this.store(attribute, target) === store;
  }

  private find(object: Object3D, geometry: BufferGeometry, name: string): Attribute | undefined {
    const own = geometry.attributes[name] as Attribute | undefined;
    if (own) return own;
    if (name === "instanceMatrix") return (object as InstancedMesh).instanceMatrix;
    if (name === "instanceColor") return (object as InstancedMesh).instanceColor ?? undefined;
    return undefined;
  }

  /** Sends an array to the card if that has not been done since it last changed. */
  private store(attribute: Attribute, target: number): Store {
    const { gl } = this;
    const from = "data" in attribute ? attribute.data : attribute;
    let store = this.stores.get(from);
    if (store?.version === from.version) return store;
    const { array, updateRanges } = from;
    // Which index is read belongs to the wiring that is on. Taking it off keeps it as it is.
    if (target === gl.ELEMENT_ARRAY_BUFFER) this.state.arrays(null);
    if (!store) this.stores.set(from, (store = { gl: gl.createBuffer()!, type: typeOf(array), bytes: array.BYTES_PER_ELEMENT, size: -1, version: -1 }));
    gl.bindBuffer(target, store.gl);
    if (store.size !== array.byteLength) gl.bufferData(target, array, from.usage);
    else if (!updateRanges.length) gl.bufferSubData(target, 0, array);
    else for (const { start, count } of updateRanges) gl.bufferSubData(target, start * store.bytes, array, start, count);
    from.clearUpdateRanges();
    store.size = array.byteLength;
    store.version = from.version;
    from.onUploadCallback();
    return store;
  }

  private wire(object: Object3D, geometry: BufferGeometry, program: Program): Wiring {
    const { gl } = this;
    const index = geometry.index ? this.store(geometry.index, gl.ELEMENT_ARRAY_BUFFER) : undefined;
    const wiring: Wiring = { gl: gl.createVertexArray()!, attributes: [], stores: [], index, instances: Infinity };
    this.state.arrays(wiring.gl);
    if (index) gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, index.gl);
    for (const input of program.inputs) {
      const attribute = this.find(object, geometry, input.name);
      wiring.attributes.push(attribute);
      if (!attribute) {
        wiring.stores.push(undefined);
        continue;
      }
      const store = this.store(attribute, gl.ARRAY_BUFFER);
      const { type, bytes } = store;
      wiring.stores.push(store);
      gl.bindBuffer(gl.ARRAY_BUFFER, store.gl);
      const data = "data" in attribute ? attribute.data : undefined;
      const stride = (data?.stride ?? attribute.itemSize) * bytes;
      const start = "offset" in attribute ? attribute.offset : 0;
      const every = (data ?? attribute) as { meshPerAttribute?: number; count: number };
      if (every.meshPerAttribute) wiring.instances = Math.min(wiring.instances, every.meshPerAttribute * every.count);
      // A matrix is handed over column by column.
      const size = attribute.itemSize / input.columns;
      for (let column = 0; column < input.columns; column++) {
        const at = input.location + column;
        const offset = (start + size * column) * bytes;
        gl.enableVertexAttribArray(at);
        if (input.whole) gl.vertexAttribIPointer(at, size, type, stride, offset);
        else gl.vertexAttribPointer(at, size, type, attribute.normalized, stride, offset);
        if (every.meshPerAttribute) gl.vertexAttribDivisor(at, every.meshPerAttribute);
      }
    }
    return wiring;
  }

  private cut(wiring: Wiring): void {
    this.state.gone(wiring.gl);
    this.gl.deleteVertexArray(wiring.gl);
  }

  /** Takes over an array that somebody else has brought to the card. `page` is what it belongs to. */
  adopt(page: BufferGeometry, attribute: BufferAttribute, buffer: WebGLBuffer): void {
    const { array, version } = attribute;
    this.known.add(page);
    this.drop(attribute);
    this.stores.set(attribute, { gl: buffer, type: typeOf(array), bytes: array.BYTES_PER_ELEMENT, size: 0, version });
  }

  private drop(attribute: Attribute | null): void {
    const from = attribute && "data" in attribute ? attribute.data : attribute;
    const store = from && this.stores.get(from);
    if (!store) return;
    this.gl.deleteBuffer(store.gl);
    this.stores.delete(from);
    // Other things may be wired to it. They see by this that it is gone.
    store.version = -1;
  }

  private forget(owner: BufferGeometry | Object3D): void {
    this.known.delete(owner);
    for (const wiring of this.wirings.get(owner)?.values() ?? []) this.cut(wiring);
    this.wirings.delete(owner);
  }

  private readonly forgetGeometry = ({ target }: Happening<unknown>): void => {
    const geometry = target as BufferGeometry;
    geometry.removeEventListener("dispose", this.forgetGeometry);
    this.forget(geometry);
    for (const attribute of Object.values(geometry.attributes)) this.drop(attribute as Attribute);
    this.drop(geometry.index);
    this.memory.geometries--;
  };

  private readonly forgetInstances = ({ target }: Happening<unknown>): void => {
    const mesh = target as InstancedMesh;
    mesh.removeEventListener("dispose", this.forgetInstances);
    this.forget(mesh);
    this.drop(mesh.instanceMatrix);
    this.drop(mesh.instanceColor);
  };
}

/**
 * Where the usual attributes are plugged in. Always the same places, so that a thing needs to be wired only once for all
 * programs that read the same ones, and position is the first, because some cards want an array there.
 */
export const PLACES: Record<string, number> = {
  position: 0,
  normal: 1,
  uv: 2,
  color: 3,
  tangent: 4,
  uv1: 5,
  instanceMatrix: 6,
  instanceColor: 10,
  skinIndex: 11,
  skinWeight: 12,
};
const COLOUR = PLACES.color!;
const INSTANCE_COLOUR = PLACES.instanceColor!;

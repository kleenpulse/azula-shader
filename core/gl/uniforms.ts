import type { IUniform } from "../materials/material.ts";
import type { Color } from "../math/color.ts";
import type { Matrix4 } from "../math/matrix4.ts";
import type { Vector4 } from "../math/vector4.ts";
import type { Texture } from "../textures/texture.ts";
import { LAMPS, type Lights } from "./lights.ts";
import type { State } from "./state.ts";
import { isSampler, type Textures } from "./textures.ts";

type GL = WebGL2RenderingContext;
type Numbers = Float32Array | Int32Array | Uint32Array;

type Send = (gl: GL, at: WebGLUniformLocation, v: never) => void;

/** The kinds of values in a shader: how many numbers they have, what numbers, and how they are sent. */
const KINDS: Record<number, [size: number, Float32ArrayConstructor | Int32ArrayConstructor | Uint32ArrayConstructor, Send]> = {
  0x1406: [1, Float32Array, (gl, at, v) => gl.uniform1fv(at, v)],
  0x8b50: [2, Float32Array, (gl, at, v) => gl.uniform2fv(at, v)],
  0x8b51: [3, Float32Array, (gl, at, v) => gl.uniform3fv(at, v)],
  0x8b52: [4, Float32Array, (gl, at, v) => gl.uniform4fv(at, v)],
  0x8b5a: [4, Float32Array, (gl, at, v) => gl.uniformMatrix2fv(at, false, v)],
  0x8b5b: [9, Float32Array, (gl, at, v) => gl.uniformMatrix3fv(at, false, v)],
  0x8b5c: [16, Float32Array, (gl, at, v) => gl.uniformMatrix4fv(at, false, v)],
  0x1404: [1, Int32Array, (gl, at, v) => gl.uniform1iv(at, v)],
  0x8b53: [2, Int32Array, (gl, at, v) => gl.uniform2iv(at, v)],
  0x8b54: [3, Int32Array, (gl, at, v) => gl.uniform3iv(at, v)],
  0x8b55: [4, Int32Array, (gl, at, v) => gl.uniform4iv(at, v)],
  0x8b56: [1, Int32Array, (gl, at, v) => gl.uniform1iv(at, v)],
  0x8b57: [2, Int32Array, (gl, at, v) => gl.uniform2iv(at, v)],
  0x8b58: [3, Int32Array, (gl, at, v) => gl.uniform3iv(at, v)],
  0x8b59: [4, Int32Array, (gl, at, v) => gl.uniform4iv(at, v)],
  0x1405: [1, Uint32Array, (gl, at, v) => gl.uniform1uiv(at, v)],
  0x8dc6: [2, Uint32Array, (gl, at, v) => gl.uniform2uiv(at, v)],
  0x8dc7: [3, Uint32Array, (gl, at, v) => gl.uniform3uiv(at, v)],
  0x8dc8: [4, Uint32Array, (gl, at, v) => gl.uniform4uiv(at, v)],
};

/** One value that a program reads. */
interface Slot {
  /** The name it goes by in `uniforms`, and the way from there to the value, for a member of a list or a structure. */
  root: string;
  path: (string | number)[];
  location: WebGLUniformLocation;
  send: Send;
  /** How many numbers one value has. */
  size: number;
  /** A list, so that its value is an array of values even when it has only one. */
  list: boolean;
  length: number;
  /** What the program has now, and room for what it shall get. */
  now: Numbers;
  next: Numbers;
}
interface Sampler {
  root: string;
  path: (string | number)[];
  type: number;
  list: boolean;
  length: number;
  unit: number;
  lamp: boolean;
}
type Values = Record<string, IUniform>;
/** The long lists that shaders look things up in, by the names they have there. */
export type Tables = Record<string, { readonly texture: WebGLTexture | null }>;

/** What the renderer knows about a thing, and what it knows about the camera. */
const PLACE = new Set(["modelMatrix", "modelViewMatrix", "normalMatrix"]);
const THING = new Set(["receiveShadow", "morphs", "morphCount", "morphPoints"]);
const CAMERA = new Set(["projectionMatrix", "viewMatrix", "cameraPosition", "cameraRest", "isOrthographic", "toneMappingExposure", "logDepthBufFC"]);

/** Writes a number, vector, colour or matrix as plain numbers. */
function spell(value: unknown, into: Numbers, at: number, size: number): void {
  if (typeof value === "number" || typeof value === "boolean") {
    into[at] = Number(value);
    return;
  }
  const v = value as Partial<Vector4 & Color & Matrix4> & ArrayLike<number>;
  if (v.x !== undefined) {
    into[at] = v.x;
    into[at + 1] = v.y!;
    if (size > 2) into[at + 2] = v.z!;
    if (size > 3) into[at + 3] = v.w!;
  } else if (v.isColor) {
    into[at] = v.r!;
    into[at + 1] = v.g!;
    into[at + 2] = v.b!;
  } else {
    const from = v.elements ?? v;
    const n = Math.min(size, from.length);
    for (let i = 0; i < n; i++) into[at + i] = from[i]!;
  }
}

/**
 * All values that a program reads. They are compared with what it has already, and only what is different is sent. They are sorted by
 * who knows them, because most of them stay the same from one thing to the next, and then even comparing them would be a waste.
 */
export class Uniforms {
  private readonly matrices: Slot[] = [];
  private readonly thing: Slot[] = [];
  private readonly camera: Slot[] = [];
  private readonly lamps: Slot[] = [];
  private readonly others: Slot[] = [];
  private readonly samplers: Sampler[] = [];
  private readonly tables: { name: string; unit: number; type: number }[] = [];
  /** Where a crowd begins in the list of all that are drawn. */
  private at: WebGLUniformLocation | null = null;
  private first = 0;
  /** For which picture the camera was sent last, and which state of the lamps. */
  private picture = 0;
  private lit = 0;

  constructor(
    private readonly gl: GL,
    program: WebGLProgram,
    private readonly state: State,
    private readonly shelf: Tables,
  ) {
    state.use(program);
    const count = gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS) as number;
    let unit = 0;
    for (let i = 0; i < count; i++) {
      const { name, type, size: length } = gl.getActiveUniform(program, i)!;
      const location = gl.getUniformLocation(program, name);
      if (!location) continue;
      const list = name.endsWith("[0]");
      const [root, ...path] = (list ? name.slice(0, -3) : name).split(/[.[\]]+/).map((step) => (/^\d+$/.test(step) ? Number(step) : step)) as [
        string,
        ...(string | number)[],
      ];
      if (isSampler(type)) {
        // Each sampler has its places for good, so only the textures in them ever change.
        gl.uniform1iv(
          location,
          Int32Array.from({ length }, (_, k) => unit + k),
        );
        if (root in shelf) this.tables.push({ name: root, unit, type });
        else this.samplers.push({ root, path, type, list, length, unit, lamp: LAMPS.has(root) });
        unit += length;
        continue;
      }
      if (root === "crowdAt") {
        this.at = location;
        continue;
      }
      const kind = KINDS[type];
      if (!kind) throw new Error(`The uniform ${name} is of a kind that cannot be set (${type.toString(16)}).`);
      const [size, Room, send] = kind;
      const { matrices, thing, camera, lamps, others } = this;
      const group = PLACE.has(root) ? matrices : THING.has(root) ? thing : CAMERA.has(root) ? camera : LAMPS.has(root) ? lamps : others;
      group.push({ root, path, location, send, size, list, length, now: new Room(size * length), next: new Room(size * length) });
    }
  }

  /** Whatever is the same for all things with one surface. `lamps` is null when it is not lit: a name of theirs is then one like any other. */
  dress(values: Values, lamps: Lights | null, textures: Textures): void {
    for (let i = 0; i < this.samplers.length; i++) {
      const s = this.samplers[i]!;
      const value = find((s.lamp && lamps ? lamps.values : values)[s.root], s.path);
      if (s.list) for (let k = 0; k < s.length; k++) textures.read((value as Texture[] | undefined)?.[k], s.unit + k, s.type);
      else textures.read(value as Texture | undefined, s.unit, s.type);
    }
    for (let i = 0; i < this.tables.length; i++) {
      const { name, unit, type } = this.tables[i]!;
      const { texture } = this.shelf[name]!;
      if (texture) this.state.texture(unit, this.gl.TEXTURE_2D, texture);
      // Nobody has written anything into it so far.
      else textures.read(undefined, unit, type);
    }
    this.fill(this.others, values);
    if (lamps?.state === this.lit) return;
    this.lit = lamps?.state ?? 0;
    this.fill(this.lamps, lamps?.values ?? values);
  }

  /** Where one thing is, and from where it is seen. `picture` is another number for every picture. */
  place(own: Values, picture: number): void {
    // No two things stand in the same place, so these are not even compared.
    for (let i = 0; i < this.matrices.length; i++) {
      const { root, now, send, location } = this.matrices[i]!;
      const { elements } = own[root]!.value as Matrix4;
      for (let k = 0; k < now.length; k++) now[k] = elements[k]!;
      send(this.gl, location, now as never);
    }
    this.fill(this.thing, own);
    if (picture === this.picture) return;
    this.picture = picture;
    this.fill(this.camera, own);
  }

  /** Where in the list of all that are drawn a crowd begins, or what is written there about its shapes. */
  stand(first: number): void {
    if (first !== this.first && this.at) this.gl.uniform1i(this.at, (this.first = first));
  }

  private fill(slots: Slot[], values: Values): void {
    for (let i = 0; i < slots.length; i++) {
      const s = slots[i]!;
      const value = find(values[s.root], s.path);
      if (value === undefined || value === null) continue;
      const { now, next, size } = s;
      if (s.list && typeof (value as unknown[])[0] === "object") {
        const n = Math.min(s.length, (value as unknown[]).length);
        for (let k = 0; k < n; k++) spell((value as unknown[])[k], next, k * size, size);
      } else spell(value, next, 0, size * s.length);
      let same = true;
      for (let k = 0; k < next.length; k++) {
        if (now[k] === next[k]) continue;
        now[k] = next[k]!;
        same = false;
      }
      if (!same) s.send(this.gl, s.location, now as never);
    }
  }
}

function find(uniform: IUniform | undefined, path: (string | number)[]): unknown {
  let value: unknown = uniform?.value;
  for (let i = 0; i < path.length && value; i++) value = (value as Record<string | number, unknown>)[path[i]!];
  return value;
}

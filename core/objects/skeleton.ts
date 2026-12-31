import { FloatType, RGBAFormat } from "../constants.ts";
import { EventDispatcher } from "../events.ts";
import { generateUUID } from "../math/mathutils.ts";
import { Matrix4 } from "../math/matrix4.ts";
import { NAME } from "../name.ts";
import { about, type Plain } from "../stock.ts";
import { DataTexture } from "../textures/kinds.ts";
import type { Bone } from "./bone.ts";
import { worldOf } from "./place.ts";
import { places, WORLD } from "./places.ts";

const NOWHERE = new Matrix4();
const m = new Matrix4();
const above = new Matrix4();

/** The bones that a skin hangs on, and what they do to it. Several skinned meshes may share one. */
export class Skeleton extends EventDispatcher {
  bones: Bone[];
  /** The way back from where each bone was when the skin was laid around it. To change one, put another matrix in its place. */
  boneInverses: Matrix4[];
  /** Goes up whenever a bone is somewhere else than at the last question, or another way back was put in the place of an old one. */
  version = 0;
  /**
   * The line that each bone has in the list of places, and the way back for each of them, as exactly as a number can say it: which way
   * its axes point, and its position. Thousands of bones lie far apart in memory, and to go there takes longer than the sums.
   */
  _lines = new Int32Array(0);
  _backs = new Float64Array(0);
  /** Whose lines and whose ways back these are. */
  private readonly owners: (Bone | undefined)[] = [];
  private readonly known: (Matrix4 | undefined)[] = [];
  /** Until when it has heard of everything that has moved. */
  private until = 0;
  /** What it says to whoever asks, and which version of it. Nobody does unless a shader of their own needs it. */
  private matrices: Float32Array<ArrayBuffer> | null = null;
  private filled = -1;
  /** The same as a picture, once `computeBoneTexture` has made it. */
  boneTexture: DataTexture | null = null;
  private ownUuid?: string;

  /** Without `boneInverses`, the bones are where they belong at this moment. Their `matrixWorld` has to be up to date for that. */
  constructor(bones: Bone[] = [], boneInverses: Matrix4[] = []) {
    super();
    this.bones = bones.slice();
    this.boneInverses = boneInverses;
    this.init();
  }

  /** Makes the ways back that are missing. Call it after putting other bones in the place of the old ones. */
  init(): void {
    const { bones, boneInverses } = this;
    if (!boneInverses.length) this.calculateInverses();
    else if (boneInverses.length !== bones.length) {
      console.warn(`${NAME}: a skeleton of ${bones.length} bones was given ${boneInverses.length} inverse matrices, which are not used.`);
      this.boneInverses = bones.map(() => new Matrix4());
    }
  }

  /** A name that nothing else has, made when it is asked for the first time. */
  get uuid(): string {
    return (this.ownUuid ??= generateUUID());
  }
  set uuid(uuid: string) {
    this.ownUuid = uuid;
  }

  /**
   * What each bone does to the points that hang on it: for every bone a matrix of 16 numbers, column by column, in the order of
   * `bones`. They belong between the `bindMatrix` and the `bindMatrixInverse` of a mesh. Once somebody has asked for them, they are
   * brought up to date for every picture.
   */
  get boneMatrices(): Float32Array<ArrayBuffer> {
    if (this.matrices === null) {
      this.matrices = new Float32Array(this.bones.length * 16);
      this.update();
    }
    return this.matrices!;
  }
  set boneMatrices(matrices: Float32Array<ArrayBuffer>) {
    this.matrices = matrices;
    this.filled = -1;
  }

  /**
   * Makes a picture of the `boneMatrices` for a shader of your own, four points for each bone, and keeps it up to date from then on. The
   * renderer does not need it: it has a table with all skins in it.
   */
  computeBoneTexture(): this {
    const { boneMatrices, bones, boneTexture } = this;
    const size = Math.max(Math.ceil(Math.sqrt(bones.length * 4) / 4) * 4, 4);
    const room = new Float32Array(size * size * 4);
    room.set(boneMatrices.subarray(0, bones.length * 16));
    boneTexture?.dispose();
    this.matrices = room;
    this.boneTexture = new DataTexture(room, size, size, RGBAFormat, FloatType);
    this.boneTexture.needsUpdate = true;
    return this;
  }

  /** Where the bones are now becomes the place where they belong. */
  calculateInverses(): void {
    this.boneInverses = this.bones.map((bone) => (bone ? new Matrix4().copy(worldOf(bone)).invert() : new Matrix4()));
  }

  /** Puts the bones back where they belong. */
  pose(): void {
    const { bones, boneInverses } = this;
    bones.forEach((bone, i) => {
      if (!bone) return;
      places.write(places.of(bone), m.copy(boneInverses[i]!).invert().elements);
      bone._matrixWorld?.copy(m);
    });
    for (const bone of bones) {
      if (!bone) continue;
      const { parent } = bone;
      m.copy(worldOf(bone));
      if (parent && "isBone" in parent) m.premultiply(above.copy(worldOf(parent)).invert());
      m.decompose(bone.position, bone.quaternion, bone.scale);
      bone._matrix?.copy(m);
      bone.matrixWorldNeedsUpdate = true;
    }
  }

  /** Looks where the bones were when `updateMatrixWorld` was last there, and gives back the version. If none has moved, that takes next to no time. */
  _look(): number {
    const { bones, boneInverses, owners, known, until } = this;
    const { length } = bones;
    this.until = places.look();
    let changed = this._lines.length !== length;
    if (changed) {
      this._lines = new Int32Array(length);
      this._backs = new Float64Array(length * WORLD);
      owners.length = known.length = 0;
    }
    const { _lines, _backs } = this;
    for (let i = 0; i < length; i++) {
      const bone = bones[i];
      const back = boneInverses[i];
      if (owners.length <= i || owners[i] !== bone) {
        owners[i] = bone;
        _lines[i] = bone ? places.of(bone) : -1;
        changed = true;
      }
      if (known.length <= i || known[i] !== back) {
        known[i] = back;
        const { elements } = back ?? NOWHERE;
        for (let k = 0; k < WORLD; k++) _backs[i * WORLD + k] = elements[k + ((k / 3) | 0)]!;
        changed = true;
      }
    }
    const { moved } = places;
    for (let i = 0; i < length && !changed; i++) if (moved[_lines[i]!]! > until) changed = true;
    if (changed) this.version++;
    return this.version;
  }

  /** Fills `boneMatrices`, if anybody has ever asked for them. The renderer does so before every picture. */
  update(): void {
    const version = this._look();
    const { matrices, _lines, _backs, bones } = this;
    if (matrices === null) return;
    const fits = this.boneTexture ? matrices.length >= bones.length * 16 : matrices.length === bones.length * 16;
    if (version === this.filled && fits) return;
    this.filled = version;
    if (this.boneTexture && !fits) this.computeBoneTexture();
    const to = fits || this.boneTexture ? this.matrices! : (this.matrices = new Float32Array(bones.length * 16));
    if (this.boneTexture) this.boneTexture.needsUpdate = true;
    for (let i = 0; i < bones.length; i++) {
      const line = _lines[i]!;
      if (line < 0) m.identity();
      else places.read(line, m);
      const { elements: a } = m;
      for (let c = 0; c < 4; c++) {
        const at = i * WORLD + c * 3;
        const [x, y, z] = [_backs[at]!, _backs[at + 1]!, _backs[at + 2]!];
        const w = c === 3 ? 1 : 0;
        for (let r = 0; r < 3; r++) to[i * 16 + c * 4 + r] = a[r]! * x + a[r + 4]! * y + a[r + 8]! * z + a[r + 12]! * w;
        to[i * 16 + c * 4 + 3] = w;
      }
    }
  }

  getBoneByName(name: string): Bone | undefined {
    return this.bones.find((bone) => bone?.name === name);
  }

  /** Another one with the same bones. `cloneSkinned` copies a model together with its bones. */
  clone(): Skeleton {
    return new Skeleton(this.bones, this.boneInverses);
  }

  /** The bones only by their uuids: they are written where they hang. */
  toJSON(): Plain {
    const { uuid, bones, boneInverses } = this;
    const backs = bones.map((_, i) => (boneInverses[i] ?? NOWHERE).toArray());
    return { metadata: about("Skeleton"), bones: bones.map((bone) => bone?.uuid), boneInverses: backs, uuid };
  }
  /** Takes over what `toJSON` has written. `bones` has them by their uuids. */
  fromJSON(json: Plain, bones: Record<string, Bone>): this {
    this.uuid = json.uuid;
    this.bones = json.bones.map((uuid: string) => bones[uuid]);
    this.boneInverses = json.boneInverses.map((numbers: number[]) => new Matrix4().fromArray(numbers));
    return this;
  }

  /** Lets go of what the graphics card keeps for it. */
  dispose(): void {
    this.dispatchEvent({ type: "dispose" });
    this.boneTexture?.dispose();
    this.boneTexture = null;
  }
}

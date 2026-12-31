import { Frustum } from "../math/frustum.ts";
import type { BufferGeometry } from "../geometry/geometry.ts";
import type { Material } from "../materials/material.ts";
import type { MeshPhysicalMaterial } from "../materials/physical.ts";
import { Matrix4 } from "../math/matrix4.ts";
import type { Camera } from "../objects/camera.ts";
import { Drawable } from "../objects/drawable.ts";
import type { InstancedMesh } from "../objects/instancedmesh.ts";
import type { Object3D } from "../objects/object3d.ts";
import type { Crowd } from "./crowd.ts";
import { Ledger, type Stroke } from "./ledger.ts";
import type { Table } from "./table.ts";

/** Kinds of material one after the other, because to change what is drawn with is what costs time; then the nearest first, which hides others. */
const solidOrder = ({ crowd: a, near }: Stroke, { crowd: b, near: other }: Stroke): number =>
  a.order - b.order || a.renderOrder - b.renderOrder || a.kind - b.kind || copies(a) - copies(b) || (hides(a) && near - other) || a.id - b.id;
/** Lines and points hide next to nothing. Often they lie in one plane, like a grid and its axes, and then whoever was made last is to be seen. */
const hides = ({ mode }: Crowd): number => (mode < 4 ? 0 : 1);
export const isGlass = ({ material }: Crowd): boolean => (material as MeshPhysicalMaterial).transmission > 0;
const copies = ({ objects }: Crowd): number => ((objects[0] as InstancedMesh | undefined)?.isInstancedMesh ? 1 : 0);
/** Two that both want to be the very last, with `Infinity`, are level: their difference is no number. */
const layerOrder = (a: Crowd, b: Crowd): number => a.order - b.order || a.renderOrder - b.renderOrder || 0;

/** Fewer than these are put in their exact order. For more, roughly is enough. */
const EXACT = 24;
const BINS = 512;
const bins = new Uint32Array(BINS + 1);
/** Things one can see through have to be in their exact order: so many steps of depth, and so many things. */
const STEPS = 2 ** 31;
const MOST = 2 ** 21;

const { intersectsFrustum } = Drawable.prototype;
const seeing = new Matrix4();
const frustum = new Frustum();
/** The six sides of what is seen, as plain numbers, and how far away something is. */
const sides = new Float64Array(24);
let depthX = 0;
let depthY = 0;
let depthZ = 0;
let depthW = 0;

/** Whoever of a crowd can be seen, how far away they are, and the same people in order. Used again for every crowd. */
let picked = new Uint32Array(1024);
let depths = new Float32Array(1024);
let ordered = new Uint32Array(1024);
let near = Infinity;

/** What somebody gets to see who wants to say what is drawn first: `z` is how far away it is. */
export interface Item {
  id: number;
  object: Object3D;
  geometry: BufferGeometry;
  material: Material;
  groupOrder: number;
  renderOrder: number;
  z: number;
}
export type Order = (a: Item, b: Item) => number;

/** What is drawn in one picture, in the order in which it is drawn. */
export class Queue {
  readonly solid: Stroke[] = [];
  /** What light goes through. It is drawn after everything solid, because it shows what is behind it, and before the rest. */
  readonly glass: Stroke[] = [];
  readonly sheer: Stroke[] = [];
  /** Takes everything, in sight or not. */
  everything = false;
  /** Whether what one can see through is put in order by how far away it is. Otherwise whoever was made first is drawn first. */
  sorted = true;
  /** In which order things are drawn that one can see through, if not that way. */
  own: Order | null = null;
  private readonly ledger = new Ledger();
  private readonly panes: Crowd[] = [];
  private readonly glasses: Crowd[] = [];
  /** Everything that one can see through: whose crowd it is in, its number there, and its place in the order. */
  private crowds = new Uint32Array(64);
  private members = new Uint32Array(64);
  private away = new Float32Array(64);
  private keys = new Float64Array(64);

  /** How many entries the list has. */
  get total(): number {
    return this.ledger.total;
  }

  /** From where the next picture is seen. */
  look(camera: Camera): void {
    const s = seeing.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).elements;
    frustum.setFromProjectionMatrix(seeing);
    frustum.planes.forEach(({ normal, constant }, i) => {
      sides[i * 4] = normal.x;
      sides[i * 4 + 1] = normal.y;
      sides[i * 4 + 2] = normal.z;
      sides[i * 4 + 3] = constant;
    });
    depthX = s[2]!;
    depthY = s[6]!;
    depthZ = s[10]!;
    depthW = s[14]!;
  }

  /**
   * Takes whatever of these crowds can be seen, decides who is drawn when, and writes down who that is: for each the lines of its
   * place and of its material. As they come is good enough where nobody will see the colours.
   */
  gather(crowds: readonly Crowd[], list: Table<Uint32Array>, layers = 0, asTheyCome = false): void {
    const { panes, glasses, solid } = this;
    for (let i = 0; i < crowds.length; i++) {
      const crowd = crowds[i]!;
      if (layers !== 0 && (crowd.layers & layers) === 0) continue;
      if (!asTheyCome && isGlass(crowd)) {
        glasses.push(crowd);
        continue;
      }
      if (!asTheyCome && crowd.material.transparent) {
        panes.push(crowd);
        continue;
      }
      const count = this.pick(crowd);
      if (count) solid.push(this.ledger.write(list, crowd, count === 1 || asTheyCome || !hides(crowd) ? picked : sort(count), count, near));
    }
    if (!asTheyCome) solid.sort(solidOrder);
    if (glasses.length) this.layer(list, glasses, this.glass);
    if (panes.length) this.layer(list, panes, this.sheer);
  }

  /** Finds out who of a crowd can be seen. */
  private pick(crowd: Crowd): number {
    const { count, balls } = crowd;
    near = Infinity;
    if (count > picked.length) {
      picked = new Uint32Array(count * 2);
      depths = new Float32Array(count * 2);
      ordered = new Uint32Array(count * 2);
    }
    if (crowd.alone) return this.ask(crowd) ? 1 : 0;
    if (this.everything) {
      for (let i = 0; i < count; i++) picked[i] = i;
      depths.fill(0, 0, count);
      near = 0;
      return count;
    }
    // Everything by a name of its own: this is gone through for every single thing in every picture.
    // prettier-ignore
    const ax = sides[0]!, ay = sides[1]!, az = sides[2]!, aw = sides[3]!, bx = sides[4]!, by = sides[5]!, bz = sides[6]!, bw = sides[7]!,
      cx = sides[8]!, cy = sides[9]!, cz = sides[10]!, cw = sides[11]!, dx = sides[12]!, dy = sides[13]!, dz = sides[14]!, dw = sides[15]!,
      ex = sides[16]!, ey = sides[17]!, ez = sides[18]!, ew = sides[19]!, fx = sides[20]!, fy = sides[21]!, fz = sides[22]!, fw = sides[23]!,
      zx = depthX, zy = depthY, zz = depthZ, zw = depthW;
    let n = 0;
    let least = Infinity;
    for (let i = 0; i < count; i++) {
      const at = i * 4;
      const x = balls[at]!;
      const y = balls[at + 1]!;
      const z = balls[at + 2]!;
      const far = balls[at + 3]!;
      if (ax * x + ay * y + az * z + aw < far || bx * x + by * y + bz * z + bw < far || cx * x + cy * y + cz * z + cw < far) continue;
      if (dx * x + dy * y + dz * z + dw < far || ex * x + ey * y + ez * z + ew < far || fx * x + fy * y + fz * z + fw < far) continue;
      const depth = zx * x + zy * y + zz * z + zw || 0;
      if (depth < least) least = depth;
      picked[n] = i;
      depths[n++] = depth;
    }
    near = Math.fround(least);
    return n;
  }

  /** The same for something that may have a say in it. */
  private ask(crowd: Crowd): boolean {
    picked[0] = depths[0] = near = 0;
    if (this.everything) return true;
    crowd.round();
    const [x, y, z, far] = crowd.balls as unknown as [number, number, number, number];
    const object = crowd.objects[0]!;
    if (object.intersectsFrustum === intersectsFrustum) {
      for (let i = 0; i < 24; i += 4) if (sides[i]! * x + sides[i + 1]! * y + sides[i + 2]! * z + sides[i + 3]! < far) return false;
    } else if (object.frustumCulled && !object.intersectsFrustum(frustum)) return false;
    depths[0] = depthX * x + depthY * y + depthZ * z + depthW || 0;
    near = depths[0];
    return true;
  }

  /** What can be seen through has to be drawn from the back to the front, whichever crowd it is in. */
  private layer(list: Table<Uint32Array>, panes: Crowd[], strokes: Stroke[]): void {
    const { ledger } = this;
    panes.sort(layerOrder);
    for (let i = 0; i < panes.length;) {
      const first = panes[i]!;
      let count = 0;
      let least = Infinity;
      let most = -Infinity;
      for (; i < panes.length && layerOrder(first, panes[i]!) === 0; i++) {
        const seen = this.pick(panes[i]!);
        if (count + seen > this.keys.length) this.grow(count + seen);
        for (let k = 0; k < seen && count < MOST; k++, count++) {
          this.crowds[count] = i;
          this.members[count] = picked[k]!;
          const depth = (this.away[count] = this.sorted ? depths[k]! : 0);
          if (depth < least) least = depth;
          if (depth > most) most = depth;
        }
      }
      if (!count) continue;
      const order = this.order(panes, count, most, most > least ? (STEPS - 1) / (most - least) : 0);
      const to = ledger.room(list, count);
      const { runs } = ledger;
      let last: Stroke | undefined;
      let piece = -1;
      for (let k = 0; k < count; k++) {
        const pane = order[k]! % MOST;
        const crowd = panes[this.crowds[pane]!]!;
        const member = this.members[pane]!;
        // Those that come right after one another can be drawn in one go: a card keeps to their order.
        const other = last === undefined || last.crowd !== crowd || crowd.alone;
        if (other) {
          if (last) ledger.close(to, last);
          strokes.push((last = ledger.begin(crowd, member, near)));
        }
        if (other || (crowd.varied && crowd.pieces[member] !== piece)) ledger.shape(crowd, member, ledger.total);
        piece = crowd.pieces[member]!;
        ledger.put(to, ledger.total++, crowd, member);
        runs.times[runs.count - 1]!++;
        last!.count++;
      }
      ledger.close(to, last!);
    }
  }

  /** The farthest first. Of those that are equally far away, whoever was made first, and of one thing its first part. */
  private order(panes: readonly Crowd[], count: number, most: number, scale: number): Float64Array {
    const { away, crowds, members, own } = this;
    const keys = this.keys.subarray(0, count);
    if (own) {
      const items = Array.from(keys, (_, i): [Item, number] => {
        const crowd = panes[crowds[i]!]!;
        const object = crowd.objects[members[i]!]!;
        const material = crowd.drawn[members[i]!]!;
        return [{ id: object.id, object, geometry: object.geometry, material, groupOrder: crowd.order, renderOrder: crowd.renderOrder, z: away[i]! }, i];
      });
      keys.set(items.sort(([a], [b]) => own(a, b)).map(([, i]) => i));
      return keys;
    }
    for (let i = 0; i < count; i++) keys[i] = Math.floor((most - away[i]!) * scale) * MOST + i;
    keys.sort();
    const crowdOf = (key: number): Crowd => panes[crowds[key % MOST]!]!;
    const idOf = (key: number): number => crowdOf(key).objects[members[key % MOST]!]!.id;
    const partOf = (key: number): number => crowdOf(key).partOf(members[key % MOST]!);
    for (let i = 0; i < count;) {
      const step = Math.floor(keys[i]! / MOST);
      let end = i + 1;
      while (end < count && Math.floor(keys[end]! / MOST) === step) end++;
      if (end > i + 1)
        keys.set(
          [...keys.subarray(i, end)].sort((a, b) => idOf(a) - idOf(b) || partOf(a) - partOf(b)),
          i,
        );
      i = end;
    }
    return keys;
  }
  private grow(least: number): void {
    const length = Math.max(this.keys.length * 2, least);
    const more = <T extends Uint32Array | Float32Array>(old: T): T => {
      const list = new (old.constructor as new (length: number) => T)(length);
      list.set(old);
      return list;
    };
    this.crowds = more(this.crowds);
    this.members = more(this.members);
    this.away = more(this.away);
    this.keys = new Float64Array(length);
  }

  /** Lets go of everything, so that a scene that is gone is not kept alive by a list. */
  empty(): void {
    this.ledger.empty();
    this.solid.length = this.glass.length = this.sheer.length = this.panes.length = this.glasses.length = 0;
  }
}

/** The nearest first, because what is behind it need not be painted then. */
function sort(count: number): Uint32Array {
  if (count <= EXACT) {
    for (let i = 1; i < count; i++) {
      const depth = depths[i]!;
      const member = picked[i]!;
      let k = i;
      for (; k > 0 && depths[k - 1]! > depth; k--) {
        depths[k] = depths[k - 1]!;
        picked[k] = picked[k - 1]!;
      }
      depths[k] = depth;
      picked[k] = member;
    }
    return picked;
  }
  let far = -Infinity;
  for (let i = 0; i < count; i++) if (depths[i]! > far) far = depths[i]!;
  const scale = far > near ? (BINS - 1) / (far - near) : 0;
  bins.fill(0);
  for (let i = 0; i < count; i++) bins[((depths[i]! - near) * scale + 1) | 0]!++;
  for (let i = 1; i <= BINS; i++) bins[i]! += bins[i - 1]!;
  for (let i = 0; i < count; i++) ordered[bins[((depths[i]! - near) * scale) | 0]!++] = picked[i]!;
  return ordered;
}

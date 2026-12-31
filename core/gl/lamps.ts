import { Vector3 } from "../math/vector3.ts";
import { Vector4 } from "../math/vector4.ts";
import type { Camera } from "../objects/camera.ts";
import type { PointLight, SpotLight } from "../objects/lights.ts";
import { positionOf } from "../objects/place.ts";
import type { State } from "./state.ts";
import { Table } from "./table.ts";

export type Lamp = PointLight | SpotLight;

/**
 * So many numbers stand in the table for each lamp: four places of four. The shaders know where which one is. The first of the last
 * place says in which line more is written about its shadow, or 0 if it throws none. These lines come after those of all lamps.
 */
const LAMP = 16;
/** The picture is cut into about so many tiles, and each of them into so many slices, one behind the other. */
const TILES = 576;
const SLICES = 32;
/** So many times nearer than the last slice does the first one end, for a camera to which far things look small. */
const REACH = 1024;
/** An entry for a cell says where its lamps are listed, and in its last bits how many they are. */
const COUNT = 10;
/** If all cells together would have more lamps than this, they are made larger. */
const MOST = 1 << 20;
/** A lamp that shines into more than this part of all cells is not worth sorting in. */
const LARGE = 0.25;

const at = new Vector3();
const target = new Vector3();
/** Where one row of tiles ends and the next one begins. */
const borders = new Float64Array(TILES + 1);

/**
 * Lamps, as many as you like. What the camera sees is cut into some ten thousand cells, and for each of them it is
 * written down which lamps shine into it. So a point on a surface asks only those few and not all of them. And as they stand in
 * tables, no shader has to be built again because there is one more.
 *
 * The cells are those of Olsson, Billeter and Assarsson, "Clustered Deferred and Forward Shading" (2012), and how a ball of light is
 * laid into them is after Persson, "Practical Clustered Shading" (2013).
 */
export class Lamps {
  /** What each lamp is like, as the camera sees it. */
  readonly table: Table<Float32Array>;
  /** An entry for each cell, then the numbers of the lamps that shine everywhere, then those for one cell after the other. */
  readonly list: Table<Uint32Array>;
  /** How a shader gets from a place to its cell: across and up the picture, and into the depth. */
  readonly view = new Vector4();
  readonly depth = new Vector3();
  /** How many cells there are in each direction, and how many lamps shine everywhere. */
  readonly cells = new Vector4();
  count = 0;
  /** What the shaders have to know about the shadow of a lamp. Null as long as shadows are not wanted. */
  shadowOf: ((lamp: PointLight) => Float32Array | null) | null = null;

  private lines = 0;
  private used = 0;
  /** How many times the cells have been made twice as large. */
  private coarse = 0;
  /** The ball that each lamp shines into, as the camera sees it: its middle, with the depth as third number, and its radius. */
  private balls = new Float64Array(64);
  private readonly everywhere: number[] = [];
  /** The projection of the last camera. */
  private readonly seen = new Float64Array(16);
  /** Where each slice begins. */
  private readonly edges = new Float64Array(SLICES + 1);
  /** For each cell how many lamps there are, and then where in the list the next one goes. */
  private counts = new Int32Array(1024);
  /** Cells side by side that a lamp shines into: the first of them, and then its number and how many they are. */
  private runs = new Uint32Array(4096);

  constructor(gl: WebGL2RenderingContext, state: State) {
    this.table = new Table(gl, state, Float32Array, 4);
    this.list = new Table(gl, state, Uint32Array, 1);
  }

  /** Works out for every cell which lamps shine into it. */
  sort(lamps: readonly Lamp[], camera: Camera): void {
    const { elements: p } = camera.projectionMatrix;
    let known = this.count === lamps.length;
    for (let i = 0; i < 16; i++) {
      if (this.seen[i] !== p[i]) known = false;
      this.seen[i] = p[i]!;
    }
    this.count = lamps.length;
    if (lamps.length * 4 > this.balls.length) this.balls = new Float64Array(lamps.length * 8);
    // As long as nothing has moved, neither a lamp nor the camera, every lamp stays in its cells.
    if (!this.describe(lamps, camera) && known) return;
    this.everywhere.length = 0;
    // Whether things look smaller when they are farther away.
    const wide = p[11] !== 0;
    const { near = 0, far = Infinity } = camera as { near?: number; far?: number };
    let least = Infinity;
    let most = -Infinity;
    for (let i = 0; i < lamps.length; i++) {
      const depth = this.balls[i * 4 + 2]!;
      const radius = this.balls[i * 4 + 3]!;
      if (radius === Infinity) this.everywhere.push(i);
      else if (!(wide && depth + radius <= near) && depth - radius < far) {
        least = Math.min(least, depth - radius);
        most = Math.max(most, depth + radius);
      }
    }
    most = Math.min(most, far);
    if (wide) least = Math.max(least, near, most / REACH);
    if (most > least) this.cut(p, wide, wide ? Math.max(near, 1e-6) : least, least, most);
    else {
      // Beyond the last slice there is nothing to look up, and here everything is beyond it.
      this.cells.set(1, 1, 0, 0);
      this.depth.set(0, 1, 0);
      this.counts[0] = 0;
      this.gather(0, 0);
    }
  }

  /** Writes down what each lamp is like and how far it shines. Says whether any of them shines into another part of what is seen than before. */
  private describe(lamps: readonly Lamp[], camera: Camera): boolean {
    const { balls, shadowOf } = this;
    let moved = false;
    const v = camera.matrixWorldInverse.elements;
    const to = this.table.room(lamps.length * LAMP * (shadowOf ? 2 : 1));
    this.lines = lamps.length;
    for (let i = 0; i < lamps.length; i++) {
      const lamp = lamps[i]!;
      const { color, intensity, distance } = lamp;
      const line = i * LAMP;
      positionOf(lamp, at);
      let x = v[0]! * at.x + v[4]! * at.y + v[8]! * at.z + v[12]!;
      let y = v[1]! * at.x + v[5]! * at.y + v[9]! * at.z + v[13]!;
      let z = v[2]! * at.x + v[6]! * at.y + v[10]! * at.z + v[14]!;
      let radius = distance > 0 ? distance : Infinity;
      to[line] = x;
      to[line + 1] = y;
      to[line + 2] = z;
      to[line + 3] = distance;
      to[line + 4] = color.r * intensity;
      to[line + 5] = color.g * intensity;
      to[line + 6] = color.b * intensity;
      to[line + 7] = lamp.decay;
      if ("isSpotLight" in lamp) {
        const { angle, penumbra } = lamp;
        at.sub(positionOf(lamp.target, target)).transformDirection(camera.matrixWorldInverse);
        const edge = Math.cos(angle);
        // How bright it is goes from 0 at the edge of the cone to 1 where its soft edge begins.
        const steep = 1 / Math.max(Math.cos(angle * (1 - penumbra)) - edge, 1e-5);
        to[line + 8] = at.x * steep;
        to[line + 9] = at.y * steep;
        to[line + 10] = at.z * steep;
        to[line + 11] = -edge * steep;
        if (radius < Infinity) {
          // The smallest ball around a cone.
          const along = edge < Math.SQRT1_2 ? edge * radius : radius / (2 * edge);
          radius = edge < Math.SQRT1_2 ? Math.sin(angle) * radius : along;
          x -= at.x * along;
          y -= at.y * along;
          z -= at.z * along;
        }
      } else {
        to[line + 8] = to[line + 9] = to[line + 10] = 0;
        to[line + 11] = 1;
      }
      const shadow = shadowOf !== null && lamp.castShadow ? shadowOf(lamp as PointLight) : null;
      to[line + 12] = shadow ? this.lines : 0;
      if (shadow) to.set(shadow, this.lines++ * LAMP);
      const ball = i * 4;
      if (balls[ball] === x && balls[ball + 1] === y && balls[ball + 2] === -z && balls[ball + 3] === radius) continue;
      moved = true;
      balls[ball] = x;
      balls[ball + 1] = y;
      balls[ball + 2] = -z;
      balls[ball + 3] = radius;
    }
    return moved;
  }

  /** Cuts what is seen into cells, and lays every ball into those that it touches. `first` is where the first slice begins. */
  private cut(p: ArrayLike<number>, wide: boolean, first: number, least: number, most: number): void {
    const { balls, edges, count } = this;
    const across = Math.min(Math.max(Math.round(Math.sqrt(TILES * Math.abs(p[5]! / p[0]!)) || 1), 9), 64);
    const columns = Math.max(across >> this.coarse, 1);
    const rows = Math.max(Math.round(TILES / across) >> this.coarse, 1);
    const slices = SLICES >> this.coarse;
    const steps = slices / (wide ? Math.log2(most / least) : most - least);
    const shift = -(wide ? Math.log2(least) : least) * steps;
    for (let s = 1; s <= slices; s++) edges[s] = wide ? 2 ** ((s - shift) / steps) : (s - shift) / steps;
    edges[0] = first;
    // From the slope of a line of sight, or from a place, to a number of tiles.
    const sx = p[0]! * columns * 0.5;
    const sy = p[5]! * rows * 0.5;
    const tx = (wide ? 1 - p[8]! : 1 + p[12]!) * columns * 0.5;
    const ty = (wide ? 1 - p[9]! : 1 + p[13]!) * rows * 0.5;
    this.view.set(sx, sy, tx, ty);
    this.depth.set(steps, shift, wide ? 1 : 0);
    // Some cameras see the world in a mirror. Then it is counted from the other side.
    const flipX = sx < 0 ? -1 : 1;
    const flipY = sy < 0 ? -1 : 1;
    const along = sx * flipX;
    const up = sy * flipY;
    for (let row = 0; row <= rows; row++) borders[row] = (row - ty) / up;
    const cells = columns * rows * slices;
    if (cells >= this.counts.length) this.counts = new Int32Array(cells + 1);
    const { counts } = this;
    counts.fill(0);
    const unsorted = this.everywhere.length;
    let n = 0;
    let r = 0;
    for (let i = 0; i < count; i++) {
      const radius = balls[i * 4 + 3]!;
      const depth = balls[i * 4 + 2]!;
      const front = depth - radius;
      const back = depth + radius;
      // It shines everywhere, or only where nobody looks.
      if (radius === Infinity || back <= first || front >= most) continue;
      const x = balls[i * 4]! * flipX;
      const y = balls[i * 4 + 1]! * flipY;
      const s0 = front <= least ? 0 : Math.floor((wide ? Math.log2(front) : front) * steps + shift);
      const s1 = back >= most ? slices - 1 : Math.min(Math.floor((wide ? Math.log2(back) : back) * steps + shift), slices - 1);
      const before = n;
      const start = r;
      if (r + slices * rows * 2 > this.runs.length) this.runs = more(this.runs, r + slices * rows * 2);
      const { runs } = this;
      for (let s = s0; s <= s1; s++) {
        const from = edges[s]!;
        const until = edges[s + 1]!;
        // So much of the ball is in this slice.
        const off = depth < from ? from - depth : depth > until ? depth - until : 0;
        const room = radius * radius - off * off;
        if (room <= 0) continue;
        const half = Math.sqrt(room);
        const lo = wide ? (front > from ? front : from) : 1;
        const hi = wide ? (back < until ? back : until) : 1;
        const low = ((y - half) / (y < half ? lo : hi)) * up + ty;
        const high = ((y + half) / (y > -half ? lo : hi)) * up + ty;
        if (high < 0 || low >= rows) continue;
        const r1 = high >= rows ? rows - 1 : high | 0;
        for (let row = low > 0 ? low | 0 : 0; row <= r1; row++) {
          // And so much of that in this row.
          const under = borders[row]!;
          const over = borders[row + 1]!;
          const bottom = under * (under < 0 ? hi : lo);
          const top = over * (over > 0 ? hi : lo);
          const away = y < bottom ? bottom - y : y > top ? y - top : 0;
          const rest = room - away * away;
          if (rest <= 0) continue;
          const width = Math.sqrt(rest);
          const left = ((x - width) / (x < width ? lo : hi)) * along + tx;
          const right = ((x + width) / (x > -width ? lo : hi)) * along + tx;
          if (right < 0 || left >= columns) continue;
          const c0 = left > 0 ? left | 0 : 0;
          const long = (right >= columns ? columns : (right | 0) + 1) - c0;
          const cell = (s * rows + row) * columns + c0;
          // Only where a run begins and ends is written down. The sum over all cells before one gives how many there are.
          counts[cell]!++;
          counts[cell + long]!--;
          runs[r++] = cell;
          runs[r++] = i * 0x100 + long;
          n += long;
        }
      }
      if (n - before > cells * LARGE) {
        while (r > start) {
          const long = runs[--r]! & 0xff;
          const cell = runs[--r]!;
          counts[cell]!--;
          counts[cell + long]!++;
        }
        n = before;
        this.everywhere.push(i);
      }
      if (n > MOST && this.coarse < 3) {
        this.coarse++;
        this.everywhere.length = unsorted;
        return this.cut(p, wide, first, least, most);
      }
    }
    this.cells.set(columns, rows, slices, 0);
    this.gather(n, r);
    // Perhaps smaller ones will do again for the next picture.
    if (n < MOST / 32 && this.coarse > 0) this.coarse--;
  }

  /** Writes the list: `n` times a lamp shines into a cell, and `r` numbers say where. */
  private gather(n: number, r: number): void {
    const { cells, counts, runs, everywhere } = this;
    const all = cells.x * cells.y * cells.z;
    cells.w = everywhere.length;
    let next = all + everywhere.length;
    this.used = next + n;
    const to = this.list.room(this.used);
    for (let i = 0; i < everywhere.length; i++) to[all + i] = everywhere[i]!;
    let count = 0;
    for (let c = 0; c < all; c++) {
      count += counts[c]!;
      to[c] = count === 0 ? 0 : (next << COUNT) | Math.min(count, (1 << COUNT) - 1);
      // From here on it says where the next one goes.
      counts[c] = next;
      next += count;
    }
    for (let k = 0; k < r; k += 2) {
      const cell = runs[k]!;
      const lamp = runs[k + 1]! >>> 8;
      const end = cell + (runs[k + 1]! & 0xff);
      for (let c = cell; c < end; c++) to[counts[c]!++] = lamp;
    }
  }

  /** Brings it all to the card. */
  send(): void {
    this.table.send(this.lines * LAMP);
    this.list.send(this.used);
  }
}

const more = (old: Uint32Array<ArrayBuffer>, least: number): Uint32Array<ArrayBuffer> => {
  const list = new Uint32Array(Math.max(old.length * 2, least));
  list.set(old);
  return list;
};

import { Frustum } from "../math/frustum.ts";
import { Matrix4 } from "../math/matrix4.ts";
import { Sphere } from "../math/sphere.ts";
import type { Camera } from "../objects/camera.ts";
import type { PointLight } from "../objects/lights.ts";
import { positionOf } from "../objects/place.ts";
import type { Coats } from "./coats.ts";
import { Ledger, TILE, type Stroke } from "./ledger.ts";
import { Neighbours } from "./neighbours.ts";
import type { Roster } from "./roster.ts";
import { codeOf, Squares } from "./squares.ts";
import type { Programs } from "./programs.ts";
import type { State } from "./state.ts";
import { Table } from "./table.ts";
import { TileMap, type Hand, type Outlook } from "./tilemap.ts";

/** The sides of the smallest tile and of the smallest and the largest map, in points. The map grows when there is no more room on it. */
const LEAST = 32;
const SMALL = 1024;
const LARGE = 4096;
/** So many points along the edge of a tile show a little of what is in the next direction, because a soft shadow is looked up over the edge. */
const EDGE = 3;
/** A lamp gets smaller tiles only after they would have done for so many pictures. */
const PATIENCE = 60;
/** How far out of a surface its shadow is looked up, in points of the map. */
const OUT = 1.5;
/** For fewer lamps than these, or fewer things, it is as quick to ask everybody. */
const FEW = 6;
const HANDFUL = 48;
/** So many lamps can be drawn at once. An entry in the list has no room for more numbers of tiles. */
const MOST = (2 ** (32 - TILE) / 6) | 0;

/** What is known about the shadow of one lamp. */
interface Shade extends Outlook {
  /** The size that its tiles should have, and for how many pictures it could have been a smaller one. */
  wanted: number;
  idle: number;
  /** The layers that it sees, and who was in them. */
  layers: number;
  roster: Roster | null;
  /** The tiles do not show what they should, or somebody has said that they do not. */
  stale: boolean;
  due: boolean;
  /** The last picture in which it could be seen. */
  seen: number;
  /** What the shaders have to know about it: where its tiles are, how far it sees, and how dark it is. */
  readonly row: Float32Array;
}

const seen = new Matrix4();
const frustum = new Frustum();
const ball = new Sphere();

/**
 * The shadows of all lamps, on one large map. Each lamp looks in six directions and has a tile for each in which there is something. How
 * large they are depends on how much of the picture its light takes up. All tiles that have to be drawn again are drawn with one
 * order for each kind of thing, whichever lamps they belong to. And only those lamps look again in whose reach something has changed.
 */
export class Tiles {
  private readonly ledger = new Ledger();
  private readonly neighbours = new Neighbours();
  private squares = new Squares(0);
  /** How many times all tiles have been made half as large, because there were too many. */
  private coarse = 0;
  private picture = 0;

  private readonly shades = new WeakMap<PointLight, Shade>();
  /** Those that have tiles, and those whose tiles are drawn now. */
  private readonly holders = new Set<Shade>();
  private readonly stale: Shade[] = [];
  /** For each tile that is drawn how many things are in it. */
  private crew = new Uint32Array(6);
  private readonly strokes: Stroke[] = [];
  /** Things that have to be drawn by themselves, each with the number of its tile. */
  private readonly singles: [Stroke, number][] = [];
  /** Whoever of a crowd is in a tile, and in which. */
  private members = new Uint32Array(1024);
  private numbers = new Uint32Array(1024);

  constructor(
    readonly map: TileMap,
    /** Who is drawn, one after the other. */
    private readonly list: Table<Uint32Array>,
    private readonly coats: Coats,
    private readonly largest: number,
  ) {}

  /** What the shaders have to know about the shadow of a lamp, or null if there is none. */
  readonly rowOf = (lamp: PointLight): Float32Array | null => {
    const shade = this.shades.get(lamp);
    return shade && this.holders.has(shade) ? shade.row : null;
  };

  /** Draws whatever is not as it was. `scale` is how many points of the picture something covers that is as large as it is far away. */
  draw(lamps: readonly PointLight[], roster: Roster, camera: Camera, scale: number): void {
    const { stale, map } = this;
    this.picture++;
    if (!map.side) this.open(SMALL);
    frustum.setFromProjectionMatrix(seen.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    do {
      stale.length = 0;
      for (const lamp of lamps) this.look(lamp, roster, camera, scale);
      if (stale.length) this.gather(roster);
    } while (!this.settle());
    roster.stirs.empty();
    if (stale.length) {
      this.list.send(this.ledger.total * 2);
      this.coats.send();
      map.paint(stale, this.strokes, this.singles, this.list, camera);
    }
    for (const shade of stale) {
      shade.stale = shade.due = false;
      for (let i = 0; i < 6; i++) shade.row[i] = shade.tiles[i]! < 0 ? -1 : codeOf(shade.level, shade.tiles[i]!);
    }
    this.ledger.empty();
    this.strokes.length = this.singles.length = stale.length = 0;
    // Perhaps larger ones would fit in again.
    if (this.coarse > 0 && this.squares.taken < 1 / 8) this.coarse--;
  }

  private of(lamp: PointLight): Shade {
    let shade = this.shades.get(lamp);
    if (!shade) {
      const place = { x: NaN, y: 0, z: 0, near: 0, far: 0, tiles: new Int32Array(6).fill(-1), level: -1, narrow: 1 };
      const row = new Float32Array(16).fill(-1, 0, 6);
      this.shades.set(lamp, (shade = { ...place, wanted: 0, idle: 0, layers: 0, roster: null, stale: true, due: false, seen: 0, row }));
    }
    return shade;
  }

  /** Finds out whether a lamp has to look again, and how closely. */
  private look(lamp: PointLight, roster: Roster, camera: Camera, scale: number): void {
    const shade = this.of(lamp);
    const { shadow } = lamp;
    if (shadow.needsUpdate) shade.due = shade.stale = true;
    shadow.needsUpdate = false;
    if (!shadow.autoUpdate && !shade.due && shade.level >= 0) {
      shade.seen = this.picture;
      return;
    }
    const { x, y, z } = positionOf(lamp, ball.center);
    const { near } = shadow.camera;
    const far = lamp.distance || shadow.camera.far;
    // A lamp sees what the picture sees, unless its camera has been given layers of its own.
    const { mask } = shadow.camera.layers.mask & ~1 ? shadow.camera.layers : camera.layers;
    if (shade.x !== x || shade.y !== y || shade.z !== z || shade.near !== near || shade.far !== far || shade.layers !== mask || shade.roster !== roster) {
      shade.x = x;
      shade.y = y;
      shade.z = z;
      shade.near = near;
      shade.far = far;
      shade.layers = mask;
      shade.roster = roster;
      shade.stale = true;
    } else if (!shade.stale && roster.stirs.near(x, y, z, far)) shade.stale = true;
    ball.radius = far;
    if (!frustum.intersectsSphere(ball)) return;
    shade.seen = this.picture;
    // At the end of its reach, a point of the map should be about as large as one of the picture.
    const { elements: e } = camera.matrixWorld;
    const away = camera.projectionMatrix.elements[15] === 0 ? Math.max(Math.hypot(e[12]! - x, e[13]! - y, e[14]! - z) - far, 1e-3) : 1;
    const points = Math.min((2 * far * scale) / away, shadow.mapSize.x / Math.max(shadow.radius, 1));
    const level = Math.min(Math.max(Math.round(Math.log2(this.map.side / Math.max(points, LEAST))), 0) + this.coarse, this.squares.levels);
    shade.idle = level > shade.level ? shade.idle + 1 : 0;
    shade.wanted = shade.level < 0 || level < shade.level || shade.idle > PATIENCE ? level : shade.level;
    if (shade.wanted !== shade.level) shade.stale = true;
    this.describe(shade, lamp);
    if (shade.stale && this.stale.length < MOST) this.stale.push(shade);
  }

  private describe(shade: Shade, { shadow }: PointLight): void {
    const { row, near, far, wanted } = shade;
    const side = this.map.side >> wanted;
    const narrow = (shade.narrow = (side - 2 * EDGE) / side);
    // From how far away something is to what the map says about it.
    row[8] = far / (far - near);
    row[9] = (-far * near) / (far - near);
    row[10] = shadow.bias;
    row[11] = shadow.normalBias;
    row[12] = shadow.intensity;
    // How large a point of the map is, for each metre from the lamp.
    row[13] = (2 / (narrow * side)) * OUT;
    row[14] = narrow / 2;
  }

  /** Finds out who can be seen from these lamps, and in which direction. */
  private gather(roster: Roster): void {
    const { stale, ledger, list, strokes, singles, neighbours } = this;
    ledger.empty();
    strokes.length = singles.length = 0;
    if (stale.length * 6 > this.crew.length) this.crew = new Uint32Array(stale.length * 12);
    const { crew } = this;
    crew.fill(0);
    let widest = 0;
    for (const { far } of stale) widest = Math.max(widest, far);
    for (const crowd of roster.casters) {
      if (crowd.alone) crowd.round();
      const { balls, count, layers } = crowd;
      const sorted = stale.length > FEW && count > HANDFUL && widest < Infinity;
      if (sorted) neighbours.sort(balls, count, widest);
      let n = 0;
      for (let k = 0; k < stale.length; k++) {
        const { x, y, z, far, narrow, layers: seen } = stale[k]!;
        if ((layers & seen) === 0) continue;
        const some = sorted ? neighbours.near(x, y, z, far) : count;
        const { found } = neighbours;
        if (n + some * 6 > this.members.length) this.more(n + some * 6);
        const { members, numbers } = this;
        // A tile shows a little more than a quarter of the way round.
        const wide = 1 / narrow;
        const lean = Math.sqrt(1 + wide * wide);
        const first = k * 6;
        for (let j = 0; j < some; j++) {
          const i = sorted ? found[j]! : j;
          const b = i * 4;
          const dx = balls[b]! - x;
          const dy = balls[b + 1]! - y;
          const dz = balls[b + 2]! - z;
          const reach = far - balls[b + 3]!;
          if (dx * dx + dy * dy + dz * dz > reach * reach) continue;
          // How far it may be on the wrong side of the slanted planes between two directions.
          const room = -balls[b + 3]! * lean;
          const ax = room - Math.abs(dx);
          const ay = room - Math.abs(dy);
          const az = room - Math.abs(dz);
          const yz = ay < az ? ay : az;
          const xz = ax < az ? ax : az;
          const xy = ax < ay ? ax : ay;
          const before = n;
          if (dx * wide >= -yz) numbers[n++] = first;
          if (dx * wide <= yz) numbers[n++] = first + 1;
          if (dy * wide >= -xz) numbers[n++] = first + 2;
          if (dy * wide <= xz) numbers[n++] = first + 3;
          if (dz * wide >= -xy) numbers[n++] = first + 4;
          if (dz * wide <= xy) numbers[n++] = first + 5;
          for (let m = before; m < n; m++) {
            members[m] = i;
            crew[numbers[m]!]!++;
          }
        }
      }
      if (!n) continue;
      if (!crowd.alone) strokes.push(ledger.write(list, crowd, this.members, n, 0, this.numbers));
      else for (let m = 0; m < n; m++) singles.push([ledger.write(list, crowd, this.members, 1, 0), this.numbers[m]!]);
    }
  }
  private more(least: number): void {
    const wider = (old: Uint32Array<ArrayBuffer>): Uint32Array<ArrayBuffer> => {
      const list = new Uint32Array(least * 2);
      list.set(old);
      return list;
    };
    this.members = wider(this.members);
    this.numbers = wider(this.numbers);
  }

  /** Gives every lamp the tiles that it needs. If there is no room for them all has to begin again, and the answer is false. */
  private settle(): boolean {
    const { stale, crew, holders, squares, map } = this;
    stale.forEach((shade, k) => {
      for (let i = 0; i < 6; i++) if (shade.level !== shade.wanted || !crew[k * 6 + i]) this.back(shade, i);
      shade.level = shade.wanted;
      shade.idle = 0;
    });
    for (let k = 0; k < stale.length; k++) {
      const shade = stale[k]!;
      const { tiles, level } = shade;
      holders.delete(shade);
      for (let i = 0; i < 6; i++) {
        if (!crew[k * 6 + i]) continue;
        if (tiles[i]! < 0) tiles[i] = squares.take(level);
        // Those that nobody sees now can do without.
        if (tiles[i]! < 0 && this.free()) tiles[i] = squares.take(level);
        if (tiles[i]! >= 0) holders.add(shade);
        else if (map.side < this.largest) {
          this.open(map.side * 2);
          return false;
        } else if (level < squares.levels) {
          this.coarse++;
          this.clear();
          return false;
        }
      }
    }
    return true;
  }
  private back({ tiles, level }: Shade, i: number): void {
    if (tiles[i]! >= 0) this.squares.give(level, tiles[i]!);
    tiles[i] = -1;
  }
  private free(): boolean {
    let some = false;
    for (const shade of this.holders) {
      if (shade.seen === this.picture) continue;
      for (let i = 0; i < 6; i++) this.back(shade, i);
      this.drop(shade);
      some = true;
    }
    return some;
  }
  private drop(shade: Shade): void {
    this.holders.delete(shade);
    shade.stale = true;
    shade.level = -1;
    shade.tiles.fill(-1);
    shade.row.fill(-1, 0, 6);
  }

  private open(side: number): void {
    this.map.open(side);
    this.clear();
  }
  private clear(): void {
    for (const shade of [...this.holders, ...this.stale]) this.drop(shade);
    this.squares = new Squares(Math.log2(this.map.side / LEAST));
  }
}

/** The shadows of all lamps on one card, on a map as large as it can have one. */
export function tilesOf(gl: WebGL2RenderingContext, state: State, programs: Programs, coats: Coats, hand: Hand, clips: boolean): Tiles {
  const largest = Math.min(LARGE, gl.getParameter(gl.MAX_TEXTURE_SIZE) as number);
  return new Tiles(new TileMap(gl, state, programs, hand, clips), new Table(gl, state, Uint32Array, 2), coats, largest);
}

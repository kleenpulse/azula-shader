/**
 * So many numbers say where a thing is: which way its three axes point and how long they are, with one part of its position behind
 * each. Such numbers are too coarse for a large world, so what they leave of the position follows, and then one that is free.
 */
export const PLACE = 16;
/** So many lines go to the graphics card in one go. */
export const ROW = 256;
/** So many say what a thing itself knows of it: position, scale, and how it is turned, as four numbers of a quaternion or as three angles. */
export const OWN = 10;
/** So many say where something is that others are in: its three axes and its position, as exactly as a number can. */
export const WORLD = 12;

/** Turned inside out by a negative scale. */
export const MIRRORED = 1;
/** Squeezed towards a point, as a shadow on the floor is. Only a whole matrix can say that. */
export const SQUEEZED = 2;

/** Position, rotation or scale are not what they were when the place was made. */
export const STALE = 1;
/** The matrix that was made of them is another one, or was made by hand. */
export const STALE_WORLD = 2;
/** Its watch knows already that it has moved. */
export const QUEUED = 4;
/** Nothing but a thing in a place: nothing is in it, and nobody has asked for its matrices. So nobody but this list need know them. */
export const PLAIN = 8;
/** The same for something that others are in. */
export const LIMB = 16;
/** It is drawn, so the card wants to know where it is. */
export const DRAWN = 32;
/** It changes nothing about where the things in it are. Most scenes are like that. */
const HOME = 64;
/** What a thing is in, as long as nobody has looked where it is, and again once it has been given to somebody else. */
export const NOBODY = -2;

export const QUATERNION = 0;
export const ANGLES = 1;

interface Placed {
  _line: number;
  readonly _drawn: boolean;
  /** From now on it writes its position, scale and rotation into `own` as well. */
  _settle(line: number): void;
}
type Numbers = Float32Array | Float64Array | Uint8Array | Int32Array | Uint32Array;

/**
 * Where everything is, in one long list that the shaders read. A thing gets a line when it is looked at for the first time and keeps
 * it for life. So for the next picture only what has moved is written down and sent.
 *
 * What a thing itself says of its place stands here too. Ten thousand objects lie far apart in memory, and to go to each of them
 * takes longer than to work out where it is.
 */
export class Places {
  numbers = new Float32Array(ROW * PLACE);
  own = new Float64Array(ROW * OWN);
  turns = new Uint8Array(ROW);
  flags = new Uint8Array(ROW);
  /** How often it was put somewhere else, or was given or lost something that is in it, or its matrices were asked for. */
  events = new Uint32Array(ROW);
  /** How often it was given another geometry, or another way to be met by a ray. */
  shapes = new Uint32Array(ROW);
  /** The line of the thing that each one is in. */
  parents = new Int32Array(ROW);
  /** Where everything is that others are in or that is not drawn. The card does not know this list. */
  worlds = new Float64Array(ROW * WORLD);
  /** How many times larger a thing is than its geometry, where it is stretched most. */
  sizes = new Float32Array(ROW);
  marks = new Uint8Array(ROW);
  /** When each line was written, and each row of them. The clock goes on whenever somebody has looked. */
  moved = new Float64Array(ROW);
  rows = new Float64Array(1);
  /** Another number whenever the place of a thing in the world is made again, 0 before that, and what that of its parent was then. */
  made = new Float64Array(ROW);
  under = new Float64Array(ROW);
  /** When the last of them was written. */
  newest = 0;
  /** How many lines have ever been given away. */
  count = 0;
  private makings = 0;
  private clock = 1;
  private readonly free: number[] = [];
  /** The line of something that is gone is given to somebody else. */
  private readonly gone = new FinalizationRegistry<number>((line) => void this.free.push(line));

  /** What has been written until now is older than what this gives back, or as old. Whatever is written later is newer. */
  look(): number {
    return this.clock++;
  }

  /** The line of a thing. */
  of(object: Placed): number {
    const { _line: line } = object;
    return line < 0 ? this.take(object) : line;
  }

  private take(object: Placed): number {
    if (!this.free.length && this.count === this.moved.length) this.grow();
    const line = this.free.pop() ?? this.count++;
    this.gone.register(object, line);
    this.numbers.fill(NaN, line * PLACE, line * PLACE + 15);
    this.numbers[line * PLACE + 15] = 0;
    this.worlds.fill(0, line * WORLD, line * WORLD + WORLD);
    for (let i = 0; i < 9; i += 4) this.worlds[line * WORLD + i] = 1;
    this.marks[line] = 0;
    this.flags[line] = object._drawn ? STALE | HOME | DRAWN : STALE | HOME;
    this.parents[line] = NOBODY;
    this.under[line] = NaN;
    this.made[line] = 0;
    object._settle(line);
    return line;
  }

  private grow(): void {
    const double = <T extends Numbers>(old: T): T => {
      const more = new (old.constructor as new (length: number) => T)(old.length * 2);
      more.set(old);
      return more;
    };
    this.numbers = double(this.numbers);
    this.own = double(this.own);
    this.turns = double(this.turns);
    this.flags = double(this.flags);
    this.events = double(this.events);
    this.shapes = double(this.shapes);
    this.parents = double(this.parents);
    this.worlds = double(this.worlds);
    this.sizes = double(this.sizes);
    this.marks = double(this.marks);
    this.moved = double(this.moved);
    this.rows = double(this.rows);
    this.made = double(this.made);
    this.under = double(this.under);
  }

  /** The place of a thing has been made again, from that of its parent as it is now. */
  settle(line: number, above: number): void {
    this.made[line] = ++this.makings;
    this.under[line] = above;
  }

  /** Keeps the matrix of something, for whatever is in it. Says whether it is another one than before. */
  keep(line: number, e: ArrayLike<number>): boolean {
    const { worlds } = this;
    const at = line * WORLD;
    let same = true;
    let home = true;
    for (let i = 0; i < WORLD; i++) {
      const value = e[i + ((i / 3) | 0)]!;
      if (value !== (i % 4 === 0 ? 1 : 0)) home = false;
      if (worlds[at + i] === value) continue;
      worlds[at + i] = value;
      same = false;
    }
    if (home) this.flags[line]! |= HOME;
    else this.flags[line]! &= ~HOME;
    return !same;
  }
  /** As long as nobody has looked where a copy is, it is where the first one was. */
  inherit(line: number, source: number): void {
    this.worlds.copyWithin(line * WORLD, source * WORLD, source * WORLD + WORLD);
    this.flags[line] = (this.flags[line]! & ~HOME) | (this.flags[source]! & HOME);
    this.moved[line] = this.clock;
  }
  /** The matrix of something that others are in or that is not drawn. */
  read(line: number, { elements }: { elements: number[] }): void {
    const { worlds } = this;
    const at = line * WORLD;
    for (let i = 0; i < WORLD; i++) elements[i + ((i / 3) | 0)] = worlds[at + i]!;
    elements[3] = elements[7] = elements[11] = 0;
    elements[15] = 1;
  }

  /** Writes a place down that somebody has worked out, unless it is the same as before. */
  write(line: number, e: ArrayLike<number>): void {
    const squeezed = e[15] !== 1 || e[3] !== 0 || e[7] !== 0 || e[11] !== 0;
    const changed = this.keep(line, e);
    if ((this.flags[line]! & DRAWN) === 0) {
      if (changed) this.moved[line] = this.clock;
      this.marks[line] = squeezed ? SQUEEZED : 0;
      return;
    }
    const n = this.numbers;
    const at = line * PLACE;
    // Compared with what has been written, because the list is less exact.
    let same = true;
    for (let row = 0; row < 3 && same; row++)
      for (let column = 0; column < 3; column++) if (n[at + column * 4 + row] !== Math.fround(e[column * 4 + row]!)) same = false;
    for (let i = 0; i < 3 && same; i++) {
      const whole = Math.fround(e[12 + i]!);
      if (n[at + 3 + i * 4] !== whole || n[at + 12 + i] !== Math.fround(e[12 + i]! - whole)) same = false;
    }
    if (same && squeezed === (this.marks[line]! & SQUEEZED) > 0) return;
    this.put(line, e[0]!, e[1]!, e[2]!, e[4]!, e[5]!, e[6]!, e[8]!, e[9]!, e[10]!, e[12]!, e[13]!, e[14]!);
    if (squeezed) this.marks[line]! |= SQUEEZED;
  }

  /** The three axes and the position. */
  // prettier-ignore
  private put(line: number, ax: number, ay: number, az: number, bx: number, by: number, bz: number, cx: number, cy: number, cz: number, x: number, y: number, z: number): void {
    const n = this.numbers;
    const at = line * PLACE;
    n[at] = ax;
    n[at + 1] = ay;
    n[at + 2] = az;
    n[at + 3] = x;
    n[at + 4] = bx;
    n[at + 5] = by;
    n[at + 6] = bz;
    n[at + 7] = y;
    n[at + 8] = cx;
    n[at + 9] = cy;
    n[at + 10] = cz;
    n[at + 11] = z;
    n[at + 12] = x - Math.fround(x);
    n[at + 13] = y - Math.fround(y);
    n[at + 14] = z - Math.fround(z);
    const a = ax * ax + ay * ay + az * az;
    const b = bx * bx + by * by + bz * bz;
    const c = cx * cx + cy * cy + cz * cz;
    this.sizes[line] = Math.sqrt(a > b ? (a > c ? a : c) : b > c ? b : c);
    this.marks[line] = ax * (by * cz - bz * cy) - bx * (ay * cz - az * cy) + cx * (ay * bz - az * by) < 0 ? MIRRORED : 0;
    this.touch(line);
  }

  /** Works out where a thing is, from what it says itself and from where the thing in line `from` is. Below zero there is none. */
  derive(line: number, from: number, above: number): void {
    const { own, flags, worlds } = this;
    const at = line * OWN;
    const sx = own[at + 3]!;
    const sy = own[at + 4]!;
    const sz = own[at + 5]!;
    let ax: number, ay: number, az: number, bx: number, by: number, bz: number, cx: number, cy: number, cz: number;
    const x = own[at + 6]!;
    const y = own[at + 7]!;
    const z = own[at + 8]!;
    if (this.turns[line] === ANGLES) {
      // Most things are only turned about one axis.
      const a = x === 0 ? 1 : Math.cos(x);
      const b = x === 0 ? 0 : Math.sin(x);
      const c = y === 0 ? 1 : Math.cos(y);
      const d = y === 0 ? 0 : Math.sin(y);
      const e = z === 0 ? 1 : Math.cos(z);
      const f = z === 0 ? 0 : Math.sin(z);
      ax = c * e * sx;
      ay = (a * f + b * e * d) * sx;
      az = (b * f - a * e * d) * sx;
      bx = -c * f * sy;
      by = (a * e - b * f * d) * sy;
      bz = (b * e + a * f * d) * sy;
      cx = d * sz;
      cy = -b * c * sz;
      cz = a * c * sz;
    } else {
      const w = own[at + 9]!;
      const x2 = x + x;
      const y2 = y + y;
      const z2 = z + z;
      ax = (1 - (y * y2 + z * z2)) * sx;
      ay = (x * y2 + w * z2) * sx;
      az = (x * z2 - w * y2) * sx;
      bx = (x * y2 - w * z2) * sy;
      by = (1 - (x * x2 + z * z2)) * sy;
      bz = (y * z2 + w * x2) * sy;
      cx = (x * z2 + w * y2) * sz;
      cy = (y * z2 - w * x2) * sz;
      cz = (1 - (x * x2 + y * y2)) * sz;
    }
    let px = own[at]!;
    let py = own[at + 1]!;
    let pz = own[at + 2]!;
    if (from >= 0 && (flags[from]! & HOME) === 0) {
      const w = from * WORLD;
      // prettier-ignore
      const a = worlds[w]!, b = worlds[w + 1]!, c = worlds[w + 2]!, d = worlds[w + 3]!, e = worlds[w + 4]!, f = worlds[w + 5]!,
        g = worlds[w + 6]!, h = worlds[w + 7]!, i = worlds[w + 8]!;
      let u = a * ax + d * ay + g * az;
      let v = b * ax + e * ay + h * az;
      az = c * ax + f * ay + i * az;
      ax = u;
      ay = v;
      u = a * bx + d * by + g * bz;
      v = b * bx + e * by + h * bz;
      bz = c * bx + f * by + i * bz;
      bx = u;
      by = v;
      u = a * cx + d * cy + g * cz;
      v = b * cx + e * cy + h * cz;
      cz = c * cx + f * cy + i * cz;
      cx = u;
      cy = v;
      u = a * px + d * py + g * pz + worlds[w + 9]!;
      v = b * px + e * py + h * pz + worlds[w + 10]!;
      pz = c * px + f * py + i * pz + worlds[w + 11]!;
      px = u;
      py = v;
    }
    let flag = flags[line]! & ~(STALE | STALE_WORLD | HOME);
    const to = line * WORLD;
    if ((flag & DRAWN) !== 0) this.put(line, ax, ay, az, bx, by, bz, cx, cy, cz, px, py, pz);
    else {
      this.marks[line] = 0;
      // prettier-ignore
      if (worlds[to + 9] !== px || worlds[to + 10] !== py || worlds[to + 11] !== pz || worlds[to] !== ax || worlds[to + 1] !== ay || worlds[to + 2] !== az ||
        worlds[to + 3] !== bx || worlds[to + 4] !== by || worlds[to + 5] !== bz || worlds[to + 6] !== cx || worlds[to + 7] !== cy || worlds[to + 8] !== cz)
        this.moved[line] = this.clock;
    }
    if ((flag & (DRAWN | LIMB)) !== DRAWN) {
      worlds[to] = ax;
      worlds[to + 1] = ay;
      worlds[to + 2] = az;
      worlds[to + 3] = bx;
      worlds[to + 4] = by;
      worlds[to + 5] = bz;
      worlds[to + 6] = cx;
      worlds[to + 7] = cy;
      worlds[to + 8] = cz;
      worlds[to + 9] = px;
      worlds[to + 10] = py;
      worlds[to + 11] = pz;
      // prettier-ignore
      if (px === 0 && py === 0 && pz === 0 && ax === 1 && by === 1 && cz === 1 && ay === 0 && az === 0 && bx === 0 && bz === 0 && cx === 0 && cy === 0) flag |= HOME;
    }
    flags[line] = flag;
    this.settle(line, above);
  }

  /** Something about a thing is new to whoever draws it. */
  touch(line: number): void {
    this.moved[line] = this.rows[(line / ROW) | 0] = this.newest = this.clock;
  }

  /** The number that is free for whatever else a shader has to know about a thing. */
  note(line: number, value: number): void {
    const at = line * PLACE + 15;
    if (this.numbers[at] === value) return;
    this.numbers[at] = value;
    this.touch(line);
  }
}

/** All renderers share them: where a thing is does not depend on who draws it. */
export const places = new Places();

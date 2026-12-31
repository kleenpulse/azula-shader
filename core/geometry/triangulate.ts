import type { Vector2Like } from "../math/vector2.ts";

/** The area inside an outline: positive when it runs counterclockwise. */
export function area(outline: readonly Vector2Like[]): number {
  let sum = 0;
  let p = outline.at(-1);
  for (const q of outline) {
    sum += p!.x * q.y - q.x * p!.y;
    p = q;
  }
  return sum * 0.5;
}

/** One corner of a ring. It knows its neighbours on both sides. */
class Corner {
  readonly i: number;
  readonly x: number;
  readonly y: number;
  prev: Corner = this;
  next: Corner = this;
  /** A hole that is a single point. It has to stay, although no line turns there. */
  alone = false;

  constructor(i: number, { x, y }: Vector2Like) {
    this.i = i;
    this.x = x;
    this.y = y;
  }
  remove(): void {
    link(this.prev, this.next);
  }
}

function link(p: Corner, q: Corner): void {
  p.next = q;
  q.prev = p;
}

/** Positive when the way from p over q to r turns left at q, 0 when it goes straight on. */
const turn = (p: Vector2Like, q: Vector2Like, r: Vector2Like) => (q.x - p.x) * (r.y - q.y) - (q.y - p.y) * (r.x - q.x);
const same = (p: Vector2Like, q: Vector2Like) => p.x === q.x && p.y === q.y;
/** Whether p lies to the left of the line from a to b, or on it. */
const leftOf = (p: Vector2Like, a: Vector2Like, b: Vector2Like) => (a.x - p.x) * (b.y - p.y) >= (b.x - p.x) * (a.y - p.y);
const inside = (p: Vector2Like, a: Vector2Like, b: Vector2Like, c: Vector2Like) => leftOf(p, c, a) && leftOf(p, a, b) && leftOf(p, b, c);

/** Whether the line from a to b sets off into the inside of the ring. */
const setsOffInside = (a: Corner, b: Corner) =>
  turn(a.prev, a, a.next) > 0 ? turn(a, b, a.next) <= 0 && turn(a, a.prev, b) <= 0 : turn(a, b, a.prev) > 0 || turn(a, a.next, b) > 0;

/** Whether the lines a–b and c–d have a point in common. */
function meet(a: Corner, b: Corner, c: Corner, d: Corner): boolean {
  const ofC = Math.sign(turn(a, b, c));
  const ofD = Math.sign(turn(a, b, d));
  const ofA = Math.sign(turn(c, d, a));
  const ofB = Math.sign(turn(c, d, b));
  if (ofC !== ofD && ofA !== ofB) return true;
  return (ofC === 0 && between(c, a, b)) || (ofD === 0 && between(d, a, b)) || (ofA === 0 && between(a, c, d)) || (ofB === 0 && between(b, c, d));
}
const between = (p: Corner, a: Corner, b: Corner) =>
  p.x <= Math.max(a.x, b.x) && p.x >= Math.min(a.x, b.x) && p.y <= Math.max(a.y, b.y) && p.y >= Math.min(a.y, b.y);

/**
 * Fills an outline with triangles, around the holes in it. Three numbers for each of them, which count the points of the outline
 * and then those of the holes. Outline and holes may run in any direction, the triangles are counterclockwise.
 *
 * It cuts off ears: corners whose neighbours can be joined by a line without anything lying in between. A hole becomes a part of the
 * outline first, by a cut that leads from one to the other and back again.
 */
export function triangulate(outline: readonly Vector2Like[], holes: readonly (readonly Vector2Like[])[]): number[] {
  const triangles: number[] = [];
  let first = outline.length;
  let ring = ringOf(outline, 0, true);
  if (!ring || ring.next === ring.prev) return triangles;
  const starts = holes.map((hole) => {
    const start = leftmost(ringOf(hole, first, false)!);
    first += hole.length;
    return start;
  });
  // From left to right, since every hole looks for the outline on its left. Where two begin at the same point the flatter one is first.
  const steepness = ({ x, y, next }: Corner) => (next.y - y) / (next.x - x);
  starts.sort((a, b) => a.x - b.x || a.y - b.y || steepness(a) - steepness(b));
  for (const start of starts) {
    const end = bridge(start, ring);
    if (!end) continue;
    const back = join(end, start);
    tidy(back, back.next);
    ring = tidy(end, end.next);
  }
  cutEars(ring, triangles, 0);
  return triangles;
}

/** Links points to a ring in the wanted direction. `first` is the number of the first one. */
function ringOf(points: readonly Vector2Like[], first: number, counterclockwise: boolean): Corner | undefined {
  // Twice the area, as the sum of the areas under the sides. An outline that covers nothing gets its direction from the rounding, and
  // with it its triangles, so it has to be this sum and not the one in `area`.
  const twice = points.reduce((sum, q, i) => {
    const p = points.at(i - 1)!;
    return sum + (p.x - q.x) * (q.y + p.y);
  }, 0);
  const forwards = twice > 0 === counterclockwise;
  let last: Corner | undefined;
  for (let k = 0; k < points.length; k++) {
    const i = forwards ? k : points.length - 1 - k;
    const corner = new Corner(first + i, points[i]!);
    if (last) {
      link(corner, last.next);
      link(last, corner);
    }
    last = corner;
  }
  if (!last) return;
  if (last !== last.next && same(last, last.next)) {
    last.remove();
    last = last.next;
  }
  last.alone = last.next === last;
  return last;
}

function leftmost(start: Corner): Corner {
  let best = start;
  for (let p = start.next; p !== start; p = p.next) if (p.x < best.x || (p.x === best.x && p.y < best.y)) best = p;
  return best;
}

/** The corner of the ring that a hole can be joined to without crossing anything (David Eberly, "Triangulation by Ear Clipping"). */
function bridge(hole: Corner, ring: Corner): Corner | undefined {
  // Looks from the hole to the left. The left end of the side that is met first is the best guess.
  let best: Corner | undefined;
  let met = -Infinity;
  let p = ring;
  if (same(hole, p)) return p;
  do {
    const { next } = p;
    if (same(hole, next)) return next;
    if (hole.y <= p.y && hole.y >= next.y && next.y !== p.y) {
      const x = p.x + ((hole.y - p.y) * (next.x - p.x)) / (next.y - p.y);
      if (x <= hole.x && x > met) {
        met = x;
        best = p.x < next.x ? p : next;
        if (x === hole.x) return best;
      }
    }
    p = next;
  } while (p !== ring);
  if (!best) return;

  // Corners in the triangle between the hole, the place it looks at and that end are in the way. Then the one that is seen under
  // the smallest angle is the right one.
  const guess = best;
  const view = { x: met, y: hole.y };
  const [a, c] = hole.y < guess.y ? [hole, view] : [view, hole];
  let least = Infinity;
  p = guess;
  do {
    if (hole.x > p.x && p.x >= guess.x && inside(p, a, guess, c)) {
      const angle = Math.abs(hole.y - p.y) / (hole.x - p.x);
      const better =
        angle < least || (angle === least && (p.x > best.x || (p.x === best.x && turn(best.prev, best, p.prev) > 0 && turn(p.next, best, best.next) > 0)));
      if (better && setsOffInside(p, hole)) {
        best = p;
        least = angle;
      }
    }
    p = p.next;
  } while (p !== guess);
  return best;
}

/** Joins two corners by a line there and one back: two rings become one, or one ring becomes two. Returns `b` on the way back. */
function join(a: Corner, b: Corner): Corner {
  const a2 = new Corner(a.i, a);
  const b2 = new Corner(b.i, b);
  link(b.prev, b2);
  link(b2, a2);
  link(a2, a.next);
  link(a, b);
  return b2;
}

/** Takes out corners at which nothing turns and those that are there twice, from `start` to `end`. */
function tidy(start: Corner, end = start): Corner {
  let p = start;
  while (true) {
    if (p.alone || (!same(p, p.next) && turn(p.prev, p, p.next) !== 0)) {
      p = p.next;
      if (p === end) return end;
    } else {
      p.remove();
      // The one before it has a different neighbour now, so it has to be looked at again.
      p = end = p.prev;
      if (p === p.next) return end;
    }
  }
}

/** Cuts off one ear after the other until nothing is left. If there is none, `tried` says what has been done about that already. */
function cutEars(ring: Corner, triangles: number[], tried: number): void {
  let ear = ring;
  let stop = ring;
  while (ear.prev !== ear.next) {
    const { prev, next } = ear;
    if (isEar(ear)) {
      triangles.push(prev.i, ear.i, next.i);
      ear.remove();
      // Going on with the corner after the next one makes fewer splinters.
      ear = stop = next.next;
      continue;
    }
    ear = next;
    if (ear !== stop) continue;
    if (tried === 0) cutEars(tidy(ear), triangles, 1);
    else if (tried === 1) cutEars(uncross(tidy(ear), triangles), triangles, 2);
    else divide(ear, triangles);
    return;
  }
}

function isEar(ear: Corner): boolean {
  const { prev: a, next: c } = ear;
  if (turn(a, ear, c) <= 0) return false;
  const left = Math.min(a.x, ear.x, c.x);
  const right = Math.max(a.x, ear.x, c.x);
  const low = Math.min(a.y, ear.y, c.y);
  const high = Math.max(a.y, ear.y, c.y);
  // Only corners that point into the ring can be in the way.
  for (let p = c.next; p !== a; p = p.next)
    if (p.x >= left && p.x <= right && p.y >= low && p.y <= high && !same(a, p) && inside(p, a, ear, c) && turn(p.prev, p, p.next) <= 0) return false;
  return true;
}

/** Where the side before a line and the one after it cross each other, cuts off what lies beyond the crossing. */
function uncross(start: Corner, triangles: number[]): Corner {
  let p = start;
  do {
    const a = p.prev;
    const b = p.next.next;
    if (!same(a, b) && meet(a, p, p.next, b) && setsOffInside(a, b) && setsOffInside(b, a)) {
      triangles.push(a.i, p.i, b.i);
      p.remove();
      p.next.remove();
      p = start = b;
    }
    p = p.next;
  } while (p !== start);
  return tidy(p);
}

/** Cuts the ring in two along any line inside it, and goes on with both parts. */
function divide(start: Corner, triangles: number[]): void {
  let a = start;
  do {
    for (let b = a.next.next; b !== a.prev; b = b.next) {
      if (a.i === b.i || !isDiagonal(a, b)) continue;
      const c = join(a, b);
      cutEars(tidy(a, a.next), triangles, 0);
      cutEars(tidy(c, c.next), triangles, 0);
      return;
    }
    a = a.next;
  } while (a !== start);
}

function isDiagonal(a: Corner, b: Corner): boolean {
  if (a.next.i === b.i || a.prev.i === b.i) return false;
  let odd = false;
  const x = (a.x + b.x) / 2;
  const y = (a.y + b.y) / 2;
  let p = a;
  do {
    const { next } = p;
    if (p.i !== a.i && next.i !== a.i && p.i !== b.i && next.i !== b.i && meet(p, next, a, b)) return false;
    // Its middle is inside if a line from there to the right crosses the ring an odd number of times.
    if (p.y > y !== next.y > y && x < ((next.x - p.x) * (y - p.y)) / (next.y - p.y) + p.x) odd = !odd;
    p = next;
  } while (p !== a);
  if (odd && setsOffInside(a, b) && setsOffInside(b, a) && (turn(a.prev, a, b.prev) !== 0 || turn(a, b.prev, b) !== 0)) return true;
  // Two parts that touch at one point.
  return same(a, b) && turn(a.prev, a, a.next) < 0 && turn(b.prev, b, b.next) < 0;
}

import { ZeroCurvatureEnding, type InterpolationEndingModes } from "../constants.ts";
import { goalsOf, type Goal } from "./group.ts";
import type { Turnable } from "./property.ts";
import { keyAfter, sample, type Moment, type Run } from "./run.ts";
import type { Score } from "./score.ts";
import { Switch } from "./switch.ts";
import { multiply, share, slerp } from "./turns.ts";

// Scratch space for one rig after the other: what an action says, then for every property what has come together so far and how much of
// it, and the same for what is added on top.
let now = new Float64Array(256);
let mixed = new Float64Array(256);
let weights = new Float64Array(256);
let added = new Float64Array(256);
let extra = new Float64Array(256);
const turn = new Float64Array(4);

function makeRoom(length: number): void {
  if (length <= now.length) return;
  now = new Float64Array(length * 2);
  mixed = new Float64Array(length * 2);
  weights = new Float64Array(length * 2);
  added = new Float64Array(length * 2);
  extra = new Float64Array(length * 2);
}

/** A property that actions move. */
interface Binding {
  readonly property: Goal;
  readonly turns: boolean;
  readonly size: number;
  /** Its number in the lists of the rig, or -1 as long as it has none. */
  slot: number;
  /** How many tracks move it, whether they are playing or not. */
  tracks: number;
}

/** What one action does in a rig. */
export class Part implements Moment {
  /** Which moment of the clip is to be seen, how much of it, and whether it is added on top. The mixer says so for every picture. */
  moment = 0;
  weight = 0;
  additive = false;
  /** How smooth curves begin and end. */
  atStart: InterpolationEndingModes = ZeroCurvatureEnding;
  atEnd: InterpolationEndingModes = ZeroCurvatureEnding;

  /** Which property each line of the score moves. The slots are those of one arrangement of the rig. */
  bindings: Binding[] = [];
  switches: Switch[] = [];
  slots: number[] = [];
  arrangement = -1;
  /** Which key came next in each list of times. */
  readonly places: number[];
  /** What was to be seen last. */
  lastMoment = -1;
  lastWeight = -1;
  lastAdditive = false;

  constructor(readonly score: Score) {
    this.places = score.clocks.map(() => 0);
  }
}

/** Works out what a part says, all of it or only what moves, and leaves it in `now`. */
function listen(part: Part, all: boolean): void {
  const { score, moment, places } = part;
  const { moving } = score;
  let clock = -1;
  let next = 0;
  for (let i = 0; i < moving.length; i++) {
    const run = moving[i]!;
    if (run.clock !== clock) {
      clock = run.clock;
      next = places[clock] = keyAfter(run.times, moment, places[clock]!);
    }
    sample(run, part, next, now);
  }
  if (all) now.set(score.constant, score.movingLength);
}

/**
 * All that a mixer moves below one root: which properties, what they were before, and what was written to them last. The numbers of
 * all properties lie one after the other in two long lists, because a crowd does not fit into the fast memory of a processor, and
 * going from object to object there takes longer than the sums.
 */
export class Rig {
  /** How many parts are playing. */
  playing = 0;
  private readonly bindings = new Map<string, Binding>();
  private readonly switches = new Map<string, Switch>();

  /** By slot: where the numbers of a property begin, how many there are, whether they are a turn, how many parts play them, and where they go. */
  private starts: number[] = [];
  private sizes: number[] = [];
  private turns: boolean[] = [];
  private users: number[] = [];
  private goals: (Goal | Turnable)[] = [];
  /** By slot as well: whether it has to be worked out. As long as only time passes, that is so for a few that have been picked. */
  private due: boolean[] = [];
  private picked = false;
  private length = 0;
  private before = new Float64Array(0);
  private last = new Float64Array(0);
  /** Goes up whenever the slots are given out anew. */
  private arrangement = 0;
  private stale = false;

  /** The parts of this picture and those of the last, in the order in which they are blended. */
  private parts: Part[] = [];
  private count = 0;
  private lastParts: Part[] = [];
  private lastCount = 0;

  constructor(private readonly root: object) {}

  /** Finds what a part moves. */
  add(part: Part): void {
    const { lines, switching } = part.score;
    const find = goalsOf(this.root);
    part.bindings = lines.map(({ name, path, turns, size, key }) => {
      let binding = this.bindings.get(key);
      if (!binding) {
        this.bindings.set(key, (binding = { property: find(path, name), turns, size, slot: -1, tracks: 0 }));
        this.stale = true;
      }
      binding.tracks++;
      return binding;
    });
    part.switches = switching.map(({ track: { name }, path }) => {
      let known = this.switches.get(name);
      if (!known) this.switches.set(name, (known = new Switch(find(path, name))));
      known.tracks++;
      return known;
    });
    part.arrangement = -1;
  }
  /** Forgets what nobody else moves. The part must not be playing. */
  remove(part: Part): void {
    const { lines, switching } = part.score;
    part.bindings.forEach((binding, i) => --binding.tracks === 0 && this.bindings.delete(lines[i]!.key));
    part.switches.forEach((known, i) => --known.tracks === 0 && this.switches.delete(switching[i]!.track.name));
    this.stale = true;
  }

  /** How many properties it knows, and how many of them are moved right now. */
  _counts(): [total: number, inUse: number] {
    const { bindings, switches, users } = this;
    const inUse = [...bindings.values()].filter(({ slot }) => users[slot]).length + [...switches.values()].filter((known) => known.users).length;
    return [bindings.size + switches.size, inUse];
  }

  /** Gives every property its place in the lists. What is remembered of those that had one goes along. */
  private arrange(): void {
    const { starts, users, before, last } = this;
    const all = [...this.bindings.values()];
    this.sizes = all.map(({ size }) => size);
    this.turns = all.map(({ turns }) => turns);
    this.goals = all.map(({ turns, property }) => (turns ? property.asTurn() : property));
    this.users = all.map(({ slot }) => (slot < 0 ? 0 : users[slot]!));
    this.due = all.map(() => true);
    this.picked = false;
    this.length = 0;
    this.starts = this.sizes.map((size) => (this.length += size) - size);
    this.before = new Float64Array(this.length);
    this.last = new Float64Array(this.length);
    all.forEach((binding, slot) => {
      const from = starts[binding.slot];
      if (from !== undefined) {
        this.before.set(before.subarray(from, from + binding.size), this.starts[slot]);
        this.last.set(last.subarray(from, from + binding.size), this.starts[slot]);
      }
      binding.slot = slot;
    });
    makeRoom(this.length);
    this.arrangement++;
    this.stale = false;
  }

  /** The slots of a part, which may have changed since it was last asked. */
  private slotsOf(part: Part): number[] {
    if (this.stale) this.arrange();
    if (part.arrangement !== this.arrangement) {
      part.slots = part.bindings.map(({ slot }) => slot);
      part.arrangement = this.arrangement;
      makeRoom(part.score.length);
    }
    return part.slots;
  }

  /** A part begins to play. What its properties are now is remembered, and comes back when nobody plays them any more. */
  start(part: Part): void {
    this.slotsOf(part);
    for (const { property, slot, size } of part.bindings) {
      if (this.users[slot]!++ > 0) continue;
      const at = this.starts[slot]!;
      property.read(this.before, at, size);
      this.last.set(this.before.subarray(at, at + size), at);
    }
    for (const known of part.switches) known.start();
    this.playing++;
    this.lastCount = -1;
  }
  stop(part: Part): void {
    this.slotsOf(part);
    for (const { property, slot, size } of part.bindings) {
      if (--this.users[slot]! > 0) continue;
      property.write(this.before, this.starts[slot]!, size);
      property.rest?.();
    }
    for (const known of part.switches) known.stop();
    this.playing--;
    this.parts = [];
    this.lastParts = [];
    this.lastCount = -1;
  }

  /** A part has something to say in this picture. */
  hear(part: Part): void {
    this.parts[this.count++] = part;
  }

  /** Works out what all of them together make of it, and writes down what is not the same as in the last picture. */
  blend(): void {
    const { parts, count, lastParts } = this;
    let same = count === this.lastCount;
    let moved = false;
    for (let i = 0; i < count; i++) {
      const part = parts[i]!;
      const { moment, weight, additive } = part;
      if (same) same = part === lastParts[i] && weight === part.lastWeight && additive === part.lastAdditive;
      if (moment !== part.lastMoment) moved = true;
      part.lastMoment = moment;
      part.lastWeight = weight;
      part.lastAdditive = additive;
    }
    this.parts = lastParts;
    this.lastParts = parts;
    this.lastCount = count;
    this.count = 0;
    if (same && !moved) return;
    const first = parts[0];
    // One alone, as before: only what moves in it can be different.
    if (same && count === 1 && first!.weight >= 1 && !first!.additive && first!.score.plain) this.follow(first!);
    else this.mix(parts, count, !same);
  }

  private follow(part: Part): void {
    listen(part, false);
    const { slots, switches, score } = part;
    for (let i = 0; i < score.moving.length; i++) {
      const { first, values, size, at } = score.moving[i]!;
      for (let k = 0; k < values.length; k++) this.put(slots[first + k]!, now, at + k * size);
    }
    for (let i = 0; i < switches.length; i++) {
      switches[i]!.take(this.wordOf(part, i), 1, false);
      switches[i]!.settle();
    }
  }

  private wordOf({ score, moment, places }: Part, i: number): unknown {
    const { track, clock } = score.switching[i]!;
    const next = (places[clock] = keyAfter(track.times, moment, places[clock]!));
    return track.values[Math.max(next - 1, 0)];
  }

  /** If only time has passed, a property can only be different if one of its tracks does not always say the same. */
  private pick(parts: Part[], count: number): void {
    const { due } = this;
    due.fill(false);
    for (let p = 0; p < count; p++) {
      const slots = this.slotsOf(parts[p]!);
      for (const { first, values } of parts[p]!.score.moving) for (let i = 0; i < values.length; i++) due[slots[first + i]!] = true;
    }
  }

  /** With `all`, something else has changed since the last picture than the time. */
  private mix(parts: Part[], count: number, all: boolean): void {
    if (this.stale) this.arrange();
    if (this.picked === all) {
      this.picked = !all;
      if (all) this.due.fill(true);
      else this.pick(parts, count);
    }
    const { starts, sizes, turns, users, due, before } = this;
    weights.fill(0, 0, this.length);
    extra.fill(0, 0, this.length);
    for (let p = 0; p < count; p++) {
      const part = parts[p]!;
      const { score, switches } = part;
      this.slotsOf(part);
      listen(part, true);
      for (let i = 0; i < score.moving.length; i++) this.gather(score.moving[i]!, part);
      for (let i = 0; i < score.still.length; i++) this.gather(score.still[i]!, part);
      for (let i = 0; i < switches.length; i++) switches[i]!.take(this.wordOf(part, i), part.weight, part.additive);
    }
    for (let slot = 0; slot < starts.length; slot++) {
      if (!due[slot] || !users[slot]) continue;
      const at = starts[slot]!;
      const size = sizes[slot]!;
      const weight = weights[at]!;
      // What is missing of the weight has what was there before anybody played.
      if (weight === 0) for (let k = at; k < at + size; k++) mixed[k] = before[k]!;
      else if (weight < 1) {
        share[0] = 1 - weight;
        blendIn(turns[slot]!, size, at, before, at);
      }
      if (extra[at]! > 0) {
        if (turns[slot]) multiply(mixed, at, added, at, mixed, at);
        else for (let k = at; k < at + size; k++) mixed[k]! += added[k]!;
      }
      this.put(slot, mixed, at);
    }
    for (const known of this.switches.values()) known.settle();
  }

  /** Lets what the tracks of a run say flow into their properties. */
  private gather({ first, values, size, turns, at: start }: Run, { slots, weight, additive }: Part): void {
    const { starts, due } = this;
    for (let i = 0, from = start; i < values.length; i++, from += size) {
      const slot = slots[first + i]!;
      if (!due[slot]) continue;
      const at = starts[slot]!;
      if (additive) {
        if (extra[at] === 0) {
          for (let k = at; k < at + size; k++) added[k] = 0;
          if (turns) added[at + 3] = 1;
        }
        extra[at]! += weight;
        if (turns) {
          multiply(added, at, now, from, turn, 0);
          share[0] = weight;
          slerp(added, at, turn, 0, added, at);
        } else for (let k = 0; k < size; k++) added[at + k]! += now[from + k]! * weight;
      } else {
        const all = weights[at]! + weight;
        share[0] = weight / all;
        if (weights[at] === 0) for (let k = 0; k < size; k++) mixed[at + k] = now[from + k]!;
        else blendIn(turns, size, at, now, from);
        weights[at] = all;
      }
    }
  }

  /** Writes a property, unless it is the same as what was written last. */
  private put(slot: number, from: Float64Array, at: number): void {
    const { last } = this;
    const to = this.starts[slot]!;
    const goal = this.goals[slot]!;
    if (this.turns[slot]) {
      const x = from[at]!;
      const y = from[at + 1]!;
      const z = from[at + 2]!;
      const w = from[at + 3]!;
      if (x === last[to] && y === last[to + 1] && z === last[to + 2] && w === last[to + 3]) return;
      last[to] = x;
      last[to + 1] = y;
      last[to + 2] = z;
      last[to + 3] = w;
      (goal as Turnable).set(x, y, z, w);
      return;
    }
    const size = this.sizes[slot]!;
    let same = true;
    for (let k = 0; k < size; k++) {
      if (last[to + k] === from[at + k]) continue;
      last[to + k] = from[at + k]!;
      same = false;
    }
    if (!same) (goal as Goal).write(last, to, size);
  }
}

/** Mixes something into what has come together so far, as much of it as `share` says. Where both are the same, nothing changes. */
function blendIn(turns: boolean, size: number, at: number, other: Float64Array, from: number): void {
  if (turns) slerp(mixed, at, other, from, mixed, at);
  else for (let k = 0; k < size; k++) mixed[at + k]! += (other[from + k]! - mixed[at + k]!) * share[0]!;
}

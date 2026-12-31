import { clamp, damp } from "./ease.ts";
import type { Memory } from "./memory.ts";
import type { Timeline } from "./timeline.ts";

/** For so many seconds the last word, and a late line, cannot be wiped out by a press that comes too soon. */
const LAST = 3;
const LATE = 1.5;

/**
 * Keeps the story clock. It runs to the next beat and waits there for as long as anybody likes.
 * Stepping back runs the clock backwards, so effects un-happen. The last beat is the first one again:
 * when it is reached the clock folds over, and the story can be walked through once more. A story that
 * does not come back to its first picture is played with `loop` false, and stays at its last beat.
 */
export class Director {
  /** Story time, and seconds that never stop. */
  T = 0;
  life = 0;
  rate = 0;
  /** The beat the clock is heading for, or waiting at. */
  target = 0;
  /** The clock does not pass this point, and no key moves it: the first beat waits here until everything else is ready. */
  hold = Infinity;
  /** Whether a beat can be shown. When the picture has to be built again its scenes come back one by one, the nearest first. */
  can: (beat: number) => boolean = () => true;
  /** A press for a beat that could not be shown yet. One is kept, and carried out as soon as it can. */
  private kept = false;
  /** 0…1: how black the picture is during a jump. */
  fade = 0;
  rounds = 0;
  /** Where the story last came to rest, and for how many seconds it has waited there. */
  stood = { beat: 0, secs: 0 };
  private jump: { to: number; half: boolean } | null = null;
  /** Where the last jump began. The first step back after it returns there. */
  private home: number | null = null;
  /** Late lines that have been seen by somebody. Each holds the story up only once. */
  private told = new Set<number>();
  onCue: (play: { play: string; gain?: number; rate?: number; pan?: number }) => void = () => {};
  /** The story has come to the place where this beat's bed takes over (`bedAt`). */
  onBed: (beat: number) => void = () => {};
  onArrive: (beat: number) => void = () => {};
  onLeave: (from: number, to: number) => void = () => {};
  onJump: () => void = () => {};

  constructor(
    private timeline: Timeline,
    private memory: Memory,
    private loop = true,
  ) {}

  get last() {
    return this.timeline.beats.length - 1;
  }
  /** The last beat the story can stand at: the one before the first comes round again. */
  get end() {
    return this.loop ? this.last - 1 : this.last;
  }
  get waiting() {
    return !this.jump && this.T === this.timeline.stop[this.target];
  }
  private get loading() {
    return this.hold < Infinity;
  }

  /**
   * Pressing during a move finishes that move quickly and goes on. Pressing in the dark of a jump goes one further.
   * With `sure` it also goes past a late line that nobody has seen: for a hand that has chosen where it wants to be.
   */
  next(sure = false): void {
    if (this.loading) return;
    if (this.jump && !this.jump.half) {
      this.jump.to = Math.min(this.end, this.jump.to + 1);
      return;
    }
    const from = this.target;
    if (from >= this.last) return;
    if (!this.can(from + 1)) {
      this.kept = true;
      return;
    }
    const { late } = this.timeline.beats[from]!;
    if (this.waiting) {
      const { secs } = this.stood;
      // The last press of a story is easily doubled.
      if (!from && this.rounds && secs < LAST) return;
      // Nobody leaves without the late line. The press brings it, and the next one goes on.
      if (late && !sure && !this.told.has(from)) {
        if (secs < late.after) this.stood.secs = late.after - 1e-6;
        if (secs < late.after + LATE) return;
        // Only now. A beat that was passed in a hurry has told nobody anything.
        this.told.add(from);
      }
    }
    this.home = null;
    this.onLeave(from, from + 1);
    this.target++;
    this.hurry();
  }

  /** Something can be shown that could not be shown before. A press that was waiting for it is carried out. */
  opened(): void {
    if (!this.kept || !this.can(this.target + 1)) return;
    this.kept = false;
    this.next();
  }

  /** The first press during a move goes back to where the move began, and the first one after a jump to where the jump began. */
  prev(): void {
    if (this.loading) return;
    this.kept = false;
    if (this.jump && !this.jump.half) {
      this.jump.to = Math.max(0, this.jump.to - 1);
      return;
    }
    if (this.home !== null) {
      const { home } = this;
      this.home = null;
      return this.leap(home);
    }
    if (this.target <= 0) {
      if (this.rounds > 0) this.leap(this.end);
      return;
    }
    if (!this.can(this.target - 1)) return;
    if (this.timeline.beats[this.target]!.noRewind) return this.leap(this.target - 1);
    this.target--;
    this.hurry();
  }

  goto(i: number): void {
    if (this.loading) return;
    this.kept = false;
    const to = clamp(Math.round(i), 0, this.last);
    // Whoever starts from the top has not reached the end yet, and has told nobody anything.
    if (!to) {
      this.rounds = 0;
      this.told.clear();
    }
    if ((to === this.target && this.waiting) || !this.can(to)) return;
    if (!this.jump && to === this.target + 1) return this.next(true);
    this.home ??= this.target;
    this.leap(to);
  }

  /** Through the dark, straight to a beat. */
  private leap(to: number): void {
    if (this.can(to)) this.jump = { to, half: false };
  }

  /** Several moves at many times their speed are a flicker. A nervous hand is taken there through the dark instead. */
  private hurry(): void {
    const { stop, beats } = this.timeline;
    let ahead = 0;
    let behind = 0;
    for (let i = 0; i < stop.length; i++) {
      if (i <= this.target && stop[i]! > this.T) ahead++;
      if (i > this.target && stop[i - 1]! < this.T) behind += beats[i]!.noRewind ? 9 : 1;
    }
    if (ahead > 3 || behind > 2) this.leap(this.target);
  }

  /** Stand at an exact story time. For stills. */
  seek(T: number, life = T): void {
    this.T = clamp(T, 0, this.timeline.end);
    this.life = life;
    this.rate = 0;
    this.jump = null;
    this.fade = 0;
    let i = this.timeline.stop.findIndex((s) => s >= this.T - 1e-6);
    if (i < 0) i = this.last;
    this.target = i;
    this.stood = { beat: i, secs: Math.max(0, life - this.T) };
  }

  tick(dt: number): void {
    const { start, stop, beats } = this.timeline;
    this.life += dt;

    if (this.jump) {
      if (!this.jump.half) {
        this.fade = Math.min(1, this.fade + dt / 0.28);
        if (this.fade >= 1) {
          this.target = this.jump.to;
          this.T = stop[this.jump.to]!;
          this.rate = 0;
          this.jump.half = true;
          this.onJump();
          this.arrive();
        }
      } else {
        this.fade = Math.max(0, this.fade - dt / 0.45);
        if (this.fade <= 0) this.jump = null;
      }
      return;
    }

    const goal = Math.min(stop[this.target]!, this.hold);
    const left = goal - this.T;
    if (Math.abs(left) < 1e-6) {
      this.rate = 0;
      const before = this.stood.secs;
      this.stood.secs += dt;
      const { late } = beats[this.target]!;
      if (late?.play && before < late.after && this.stood.secs >= late.after) this.onCue({ play: late.play });
      return;
    }
    // One step ahead plays at its own pace. Further ahead, or backwards, hurries.
    const behind = this.target > 0 ? stop[this.target - 1]! : 0;
    let want = 1;
    if (left < 0) want = -Math.max(3.2, -left / 1.5);
    else if (this.T < behind - 1e-6) want = Math.max(4, (behind - this.T) / 0.5);
    // Ease out of a stop, and ease into one.
    this.rate = damp(this.rate, want, left < 0 ? 6 : 9, dt);
    const cap = 0.12 + Math.abs(left) * 4.5;
    const step = clamp(this.rate, -cap, cap) * dt;
    const before = this.T;
    if (Math.abs(step) >= Math.abs(left) && Math.sign(step) === Math.sign(left)) this.T = goal;
    else this.T += step;

    if (this.T > before) {
      for (let i = Math.max(0, this.target - 3); i <= this.target; i++) {
        if (this.rate < 2.5) for (const c of beats[i]!.cues ?? []) if (before < start[i]! + c.at && this.T >= start[i]! + c.at) this.onCue(c);
        const { bedAt } = beats[i]!;
        if (bedAt && before < start[i]! + bedAt && this.T >= start[i]! + bedAt) this.onBed(i);
        // Whoever walks past a beat sees it now, even if it has been seen before.
        if (before < stop[i]! && this.T >= stop[i]!) this.memory.seen[beats[i]!.id] = performance.now();
      }
    }
    if (this.T === stop[this.target]) this.arrive();
  }

  private arrive(): void {
    const id = this.timeline.beats[this.target]!.id;
    this.stood = { beat: this.target, secs: 0 };
    this.memory.seen[id] ??= performance.now();
    this.onArrive(this.target);
    if (this.loop && this.target === this.last) {
      // The end is the beginning: the same picture, so the clock can fold over unseen.
      this.rounds++;
      this.target = 0;
      this.T = this.timeline.stop[0]!;
      this.stood = { beat: 0, secs: 0 };
      this.memory.seen = { [this.timeline.beats[0]!.id]: performance.now() };
      this.told.clear();
      this.home = null;
      this.onArrive(0);
    }
  }
}

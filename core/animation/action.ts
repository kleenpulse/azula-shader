import {
  AdditiveAnimationBlendMode,
  LoopOnce,
  LoopPingPong,
  LoopRepeat,
  WrapAroundEnding,
  ZeroCurvatureEnding,
  ZeroSlopeEnding,
  type AnimationActionLoopStyles,
  type AnimationBlendMode,
} from "../constants.ts";
import type { AnimationClip } from "./clip.ts";
import type { AnimationMixer } from "./mixer.ts";
import type { Part, Rig } from "./rig.ts";

/** Goes from one number to another in a stretch of the mixer's time. */
class Ramp {
  running = false;
  private begin = 0;
  private end = 0;
  private from = 0;
  private to = 0;

  start(now: number, duration: number, from: number, to: number): void {
    this.begin = now;
    this.end = now + duration;
    this.from = from;
    this.to = to;
    this.running = true;
  }
  at(now: number): number {
    if (now < this.begin) return this.from;
    if (now >= this.end) return this.to;
    const t = (now - this.begin) / (this.end - this.begin);
    return this.from * (1 - t) + this.to * t;
  }
  isOver(now: number): boolean {
    return now > this.end;
  }
}

/** How a smooth curve begins or ends, if it does not go on there. */
const endingOf = (free: boolean, level: boolean) => (!free ? WrapAroundEnding : level ? ZeroSlopeEnding : ZeroCurvatureEnding);

/**
 * How a clip is played: when, how fast, how often and how much of it. `AnimationMixer.clipAction` makes one. All of its settings may
 * be changed while it plays, and most methods give the action back, so that one can follow the other.
 */
export class AnimationAction {
  /** Whether it takes the place of other movements or is added on top of them. */
  blendMode: AnimationBlendMode;
  loop: AnimationActionLoopStyles = LoopRepeat;
  /** How often it is played, if it is not played once. */
  repetitions = Infinity;
  /** Holds it where it is. */
  paused = false;
  /** Without it, it has no part in anything and its time stands still. */
  enabled = true;
  /** Whether it stays as it is when it is over. If not, it lets go. */
  clampWhenFinished = false;
  /** Whether smooth curves begin and end level. If not, they come in and go out straight. */
  zeroSlopeAtStart = true;
  zeroSlopeAtEnd = true;
  /** How much of it is to be seen. What is missing up to 1 has what was there before, and with more the actions share it. */
  weight = 1;
  /** How fast it is played. Below 0 it runs backwards. */
  timeScale = 1;
  /** Where in the clip it is, in seconds. */
  time = 0;

  /** For the mixer: what it does in its rig, and which one it is among those that play. */
  _part: Part | null = null;
  _rig: Rig | null = null;
  _place = -1;

  private startTime: number | null = null;
  /** How often it has begun again. -1 as long as it has not begun at all. */
  private rounds = -1;
  private effectiveWeight = 1;
  private effectiveTimeScale = 1;
  private readonly fade = new Ramp();
  private readonly tempo = new Ramp();
  /** What `timeScale` goes back to after a cross-fade that has changed the tempo. */
  private usualTimeScale: number | null = null;

  constructor(
    private readonly mixer: AnimationMixer,
    private readonly clip: AnimationClip,
    private readonly root: object | null = null,
    blendMode: AnimationBlendMode = clip.blendMode,
  ) {
    this.blendMode = blendMode;
  }

  play(): this {
    this.mixer._start(this);
    return this;
  }
  /** What it moved goes back to where it was before, unless another action moves it as well. */
  stop(): this {
    this.mixer._stop(this);
    return this.reset();
  }
  /** Back to the beginning, without stopping it. */
  reset(): this {
    this.paused = false;
    this.enabled = true;
    this._rewind();
    this.startTime = null;
    return this.stopFading().stopWarping();
  }
  _rewind(): void {
    this.time = 0;
    this.rounds = -1;
  }

  /** Whether its time goes on at this moment. */
  isRunning(): boolean {
    return this.enabled && !this.paused && this.timeScale !== 0 && this.startTime === null && this.isScheduled();
  }
  /** Whether it has been told to play, even if it waits for its time to come. */
  isScheduled(): boolean {
    return this._place >= 0;
  }

  /** Lets it wait until the mixer has got to a time. Follow it up with `play`. */
  startAt(time: number): this {
    this.startTime = time;
    return this;
  }
  setLoop(mode: AnimationActionLoopStyles, repetitions = Infinity): this {
    this.loop = mode;
    this.repetitions = repetitions;
    return this;
  }

  /** Sets the weight and ends a fade. */
  setEffectiveWeight(weight: number): this {
    this.weight = weight;
    this.effectiveWeight = this.enabled ? weight : 0;
    return this.stopFading();
  }
  /** The weight with all that a fade does to it, as it was in the last update. */
  getEffectiveWeight(): number {
    return this.effectiveWeight;
  }
  fadeIn(duration: number): this {
    this.fade.start(this.mixer.time, duration, 0, 1);
    return this;
  }
  fadeOut(duration: number): this {
    this.fade.start(this.mixer.time, duration, 1, 0);
    return this;
  }
  stopFading(): this {
    this.fade.running = false;
    return this;
  }
  /** Takes over from another one. With `warp`, both keep step with each other while they change places. */
  crossFadeFrom(other: AnimationAction, duration: number, warp = false): this {
    other.fadeOut(duration);
    this.fadeIn(duration);
    if (warp) {
      other.usualTimeScale = other.timeScale;
      this.usualTimeScale = this.timeScale;
      other.warp(1, other.clip.duration / this.clip.duration, duration);
      this.warp(this.clip.duration / other.clip.duration, 1, duration);
    }
    return this;
  }
  crossFadeTo(other: AnimationAction, duration: number, warp = false): AnimationAction {
    return other.crossFadeFrom(this, duration, warp);
  }

  /** Sets the tempo and ends a change of it. */
  setEffectiveTimeScale(timeScale: number): this {
    this.timeScale = timeScale;
    this.effectiveTimeScale = this.paused ? 0 : timeScale;
    return this.stopWarping();
  }
  getEffectiveTimeScale(): number {
    return this.effectiveTimeScale;
  }
  /** Plays it so fast that one round takes so many seconds. */
  setDuration(duration: number): this {
    this.timeScale = this.clip.duration / duration;
    return this.stopWarping();
  }
  /** Goes on where another one is, and as fast. */
  syncWith(other: AnimationAction): this {
    this.time = other.time;
    this.timeScale = other.timeScale;
    return this.stopWarping();
  }
  /** Lets it run down. */
  halt(duration: number): this {
    return this.warp(this.effectiveTimeScale, 0, duration);
  }
  /** Changes the tempo little by little. */
  warp(startTimeScale: number, endTimeScale: number, duration: number): this {
    this.tempo.start(this.mixer.time, duration, startTimeScale / this.timeScale, endTimeScale / this.timeScale);
    return this;
  }
  stopWarping(): this {
    this.tempo.running = false;
    this.usualTimeScale = null;
    return this;
  }

  getMixer(): AnimationMixer {
    return this.mixer;
  }
  getClip(): AnimationClip {
    return this.clip;
  }
  /** The object in which it looks for what it moves. */
  getRoot(): object {
    return this.root ?? this.mixer.getRoot();
  }

  /** The time of the mixer has gone on. */
  _update(): void {
    if (!this.enabled) {
      this.effectiveWeight = 0;
      return;
    }
    const { time: now, _step } = this.mixer;
    let seconds = _step;
    if (this.startTime !== null) {
      const direction = Math.sign(_step);
      const late = (now - this.startTime) * direction;
      if (late < 0 || direction === 0) seconds = 0;
      else {
        this.startTime = null;
        seconds = direction * late;
      }
    }
    const moment = this.move(seconds * this.tempoAt(now));
    const weight = this.weightAt(now);
    if (weight <= 0) return;
    const part = this._part!;
    part.moment = moment;
    part.weight = weight;
    part.additive = this.blendMode === AdditiveAnimationBlendMode;
    this._rig!.hear(part);
  }

  private tempoAt(now: number): number {
    const { tempo } = this;
    let scale = this.paused ? 0 : this.timeScale;
    if (tempo.running && !this.paused) {
      scale *= tempo.at(now);
      if (tempo.isOver(now)) {
        if (scale === 0) this.paused = true;
        else this.timeScale = scale = this.usualTimeScale ?? scale;
        this.stopWarping();
      }
    }
    return (this.effectiveTimeScale = scale);
  }

  private weightAt(now: number): number {
    const { fade } = this;
    let weight = this.enabled ? this.weight : 0;
    if (fade.running && this.enabled) {
      const share = fade.at(now);
      weight *= share;
      if (fade.isOver(now)) {
        this.stopFading();
        if (share === 0) this.enabled = false;
      }
    }
    return (this.effectiveWeight = weight);
  }

  /** Goes on by so many seconds of the clip. Says which moment of it is to be seen, which on the way back is not the time. */
  private move(seconds: number): number {
    const { duration } = this.clip;
    const pingPong = this.loop === LoopPingPong;
    if (seconds !== 0) {
      const time = this.time + seconds;
      const forwards = seconds > 0;
      const first = this.rounds === -1;
      if (this.loop === LoopOnce) {
        if (first) {
          this.rounds = 0;
          this.setEndings(true, true, false);
        }
        this.time = time;
        if (time >= duration) this.finish(duration, 1);
        else if (time < 0) this.finish(0, -1);
      } else if (duration === 0) this.time = 0;
      else {
        if (first) {
          const last = this.repetitions === 0;
          this.setEndings(forwards || last, !forwards || last, pingPong);
          // Backwards, it goes through the beginning first, and that counts as a round.
          if (forwards) this.rounds = 0;
        }
        this.time = time;
        if (time >= duration || time < 0) this.turnOver(Math.floor(time / duration), forwards, pingPong);
      }
    }
    // Before it has begun, nobody knows which way it will go. Backwards, it comes from a way back.
    const back = pingPong && (this.rounds & 1) === 1 && (seconds !== 0 || this.rounds > 0);
    return back ? duration - this.time : this.time;
  }

  /** It has got to the end, or, running backwards, to the beginning. `delta` says how many rounds further that is. */
  private turnOver(delta: number, forwards: boolean, pingPong: boolean): void {
    const { duration } = this.clip;
    const rounds = this.rounds + Math.abs(delta);
    const left = this.repetitions - rounds;
    if (left <= 0) {
      this.finish(forwards ? duration : 0, forwards ? 1 : -1);
      return;
    }
    this.setEndings(left === 1 && !forwards, left === 1 && forwards, pingPong);
    this.rounds = rounds;
    this.time -= duration * delta;
    this.mixer._looped(this, delta);
  }

  private finish(time: number, direction: number): void {
    this.time = time;
    if (this.clampWhenFinished) this.paused = true;
    else this.enabled = false;
    this.mixer._finished(this, direction);
  }

  /** In the middle of many rounds, smooth curves go on where they begin. */
  private setEndings(atStart: boolean, atEnd: boolean, pingPong: boolean): void {
    const part = this._part!;
    // To and fro, both ends are turning points.
    part.atStart = endingOf(pingPong || atStart, pingPong || this.zeroSlopeAtStart);
    part.atEnd = endingOf(pingPong || atEnd, pingPong || this.zeroSlopeAtEnd);
  }
}

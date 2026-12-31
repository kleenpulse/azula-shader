import type { AnimationBlendMode } from "../constants.ts";
import { EventDispatcher } from "../events.ts";
import { AnimationAction } from "./action.ts";
import { AnimationClip } from "./clip.ts";
import { Part, Rig } from "./rig.ts";
import { forgetScore, scoreOf } from "./score.ts";

/** What a mixer tells: that an action has begun another round, or that it is over. */
export interface AnimationMixerEvents {
  /** `loopDelta` is how many rounds it has gone on by, and negative when it runs backwards. */
  loop: { action: AnimationAction; loopDelta: number };
  /** `direction` is 1 at the end, and -1 when it ran backwards to the beginning. */
  finished: { action: AnimationAction; direction: number };
}

/**
 * Plays clips on one object and all that is in it, several at once if need be. Call `update` with the seconds that have passed
 * before every picture.
 */
export class AnimationMixer extends EventDispatcher<AnimationMixerEvents> {
  /** How many seconds it has played. */
  time = 0;
  timeScale = 1;
  /** How far the last update has gone, for the actions. */
  _step = 0;
  private readonly rigs = new Map<object, Rig>();
  /** All actions there are, and those that are playing. */
  private readonly actions: AnimationAction[] = [];
  private readonly playing: AnimationAction[] = [];
  private readonly busy: Rig[] = [];
  /** What has happened in an update. It is told at the end, so that a listener may start and stop whatever it likes. */
  private news: { type: string; action: AnimationAction; loopDelta?: number; direction?: number }[] = [];

  constructor(private readonly root: object) {
    super();
  }

  getRoot(): object {
    return this.root;
  }

  /** How many actions and properties it knows, and how many of them are in use at the moment when somebody asks. */
  get stats(): Record<"actions" | "bindings" | "controlInterpolants", { readonly total: number; readonly inUse: number }> {
    const { actions, playing, rigs } = this;
    const count = (which: 0 | 1): number => [...rigs.values()].reduce((sum, rig) => sum + rig._counts()[which], 0);
    return {
      actions: { get total() { return actions.length; }, get inUse() { return playing.length; } }, // prettier-ignore
      bindings: { get total() { return count(0); }, get inUse() { return count(1); } }, // prettier-ignore
      // Whatever fades in or slows down does so by itself here.
      controlInterpolants: { total: 0, inUse: 0 },
    };
  }

  /** The action that plays a clip, or the clip of that name in the `animations` of the root. It is made if there is none yet. */
  clipAction(clip: AnimationClip, root?: object, blendMode?: AnimationBlendMode): AnimationAction;
  clipAction(clip: AnimationClip | string, root?: object, blendMode?: AnimationBlendMode): AnimationAction | null;
  clipAction(clip: AnimationClip | string, root?: object, blendMode?: AnimationBlendMode): AnimationAction | null {
    const found = this.clipOf(clip, root);
    if (!found) return null;
    const known = this.existingAction(found, root);
    if (known && known.blendMode === (blendMode ?? found.blendMode)) return known;
    const action = new AnimationAction(this, found, root, blendMode);
    this.learn(action);
    return action;
  }
  existingAction(clip: AnimationClip | string, root?: object): AnimationAction | null {
    const found = this.clipOf(clip, root);
    return this.actions.findLast((action) => action.getClip() === found && action.getRoot() === (root ?? this.root)) ?? null;
  }
  private clipOf(clip: AnimationClip | string, root: object = this.root): AnimationClip | null {
    return typeof clip === "string" ? AnimationClip.findByName(root, clip) : clip;
  }

  stopAllAction(): this {
    for (let i = this.playing.length - 1; i >= 0; i--) this.playing[i]!.stop();
    return this;
  }

  /** Goes on by so many seconds. */
  update(deltaTime: number): this {
    const { playing, busy } = this;
    this._step = deltaTime * this.timeScale;
    this.time += this._step;
    for (let i = 0; i < playing.length; i++) playing[i]!._update();
    for (let i = 0; i < busy.length; i++) busy[i]!.blend();
    if (this.news.length === 0) return this;
    const { news } = this;
    this.news = [];
    for (const event of news) this.dispatchEvent(event);
    return this;
  }
  /** Goes to a time, as if everything had begun at 0. */
  setTime(time: number): this {
    this.time = 0;
    for (const action of this.actions) action._rewind();
    return this.update(time);
  }

  /** Forgets a clip and all that plays it. Do so after writing other numbers into the lists of its tracks, too. */
  uncacheClip(clip: AnimationClip): void {
    for (const action of this.actions.filter((action) => action.getClip() === clip)) this.forget(action);
    forgetScore(clip);
  }
  /** Forgets all that plays on an object. */
  uncacheRoot(root: object): void {
    for (const action of this.actions.filter((action) => action.getRoot() === root)) this.forget(action);
    this.rigs.delete(root);
  }
  uncacheAction(clip: AnimationClip | string, root?: object): void {
    const action = this.existingAction(clip, root);
    if (action) this.forget(action);
  }

  private learn(action: AnimationAction): void {
    const root = action.getRoot();
    let rig = this.rigs.get(root);
    if (!rig) this.rigs.set(root, (rig = new Rig(root)));
    action._rig = rig;
    action._part = new Part(scoreOf(action.getClip()));
    rig.add(action._part);
    this.actions.push(action);
  }
  private forget(action: AnimationAction): void {
    this._stop(action);
    action._rig!.remove(action._part!);
    this.actions.splice(this.actions.indexOf(action), 1);
    action._part = null;
  }

  /** For the actions. */
  _start(action: AnimationAction): void {
    if (action._place >= 0) return;
    // Somebody has gone on using an action that was forgotten, or its clip has other tracks by now.
    if (action._part && action._part.score !== scoreOf(action.getClip())) this.forget(action);
    if (!action._part) this.learn(action);
    const rig = action._rig!;
    if (!rig.playing) this.busy.push(rig);
    rig.start(action._part!);
    action._place = this.playing.push(action) - 1;
  }
  _stop(action: AnimationAction): void {
    const { playing, busy } = this;
    const { _place: place, _rig: rig, _part: part } = action;
    if (place < 0) return;
    rig!.stop(part!);
    if (!rig!.playing) busy.splice(busy.indexOf(rig!), 1);
    // The last one takes its place.
    const last = playing.pop()!;
    if (last !== action) {
      playing[place] = last;
      last._place = place;
    }
    action._place = -1;
  }
  _looped(action: AnimationAction, loopDelta: number): void {
    if (this._isHeard("loop")) this.news.push({ type: "loop", action, loopDelta });
  }
  _finished(action: AnimationAction, direction: number): void {
    if (this._isHeard("finished")) this.news.push({ type: "finished", action, direction });
  }
}

import { InterpolateBezier, InterpolateCubicSpline, ZeroCurvatureEnding } from "../constants.ts";
import type { AnimationClip } from "./clip.ts";
import { parseTrackName, type TrackPath } from "./property.ts";
import { keyAfter, sample, type Moment, type Run } from "./run.ts";
import type { KeyframeTrack } from "./track.ts";

/** What is known of a track with numbers, whoever plays it. */
export interface Line {
  name: string;
  path: TrackPath;
  turns: boolean;
  /** How many numbers its property has. */
  size: number;
  /** The same for all tracks that can share what is remembered about a property. */
  key: string;
}

/** A track with something that has nothing in between, such as words. */
export interface Switching {
  track: KeyframeTrack<unknown[]>;
  path: TrackPath;
  clock: number;
}

const momentAt = (moment: number): Moment => ({ moment, atStart: ZeroCurvatureEnding, atEnd: ZeroCurvatureEnding });
const isSwitching = ({ ValueTypeName: kind }: KeyframeTrack) => kind === "bool" || kind === "string";
const sizeOf = (track: KeyframeTrack) => track.getValueSize() / (track.getInterpolation() === InterpolateCubicSpline ? 3 : 1);

/** Whether a track says the same at all times. */
function isStill(track: KeyframeTrack<Float32Array>, size: number): boolean {
  const { values } = track;
  // Between two values that are the same its handles may still lead it away.
  if (track.getInterpolation() === InterpolateBezier) return false;
  if (track.getInterpolation() !== InterpolateCubicSpline) return values.every((value, i) => i < size || value === values[i - size]);
  // Of three values that belong together, the first and the last say how steep it is.
  return values.every((value, i) => value === (Math.floor(i / size) % 3 === 1 ? values[size + (i % size)] : 0));
}

/**
 * A clip, sorted for playing. All who play the clip share it. Tracks that have their keys at the same times lie together, so that the
 * place between the keys is looked for once and not once for each. Tracks that always say the same are set apart: in most files that
 * is everything but the turns of the bones, and only when something else begins to play do they have to be looked at.
 */
export class Score {
  /** All tracks with numbers in them, first those that move. The runs hold them in the same order. */
  readonly lines: Line[] = [];
  readonly moving: Run[] = [];
  readonly still: Run[] = [];
  /** How many numbers they say at every moment, how many of those move, and what the others always are. */
  readonly length: number;
  readonly movingLength: number;
  readonly constant: Float64Array;
  readonly switching: Switching[];
  /** All the different lists of times. */
  readonly clocks: Float32Array[] = [];
  /** Whether no property is moved by two tracks at once. */
  readonly plain: boolean;
  private readonly known: { track: KeyframeTrack; name: string; times: Float32Array; values: unknown; settings: unknown; mode: number }[];

  constructor({ tracks }: AnimationClip) {
    this.known = tracks.map((track) => {
      const { name, times, values, settings } = track;
      return { track, name, times, values, settings, mode: track.getInterpolation() };
    });
    this.plain = new Set(tracks.map(({ name }) => name)).size === tracks.length;
    this.switching = tracks.filter(isSwitching).map((track) => ({ track, path: parseTrackName(track.name), clock: this.clockOf(track.times) }));

    const sorted = tracks
      .filter((track) => !isSwitching(track))
      .map((track) => {
        const size = sizeOf(track);
        const still = isStill(track, size);
        const turns = track.ValueTypeName === "quaternion";
        // What stands still needs no clock.
        return { track, size, still, turns, clock: still ? -1 : this.clockOf(track.times), mode: track.getInterpolation() };
      })
      .sort((a, b) => +a.still - +b.still || a.clock - b.clock || +b.turns - +a.turns || a.size - b.size || a.mode - b.mode);

    let at = 0;
    let run: Run | undefined;
    for (const { track, size, still, turns, clock, mode } of sorted) {
      const runs = still ? this.still : this.moving;
      if (!run || run.clock !== clock || run.turns !== turns || run.size !== size || run.mode !== mode) {
        run = { times: track.times, clock, mode, turns, size, values: [], handles: [], first: this.lines.length, at };
        runs.push(run);
      }
      run.values.push(track.values);
      run.handles.push(track.settings);
      this.lines.push({ name: track.name, path: parseTrackName(track.name), turns, size, key: `${track.name} ${turns ? "turn" : size}` });
      at += size;
    }
    this.length = at;
    this.movingLength = this.still[0]?.at ?? at;
    const all = new Float64Array(at);
    for (const still of this.still) sample(still, momentAt(0), 0, all);
    this.constant = all.subarray(this.movingLength);
  }

  private clockOf(times: Float32Array): number {
    const { clocks } = this;
    const same = clocks.findIndex((clock) => clock === times || (clock.length === times.length && clock.every((time, i) => time === times[i])));
    return same >= 0 ? same : clocks.push(times) - 1;
  }

  /** Whether the tracks of a clip still have the same lists. A number that somebody has written into one of them goes unnoticed. */
  matches({ tracks }: AnimationClip): boolean {
    return (
      tracks.length === this.known.length &&
      this.known.every(({ track, name, times, values, settings, mode }, i) => {
        const now = tracks[i]!;
        const isSame = now === track && now.name === name && now.times === times && now.values === values;
        return isSame && now.settings === settings && now.getInterpolation() === mode;
      })
    );
  }
}

const scores = new WeakMap<AnimationClip, Score>();

export function scoreOf(clip: AnimationClip): Score {
  let score = scores.get(clip);
  if (!score?.matches(clip)) scores.set(clip, (score = new Score(clip)));
  return score;
}
export const forgetScore = (clip: AnimationClip): boolean => scores.delete(clip);

/** What a single track with numbers says at a moment. */
export function valueAt(track: KeyframeTrack<Float32Array>, time: number): Float64Array {
  const { times, values, settings } = track;
  const size = sizeOf(track);
  const out = new Float64Array(size);
  const turns = track.ValueTypeName === "quaternion";
  const run: Run = { times, clock: 0, mode: track.getInterpolation(), turns, size, values: [values], handles: [settings], first: 0, at: 0 };
  sample(run, momentAt(time), keyAfter(times, time, 0), out);
  return out;
}

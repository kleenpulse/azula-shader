import { AdditiveAnimationBlendMode, InterpolateCubicSpline } from "../constants.ts";
import type { AnimationClip } from "./clip.ts";
import { valueAt } from "./score.ts";
import type { KeyframeTrack } from "./track.ts";
import { multiply } from "./turns.ts";

const hasNumbers = ({ ValueTypeName: kind }: KeyframeTrack) => kind !== "bool" && kind !== "string";

/**
 * Leaves in a clip only what it adds to one of its moments, or to one of another clip, so that it can be played on top of something
 * else. The moment is counted in frames.
 */
function makeClipAdditive(clip: AnimationClip, referenceFrame = 0, referenceClip = clip, fps = 30): AnimationClip {
  const time = referenceFrame / (fps > 0 ? fps : 30);
  for (const reference of referenceClip.tracks.filter(hasNumbers)) {
    const track = clip.tracks.find(({ name, ValueTypeName }) => name === reference.name && ValueTypeName === reference.ValueTypeName);
    if (!track) continue;
    const base = valueAt(reference, time);
    const from: Float32Array = track.values;
    const size = base.length;
    const spline = track.getInterpolation() === InterpolateCubicSpline;
    const turns = track.ValueTypeName === "quaternion";
    if (turns) {
      // The way back to the reference. It is one unit long, or it would stretch things.
      const back = 1 / (Math.hypot(...base) || 1);
      base.forEach((value, i) => (base[i] = value * (i === 3 ? back : -back)));
    }
    const less = (list: Float32Array): Float32Array => {
      const values = list.slice();
      if (turns) for (let i = 0; i < values.length; i += 4) multiply(base, 0, list, i, values, i);
      else for (let i = 0; i < values.length; i++) if (!spline || Math.floor(i / size) % 3 === 1) values[i]! -= base[i % size]!;
      return values;
    };
    track.values = less(from);
    // Every second number of a handle is a value.
    track._bend((handles) => {
      const values = less(handles.filter((_, i) => i % 2 === 1));
      return handles.map((n, i) => (i % 2 === 1 ? values[(i - 1) / 2]! : n));
    });
  }
  clip.blendMode = AdditiveAnimationBlendMode;
  return clip;
}

/** A clip of its own from the frames `startFrame` up to `endFrame` of another one, which are moved to its beginning. */
function subclip(source: AnimationClip, name: string, startFrame: number, endFrame: number, fps = 30): AnimationClip {
  const clip = source.clone();
  clip.name = name;
  clip.tracks = clip.tracks.filter((track) => {
    const size = track.getValueSize();
    const kept = (_: unknown, i: number) => {
      const frame = track.times[i]! * fps;
      return frame >= startFrame && frame < endFrame;
    };
    const { times } = track;
    const values = (track.values as Float32Array).filter((_, i) => kept(_, Math.floor(i / size)));
    const left = times.filter(kept);
    if (!left.length) return false;
    track.times = left;
    track.values = values;
    track._bend((handles) => handles.filter((_, i) => kept(_, Math.floor(i / size / 2))));
    return true;
  });
  const start = Math.min(...clip.tracks.map(({ times }) => times[0]!));
  for (const track of clip.tracks) track.shift(-start);
  return clip.resetDuration();
}

/** Makes new clips from others. */
export const AnimationUtils = { makeClipAdditive, subclip };

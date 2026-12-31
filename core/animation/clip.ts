import { NormalAnimationBlendMode, type AnimationBlendMode, type InterpolationModes } from "../constants.ts";
import { generateUUID } from "../math/mathutils.ts";
import { NAME } from "../name.ts";
import {
  BooleanKeyframeTrack,
  ColorKeyframeTrack,
  KeyframeTrack,
  NumberKeyframeTrack,
  QuaternionKeyframeTrack,
  StringKeyframeTrack,
  VectorKeyframeTrack,
  type KeyframeTrackJSON,
} from "./track.ts";

/** Where clips may be looked for: a list of them, or something that has one. */
interface Shelf {
  animations?: AnimationClip[];
  geometry?: { animations?: AnimationClip[] };
}

/** A clip as it is written into a file. */
export interface AnimationClipJSON {
  name: string;
  duration: number;
  tracks: (KeyframeTrackJSON | KeyListJSON)[];
  uuid?: string;
  blendMode?: AnimationBlendMode;
  /** JSON inside of JSON. */
  userData?: string;
  /** If it is there, the times are counted in frames. */
  fps?: number;
}
/** Another way to write a track: key by key. A value is a number, a list of them, or something that has `toArray`. */
export interface KeyListJSON extends Omit<KeyframeTrackJSON, "times" | "values"> {
  times?: undefined;
  keys: { time: number; value?: unknown }[];
}

/** A movement that can be played: a walk, a wave, a door that opens. An `AnimationMixer` plays it. */
export class AnimationClip {
  name: string;
  tracks: KeyframeTrack[];
  /** In seconds. After that it is over, or begins again. */
  duration: number;
  /** What its actions begin with: whether they take the place of others or are added on top. */
  blendMode: AnimationBlendMode;
  userData: Record<string, unknown> = {};
  private ownUuid?: string;

  /** With a negative duration, it lasts until the last key of all tracks. */
  constructor(name = "", duration = -1, tracks: KeyframeTrack[] = [], blendMode: AnimationBlendMode = NormalAnimationBlendMode) {
    this.name = name;
    this.tracks = tracks;
    this.duration = duration;
    this.blendMode = blendMode;
    if (duration < 0) this.resetDuration();
  }

  /** A name that nothing else has, made when it is asked for the first time. */
  get uuid(): string {
    return (this.ownUuid ??= generateUUID());
  }
  set uuid(uuid: string) {
    this.ownUuid = uuid;
  }

  /** Makes a clip from what `toJSON` has written. */
  static parse(json: AnimationClipJSON): AnimationClip {
    const frame = 1 / (json.fps || 1);
    const tracks = json.tracks.map((track) => trackFrom(track).scale(frame));
    const clip = new this(json.name, json.duration, tracks, json.blendMode);
    clip.ownUuid = json.uuid;
    clip.userData = JSON.parse(json.userData || "{}");
    return clip;
  }
  static toJSON({ name, duration, tracks, uuid, blendMode, userData }: AnimationClip): AnimationClipJSON {
    return { name, duration, tracks: tracks.map((track) => KeyframeTrack.toJSON(track)), uuid, blendMode, userData: JSON.stringify(userData) };
  }
  toJSON(): AnimationClipJSON {
    return AnimationClip.toJSON(this);
  }

  /**
   * Goes from one shape of a mesh to the next, one for each frame. After the last it goes back to the first, unless `noLoop` is true. The
   * names are those in `morphTargetDictionary`.
   */
  static CreateFromMorphTargetSequence(name: string, morphTargetSequence: readonly { name: string }[], fps: number, noLoop = false): AnimationClip {
    const count = morphTargetSequence.length;
    const tracks = morphTargetSequence.map((shape, i) => {
      // A shape is there only in its own frame, and not at all in the ones beside it.
      const keys = [
        { time: (i + count - 1) % count, value: 0 },
        { time: i, value: 1 },
        { time: (i + 1) % count, value: 0 },
      ].sort((a, b) => a.time - b.time);
      if (!noLoop && keys[0]!.time === 0) keys.push({ time: count, value: keys[0]!.value });
      const track = new NumberKeyframeTrack(
        `.morphTargetInfluences[${shape.name}]`,
        keys.map(({ time }) => time),
        keys.map(({ value }) => value),
      );
      return track.scale(1 / fps);
    });
    return new this(name, -1, tracks);
  }
  /** Makes one clip of all shapes whose names differ only in the number at the end: walk_001, walk_002, and another one of run_001. */
  static CreateClipsFromMorphTargetSequences(morphTargets: readonly { name: string }[], fps: number, noLoop = false): AnimationClip[] {
    const sequences = new Map<string, { name: string }[]>();
    for (const shape of morphTargets) {
      const name = /^([\w-]*?)\d+$/.exec(shape.name)?.[1];
      if (name === undefined) continue;
      if (!sequences.get(name)?.push(shape)) sequences.set(name, [shape]);
    }
    return Array.from(sequences, ([name, shapes]) => this.CreateFromMorphTargetSequence(name, shapes, fps, noLoop));
  }

  /** Looks through a list, or through the `animations` of an object. */
  static findByName(from: AnimationClip[] | object, name: string): AnimationClip | null {
    const shelf = from as Shelf;
    const clips = Array.isArray(from) ? (from as AnimationClip[]) : (shelf.geometry?.animations ?? shelf.animations ?? []);
    return clips.find((clip) => clip.name === name) ?? null;
  }

  resetDuration(): this {
    this.duration = this.tracks.reduce((most, { times }) => Math.max(most, times[times.length - 1]!), 0);
    return this;
  }

  /** Leaves out all keys that are never reached. */
  trim(): this {
    for (const track of this.tracks) track.trim(0, this.duration);
    return this;
  }

  /** Whether all of its tracks can be played. If not, the console says why. */
  validate(): boolean {
    return this.tracks.filter((track) => !track.validate()).length === 0;
  }
  /** Leaves out all keys that say nothing new. */
  optimize(): this {
    for (const track of this.tracks) track.optimize();
    return this;
  }

  clone(): this {
    const Kind = this.constructor as new (name: string, duration: number, tracks: KeyframeTrack[], blendMode: AnimationBlendMode) => this;
    const copy = new Kind(
      this.name,
      this.duration,
      this.tracks.map((track) => track.clone()),
      this.blendMode,
    );
    copy.userData = JSON.parse(JSON.stringify(this.userData));
    return copy;
  }
}

/** The kinds of tracks by the names that files have for them. */
const KINDS: Record<string, new (name: string, times: number[], values: never[], interpolation?: InterpolationModes) => KeyframeTrack> = {
  scalar: NumberKeyframeTrack,
  double: NumberKeyframeTrack,
  float: NumberKeyframeTrack,
  number: NumberKeyframeTrack,
  integer: NumberKeyframeTrack,
  vector: VectorKeyframeTrack,
  vector2: VectorKeyframeTrack,
  vector3: VectorKeyframeTrack,
  vector4: VectorKeyframeTrack,
  color: ColorKeyframeTrack,
  quaternion: QuaternionKeyframeTrack,
  bool: BooleanKeyframeTrack,
  boolean: BooleanKeyframeTrack,
  string: StringKeyframeTrack,
};

function trackFrom(json: KeyframeTrackJSON | KeyListJSON): KeyframeTrack {
  const Kind = Object.hasOwn(KINDS, String(json.type).toLowerCase()) && KINDS[json.type.toLowerCase()];
  if (!Kind) throw new Error(`${NAME}: the track "${json.name}" is of a kind that nobody knows: ${json.type}.`);
  const keys = json.times ? [] : json.keys.filter(({ value }) => value !== undefined);
  const times = json.times ?? keys.map(({ time }) => time);
  const values = json.times ? json.values : keys.flatMap(({ value }) => (value as { toArray?(): number[] }).toArray?.() ?? value);
  const track = new Kind(json.name, times, values as never[], json.interpolation);
  const { inTangents, outTangents } = json.settings ?? {};
  if (inTangents && outTangents) track.settings = { inTangents: Float32Array.from(inTangents), outTangents: Float32Array.from(outTangents) };
  return track;
}

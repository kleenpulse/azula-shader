import { AnimationClip } from "../animation/clip.ts";
import { NumberKeyframeTrack, QuaternionKeyframeTrack, VectorKeyframeTrack, type KeyframeTrack } from "../animation/track.ts";
import { InterpolateCubicSpline, InterpolateDiscrete, InterpolateLinear, type InterpolationModes } from "../constants.ts";
import { BufferAttribute } from "../geometry/attribute.ts";
import { Matrix4 } from "../math/matrix4.ts";
import type { Bone } from "../objects/bone.ts";
import type { Object3D } from "../objects/object3d.ts";
import { Skeleton } from "../objects/skeleton.ts";
import { once, type Attribute, type Data } from "./gltfdata.ts";
import { note, pick, type Json } from "./gltfjson.ts";

type Kind = new (name: string, times: Float32Array, values: Float32Array, interpolation?: InterpolationModes) => KeyframeTrack;

/** What a file calls the property that a curve moves, and what that is here. */
const PROPERTIES: Record<string, [name: string, Track: Kind]> = {
  translation: ["position", VectorKeyframeTrack],
  rotation: ["quaternion", QuaternionKeyframeTrack],
  scale: ["scale", VectorKeyframeTrack],
  weights: ["morphTargetInfluences", NumberKeyframeTrack],
};
const MODES: Record<string, InterpolationModes> = { STEP: InterpolateDiscrete, LINEAR: InterpolateLinear, CUBICSPLINE: InterpolateCubicSpline };

/** All that has to be fetched before anything can move. */
export interface Moves {
  /** For each skin, the way back from where each of its bones was when the skin was laid around them. */
  inverses: Matrix4[][];
  /** For each animation, its curves. */
  curves: { times: Float32Array; values: Float32Array; mode?: InterpolationModes }[][];
}

export async function readMoves({ skins = [], animations = [] }: Json, data: Data): Promise<Moves> {
  // Curves with the same times get the very same list.
  const numbers = once(async (index: number) => plain(await data.accessor(index)));
  const [inverses, curves] = await Promise.all([
    Promise.all(
      skins.map(async ({ joints, inverseBindMatrices: index }) => {
        const all = index === undefined ? null : await numbers(index);
        return joints.map((_, i) => (all ? new Matrix4().fromArray(all, i * 16) : new Matrix4()));
      }),
    ),
    Promise.all(
      animations.map(({ samplers }) =>
        Promise.all(
          samplers.map(async ({ input, output, interpolation = "LINEAR" }) => {
            const [times, values] = await Promise.all([numbers(input), numbers(output)]);
            return { times, values, mode: MODES[interpolation] };
          }),
        ),
      ),
    ),
  ]);
  return { inverses, curves };
}

/** The numbers of an accessor, one after the other. */
function plain(from: Attribute): Float32Array {
  if (from instanceof BufferAttribute && from.array instanceof Float32Array) return from.array;
  const { count, itemSize } = from;
  return Float32Array.from({ length: count * itemSize }, (_, i) => from.getComponent(Math.floor(i / itemSize), i % itemSize));
}

/** Makes the skeletons. Meshes with the same skin share one. */
export const createSkeletons = ({ skins }: Json, { inverses }: Moves, objects: Map<number, Object3D>): ((skin: number) => Skeleton) =>
  once(
    (skin) =>
      new Skeleton(
        pick(skins, skin, "skin").joints.map((i) => objects.get(i) as Bone),
        inverses[skin],
      ),
  );

/**
 * Makes the clips. They know what they move by its name, so that they can move a copy of the model just as well. `shaped` says which
 * meshes in a node have other shapes.
 */
export function createClips(
  { animations = [] }: Json,
  { curves }: Moves,
  objects: Map<number, Object3D>,
  shaped: (node: number) => Object3D[],
): AnimationClip[] {
  return animations.map((def, i) => {
    const tracks = def.channels.flatMap(({ sampler, target: { node, path } }) => {
      const property = PROPERTIES[path];
      // Without a node, it belongs to an extension.
      if (node === undefined || !property) return [];
      const [name, Track] = property;
      const { times, values, mode } = pick(curves[i], sampler, "sampler");
      return (path === "weights" ? shaped(node) : [objects.get(node)!]).map((object) => new Track(`${object.name}.${name}`, times, values, mode));
    });
    const clip = new AnimationClip(def.name || `animation_${i}`, -1, tracks);
    note(clip, def);
    return clip;
  });
}

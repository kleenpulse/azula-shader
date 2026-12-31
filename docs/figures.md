# Figures

Skins that hang on bones, clips that move them, and shapes that grow into other shapes. The names are those of three.js.

## A figure from a file

```ts
import { AnimationMixer, GLTFLoader, Timer } from "azula.shader";

const { scene: figure, animations } = await new GLTFLoader().loadAsync("figure.glb");
scene.add(figure);

const mixer = new AnimationMixer(figure);
mixer.clipAction(animations[0]!).play();

const timer = new Timer();
timer.connect(document); // stands still while nobody sees the page
renderer.setAnimationLoop((now) => {
  timer.update(now);
  mixer.update(timer.getDelta());
  renderer.render(scene, camera);
});
```

## Many of them

`cloneSkinned` copies a model together with its bones. (After `clone` alone, the copy would still hang on the bones of the first one.) Figures of the same shape are drawn with one call, each in a pose of its own. Nothing has to be prepared for that.

```ts
import { AnimationMixer, cloneSkinned } from "azula.shader";

const mixers = Array.from({ length: 200 }, (_, i) => {
  const one = cloneSkinned(figure);
  one.position.set(i % 20, 0, -Math.floor(i / 20));
  scene.add(one);
  const mixer = new AnimationMixer(one);
  mixer.clipAction(walk).play().time = i * 0.13;
  return mixer;
});
```

If many things are to do the same at the same time, put them into an `AnimationObjectGroup` and give that to a single mixer.

A figure is left out of the picture when its **bones** are out of sight. It does not disappear because it has walked away from where it once stood, and `frustumCulled = false` is not needed.

## Clips

`GLTFLoader` reads them from a file. You can also write one down:

```ts
import { AnimationClip, AnimationMixer, InterpolateSmooth, VectorKeyframeTrack } from "azula.shader";

const up = new VectorKeyframeTrack(".position", [0, 0.5, 1], [0, 0, 0, 0, 1, 0, 0, 0, 0], InterpolateSmooth);
new AnimationMixer(ball).clipAction(new AnimationClip("hop", -1, [up])).play();
```

There are tracks for numbers, vectors, turns, colours, words, and yes or no: `NumberKeyframeTrack`, `VectorKeyframeTrack`, `QuaternionKeyframeTrack`, `ColorKeyframeTrack`, `StringKeyframeTrack`, `BooleanKeyframeTrack`. Between two keys they jump, go straight, go smoothly, or follow handles: `InterpolateDiscrete`, `InterpolateLinear`, `InterpolateSmooth`, `InterpolateBezier`.

| On an action                                       |                                                                                                                |
| -------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| `play()`, `stop()`, `reset()`, `paused`, `time`    | begin, end, go back to the start, hold, be somewhere else                                                      |
| `setLoop(LoopOnce)`, `clampWhenFinished`           | how often it is played (`LoopRepeat`, `LoopPingPong` as well), and whether it stays at its end                 |
| `fadeIn(s)`, `fadeOut(s)`, `crossFadeTo(other, s)` | one movement goes over into another. With `true` as a third value both keep step                               |
| `weight`, `timeScale`, `setDuration(s)`            | how much of it is to be seen, and how fast it goes                                                             |
| `blendMode`                                        | `AdditiveAnimationBlendMode` lays it on top of others. `AnimationUtils.makeClipAdditive` makes a clip for that |

`mixer.clipAction("Walk")` finds a clip by its name if the root of the mixer has it in its `animations`. The mixer says `loop` and `finished`. `AnimationUtils.subclip` cuts a piece out of a clip.

## Shapes that grow into others

A geometry can hold other places for its points in `morphAttributes.position` (and `normal`). `mesh.morphTargetInfluences[i]` says how much of each is to be seen, and `mesh.morphTargetDictionary` knows them by name if they have any. Clips can move them: that is how faces speak in glTF files.

There may be any number of them, but at most 64 can be seen on one thing at the same time. Each mesh with such shapes takes a call of its own.

## How fast it is

1,000 walking figures of 60 bones each: `mixer.update` and `skeleton.update` in Node, without drawing, on an i7-9850H.

|                                         | Azula.shader | three.js r188 |
| --------------------------------------- | ------------ | ------------- |
| one clip each                           | 19 to 32 ms  | 61 to 85 ms   |
| two clips that go over into one another | 43 to 47 ms  | 98 to 132 ms  |
| all of them standing still              | 4 ms         | 51 ms         |
| garbage per walking figure and picture  | 65 bytes     | 8,199 bytes   |

What drawing them costs is in the row `dance` of [the race](speed.md#the-race).

## Is it right?

1,052 scenes with clips, skins and mixtures of clips were played on both engines and 484 million numbers compared. They are the same to 4e-15, once three faults of three.js are put right: clips that are added on top are up to 1.7e-6 off there, `ZeroSlopeEnding` is not level at the end, and fades and tempo are kept with only 32 bits.

## Different from three.js

- The last picture of a clip that goes back and forth shows the pose in which it stays.
- A clip that is 0 seconds long stays at 0. In three.js its time is not a number.
- `loop` and `finished` are told when all values of that update are written, so a listener may start and stop whatever it likes.
- Copies share a skeleton if the originals did.

## Not there

More than four bones for a point. Colours and tangents that change with a shape. Other shapes for single copies in an `InstancedMesh` (`setMorphAt`, `getMorphAt`). `mergeGeometries` leaves the other shapes out.

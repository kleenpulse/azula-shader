# Shows

A show is a story told by scenes, driven by a person. This page is for people who build one. For the renderer below it, see [core.md](core.md).

## The idea

There is a **story clock** `T`, in seconds. Going on runs it to the next beat, where it stops and waits. Going back runs it backwards. A scene is a function that puts everything where it belongs for a given `T`. It keeps nothing between frames, so any moment can be drawn at any time: forwards, backwards, by jumping, or as a still. Two more things are always moving: `life`, seconds that never stop (breathing, drifting, falling rain), and `pointer`, the hand of whoever is presenting.

## Starting one

This is a whole show: one scene, two beats, and a moon that grows full between them.

```ts
import {
  createShow,
  defaultLook,
  DirectionalLight,
  Mesh,
  MeshStandardMaterial,
  PerspectiveCamera,
  Scene,
  SphereGeometry,
  type SceneFactory,
} from "azula.shader";

const moon: SceneFactory = () => {
  const scene = new Scene();
  const camera = new PerspectiveCamera(35, 16 / 9, 0.1, 100);
  const sun = new DirectionalLight(0xffffff, 4);
  scene.add(sun, new Mesh(new SphereGeometry(1, 64, 48), new MeshStandardMaterial({ color: 0x9a958c })));
  return {
    scene,
    camera,
    look: defaultLook(),
    // Everything follows from the moment `f`, so any moment can be drawn at any time.
    update(f) {
      sun.position.set(Math.cos(f.p("full") * 3 + 1.5), 0.2, Math.sin(f.p("full") * 3 - 1.5)).multiplyScalar(5);
      camera.position.set(Math.sin(f.life * 0.1) * 0.3, 0, 6);
      camera.aspect = f.aspect;
      camera.updateProjectionMatrix();
      camera.lookAt(0, 0, 0);
    },
  };
};

createShow({
  scenes: { moon },
  beats: [
    { id: "new", scene: "moon", move: 0, text: "New moon,", place: "lower-left" },
    { id: "full", scene: "moon", move: 6, text: "full moon.", place: "lower-left" },
  ],
});
```

A longer one has its story and its scenes in files of their own:

```ts
import { createShow } from "azula.shader";
import { beats } from "./beats.ts";
import { street } from "./street.ts";

const show = createShow({ beats, scenes: { street }, at: location.hash.slice(1) });
```

| Option                             |                                                                                                             |
| ---------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| `beats`, `scenes`                  | the story, and the scenes by the names that the beats give them. Or `scene` for a single one that just runs |
| `into`                             | the element to fill. Left out, it fills the page                                                            |
| `at`                               | the beat to begin at                                                                                        |
| `loop`                             | the last beat is the first picture again, and the story goes round                                          |
| `assets`                           | folder of models, surfaces and skies (`assets/`)                                                            |
| `sound`                            | folder of the sounds, or `false`. Left out, it is `sound/` in `assets` if the beats name any                |
| `font`                             | typeface of the words, as CSS writes it                                                                     |
| `marks`                            | the two words of a mark (see below)                                                                         |
| `controls`                         | `false` if you handle keys and mouse yourself                                                               |
| `still`                            | draws only when it is told to, for tests and pictures                                                       |
| `onBeat(id)`, `onProblem(message)` | the story has come to a beat; something is wrong that only a person can mend                                |

`createShow` gives back `next()`, `back()`, `go(beat)`, `seek(T, life)`, `dispose()`, the promises `shown` and `ready`, and its parts: `root`, `canvas`, `stage`, `director`, `timeline`, `sound`, `type`, `governor`, `memory`, `pointer`. Ask for `canvas` and `stage` each time you need them: there are new ones when the graphics card has given up. It builds the scene that is on first and shows it, then the others behind it, the nearest first.

**Keys.** Left click, →, ↓, space, enter, page down and a clicker go on. ←, ↑, backspace and page up go back. Home and End jump to the ends. F fills the screen, and so does F5, because clickers send it. A right click touches the picture, and pulling with the left button reaches the scene as `pointer.dragX` and `dragY`.

## A beat

```ts
{ id: "rain", scene: "street", move: 5, text: "Then *rain* falls,", place: "lower-left" }
```

`move` is how many seconds the way to it takes; only the first beat can do without one. The last character of `text` is its punctuation, which arrives last. `\n` breaks the line and stars set italics. `place` is one of `left`, `right`, `centre` and their `upper-` and `lower-` forms. `ink: "dark"` is for bright pictures, `size` is in % of the picture height (7.6), `sub` is a small line below, and `textAt` is the share of the move after which the words begin to arrive (0.55).

| Also                                    |                                                                                                                                |
| --------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| `handover: { at, secs, how, centre }`   | how the scene before gives way: `cut`, `dissolve`, `iris-open`, `iris-close`, `luma`, `dark`, `white`. `centre` is for an iris |
| `labels: [{ on, text, after }]`         | names pinned to points of the scene. Also `side`, `reach` (how long the line to the words is), `sub` and `ink`                 |
| `tag: { on }`                           | a mark on a thing. It shows the first word of `marks` and turns into the second one when the story goes on                     |
| `late: { text, after, place, play }`    | a line that comes by itself after some seconds of waiting, with a sound if you like                                            |
| `bed`, `bedAt`                          | the sound that carries this beat, and after how many seconds of the move it takes over                                         |
| `cues: [{ at, play, gain, rate, pan }]` | single sounds on the way                                                                                                       |
| `noRewind`                              | stepping back out of it goes through the dark                                                                                  |
| `inWorld`                               | the words are part of the scene, so nothing is written over it                                                                 |
| `note`, `hand`                          | what to say here, and what the hand can do. They are for you: nothing shows them                                               |

`on` is the name of an entry in the scene's `anchors`.

A `tag` has a few more settings: `side`, `reach`, `ink` and `size` as above, `stay` for how many seconds the second word stands (1.2), `dusk` for how dark it is behind the word (0.35), `turns: false` if it is not to turn, and `back: true` if the story walks backwards there.

## A scene

```ts
import { aim, CameraTrack, defaultLook, PerspectiveCamera, Scene, Vector3, type SceneFactory } from "azula.shader";

export const street: SceneFactory = async ({ assets, renderer, timeline }) => {
  const scene = new Scene();
  const camera = new PerspectiveCamera(35, 16 / 9, 0.05, 200);
  const look = { ...defaultLook(), exposure: 1.1 };
  const track = new CameraTrack(timeline, [
    { beat: "rain", at: 0, pos: [0, 3, 0.01], look: [0, 0, 0], fov: 38 },
    { beat: "rain", at: 1, pos: [0.4, 0.2, 1.2], look: [0, 0.05, 0], fov: 30, aperture: 24, hold: true },
  ]);
  const anchors = { lamp: new Vector3() };
  return {
    scene,
    camera,
    look,
    anchors,
    update(f) {
      const shot = track.at(f.T);
      aim(camera, shot, f);
      look.focus = shot.focus;
      look.aperture = shot.aperture;
    },
    before(f, renderer) {}, // pictures that are needed first: mirrors, simulations
    touch(at, f) {
      return false;
    }, // a right click at −1…1; true if something happened
    resize(w, h) {},
    reset() {}, // the story jumped: drop what is live
  };
};
```

### Time

|                   |                                                                            |
| ----------------- | -------------------------------------------------------------------------- |
| `f.s("rain")`     | seconds since the move **into** `rain` began; negative before              |
| `f.p("rain")`     | 0…1 progress of that move; 1 from its arrival on                           |
| `f.since("rain")` | seconds since the story arrived there; negative before                     |
| `f.life`          | seconds that never stop. Use it for everything that breathes               |
| `f.dt`            | real seconds since the last frame, for live simulations only; 0 in a still |
| `f.rate`          | speed of the story clock: 0 waiting, 1 playing, below 0 going back         |

- Place things from `f.s`, `f.p` and `f.life`. No `Math.random()`, no `Date.now()`, no counters that add up over frames. For fixed randomness use `rng(seed)` while building.
- A wait can last minutes. At a stop the picture must keep living without running out: use movement that repeats or wanders for ever (`wander(f.life * 0.2, seed)`, `sin`, `mod`).
- While a stop waits, `f.s(<next beat>)` is exactly 0. Ask for `> 0` when you mean "the next move has begun".
- Keep nothing outside the factory. When the graphics card gives up, every scene is made a second time on a new one.

### Camera

`CameraTrack` takes keys pinned to shares of a beat's move, so changing how long a move takes never breaks the shot. Put a key with `hold: true` at `at: 1` of every beat. A key can also lean the horizon (`roll`, in degrees) and say what is in focus (`focus`; left out, it is what the camera looks at). `aim(camera, shot, f, { drift, lean, up })` points the camera, adds a hand-held drift and a lean toward the pointer, and widens the lens on narrow screens.

### Look

`look` is how the scene is photographed. Change it in `update` as the shot changes.

|                                                      |                                                                                                                    |
| ---------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| `exposure`, `contrast`, `saturation`, `lift`, `gain` | the film                                                                                                           |
| `bloom`, `threshold`, `halation`                     | light that spills over                                                                                             |
| `ao`, `aoRadius`                                     | contact shading: strength, and reach in world units (about a tenth of the subject)                                 |
| `focus`, `aperture`, `maxBlur`                       | distance in focus, blur (8 is gentle, 25 strong), and its limit in pixels                                          |
| `mist`, `mistHeight`                                 | how thick the air is (0 is clear, 0.05 a damp night, 0.3 smoke), and how high it lies above `y = 0` in world units |
| `shutter`                                            | motion blur from the camera, 0…1                                                                                   |
| `vignette`, `grain`, `fringe`, `fade`, `fadeTo`      | the rest                                                                                                           |

Everything is lit and mixed as plain amounts of light and then goes through one film curve. A diffuse white in full sun should land near 1.0…1.6 before the curve; lamps and glints can be 5…50 and will bloom.

Things that write no depth (flames, glass, sparks) count as part of whatever is behind them, also for the lens. Keep the aperture small where they matter, or have them write their depth.

### Mist

In mist one sees the light of a lamp on its way, and the shadows that things throw into it. It costs nothing while `look.mist` is 0. Three things about it:

- It is lit by point lamps, and by spot lamps that throw neither a shadow nor a picture. A sun, a `RectAreaLight`, and a spot lamp with a shadow or a picture do not show in it.
- It only adds light. What lies far behind it does not get paler: use a `Fog` in the scene for that.
- It drifts by itself, with `life`.

## A film out of a show

`film` plays a show from its first beat to its last and gives it back as an MP4. Every picture is drawn for its own moment, however long that takes. So none is missing, not even on a slow computer.

```ts
import { film } from "azula.shader";
import { beats } from "./beats.ts";
import { street } from "./street.ts";

const blob = await film({
  beats,
  scenes: { street },
  wait: (beat, last) => (last ? 5 : 2),
  onProgress: (share) => console.log(`${Math.round(share * 100)} %`),
});
const link = document.createElement("a");
link.href = URL.createObjectURL(blob);
link.download = "street.mp4";
link.click();
```

It takes what `createShow` takes, except `into`, `at`, `still`, `sound` and `controls`, and these:

| Option            |                                                                                                       |
| ----------------- | ----------------------------------------------------------------------------------------------------- |
| `width`, `height` | 1920 and 1080 if you say nothing. Both have to be even                                                |
| `fps`             | pictures per second (60)                                                                              |
| `wait`            | seconds for which the story stands at a beat: one number, or a function. 2.6, and 4.5 at the last one |
| `bitrate`         | bits per second. Left out, it suits the size: 15 million for 1080p with 60 pictures                   |
| `onProgress`      | hears how much is done, 0…1                                                                           |
| `signal`          | an `AbortSignal` that ends it early                                                                   |

The film comes out of the dark and goes back into it. The words are in it. **Sounds are not**, so add them in a video editor. The words are set in typefaces that are installed on the computer: a font that the page has loaded is not seen in the film.

It needs a browser with a `VideoEncoder` for H.264: Chrome, Edge and Safari have one. Elsewhere the promise fails and says so. The picture itself is drawn with at most 1080 lines, in a larger film too.

The example `lanterns` films itself: open `/lanterns/?film` on the dev server. If you draw your own pictures, `mp4(reel)` is the part that packs them, once a `VideoEncoder` has made them small.

## What there is to build with

|                                                                                                              |                                                                                                                                                 |
| ------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| `clamp lerp range remap smooth smoother in2 in3 out2 out3 inOut outBack spring bump plateau damp rng wander` | small pure functions for movement                                                                                                               |
| `assets.hdri(name)`                                                                                          | a sky from `hdri/<name>.hdr`: `env` lights things, `sky` is the picture                                                                         |
| `assets.surface(name, repeat)`, `texture(path, …)`, `model(name)`, `json(path)`, `bytes(path)`               | files from the assets folder                                                                                                                    |
| `assets.baked(name, make)`                                                                                   | numbers that take long to work out and are always the same (see below)                                                                          |
| `backdrop(fragment, uniforms)`                                                                               | a shader that fills the picture behind everything. It gets `vUv` and `vRay`                                                                     |
| `bake(renderer, w, h, fragment, uniforms, { mips, repeat, type })`                                           | draws a texture once                                                                                                                            |
| `defocus(renderer, sky, { angle, most, w })`                                                                 | turns every lamp of a sky into a round disc                                                                                                     |
| `NOISE`, `COMMON`, `EQUIRECT`, `FULLSCREEN`                                                                  | GLSL: `h11 h12 h13 h21 h22 h33 vnoise gnoise fbm worley`, `sat luma rot srgb remap01 PI TAU`, `equirect`, and the vertex shader of a `backdrop` |
| `createMirror({ height, size, normal, aspect })`                                                             | a true reflection for wet ground and still water                                                                                                |
| `createRipples()`, `RINGS`                                                                                   | water that answers the hand; rings from a drop as a pure function of its age                                                                    |
| `words(text, …)`, `ribbon(picture, size, path)`, `measure(text)`, `setTypeface(name)`, `typeface()`          | type drawn into a texture, and run along any curve; how wide it is; the typeface that all of it is set in                                       |
| `memory`, `ago(memory, beat)`                                                                                | what one scene leaves behind for a later one, and how long ago a beat really was                                                                |
| `snapshot(beat, height)`                                                                                     | a finished picture of any other scene, taken once while loading. Decode it with `srgb()`                                                        |
| `play(name)`, `go(beat)`                                                                                     | a sound now; a jump                                                                                                                             |

`createShow` is made of parts that also work alone:

|                                              |                                                                                                  |
| -------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| `createStage`, `createTimeline`, `Director`  | scenes and loading; the beats as story time; the clock and what a press does                     |
| `createPost`, `mixLook`                      | the film pipeline alone, for a renderer of your own; a look halfway between two others           |
| `createTypeLayer`, `TYPE_STYLE`, `STAY`      | the words over the picture, how they look, and how many seconds the second word of a mark stands |
| `running`, `proper`                          | a clause on one line, with its last sign by itself; a straight apostrophe made into a proper one |
| `createSound`, `silence`                     | the sounds, or a stand-in that makes none                                                        |
| `createGovernor`, `createCardClock`          | how large the picture is drawn, and how long the card needs for it                               |
| `startControls`, `createClick`, `newPointer` | keys, clicker and mouse; what is a click and what a pull                                         |
| `createAssets`, `again`, `pack`, `unpack`    | files from a folder, asked for again when they do not come through; lists of numbers as one file |
| `createMemory`, `forget`                     | what the show remembers, and a new audience                                                      |

### Numbers that take long

```ts
const { p, n } = await assets.baked("city/blocks#roofs", () => ({ p: new Float32Array(…), n: … }));
```

Name them after the module that makes them, with `#part` if it makes several. Open the page of an example with `?bake` on the dev server, and it works everything out and keeps it in `baked/` beside the page. From then on it is read from there, until the code behind it changes.

### Sound

The folder holds the files and a `list.json`:

```json
{
  "rain": { "file": "rain.ogg", "kind": "bed", "gain": 0.8, "overlap": 2 },
  "step": { "file": "step.ogg", "kind": "hit" }
}
```

A bed goes round for ever and crossfades into the next one. A hit is heard once. The one called `mark` is heard when a mark turns. Browsers stay silent until the first key or click.

## How large the picture is drawn

At most 1080 lines, and fewer when the graphics card cannot keep up: the governor goes down in steps to 48 % and up again when there is room. It goes down only when pictures come late and the clock of the card says that the card is the reason: a slow projector or a busy processor does not count, and neither does a card that only waits for the screen. When even the smallest size is too much, `show.governor.weak` says so. The words are drawn by the browser and are always sharp.

After the film curve the edges are smoothed once more, and grain is added last.

## Looks of the words

The page can overrule everything: no rule of the show has any weight. The colours are variables on `.azula`, and the typeface is the option `font`:

```css
.azula {
  --ink-light: #ffffff; /* the words on a dark picture */
  --accent: #2a6df4; /* the punctuation */
  --accent-lit: #6fa0ff; /* the same over a dark picture */
}
```

## Traps

| Symptom                        | Cause                                                               | Fix                                                                                             |
| ------------------------------ | ------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| The first load is very slow    | the Direct3D shader compiler unrolls loops                          | keep fragment loops short, use `textureLod` inside loops, bake what does not change             |
| Noise sparkles or crawls       | a hash made with `sin`                                              | use `NOISE`                                                                                     |
| Black or flashing pixels       | `pow()` or `sqrt()` of a number just below 0, or a division by zero | clamp first                                                                                     |
| Surfaces shimmer               | near plane too close, or two surfaces at the same height            | near ≥ distance of the subject / 200; `polygonOffset` for decals                                |
| Thin lines break into dots     | they are finer than a point of the picture                          | widen them to one point and make them as much fainter (`seam` in `examples/blue-fire/stuff.ts`) |
| A pop while waiting            | something wraps round in view                                       | wrap it out of the frame, or fade it at both ends                                               |
| The page freezes while loading | long sums on the processor                                          | `assets.baked`                                                                                  |

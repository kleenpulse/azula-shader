import type { PerspectiveCamera, Scene, Texture, Vector3, WebGLRenderer } from "../core/index.ts";
import type { Assets } from "./assets.ts";
import type { Memory } from "./memory.ts";
import type { Timeline } from "./timeline.ts";

/** How a scene is photographed. Scenes change these numbers every frame; the picture pipeline reads them. */
export interface Look {
  exposure: number;
  contrast: number;
  saturation: number;
  /** Added to the blacks, as an sRGB colour (0 = true black). */
  lift: [number, number, number];
  /** Multiplies the whites, as an sRGB colour. */
  gain: [number, number, number];
  /** How much of the wide glow is mixed in (0…0.4), and the brightness it starts from (0 = everything glows a little). */
  bloom: number;
  threshold: number;
  /** Red light that bleeds round highlights, as it does in film. */
  halation: number;
  vignette: number;
  grain: number;
  /** Colour fringe toward the corners. */
  fringe: number;
  /** Contact shading: strength 0…1 and reach in world units. */
  ao: number;
  aoRadius: number;
  /** Distance in focus (world units), blur strength in pixels at 1080p, and the largest blur allowed. */
  focus: number;
  aperture: number;
  maxBlur: number;
  /**
   * Mist in which one sees the light of every lamp on its way, with the shadows in it. How thick it is (0 = none, 0.05 = a damp night,
   * 0.3 = smoke), and how high it lies above y = 0, in world units.
   */
  mist: number;
  mistHeight: number;
  /** Camera motion blur, 0…1. */
  shutter: number;
  /** 0…1 toward `fadeTo`. */
  fade: number;
  fadeTo: [number, number, number];
}

export const defaultLook = (): Look => ({
  exposure: 1,
  contrast: 1.04,
  saturation: 1.06,
  lift: [0, 0, 0],
  gain: [1, 1, 1],
  bloom: 0.08,
  threshold: 0,
  halation: 0.15,
  vignette: 0.25,
  grain: 0.035,
  fringe: 0.0014,
  ao: 0.7,
  aoRadius: 0.5,
  focus: 10,
  aperture: 0,
  maxBlur: 18,
  mist: 0,
  mistHeight: 6,
  shutter: 0.6,
  fade: 0,
  fadeTo: [0.02, 0.016, 0.014],
});

/** Where the hand is, and what it is doing. Everything here is live, never part of the story clock. */
export interface Pointer {
  /** −1…1 across the picture, y up. */
  x: number;
  y: number;
  /** The same, eased, for leaning the camera. */
  sx: number;
  sy: number;
  /** Speed in picture-widths per second. */
  vx: number;
  vy: number;
  /** The left button is held and the mouse has moved: the hand pulls at something. A mere click never gets this far. */
  down: boolean;
  /** Movement since the last frame while it pulls. */
  dragX: number;
  dragY: number;
  /** 0 when the hand has been still for a while, 1 when it is moving: fade effects in and out with this. */
  presence: number;
}

/** One moment, as every scene sees it. */
export interface Frame {
  /** Story time in seconds. It stands still while a beat waits. */
  T: number;
  /** Seconds that never stop: for breathing, drifting, falling rain. */
  life: number;
  /** Real seconds since the last frame, for live simulations. 0 in a still. */
  dt: number;
  /** Speed of the story clock: 0 while waiting, 1 when playing, negative when stepping back. */
  rate: number;
  /** Story seconds since the move INTO this beat began (negative before it). */
  s(beat: string): number;
  /** 0…1 progress of the move into this beat. 1 from its arrival on. */
  p(beat: string): number;
  /** Story seconds since the story arrived at this beat (negative before). */
  since(beat: string): number;
  pointer: Pointer;
  w: number;
  h: number;
  aspect: number;
}

/** Where the hand touches the picture, −1…1, y up. */
export interface Touch {
  x: number;
  y: number;
}

/** What a scene factory returns: something to draw, a camera, and what happens to both as time goes by. */
export interface StageScene {
  scene: Scene;
  camera: PerspectiveCamera;
  look: Look;
  /** Place everything for this moment. A pure function of story time, plus `life` for breathing and `pointer` for the hand. */
  update(f: Frame): void;
  /** Off-screen passes that must be drawn first: reflections, simulations. */
  before?(f: Frame, renderer: WebGLRenderer): void;
  /** Named points in the world that labels hang on. Keep them up to date in `update`. */
  anchors?: Record<string, Vector3>;
  /** A right click in the picture. The left one goes on to the next beat. Return true if something happened. */
  touch?(at: Touch, f: Frame): boolean;
  resize?(w: number, h: number): void;
  /** Called when the story jumps: drop any live simulation state. */
  reset?(): void;
}

export interface SceneContext {
  renderer: WebGLRenderer;
  assets: Assets;
  timeline: Timeline;
  memory: Memory;
  /** Play a sound now (for touches). Story sounds are listed in the beats instead. */
  play(name: string, opts?: { gain?: number; rate?: number; pan?: number }): void;
  /** A picture of any scene at any beat, taken once while loading. It is a finished picture (sRGB): decode it with `srgb()`. */
  snapshot(beat: string, height?: number): Texture;
  /** Takes the story to a beat, as a jump. */
  go(beat: string): void;
}

export type SceneFactory = (ctx: SceneContext) => Promise<StageScene> | StageScene;

/** Where a clause sits on the picture. */
export type Place = "left" | "lower-left" | "upper-left" | "centre" | "lower-centre" | "upper-centre" | "right" | "lower-right" | "upper-right";

/** How one scene hands over to the next, inside a move. */
export interface Handover {
  /** When it starts, as a share of the move (0…1), and how many seconds it takes. */
  at: number;
  secs: number;
  how: "cut" | "dissolve" | "iris-open" | "iris-close" | "luma" | "dark" | "white";
  /** Centre of an iris, −1…1. */
  centre?: [number, number];
}

export interface Label {
  /** Name of an anchor in the scene. */
  on: string;
  text: string;
  /** Seconds after the move began at which it appears. */
  after: number;
  /** Which side of the point the words sit on. */
  side?: "left" | "right" | "above" | "below";
  /** Length of the line from the point to the words, in % of the picture height. */
  reach?: number;
  sub?: string;
  ink?: "light" | "dark";
}

/** One stop of the story, and the move that leads to it. */
export interface Beat {
  id: string;
  scene: string;
  /** Seconds of the move that arrives here. Only the first beat can do without one. */
  move: number;
  /** The clause on screen. The last character is the punctuation; `\n` breaks the line; *stars* set italics. Empty for a picture without words. */
  text: string;
  place: Place;
  /** The words are part of the scene itself, so the type layer leaves them alone. */
  inWorld?: boolean;
  ink?: "light" | "dark";
  /** Size of the clause in % of the picture height (default 7.6). */
  size?: number;
  /** When the words start to arrive, as a share of the move (default 0.55). */
  textAt?: number;
  /** Small line under the clause: a date, a place, a source. */
  sub?: string;
  /**
   * A mark on something in the picture. It shows the first of two words, which turns into the second when the story goes on
   * (`marks` in `createTypeLayer`). `on` is the anchor it hangs on, `size` is in % of the picture height, and `stay` is how many
   * seconds the second word stands (default 1.2).
   */
  tag?: {
    on: string;
    side?: "left" | "right" | "above" | "below";
    reach?: number;
    ink?: "light" | "dark";
    size?: number;
    stay?: number;
    /** How dark it is behind the word, 0…1 (default 0.35). On a smooth, bright ground one would see it as a stain. */
    dusk?: number;
    /** What comes next has nothing to do with it: the word goes with its clause, just as it came. */
    turns?: false;
    /** The story walks backwards here, and so does the mark: it comes as the second word and turns into the first. */
    back?: true;
  };
  labels?: Label[];
  /** A line in brackets that arrives by itself, `after` seconds of waiting, with a sound. For an answer that comes late. */
  late?: { text: string; after: number; place?: Place; play?: string };
  /** How the previous scene gives way to this one. Needed only when the scene changes. */
  handover?: Handover;
  /** This move is too long or too bright to be run backwards: stepping back out of it goes through the dark. */
  noRewind?: true;
  /** Sounds fired during the move, at seconds from its start. */
  cues?: { at: number; play: string; gain?: number; rate?: number; pan?: number }[];
  /** The sound bed that carries this beat. */
  bed?: string;
  /** Seconds into the move at which the bed takes over, where the last picture goes on for a while. Left out, it does so with the key. */
  bedAt?: number;
  /** What to say here, and what the hand can do. Nothing on screen shows them: they are there for notes of your own. */
  note?: string;
  hand?: string;
}

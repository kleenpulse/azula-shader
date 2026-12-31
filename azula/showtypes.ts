import type { Director } from "./director.ts";
import type { Governor } from "./governor.ts";
import type { Memory } from "./memory.ts";
import type { Sound } from "./sound.ts";
import type { Stage } from "./stage.ts";
import type { Timeline } from "./timeline.ts";
import type { TypeLayer } from "./type.ts";
import type { Beat, Pointer, SceneFactory } from "./types.ts";

export interface ShowOptions {
  /** The element it fills. Left out, it fills the page. */
  into?: HTMLElement;
  /** The story, beat by beat, and the scenes it is played in, by the names that the beats give them ... */
  beats?: Beat[];
  scenes?: Record<string, SceneFactory>;
  /** ... or just one scene that runs. */
  scene?: SceneFactory;
  /** The beat to begin at. An unknown one is the first, so the address of the page can be handed in as it is. */
  at?: string;
  /** The last beat is the first picture again, and the story goes round. Left out, it ends there. */
  loop?: boolean;
  /** Folder of models, surfaces and skies, `assets/` if nobody says otherwise. Baked numbers are always in `baked/` beside the page. */
  assets?: string;
  /** The two words of a mark: the one it shows, and the one it turns into. */
  marks?: [string, string];
  /** Typeface of the words, as CSS writes it. */
  font?: string;
  /**
   * Folder of the sounds with their `list.json`. Left out, it is `sound/` in `assets` if the beats name any; false is silence.
   * The one called `mark` is heard when a mark turns.
   */
  sound?: string | false;
  /** Keys, clicker and mouse: left click and the usual keys go on, right click touches. Default true. */
  controls?: boolean;
  /** Pictures of single moments instead of a running show, for tests and stills. */
  still?: boolean;
  /** The story has come to a beat, for the address of the page or a list of chapters. */
  onBeat?(id: string): void;
  /** Something is wrong that only a person can mend. It is on the console as well. */
  onProblem?(message: string): void;
}

export interface Show {
  /** What the show has put into the page. It holds the canvas and the words. */
  readonly root: HTMLElement;
  /** Ask for these two each time: there are new ones whenever the graphics card has given up. */
  readonly canvas: HTMLCanvasElement;
  readonly stage: Stage;
  readonly director: Director;
  readonly timeline: Timeline;
  readonly memory: Memory;
  readonly pointer: Pointer;
  readonly sound: Sound;
  readonly type: TypeLayer;
  readonly governor: Governor;
  /** Resolves when there is something to see, and when everything is ready. Both fail with what was told to `onProblem`. */
  readonly shown: Promise<void>;
  readonly ready: Promise<void>;
  /** For keys and clicks: a browser lets a page make sounds only after one of them. */
  next(): void;
  back(): void;
  /** Goes straight to a beat. Nothing happens as long as its scene is still being built. */
  go(beat: string): void;
  /** Draws one exact moment, at once. A running show goes on from there. */
  seek(T: number, life?: number): void;
  /** Ends it, and leaves nothing behind: no frame, no listener, no graphics context. */
  dispose(): void;
}

import type { Stage } from "./stage.ts";

/**
 * Keeps the movement smooth on slower machines by drawing the picture a little smaller inside. Only the work of the
 * graphics card counts: a projector that takes thirty pictures a second, or a processor that is busy, is no reason to
 * shrink anything. Words are never affected.
 *
 * The clock of the card is not enough either. The card may pause in the middle of a picture until the screen is ready for it, and that
 * time is counted too, so 5 ms of work can look like 17. Pictures that come in time are never made smaller, whatever the clock says.
 */
export interface Governor {
  /** Call it for every picture, from the very first one on, with the real time since the last one in seconds. */
  watch(dt: number, moving: boolean): void;
  /**
   * Takes over a stage when everything is loaded, or lets go of it while there is nothing to draw with. `most` is the
   * largest size it may use.
   */
  steer(stage: Pick<Stage, "cost" | "card" | "strain" | "setScale"> | null, most?: number): void;
  /** Mean time between pictures, in ms, over the last second. */
  readonly pace: number;
  /** Even the smallest picture is too much, for a weak card or for one that is busy with something else. Measured, not guessed from its name. */
  readonly weak: boolean;
}

const STEPS = [1, 0.88, 0.76, 0.66, 0.56, 0.48];
/** For so many seconds even the smallest picture has to be too much before anybody is told. */
const HOPELESS = 4.5;
/** Seconds of movement in which a larger size shows whether it was a good idea. */
const TRIAL = 12;

export function createGovernor(): Governor {
  let steps = STEPS;
  let weak = false;
  let stage: Parameters<Governor["steer"]>[0] = null;
  let step = 0;
  let pace = 16.7;
  /** The screen's own time from one picture to the next, in ms: the shortest that keeps coming back. */
  let screen = 34;
  let recent: number[] = [];
  let late = 0;
  let easy = 0;
  let rest = 2;
  /** Seconds of ease before a larger size is tried. They grow whenever such a try turns out to be too much. */
  let patience = 6;
  /** What is left of the trial of a larger size. */
  let trial = 0;
  /** Loading said that a larger size would do, and it did not. */
  let wrong = false;
  const room = () => Math.max(16.7, screen);
  /** The largest size at which the dearest beats would do. Whoever kept the card busy during loading may be gone by now. */
  const fits = (s: NonNullable<typeof stage>) => steps.findIndex((size) => size * size * s.cost * Math.min(1, s.strain ?? 1) <= 0.85 * room());
  const take = (to: number) => {
    step = to;
    late = easy = 0;
    rest = 1.5;
    stage?.setScale(steps[step]!);
  };
  return {
    get pace() {
      return pace;
    },
    get weak() {
      return weak;
    },
    steer(next, most = 1) {
      stage = next;
      if (!next) return;
      steps = STEPS.filter((s) => s <= most);
      const best = fits(next);
      weak = best < 0;
      trial = 0;
      wrong = false;
      take(weak ? steps.length - 1 : best);
    },
    watch(dt, moving) {
      // A page in the background is told nothing useful.
      if (dt <= 0 || dt > 0.25) return;
      const ms = dt * 1000;
      pace += (ms - pace) * Math.min(1, dt * 2);
      recent.push(ms);
      if (recent.length === 32) {
        screen = Math.min(screen, recent.sort((a, b) => a - b)[8]!);
        recent = [];
      }
      rest -= dt;
      if (!stage || rest > 0) return;
      const { card } = stage;
      const heavy = card === null ? ms > 1.4 * room() : card > 0.88 * room() && pace > 1.06 * room();
      const larger = step > 0 ? (steps[step - 1]! / steps[step]!) ** 2 : Infinity;
      const bigger = step > 0 ? steps[step - 1]! : 1;
      const known = !wrong && bigger * bigger * stage.cost < 0.72 * room();
      const light = card === null ? pace < 1.06 * room() : card * larger < 0.72 * room() || (known && pace < 1.06 * room());
      late = heavy ? Math.min(HOPELESS, late + dt) : Math.max(0, late - dt * 0.6);
      easy = light ? easy + dt : 0;
      if (moving && trial > 0) {
        trial -= dt;
        if (trial <= 0) weak = false;
      }
      if (late > 0.7 && step < steps.length - 1) {
        // What somebody else does on the card passes, and is no reason to be careful afterwards. A failed try is one.
        if (trial > 0) {
          patience = Math.min(120, patience * 3);
          wrong = true;
        }
        trial = 0;
        take(step + 1);
      } else if (late === HOPELESS) {
        weak = true;
        // Only while the picture stands still: a change of size can be seen.
      } else if (!moving && easy > patience && step > 0) {
        if (stage.strain === null) weak = false;
        trial = TRIAL;
        take(step - 1);
      } else if (weak && late < 0.7 && fits(stage) >= 0) weak = false;
    },
  };
}

/** So far may the mouse slip between press and release, in pixels, before it is a pull. */
const SLIP = 8;
/** A hasty hand slips more. Within this time and up to this far it is still a click. */
const HASTY = { ms: 250, px: 30 };
/** A press so soon after the last one is the second half of a double click. */
const TWICE = 400;

/**
 * The left mouse button means "next", like the arrow key. But the same button also pulls at things in the picture, and is
 * pressed twice by people who press everything twice. This tells them apart. Times are in milliseconds, places in pixels.
 */
export function createClick() {
  let last = -Infinity;
  let from: { x: number; y: number; t: number } | null = null;
  let pulls = false;
  const far = (x: number, y: number) => (from ? Math.hypot(x - from.x, y - from.y) : 0);
  return {
    /** A click that meant something else. Its second half is no "next" either. */
    spent(t: number): void {
      last = t;
    },
    down(x: number, y: number, t: number): void {
      from = { x, y, t };
      pulls = false;
    },
    /** Whether the button is down and the hand pulls. */
    move(x: number, y: number): boolean {
      if (far(x, y) > SLIP) pulls = true;
      return pulls;
    },
    /** Whether that was a click that goes on. */
    up(x: number, y: number, t: number): boolean {
      if (!from) return false;
      const began = from.t;
      const way = far(x, y);
      const clicked = (!pulls && way <= SLIP) || (t - began < HASTY.ms && way < HASTY.px);
      from = null;
      pulls = false;
      if (!clicked || began - last < TWICE) return false;
      last = began;
      return true;
    },
    /** The hand is gone, and nobody knows what it wanted. */
    drop(): void {
      from = null;
      pulls = false;
    },
  };
}

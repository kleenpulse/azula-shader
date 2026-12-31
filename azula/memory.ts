/**
 * What a show remembers while it runs. Small things done early come back later,
 * so this is the one place where scenes leave traces for each other.
 */
export interface Memory {
  /** When each beat was last reached on the way forward, in ms since the page opened. */
  seen: Record<string, number>;
  /** How much of the show is ready, 0…1, for a first scene that grows with it. */
  ready: number;
  /** Anything a scene wants to leave behind for a later one. */
  traces: Record<string, unknown>;
}

export const createMemory = (): Memory => ({ seen: {}, ready: 1, traces: {} });

/** A new audience: nothing has been seen, and nothing left behind. Lists are emptied in place, because scenes hold on to them. */
export function forget(memory: Memory): void {
  memory.seen = {};
  for (const trace of Object.values(memory.traces)) if (Array.isArray(trace)) trace.length = 0;
}

const WORDS = [
  "",
  "one",
  "two",
  "three",
  "four",
  "five",
  "six",
  "seven",
  "eight",
  "nine",
  "ten",
  "eleven",
  "twelve",
  "thirteen",
  "fourteen",
  "fifteen",
  "sixteen",
  "seventeen",
  "eighteen",
  "nineteen",
  "twenty",
];

/** The real time since a beat was reached, in words: "six minutes ago". It is measured, never written in. */
export function ago(memory: Memory, beat: string, now = performance.now()): string {
  const at = memory.seen[beat];
  if (at === undefined) return "a while ago";
  const minutes = Math.round((now - at) / 60_000);
  if (minutes < 1) return "a moment ago";
  if (minutes === 1) return "a minute ago";
  return `${WORDS[minutes] ?? "many"} minutes ago`;
}

import { clamp } from "./ease.ts";
import type { Beat } from "./types.ts";

/** Turns the list of beats into story time: a move, a stop, a move, a stop. */
export interface Timeline {
  beats: Beat[];
  index: Record<string, number>;
  /** Story time at which each move begins, and at which each beat waits. */
  start: number[];
  stop: number[];
  end: number;
  s(T: number, id: string): number;
  p(T: number, id: string): number;
  since(T: number, id: string): number;
  /** Story time at a share of a move: at("table", 0.5). */
  at(id: string, share?: number): number;
  /** The first and last story time at which a scene can be on screen. */
  span(scene: string): [number, number];
}

export function createTimeline(beats: Beat[]): Timeline {
  const index: Record<string, number> = {};
  const start: number[] = [];
  const stop: number[] = [];
  let T = 0;
  beats.forEach((b, i) => {
    index[b.id] = i;
    start.push(T);
    T += b.move;
    stop.push(T);
  });
  const of = (id: string) => {
    const i = index[id];
    if (i === undefined) throw new Error(`No beat called "${id}"`);
    return i;
  };
  return {
    beats,
    index,
    start,
    stop,
    end: T,
    s: (t, id) => t - start[of(id)]!,
    p: (t, id) => {
      const i = of(id);
      const d = beats[i]!.move;
      return d <= 0 ? (t >= stop[i]! ? 1 : 0) : clamp((t - start[i]!) / d);
    },
    since: (t, id) => t - stop[of(id)]!,
    at: (id, share = 1) => {
      const i = of(id);
      return start[i]! + beats[i]!.move * share;
    },
    span: (scene) => {
      const first = beats.findIndex((b) => b.scene === scene);
      const last = beats.findLastIndex((b) => b.scene === scene);
      return [start[Math.max(0, first)]!, stop[Math.min(beats.length - 1, last + 1)]!];
    },
  };
}

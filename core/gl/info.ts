import type { Program } from "./programs.ts";

/** What a renderer says about its work. `shapes` counts those that are on the card. */
export const infoOf = (shapes: () => number) => ({
  autoReset: true,
  /** Things of one shape and kind are drawn together, so there are far fewer `calls` than `things`. */
  render: { frame: 0, calls: 0, things: 0, triangles: 0, points: 0, lines: 0, /** How many lamps the last picture had in its tables. */ lamps: 0 },
  memory: {
    /** Those that are alike are there only once. */
    get geometries(): number {
      return shapes();
    },
    textures: 0,
  },
  /** The shaders that are in use. */
  programs: [] as Program[],
  reset(): void {
    this.render.calls = this.render.things = this.render.triangles = this.render.points = this.render.lines = 0;
  },
});
export type Info = ReturnType<typeof infoOf>;

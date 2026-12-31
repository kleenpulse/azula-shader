import type { Beat } from "../../index.ts";

/** What is said, and how long the way there takes. The pictures are made from the same names, in lake.ts. */
export const beats: Beat[] = [
  { id: "one", scene: "lake", move: 0, place: "lower-left", text: "One light." },
  { id: "another", scene: "lake", move: 9, place: "upper-left", text: "Then *another*.", textAt: 0.3 },
  { id: "lake", scene: "lake", move: 11, place: "upper-left", text: "Then the\nwhole lake.", textAt: 0.45 },
  { id: "go", scene: "lake", move: 10, place: "upper-left", text: "And they\nlet *go*.", textAt: 0.55 },
  {
    id: "name",
    scene: "lake",
    move: 13,
    place: "left",
    text: "Azula.shader",
    size: 10.5,
    sub: "Every light here is a lamp,\nand every lamp throws shadows.",
  },
];

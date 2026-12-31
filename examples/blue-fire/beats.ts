import type { Beat } from "../../index.ts";

/** What is said, and how long the way there takes. The pictures are made from the same names, in hall.ts. */
export const beats: Beat[] = [
  { id: "spark", scene: "hall", move: 0, place: "lower-left", text: "One spark." },
  { id: "air", scene: "hall", move: 5, place: "lower-left", text: "Air." },
  { id: "blue", scene: "hall", move: 6, place: "lower-left", text: "*More* air." },
  { id: "ring", scene: "hall", move: 10, place: "upper-left", text: "Every fire\nlights the next.", textAt: 0.3 },
  {
    id: "name",
    scene: "hall",
    move: 7,
    place: "left",
    text: "Azula.shader",
    size: 10.5,
    sub: "No model, no picture, no library.\nAll of it is worked out here.",
  },
];

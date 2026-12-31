import { Color, defaultLook, film, Mesh, MeshBasicMaterial, PerspectiveCamera, PlaneGeometry, Scene, type Beat, type SceneFactory } from "../../index.ts";
import type { Checks } from "./frame.ts";

const [WIDTH, HEIGHT, FPS] = [320, 180, 30];

/** A wall that turns from red to green on the way to the second beat, with a dark stripe that drifts for as long as somebody looks. */
const wall: SceneFactory = () => {
  const scene = new Scene();
  const camera = new PerspectiveCamera(60, 16 / 9, 0.1, 10);
  const material = new MeshBasicMaterial();
  const back = new Mesh(new PlaneGeometry(9, 9), material);
  back.position.z = -2;
  const stripe = new Mesh(new PlaneGeometry(0.2, 9), new MeshBasicMaterial({ color: 0 }));
  stripe.position.z = -1.9;
  scene.add(back, stripe);
  return {
    scene,
    camera,
    look: { ...defaultLook(), grain: 0, bloom: 0, halation: 0, vignette: 0, ao: 0, shutter: 0 },
    update(f) {
      material.color.lerpColors(new Color(0.4, 0, 0), new Color(0, 0.4, 0), f.p("second"));
      stripe.position.x = f.life * 0.5 - 1.2;
    },
  };
};
const beats = (words: boolean): Beat[] => [
  { id: "first", scene: "wall", move: 0, text: words ? "Red." : "", place: "lower-centre", size: 30 },
  { id: "second", scene: "wall", move: 0.6, text: words ? "Green." : "", place: "lower-centre", size: 30 },
];

/** Plays a film, and hands over the picture that it shows at a time. */
async function watch(
  blob: Blob,
  act: (at: (secs: number) => Promise<Uint8ClampedArray>, long: number) => Promise<void>,
  wide = WIDTH,
  high = HEIGHT,
): Promise<void> {
  const video = Object.assign(document.createElement("video"), { muted: true, src: URL.createObjectURL(blob) });
  const once = (name: string) =>
    new Promise<void>((yes, no) => {
      video.addEventListener(name, () => yes(), { once: true });
      video.addEventListener("error", () => no(new Error(`The film cannot be played: ${video.error?.message}`)), { once: true });
    });
  await once("loadeddata");
  if (video.videoWidth !== wide || video.videoHeight !== high) throw new Error(`It is ${video.videoWidth} by ${video.videoHeight}.`);
  const paper = new OffscreenCanvas(wide, high).getContext("2d", { willReadFrequently: true })!;
  try {
    await act(async (secs) => {
      // When the film has jumped somewhere, its picture is not always there yet.
      const there = new Promise((go) => video.requestVideoFrameCallback(go));
      video.currentTime = secs;
      await there;
      paper.drawImage(video, 0, 0);
      return paper.getImageData(0, 0, wide, high).data;
    }, video.duration);
  } finally {
    URL.revokeObjectURL(video.src);
    video.removeAttribute("src");
  }
}
const mean = (all: Uint8ClampedArray, channel: number): number => {
  let sum = 0;
  // The upper half, where there are no words.
  for (let i = 0; i < all.length / 2; i += 4) sum += all[i + channel]!;
  return sum / (all.length / 8);
};
/** The mean colour of a row or a column: of every `step`-th point from `first` on. */
const line = (all: Uint8ClampedArray, first: number, step: number, many: number): number[] => {
  const sum = [0, 0, 0];
  for (let i = 0; i < many; i++) for (let k = 0; k < 3; k++) sum[k]! += all[(first + i * step) * 4 + k]! / many;
  return sum.map(Math.round);
};
/** How many points in the lower half are nearly white. */
const white = (all: Uint8ClampedArray): number => {
  let count = 0;
  for (let i = all.length / 2; i < all.length; i += 4) if (Math.min(all[i]!, all[i + 1]!, all[i + 2]!) > 170) count++;
  return count;
};
/** Where the dark stripe is in a row near the top. */
const stripe = (all: Uint8ClampedArray): number => {
  let sum = 0;
  let weight = 0;
  for (let x = 0; x < WIDTH; x++) {
    const i = (20 * WIDTH + x) * 4;
    const dark = Math.max(0, 60 - all[i]! - all[i + 1]!);
    sum += x * dark;
    weight += dark;
  }
  return sum / weight;
};

export default {
  "a show can be filmed: colours, words and movement are all in the film": async () => {
    const shares: number[] = [];
    const make = (words: boolean) =>
      film({ beats: beats(words), scenes: { wall }, width: WIDTH, height: HEIGHT, fps: FPS, wait: 1.4, onProgress: (share) => void shares.push(share) });
    const left = document.body.childElementCount;
    await watch(await make(true), async (at, long) => {
      // Two rests, and a move that takes a little longer than it says.
      if (long < 3.4 || long > 4) throw new Error(`It lasts ${long} seconds.`);
      const red = await at(1);
      if (mean(red, 0) < 60 || mean(red, 1) > mean(red, 0) / 3) throw new Error(`It is not red: ${mean(red, 0)}, ${mean(red, 1)}.`);
      if (white(red) < 300) throw new Error(`There are no words: ${white(red)} light points.`);
      const later = await at(1.4);
      const gone = stripe(later) - stripe(red);
      // 0.4 seconds, half a metre in each, seen from 1.9 metres away.
      const right = ((0.4 * 0.5) / (2 * 1.9 * Math.tan(Math.PI / 6))) * HEIGHT;
      if (Math.abs(gone - right) > 1.5) throw new Error(`The stripe has moved ${gone.toFixed(1)} points instead of ${right.toFixed(1)}.`);
      const green = await at(long - 1.3);
      if (mean(green, 1) < 60 || mean(green, 0) > mean(green, 1) / 3) throw new Error(`It is not green: ${mean(green, 0)}, ${mean(green, 1)}.`);
      const end = await at(long - 0.01);
      if (mean(end, 1) > 25) throw new Error("It does not go dark at the end.");
    });
    await watch(await make(false), async (at) => {
      if (white(await at(1)) > 20) throw new Error("There are words where there should be none.");
    });
    if (document.body.childElementCount !== left) throw new Error("Something was left behind on the page.");
    if (shares.at(-1) !== 1 || shares.some((s, i) => i > 0 && s < shares[i - 1]! && shares[i - 1] !== 1))
      throw new Error(`It says that this much is done: ${shares}.`);
  },

  "nothing shines through at the edges when the size is not a whole number of blocks": async () => {
    for (const [wide, high] of [
      [1920, 1080],
      [1900, 1072],
    ] as const) {
      // Only one picture is looked at, and without a graphics card each of them takes more than a second.
      const blob = await film({ beats: beats(false), scenes: { wall }, width: wide, height: high, fps: 4, wait: 1.5 });
      await watch(
        blob,
        async (at) => {
          const all = await at(1.2);
          const row = (y: number) => line(all, y * wide, 1, wide);
          const column = (x: number) => line(all, x, wide, high);
          for (const [last, inside] of [
            [row(high - 1), row(high - 4)],
            [column(wide - 1), column(wide - 4)],
          ] as const)
            if (last.some((n, i) => Math.abs(n - inside[i]!) > 4)) throw new Error(`At ${wide} by ${high} the edge is ${last} beside ${inside}.`);
        },
        wide,
        high,
      );
    }
  },

  "a film can be called off": async () => {
    const off = new AbortController();
    const left = document.body.childElementCount;
    const making = film({
      beats: beats(false),
      scenes: { wall },
      width: WIDTH,
      height: HEIGHT,
      fps: FPS,
      signal: off.signal,
      onProgress: (share) => share > 0.1 && off.abort(),
    });
    const why = await making.then(
      () => null,
      (e: unknown) => e,
    );
    if (!(why instanceof DOMException) || why.name !== "AbortError") throw new Error(`It ended with ${why}.`);
    if (document.body.childElementCount !== left) throw new Error("Something was left behind on the page.");
  },
} satisfies Checks;

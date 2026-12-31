import {
  Color,
  createShow,
  Mesh,
  MeshBasicMaterial,
  PerspectiveCamera,
  PlaneGeometry,
  Scene,
  defaultLook,
  type Beat,
  type SceneFactory,
  type ShowOptions,
} from "../../index.ts";
import type { Checks } from "./frame.ts";

/** A wall that turns from red to green on the way to the second beat. */
const wall: SceneFactory = () => {
  const scene = new Scene();
  const camera = new PerspectiveCamera(60, 1, 0.1, 10);
  const material = new MeshBasicMaterial();
  const mesh = new Mesh(new PlaneGeometry(9, 9), material);
  mesh.position.z = -2;
  scene.add(mesh);
  const look = { ...defaultLook(), grain: 0, bloom: 0, halation: 0, vignette: 0, ao: 0 };
  return {
    scene,
    camera,
    look,
    update: (f) => void material.color.lerpColors(new Color(0.4, 0, 0), new Color(0, 0.4, 0), f.p("second")),
  };
};
const beats: Beat[] = [
  { id: "first", scene: "wall", move: 0, text: "Red.", place: "centre" },
  { id: "second", scene: "wall", move: 0.4, text: "Green.", place: "centre" },
];
const until = async (what: string, is: () => boolean, ms = 8000) => {
  for (const end = performance.now() + ms; !is(); await new Promise((go) => setTimeout(go, 20)))
    if (performance.now() > end) throw new Error(`It never came to this: ${what}.`);
};

/** A show in a small place of its own on the page, which is gone afterwards. */
async function stage(options: Partial<ShowOptions>, act: (show: ReturnType<typeof createShow>, place: HTMLElement) => Promise<void>): Promise<void> {
  const place = document.body.appendChild(
    Object.assign(document.createElement("div"), { style: "position: fixed; right: 0; bottom: 0; width: 160px; height: 90px" }),
  );
  const show = createShow({ into: place, beats, scenes: { wall }, sound: false, ...options });
  try {
    await act(show, place);
  } finally {
    show.dispose();
    const left = place.childElementCount;
    place.remove();
    if (left) throw new Error(`${left} elements were left behind.`);
  }
}
/** The colour in the middle of what the show has just drawn. */
const middle = ({ canvas }: { canvas: HTMLCanvasElement }) => {
  const paper = Object.assign(document.createElement("canvas"), { width: 1, height: 1 }).getContext("2d")!;
  paper.drawImage(canvas, canvas.width >> 1, canvas.height >> 1, 1, 1, 0, 0, 1, 1);
  return [...paper.getImageData(0, 0, 1, 1).data];
};

export default {
  "a show goes on when it is told to, and its words with it": () =>
    stage({}, async (show, place) => {
      await show.ready;
      const words = () => [...place.querySelectorAll<HTMLElement>(".clause")].filter((e) => e.style.visibility === "visible").map((e) => e.textContent);
      await until("the first words stand there", () => words().join() === "Red.");
      show.next();
      await until("it has come to the second beat", () => show.director.waiting && show.director.T === show.timeline.stop[1]);
      await until("the second words stand there", () => words().join() === "Green.");
    }),

  "a still shows any moment, and always the same": () =>
    stage({ still: true }, async (show) => {
      await show.ready;
      show.seek(0);
      const [red, green] = middle(show);
      show.seek(0.4);
      const then = middle(show);
      show.seek(0);
      if (!(red! > 100 && green! < 40 && then[1]! > 100 && then[0]! < 40)) throw new Error(`First ${red}, ${green}, then ${then}`);
      if (middle(show)[0] !== red) throw new Error(`It was ${red} and is ${middle(show)[0]}`);
    }),

  "a show goes on after the graphics card has given up": () =>
    stage({}, async (show) => {
      await show.ready;
      const { canvas, stage } = show;
      stage.renderer.getContext().getExtension("WEBGL_lose_context")!.loseContext();
      await until("there is a canvas in its place", () => show.canvas !== canvas && show.canvas.isConnected);
      await until("the picture is back", () => show.stage !== stage && show.stage.scenes.size === 1 && show.canvas.style.opacity !== "0");
      show.next();
      await until("it goes on", () => show.director.T === show.timeline.stop[1]);
    }),
} satisfies Checks;

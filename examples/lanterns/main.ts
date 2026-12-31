/**
 * An evening in five beats: one light on the water, a crowd with lanterns, a lake full of them, and a sky. Every lantern is a mesh with
 * a material of its own and a lamp in it, put into the scene like any other: nothing here is told how to be fast. Left click, space or
 * the arrow keys go on. With `?film` in the address the page makes a film of it instead, and hands it over.
 */
import { createShow, film, Mesh, PointLight } from "../../index.ts";
import { beats } from "./beats.ts";
import { lake } from "./lake.ts";

const count = document.querySelector("#count")!;
const scenes = { lake };

function play(): void {
  const show = createShow({
    beats,
    scenes,
    at: location.hash.slice(1),
    onBeat: (id) => history.replaceState(null, "", `#${id}`),
    onProblem: (message) => document.body.append(Object.assign(document.createElement("p"), { textContent: message, style: "color: white; margin: 2em" })),
  });
  Object.assign(window, { show });

  // What is on show at this moment, counted now and then: nobody has to take our word for it.
  setInterval(() => {
    const { renderer } = show.stage;
    let things = 0;
    let lamps = 0;
    show.stage.scenes.get("lake")?.scene.traverseVisible((it) => {
      if (it instanceof Mesh) things++;
      else if (it instanceof PointLight) lamps++;
    });
    count.textContent = things
      ? `${lamps} lamps with shadows, ${things.toLocaleString("en")} things, ${renderer.info.render.calls} orders to the graphics card`
      : "";
  }, 500);
}

/** The whole evening as a file. The page shows it when it is done. */
async function record(): Promise<Blob> {
  const blob = await film({ beats, scenes, onProgress: (share) => (count.textContent = `Filming: ${Math.round(share * 100)} %`) });
  const src = URL.createObjectURL(blob);
  const video = Object.assign(document.createElement("video"), {
    src,
    controls: true,
    autoplay: true,
    style: "position: fixed; inset: 0; width: 100%; height: 100%",
  });
  const link = Object.assign(document.createElement("a"), { href: src, download: "lanterns.mp4", textContent: "Save the film", style: "color: inherit" });
  document.body.prepend(video);
  count.replaceChildren(link);
  return blob;
}

if (new URLSearchParams(location.search).has("film")) Object.assign(window, { filmed: record() });
else play();

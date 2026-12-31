/**
 * A show in five beats: a spark, air, more air, and a ring of fires. Left click, space or the arrow keys go on, and a right
 * click blows into the fire. Everything in it is worked out here: there is no model, no picture and no sound to load.
 */
import { createShow } from "../../index.ts";
import { beats } from "./beats.ts";
import { hall } from "./hall.ts";

const show = createShow({
  beats,
  scenes: { hall },
  at: location.hash.slice(1),
  onBeat: (id) => history.replaceState(null, "", `#${id}`),
  onProblem: (message) => document.body.append(Object.assign(document.createElement("p"), { textContent: message, style: "color: white; margin: 2em" })),
});

// For playing with it on the console: show.go("ring"), show.seek(12.5), show.stage.renderer.info
Object.assign(window, { show });

import { near, pixel, type Checks } from "./frame.ts";

export default {
  "a cleared canvas has the colour it was cleared with": ({ gl }) => {
    gl.clearColor(1, 0.5, 0, 1);
    gl.clear(gl.COLOR_BUFFER_BIT);
    near(pixel(gl, 10, 10), [255, 128, 0, 255], 1, "The colour");
  },
} satisfies Checks;

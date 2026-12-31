import type * as Azula from "../../index.ts";
import type { Stage } from "./addons.ts";

/** A renderer with other options, on a canvas of its own. Its picture is laid on the canvas that is looked at. */
export function another({ T, renderer }: Stage, options: Azula.WebGLRendererParameters): { own: Azula.WebGLRenderer; show(draw: () => void): void } {
  const canvas = Object.assign(document.createElement("canvas"), { width: 640, height: 360 });
  const own = new T.WebGLRenderer({ canvas, preserveDrawingBuffer: true, ...options });
  own.setSize(640, 360, false);
  const picture = new T.CanvasTexture(canvas);
  Object.assign(picture, { minFilter: T.NearestFilter, magFilter: T.NearestFilter, generateMipmaps: false, colorSpace: T.SRGBColorSpace });
  const room = new T.Scene();
  room.background = picture;
  const eye = new T.Camera();
  return {
    own,
    show(draw) {
      draw();
      picture.needsUpdate = true;
      renderer.render(room, eye);
    },
  };
}

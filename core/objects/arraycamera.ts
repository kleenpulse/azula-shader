import type { Vector4 } from "../math/vector4.ts";
import { PerspectiveCamera } from "./camera.ts";

/** One of several cameras, with the part of the picture that is its own, in the pixels of what is drawn on. */
export type PartCamera = PerspectiveCamera & { viewport?: Vector4 };

/** Several cameras in one: `render` draws the scene once for each of them, side by side. For split screens and walls of pictures. */
export class ArrayCamera extends PerspectiveCamera {
  readonly isArrayCamera = true;
  /** Whether the card draws all of them in one go. That is only so in a headset. */
  readonly isMultiViewCamera = false;
  cameras: PartCamera[];

  constructor(cameras: PartCamera[] = []) {
    super();
    this.cameras = cameras;
  }
}

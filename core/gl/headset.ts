import { EventDispatcher } from "../events.ts";
import { NAME } from "../name.ts";
import { Group } from "../objects/group.ts";
import type { Camera } from "../objects/camera.ts";

/**
 * `renderer.xr`. This engine does not draw for headsets. But a lot of code asks whether one is in use before it does anything, and this is
 * who tells it that there is none.
 */
export class Headset extends EventDispatcher {
  /** Code that draws a picture in between switches it off and on again, so it can be written. */
  enabled = false;
  readonly isPresenting = false;
  cameraAutoUpdate = true;
  private readonly hands: Group[] = [];

  getSession(): null {
    return null;
  }
  async setSession(session: unknown): Promise<void> {
    if (session) throw new Error(`${NAME} does not draw for headsets.`);
  }
  getReferenceSpace(): null {
    return null;
  }
  setReferenceSpace(): void {}
  setReferenceSpaceType(): void {}
  setFramebufferScaleFactor(): void {}
  getFoveation(): undefined {
    return undefined;
  }
  setFoveation(): void {}
  getFrame(): null {
    return null;
  }
  getCamera(camera?: Camera): Camera | undefined {
    return camera;
  }
  updateCamera(): void {}
  /** Something that can be put into a scene, but that nobody ever moves. */
  getController(i: number): Group {
    return (this.hands[i] ??= new Group());
  }
  getControllerGrip(i: number): Group {
    return this.getController(i);
  }
  getHand(i: number): Group {
    return this.getController(i);
  }
  dispose(): void {}
}

/** What somebody with a headset has in one hand, in the three places where it can be asked for. Nobody has one here, so nothing ever moves them. */
export class WebXRController {
  private readonly places = new Map<string, Group>();

  private at(name: string): Group {
    let place = this.places.get(name);
    if (!place) this.places.set(name, (place = new Group()));
    return place;
  }
  getHandSpace(): Group {
    return this.at("hand");
  }
  getTargetRaySpace(): Group {
    return this.at("ray");
  }
  getGripSpace(): Group {
    return this.at("grip");
  }
  dispatchEvent(event: { type: string }): this {
    for (const place of this.places.values()) place.dispatchEvent(event as never);
    return this;
  }
  connect(): this {
    return this;
  }
  disconnect(): this {
    return this;
  }
  update(): this {
    return this;
  }
}

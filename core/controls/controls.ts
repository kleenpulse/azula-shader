import { EventDispatcher } from "../events.ts";
import type { Object3D } from "../objects/object3d.ts";

/**
 * What everything has in common that lets a hand move something, whether that is a camera or a thing in the scene. On its own it does
 * nothing: a class that extends it listens to the element in `connect`, stops in `disconnect`, and moves the object in `update`.
 */
export class Controls<TEvents extends object = object> extends EventDispatcher<TEvents> {
  /** What is moved. */
  object: Object3D;
  /** What shows the picture. A hand moves in its pixels. */
  domElement: HTMLElement | null;
  /** When false, no hand moves anything. What goes on by itself still does. */
  enabled = true;
  /** What a hand is doing right now, as a number: −1 is nothing. */
  state = -1;

  /** The keys that do something, by where they are on the keyboard: `KeyboardEvent.code`. */
  keys: Record<string, string> = {};
  /** What each button of the mouse does, or null for nothing. */
  mouseButtons: { LEFT?: number | null; MIDDLE?: number | null; RIGHT?: number | null } = { LEFT: null, MIDDLE: null, RIGHT: null };
  /** What one finger does, and what two do. */
  touches: { ONE?: number | null; TWO?: number | null } = { ONE: null, TWO: null };

  constructor(object: Object3D, domElement: HTMLElement | null = null) {
    super();
    this.object = object;
    this.domElement = domElement;
  }

  /** Belongs to an element from now on, and no longer to the one before. */
  connect(element: HTMLElement): void {
    if (this.domElement !== null) this.disconnect();
    this.domElement = element;
  }
  /** Lets go of the element. */
  disconnect(): void {}
  /** Call it when it is no longer needed. */
  dispose(): void {}

  /** Call it for every picture, if something goes on by itself. `delta` is the time since the last one in seconds. */
  update(_delta?: number | null): void {}
}

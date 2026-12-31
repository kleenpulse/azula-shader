/** A camera with controls on an element, without a browser, and the hands that do something there. */
import { expect, mock } from "bun:test";
import { OrbitControls } from "../core/controls/index.ts";
import { OrthographicCamera, PerspectiveCamera } from "../core/objects/camera.ts";

/** Something that is listened to, and that knows by what. */
class Ears extends EventTarget {
  readonly types: string[] = [];
  override addEventListener(type: string, hear: EventListener, options?: AddEventListenerOptions | boolean): void {
    super.addEventListener(type, hear, options);
    this.types.push(type);
  }
  override removeEventListener(type: string, hear: EventListener, options?: EventListenerOptions | boolean): void {
    super.removeEventListener(type, hear, options);
    if (this.types.includes(type)) this.types.splice(this.types.indexOf(type), 1);
  }
}
/** An element of 800 by 400 pixels, not in the corner of its page. */
export class Stand extends Ears {
  readonly style: Record<string, string> = {};
  readonly ownerDocument = new Ears();
  clientWidth = 800;
  clientHeight = 400;
  setPointerCapture = mock((_: number) => {});
  releasePointerCapture = mock((_: number) => {});
  getBoundingClientRect = () => ({ left: 100, top: 50, width: 800, height: 400 });
  /** The same, as the controls take it. */
  get element(): HTMLElement {
    return this as unknown as HTMLElement;
  }
}

type Keys = { ctrlKey?: boolean; metaKey?: boolean; shiftKey?: boolean };
export type Camera = PerspectiveCamera | OrthographicCamera;
export type Settings = Partial<OrbitControls>;

export const deep = () => new PerspectiveCamera(50, 2);
export const flat = () => new OrthographicCamera(-4, 4, 2, -2);
export const near = (numbers: readonly number[]) => numbers.map((n) => expect.closeTo(n, 9));
export const xyz = ({ x, y, z }: { x: number; y: number; z: number }) => [x, y, z];

/** An event as a browser sends it. */
export function send(to: EventTarget, type: string, what: Record<string, unknown> = {}): Event {
  const event = new Event(type, { cancelable: true });
  const { clientX, clientY } = what;
  const all = { button: 0, ctrlKey: false, metaKey: false, shiftKey: false, pageX: clientX, pageY: clientY, ...what };
  for (const [name, value] of Object.entries(all)) Object.defineProperty(event, name, { value });
  to.dispatchEvent(event);
  return event;
}

export class Hands {
  readonly canvas = new Stand();
  readonly page = this.canvas.ownerDocument;
  readonly controls: OrbitControls;
  /** What the controls have said, in this order. */
  readonly said: string[] = [];

  /** The camera stands 7.07 away from what it looks at, and one picture has been drawn. */
  constructor(
    readonly camera: Camera = deep(),
    settings: Settings = {},
  ) {
    camera.position.set(4, 3, 5);
    this.controls = Object.assign(new OrbitControls(camera, this.canvas.element), settings);
    this.controls.update();
    this.draw();
    for (const type of ["change", "start", "end"]) this.controls.addEventListener(type, () => this.said.push(type));
  }

  /** As if another picture had been drawn. */
  draw(): void {
    this.camera.updateMatrixWorld();
  }
  /** Where the camera is, what it looks at, and how much it enlarges. */
  get where(): number[] {
    return [...xyz(this.camera.position), ...xyz(this.controls.target), this.camera.zoom];
  }

  mouse(what: "down" | "move" | "up", x: number, y: number, more: { button?: number } & Keys = {}): Event {
    return send(what === "down" ? this.canvas : this.page, `pointer${what}`, { pointerId: 1, pointerType: "mouse", clientX: x, clientY: y, ...more });
  }
  /** A pull with the mouse, beginning in the middle. */
  drag(dx: number, dy: number, more?: { button?: number } & Keys): void {
    this.mouse("down", 500, 250, more);
    this.mouse("move", 500 + dx, 250 + dy);
    this.mouse("up", 500 + dx, 250 + dy);
  }
  finger(what: "down" | "move" | "up", id: number, x: number, y: number): Event {
    return send(what === "down" ? this.canvas : this.page, `pointer${what}`, { pointerId: id, pointerType: "touch", clientX: x, clientY: y });
  }
  wheel(deltaY: number, more: { deltaMode?: number; clientX?: number; clientY?: number } & Keys = {}): Event {
    return send(this.canvas, "wheel", { deltaY, deltaMode: 0, clientX: 500, clientY: 250, ...more });
  }
  /** A key that is pressed while the element has the focus. */
  key(code: string, more: Keys = {}): Event {
    return send(this.canvas, "keydown", { code, ...more });
  }
}

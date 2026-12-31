import { Vector2 } from "../math/vector2.ts";
import type { OrthographicCamera, PerspectiveCamera } from "../objects/camera.ts";
import type { Controls } from "./controls.ts";
import { NONE, Orbiter, ROUND } from "./orbiter.ts";

/** What a button of the mouse can be told to do. The first three are the buttons themselves. */
export const MOUSE = { LEFT: 0, MIDDLE: 1, RIGHT: 2, ROTATE: 0, DOLLY: 1, PAN: 2 } as const;
/** What one finger can be told to do, or two. */
export const TOUCH = { ROTATE: 0, PAN: 1, DOLLY_PAN: 2, DOLLY_ROTATE: 3 } as const;

// What `state` can be besides NONE.
const ROTATE = 0;
const DOLLY = 1;
const PAN = 2;
const TOUCH_ROTATE = 3;
const TOUCH_PAN = 4;
const TOUCH_DOLLY_PAN = 5;
const TOUCH_DOLLY_ROTATE = 6;

const START = { type: "start" };
const END = { type: "end" };

/** For a wheel, the browser counts in pixels, in lines or in pages. */
const UNITS = [1, 16, 100];

/** A finger that is down, or the mouse while one of its buttons is. */
interface Grip {
  id: number;
  x: number;
  y: number;
}
type How = "addEventListener" | "removeEventListener";

/**
 * Lets a hand move a camera around a `target`. The left button of the mouse or one finger turns, the right one or two fingers pan, and
 * the wheel, the middle button or a pinch zooms. While Control, Command or Shift is held down, the left and the right button change
 * places. After `listenToKeyEvents` the arrow keys pan as well, or turn together with one of those three.
 *
 * It says `change` whenever the camera has moved, `start` when a hand begins to do something and `end` when it lets go.
 */
export class OrbitControls extends Orbiter {
  enableRotate = true;
  enableZoom = true;
  enablePan = true;
  /** With 1, a pull over the whole height of the element goes once round. */
  rotateSpeed = 1;
  zoomSpeed = 1;
  panSpeed = 1;
  /** Pressing a key does as much as pulling so many pixels. */
  keyRotateSpeed = 1;
  keyPanSpeed = 7;

  /** The keys that move the camera, by where they are on the keyboard: `KeyboardEvent.code`. */
  override keys = { LEFT: "ArrowLeft", UP: "ArrowUp", RIGHT: "ArrowRight", BOTTOM: "ArrowDown" };
  override mouseButtons: Controls["mouseButtons"] = { LEFT: MOUSE.ROTATE, MIDDLE: MOUSE.DOLLY, RIGHT: MOUSE.PAN };
  override touches: Controls["touches"] = { ONE: TOUCH.ROTATE, TWO: TOUCH.DOLLY_PAN };

  private readonly grips: Grip[] = [];
  /** Where the hand is: halfway between two fingers, and how far apart they are. */
  private readonly hand = new Vector2();
  private reach = 0;
  /** Whether the Control key is really held down. */
  private held = false;
  private keyboard: EventTarget | null = null;
  private style: "" | "grab" = "";

  /** Without an element it moves the camera all the same, but only when you tell it to. */
  constructor(object: PerspectiveCamera | OrthographicCamera, domElement: HTMLElement | null = null) {
    super(object);
    if (domElement) this.connect(domElement);
    this.update();
  }

  /** With "grab", the mouse is a hand over the element, which closes while it pulls. */
  get cursorStyle(): "" | "grab" {
    return this.style;
  }
  set cursorStyle(style: "" | "grab") {
    this.style = style;
    if (this.domElement) this.domElement.style.cursor = style;
  }

  /** Listens to an element from now on, and no longer to the one before. */
  override connect(element: HTMLElement): void {
    super.connect(element);
    this.listen(element, "addEventListener");
    // Or the browser would take the fingers for itself, to scroll the page.
    element.style.touchAction = "none";
    if (this.style) element.style.cursor = this.style;
  }
  /** Lets go of the element and of the keys. */
  override disconnect(): void {
    const { domElement } = this;
    this.stopListenToKeyEvents();
    this.grips.length = 0;
    this.state = NONE;
    this.held = false;
    if (!domElement) return;
    this.listen(domElement, "removeEventListener");
    this.track(domElement, "removeEventListener");
    domElement.style.touchAction = "";
    if (this.style) domElement.style.cursor = "";
  }
  override dispose(): void {
    this.disconnect();
  }

  /** Lets the arrow keys move the camera while `element` has the focus, or always if that is the `window`. */
  listenToKeyEvents(element: HTMLElement | Window): void {
    this.stopListenToKeyEvents();
    this.keyboard = element;
    element.addEventListener("keydown", this.key);
  }
  stopListenToKeyEvents(): void {
    this.keyboard?.removeEventListener("keydown", this.key);
    this.keyboard = null;
  }

  private listen(element: EventTarget & { ownerDocument: EventTarget }, how: How): void {
    element[how]("pointerdown", this.press);
    element[how]("pointercancel", this.release);
    element[how]("contextmenu", this.menu);
    element[how]("wheel", this.roll, { passive: false });
    element.ownerDocument[how]("keydown", this.hold, true);
    element.ownerDocument[how]("keyup", this.hold, true);
  }
  /** A hand that pulls may leave the element. */
  private track({ ownerDocument }: { ownerDocument: EventTarget }, how: How): void {
    ownerDocument[how]("pointermove", this.move);
    ownerDocument[how]("pointerup", this.release);
  }

  private readonly press = ((event: PointerEvent): void => {
    const { domElement, grips } = this;
    const { pointerId: id, clientX: x, clientY: y } = event;
    if (!this.enabled || !domElement || grips.some((grip) => grip.id === id)) return;
    if (!grips.length) this.track(domElement, "addEventListener");
    grips.push({ id, x, y });
    if (this.style) domElement.style.cursor = "grabbing";
    this.grasp();
    this.begin(grips.length > 1 || event.pointerType === "touch" ? this.touched() : this.clicked(event));
    if (grips.length === 1) domElement.setPointerCapture(id);
  }) as EventListener;

  private readonly move = (({ pointerId, clientX, clientY }: PointerEvent): void => {
    const { hand, reach, state } = this;
    const grip = this.grips.find(({ id }) => id === pointerId);
    // The page also tells of hands that are somewhere else.
    if (!grip) return;
    grip.x = clientX;
    grip.y = clientY;
    const { x, y } = hand;
    this.grasp();
    const turns = this.enableRotate && (state === ROTATE || state === TOUCH_ROTATE || state === TOUCH_DOLLY_ROTATE);
    const pans = this.enablePan && (state === PAN || state === TOUCH_PAN || state === TOUCH_DOLLY_PAN);
    const pulls = this.enableZoom && state === DOLLY;
    const pinches = this.enableZoom && (state === TOUCH_DOLLY_PAN || state === TOUCH_DOLLY_ROTATE);
    if (!this.enabled || !(turns || pans || pulls || pinches)) return;
    if (turns) this.pull((hand.x - x) * this.rotateSpeed, (hand.y - y) * this.rotateSpeed);
    if (pans) this.shift((hand.x - x) * this.panSpeed, (hand.y - y) * this.panSpeed);
    if (pulls) {
      this.zoom(hand.y - y);
      // Towards the place where the pull has begun.
      this.aimed = true;
    }
    if (pinches) {
      if (reach && this.reach) this.scale *= (reach / this.reach) ** this.zoomSpeed;
      this.aim(hand.x, hand.y);
    }
    this.update();
  }) as EventListener;

  private readonly release = (({ pointerId }: PointerEvent): void => {
    const { domElement, grips } = this;
    const index = grips.findIndex(({ id }) => id === pointerId);
    if (index < 0 || !domElement) return;
    grips.splice(index, 1);
    if (grips.length) {
      this.grasp();
      this.begin(this.touched());
      return;
    }
    this.track(domElement, "removeEventListener");
    if (this.style) domElement.style.cursor = this.style;
    this.dispatchEvent(END);
    this.state = NONE;
  }) as EventListener;

  private readonly roll = ((event: WheelEvent): void => {
    if (!this.enabled || !this.enableZoom || this.state !== NONE) return;
    event.preventDefault();
    this.dispatchEvent(START);
    // A pinch on a touchpad arrives as a wheel with the Control key, and in much smaller steps.
    const pinch = event.ctrlKey && !this.held ? 10 : 1;
    this.zoom(event.deltaY * (UNITS[event.deltaMode] ?? 1) * pinch);
    this.aim(event.clientX, event.clientY);
    this.update();
    this.dispatchEvent(END);
  }) as EventListener;

  private readonly key = ((event: KeyboardEvent): void => {
    const { LEFT, UP, RIGHT, BOTTOM } = this.keys;
    const { code } = event;
    const x = code === LEFT ? 1 : code === RIGHT ? -1 : 0;
    const y = code === UP ? 1 : code === BOTTOM ? -1 : 0;
    if (!this.enabled || (!x && !y)) return;
    // Or the page would scroll.
    event.preventDefault();
    if (swaps(event)) {
      if (this.enableRotate) this.pull(x * this.keyRotateSpeed, y * this.keyRotateSpeed);
    } else if (this.enablePan) this.shift(x * this.keyPanSpeed, y * this.keyPanSpeed);
    this.update();
  }) as EventListener;

  private readonly hold = ((event: KeyboardEvent): void => {
    this.held = event.ctrlKey;
  }) as EventListener;

  private readonly menu = ((event: Event): void => {
    if (this.enabled) event.preventDefault();
  }) as EventListener;

  /** Notes down where the hand is. */
  private grasp(): void {
    const a = this.grips[0]!;
    const b = this.grips[1] ?? a;
    this.hand.set((a.x + b.x) / 2, (a.y + b.y) / 2);
    this.reach = Math.hypot(a.x - b.x, a.y - b.y);
  }
  private begin(state: number): void {
    const before = this.state;
    this.state = state;
    if (state !== NONE && state !== before) this.dispatchEvent(START);
  }
  /** What the mouse does with the button that is down. */
  private clicked(event: PointerEvent): number {
    const { LEFT, MIDDLE, RIGHT } = this.mouseButtons;
    const action = [LEFT, MIDDLE, RIGHT][event.button];
    if (action === MOUSE.DOLLY && this.enableZoom) {
      this.aim(event.clientX, event.clientY);
      return DOLLY;
    }
    const [turning, panning] = swaps(event) ? [MOUSE.PAN, MOUSE.ROTATE] : [MOUSE.ROTATE, MOUSE.PAN];
    if (action === turning && this.enableRotate) return ROTATE;
    return action === panning && this.enablePan ? PAN : NONE;
  }
  /** What the fingers do that are down. */
  private touched(): number {
    const { enableRotate, enableZoom, enablePan } = this;
    const { ONE, TWO } = this.touches;
    if (this.grips.length === 1) {
      if (ONE === TOUCH.ROTATE && enableRotate) return TOUCH_ROTATE;
      return ONE === TOUCH.PAN && enablePan ? TOUCH_PAN : NONE;
    }
    if (this.grips.length > 2) return NONE;
    // Where a second finger has nothing to do, what the first one does goes on.
    if (TWO === TOUCH.DOLLY_PAN) return enableZoom || enablePan ? TOUCH_DOLLY_PAN : this.state;
    if (TWO === TOUCH.DOLLY_ROTATE) return enableZoom || enableRotate ? TOUCH_DOLLY_ROTATE : this.state;
    return NONE;
  }

  private pull(x: number, y: number): void {
    const height = this.domElement?.clientHeight;
    if (height) this.turn((ROUND * x) / height, (ROUND * y) / height);
  }
  /** As a wheel does that is turned by so many pixels towards the hand. */
  private zoom(pixels: number): void {
    this.scale *= 0.95 ** ((-this.zoomSpeed * pixels) / 100);
  }
  private aim(x: number, y: number): void {
    if (!this.zoomToCursor || !this.domElement) return;
    const { left, top, width, height } = this.domElement.getBoundingClientRect();
    this.spot.set(((x - left) / width) * 2 - 1, 1 - ((y - top) / height) * 2);
    this.aimed = true;
  }
}

/** Whether one of the keys is held down with which turning and panning change places. */
const swaps = ({ ctrlKey, metaKey, shiftKey }: PointerEvent | KeyboardEvent) => ctrlKey || metaKey || shiftKey;

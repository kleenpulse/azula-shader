/** What everything has in common that lets a hand move something. */
import { expect, mock, test } from "bun:test";
import { Controls, OrbitControls } from "../core/controls/index.ts";
import { PerspectiveCamera } from "../core/objects/camera.ts";
import { Object3D } from "../core/objects/object3d.ts";
import { Stand } from "./hands.ts";

/** Pushes something along while a key is held. */
class Pusher extends Controls<{ change: object }> {
  types: string[] = [];
  private readonly hear = ({ type }: Event) => void this.types.push(type);

  constructor(object: Object3D, domElement: HTMLElement | null = null) {
    super(object, domElement);
    if (domElement) this.connect(domElement);
  }
  override connect(element: HTMLElement): void {
    super.connect(element);
    element.addEventListener("pointerdown", this.hear);
  }
  override disconnect(): void {
    this.domElement?.removeEventListener("pointerdown", this.hear);
  }
  override update(delta = 0): void {
    this.object.position.x += delta;
    this.dispatchEvent({ type: "change" });
  }
}

test("controls without a class of their own do nothing, but have all that such a class needs", () => {
  const thing = new Object3D();
  const controls = new Controls(thing);
  expect(controls.object).toBe(thing);
  expect([controls.domElement, controls.enabled, controls.state]).toEqual([null, true, -1]);
  expect([controls.keys, controls.mouseButtons, controls.touches]).toEqual([{}, { LEFT: null, MIDDLE: null, RIGHT: null }, { ONE: null, TWO: null }]);
  controls.update(1);
  controls.disconnect();
  controls.dispose();
  expect(thing.position.x).toBe(0);
});

test("a class that extends them moves its object and tells of it", () => {
  const thing = new Object3D();
  const pusher = new Pusher(thing);
  const change = mock(() => {});
  pusher.addEventListener("change", change);
  pusher.update(0.5);
  expect(thing.position.x).toBe(0.5);
  expect(change).toHaveBeenCalledTimes(1);
});

test("they let go of one element before they listen to the next", () => {
  const [first, second] = [new Stand(), new Stand()];
  const pusher = new Pusher(new Object3D(), first.element);
  expect(first.types).toEqual(["pointerdown"]);
  pusher.connect(second.element);
  expect([first.types, second.types]).toEqual([[], ["pointerdown"]]);
  first.dispatchEvent(new Event("pointerdown"));
  second.dispatchEvent(new Event("pointerdown"));
  expect(pusher.types).toEqual(["pointerdown"]);
  expect(pusher.domElement).toBe(second.element);
});

test("the controls that go round something are controls like all others", () => {
  const controls = new OrbitControls(new PerspectiveCamera());
  expect(controls).toBeInstanceOf(Controls);
  expect([controls.domElement, controls.enabled, controls.state]).toEqual([null, true, -1]);
  expect(controls.keys).toEqual({ LEFT: "ArrowLeft", UP: "ArrowUp", RIGHT: "ArrowRight", BOTTOM: "ArrowDown" });
  expect(new Controls(new Object3D()).keys).toEqual({});
});

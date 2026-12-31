/** What hands can do with the controls of a camera, what is said about it, and that the page is left as it was. */
import { expect, test } from "bun:test";
import { OrbitControls, TOUCH } from "../core/controls/index.ts";
import { Vector3 } from "../core/math/vector3.ts";
import { deep, flat, Hands, near, send, Stand, xyz, type Settings } from "./hands.ts";

/** Where the camera is after a pull. */
function pull(more?: Parameters<Hands["drag"]>[2], settings?: Settings): number[] {
  const hands = new Hands(deep(), settings);
  hands.drag(60, -25, more);
  return hands.where;
}
const still = new Hands().where;

test("while Control, Command or Shift is held down, the left and the right button change places", () => {
  const [round, , aside] = [0, 1, 2].map((button) => pull({ button }));
  for (const key of ["ctrlKey", "metaKey", "shiftKey"]) expect([pull({ button: 0, [key]: true }), pull({ button: 2, [key]: true })]).toEqual([aside!, round!]);
});

test("buttons, fingers and keys can be given something else to do, or nothing", () => {
  const [round, closer, aside] = [0, 1, 2].map((button) => pull({ button }));
  const mouseButtons = { LEFT: 1, MIDDLE: 2, RIGHT: 0 };
  expect([0, 1, 2].map((button) => pull({ button }, { mouseButtons }))).toEqual([closer!, aside!, round!]);
  expect([0, 1, 2].map((button) => pull({ button }, { mouseButtons: { LEFT: null } }))).toEqual([still, still, still]);
  // The fourth button of a mouse goes back in the browser.
  expect(pull({ button: 3 })).toEqual(still);
  const hands = new Hands(deep(), { touches: { ONE: TOUCH.PAN }, keys: { LEFT: "KeyA", UP: "KeyW", RIGHT: "KeyD", BOTTOM: "KeyS" } });
  hands.finger("down", 7, 500, 250);
  hands.finger("move", 7, 560, 225);
  expect(hands.where).toEqual(near(aside!));
  hands.controls.listenToKeyEvents(hands.canvas.element);
  expect([hands.key("ArrowLeft").defaultPrevented, hands.key("KeyA").defaultPrevented]).toEqual([false, true]);
});

test("turning, zooming and panning can be switched off one by one", () => {
  const off = [{ enableRotate: false }, { enableZoom: false }, { enablePan: false }];
  off.forEach((settings, button) => expect(pull({ button }, settings)).toEqual(still));
  // Also in the middle of a pull.
  const hands = new Hands();
  hands.mouse("down", 500, 250);
  hands.controls.enableRotate = false;
  hands.mouse("move", 560, 225);
  expect(hands.where).toEqual(still);
  const wheel = new Hands(deep(), { enableZoom: false });
  expect(wheel.wheel(100).defaultPrevented).toBe(false);
  expect(wheel.where).toEqual(still);
});

test("a wheel that is turned with the Control key really held down is no pinch", () => {
  const hands = new Hands();
  const zoomed = () => {
    const before = hands.controls.getDistance();
    hands.wheel(10, { ctrlKey: true });
    return hands.controls.getDistance() / before;
  };
  expect(zoomed()).toBeCloseTo(0.95 ** -1, 9);
  send(hands.page, "keydown", { key: "Control", ctrlKey: true });
  expect(zoomed()).toBeCloseTo(0.95 ** -0.1, 9);
  send(hands.page, "keyup", { key: "Control", ctrlKey: false });
  expect(zoomed()).toBeCloseTo(0.95 ** -1, 9);
  // Nobody has told it about the key while it was taken off.
  send(hands.page, "keydown", { key: "Control", ctrlKey: true });
  hands.controls.disconnect();
  hands.controls.connect(hands.canvas.element);
  expect(zoomed()).toBeCloseTo(0.95 ** -1, 9);
});

test("during a pull the wheel does nothing, and neither does a mouse that is pressed once more", () => {
  const hands = new Hands();
  hands.mouse("down", 500, 250);
  expect(hands.wheel(100).defaultPrevented).toBe(false);
  // That happens when a dialog of the browser has kept it from hearing that the button was let go.
  hands.mouse("down", 500, 250);
  hands.mouse("move", 560, 225);
  expect([hands.where, hands.said]).toEqual([near(pull()), ["start", "change"]]);
  hands.mouse("up", 560, 225);
  expect(hands.controls.state).toBe(-1);
});

test("it says when a hand begins, when the camera moves, and when the hand lets go", () => {
  const heard = (act: (hands: Hands) => void) => {
    const hands = new Hands();
    act(hands);
    return hands.said.join(" ");
  };
  expect(heard((hands) => hands.drag(60, -25))).toBe("start change end");
  expect(heard((hands) => hands.wheel(100))).toBe("start change end");
  expect(heard((hands) => hands.controls.rotateLeft(1))).toBe("change");
  expect(heard((hands) => hands.drag(60, -25, { button: 3 }))).not.toContain("start");
  expect(
    heard((hands) => {
      hands.finger("down", 7, 400, 200);
      hands.finger("down", 8, 500, 200);
      hands.finger("move", 8, 600, 200);
      hands.finger("up", 8, 600, 200);
      hands.finger("up", 7, 400, 200);
    }),
  ).toBe("start start change start end");
});

test("it goes back to where it was at the beginning, or to what has been noted down", () => {
  const hands = new Hands(flat());
  const { controls, camera, said } = hands;
  const back = () => {
    hands.drag(60, -25);
    hands.drag(60, -25, { button: 2 });
    hands.wheel(500);
    said.length = 0;
    controls.reset();
    return hands.where;
  };
  expect(back()).toEqual(near(still));
  // It is said once, when everything is in its place again.
  expect(said).toEqual(["change"]);
  controls.pan(100, 50);
  controls.dollyIn(0.5);
  controls.saveState();
  const noted = hands.where;
  expect(back()).toEqual(near(noted));
  expect(camera.zoom).toBe(2);
  // Another zoom alone makes another picture as well.
  said.length = 0;
  hands.wheel(500);
  controls.reset();
  expect([said, camera.projectionMatrix.elements[0]]).toEqual([["start", "change", "end", "change"], 0.5]);
  // A pull that is under way ends with it.
  hands.mouse("down", 500, 250);
  controls.reset();
  hands.mouse("move", 560, 225);
  expect(hands.where).toEqual(near(noted));
  // What has not run out yet does not go on afterwards.
  const soft = new Hands(deep(), { enableDamping: true });
  soft.drag(60, -25);
  soft.drag(60, -25, { button: 2 });
  soft.controls.reset();
  expect([soft.controls.update(), soft.where]).toEqual([false, near(still)]);
});

test("where a second finger has nothing to do, the first one goes on and nothing jumps", () => {
  const hands = new Hands(deep(), { enableZoom: false, enablePan: false });
  hands.finger("down", 7, 400, 200);
  hands.finger("down", 8, 600, 100);
  hands.finger("move", 7, 400, 200);
  expect(hands.where).toEqual(near(still));
  // Half as far, because it goes by the middle of the two.
  hands.finger("move", 7, 440, 200);
  expect(hands.controls.getAzimuthalAngle()).toBeCloseTo(Math.atan2(4, 5) - (2 * Math.PI * 20) / 400, 9);
  expect(hands.said).toEqual(["start", "change"]);
  const other = new Hands(deep(), { enableZoom: false, enableRotate: false, touches: { ONE: TOUCH.PAN, TWO: TOUCH.DOLLY_ROTATE } });
  other.finger("down", 7, 400, 200);
  other.finger("down", 8, 600, 100);
  other.finger("move", 7, 520, 150);
  expect(other.where).toEqual(near(pull({ button: 2 })));
});

test("two fingers may begin in the same place", () => {
  const hands = new Hands();
  for (const id of [7, 8]) hands.finger("down", id, 400, 200);
  hands.finger("move", 8, 400, 200);
  expect(hands.where).toEqual(near(still));
  hands.finger("move", 8, 410, 200);
  hands.finger("move", 8, 420, 200);
  expect(hands.controls.getDistance()).toBeCloseTo(Math.sqrt(50) / 2, 9);
});

test("a finger that is somewhere else on the page moves nothing", () => {
  const hands = new Hands();
  hands.finger("down", 7, 400, 200);
  hands.finger("move", 9, 700, 300);
  hands.finger("up", 9, 700, 300);
  expect([hands.where, hands.said]).toEqual([still, ["start"]]);
  hands.finger("move", 7, 460, 175);
  expect(hands.where).toEqual(near(pull()));
});

test("a finger and the mouse at the same time are like two fingers", () => {
  const both = (second: (hands: Hands, what: "down" | "move", x: number) => void) => {
    const hands = new Hands();
    hands.finger("down", 7, 400, 200);
    second(hands, "down", 500);
    second(hands, "move", 600);
    return hands.where;
  };
  expect(both((hands, what, x) => hands.mouse(what, x, 200))).toEqual(both((hands, what, x) => hands.finger(what, 8, x, 200)));
});

test("three fingers do nothing, and when one is lifted the other two go on", () => {
  const hands = new Hands();
  for (const id of [7, 8, 9]) hands.finger("down", id, id * 50, 200);
  hands.finger("move", 8, 500, 300);
  expect([hands.where, hands.controls.state]).toEqual([still, -1]);
  hands.finger("up", 9, 450, 200);
  hands.finger("move", 8, 500, 250);
  expect(hands.controls.getDistance()).not.toBeCloseTo(Math.sqrt(50), 2);
});

test("while it is switched off no hand moves the camera, everything is left to the page, and nothing jumps afterwards", () => {
  const hands = new Hands();
  const { controls } = hands;
  controls.listenToKeyEvents(hands.canvas.element);
  const prevented = () => [hands.wheel(100), hands.key("ArrowLeft"), send(hands.canvas, "contextmenu")].map((event) => event.defaultPrevented);
  hands.mouse("down", 500, 250);
  controls.enabled = false;
  hands.mouse("move", 700, 350);
  hands.finger("down", 7, 100, 100);
  expect([prevented(), hands.where]).toEqual([[false, false, false], still]);
  controls.enabled = true;
  hands.mouse("move", 700, 350);
  expect(hands.where).toEqual(near(still));
  hands.mouse("up", 700, 350);
  expect(prevented()).toEqual([true, true, true]);
});

test("the arrow keys move the camera only where it listens to them, and other keys belong to the page", () => {
  const hands = new Hands();
  const { controls, canvas } = hands;
  expect(hands.key("ArrowLeft").defaultPrevented).toBe(false);
  controls.listenToKeyEvents(canvas.element);
  expect(["Tab", "Space", "KeyA", "ArrowLeft"].map((code) => hands.key(code).defaultPrevented)).toEqual([false, false, false, true]);
  // It listens in one place at a time.
  controls.listenToKeyEvents(new Stand().element);
  expect(hands.key("ArrowLeft").defaultPrevented).toBe(false);
  controls.listenToKeyEvents(canvas.element);
  controls.stopListenToKeyEvents();
  expect(hands.key("ArrowLeft").defaultPrevented).toBe(false);
});

test("a pull goes on beside the element, and the mouse can be a hand that closes for it", () => {
  const hands = new Hands();
  const { canvas, controls } = hands;
  controls.cursorStyle = "grab";
  expect(canvas.style).toEqual({ touchAction: "none", cursor: "grab" });
  hands.mouse("down", 500, 250);
  expect(canvas.setPointerCapture.mock.calls).toEqual([[1]]);
  expect(canvas.style.cursor).toBe("grabbing");
  hands.mouse("up", 500, 250);
  expect(canvas.style.cursor).toBe("grab");
  controls.cursorStyle = "";
  expect(canvas.style.cursor).toBe("");
});

test("nothing of it is left on the page when it is taken off, even in the middle of a pull", () => {
  const hands = new Hands(deep(), { cursorStyle: "grab" });
  const { canvas, page, controls } = hands;
  controls.listenToKeyEvents(canvas.element);
  expect([canvas.types.length, page.types.length]).toEqual([5, 2]);
  hands.mouse("down", 500, 250);
  expect(page.types).toEqual(["keydown", "keyup", "pointermove", "pointerup"]);
  controls.dispose();
  expect([canvas.types, page.types, canvas.style, controls.state]).toEqual([[], [], { touchAction: "", cursor: "" }, -1]);
  hands.drag(60, -25);
  hands.wheel(100);
  expect(hands.where).toEqual(still);
  // It can go to another element, and takes nothing along.
  const other = new Stand();
  controls.connect(other.element);
  expect(other.style).toEqual({ touchAction: "none", cursor: "grab" });
  controls.connect(canvas.element);
  expect([other.types, other.ownerDocument.types, other.style]).toEqual([[], [], { touchAction: "", cursor: "" }]);
  hands.drag(60, -25);
  expect(hands.where).toEqual(near(pull()));
});

test("without an element it can be used all the same, only not for what is measured in pixels", () => {
  const camera = deep();
  camera.position.set(4, 3, 5);
  const controls = new OrbitControls(camera);
  controls.cursorStyle = "grab";
  controls.pan(100, 50);
  expect(xyz(camera.position)).toEqual(near([4, 3, 5]));
  controls.dollyIn(2);
  controls.rotateLeft(Math.PI);
  expect(xyz(camera.position)).toEqual(near([-8, 6, -10]));
  controls.dispose();
  // An element that is not shown has no pixels either.
  const hands = new Hands();
  hands.canvas.clientHeight = 0;
  hands.drag(60, -25);
  hands.drag(60, -25, { button: 2 });
  expect(hands.where).toEqual(near(still));
});

test("panning goes along the picture as the camera sees it now, not as it was last drawn", () => {
  const camera = deep();
  camera.position.set(8, 0, 0);
  const controls = new OrbitControls(camera, new Stand().element);
  // Seen from +x, the right is towards −z. What is seen goes to the right, so the camera goes to the left.
  controls.pan(100, 0);
  const { x, y, z } = controls.target;
  expect([x, y]).toEqual(near([0, 0]));
  expect(z).toBeCloseTo((2 * 8 * Math.tan(Math.PI / 7.2) * 100) / 400, 9);
});

test("no pull is quick enough to get past a limit to the side", () => {
  const ends = (minAzimuthAngle: number, maxAzimuthAngle: number) => {
    const hands = new Hands(deep(), { minAzimuthAngle, maxAzimuthAngle });
    return [-380, -200, 380].map((x) => {
      hands.drag(x, 0);
      return hands.controls.getAzimuthalAngle();
    });
  };
  // Between each two of them, angles begin again.
  const four = 4 - 2 * Math.PI;
  expect([ends(3, 4), ends(-1, 4), ends(-4, -3)]).toEqual([near([four, four, 3]), near([four, four, -1]), near([-3, -3, -four])]);
});

test("a camera that rests is at rest, also when it is as far away as it may be", () => {
  for (let i = 1; i <= 100; i++) {
    const { camera, controls, said } = new Hands();
    camera.position.set(i, 100 / i, i % 7);
    controls.minDistance = controls.maxDistance = 5 + i / 7;
    expect(controls.update()).toBe(true);
    expect([controls.update(), controls.update(), said]).toEqual([false, false, ["change"]]);
  }
});

test("who hears of a change can call `update`", () => {
  const { controls } = new Hands();
  const answers: boolean[] = [];
  controls.addEventListener("change", () => answers.push(controls.update()));
  controls.rotateLeft(1);
  controls.pan(100, 50);
  expect(answers).toEqual([false, false]);
});

test("a zoom is told however small it is", () => {
  for (const zoomToCursor of [false, true]) {
    const hands = new Hands(deep(), { zoomToCursor });
    hands.wheel(0.001);
    expect(hands.said).toEqual(["start", "change", "end"]);
  }
});

test("the target can be moved by somebody else, and the camera turns towards it", () => {
  const { camera, controls } = new Hands();
  controls.target.set(4, 3, 0);
  expect(controls.update()).toBe(true);
  expect([...xyz(camera.position), ...xyz(camera.getWorldDirection(new Vector3()))]).toEqual(near([4, 3, 5, 0, 0, -1]));
  // Now it only comes closer, and the camera stays as it is.
  controls.target.set(4, 3, 2);
  expect([controls.update(), controls.update()]).toEqual([true, false]);
  // An axis can be changed as well.
  camera.up.set(1, 0, 0);
  expect(controls.update()).toBe(true);
  expect(controls.getPolarAngle()).toBeCloseTo(Math.PI / 2, 9);
});

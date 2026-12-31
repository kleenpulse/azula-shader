/** Where a camera goes that is led by hand. The numbers in these tests were worked out with three.js r188. */
import { expect, test } from "bun:test";
import { MOUSE, TOUCH } from "../core/controls/index.ts";
import { Vector3 } from "../core/math/vector3.ts";
import { deep, flat, Hands, near, xyz, type Camera, type Settings } from "./hands.ts";

test("the camera looks at the target at once, and all settings begin as in three.js", () => {
  const { camera, controls } = new Hands();
  expect(xyz(camera.getWorldDirection(new Vector3()))).toEqual(near([-4, -3, -5].map((x) => x / Math.sqrt(50))));
  expect([controls.getDistance(), controls.getPolarAngle(), controls.getAzimuthalAngle()]).toEqual(
    near([Math.sqrt(50), Math.acos(3 / Math.sqrt(50)), Math.atan2(4, 5)]),
  );
  expect(controls).toMatchObject({
    ...{ enabled: true, enableDamping: false, enableRotate: true, enableZoom: true, enablePan: true, autoRotate: false },
    ...{ dampingFactor: 0.05, rotateSpeed: 1, zoomSpeed: 1, panSpeed: 1, keyRotateSpeed: 1, keyPanSpeed: 7, autoRotateSpeed: 2 },
    ...{ minDistance: 0, maxDistance: Infinity, minZoom: 0, maxZoom: Infinity, minTargetRadius: 0, maxTargetRadius: Infinity },
    ...{ minPolarAngle: 0, maxPolarAngle: Math.PI, minAzimuthAngle: -Infinity, maxAzimuthAngle: Infinity },
    ...{ screenSpacePanning: true, zoomToCursor: false, cursorStyle: "", state: -1 },
    keys: { LEFT: "ArrowLeft", UP: "ArrowUp", RIGHT: "ArrowRight", BOTTOM: "ArrowDown" },
    mouseButtons: { LEFT: MOUSE.ROTATE, MIDDLE: MOUSE.DOLLY, RIGHT: MOUSE.PAN },
    touches: { ONE: TOUCH.ROTATE, TWO: TOUCH.DOLLY_PAN },
  });
});

test("the left button goes round, the middle one zooms, and the right one pans", () => {
  const pull = (camera: Camera, button: number, settings?: Settings) => {
    const hands = new Hands(camera, settings);
    hands.drag(60, -25, { button });
    return hands.where;
  };
  expect([0, 1, 2].map((button) => pull(deep(), button))).toEqual([
    near([-1.868716404485, 0.321269036493, 6.812098443637, 0, 0, 0, 1]),
    near([3.949034179606, 2.961775634704, 4.936292724507, 0, 0, 0, 1]),
    near([3.336811537101, 2.626771766496, 5.754487710422, -0.663188462899, -0.373228233504, 0.754487710422, 1]),
  ]);
  expect([0, 1, 2].map((button) => pull(flat(), button))).toEqual([
    near([-1.868716404485, 0.321269036493, 6.812098443637, 0, 0, 0, 1]),
    near([4, 3, 5, 0, 0, 0, 1.01290589498]),
    near([3.597737629979, 2.773615371547, 5.457640673089, -0.402262370021, -0.226384628453, 0.457640673089, 1]),
  ]);
  const speeds = { rotateSpeed: 0.5, zoomSpeed: 3, panSpeed: 0.2 };
  expect([0, 1, 2].map((button) => pull(deep(), button, speeds))).toEqual([
    near([1.387491799114, 1.69316827182, 6.723693011336, 0, 0, 0, 1]),
    near([3.849042400924, 2.886781800693, 4.811303001155, 0, 0, 0, 1]),
    near([3.86736230742, 2.925354353299, 5.150897542084, -0.13263769258, -0.074645646701, 0.150897542084, 1]),
  ]);
  // Over a map, the height stays as it is.
  expect([deep(), flat()].map((camera) => pull(camera, 2, { screenSpacePanning: false, panSpeed: 2 }))).toEqual([
    near([2.970098673791, 3, 6.879569920331, -1.029901326209, 0, 1.879569920331, 1]),
    near([3.375304952446, 3, 6.140068461787, -0.624695047554, 0, 1.140068461787, 1]),
  ]);
});

test("one finger goes round, two pan and zoom, and the one that stays goes round again", () => {
  const touch = (camera: Camera, settings?: Settings) => {
    const hands = new Hands(camera, settings);
    const rows: number[][] = [];
    hands.finger("down", 7, 400, 200);
    hands.finger("move", 7, 430, 190);
    rows.push(hands.where);
    hands.draw();
    hands.finger("down", 8, 520, 260);
    hands.finger("move", 7, 380, 180);
    hands.draw();
    hands.finger("move", 8, 560, 300);
    rows.push(hands.where);
    hands.draw();
    hands.finger("up", 7, 380, 180);
    hands.finger("move", 8, 500, 250);
    rows.push(hands.where);
    hands.finger("up", 8, 500, 250);
    hands.finger("move", 8, 0, 0);
    expect(hands.where).toEqual(rows[2]!);
    return rows;
  };
  expect(touch(deep())).toEqual([
    near([1.372987781313, 1.961395707116, 6.653407505367, 0, 0, 0, 1]),
    near([0.890492710783, 1.178553397825, 3.429531203369, 0.166864612695, 0.144807093264, -0.077122449668, 1]),
    near([3.139641541352, -1.656047088169, 1.26764906942, 0.166864612695, 0.144807093264, -0.077122449668, 1]),
  ]);
  expect(touch(flat())).toEqual([
    near([1.372987781313, 1.961395707116, 6.653407505367, 0, 0, 0, 1]),
    near([1.47420087281, 2.049229630339, 6.60662825464, 0.101213091497, 0.087833923222, -0.046779250727, 1.897366596101]),
    near([5.741660733591, -3.329046645077, 2.504745308978, 0.101213091497, 0.087833923222, -0.046779250727, 1.897366596101]),
  ]);
  expect(touch(deep(), { touches: { ONE: TOUCH.PAN, TWO: TOUCH.DOLLY_ROTATE }, zoomSpeed: 2 })).toEqual([
    near([3.657482015375, 2.850708706598, 5.363589163741, -0.342517984625, -0.149291293402, 0.363589163741, 1]),
    near([0.707451801823, 1.07623354788, 1.483266350391, -0.342517984625, -0.149291293402, 0.363589163741, 1]),
    near([1.005612361874, 0.897292216016, 1.399525667496, -0.044357424574, -0.328232625266, 0.279848480846, 1]),
  ]);
});

test("the arrow keys pan, and with Shift they turn", () => {
  const type = (code: string, shiftKey: boolean) => {
    const hands = new Hands();
    hands.controls.listenToKeyEvents(hands.canvas.element);
    hands.key(code, { shiftKey });
    return hands.where;
  };
  const arrows = ["ArrowLeft", "ArrowUp", "ArrowRight", "ArrowDown"];
  expect(arrows.map((code) => type(code, false))).toEqual([
    near([3.909883633957, 3, 5.072093092835, -0.090116366043, 0, 0.072093092835, 1]),
    near([3.969413491108, 3.104503905381, 4.961766863885, -0.030586508892, 0.104503905381, -0.038233136115, 1]),
    near([4.090116366043, 3, 4.927906907165, 0.090116366043, 0, -0.072093092835, 1]),
    near([4.030586508892, 2.895496094619, 5.038233136115, 0.030586508892, -0.104503905381, 0.038233136115, 1]),
  ]);
  expect(arrows.map((code) => type(code, true))).toEqual([
    near([3.920969943368, 3, 5.062212431656, 0, 0, 0, 1]),
    near([3.970069679921, 3.100205801629, 4.962587099902, 0, 0, 0, 1]),
    near([4.078043116486, 3, 4.936553893161, 0, 0, 0, 1]),
    near([4.028943379932, 2.899053993261, 5.036179224915, 0, 0, 0, 1]),
  ]);
});

test("a wheel can count in pixels, in lines and in pages, and a pinch on a touchpad counts ten times", () => {
  const away = (...what: Parameters<Hands["wheel"]>) => {
    const hands = new Hands();
    hands.wheel(...what);
    return hands.controls.getDistance() / Math.sqrt(50);
  };
  const far = (pixels: number) => 0.95 ** (-pixels / 100);
  expect([away(100), away(-100), away(3, { deltaMode: 1 }), away(1, { deltaMode: 2 }), away(4, { ctrlKey: true })]).toEqual(
    near([far(100), far(-100), far(48), far(100), far(40)]),
  );
});

test("the wheel can go towards what is under the mouse", () => {
  const seen = (hands: Hands, place: Vector3) => {
    hands.draw();
    return xyz(place.clone().project(hands.camera)).slice(0, 2);
  };
  const zoom = (camera: Camera, settings?: Settings) => {
    const hands = new Hands(camera, { zoomToCursor: true, ...settings });
    // Somewhere on the way to what is under the mouse, which is still there afterwards.
    const place = new Vector3(0.5, 0.5, 0.9).unproject(camera);
    hands.wheel(-300, { clientX: 700, clientY: 150 });
    expect([...seen(hands, place), ...seen(hands, hands.controls.target)]).toEqual(near([0.5, 0.5, 0, 0]));
    return hands.where;
  };
  expect([zoom(deep()), zoom(flat()), zoom(deep(), { screenSpacePanning: false }), zoom(flat(), { screenSpacePanning: false })]).toEqual([
    near([3.764488986514, 2.809399522044, 4.03807456028, 0.334988986514, 0.237274522044, -0.24880043972, 1]),
    near([4.184942116518, 3.129152430533, 4.774554848466, 0.184942116518, 0.129152430533, -0.225445151534, 1.166350779997]),
    // Over a map, the target stays on the ground.
    near([3.764488986514, 2.809399522044, 4.03807456028, 0.018622957122, 0, -0.64425797646, 1]),
    near([4.184942116518, 3.129152430533, 4.774554848466, 0.012738875808, 0, -0.440699202422, 1.166350779997]),
  ]);
  // So does the middle button, towards the place where it was pressed.
  const hands = new Hands(deep(), { zoomToCursor: true });
  hands.mouse("down", 700, 150, { button: 1 });
  hands.mouse("move", 700, 100);
  hands.draw();
  hands.mouse("move", 720, 60);
  expect(hands.where).toEqual(near([3.925504017547, 2.939709953895, 4.695727262952, 0.105962491061, 0.07505380903, -0.078699645156, 1]));
  // Two turns of the wheel may come before the next picture is drawn.
  const quick = new Hands(deep(), { zoomToCursor: true });
  for (const clientX of [700, 700]) quick.wheel(-300, { clientX, clientY: 150 });
  expect(quick.where).toEqual(near([3.562567731327, 2.645983437257, 3.213343736401, 0.622200168827, 0.440707765382, -0.462115716724, 1]));
  // A program that zooms afterwards goes straight towards the target.
  quick.controls.dollyIn(0.5);
  expect(quick.where.slice(3)).toEqual(near([0.622200168827, 0.440707765382, -0.462115716724, 1]));
});

test("a pinch can go towards what is between the fingers", () => {
  const pinch = (camera: Camera, settings?: Settings) => {
    const hands = new Hands(camera, { zoomToCursor: true, ...settings });
    hands.finger("down", 7, 650, 150);
    hands.finger("down", 8, 750, 150);
    hands.finger("move", 7, 600, 160);
    hands.finger("move", 8, 820, 140);
    return hands.where;
  };
  expect([pinch(deep()), pinch(flat()), pinch(deep(), { touches: { ONE: TOUCH.ROTATE, TWO: TOUCH.DOLLY_ROTATE } })]).toEqual([
    near([3.034368612006, 2.263115691597, 1.309755477174, 1.223653691156, 0.90507950096, -0.953638173889, 1]),
    near([4.674364291149, 3.495620489222, 4.163136273547, 0.674364291149, 0.495620489222, -0.836863726453, 2.209072203437]),
    near([2.426851182661, 2.299995972785, 1.276920509752, 0.992501942175, 0.941959782147, -1.241865229564, 1]),
  ]);
});

test("over a map, a camera that looks to the horizon keeps its target and turns towards it", () => {
  const hands = new Hands(deep(), { zoomToCursor: true, screenSpacePanning: false });
  hands.camera.position.set(8, 0.5, 0);
  hands.controls.update();
  hands.draw();
  hands.wheel(-300, { clientX: 700, clientY: 150 });
  const place = [6.973500951476, 0.67265997232, -0.472709963924];
  expect(hands.where).toEqual(near([...place, 0, 0, 0, 1]));
  expect(xyz(hands.camera.getWorldDirection(new Vector3()))).toEqual(near(place.map((x) => -x / Math.hypot(...place))));
});

test("a program can move the camera in the same ways", () => {
  const after = (act: (controls: Hands["controls"]) => void) => {
    const hands = new Hands();
    act(hands.controls);
    return hands.where;
  };
  expect([after((c) => c.rotateLeft(0.5)), after((c) => c.rotateUp(0.3)), after((c) => c.pan(80, 40))]).toEqual([
    near([1.11320255454, 3, 6.305614963869, 0, 0, 0, 1]),
    near([3.267515927842, 4.758262065301, 4.084394909802, 0, 0, 0, 1]),
    near([2.795318622979, 3.597165173607, 5.605445997453, -1.204681377021, 0.597165173607, 0.605445997453, 1]),
  ]);
  expect([after((c) => c.dollyIn(0.5)), after((c) => c.dollyOut(0.5))]).toEqual([near([2, 1.5, 2.5, 0, 0, 0, 1]), near([8, 6, 10, 0, 0, 0, 1])]);
});

test("the camera goes no farther than it may", () => {
  const after = (settings: Settings, act: (controls: Hands["controls"]) => void) => {
    const { controls } = new Hands(deep(), settings);
    act(controls);
    return [controls.getDistance(), controls.getPolarAngle(), controls.getAzimuthalAngle(), ...xyz(controls.target)];
  };
  const [distance, polar, azimuth] = [Math.sqrt(50), 1.132647296211, 0.674740942224];
  expect([after({ minDistance: 6 }, (c) => c.dollyIn(0.1)), after({ maxDistance: 9 }, (c) => c.dollyOut(0.1))]).toEqual([
    near([6, polar, azimuth, 0, 0, 0]),
    near([9, polar, azimuth, 0, 0, 0]),
  ]);
  expect([after({ minPolarAngle: 1 }, (c) => c.rotateUp(2)), after({ maxPolarAngle: 1.5 }, (c) => c.rotateUp(-2))]).toEqual([
    near([distance, 1, azimuth, 0, 0, 0]),
    near([distance, 1.5, azimuth, 0, 0, 0]),
  ]);
  // Straight above the target it could not tell which way is right.
  expect([after({}, (c) => c.rotateUp(3))[1], after({}, (c) => c.rotateUp(-3))[1]]).toEqual(near([1e-6, Math.PI - 1e-6]));
  const side = (minAzimuthAngle: number, maxAzimuthAngle: number, left: number, from = azimuth) => {
    const { camera, controls } = new Hands();
    camera.position.set(Math.sin(from), 0, Math.cos(from));
    Object.assign(controls, { minAzimuthAngle, maxAzimuthAngle }).update();
    controls.rotateLeft(left);
    return Math.atan2(camera.position.x, camera.position.z);
  };
  // From 3 to 4 leads through the place where angles begin again. One limit alone is none.
  expect([side(0, 1, 2), side(0, 1, -2), side(3, 4, 1), side(3, 4, -1), side(1, Infinity, 2)]).toEqual(near([0, 1, 3, 4 - 2 * Math.PI, azimuth - 2]));
  // From somewhere else, it goes to the one that is closer.
  expect([side(3, 4, 0, 0.2), side(3, 4, 0, 0.5), side(-4, -3, 0, 0.2), side(-4, -3, 0, -0.5)]).toEqual(near([4 - 2 * Math.PI, 3, 2 * Math.PI - 4, -3]));
  expect([after({ maxTargetRadius: 1 }, (c) => c.pan(300, 0)), after({ minTargetRadius: 1, cursor: new Vector3(0, 1.5, 0) }, (c) => c.pan(0, 60))]).toEqual([
    near([distance, polar, azimuth, -0.780868809443, 0, 0.624695047554]),
    near([distance, polar, azimuth, -0.35635625078, 0.678666513995, -0.445445313475]),
  ]);
  const enlarged = (settings: Settings, delta: number) => {
    const hands = new Hands(flat(), settings);
    hands.wheel(delta);
    return [hands.camera.zoom, hands.controls.getDistance()];
  };
  expect([enlarged({ maxZoom: 1.2 }, -900), enlarged({ minZoom: 0.8 }, 900), enlarged({ maxDistance: 5 }, 100)]).toEqual([
    near([1.2, distance]),
    near([0.8, distance]),
    near([0.95, 5]),
  ]);
  const towards = (settings: Settings, delta: number) => {
    const hands = new Hands(deep(), { zoomToCursor: true, ...settings });
    hands.wheel(delta, { clientX: 700, clientY: 150 });
    return hands.where;
  };
  expect([towards({ minDistance: 6 }, -900), towards({ maxDistance: 9 }, 900)]).toEqual([
    near([3.749880512744, 2.797576796467, 3.978407446004, 0.355767963049, 0.251992384196, -0.264233241116, 1]),
    near([4.450450965385, 3.364552672197, 6.839830063729, -0.640717859158, -0.45382394621, 0.47586903305, 1]),
  ]);
});

test("a camera that stands in its target looks down on it, and gets out as soon as it has to", () => {
  const { camera, controls } = new Hands();
  camera.position.set(0, 0, 0);
  controls.update();
  expect([...xyz(camera.position), controls.getPolarAngle(), controls.getAzimuthalAngle()]).toEqual(near([0, 0, 0, 1e-6, 0]));
  controls.minDistance = 2;
  controls.update();
  expect(xyz(camera.position)).toEqual(near([0, 2, 2e-6]));
});

test("with damping, every movement runs out softly", () => {
  const hands = new Hands(deep(), { enableDamping: true, dampingFactor: 0.25 });
  hands.drag(40, 0);
  const rows = [hands.where];
  hands.draw();
  hands.drag(20, 10, { button: 2 });
  rows.push(hands.where);
  let pictures = 0;
  while (hands.controls.update()) pictures++;
  rows.push(hands.where, [pictures]);
  expect(rows).toEqual([
    near([3.168581037179, 3, 5.564179563137, 0, 0, 0, 1]),
    near([2.412333548306, 3.03732282335, 5.92363412334, -0.080285148184, 0.03732282335, 0.025596141612, 1]),
    near([-0.021488943949, 3.149178945215, 6.498427721762, -0.320898920482, 0.149178945215, 0.102307517611, 1]),
    [23],
  ]);
});

test("the camera can go round by itself, as fast on every screen if it is told the time", () => {
  const turned = (settings: Settings, deltaTime?: number) => {
    const { controls } = new Hands(deep(), { autoRotate: true, ...settings });
    const before = controls.getAzimuthalAngle();
    controls.update(deltaTime);
    return controls.getAzimuthalAngle() - before;
  };
  expect([turned({}), turned({}, 0.5), turned({ autoRotateSpeed: -4 }, 0.5), turned({}, 0)]).toEqual(near([-Math.PI / 900, -Math.PI / 30, Math.PI / 15, 0]));
  // Not while a hand holds it.
  const hands = new Hands(deep(), { autoRotate: true });
  hands.mouse("down", 500, 250);
  expect(hands.controls.update(1)).toBe(false);
  hands.mouse("up", 500, 250);
  expect(hands.controls.update(1)).toBe(true);
});

test("up can be another way", () => {
  const camera = deep();
  camera.up.set(0, 0, 1);
  const hands = new Hands(camera);
  expect([hands.controls.getPolarAngle(), hands.controls.getAzimuthalAngle()]).toEqual(near([Math.PI / 4, 2.214297435588]));
  hands.drag(60, -25);
  expect(hands.where).toEqual(near([6.243008696201, -1.924191245386, 2.705980500731, 0, 0, 0, 1]));
});

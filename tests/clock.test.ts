/** Time as a scene sees it. The clock of the page is moved by hand here. */
import { afterAll, beforeEach, expect, spyOn, test } from "bun:test";
import { Clock, Timer } from "../core/clock.ts";

let now = 0;
const clockOfPage = spyOn(performance, "now").mockImplementation(() => now);
beforeEach(() => void (now = 1000));
afterAll(() => clockOfPage.mockRestore());

test("a clock starts when it is asked for the first time", () => {
  const clock = new Clock();
  expect([clock.running, clock.getDelta(), clock.running, clock.startTime]).toEqual([false, 0, true, 1000]);
  now = 1250;
  expect(clock.getDelta()).toBe(0.25);
  now = 1750;
  expect([clock.getElapsedTime(), clock.getDelta(), clock.elapsedTime, clock.oldTime]).toEqual([0.75, 0, 0.75, 1750]);
});

test("a clock that shall not start by itself waits for `start`", () => {
  const clock = new Clock(false);
  now = 2000;
  expect([clock.getElapsedTime(), clock.running]).toEqual([0, false]);
  clock.start();
  now = 4500;
  clock.stop();
  now = 9000;
  expect([clock.getDelta(), clock.getElapsedTime(), clock.running]).toEqual([0, 2.5, false]);
  clock.start();
  expect([clock.getElapsedTime(), clock.running]).toEqual([0, true]);
});

test("a stopped clock does not start again when it is asked", () => {
  const clock = new Clock();
  clock.start();
  clock.stop();
  now = 5000;
  expect([clock.getDelta(), clock.running, clock.autoStart]).toEqual([0, false, false]);
});

test("a timer tells everybody the same until the next picture", () => {
  const timer = new Timer();
  now = 1500;
  expect([timer.getDelta(), timer.getElapsed()]).toEqual([0, 0]);
  expect(timer.update()).toBe(timer);
  now = 1700;
  expect([timer.getDelta(), timer.getDelta(), timer.getElapsed()]).toEqual([0.5, 0.5, 0.5]);
  timer.update(1750);
  expect([timer.getDelta(), timer.getElapsed()]).toEqual([0.25, 0.75]);
});

test("a timer can run faster or slower than time does, and can forget what has gone by", () => {
  const timer = new Timer();
  expect([timer.getTimescale(), timer.setTimescale(0.5).getTimescale()]).toEqual([1, 0.5]);
  timer.update(3000);
  expect([timer.getDelta(), timer.getElapsed()]).toEqual([1, 1]);
  timer.setTimescale(2).update(3500);
  expect([timer.getDelta(), timer.getElapsed()]).toEqual([1, 2]);
  now = 8000;
  timer.reset().update(8250);
  expect([timer.getDelta(), timer.getElapsed()]).toEqual([0.5, 2.5]);
});

test("a timer stands still while nobody sees the page", () => {
  const page = Object.assign(new EventTarget(), { hidden: false });
  const turn = (hidden: boolean) => {
    page.hidden = hidden;
    page.dispatchEvent(new Event("visibilitychange"));
  };
  const timer = new Timer();
  timer.connect(page as unknown as Document);
  timer.update(2000);
  turn(true);
  timer.update((now = 60_000));
  expect([timer.getDelta(), timer.getElapsed()]).toEqual([0, 1]);
  now = 90_000;
  turn(false);
  timer.update(90_250);
  expect([timer.getDelta(), timer.getElapsed()]).toEqual([0.25, 1.25]);
  // Once it is on its own again, it does not care.
  timer.dispose();
  turn(true);
  timer.update(91_250);
  expect(timer.getDelta()).toBe(1);
});

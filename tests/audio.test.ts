/** Sounds: when they play and from where in the file, what they go through, and how the browser learns where they are. */
import { afterAll, beforeEach, expect, spyOn, test } from "bun:test";
import { Audio, AudioAnalyser, AudioContext, AudioListener, PositionalAudio } from "../core/audio/index.ts";
import { AudioLoader } from "../core/loaders/index.ts";
import { PerspectiveCamera } from "../core/objects/camera.ts";
import { Group } from "../core/objects/group.ts";
import { Scene } from "../core/objects/scene.ts";
import { Sounds, Station, ways, type Gain, type Panner } from "./sounds.ts";

const warned = spyOn(console, "warn");
let sounds: Sounds;
let listener: AudioListener;
beforeEach(() => {
  warned.mockClear().mockImplementation(() => {});
  sounds = new Sounds();
  AudioContext.setContext(sounds as never);
  listener = new AudioListener();
});
afterAll(() => {
  warned.mockRestore();
  AudioContext.setContext(undefined);
});

const station = (name: string) => new Station(name) as Station & AudioNode;
/** A sound of ten seconds. */
const song = () => new Audio(listener).setBuffer({ duration: 10 } as AudioBuffer);
/** Lets time pass. */
const wait = (seconds: number) => void (sounds.currentTime += seconds);

test("a context is only made when somebody needs it, and there is one for everything", () => {
  AudioContext.setContext(undefined);
  expect(() => AudioContext.getContext()).toThrow("this is not a browser");
  expect(() => new AudioListener()).toThrow("this is not a browser");
  let made = 0;
  class Native extends Sounds {
    number = ++made;
  }
  Object.assign(globalThis, { webkitAudioContext: Native });
  try {
    expect(AudioContext.getContext()).toBeInstanceOf(Native);
    expect(new AudioListener().context).toBe(AudioContext.getContext());
    expect(made).toBe(1);
  } finally {
    Reflect.deleteProperty(globalThis, "webkitAudioContext");
  }
});

test("a sound flows through its filters to the listener, and from there to the speakers", () => {
  const sound = song().play();
  expect(ways(sounds.last)).toEqual(["player > gain > gain > speakers"]);
  sound.setFilters([station("deep"), station("echo")]);
  expect(ways(sounds.last)).toEqual(["player > deep > echo > gain > gain > speakers"]);
  expect(sound.getFilters()).toHaveLength(2);
  sound.setFilter(station("high"));
  expect(sound.getFilter()).toHaveProperty("name", "high");
  expect(ways(sounds.last)).toEqual(["player > high > gain > gain > speakers"]);
  sound.setFilter();
  expect(sound.getFilter()).toBeUndefined();
  expect(ways(sounds.last)).toEqual(["player > gain > gain > speakers"]);
  // Twice is not an error, though it is one for the browser.
  sound.disconnect().disconnect();
  expect(ways(sounds.last)).toEqual(["player"]);
});

test("the listener has a filter for everything, and says how loud everything is", () => {
  const gain = listener.getInput() as unknown as Gain;
  listener.setFilter(station("hall"));
  listener.setFilter(station("cave"));
  expect(listener.getFilter()).toHaveProperty("name", "cave");
  expect(ways(gain)).toEqual(["gain > cave > speakers"]);
  listener.removeFilter().removeFilter();
  expect(listener.getFilter()).toBeNull();
  expect(ways(gain)).toEqual(["gain > speakers"]);
  expect(listener.setMasterVolume(0.3).getMasterVolume()).toBe(0.3);
});

test("a sound begins at its offset, goes on where it was paused, and begins anew when it was stopped", () => {
  const sound = song();
  sound.offset = 2;
  sound.play();
  expect(sounds.last.started).toEqual([0, 2, undefined]);
  wait(3);
  sound.pause();
  expect([sound.isPlaying, sounds.last.stopped]).toEqual([false, undefined]);
  wait(20);
  sound.play(1);
  expect(sounds.last.started).toEqual([24, 5, undefined]);
  wait(0.5);
  // It has not begun yet.
  sound.pause().play();
  expect(sounds.last.started).toEqual([23.5, 5, undefined]);
  sound.stop(2).play();
  expect(sounds.players.at(-2)!.stopped).toBe(25.5);
  expect(sounds.last.started).toEqual([23.5, 2, undefined]);
});

test("how fast it was heard is counted for each stretch by itself, a higher tone among it", () => {
  const sound = song().play();
  wait(1);
  sound.setPlaybackRate(2);
  wait(1);
  // An octave higher is twice as fast again.
  sound.setDetune(1200);
  wait(1);
  sound.pause().play();
  expect(sounds.last.started[1]).toBeCloseTo(1 + 2 + 4, 10);
  expect([sounds.last.playbackRate.value, sounds.last.detune.value]).toEqual([2, 1200]);
  expect([sound.getPlaybackRate(), sound.getDetune()]).toEqual([2, 1200]);
});

test("a sound with a duration is over after so many seconds, with pauses in between or without", () => {
  const sound = song();
  sound.duration = 4;
  sound.play();
  expect(sounds.last.started).toEqual([0, 0, 4]);
  wait(3);
  sound.pause().play();
  expect(sounds.last.started).toEqual([3, 3, 1]);
});

test("a loop goes on where it was, in the whole of it or in the part that it repeats", () => {
  const sound = song().setLoop(true).play();
  wait(23);
  sound.pause().play();
  expect(sounds.last.started[1]).toBe(3);
  sound.stop().setLoopStart(4).setLoopEnd(7).play();
  // Seven seconds until it comes to the end of the part, and then two within it.
  wait(9);
  sound.pause().play();
  expect(sounds.last).toMatchObject({ loop: true, loopStart: 4, loopEnd: 7 });
  expect(sounds.last.started[1]).toBe(6);
  expect(sound.getLoop()).toBe(true);
  sound.setLoop(false);
  expect(sounds.last.loop).toBe(false);
});

test("it is over when the browser says so, and can be played again", () => {
  const sound = song().play();
  sound.play();
  expect(warned.mock.calls.flat().join()).toContain("playing already");
  wait(10);
  sounds.last.onended!();
  expect(sound.isPlaying).toBe(false);
  sound.play();
  expect(sounds.last.started).toEqual([10, 0, undefined]);
  // What was stopped by hand does not end by itself later on.
  sound.stop();
  expect(sounds.last.onended).toBeNull();
});

test("a sound that starts by itself does so as soon as it has something to play", () => {
  const sound = new Audio(listener);
  sound.autoplay = true;
  expect(sound.isPlaying).toBe(false);
  expect(sound.setBuffer({ duration: 1 } as AudioBuffer).isPlaying).toBe(true);
});

test("a video, a microphone and nodes of your own decide by themselves when they sound", () => {
  const film = new Audio(listener).setMediaElementSource({ name: "film" } as unknown as HTMLMediaElement);
  const voice = new Audio(listener).setMediaStreamSource({ name: "voice" } as unknown as MediaStream);
  const own = new Audio(listener).setNodeSource(station("own"));
  expect([film, voice, own].map(({ source }) => ways(source as never))).toEqual([
    ["film > gain > gain > speakers"],
    ["voice > gain > gain > speakers"],
    ["own > gain > gain > speakers"],
  ]);
  expect([film.sourceType, voice.sourceType, own.sourceType]).toEqual(["mediaNode", "mediaStreamNode", "audioNode"]);
  film.play().pause().stop().setPlaybackRate(3).setLoop(true);
  expect([film.isPlaying, film.playbackRate, film.getLoop()]).toEqual([false, 1, false]);
  expect(warned).toHaveBeenCalledTimes(6);
});

test("a copy sounds like the first one, as loud and from as far away", () => {
  const sound = new PositionalAudio(listener).setBuffer({ duration: 10 } as AudioBuffer);
  sound.setRefDistance(5).setRolloffFactor(2).setDistanceModel("linear").setMaxDistance(50).setDirectionalCone(40, 90, 0.2).setVolume(0.4);
  sound.setLoop(true).setLoopEnd(3).setPlaybackRate(1.5).setDetune(100).setFilter(station("deep"));
  sound.name = "engine";
  const again = sound.clone();
  expect(again).toBeInstanceOf(PositionalAudio);
  expect(again).toMatchObject({ name: "engine", loop: true, loopEnd: 3, playbackRate: 1.5, detune: 100, buffer: sound.buffer, sourceType: "buffer" });
  expect([again.getVolume(), again.getRefDistance(), again.getRolloffFactor()]).toEqual([0.4, 5, 2]);
  expect([again.getDistanceModel(), again.getMaxDistance()]).toEqual(["linear", 50]);
  expect(again.panner).toMatchObject({ coneInnerAngle: 40, coneOuterAngle: 90, coneOuterGain: 0.2, panningModel: "HRTF" });
  expect(again.getFilters()).toEqual(sound.getFilters());
  expect(again.getFilters()).not.toBe(sound.getFilters());
  // One that has nothing to play yet can be copied, too.
  expect(new Audio(listener).clone().sourceType).toBe("empty");
  expect(warned).not.toHaveBeenCalled();
  const film = new Audio(listener).setMediaElementSource({ name: "film" } as unknown as HTMLMediaElement);
  expect(film.clone().source).toBeNull();
  expect(warned.mock.calls.flat().join()).toContain("This copy stays silent");
});

test("the browser learns where the ears and the sounds are when the scene moves them", () => {
  const scene = new Scene();
  const camera = new PerspectiveCamera();
  const car = new Group();
  const horn = new PositionalAudio(listener).setBuffer({ duration: 10 } as AudioBuffer).play();
  const quiet = new PositionalAudio(listener).setBuffer({ duration: 10 } as AudioBuffer);
  scene.add(camera.add(listener), car.add(horn, quiet));
  camera.position.set(1, 2, 3);
  camera.rotation.y = Math.PI / 2;
  car.position.set(4, 5, 6);
  car.rotation.y = -Math.PI / 2;
  wait(7);
  scene.updateMatrixWorld();
  const numbers = (values: object, ...names: string[]) =>
    names.map((name) => Math.round((values as Record<string, { value: number }>)[name]!.value * 1e6) / 1e6 + 0);
  expect(numbers(sounds.listener, "positionX", "positionY", "positionZ")).toEqual([1, 2, 3]);
  expect(numbers(sounds.listener, "forwardX", "forwardY", "forwardZ")).toEqual([-1, 0, 0]);
  expect(numbers(sounds.listener, "upX", "upY", "upZ")).toEqual([0, 1, 0]);
  expect(sounds.listener.positionX!.until).toBeCloseTo(7 + listener.timeDelta, 10);
  const { panner } = horn;
  expect(numbers(panner, "positionX", "positionY", "positionZ")).toEqual([4, 5, 6]);
  expect(numbers(panner, "orientationX", "orientationY", "orientationZ")).toEqual([-1, 0, 0]);
  // One that is not playing costs nothing.
  expect(numbers(quiet.panner, "positionX", "positionY", "positionZ")).toEqual([0, 0, 0]);
  expect(ways(sounds.last)).toEqual(["player > panner > gain > gain > speakers"]);
});

test("a browser that has two functions for the place is told with these", () => {
  const told: unknown[] = [];
  const older = { setPosition: (...at: number[]) => told.push(at), setOrientation: (...way: number[]) => told.push(way.map(Math.round)) };
  Object.assign(sounds, { listener: older, createPanner: () => Object.assign(new Station("panner"), older) });
  const horn = new PositionalAudio(listener).setBuffer({ duration: 10 } as AudioBuffer).play();
  horn.position.set(1, 2, 3);
  listener.position.set(4, 5, 6);
  new Scene().add(horn, listener).updateMatrixWorld();
  expect(told).toEqual([[1, 2, 3], [0, 0, 1], [4, 5, 6], [0, 0, -1, 0, 1, 0]].map((row) => row.map((value) => value + 0))); // prettier-ignore
});

test("an analyser says how much there is of every pitch, for a sound in space before it grows fainter", () => {
  const sound = new PositionalAudio(listener).setBuffer({ duration: 10 } as AudioBuffer).play();
  const analyser = new AudioAnalyser(sound, 8);
  expect(analyser.getFrequencyData()).toEqual(new Uint8Array([0, 10, 20, 30]));
  expect(analyser.getFrequencyData()).toBe(analyser.data);
  expect(analyser.getAverageFrequency()).toBe(15);
  expect(new AudioAnalyser(sound).data).toHaveLength(1024);
  expect([...(sound.panner as unknown as Panner).to].map(({ name }) => name)).toEqual(["gain", "analyser", "analyser"]);
});

test("a file becomes something that a sound can play, and stays whole for whoever asks for it next", async () => {
  const asked = spyOn(globalThis, "fetch").mockImplementation((async () => new Response(new Uint8Array(12))) as unknown as typeof fetch);
  try {
    const loader = new AudioLoader().setPath("sounds/");
    const buffer = await loader.loadAsync("rain.ogg");
    expect(asked.mock.calls[0]![0]).toBe("sounds/rain.ogg");
    expect(new Audio(listener).setBuffer(buffer).play().buffer).toHaveProperty("duration", 12);
    sounds.decodeAudioData = async () => Promise.reject(new Error("this is no sound."));
    expect(loader.loadAsync("rain.txt")).rejects.toThrow("sounds/rain.txt: this is no sound.");
  } finally {
    asked.mockRestore();
  }
});

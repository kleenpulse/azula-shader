/** Textures that get a new picture by themselves, and those that are packed. The film and the clock of the pictures are stand-ins. */
import { afterAll, beforeAll, beforeEach, expect, test } from "bun:test";
import {
  ClampToEdgeWrapping,
  CompressedArrayTexture,
  CompressedCubeTexture,
  CompressedTexture,
  CubeReflectionMapping,
  FramebufferTexture,
  ImageUtils,
  LinearFilter,
  NearestFilter,
  RepeatWrapping,
  RGB_S3TC_DXT1_Format,
  RGBA_ASTC_4x4_Format,
  UnsignedByteType,
  VideoTexture,
} from "../core/index.ts";

/** What waits for the next picture, by the number that it was given. */
let waiting = new Map<number, () => void>();
let given = 0;
const wait = (call: () => void) => {
  waiting.set(++given, call);
  return given;
};
const forget = (number: number) => void waiting.delete(number);
/** A picture goes by. Whoever was waiting for it is called once. */
function tick() {
  const calls = [...waiting.values()];
  waiting.clear();
  for (const call of calls) call();
}

/** A film without a sound, or a picture. */
const film = (more: object = {}) =>
  Object.assign({ readyState: 0, videoWidth: 0, videoHeight: 0, currentTime: 0 }, more) as HTMLVideoElement & {
    readyState: number;
    videoWidth: number;
    currentTime: number;
  };
const ready = { readyState: 4, videoWidth: 640, videoHeight: 360 };
/** For browsers that say when there is a new picture. */
const spoken = { requestVideoFrameCallback: wait, cancelVideoFrameCallback: forget };

beforeAll(() => void Object.assign(globalThis, { requestAnimationFrame: wait, cancelAnimationFrame: forget }));
beforeEach(() => void (waiting = new Map()));
afterAll(() => {
  for (const name of ["requestAnimationFrame", "cancelAnimationFrame"]) Reflect.deleteProperty(globalThis, name);
});

test("a film is sent once for each new picture that the browser tells of", () => {
  const texture = new VideoTexture(film({ ...ready, ...spoken }));
  expect([texture.isVideoTexture, texture.version, texture.generateMipmaps]).toEqual([true, 1, false]);
  expect([texture.minFilter, texture.magFilter]).toEqual([LinearFilter, LinearFilter]);
  tick();
  tick();
  expect(texture.version).toBe(3);
  expect(waiting.size).toBe(1);
});

test("without such a browser it looks for itself, and sends nothing while the film stands still", () => {
  const video = film(ready);
  const texture = new VideoTexture(video);
  expect(texture.version).toBe(1);
  tick();
  tick();
  expect(texture.version).toBe(1);
  video.currentTime = 0.04;
  tick();
  tick();
  expect(texture.version).toBe(2);
});

test("a film without a picture so far is not sent, because there is nothing to send", () => {
  const video = film();
  const texture = new VideoTexture(video);
  tick();
  video.readyState = 1;
  video.videoWidth = 640;
  tick();
  expect(texture.version).toBe(0);
  video.readyState = 2;
  tick();
  expect(texture.version).toBe(1);
});

test("nobody waits for the pictures of a texture that is gone", () => {
  for (const video of [film(ready), film({ ...ready, ...spoken })]) {
    const texture = new VideoTexture(video);
    expect(waiting.size).toBe(1);
    texture.dispose();
    expect(waiting.size).toBe(0);
  }
});

test("a copy of a film plays the same one, and waits for its pictures once", () => {
  const video = film({ ...ready, ...spoken });
  const texture = new VideoTexture(video);
  texture.wrapS = RepeatWrapping;
  const copy = texture.clone();
  expect([copy.image === video, copy.wrapS, copy.version, copy instanceof VideoTexture, waiting.size]).toEqual([true, RepeatWrapping, 1, true, 2]);
  tick();
  expect([texture.version, copy.version]).toEqual([2, 2]);
  expect(new VideoTexture(film()).clone().version).toBe(0);
});

test("a texture for a piece of the picture has room, and nothing in it", () => {
  const texture = new FramebufferTexture(64, 32);
  expect([texture.isFramebufferTexture, texture.image, texture.version]).toEqual([true, { width: 64, height: 32 }, 1]);
  expect([texture.minFilter, texture.magFilter, texture.generateMipmaps]).toEqual([NearestFilter, NearestFilter, false]);
  const copy = texture.clone();
  expect([copy.image, copy.image === texture.image]).toEqual([{ width: 64, height: 32 }, false]);
});

const level = (size: number) => ({ data: new Uint8Array(size * size), width: size, height: size });

test("a packed picture brings its smaller copies along, and stays the way up that it is", () => {
  const mipmaps = [level(8), level(4)];
  const texture = new CompressedTexture(mipmaps, 8, 8, RGBA_ASTC_4x4_Format, UnsignedByteType);
  expect([texture.isCompressedTexture, texture.isCubeTexture, texture.format, texture.image]).toEqual([
    true,
    false,
    RGBA_ASTC_4x4_Format,
    { width: 8, height: 8 },
  ]);
  expect([texture.mipmaps, texture.flipY, texture.generateMipmaps, texture.version]).toEqual([mipmaps, false, false, 0]);
  const copy = texture.clone();
  expect([copy.format, copy.mipmaps.length, copy.image, copy.isCompressedTexture]).toEqual([RGBA_ASTC_4x4_Format, 2, { width: 8, height: 8 }, true]);
});

test("packed pictures can lie in a stack", () => {
  const stack = new CompressedArrayTexture([level(8)], 8, 8, 3, RGB_S3TC_DXT1_Format);
  expect([stack.isCompressedTexture, stack.isCompressedArrayTexture, stack.image, stack.wrapR]).toEqual([
    true,
    true,
    { width: 8, height: 8, depth: 3 },
    ClampToEdgeWrapping,
  ]);
  stack.wrapR = RepeatWrapping;
  expect([stack.clone().wrapR, stack.clone().image.depth]).toEqual([RepeatWrapping, 3]);
});

test("six packed pictures make a sky", () => {
  const sides = Array.from({ length: 6 }, () => ({ width: 8, height: 8, mipmaps: [level(8), level(4)] }));
  const sky = new CompressedCubeTexture(sides, RGB_S3TC_DXT1_Format);
  expect([sky.isCubeTexture, sky.isCompressedTexture, sky.isCompressedCubeTexture, sky.mapping, sky.format]).toEqual([
    true,
    true,
    true,
    CubeReflectionMapping,
    RGB_S3TC_DXT1_Format,
  ]);
  expect([sky.images, sky.clone().images]).toEqual([sides, sides]);
});

test("a picture can be written out as an address", () => {
  const drawn: unknown[][] = [];
  class Canvas {
    width = 0;
    height = 0;
    getContext = () => ({ drawImage: (...all: unknown[]) => drawn.push(all.slice(1)), putImageData: (...all: unknown[]) => drawn.push(all.slice(1)) });
    toDataURL = (type: string) => `data:${type};${this.width}x${this.height}`;
  }
  class Pixels {
    constructor(
      readonly width: number,
      readonly height: number,
    ) {}
  }
  Object.assign(globalThis, { HTMLCanvasElement: Canvas, ImageData: Pixels, document: { createElement: () => new Canvas() } });
  try {
    const url = (picture: object, type?: string) => ImageUtils.getDataURL(picture as ImageBitmap, type);
    expect(url({ src: "data:image/gif;base64,AAAA" })).toBe("data:image/gif;base64,AAAA");
    expect(url(Object.assign(new Canvas(), { width: 5, height: 6 }), "image/webp")).toBe("data:image/webp;5x6");
    expect(url({ width: 3, height: 2 })).toBe("data:image/png;3x2");
    expect(url(new Pixels(4, 1))).toBe("data:image/png;4x1");
    expect(drawn).toEqual([
      [0, 0, 3, 2],
      [0, 0],
    ]);
  } finally {
    for (const name of ["HTMLCanvasElement", "ImageData", "document"]) Reflect.deleteProperty(globalThis, name);
  }
});

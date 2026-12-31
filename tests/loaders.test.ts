/** Fetching files, and making textures of pictures. The page and the network are stand-ins. */
import { afterAll, afterEach, beforeAll, expect, mock, spyOn, test, type Mock } from "bun:test";
import { ImageBitmapLoader, Loader, TextureLoader, type OnErrorCallback, type OnProgressCallback } from "../core/loaders/index.ts";
import { beside, make } from "../core/loaders/read.ts";
import { Texture } from "../core/textures/texture.ts";

class Progress extends Event {
  readonly lengthComputable: boolean;
  readonly loaded: number;
  readonly total: number;
  constructor(type: string, { lengthComputable = false, loaded = 0, total = 0 }: ProgressEventInit) {
    super(type);
    this.lengthComputable = lengthComputable;
    this.loaded = loaded;
    this.total = total;
  }
}

/** An `<img>` that arrives when a test says so. */
class Picture {
  static last: Picture;
  src = "";
  crossOrigin = "";
  onload = () => {};
  onerror = () => {};
  constructor() {
    Picture.last = this;
  }
}

const createImageBitmap = mock(async (blob: Blob, _options: ImageBitmapOptions) => (await blob.text()) as unknown as ImageBitmap);
let answer: () => Response;
let asked: Mock<typeof fetch>;
beforeAll(() => {
  Object.assign(globalThis, { ProgressEvent: Progress, Image: Picture, createImageBitmap });
  asked = spyOn(globalThis, "fetch").mockImplementation(async () => answer());
});
afterEach(() => {
  asked.mockClear();
  createImageBitmap.mockClear();
});
afterAll(() => {
  asked.mockRestore();
  for (const name of ["ProgressEvent", "Image", "createImageBitmap"]) Reflect.deleteProperty(globalThis, name);
});

test.each([
  ["models/", "wood.png", "models/wood.png"],
  ["models/", "../wood.png", "models/../wood.png"],
  ["models/", "/wood.png", "/wood.png"],
  ["", "wood.png", "wood.png"],
  ["models/", "data:image/png;base64,AAAA", "data:image/png;base64,AAAA"],
  ["models/", "blob:0815", "blob:0815"],
  ["http://localhost/a/b/", "wood.png?size=2", "http://localhost/a/b/wood.png?size=2"],
  ["http://localhost/a/b/", "../wood.png", "http://localhost/a/wood.png"],
  ["http://localhost/a/b/", "/wood.png", "http://localhost/wood.png"],
])("a file in %p that names %p means %p", (folder, name, meant) => {
  expect(beside(folder, name)).toBe(meant);
});

const read = (file: ArrayBuffer) => new TextDecoder().decode(file);
/** An answer that arrives in pieces. */
const pieces =
  (headers: Record<string, string>, ...texts: string[]) =>
  () =>
    new Response(
      new ReadableStream<Uint8Array<ArrayBuffer>>({
        start(to) {
          for (const text of texts) to.enqueue(new TextEncoder().encode(text));
          to.close();
        },
      }),
      { headers },
    );

test("a file is fetched, and something is made of it", async () => {
  answer = pieces({}, "one ", "two");
  expect(await make("words.txt", read)).toBe("one two");
  expect(asked.mock.calls).toEqual([["words.txt"]]);
});

test("how much of a file is there is told piece by piece", async () => {
  const told: number[][] = [];
  const tell = ({ lengthComputable, loaded, total }: ProgressEvent) => told.push([Number(lengthComputable), loaded, total]);
  answer = pieces({ "Content-Length": "13" }, "one ", "two ", "three");
  expect(await make("words.txt", read, tell)).toBe("one two three");
  answer = pieces({}, "one ", "two");
  expect(await make("words.txt", read, tell)).toBe("one two");
  expect(told).toEqual([
    [1, 4, 13],
    [1, 8, 13],
    [1, 13, 13],
    [0, 4, 0],
    [0, 7, 0],
  ]);
});

test("what goes wrong is told together with the address", async () => {
  answer = () => new Response("not here", { status: 404 });
  await expect(make("words.txt", read)).rejects.toThrow("words.txt cannot be loaded: the server answered 404.");
  answer = () => new Response("gibberish");
  const cause = new Error("this is no list of words.");
  const failed = make("words.txt", () => {
    throw cause;
  }).catch((error: Error) => error);
  expect(await failed).toMatchObject({ message: "words.txt: this is no list of words.", cause });
});

test("a loader of one's own", async () => {
  class Words extends Loader<string[]> {
    load(url: string, onLoad?: (words: string[]) => void, onProgress?: OnProgressCallback, onError?: OnErrorCallback): void {
      make(this.path + url, (file) => read(file).split(" "), onProgress).then(onLoad, onError);
    }
  }
  const words = new Words();
  expect([words.path, Loader.DEFAULT_MATERIAL_NAME]).toEqual(["", "__DEFAULT"]);
  expect(words.setPath("lists/")).toBe(words);
  answer = pieces({}, "one two");
  const onProgress = mock((_event: ProgressEvent) => {});
  expect(await words.loadAsync("a.txt", onProgress)).toEqual(["one", "two"]);
  expect(onProgress).toHaveBeenCalledTimes(1);
  expect(asked.mock.calls).toEqual([["lists/a.txt"]]);
  answer = () => new Response("", { status: 500 });
  await expect(words.loadAsync("a.txt")).rejects.toThrow("lists/a.txt cannot be loaded: the server answered 500.");
});

test("a texture is there at once, and gets its picture later", async () => {
  const onLoad = mock((_texture: Texture) => {});
  const texture = new TextureLoader().setPath("pictures/").load("wood.png", onLoad);
  const picture = Picture.last;
  expect(texture).toBeInstanceOf(Texture);
  expect([texture.image ?? null, texture.version, picture.src, picture.crossOrigin]).toEqual([null, 0, "pictures/wood.png", "anonymous"]);
  picture.onload();
  expect(texture.image as unknown).toBe(picture);
  expect(texture.version).toBe(1);
  expect(onLoad.mock.calls).toEqual([[texture]]);

  const failed = new TextureLoader().loadAsync("none.png");
  Picture.last.onerror();
  await expect(failed).rejects.toThrow("none.png cannot be loaded.");
});

test("a picture unpacked beside the page keeps the numbers of its file", async () => {
  answer = pieces({}, "the picture");
  const loader = new ImageBitmapLoader().setPath("pictures/");
  expect((await loader.loadAsync("wood.png")) as unknown).toBe("the picture");
  expect(asked.mock.calls.map(([address]) => address)).toEqual(["pictures/wood.png"]);
  expect(createImageBitmap.mock.lastCall?.[1]).toEqual({ premultiplyAlpha: "none", colorSpaceConversion: "none" });
  await loader.setOptions({ imageOrientation: "flipY" }).loadAsync("wood.png");
  expect(createImageBitmap.mock.lastCall?.[1]).toEqual({ imageOrientation: "flipY", colorSpaceConversion: "none" });
  answer = () => new Response("", { status: 404 });
  await expect(loader.loadAsync("none.png")).rejects.toThrow("pictures/none.png cannot be loaded: the server answered 404.");
});

test("without anybody to tell it to, an error is written on the console", async () => {
  const said = spyOn(console, "error");
  const written = new Promise((done) => said.mockImplementation(done));
  answer = () => new Response("", { status: 404 });
  new ImageBitmapLoader().load("none.png");
  expect(await written).toMatchObject({ message: "none.png cannot be loaded: the server answered 404." });
  said.mockRestore();
});

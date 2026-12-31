/** Files as text, as numbers and as pictures, how they are asked for, and what is kept of them. The page and the network are stand-ins. */
import { afterAll, afterEach, beforeAll, expect, mock, spyOn, test, type Mock } from "bun:test";
import { CubeReflectionMapping, LinearFilter, LinearMipmapLinearFilter, RepeatWrapping, SRGBColorSpace } from "../core/constants.ts";
import { RGBA_BPTC_Format, type CompressedPixelFormat } from "../core/formats.ts";
import {
  Cache,
  CompressedTextureLoader,
  CubeTextureLoader,
  DataTextureLoader,
  FileLoader,
  ImageLoader,
  LoaderUtils,
  LoadingManager,
  type CompressedData,
  type TextureData,
} from "../core/loaders/index.ts";
import type { CompressedTexture, CubeTexture, DataTexture } from "../core/textures/index.ts";

/** An `<img>` that arrives when a test says so. */
class Picture extends EventTarget {
  static made: Picture[] = [];
  src = "";
  crossOrigin = "";
  complete = false;
  fetchPriority = "auto";
  onload = () => {};
  onerror = () => {};
  constructor() {
    super();
    Picture.made.push(this);
  }
  arrive() {
    this.complete = true;
    this.onload();
    this.dispatchEvent(new Event("load"));
  }
}

let answer: () => Response;
let asked: Mock<typeof fetch>;
beforeAll(() => {
  const parseFromString = (text: string, type: string) => ({ text, type });
  Object.assign(globalThis, { Image: Picture, DOMParser: class { parseFromString = parseFromString } }); // prettier-ignore
  asked = spyOn(globalThis, "fetch").mockImplementation((async () => answer()) as unknown as typeof fetch);
});
afterEach(() => {
  asked.mockClear();
  Picture.made.length = 0;
  Cache.enabled = false;
  Cache.clear();
});
afterAll(() => {
  asked.mockRestore();
  for (const name of ["Image", "DOMParser"]) Reflect.deleteProperty(globalThis, name);
});

test("a file can be had as text, as numbers, as a blob, as data and as a document", async () => {
  answer = () => new Response('{ "a": [1, 2] }');
  const loader = new FileLoader();
  expect(await loader.loadAsync("a.json")).toBe('{ "a": [1, 2] }');
  expect(await loader.setResponseType("json").loadAsync("a.json")).toEqual({ a: [1, 2] });
  const numbers = await loader.setResponseType("arraybuffer").loadAsync("a.json");
  expect([numbers instanceof ArrayBuffer, numbers.byteLength]).toEqual([true, 15]);
  expect((await loader.setResponseType("blob").loadAsync("a.json")).size).toBe(15);
  const drawing = loader.setResponseType("document").setMimeType("image/svg+xml").loadAsync("a.svg");
  expect((await drawing) as unknown).toEqual({ text: '{ "a": [1, 2] }', type: "image/svg+xml" });
});

test("text can be written in other letters", async () => {
  answer = () => new Response(Uint8Array.of(0x63, 0x61, 0x66, 0xe9));
  expect(await new FileLoader().setMimeType("text/plain; charset=iso-8859-1").loadAsync("menu.txt")).toBe("café");
});

test("a file is asked for in the way that the loader was told", async () => {
  answer = () => new Response("");
  const loader = new FileLoader();
  await loader.loadAsync("a.txt");
  expect(asked.mock.lastCall![1]).toMatchObject({ headers: {}, credentials: "same-origin", priority: "auto", cache: "default" });
  loader.setPath("lists/").setRequestHeader({ Range: "bytes=0-9" }).setWithCredentials(true).setPriority("high").setCache("no-cache");
  await loader.loadAsync("b.txt");
  expect(asked.mock.lastCall![0]).toBe("lists/b.txt");
  expect(asked.mock.lastCall![1]).toMatchObject({ headers: { Range: "bytes=0-9" }, credentials: "include", priority: "high", cache: "no-cache" });
});

test("two who ask for the same file at the same time get it from one request", async () => {
  answer = () => new Response('{ "a": 1 }');
  const [one, other] = await Promise.all(["a.json", "a.json"].map((url) => new FileLoader().setResponseType("json").loadAsync(url)));
  expect(asked).toHaveBeenCalledTimes(1);
  // Each can change what it got, and the other does not notice.
  expect([one, one === other]).toEqual([{ a: 1 }, false]);
  await new FileLoader().loadAsync("a.json");
  expect(asked).toHaveBeenCalledTimes(2);
});

test("what the server answers instead of a file is part of the error", async () => {
  answer = () => new Response("ask later", { status: 503 });
  const onError = mock((_error: unknown) => {});
  await new Promise<void>((done) => new FileLoader().load("a.txt", undefined, undefined, (error) => (onError(error), done())));
  const [error] = onError.mock.lastCall as [Error & { response: Response }];
  expect(error.message).toBe("a.txt cannot be loaded: the server answered 503.");
  expect([error.response.status, await error.response.text()]).toEqual([503, "ask later"]);
});

test("nothing is kept until somebody wants it, and then nothing is fetched twice", async () => {
  answer = () => new Response("one");
  await new FileLoader().loadAsync("a.txt");
  expect(Cache.files).toEqual({});
  Cache.enabled = true;
  await new FileLoader().loadAsync("a.txt");
  answer = () => new Response("two");
  expect(await new FileLoader().loadAsync("a.txt")).toBe("one");
  expect([asked.mock.calls.length, Cache.get("file:a.txt")]).toEqual([2, "one"]);
  Cache.remove("file:a.txt");
  expect(await new FileLoader().loadAsync("a.txt")).toBe("two");
  // The same file as numbers is something else.
  expect((await new FileLoader().setResponseType("arraybuffer").loadAsync("a.txt")).byteLength).toBe(3);
  await new FileLoader().loadAsync("blob:7");
  expect(Object.keys(Cache.files)).toEqual(["file:a.txt"]);
  Cache.clear();
  expect(Cache.get("file:a.txt")).toBeUndefined();
});

test("a picture is there at once, and full when it has arrived", () => {
  const onLoad = mock((_image: HTMLImageElement) => {});
  const picture = new ImageLoader().setPath("pictures/").setCrossOrigin("use-credentials").load("wood.png", onLoad);
  const [made] = Picture.made;
  expect(picture as unknown).toBe(made);
  expect([made!.src, made!.crossOrigin, onLoad.mock.calls.length]).toEqual(["pictures/wood.png", "use-credentials", 0]);
  made!.arrive();
  expect(onLoad.mock.calls as unknown).toEqual([[made]]);
  // One that is written out is on no server at all.
  new ImageLoader().load("data:image/png;base64,AAAA");
  expect(Picture.made[1]!.crossOrigin).toBe("");
});

test("a picture that is kept is the same for everybody, even while it is on its way", async () => {
  Cache.enabled = true;
  const loader = new ImageLoader();
  const both = [loader.loadAsync("wood.png"), loader.loadAsync("wood.png")];
  expect(Picture.made).toHaveLength(1);
  Picture.made[0]!.arrive();
  const [one, other] = await Promise.all(both);
  expect([one === other, (await loader.loadAsync("wood.png")) === one, Picture.made.length]).toEqual([true, true, 1]);
  // One that has failed is asked for again.
  const failed = loader.loadAsync("none.png");
  Picture.made[1]!.onerror();
  await expect(failed).rejects.toThrow("none.png cannot be loaded.");
  void loader.load("none.png");
  expect(Picture.made).toHaveLength(3);
});

test("a sky stays empty until all six pictures are there, and has them in their order", () => {
  const onLoad = mock((_sky: CubeTexture) => {});
  const sky = new CubeTextureLoader().setPath("sky/").load(["px", "nx", "py", "ny", "pz", "nz"], onLoad);
  expect([sky.isCubeTexture, sky.colorSpace, sky.mapping, sky.version]).toEqual([true, SRGBColorSpace, CubeReflectionMapping, 0]);
  const sides = [...Picture.made];
  expect(sides.map((side) => side.src)).toEqual(["sky/px", "sky/nx", "sky/py", "sky/ny", "sky/pz", "sky/nz"]);
  for (const side of [3, 1, 5, 0, 2]) sides[side]!.arrive();
  expect([sky.images.length, sky.version, onLoad.mock.calls.length]).toEqual([0, 0, 0]);
  sides[4]!.arrive();
  expect(sky.images as unknown[]).toEqual(sides);
  expect([sky.version, onLoad.mock.calls]).toEqual([1, [[sky]]]);
});

/** A file whose first number is the width. */
class Dots extends DataTextureLoader {
  readonly extra: Partial<TextureData>;
  constructor(extra: Partial<TextureData> = {}, manager?: LoadingManager) {
    super(manager);
    this.extra = extra;
  }
  parse(file: ArrayBuffer): TextureData {
    const [width = 0, ...rest] = new Uint8Array(file);
    if (!width) throw new Error("this is no picture.");
    return { width, height: rest.length / 4 / width, data: Uint8Array.from(rest), ...this.extra };
  }
}
const dots = Uint8Array.of(2, 1, 2, 3, 4, 5, 6, 7, 8);

test("a picture in numbers only needs somebody who can read its file", async () => {
  answer = () => new Response(dots);
  const onLoad = mock((_texture: DataTexture, _file: TextureData) => {});
  const texture = await new Promise<DataTexture>((done) => {
    const now = new Dots().load("a.dots", (loaded, file) => (onLoad(loaded, file), done(loaded)));
    expect([now.version, now.image.data]).toEqual([0, null]);
  });
  expect(texture.image).toEqual({ data: Uint8Array.of(1, 2, 3, 4, 5, 6, 7, 8), width: 2, height: 1 });
  expect([texture.version, texture.minFilter, texture.magFilter, texture.flipY]).toEqual([1, LinearFilter, LinearFilter, false]);
  expect(onLoad.mock.lastCall![1]).toMatchObject({ width: 2, height: 1 });
  answer = () => new Response(Uint8Array.of(0));
  await expect(new Dots().loadAsync("b.dots")).rejects.toThrow("b.dots: this is no picture.");
});

test("a picture in numbers can say how it is to be read", () => {
  const mipmaps = [{ data: new Uint8Array(8), width: 2, height: 1 }, { data: new Uint8Array(4), width: 1, height: 1 }]; // prettier-ignore
  const texture = new Dots({ wrapS: RepeatWrapping, colorSpace: SRGBColorSpace, anisotropy: 4, flipY: true, mipmaps }).createDataTexture(dots.buffer);
  expect([texture.wrapS, texture.colorSpace, texture.anisotropy, texture.flipY, texture.minFilter]).toEqual([
    RepeatWrapping,
    SRGBColorSpace,
    4,
    true,
    LinearMipmapLinearFilter,
  ]);
  expect(texture.mipmaps).toBe(mipmaps);
});

/** So many sides, each in two sizes. */
class Packed extends CompressedTextureLoader {
  constructor(readonly sides: number) {
    super();
  }
  parse(file: ArrayBuffer): CompressedData {
    const format: CompressedPixelFormat = RGBA_BPTC_Format;
    const sizes = Array.from({ length: this.sides }, (_, side) => [8, 4].map((size) => ({ data: new Uint8Array(file, side, 1), width: size, height: size })));
    return { width: 8, height: 8, format, mipmaps: sizes.flat(), mipmapCount: 2, isCubemap: this.sides > 1 };
  }
}
const first = ({ images }: CompressedTexture) => images.map(({ width, mipmaps }) => [width, mipmaps.length, (mipmaps[1]!.data as Uint8Array)[0]]);

test("a packed picture keeps all its sizes, and six of them make a sky", async () => {
  answer = () => new Response(Uint8Array.of(10, 11, 12, 13, 14, 15));
  const flat = await new Packed(1).loadAsync("a.dds");
  expect([flat.isCubeTexture, flat.image, flat.mipmaps.length, flat.format, flat.version]).toEqual([false, { width: 8, height: 8 }, 2, RGBA_BPTC_Format, 1]);
  const sky = await new Packed(6).loadAsync("sky.dds");
  expect([sky.isCubeTexture, sky.mapping, sky.version]).toEqual([true, CubeReflectionMapping, 1]);
  expect(first(sky)).toEqual([10, 11, 12, 13, 14, 15].map((n) => [8, 2, n]));
  let side = 0;
  answer = () => new Response(Uint8Array.of(20 + side++));
  const pieces = await new Packed(1).loadAsync(["1", "2", "3", "4", "5", "6"].map((name) => `${name}.dds`));
  expect([pieces.isCubeTexture, first(pieces)]).toEqual([true, [20, 21, 22, 23, 24, 25].map((n) => [8, 2, n])]);
});

test("a file that another one names is found beside it", () => {
  const { extractUrlBase, resolveURL } = LoaderUtils;
  expect(["models/cup.obj", "cup.obj", "/cup.obj"].map(extractUrlBase)).toEqual(["models/", "./", "/"]);
  expect(resolveURL("wood.png", "models/")).toBe("models/wood.png");
  for (const complete of ["https://localhost/wood.png", "//localhost/wood.png", "data:image/png;base64,AAAA", "blob:7"])
    expect(resolveURL(complete, "models/")).toBe(complete);
  expect(resolveURL("/wood.png", "https://localhost/models/")).toBe("https://localhost/wood.png");
  expect([resolveURL("", "models/"), resolveURL(undefined as unknown as string, "models/")]).toEqual(["", ""]);
});

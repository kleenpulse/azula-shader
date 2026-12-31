/** Counting what is on its way. Everything that fetches a file tells its manager, whatever kind of file it is. The network is a stand-in. */
import { afterAll, afterEach, beforeAll, beforeEach, expect, mock, spyOn, test, type Mock } from "bun:test";
import {
  CompressedTextureLoader,
  CubeTextureLoader,
  DataTextureLoader,
  DefaultLoadingManager,
  FileLoader,
  GLTFLoader,
  HDRLoader,
  ImageBitmapLoader,
  ImageLoader,
  Loader,
  LoadingManager,
  TextureLoader,
  type CompressedData,
  type TextureData,
} from "../core/loaders/index.ts";

/** An `<img>` that is there a moment later, unless its name says that it is not. */
class Picture extends EventTarget {
  complete = false;
  crossOrigin = "";
  onload = () => {};
  onerror = () => {};
  private address = "";
  get src(): string {
    return this.address;
  }
  set src(address: string) {
    this.address = address;
    setTimeout(() => (address.includes("none") ? this.onerror() : this.onload()));
  }
}

/** What is on the server, by its address. */
const files: Record<string, string | ArrayBuffer> = {};
let asked: Mock<typeof fetch>;
beforeAll(() => {
  Object.assign(globalThis, { Image: Picture, createImageBitmap: async (blob: Blob) => ({ width: blob.size, height: 1, close() {} }) });
  asked = spyOn(globalThis, "fetch").mockImplementation((async (address: string, how?: RequestInit) => {
    await new Promise((done) => setTimeout(done, 1));
    how?.signal?.throwIfAborted();
    const file = files[address];
    return file === undefined ? new Response("", { status: 404 }) : new Response(file);
  }) as typeof fetch);
});
beforeEach(() => void Object.assign(files, { "a.txt": "one", "b.txt": "two" }));
afterEach(() => {
  asked.mockClear();
  for (const name of Object.keys(files)) delete files[name];
});
afterAll(() => {
  asked.mockRestore();
  for (const name of ["Image", "createImageBitmap"]) Reflect.deleteProperty(globalThis, name);
});

/** A manager that writes down what it says, and a promise for when everything is there. */
function listening() {
  const said: unknown[] = [];
  const manager = new LoadingManager();
  manager.onStart = (...all) => said.push(["start", ...all]);
  manager.onProgress = (...all) => said.push(["progress", ...all]);
  manager.onError = (...all) => said.push(["error", ...all]);
  const finished = () => new Promise<void>((done) => (manager.onLoad = () => (said.push("load"), done())));
  return { manager, said, finished };
}

test("a manager counts what is started and what is done", () => {
  const { manager, said } = listening();
  manager.onLoad = () => said.push("load");
  manager.itemStart("a");
  manager.itemStart("b");
  manager.itemEnd("a");
  manager.itemError("b");
  manager.itemEnd("b");
  manager.itemStart("c");
  manager.itemEnd("c");
  expect(said).toEqual([
    ["start", "a", 0, 1],
    ["progress", "a", 1, 2],
    ["error", "b"],
    ["progress", "b", 2, 2],
    "load",
    ["start", "c", 2, 3],
    ["progress", "c", 3, 3],
    "load",
  ]);
});

test("a manager can be given all it shall call at once", () => {
  const [onLoad, onProgress, onError] = [mock(), mock(), mock()];
  const manager = new LoadingManager(onLoad, onProgress, onError);
  manager.itemStart("a");
  manager.itemError("a");
  manager.itemEnd("a");
  expect([onLoad, onProgress, onError].map((f) => f.mock.calls)).toEqual([[[]], [["a", 1, 1]], [["a"]]]);
});

test("a loader without a manager of its own is counted with all the others", () => {
  expect(new FileLoader().manager).toBe(DefaultLoadingManager);
  const { manager } = listening();
  expect([new FileLoader(manager).manager, new TextureLoader(manager).manager, new GLTFLoader(manager).manager]).toEqual([manager, manager, manager]);
});

test("a file that is fetched after another one counts as the same loading", async () => {
  const { manager, said, finished } = listening();
  const all = finished();
  const loader = new FileLoader(manager);
  await loader.loadAsync("a.txt");
  await loader.loadAsync("b.txt");
  expect(said).not.toContain("load");
  await all;
  expect(said).toEqual([["start", "a.txt", 0, 1], ["progress", "a.txt", 1, 2], ["progress", "b.txt", 2, 2], "load"]);
});

class Dots extends DataTextureLoader {
  parse(file: ArrayBuffer): TextureData {
    return { width: file.byteLength, height: 1, data: new Uint8Array(file) };
  }
}
class Packed extends CompressedTextureLoader {
  parse(): CompressedData {
    return { width: 4, height: 4, format: 36492, mipmaps: [{ data: new Uint8Array(16), width: 4, height: 4 }], mipmapCount: 1 };
  }
}
const model = JSON.stringify({ asset: { version: "2.0" }, scenes: [{ nodes: [] }] });

test.each([
  ["a file", (m: LoadingManager) => new FileLoader(m), "a.txt"],
  ["a picture", (m: LoadingManager) => new ImageLoader(m), "a.png"],
  ["a texture", (m: LoadingManager) => new TextureLoader(m), "a.png"],
  ["an unpacked picture", (m: LoadingManager) => new ImageBitmapLoader(m), "a.txt"],
  ["a picture in numbers", (m: LoadingManager) => new Dots(m), "a.txt"],
  ["a packed picture", (m: LoadingManager) => new Packed(m), "a.txt"],
  ["a model", (m: LoadingManager) => new GLTFLoader(m), "a.gltf"],
] as [string, (manager: LoadingManager) => Loader, string][])("%s is counted, whether it can be loaded or not", async (_name, make, url) => {
  files["a.gltf"] = model;
  const { manager, said, finished } = listening();
  let all = finished();
  await make(manager).loadAsync(url);
  await all;
  expect(said).toEqual([["start", url, 0, 1], ["progress", url, 1, 1], "load"]);
  said.length = 0;
  all = finished();
  const missing = url.replace("a.", "none.");
  await expect(make(manager).loadAsync(missing)).rejects.toThrow(missing);
  await all;
  expect(said).toEqual([["start", missing, 1, 2], ["error", missing], ["progress", missing, 2, 2], "load"]);
});

test("a sky counts as six pictures", async () => {
  const { manager, said, finished } = listening();
  const all = finished();
  await new CubeTextureLoader(manager).setPath("sky/").loadAsync(["1", "2", "3", "4", "5", "6"]);
  await all;
  expect(said.slice(-2)).toEqual([["progress", "sky/6", 6, 6], "load"]);
  expect(said).toHaveLength(8);
});

test("the files that a model names are counted one by one, and the model is not done before them", async () => {
  const points = { buffers: [{ uri: "points.bin", byteLength: 36 }], bufferViews: [{ buffer: 0, byteLength: 36 }] };
  const shape = { accessors: [{ type: "VEC3", componentType: 5126, count: 3, bufferView: 0 }], meshes: [{ primitives: [{ attributes: { POSITION: 0 } }] }] };
  files["models/cup.gltf"] = JSON.stringify({ ...JSON.parse(model), scenes: [{ nodes: [0] }], nodes: [{ mesh: 0 }], ...points, ...shape });
  files["models/points.bin"] = new ArrayBuffer(36);
  const { manager, said, finished } = listening();
  const all = finished();
  await new GLTFLoader(manager).loadAsync("models/cup.gltf");
  await all;
  expect(said).toEqual([["start", "models/cup.gltf", 0, 1], ["progress", "models/points.bin", 1, 2], ["progress", "models/cup.gltf", 2, 2], "load"]);
});

test("a manager can say that a file is somewhere else", async () => {
  const { manager } = listening();
  files["blob:7"] = "dropped";
  expect(manager.setURLModifier((url) => (url === "lists/c.txt" ? "blob:7" : url))).toBe(manager);
  expect(await new FileLoader(manager).setPath("lists/").loadAsync("c.txt")).toBe("dropped");
  const picture = await new ImageLoader(manager.setURLModifier((url) => `${url}?small`)).loadAsync("a.png");
  expect(picture.src).toBe("a.png?small");
  manager.setURLModifier();
  expect(manager.resolveURL("a.txt")).toBe("a.txt");
  // An é can be one letter, or an e with something on it. A server knows only one of the two.
  expect(manager.resolveURL("cafe\u0301.png")).toBe("caf\u00e9.png");
});

test("some files can have a loader of their own", () => {
  const { manager } = listening();
  const [tga, dds] = [new Dots(), new Packed()];
  // One with "g" goes on where it has stopped, and shall find a name every time all the same.
  const files = /\.tga$/g;
  expect(manager.addHandler(files, tga).addHandler(/\.dds$/, dds)).toBe(manager);
  expect(["a.tga", "a.tga", "b.dds", "c.png"].map((name) => manager.getHandler(name))).toEqual([tga, tga, dds, null]);
  manager.removeHandler(files).removeHandler(/\.dds$/);
  expect(["a.tga", "b.dds"].map((name) => manager.getHandler(name))).toEqual([null, dds]);
});

test("a manager can give up on everything at once, and go on afterwards", async () => {
  const { manager } = listening();
  const loader = new FileLoader(manager);
  const waiting = [loader.loadAsync("a.txt"), new Dots(manager).loadAsync("b.txt")];
  expect(manager.abort()).toBe(manager);
  for (const file of waiting) await expect(file).rejects.toHaveProperty("name", "AbortError");
  expect(await loader.loadAsync("a.txt")).toBe("one");
});

test("a loader can give up on its own files, and nobody else's", async () => {
  const [loader, other] = [new FileLoader(), new FileLoader()];
  const [given, kept] = [loader.loadAsync("a.txt"), other.loadAsync("b.txt")];
  expect(loader.abort()).toBe(loader);
  // Somebody who asks for it now does not get the delivery that was called off.
  const again = other.loadAsync("a.txt");
  await expect(given).rejects.toHaveProperty("name", "AbortError");
  expect([await kept, await again]).toEqual(["two", "one"]);
});

test("a picture of the sky is counted like the others", async () => {
  files["sky.hdr"] = Uint8Array.from([...new TextEncoder().encode("#?RADIANCE\nFORMAT=32-bit_rle_rgbe\n\n-Y 1 +X 1\n"), 1, 2, 3, 136]).buffer;
  const { manager, said, finished } = listening();
  const all = finished();
  const texture = await new HDRLoader(manager).loadAsync("sky.hdr");
  await all;
  expect(texture.image.width).toBe(1);
  expect(said).toEqual([["start", "sky.hdr", 0, 1], ["progress", "sky.hdr", 1, 1], "load"]);
});

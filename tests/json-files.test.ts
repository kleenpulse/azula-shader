/** Files with scenes, geometries, materials and clips in them, some of them written by three.js. The page and the network are stand-ins. */
import { afterAll, beforeAll, beforeEach, expect, spyOn, test, type Mock } from "bun:test";
import * as A from "../index.ts";
import { written } from "./written.ts";

type Loose = Record<string, any>; // eslint-disable-line

/** An `<img>` that is there a moment later, unless its name says that it is not. */
class Picture extends EventTarget {
  static open = 0;
  complete = false;
  crossOrigin = "";
  onload = () => {};
  onerror = () => {};
  width = 4;
  height = 2;
  private address = "";
  get src(): string {
    return this.address;
  }
  set src(address: string) {
    this.address = address;
    Picture.open++;
    setTimeout(() => {
      Picture.open--;
      this.complete = true;
      if (address.includes("none")) this.onerror();
      else this.onload();
    }, 2);
  }
}

/** What is on the server, by its address. */
let files: Record<string, unknown> = {};
let asked: Mock<typeof fetch>;
const warned = spyOn(console, "warn");
const failed = spyOn(console, "error");
beforeAll(() => {
  Object.assign(globalThis, { Image: Picture });
  asked = spyOn(globalThis, "fetch").mockImplementation((async (address: string) =>
    address in files ? new Response(JSON.stringify(files[address])) : new Response("", { status: 404 })) as typeof fetch);
});
beforeEach(() => {
  files = {};
  for (const told of [warned, failed]) told.mockClear().mockImplementation(() => {});
});
afterAll(() => {
  for (const spy of [asked, warned, failed]) spy.mockRestore();
  Reflect.deleteProperty(globalThis, "Image");
});

test("a scene that three.js has written is read with all that is in it", () => {
  const scene = new A.ObjectLoader().parse(written()) as A.Scene;
  scene.updateMatrixWorld(true);
  const box = scene.getObjectByName("box") as A.Mesh<A.BoxGeometry, A.MeshStandardMaterial>;
  const sun = scene.getObjectByName("sun") as A.DirectionalLight;
  const eye = scene.getObjectByName("eye") as A.PerspectiveCamera;
  const flag = scene.getObjectByName("flag") as A.SkinnedMesh;
  expect(scene).toMatchObject({ isScene: true, fog: { near: 2, far: 40 } });
  expect((scene.background as A.Color).getHex()).toBe(0x112233);
  expect(new A.Vector3().setFromMatrixPosition(box.matrixWorld).toArray().map(Math.round)).toEqual([3, 2, -1]); // prettier-ignore
  expect(box.geometry).toBeInstanceOf(A.BoxGeometry);
  expect(box.geometry.parameters).toMatchObject({ width: 1, height: 2, depth: 3 });
  expect([box.material.color.getHex(), box.material.roughness, box.castShadow]).toEqual([0x778899, 0.3, true]);
  expect(box.material.map).toMatchObject({
    isDataTexture: true,
    image: { data: new Uint8Array([255, 0, 0, 255, 0, 255, 0, 255]), width: 2, height: 1 },
    version: 1,
  });
  expect(sun.target).toBe(box);
  expect([sun.intensity, sun.shadow.mapSize.x, sun.shadow.camera.far]).toEqual([2, 1024, 500]);
  expect(eye.projectionMatrix.elements).toEqual(new A.PerspectiveCamera(50, 2, 0.1, 100).projectionMatrix.elements);
  expect(flag.skeleton.bones.map(({ name }) => name)).toEqual(["root", "tip"]);
  // Half of the way round, a point that hangs on the tip is on the other side of it.
  new A.AnimationMixer(flag).clipAction(flag.animations[0]!).play().time = 1;
  flag.skeleton.bones[1]!.quaternion.set(0, 0, 1, 0);
  flag.updateMatrixWorld(true);
  expect(flag.getVertexPosition(2, new A.Vector3()).toArray().map(Math.round).map((n) => n + 0)).toEqual([0, 1, 0]); // prettier-ignore
  expect(flag.animations[0]).toMatchObject({ name: "wave", duration: 1 });
  expect(warned).not.toHaveBeenCalled();
});

test("reading a file changes nothing in it", () => {
  const json = written();
  new A.ObjectLoader().parse(json);
  expect(json).toEqual(written());
});

test("what three.js has written is written in the same words again", () => {
  const before = written() as Loose;
  const after = JSON.parse(JSON.stringify(new A.ObjectLoader().parse(written()))) as Loose;
  const near = (value: unknown): unknown => JSON.parse(JSON.stringify(value), (_, n) => (typeof n === "number" ? Math.round(n * 1e9) / 1e9 + 0 : n));
  for (const name of ["geometries", "textures", "images", "skeletons"]) expect(after[name], name).toEqual(before[name]);
  // A material here has some settings that it does not have there, and a shadow does not have all of them yet.
  before.materials.forEach((material: Loose, i: number) => expect(after.materials[i]).toMatchObject(material));
  const strip = ({ shadow: _, children, ...rest }: Loose): Loose => ({ ...rest, ...(children && { children: children.map(strip) }) });
  expect(near(strip(after.object))).toEqual(near(strip(before.object)));
});

test("a file is handed over when all of its pictures are there, which it only names", async () => {
  const json = written() as Loose;
  json.images[0].url = "paint/dots.png";
  files["https://localhost/scenes/city.json"] = json;
  const manager = new A.LoadingManager();
  const said: string[] = [];
  Object.assign(manager, { onLoad: () => said.push("all is there"), onProgress: (address: string) => said.push(address) });
  const scene = await new A.ObjectLoader(manager).setPath("https://localhost/scenes/").loadAsync("city.json");
  said.push("the scene is there");
  const { map } = (scene.getObjectByName("box") as A.Mesh<A.BufferGeometry, A.MeshStandardMaterial>).material;
  expect(map!.image).toMatchObject({ src: "https://localhost/scenes/paint/dots.png", complete: true });
  await new Promise((done) => setTimeout(done, 5));
  expect(said).toEqual(["the scene is there", "https://localhost/scenes/paint/dots.png", "https://localhost/scenes/city.json", "all is there"]);
});

test("pictures can lie in a folder of their own, and one that is missing does not stop the others", async () => {
  const json = written() as Loose;
  json.images = [
    { uuid: "#6", url: "none.png" },
    { uuid: "sky", url: ["a.png", "b.png", "c.png", "d.png", "e.png", "f.png"] },
  ];
  json.textures.push({ uuid: "round", image: "sky", mapping: A.CubeReflectionMapping });
  json.object.environment = "round";
  const scene = (await new A.ObjectLoader().setResourcePath("https://localhost/").parseAsync(json)) as A.Scene;
  expect((scene.environment as A.CubeTexture).images).toHaveLength(6);
  expect((scene.environment as A.CubeTexture).images[5]).toMatchObject({ src: "https://localhost/f.png", complete: true });
  expect(failed).toHaveBeenCalledTimes(1);
  expect(Picture.open).toBe(0);
});

test("a file that cannot be read says so and names itself", async () => {
  files = { "a.json": { metadata: { type: "Geometry" } }, "b.json": 1 };
  expect(new A.ObjectLoader().loadAsync("a.json")).rejects.toThrow("a.json: this is no object that was written by toJSON.");
  expect(new A.ObjectLoader().loadAsync("b.json")).rejects.toThrow("b.json");
  expect(new A.ObjectLoader().loadAsync("none.json")).rejects.toThrow("404");
});

test("what is missing in a file is told, and the rest is there", () => {
  const json = written() as Loose;
  json.object.children[1].type = "Lantern";
  json.object.children[0].children[0].material = "gone";
  json.geometries[0].type = "TeapotGeometry";
  json.skeletons[0].bones[1] = "lost";
  json.animations = undefined;
  const scene = new A.ObjectLoader().parse(json);
  const told = warned.mock.calls.flat().join("\n");
  for (const word of ['geometry called "TeapotGeometry"', 'no geometry "#1"', 'no material "gone"', "the bone lost", 'no clip "#10"'])
    expect(told).toContain(word);
  expect(scene.getObjectByName("sun")!.constructor).toBe(A.Object3D);
  const box = scene.getObjectByName("box") as A.Mesh;
  expect([box.geometry.constructor, box.material.constructor] as unknown[]).toEqual([A.BufferGeometry, A.MeshBasicMaterial]);
  expect((scene.getObjectByName("flag") as A.SkinnedMesh).skeleton.bones).toHaveLength(2);
});

test("a geometry of your own is known once it has been registered", () => {
  class Teapot extends A.BufferGeometry {
    static fromJSON({ spouts }: Loose): Teapot {
      return Object.assign(new Teapot(), { spouts });
    }
  }
  A.ObjectLoader.registerGeometry("TeapotGeometry", Teapot);
  const { pot } = new A.ObjectLoader().parseGeometries([{ uuid: "pot", type: "TeapotGeometry", spouts: 2, name: "of my aunt" }]);
  expect(pot).toBeInstanceOf(Teapot);
  expect(pot).toMatchObject({ spouts: 2, name: "of my aunt", uuid: "pot" });
});

test("older files say where things are in other words", () => {
  const object = new A.ObjectLoader().parseObject({ type: "Group", position: [1, 2, 3], rotation: [0.1, 0.2, 0.3], scale: [2, 2, 2] });
  expect([object.position.toArray(), object.rotation.y, object.scale.x]).toEqual([[1, 2, 3], 0.2, 2]);
  const texture = new A.ObjectLoader().parseTextures(
    [{ uuid: "a", image: "b", mapping: "EquirectangularReflectionMapping", wrap: ["RepeatWrapping", "RepeatWrapping"] }],
    {},
  );
  expect(texture.a).toMatchObject({ mapping: A.EquirectangularReflectionMapping, wrapS: A.RepeatWrapping });
});

test("geometries, materials and clips can have files of their own", async () => {
  const { geometries, materials, animations } = written() as Loose;
  files = { "flag.json": geometries[1], "paint.json": { ...materials[1], color: 0x123456 }, "moves.json": animations };
  const [geometry, material, clips] = await Promise.all([
    new A.BufferGeometryLoader().loadAsync("flag.json"),
    new A.MaterialLoader().loadAsync("paint.json"),
    new A.AnimationLoader().loadAsync("moves.json"),
  ]);
  expect(geometry.attributes.position!.count).toBe(3);
  expect(material).toBeInstanceOf(A.MeshBasicMaterial);
  expect((material as A.MeshBasicMaterial).color.getHex()).toBe(0x123456);
  expect(clips.map(({ name, tracks }) => [name, tracks[0]!.name])).toEqual([["wave", "tip.quaternion"]]);
});

test("a picture that nobody may read is written with its address", () => {
  /** A canvas that is told a picture of another server is none of its business. */
  class Canvas {
    getContext = () => ({ drawImage() {} });
    toDataURL(): string {
      throw new Error("this canvas is tainted.");
    }
  }
  const names = ["HTMLImageElement", "HTMLCanvasElement", "document"];
  Object.assign(globalThis, {
    HTMLImageElement: Picture,
    HTMLCanvasElement: Canvas,
    document: { createElementNS: () => new Canvas(), createElement: () => new Canvas() },
  });
  try {
    const picture = Object.assign(new Picture(), { complete: true });
    Reflect.set(picture, "address", "https://localhost/c.png");
    const json = JSON.parse(JSON.stringify(Object.assign(new A.Scene(), { environment: new A.Texture(picture) }))) as Loose;
    expect(json.images[0].url).toBe("https://localhost/c.png");
    expect(warned.mock.calls.flat().join()).toContain("only its address is written");
  } finally {
    for (const name of names) Reflect.deleteProperty(globalThis, name);
  }
});

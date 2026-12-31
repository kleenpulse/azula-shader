/** Materials and their pictures as JSON. Every setting that a material has must come back, new ones among them. */
import { afterAll, beforeEach, describe, expect, spyOn, test } from "bun:test";
import * as A from "../index.ts";

const warned = spyOn(console, "warn");
beforeEach(() => void warned.mockClear().mockImplementation(() => {}));
afterAll(() => warned.mockRestore());

type Loose = Record<string, any>; // eslint-disable-line
const filed = (thing: { toJSON(): object }): Loose => JSON.parse(JSON.stringify(thing));
/** Through a mesh, because that is how a material gets into a file together with its pictures. */
function there<T extends A.Material>(material: T): T {
  const json = filed(new A.Mesh(new A.BufferGeometry(), material));
  return (new A.ObjectLoader().parse(json) as A.Mesh<A.BufferGeometry, T>).material;
}
const dots = () => new A.DataTexture(new Uint8Array([255, 0, 0, 255, 0, 255, 0, 255]), 2, 1);

/** What is no setting: names that count up, what others keep there, and what cannot be written, such as functions. */
const OTHERS = /^(_.*|is[A-Z].*|id|uuid|ownUuid|type|version|needsUpdate|on[A-Z].*|constructor|iridescenceThicknessRange)$/;
/** The names of all settings, those behind a pair of functions as well. */
function settings(material: A.Material): string[] {
  const names = new Set<string>();
  for (let at: object | null = material; at && at !== Object.prototype; at = Object.getPrototypeOf(at))
    for (const [name, { value }] of Object.entries(Object.getOwnPropertyDescriptors(at))) if (typeof value !== "function") names.add(name);
  return [...names].filter((name) => !OTHERS.test(name));
}
/** Turns every setting into something that it is not by itself. */
function change(material: A.Material): void {
  const mine = material as unknown as Loose;
  settings(material).forEach((name, i) => {
    const value = mine[name];
    if (/map$|matcap/i.test(name)) mine[name] = Object.assign(dots(), { name });
    else if (typeof value === "boolean") mine[name] = !value;
    else if (typeof value === "number") mine[name] = Number.isFinite(value) ? value + 1 + i / 100 : i;
    else if (typeof value === "string") mine[name] = `${name} ${i}`;
    else if (value?.isColor) value.setHex(i * 1000);
    else if (value?.isVector2) value.set(i, i / 2);
    else if (value?.isEuler) value.set(i / 100, 0.2, 0.3, "ZXY");
  });
  Object.assign(mine, {
    blendSrcAlpha: A.OneFactor,
    blendDstAlpha: A.ZeroFactor,
    blendEquationAlpha: A.MaxEquation,
    shadowSide: A.DoubleSide,
    precision: "lowp",
  });
  mine.clippingPlanes = [new A.Plane(new A.Vector3(0, 1, 0), 3)];
  mine.userData = { made: "by hand" };
}

const kinds = Object.entries(A as unknown as Record<string, new () => A.Material>).filter(([name]) => name.endsWith("Material"));
describe("every setting comes back", () => {
  test.each(kinds)("of a %s", (_, Kind) => {
    const material = new Kind();
    change(material);
    const again = there(material);
    expect(again).toBeInstanceOf(Kind);
    expect(again.uuid).toBe(material.uuid);
    // Pictures are other things than before, and `uniforms` have a test of their own.
    const read = (from: A.Material) =>
      Object.fromEntries(
        settings(material)
          .map((name) => [name, (from as unknown as Loose)[name]] as const)
          .map(([name, value]) => [name, value?.isTexture ? value.name : value]),
      );
    expect(read(again)).toEqual(read(material));
    expect(warned).not.toHaveBeenCalled();
  });
});

test("the values of a shader come back as what they were, lists of vectors among them", () => {
  const picture = dots();
  const values = {
    time: 1.5,
    tint: new A.Color(0x336699),
    a: new A.Vector2(1, 2),
    b: new A.Vector3(1, 2, 3),
    c: new A.Vector4(1, 2, 3, 4),
    m3: new A.Matrix3().set(1, 2, 3, 4, 5, 6, 7, 8, 9),
    m4: new A.Matrix4().makeTranslation(1, 2, 3),
    none: null,
    list: [1, 2, 3],
    points: [new A.Vector2(1, 2), new A.Vector2(3, 4)],
    numbers: new Float32Array([1, 2]),
  };
  const uniforms = Object.fromEntries(Object.entries({ ...values, picture }).map(([name, value]) => [name, { value }]));
  const material = new A.ShaderMaterial({
    uniforms,
    vertexShader: "void main() {}",
    fragmentShader: "void main() { }",
    defines: { ONE: 1 },
    glslVersion: A.GLSL3,
  });
  const again = there(material);
  const { picture: shown, ...rest } = Object.fromEntries(Object.entries(again.uniforms).map(([name, { value }]) => [name, value]));
  expect(rest).toEqual({ ...values, numbers: [1, 2] });
  expect((shown as A.Texture).image).toEqual(picture.image);
  expect(again).toMatchObject({ vertexShader: "void main() {}", fragmentShader: "void main() { }", defines: { ONE: 1 }, glslVersion: A.GLSL3 });
});

test("a material by itself brings its pictures along", () => {
  const material = new A.MeshBasicMaterial({ map: dots(), color: 0x123456 });
  const json = filed(material);
  expect(json).toMatchObject({ metadata: { type: "Material" }, type: "MeshBasicMaterial", color: 0x123456, map: material.map!.uuid });
  expect([json.textures.length, json.images.length]).toEqual([1, 1]);
  const loader = new A.ObjectLoader();
  const textures = loader.parseTextures(json.textures, loader.parseImages(json.images));
  const again = new A.MaterialLoader().setTextures(textures).parse(json) as A.MeshBasicMaterial;
  expect(again.map!.image).toEqual(material.map!.image);
  expect(again.map!.version).toBe(1);
});

test("a material of your own is known by the name that it was registered with, and any other one is a plain one", () => {
  class Glow extends A.Material {
    override readonly type: string = "Glow";
  }
  const json = { uuid: "a", type: "Glow", color: 0xff0000, opacity: 0.5 };
  expect(new A.MaterialLoader().parse(json).constructor as unknown).toBe(A.Material);
  expect(warned.mock.calls.flat().join()).toContain('nobody knows a material called "Glow"');
  A.MaterialLoader.registerMaterial("Glow", Glow);
  expect(new A.MaterialLoader().parse(json)).toBeInstanceOf(Glow);
  expect(new A.MaterialLoader().parse(json)).toMatchObject({ opacity: 0.5 });
});

test("what never ends and what mirrors like a diamond come back as they were", () => {
  const glass = new A.MeshPhysicalMaterial({ ior: 2.42 });
  expect(there(glass)).toMatchObject({ ior: 2.42, attenuationDistance: Infinity });
  // Three.js does not write the first one, but only how much it mirrors.
  expect(new A.MaterialLoader().parse({ type: "MeshPhysicalMaterial", reflectivity: 0.5 })).toMatchObject({ ior: expect.closeTo(1.5, 12) });
});

test("materials of older files say some things in other words", () => {
  const read = (json: Loose) => new A.MaterialLoader().parse({ type: "MeshPhysicalMaterial", ...json }) as A.MeshPhysicalMaterial;
  expect(read({ vertexColors: 2 }).vertexColors).toBe(true);
  expect(read({ vertexColors: 0 }).vertexColors).toBe(false);
  expect(read({ iridescenceThicknessRange: [200, 300] })).toMatchObject({ iridescenceThicknessMinimum: 200, iridescenceThicknessMaximum: 300 });
  expect(read({ normalScale: 0.5 }).normalScale.toArray()).toEqual([0.5, 0.5]);
});

describe("a texture", () => {
  const scene = (texture: A.Texture) => Object.assign(new A.Scene(), { environment: texture });
  const back = <T extends A.Texture>(texture: T) => (new A.ObjectLoader().parse(filed(scene(texture))) as A.Scene).environment as T;

  test("comes back with all of its settings", () => {
    const texture = Object.assign(dots(), {
      ...{ name: "dots", channel: 2, rotation: 0.5, anisotropy: 4, colorSpace: A.SRGBColorSpace, mapping: A.EquirectangularReflectionMapping },
      ...{ wrapS: A.RepeatWrapping, wrapT: A.MirroredRepeatWrapping, magFilter: A.NearestFilter, minFilter: A.LinearMipmapNearestFilter },
      ...{ flipY: true, generateMipmaps: true, premultiplyAlpha: true, unpackAlignment: 2, userData: { made: "here" } },
    });
    texture.repeat.set(2, 3);
    texture.offset.set(0.1, 0.2);
    texture.center.set(0.3, 0.4);
    const again = back(texture);
    const read = ({ uuid, repeat, offset, center, ...rest }: Loose) => ({
      uuid,
      repeat,
      offset,
      center,
      ...Object.fromEntries(Object.entries(rest).filter(([name]) => name in filed(texture))),
    });
    expect(read(again)).toEqual(read(texture));
    expect(again).toBeInstanceOf(A.DataTexture);
    expect(again.version).toBe(1);
  });

  test("of six sides, of several layers and with a depth of its own comes back as what it was", () => {
    const sides = Array.from({ length: 6 }, (_, i) => ({ data: new Uint8Array([i, 0, 0, 255]), width: 1, height: 1 }));
    expect(back(new A.CubeTexture(sides))).toBeInstanceOf(A.CubeTexture);
    expect(back(new A.CubeTexture(sides)).images).toEqual(sides);
    // In three.js each side can also be a texture of its own.
    const textures = sides.map(({ data }) => new A.DataTexture(data, 1, 1));
    expect(back(new A.CubeTexture(textures as never)).images).toEqual(sides);
    for (const Kind of [A.Data3DTexture, A.DataArrayTexture]) {
      const deep = new Kind(new Uint8Array(8), 2, 2, 2) as A.Data3DTexture;
      deep.wrapR = A.RepeatWrapping;
      const again = back(deep as unknown as A.Texture) as unknown as A.Data3DTexture;
      expect(again.constructor as unknown).toBe(Kind);
      expect([again.image, again.wrapR]).toEqual([deep.image, A.RepeatWrapping]);
    }
  });

  test("without a picture is written without one, and so is one that nobody can write down", () => {
    expect(back(new A.Texture()).image).toBeNull();
    expect(warned).not.toHaveBeenCalled();
    const packed = new A.CompressedTexture([{ data: new Uint8Array(16), width: 4, height: 4 }], 4, 4, A.RGBA_BPTC_Format);
    expect(back(packed).image).toBeNull();
    expect(warned.mock.calls.flat().join()).toContain("It will come back without one");
  });

  test("with a picture from somewhere is written with its address where there is no canvas", () => {
    const texture = new A.Texture({ src: "pictures/a.png", width: 4, height: 4 } as never);
    expect(filed(scene(texture)).images[0].url).toBe("pictures/a.png");
    expect(back(texture).image).toEqual({ src: "pictures/a.png", width: 0, height: 0 });
  });

  test("by itself has its picture next to it", () => {
    const json = filed(dots());
    expect(json).toMatchObject({ metadata: { type: "Texture" }, wrap: [A.ClampToEdgeWrapping, A.ClampToEdgeWrapping] });
  });
});

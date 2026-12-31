/** The parts of the renderer that need no graphics card: what is drawn in which order, what the lamps come to, and how pictures are kept. */
import { describe, expect, test } from "bun:test";
import { pixelLayout } from "../core/gl/formats.ts";
import { Lights } from "../core/gl/lights.ts";
import {
  AlphaFormat,
  AmbientLight,
  BoxGeometry,
  BufferGeometry,
  ByteType,
  DataTexture,
  DirectionalLight,
  FloatType,
  Group,
  HalfFloatType,
  HemisphereLight,
  LightProbe,
  LineBasicMaterial,
  LineSegments,
  Mesh,
  MeshBasicMaterial,
  PerspectiveCamera,
  PointLight,
  RectAreaLight,
  RedFormat,
  RGBAFormat,
  RGBAIntegerFormat,
  RGBIntegerFormat,
  RGFormat,
  Scene,
  ShortType,
  SpotLight,
  SRGBColorSpace,
  UnsignedIntType,
  UnsignedShort4444Type,
  UnsignedShort5551Type,
  Vector3,
  Vector4,
  type Light,
  type Object3D,
} from "../core/index.ts";
import { strokes } from "./drawn.ts";

const camera = new PerspectiveCamera(60, 1, 0.1, 100);
camera.updateMatrixWorld();
const drawn = (scene: Object3D): string[] => strokes(scene, camera).flat();
const paint = new MeshBasicMaterial();
const glass = new MeshBasicMaterial({ transparent: true });
const shape = new BoxGeometry(1, 1, 1);
const box = (name: string, z: number, material = paint, order = 0) => {
  const mesh = new Mesh(shape, material);
  mesh.name = name;
  mesh.position.z = z;
  mesh.renderOrder = order;
  return mesh;
};

describe("the order of drawing", () => {
  test("solid things come first, the nearest of them before the others, and glass from the back to the front", () => {
    const scene = new Scene().add(box("far", -9), box("near glass", -2, glass), box("near", -3), box("far glass", -8, glass));
    expect(drawn(scene)).toEqual(["near", "far", "far glass", "near glass"]);
  });
  test("things with the same kind of material stay together", () => {
    const other = new MeshBasicMaterial({ fog: false });
    const scene = new Scene().add(box("a1", -2), box("b1", -3, other), box("a2", -4), box("b2", -5, other));
    expect(drawn(scene)).toEqual(["a1", "a2", "b1", "b2"]);
  });
  test("whoever has an order of its own keeps it, and a group has one for all that is in it", () => {
    const late = new Group().add(box("in the group", -2, paint, -5));
    late.renderOrder = 2;
    const scene = new Scene().add(late, box("last of the rest", -3, paint, 1), box("first", -9, paint, -1));
    expect(drawn(scene)).toEqual(["first", "last of the rest", "in the group"]);
  });
  test("whoever wants to be the very last of all is, even if there are two of them", () => {
    const scene = new Scene().add(
      box("last glass", -2, glass, Infinity),
      box("glass", -3, glass),
      box("last glass too", -1, glass, Infinity),
      box("last", -4, paint, Infinity),
      box("solid", -5),
    );
    expect(drawn(scene)).toEqual(["solid", "last", "glass", "last glass", "last glass too"]);
  });
  test("lines come in the order in which they were made, because they often lie in one plane", () => {
    const line = (name: string, z: number, length: number) => {
      const lines = new LineSegments(new BufferGeometry().setFromPoints([new Vector3(), new Vector3(length, 0, 0)]), new LineBasicMaterial());
      lines.name = name;
      lines.position.z = z;
      return lines;
    };
    expect(drawn(new Scene().add(line("far", -9, 1), line("near", -2, 2), line("middle", -4, 3)))).toEqual(["far", "near", "middle"]);
  });
  test("each part of a thing is drawn with its own material, unless that one is hidden", () => {
    const [front, hidden] = [new MeshBasicMaterial(), new MeshBasicMaterial({ visible: false })];
    const mesh = new Mesh(shape, [front, hidden, front, glass, front, front]);
    mesh.position.z = -3;
    expect(drawn(mesh)).toEqual(["#0", "#2", "#4", "#5", "#3"]);
  });
});

describe("what is left out", () => {
  test("whatever the camera cannot see", () => {
    const always = box("always", 50);
    always.frustumCulled = false;
    expect(drawn(new Scene().add(box("behind", 5), box("too far", -200), box("seen", -5), always)).sort()).toEqual(["always", "seen"]);
  });
  test("hidden things with all that belongs to them, but only the thing itself when it is on another layer", () => {
    const hidden = new Group().add(box("child of a hidden one", -3));
    hidden.visible = false;
    const elsewhere = box("elsewhere", -3).add(box("child", -1));
    elsewhere.layers.set(4);
    expect(drawn(new Scene().add(hidden, elsewhere))).toEqual(["child"]);
  });
});

describe("the lamps", () => {
  const lights = (...all: Light[]) => {
    const list = new Lights();
    for (const light of all) {
      light.updateMatrixWorld();
      list.add(light);
    }
    list.finish(camera);
    return list;
  };
  test("are counted by kind, and each count makes another code", () => {
    const caster = new DirectionalLight();
    caster.castShadow = true;
    const list = lights(
      new DirectionalLight(),
      caster,
      new SpotLight(),
      new PointLight(),
      new PointLight(),
      new HemisphereLight(),
      new AmbientLight(),
      new RectAreaLight(),
      new LightProbe(),
    );
    expect(list.countsOf(true)).toEqual({
      dirLights: 2,
      dirLightShadows: 1,
      cascades: false,
      spotLights: 1,
      spotLightShadows: 0,
      spotLightMaps: 0,
      spotLightShadowsWithMaps: 0,
      pointLights: 2,
      hemiLights: 1,
      areaLights: 1,
      probes: true,
      lamps: false,
      lampShadows: false,
    });
    const codes = [list, lights(), lights(new PointLight()), lights(new SpotLight()), lights(caster), lights(new DirectionalLight())].map((l) =>
      l.codeOf(true),
    );
    expect(new Set(codes).size).toBe(codes.length);
  });
  test("that throw shadows come first, so that a lamp and its shadow have the same number", () => {
    const [plain, caster] = [new DirectionalLight(0xffffff, 1), new DirectionalLight(0xffffff, 2)];
    caster.castShadow = true;
    const { values, casters } = lights(plain, caster);
    expect(casters).toEqual([caster]);
    expect(values.directionalLights!.value.map((l: { color: { r: number } }) => l.color.r)).toEqual([2, 1]);
    expect(values.directionalShadowMatrix!.value[0]).toBe(caster.shadow.matrix);
  });
  test("a lamp with a picture stands in front of its like, and brings the way from the world into the picture along", () => {
    const spot = (intensity: number, castShadow: boolean, map: DataTexture | null) => Object.assign(new SpotLight(0xffffff, intensity), { castShadow, map });
    const [one, two] = [new DataTexture(), new DataTexture()];
    const [neither, slide, shadow, both] = [spot(1, false, null), spot(2, false, one), spot(3, true, null), spot(4, true, two)];
    slide.position.set(0, 0, 5);
    const list = lights(neither, slide, shadow, both);
    expect(list.values.spotLights!.value.map((l: { color: { r: number } }) => l.color.r)).toEqual([4, 3, 2, 1]);
    expect(list.values.spotLightMap!.value).toEqual([two, one]);
    expect(list.countsOf(true)).toMatchObject({ spotLights: 4, spotLightShadows: 2, spotLightMaps: 2, spotLightShadowsWithMaps: 1 });
    // What it is aimed at lies in the middle of the picture, although nobody has drawn a shadow for it.
    const at = new Vector4(0, 0, 0, 1).applyMatrix4(list.values.spotLightMatrix!.value[2]);
    expect([at.x / at.w, at.y / at.w]).toEqual([expect.closeTo(0.5), expect.closeTo(0.5)]);
    expect(lights(neither).countsOf(true)).toMatchObject({ spotLights: 1, spotLightMaps: 0 });
    // Without a picture the next time, and nothing of it is left.
    slide.map = both.map = null;
    list.begin();
    for (const light of [neither, slide, shadow, both]) list.add(light);
    list.finish(camera);
    expect(list.values.spotLightMap!.value).toEqual([]);
    expect(list.countsOf(true)).toMatchObject({ spotLights: 4, spotLightShadows: 2, spotLightMaps: 0, spotLightShadowsWithMaps: 0 });
  });
  test("ambient light is one sum, and everything is as bright as its strength says", () => {
    const { values } = lights(new AmbientLight(0xffffff, 0.25), new AmbientLight(0xff0000, 0.5), new PointLight(0x00ff00, 3));
    expect(values.ambientLightColor!.value.toArray()).toEqual([0.75, 0.25, 0.25]);
    expect(values.pointLights!.value[0].color.toArray()).toEqual([0, 3, 0]);
  });
  test("a spot light is told by the cosines of its cone", () => {
    const spot = new SpotLight(0xffffff, 1, 0, Math.PI / 3, 0.5);
    spot.position.set(0, 2, 0);
    const [lamp] = lights(spot).values.spotLights!.value;
    expect([lamp.coneCos, lamp.penumbraCos]).toEqual([expect.closeTo(0.5), expect.closeTo(Math.cos(Math.PI / 6))]);
    expect(lamp.direction.toArray()).toEqual([expect.closeTo(0), expect.closeTo(1), expect.closeTo(0)]);
  });
});

describe("how a picture is kept", () => {
  /** Answers every name of WebGL with the name itself. */
  const gl = new Proxy({}, { get: (_, name) => name }) as WebGL2RenderingContext;
  const kept = (texture: DataTexture) => Object.values(pixelLayout(gl, texture)) as unknown as string[];

  test.each([
    [new DataTexture(null, 1, 1), ["RGBA8", "RGBA", "UNSIGNED_BYTE"]],
    [new DataTexture(null, 1, 1, RedFormat, FloatType), ["R32F", "RED", "FLOAT"]],
    [new DataTexture(null, 1, 1, RGFormat, HalfFloatType), ["RG16F", "RG", "HALF_FLOAT"]],
    [new DataTexture(null, 1, 1, RGBAIntegerFormat, UnsignedIntType), ["RGBA32UI", "RGBA_INTEGER", "UNSIGNED_INT"]],
    [new DataTexture(null, 1, 1, RGBIntegerFormat, ShortType), ["RGB16I", "RGB_INTEGER", "SHORT"]],
    [new DataTexture(null, 1, 1, RGBAFormat, UnsignedShort4444Type), ["RGBA4", "RGBA", "UNSIGNED_SHORT_4_4_4_4"]],
    [new DataTexture(null, 1, 1, RGBAFormat, UnsignedShort5551Type), ["RGB5_A1", "RGBA", "UNSIGNED_SHORT_5_5_5_1"]],
    [new DataTexture(null, 1, 1, AlphaFormat), ["ALPHA", "ALPHA", "UNSIGNED_BYTE"]],
  ])("%#", (texture, expected) => {
    expect(kept(texture)).toEqual(expected);
  });
  test("colours for the eye are kept as such, and a wish of one's own comes first", () => {
    const texture = new DataTexture(null, 1, 1);
    texture.colorSpace = SRGBColorSpace;
    expect(kept(texture)[0]).toBe("SRGB8_ALPHA8");
    texture.internalFormat = "RGBA4";
    expect(kept(texture)[0]).toBe("RGBA4");
  });
  test("what no card can keep is refused with its numbers", () => {
    expect(() => pixelLayout(gl, new DataTexture(null, 1, 1, RedFormat, ByteType))).toThrow(`format ${RedFormat} with type ${ByteType}`);
  });
});

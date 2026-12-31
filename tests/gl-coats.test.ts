/**
 * A renderer looks at a material once, and then only when it hears that something about it is another one. So every change has to be
 * heard, whatever it is and however it is made. And nothing may be looked at while nobody touches anything.
 */
import { afterEach, describe, expect, spyOn, test } from "bun:test";
import { Coats, type Coat } from "../core/gl/coats.ts";
import { Palette } from "../core/gl/palette.ts";
import type { State } from "../core/gl/state.ts";
import { FINE } from "./fine.ts";
import {
  AdditiveBlending,
  BackSide,
  Color,
  DoubleSide,
  Euler,
  GLSL3,
  LineBasicMaterial,
  LineDashedMaterial,
  MeshBasicMaterial,
  MeshDepthMaterial,
  MeshLambertMaterial,
  MeshMatcapMaterial,
  MeshNormalMaterial,
  MeshPhongMaterial,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  MeshToonMaterial,
  Plane,
  PointsMaterial,
  RawShaderMaterial,
  ShaderMaterial,
  ShadowMaterial,
  SpriteMaterial,
  Texture,
  Vector2,
  type Material,
} from "../core/index.ts";

const looked = spyOn(Coats.prototype as unknown as { look(coat: Coat): void }, "look");
const written = spyOn(Palette.prototype, "put");
const forget = (): void => void (looked.mockClear(), written.mockClear());
const work = (): [looked: number, written: number] => [looked.mock.calls.length, written.mock.calls.length];
afterEach(forget);

/** Nothing is sent to a card here, so none is needed. */
const renderer = (): Coats => new Coats({} as WebGL2RenderingContext, {} as State, () => {});
const kinds = [
  MeshBasicMaterial,
  MeshLambertMaterial,
  MeshPhongMaterial,
  MeshToonMaterial,
  MeshStandardMaterial,
  MeshPhysicalMaterial,
  MeshNormalMaterial,
  MeshMatcapMaterial,
  ShadowMaterial,
  MeshDepthMaterial,
  PointsMaterial,
  SpriteMaterial,
  LineBasicMaterial,
  LineDashedMaterial,
  ShaderMaterial,
  RawShaderMaterial,
];

/** What the table says about a material. */
const numbersOf = ({ home, row }: Coat, from = 0, to = 20): number[] => [...home.palette.numbers.subarray(row * 32 + from, row * 32 + to)];
/** Everything that is known about a material, but not under which numbers. */
function facts(coat: Coat) {
  const { kind, pictures, bits, channels, manner, far, cut, visible, yields, called, plain, single, whole } = coat;
  // The last ones are only written down for those that have something that others do not have.
  const few = coat.material instanceof MeshPhysicalMaterial ? 32 : 24;
  const numbers = kind < 0 ? [] : numbersOf(coat, 0, coat.rare || coat.material instanceof LineDashedMaterial ? few : 20);
  const rest = { rare: coat.rare, rareIds: coat.rareIds, high: coat.high, low: coat.low, planes: coat.planes, crossed: coat.crossed };
  return { alone: kind < 0, numbers, pictures: [...pictures], ...rest, bits, channels, manner, far, cut, visible, yields, called, plain, single, whole };
}
/** What is known when the next picture begins. Nobody asks for the material: whoever draws it only hears of changes. */
function heard(coats: Coats, { _coat }: Material): Coat {
  let coat = _coat!;
  while (coat.home !== coats) coat = coat.next!;
  coats.begin();
  coats.hear(coat.restless ? [coat] : []);
  return coat;
}
const fresh = (material: Material): ReturnType<typeof facts> => facts(renderer().of(material));

// biome-ignore lint/suspicious/noExplicitAny: any setting of any kind of material
type Loose = Record<string, any>;
type Change = [what: string, make: (material: Loose) => void];
/** What a shader is made of. Whoever changes that has to say so. */
const WORDS = new Set(["defines", "onBeforeCompile", "vertexShader", "fragmentShader", "glslVersion", "uniforms", "lights"]);
/** Where one more or something new would make no sense. */
const OTHER: Loose = { shadowSide: DoubleSide, glslVersion: GLSL3, blendSrcAlpha: 205, blendDstAlpha: 205, blendEquationAlpha: 101, clippingPlanes: [] };

function other(name: string, value: unknown): unknown {
  if (value === null) return OTHER[name] ?? new Texture();
  if (typeof value === "boolean") return !value;
  if (typeof value === "number") return value + 1;
  if (typeof value === "string") return `${value} `;
  if (typeof value === "function") return () => {};
  return { ...(value as object), WAVY: 1 };
}

/** The names under which everybody finds the settings of a material. */
function settingsOf(material: Material): string[] {
  const names = new Set(["onBeforeRender", "onBeforeCompile"]);
  for (const name in material) if (!/^_|^is[A-Z]|^(?:id|type|heard|ownUuid)$/.test(name)) names.add(name);
  return [...names];
}

/** Every change that one can think of for one setting: another value, and then the old one again. */
function changesOf(material: Material, name: string): Change[] {
  const value = (material as Loose)[name];
  const parts = value instanceof Color ? ["r", "g", "b"] : value instanceof Vector2 || value instanceof Euler ? ["x", "y"] : [];
  if (parts.length)
    return [
      ...parts.map((part): Change => [`${name}.${part}`, (m) => (m[name][part] = 0.4)]),
      [`all of ${name}`, (m) => m[name].copy(value.clone().set(0.1, 0.2, 0.3))],
      [`something else for ${name}`, (m) => (m[name] = value.clone())],
      [`something else for ${name} that is changed later`, (m) => (m[name][parts[0]!] = 0.7)],
      [`its own ${name} again`, (m) => (m[name] = value)],
    ];
  const next = other(name, value);
  const give = (m: Loose, what: unknown): void => {
    m[name] = what;
    if (WORDS.has(name)) m.needsUpdate = true;
  };
  return [
    [name, (m) => give(m, next)],
    [`${name} as it was`, (m) => give(m, value)],
  ];
}

/** Settings that make a difference to others. A kind takes what it knows. */
function busy<T extends Material>(material: T): T {
  const picture = new Texture();
  picture.channel = 2;
  const all: Loose = { side: BackSide, transparent: true, alphaTest: 0.3, map: picture, normalMap: picture, emissiveIntensity: 3, clearcoat: 0.5 };
  Object.assign(all, { color: 0x336699, emissive: 0x123456, blending: AdditiveBlending, premultipliedAlpha: true });
  Object.assign(all, { lightMap: picture, bumpMap: picture, displacementMap: picture, specularMap: picture, gradientMap: picture, matcap: picture });
  Object.assign(all, {
    dithering: true,
    sheen: 0.5,
    sheenColor: 0x998877,
    anisotropy: 0.5,
    anisotropyRotation: 0.5,
    clearcoatNormalMap: picture,
    sheenColorMap: picture,
  });
  material.setValues(Object.fromEntries(Object.entries(all).filter(([name]) => name in material)));
  return material;
}

describe("a change of a material", () => {
  const cases = kinds.flatMap((Kind) => [[Kind.name, () => new Kind()] as const, [`a busy ${Kind.name}`, () => busy(new Kind())] as const]);
  cases.push(["a MeshPhongMaterial cut by a plane", () => new MeshPhongMaterial({ clippingPlanes: [new Plane()], clipShadows: true })]);
  cases.push(["a MeshPhysicalMaterial with a film on it", () => new MeshPhysicalMaterial({ iridescence: 0.5, iridescenceMap: new Texture() })]);

  test.each(cases)("is known in the next picture, whatever it is that has changed (%s)", (_, make) => {
    for (const name of settingsOf(make())) {
      const material = make();
      const [often, seldom] = [renderer(), renderer()];
      let before = { ...often.of(material) };
      seldom.of(material);
      for (const [what, change] of changesOf(material, name)) {
        const { turn } = often;
        change(material);
        const coat = heard(often, material);
        expect([what, facts(coat)]).toEqual([what, fresh(material)]);
        // Whoever draws things together with others is told when that may not go on.
        const same = (["kind", "far", "cut", "yields", "restless", "high", "low", "planes", "crossed"] as const).every((fact) => coat[fact] === before[fact]);
        expect([what, often.turn === turn]).toEqual([what, same]);
        before = { ...coat };
      }
      expect([name, facts(heard(seldom, material))]).toEqual([name, fresh(material)]);
    }
  });

  test("that is more than a number in the table makes it another kind, because those of one kind are drawn as if they were the same", () => {
    // What is known of each by itself, what only those make use of who are drawn alone, and what nobody makes use of.
    const alike = "allowOverride name shadowSide userData version needsUpdate precision clipIntersection clipShadows";
    const lines = "wireframeLinewidth wireframeLinecap wireframeLinejoin linewidth linecap linejoin";
    const alone = "blendDst blendDstAlpha blendEquation blendEquationAlpha blendSrc blendSrcAlpha blendColor blendAlpha polygonOffsetFactor polygonOffsetUnits";
    const marks = "stencilWriteMask stencilFunc stencilRef stencilFuncMask stencilFail stencilZFail stencilZPass";
    // And what matters only together with a picture that is missing here.
    const mirrors = "envMapIntensity envMapRotation combine reflectivity refractionRatio";
    const relief = "lightMapIntensity bumpScale displacementScale displacementBias normalMapType";
    const free = new Set([alike, lines, alone, marks, mirrors, relief, ...Object.values(FINE)].join(" ").split(" "));
    for (const Kind of kinds) {
      // It is only like itself, whatever it is like.
      if ([PointsMaterial, ShaderMaterial, RawShaderMaterial].includes(Kind as never)) continue;
      const coats = renderer();
      // How strong a glow is makes no difference to something black.
      const make = (): Material => new Kind("emissive" in Kind.prototype ? { emissive: 0xffffff } : {});
      const { kind } = coats.of(make());
      const last = Kind === LineDashedMaterial ? 24 : 20;
      const numbers = numbersOf(coats.of(make()), 0, last).join();
      for (const name of settingsOf(make())) {
        const material = make();
        changesOf(material, name)[0]![1](material);
        const coat = coats.of(material);
        expect([Kind.name, name, coat.kind === kind && numbersOf(coat, 0, last).join() === numbers]).toEqual([Kind.name, name, free.has(name)]);
      }
    }
  });

  test("that is none is not told", () => {
    const material = busy(new MeshPhysicalMaterial());
    const coats = renderer();
    coats.of(material);
    forget();
    const loose = material as Loose;
    for (const name of settingsOf(material)) loose[name] = loose[name];
    for (const colour of [material.color, material.emissive, material.specularColor, material.sheenColor])
      colour.setRGB(colour.r, colour.g, colour.b).copy(colour.clone());
    for (const bumps of [material.normalScale, material.clearcoatNormalScale]) bumps.set(bumps.x, bumps.y);
    expect([coats.news.length, ...work()]).toEqual([0, 0, 0]);
  });

  test("tells nobody as long as it has not been drawn", () => {
    const material = new MeshStandardMaterial({ color: 0x336699 });
    material.color.r = 0.5;
    material.map = new Texture();
    expect(material._coat).toBeNull();
    expect(work()).toEqual([0, 0]);
  });

  test("of a shader that only knows how to draw one thing at a time lasts until it gets another shader", () => {
    const coats = renderer();
    const material = new MeshStandardMaterial();
    // Only a shader that somebody has changed can be of that sort.
    material.onBeforeCompile = () => {};
    const { kind } = coats.of(material);
    coats.part(coats.of(material));
    expect(heard(coats, material).kind).not.toBe(kind);
    expect(coats.of(material).single).toBe(true);
    material.needsUpdate = true;
    expect(heard(coats, material).single).toBe(false);
  });
});

describe("a number of a material", () => {
  test("is written down at once and alone, and nobody looks at the material again", () => {
    const [coats, other] = [renderer(), renderer()];
    const material = new MeshPhysicalMaterial();
    const coat = coats.of(material);
    const { turn } = coats;
    const more = other.of(material);
    forget();
    material.color.setRGB(0.1, 0.2, 0.3);
    // Once for each renderer.
    expect(written.mock.calls.map(([, group]) => group)).toEqual([0, 0]);
    Object.assign(material, {
      opacity: 0.5,
      emissiveIntensity: 2,
      roughness: 0.25,
      metalness: 0.75,
      clearcoatRoughness: 0.125,
      ior: 2,
      specularIntensity: 0.5,
    });
    material.emissive.r = 1;
    material.normalScale.y = 4;
    material.specularColor.b = 0;
    const expected = [0.1, 0.2, 0.3, 0.5, 2, 0, 0, 0.25, 0.75, 0, 1, 0, 1, 4, 0.125, 2, 1, 1, 0, 0.5].map(Math.fround);
    expect([numbersOf(coat), numbersOf(more)]).toEqual([expected, expected]);
    expect([coats.news.length, coats.hear([]), looked.mock.calls.length]).toEqual([0, turn, 0]);
  });

  test("is sent with nothing but the line of the table that it stands in", () => {
    const coats = renderer();
    const materials = Array.from({ length: 1000 }, () => new MeshBasicMaterial());
    materials.forEach((material) => coats.of(material));
    const { palette } = coats;
    // What is written from now on is newer than what has been sent.
    palette.table.send = () => {};
    coats.send();
    const before = palette.rows.slice();
    materials[700]!.color.g = 0.5;
    const changed = [...palette.rows].flatMap((at, i) => (at === before[i] ? [] : [i]));
    expect(changed).toEqual([Math.floor(coats.of(materials[700]!).row / (4096 / 32))]);
  });

  test("turns a sprite without making another kind of it", () => {
    const coats = renderer();
    const [still, turned] = [new SpriteMaterial(), new SpriteMaterial()].map((material) => coats.of(material));
    (turned!.material as SpriteMaterial).rotation = 0.5;
    expect([coats.news.length, numbersOf(turned!, 8, 9), heard(coats, turned!.material).kind]).toEqual([0, [0.5], still!.kind]);
  });

  test("does no harm where a colour or the bumps have been taken away", () => {
    const material = new MeshPhysicalMaterial({ roughness: 0.5 });
    const coats = renderer();
    const coat = coats.of(material);
    const loose = material as Loose;
    for (const name of ["color", "emissive", "normalScale", "specularColor"]) loose[name] = null;
    heard(coats, material);
    material.opacity = material.roughness = material.ior = material.specularIntensity = 0.25;
    expect(numbersOf(coat)).toEqual([0, 0, 0, 0.25, 0, 0, 0, 0.25, 0, 0, 1, 0, 0, 0, 0, 0.25, 0, 0, 0, 0.25]);
  });
});

describe("a colour", () => {
  test("that somebody has put in the place of a material's own is looked at for every picture, but only once", () => {
    const material = new MeshBasicMaterial();
    const coats = renderer();
    const own = material.color;
    coats.of(material);
    const lent = (material.color = new Color(1, 0, 0));
    expect(heard(coats, material).restless).toBe(true);
    lent.setRGB(0, 1, 0);
    forget();
    const coat = heard(coats, material);
    expect([numbersOf(coat, 0, 4), written.mock.calls.length]).toEqual([[0, 1, 0, 1], 2]);
    for (let i = 0; i < 5; i++) coats.of(material);
    expect(written).toHaveBeenCalledTimes(2);
    // Its own is still there, and still says what happens to it.
    material.color = own.set(0x0000ff);
    expect(heard(coats, material).restless).toBe(false);
    own.g = 1;
    expect(numbersOf(coat, 0, 4)).toEqual([0, 1, 1, 1]);
  });

  test("that belongs to another material is seen on both", () => {
    const [mine, yours] = [new MeshBasicMaterial(), new MeshStandardMaterial()];
    const coats = renderer();
    mine.color = yours.emissive = yours.color;
    for (const material of [mine, yours]) coats.of(material);
    yours.color.setRGB(0.25, 0.5, 0.75);
    const [one, two] = [heard(coats, mine), heard(coats, yours)];
    for (const seen of [numbersOf(one, 0, 3), numbersOf(two, 0, 3), numbersOf(two, 4, 7)]) expect(seen).toEqual([0.25, 0.5, 0.75]);
  });

  test("says nothing when a copy of it is changed", () => {
    const material = new MeshStandardMaterial({ color: 0xff0000 });
    renderer().of(material);
    forget();
    const [colour, bumps] = [material.color.clone(), material.normalScale.clone()];
    colour.set(0x00ff00);
    bumps.set(3, 4);
    expect([colour.getHex(), material.color.getHex()]).toEqual([0x00ff00, 0xff0000]);
    expect([bumps.toArray(), material.normalScale.toArray()]).toEqual([
      [3, 4],
      [1, 1],
    ]);
    expect(work()).toEqual([0, 0]);
  });

  test("is heard as well when it is changed through something that is wrapped around it", () => {
    const wrap = <T extends object>(what: T): T =>
      new Proxy(what, {
        get(of, name, self) {
          const value = Reflect.get(of, name, self);
          return value !== null && typeof value === "object" ? wrap(value) : value;
        },
      });
    const material = new MeshStandardMaterial();
    const coats = renderer();
    const coat = coats.of(material);
    const wrapped = wrap(material);
    const seen = (): number[] => {
      coats.begin();
      const { turn } = coats;
      // Whoever hears that something is new asks for every material again.
      if (coats.hear([]) !== turn) coats.of(material);
      return [...numbersOf(coat, 0, 4), ...numbersOf(coat, 12, 13)];
    };
    wrapped.color.setRGB(0.5, 0.25, 0);
    expect(seen()).toEqual([0.5, 0.25, 0, 1, 1]);
    wrapped.normalScale.x = 2;
    wrapped.opacity = 0.5;
    expect(seen()).toEqual([0.5, 0.25, 0, 0.5, 2]);
    wrapped.transparent = true;
    expect(facts(heard(coats, material))).toEqual(fresh(material));
    // Whoever asks for it by the wrapped one gets the same.
    expect([coats.of(wrapped).row, coats.palette.count]).toEqual([coat.row, 1]);
  });
});

describe("a material that was made by copying every field of another one", () => {
  test("is one of its own, even if the other one had been drawn before", () => {
    const from = new MeshStandardMaterial({ color: 0x112233, opacity: 0.5 });
    const coats = renderer();
    const { row } = coats.of(from);
    for (const copy of [new MeshStandardMaterial(), Object.create(MeshStandardMaterial.prototype)] as MeshStandardMaterial[]) {
      Object.assign(copy, from);
      copy.opacity = 0.25;
      copy.side = DoubleSide;
      expect(coats.of(copy).row).not.toBe(row);
      expect(facts(coats.of(copy))).toEqual(fresh(copy));
      // They share their colours.
      copy.color.r = 1;
      expect(facts(heard(coats, copy))).toEqual(fresh(copy));
    }
    expect(facts(heard(coats, from))).toEqual(fresh(from));
    expect([coats.of(from).row, from.opacity]).toEqual([row, 0.5]);
  });
});

/**
 * What a renderer keeps of materials from picture to picture: one line of a table for each of them, a number for each kind, and who is
 * drawn with whom. None of that may cost anything while nobody touches them.
 */
import { afterEach, describe, expect, spyOn, test } from "bun:test";
import { Coats, type Coat } from "../core/gl/coats.ts";
import { Depths } from "../core/gl/depths.ts";
import { Palette } from "../core/gl/palette.ts";
import { Roster } from "../core/gl/roster.ts";
import type { State } from "../core/gl/state.ts";
import {
  BackSide,
  BoxGeometry,
  DoubleSide,
  FrontSide,
  Mesh,
  MeshBasicMaterial,
  MeshDepthMaterial,
  MeshLambertMaterial,
  MeshPhongMaterial,
  MeshStandardMaterial,
  OrthographicCamera,
  PerspectiveCamera,
  Scene,
  Texture,
  Vector2,
  type Material,
} from "../core/index.ts";
import { dice } from "./gpu/alike.ts";
import { Looker } from "./drawn.ts";

const looked = spyOn(Coats.prototype as unknown as { look(coat: Coat): void }, "look");
const written = spyOn(Palette.prototype, "put");
const forget = (): void => void (looked.mockClear(), written.mockClear());
const work = (): [looked: number, written: number] => [looked.mock.calls.length, written.mock.calls.length];
afterEach(forget);

/** Nothing is sent to a card here, so none is needed. */
const renderer = (): Coats => new Coats({} as WebGL2RenderingContext, {} as State, () => {});

/** Looks at a scene whose things are all made of materials of their own. */
class Crowded extends Looker {
  readonly materials: MeshStandardMaterial[];

  constructor(count: number) {
    const scene = new Scene();
    const shape = new BoxGeometry(0.1, 0.1, 0.1);
    const materials = Array.from({ length: count }, (_, i) => new MeshStandardMaterial({ color: i * 1000 }));
    for (const [i, material] of materials.entries()) {
      const mesh = new Mesh(shape, material);
      mesh.name = `${i}`;
      mesh.castShadow = i % 2 === 0;
      mesh.position.set((i % 32) / 4 - 4, Math.floor(i / 32) / 4 - 4, -12);
      scene.add(mesh);
    }
    super(scene, new PerspectiveCamera(60, 1, 0.1, 100));
    this.materials = materials;
    this.look();
    this.look();
    forget();
  }
  /** How many strokes it takes, and how much had to be done for that. Whoever is asked for after the picture was drawn does not count. */
  picture(): [strokes: number, looked: number, written: number] {
    this.look();
    this.shadows(new OrthographicCamera(-9, 9, 9, -9, 0.1, 60));
    return [this.queue.solid.length || this.solid, ...work()];
  }
}

describe("a thousand materials", () => {
  test("are not looked at while nobody touches them", () => {
    const crowded = new Crowded(1000);
    const { roster, coats } = crowded;
    const [turn, met] = [roster.turn, coats.turn];
    for (let i = 0; i < 3; i++) expect(crowded.picture()).toEqual([1, 0, 0]);
    expect([roster.turn, coats.turn]).toEqual([turn, met]);
  });

  test("of which a few change their colours cost only those few, however often they are drawn", () => {
    const crowded = new Crowded(1000);
    const { roster } = crowded;
    const { turn } = roster;
    for (let i = 0; i < 1000; i += 100) crowded.materials[i]!.color.setRGB(0.5, i / 1000, 0);
    expect(crowded.picture()).toEqual([1, 0, 10]);
    expect(crowded.picture()).toEqual([1, 0, 10]);
    expect(roster.turn).toBe(turn);
  });

  test("of which one becomes another kind cost one look, and only its thing is put somewhere else", () => {
    const crowded = new Crowded(1000);
    const { turn } = crowded.roster;
    crowded.materials[500]!.side = DoubleSide;
    const [strokes, seen] = crowded.picture();
    expect([strokes, seen]).toEqual([2, 1]);
    // It has left the crowd of what is seen and that of what throws shadows, and has come into two others.
    expect(crowded.roster.turn - turn).toBeLessThanOrEqual(3);
    forget();
    expect(crowded.picture()).toEqual([2, 0, 0]);
  });
});

describe("the table", () => {
  test("has a place for every material that is in use, and gives those that are free again to new ones", async () => {
    const coats = renderer();
    const roll = dice(7);
    let alive: Material[] = [];
    for (let round = 0; round < 25; round++) {
      // Some are thrown away, some are only forgotten, and some stay for a while.
      for (let i = 0; i < 100; i++) {
        const material = new MeshBasicMaterial();
        coats.of(material);
        const fate = roll();
        if (fate < 0.4) alive.push(material);
        else if (fate < 0.7) material.dispose();
      }
      alive = alive.filter((material) => roll() < 0.8 || (roll() < 0.5 && void material.dispose()));
      // The two spies remember everybody.
      forget();
      (Bun as unknown as { gc(force: boolean): void }).gc(true);
      await new Promise((resolve) => setTimeout(resolve, 2));
      expect(new Set(alive.map((material) => coats.of(material).row)).size).toBe(alive.length);
    }
    // 2,500 have come, and never were there more than a few hundred at a time.
    expect(coats.palette.count).toBeLessThan(500);
    // The memory is swept 25 times, and a busy machine takes its time.
  }, 60_000);

  test("does not give a place away twice, whoever is told of it first", () => {
    const coats = renderer();
    const material = new MeshBasicMaterial();
    const { row } = coats.of(material);
    material.dispose();
    material.dispose();
    const next = [1, 2, 3].map(() => coats.of(new MeshBasicMaterial()).row);
    expect([next.includes(row), new Set(next).size]).toEqual([true, 3]);
  });
});

describe("what is written down of a material", () => {
  const rowOf = (coats: Coats, material: Material): number[] => {
    coats.hear([]);
    const { row } = coats.of(material);
    return [...coats.palette.numbers.subarray(row * 32, row * 32 + 32)];
  };

  test("has its bumps the other way round when it is seen from behind", () => {
    const coats = renderer();
    const picture = new Texture();
    const both = [FrontSide, BackSide].map((side) => new MeshPhongMaterial({ normalScale: new Vector2(0.5, 2), bumpMap: picture, bumpScale: 3, side }));
    const [front, back] = both.map((material) => rowOf(coats, material));
    expect([front![12], front![13], front![23]]).toEqual([0.5, 2, 3]);
    expect([back![12], back![13], back![23]]).toEqual([-0.5, -2, -3]);
    both[1]!.side = FrontSide;
    expect(rowOf(coats, both[1]!)).toEqual(front!);
  });
  test("is what it is after another one has been copied onto it, though it was drawn before", () => {
    const coats = renderer();
    const [from, onto] = [
      new MeshPhongMaterial({ color: 0x336699, specular: 0xff0000, shininess: 7, opacity: 0.5, transparent: true }),
      new MeshPhongMaterial(),
    ];
    const { kind } = coats.of(onto);
    onto.copy(from);
    expect(rowOf(coats, onto)).toEqual(rowOf(coats, from));
    expect([coats.of(onto).kind === kind, coats.of(onto).kind === coats.of(from).kind]).toEqual([false, true]);
  });
});

describe("a material of which only the edges are drawn", () => {
  test("has no faces and no bumps, so it makes no difference what those are like", () => {
    const coats = renderer();
    const kind = (settings: object): number => coats.of(new MeshPhongMaterial(settings)).kind;
    const [one, other] = [{ bumpMap: new Texture() }, { bumpMap: new Texture() }];
    expect(kind({ wireframe: true, flatShading: true })).toBe(kind({ wireframe: true }));
    expect(kind({ wireframe: true, ...one })).toBe(kind({ wireframe: true, ...other }));
    expect([kind({ flatShading: true }) === kind({}), kind(one) === kind(other)]).toEqual([false, false]);
  });
});

describe("the shadow of a material", () => {
  /** How often everybody who draws shadows is told that they are not what they were. */
  const told = (looker: Looker, change: () => void): number => {
    looker.look();
    const { turn } = looker.roster;
    change();
    looker.look();
    return looker.roster.turn - turn;
  };
  const caster = (material: Material): Looker => {
    const mesh = new Mesh(new BoxGeometry(), material);
    mesh.castShadow = true;
    mesh.position.z = -5;
    const scene = new Scene();
    scene.add(mesh);
    return new Looker(scene, new PerspectiveCamera(60, 1, 0.1, 100));
  };

  test("is drawn again when a picture lifts its points higher or its holes grow, and not for a colour", () => {
    const material = new MeshLambertMaterial({ displacementMap: new Texture() });
    const looker = caster(material);
    expect(told(looker, () => {})).toBe(0);
    expect(told(looker, () => material.color.set(0xff0000))).toBe(0);
    expect(told(looker, () => (material.displacementScale = 3))).toBeGreaterThan(0);
    expect(told(looker, () => (material.displacementBias = 1))).toBeGreaterThan(0);
    expect(told(looker, () => (material.alphaTest = 0.5))).toBeGreaterThan(0);
    expect(told(looker, () => (material.alphaTest = 0.6))).toBeGreaterThan(0);
    expect(told(looker, () => (material.wireframe = true))).toBeGreaterThan(0);
    expect(told(looker, () => {})).toBe(0);
  });
  test("is as full of gaps as the thing itself when only the edges of its triangles are drawn", () => {
    const [coats, depths] = [renderer(), new Depths()];
    const [solid, wired] = [false, true].map((wireframe) => new MeshLambertMaterial({ wireframe }));
    const holed = new MeshLambertMaterial({ alphaTest: 0.5 });
    const wires = (material: Material): boolean => (depths.of(material, coats.of(material), undefined) as MeshDepthMaterial).wireframe;
    expect([wires(solid!), wires(wired!), wires(holed), wires(solid!)]).toEqual([false, true, false, false]);
    holed.wireframe = true;
    expect([wires(holed), coats.of(solid!).kind === coats.of(wired!).kind]).toEqual([true, false]);
  });
});

describe("kinds", () => {
  test("that nothing is made of any more are forgotten, and the others keep their numbers", () => {
    const coats = renderer();
    const stays = [new MeshBasicMaterial(), new MeshBasicMaterial({ map: new Texture() }), new MeshStandardMaterial()];
    const before = stays.map((material) => coats.of(material).kind);
    for (let i = 0; i < 5000; i++) {
      const material = new MeshBasicMaterial({ map: new Texture() });
      coats.of(material);
      material.dispose();
    }
    expect((coats as unknown as { kinds: Map<string, number> }).kinds.size).toBeLessThan(2000);
    // Whoever comes later belongs to those who have been there all the time.
    const later = [new MeshBasicMaterial(), stays[1]!.clone(), new MeshStandardMaterial()];
    expect(later.map((material) => coats.of(material).kind)).toEqual(before);
    expect(stays.map((material) => coats.of(material).kind)).toEqual(before);
  });
});

describe("a material that takes the place of others", () => {
  const camera = new PerspectiveCamera(60, 1, 0.1, 100);
  const shape = new BoxGeometry();
  /** One picture of three boxes, all drawn with the same material as far as they allow it. */
  class Covered extends Looker {
    readonly own = [new MeshBasicMaterial(), new MeshStandardMaterial(), new MeshBasicMaterial({ transparent: true })];
    readonly cover = new MeshLambertMaterial();
    override readonly roster: Roster;

    constructor() {
      super(new Scene(), camera);
      for (const [i, material] of this.own.entries()) {
        const mesh = new Mesh(shape, material);
        mesh.name = `${i}`;
        mesh.position.z = -5 - i;
        this.scene.add(mesh);
      }
      this.roster = new Roster(this.coats, new Depths(), this.stock, this.scene, camera.layers.mask, this.cover);
    }
  }

  test("does so in the next picture for whoever allows it, and not for others", () => {
    const covered = new Covered();
    const { own, cover } = covered;
    expect(covered.look()).toEqual([["0", "1", "2"]]);
    own[1]!.allowOverride = false;
    expect(covered.look()).toEqual([["0", "2"], ["1"]]);
    own[1]!.allowOverride = true;
    cover.transparent = true;
    expect([covered.look().flat(), covered.solid]).toEqual([["2", "1", "0"], 0]);
    own[0]!.visible = false;
    expect(covered.look().flat()).toEqual(["2", "1"]);
  });

  test("costs nothing while nobody touches it or those whose place it takes", () => {
    const covered = new Covered();
    covered.look();
    covered.look();
    const { turn } = covered.roster;
    forget();
    covered.cover.color.r = 0.5;
    covered.look();
    covered.look();
    expect([covered.roster.turn, ...work()]).toEqual([turn, 0, 1]);
  });

  test("in the shadows may be shared by things with other holes, and still comes to rest", () => {
    const scene = new Scene();
    const custom = new MeshDepthMaterial();
    const materials = [new MeshBasicMaterial(), new MeshBasicMaterial({ map: new Texture(), alphaTest: 0.5 })];
    for (const [i, material] of materials.entries()) {
      const mesh = new Mesh(shape, material);
      mesh.name = `${i}`;
      mesh.position.z = -5;
      mesh.castShadow = true;
      mesh.customDepthMaterial = custom;
      scene.add(mesh);
    }
    const looker = new Looker(scene, camera);
    looker.look();
    looker.look();
    const turns = [looker.roster.turn, looker.coats.turn];
    for (let i = 0; i < 3; i++) looker.look();
    expect([looker.roster.turn, looker.coats.turn]).toEqual(turns);
    expect(
      looker
        .shadows(new OrthographicCamera(-9, 9, 9, -9, 0.1, 60))
        .flat()
        .sort(),
    ).toEqual(["0", "1"]);
  });
});

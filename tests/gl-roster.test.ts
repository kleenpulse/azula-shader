/**
 * The renderer keeps from picture to picture what is in a scene, and only hears what is new. So whatever happens to a scene, it has to
 * be drawn as if it had been built that way from the start. Here everything happens to it that one can think of, at random.
 */
import { expect, test } from "bun:test";
import {
  AdditiveBlending,
  BackSide,
  BoxGeometry,
  Color,
  CustomBlending,
  DirectionalLight,
  DoubleSide,
  FrontSide,
  Group,
  InstancedMesh,
  Layers,
  LineBasicMaterial,
  LineSegments,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  NormalBlending,
  Object3D,
  OrthographicCamera,
  PerspectiveCamera,
  PlaneGeometry,
  PointLight,
  Points,
  PointsMaterial,
  Scene,
  SphereGeometry,
  Texture,
  Vector2,
  Vector3,
  type BufferAttribute,
  type BufferGeometry,
  type Material,
} from "../core/index.ts";
import { PLACE, places, WORLD } from "../core/objects/places.ts";
import { Looker } from "./drawn.ts";

/** The same numbers in the same order on every run. */
function dice(seed: number): () => number {
  let s = seed * 7919 + 1;
  return () => {
    s = (Math.imul(s, 1103515245) + 12345) >>> 0;
    return ((s >>> 8) & 0xffffff) / 0x1000000;
  };
}

/** Somebody's own kind of material. Its fields stand in the place of two settings, and nobody hears when they are changed. */
class Own extends MeshStandardMaterial {
  override opacity = 0.5;
  override side = DoubleSide as Material["side"];
}

class Play {
  readonly roll: () => number;
  readonly scene = new Scene();
  readonly camera = new PerspectiveCamera(60, 1, 0.1, 60);
  readonly sun = new OrthographicCamera(-20, 20, 20, -20, 0.1, 60);
  readonly said: string[] = [];
  readonly shared = new Layers();
  private born = 0;
  private readonly shapes = [new BoxGeometry(), new SphereGeometry(0.7, 6, 4), new PlaneGeometry(2, 2)];
  private readonly pictures = [new Texture(), new Texture()];
  /** Colours that have been put in the place of those of a material, and may be changed at any time. */
  private readonly colours = [new Color(0x224466)];
  readonly paints: Material[];

  constructor(seed: number) {
    this.roll = dice(seed);
    const make = () =>
      new MeshStandardMaterial({ color: this.roll() * 0xffffff, transparent: this.roll() < 0.3, side: this.one([FrontSide, BackSide, DoubleSide]) });
    this.paints = [...Array.from({ length: 6 }, make), new MeshBasicMaterial(), new MeshBasicMaterial({ transparent: true, side: DoubleSide })];
    this.paints.push(new MeshPhysicalMaterial(), new Own(), new Own());
    this.camera.position.z = 20;
    for (let i = 0; i < 40; i++) this.place(this.make());
  }
  one<T>(list: readonly T[]): T {
    return list[Math.floor(this.roll() * list.length)]!;
  }
  where = (): number => (this.roll() - 0.5) * 24;

  make(): Object3D {
    const { roll } = this;
    const kind = roll();
    let object: Object3D;
    if (kind < 0.62) object = new Mesh(this.one(this.shapes), this.one(this.paints));
    else if (kind < 0.7)
      object = new Mesh(
        this.shapes[0]!,
        Array.from({ length: 6 }, () => this.one(this.paints)),
      );
    else if (kind < 0.82) object = new Group();
    else if (kind < 0.86) object = new LineSegments(this.shapes[0]!, new LineBasicMaterial());
    else if (kind < 0.9) object = new Points(this.shapes[0]!, new PointsMaterial());
    else if (kind < 0.94) object = new InstancedMesh(this.shapes[0]!, this.paints[0]!, 2);
    else object = this.one([new PointLight(), new DirectionalLight()]);
    object.name = `${object.type}${this.born++}`;
    object.position.set(this.where(), this.where(), this.where());
    return object;
  }
  get all(): Object3D[] {
    const list: Object3D[] = [];
    this.scene.traverse((o) => void list.push(o));
    return list;
  }
  /** Puts something into anything that is not inside of it. */
  place(object: Object3D): void {
    const inside = new Set<Object3D>();
    object.traverse((o) => void inside.add(o));
    const free = this.all.filter((o) => !inside.has(o) && (o === this.scene || (o as Group).isGroup || this.roll() < 0.05));
    this.leave(object);
    this.one([this.scene, ...free]).add(object);
  }
  /** Something that was put into a list by hand has to be taken out by hand as well. */
  leave(object: Object3D): void {
    const { children } = this.scene;
    if (object.parent) object.removeFromParent();
    else if (children.includes(object)) children.splice(children.indexOf(object), 1);
  }

  readonly changes: Record<string, (o: Object3D) => void> = {
    move: (o) => o.position.set(this.where(), this.where(), this.where()),
    "move a little": (o) => void (o.position.x += 0.1),
    "turn by angles": (o) => void (o.rotation.y = this.roll() * 6),
    "turn by angles in another order": (o) => void o.rotation.set(this.roll() * 6, this.roll() * 6, 1, "YXZ"),
    "turn by a quaternion": (o) => void o.quaternion.setFromAxisAngle(new Vector3(0, 0, 1), this.roll() * 6),
    "look somewhere": (o) => o.lookAt(this.where(), this.where(), this.where()),
    grow: (o) => void o.scale.setScalar(0.2 + this.roll() * 3),
    mirror: (o) => void (o.scale.x *= -1),
    vanish: (o) => void o.scale.set(1, 0, 1),
    hide: (o) => void (o.visible = false),
    show: () => this.all.forEach((o) => void (o.visible = true)),
    "throw a shadow": (o) => void (o.castShadow = !o.castShadow),
    "take a shadow": (o) => void (o.receiveShadow = !o.receiveShadow),
    "be drawn always": (o) => void (o.frustumCulled = !o.frustumCulled),
    "have an order": (o) => void (o.renderOrder = Math.floor(this.roll() * 3)),
    "have another layer": (o) => o.layers.toggle(this.one([0, 1])),
    "share layers": (o) => void (o.layers = this.shared),
    "change what is shared": () => this.shared.toggle(0),
    "another material": (o) => this.dress(o, this.one(this.paints)),
    "several materials": (o) =>
      this.dress(
        o,
        Array.from({ length: 6 }, () => this.one(this.paints)),
      ),
    "one of several materials": (o) => {
      const { material } = o as Mesh;
      if (Array.isArray(material)) material[2] = this.one(this.paints);
    },
    "another shape": (o) => this.shape(o, () => this.one(this.shapes)),
    "another depth material": (o) => void (o.customDepthMaterial = o.customDepthMaterial ? undefined : new MeshBasicMaterial()),
    "want to be called": (o) => void (o.onBeforeRender = this.roll() < 0.5 ? () => {} : Object3D.prototype.onBeforeRender),
    "matrices are asked for": (o) => void o.matrixWorld,
    "a matrix by hand": (o) => {
      o.matrixAutoUpdate = false;
      o.matrix.makeTranslation(this.where(), this.where(), this.where());
    },
    "a matrix that squeezes": (o) => {
      o.matrixAutoUpdate = false;
      o.matrix.set(1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0.01, 1);
    },
    "no matrix by hand": () => this.all.forEach((o) => void (o.matrixAutoUpdate = true)),
    come: () => this.place(this.make()),
    "come with others in it": () => this.place(new Group().add(this.make(), new Group().add(this.make(), new Group().add(this.make())))),
    go: (o) => this.leave(o),
    "go somewhere else": (o) => {
      if (o !== this.scene) this.place(o);
    },
    clear: (o) => {
      if (this.roll() < 0.2 && o !== this.scene) o.clear();
    },
    "clear the list of children": (o) => {
      if (this.roll() < 0.5 && o !== this.scene) for (const child of o.children.splice(0)) child.parent = null;
    },
    "another list of children": (o) => {
      if (o.children.length) o.children = o.children.slice(1);
    },
    "put into the list": () => void this.scene.children.push(this.make()),
    "a colour": () => this.lit("color", (m) => m.color.setHex(this.roll() * 0xffffff)),
    "a part of a colour": () => this.lit("color", (m) => (m.color[this.one(["r", "g", "b"] as const)] = this.roll())),
    "a colour, step by step": () => this.lit("color", (m) => m.color.copy(this.one(this.colours)).multiplyScalar(this.roll())),
    "another colour in its place": () => this.lit("color", (m) => this.colours.push((m.color = new Color(this.roll(), 0, 1)))),
    "a colour that several have": () => this.lit("color", (m) => (m.color = this.one(this.colours))),
    "the colour of another material": () => this.lit("color", (m) => this.lit("color", (other) => (m.color = other.color))),
    "a colour that was put somewhere": () => void this.one(this.colours).setRGB(this.roll(), this.roll(), 0),
    "a glow": () => this.lit("emissive", (m) => m.emissive.setRGB(this.roll(), 0, this.roll())),
    "a stronger glow": () => this.lit("emissive", (m) => (m.emissiveIntensity = this.roll() * 5)),
    "a glow in its own colour": () => this.lit("emissive", (m) => (m.emissive = m.color)),
    "a number of a material": () => {
      const name = this.one(["opacity", "roughness", "metalness", "aoMapIntensity", "ior", "specularIntensity", "clearcoat", "clearcoatRoughness"] as const);
      this.lit(name, (m) => (m[name] = this.one([0, this.roll()])));
    },
    "several numbers of a material": () =>
      this.lit("roughness", (m) => m.setValues({ opacity: this.roll(), roughness: this.roll(), color: this.roll() * 0xffffff })),
    "a colour that is mirrored": () => this.lit("specularColor", (m) => m.specularColor.setScalar(this.roll())),
    "deeper bumps": () => this.lit("normalScale", (m) => (m.normalScale.x = this.roll() * 3)),
    "other bumps": () => this.lit("normalScale", (m) => (m.normalScale = new Vector2(this.roll(), 1))),
    "a picture of bumps": () => this.lit("normalMap", (m) => (m.normalMap = m.normalMap ? null : this.one(this.pictures))),
    "a picture that is read with other coordinates": () => void (this.one(this.pictures).channel = this.one([0, 1, 2])),
    "something to mirror": () => this.lit("envMap", (m) => (m.envMap = m.envMap ? null : this.pictures[0]!)),
    "shadows from another side": () => this.paint((m) => (m.shadowSide = this.one([null, FrontSide, BackSide, DoubleSide]))),
    "another way to lay it over the picture": () => {
      const name = this.one([
        "depthTest",
        "depthWrite",
        "colorWrite",
        "vertexColors",
        "alphaToCoverage",
        "premultipliedAlpha",
        "polygonOffset",
        "fog",
      ] as const);
      this.lit(name, (m) => (m[name] = !m[name]));
    },
    "drawn once or twice": () => this.paint((m) => (m.forceSinglePass = !m.forceSinglePass)),
    "another blending": () => this.paint((m) => (m.blending = this.one([NormalBlending, AdditiveBlending, CustomBlending]))),
    "flat faces": () => this.lit("flatShading", (m) => (m.flatShading = !m.flatShading)),
    "all settings of another material": () =>
      this.paint((m) => {
        m.copy(this.one(this.paints.filter((other) => other.constructor === m.constructor)));
        // Words for its shader are among them.
        m.needsUpdate = true;
      }),
    "words for a shader": () => this.lit("defines", (m) => m.defines && ((m.defines.WAVY = 1), (m.needsUpdate = true))),
    "throw a material away": () => this.paint((m) => m.dispose()),
    "change a depth material": (o) => void (o.customDepthMaterial && (o.customDepthMaterial.side = this.one([FrontSide, BackSide, DoubleSide]))),
    "the depth material of another": (o) => void (o.customDepthMaterial = this.one(this.all).customDepthMaterial),
    "be seen through": () => this.paint((m) => (m.transparent = !m.transparent)),
    "another side": () => this.paint((m) => (m.side = this.one([FrontSide, BackSide, DoubleSide]))),
    "a hidden material": () => this.paint((m) => (m.visible = !m.visible)),
    "holes in a material": () => this.paint((m) => (m.alphaTest = m.alphaTest ? 0 : 0.5)),
    "a picture on a material": () => this.lit("map", (m) => (m.map = m.map ? null : this.one(this.pictures))),
    "a material that wants to be called": () =>
      this.paint((m) => (m.onBeforeRender = this.roll() < 0.5 ? () => {} : MeshBasicMaterial.prototype.onBeforeRender)),
    "another shader": () => this.paint((m) => (m.needsUpdate = true)),
    "a shape like another": (o) => this.shape(o, (g) => g.clone()),
    "a shape that is almost like another": (o) =>
      this.shape(o, (g) => {
        const other = g.clone();
        other.attributes.position!.setX(this.point(g), this.roll());
        return other;
      }),
    "a shape without pictures": (o) => this.shape(o, (g) => g.clone().deleteAttribute("uv")),
    "bend a shape": (o) =>
      this.shape(o, (g) => {
        g.attributes.position!.setY(this.point(g), this.roll());
        g.attributes.position!.needsUpdate = true;
        return g;
      }),
    "other points by hand": (o) =>
      this.shape(o, (g) => {
        g.attributes.position = g.attributes.position!.clone() as BufferAttribute;
        g.attributes.position.setY(this.point(g), this.roll());
        return g;
      }),
    "other corners by hand": (o) =>
      this.shape(o, (g) => {
        g.index = g.index!.clone().setX(0, 1);
        return g;
      }),
    "fewer corners by hand": (o) =>
      this.shape(o, (g) => {
        g.drawRange.count = this.one([3, 9, Infinity]);
        return g;
      }),
    "other groups by hand": (o) =>
      this.shape(o, (g) => {
        if (g.groups.length) g.groups[0]!.count = this.one([3, 6]);
        return g;
      }),
    "throw a shape away": (o) => {
      if ((o as Mesh).isMesh) (o as Mesh).geometry.dispose();
    },
    "bend something flat": () => {
      const { position } = this.shapes[2]!.attributes;
      position!.setZ(0, position!.getZ(0) ? 0 : 1);
      position!.needsUpdate = true;
      this.shapes[2]!.computeBoundingSphere();
    },
    "the camera moves": () => this.camera.position.set(this.where(), this.where(), 20),
  };
  private dress(o: Object3D, material: Material | Material[]): void {
    if ((o as Mesh).isMesh && !(o as InstancedMesh).isInstancedMesh) (o as Mesh).material = material;
  }
  private paint(change: (material: Material) => unknown): void {
    change(this.one(this.paints));
  }
  /** The same for one that has such a setting. */
  private lit(name: keyof MeshPhysicalMaterial, change: (material: MeshPhysicalMaterial) => unknown): void {
    change(this.one(this.paints.filter((m) => name in m)) as MeshPhysicalMaterial);
  }
  private shape(o: Object3D, change: (geometry: BufferGeometry) => BufferGeometry): void {
    if ((o as Mesh).isMesh && !(o as InstancedMesh).isInstancedMesh) (o as Mesh).geometry = change((o as Mesh).geometry);
  }
  private point = (g: BufferGeometry): number => Math.floor(this.roll() * g.attributes.position!.count);

  /** Something happens to somebody. */
  happen(): void {
    const what = this.one(Object.keys(this.changes));
    const whom = this.one(this.all);
    this.said.push(`${what}: ${whom.name || "the scene"}`);
    this.changes[what]!(whom);
  }
}

/** Where everything is, worked out from the start and with no memory. */
function worlds(all: readonly Object3D[]): Map<Object3D, Matrix4> {
  const known = new Map<Object3D, Matrix4>();
  const of = (o: Object3D): Matrix4 => {
    let world = known.get(o);
    if (world) return world;
    world = o.matrixAutoUpdate ? new Matrix4().compose(o.position, o.quaternion, o.scale) : o.matrix.clone();
    if (o.parent) world.premultiply(of(o.parent));
    known.set(o, world);
    return world;
  };
  all.forEach(of);
  return known;
}

const sorted = (strokes: string[][]): string[] => strokes.map((names) => names.toSorted().join(" ")).sort();

/** Remembers what stands in the table of materials when a picture is drawn. Whoever asks for one of them later may bring it up to date by that. */
class Witness extends Looker {
  private numbers = new Float32Array(0);

  constructor(play: Play) {
    super(play.scene, play.camera);
    const { roster, coats } = this;
    const { update } = roster;
    roster.update = (watch) => {
      update.call(roster, watch);
      this.numbers = coats.palette.numbers.slice();
    };
  }
  /** Everything that is known about what things are drawn with. */
  get facts(): string[] {
    return this.roster.seen
      .flatMap(({ objects, drawn, coats, count, kind }) =>
        Array.from({ length: count }, (_, i) => {
          const material = drawn[i]!;
          const coat = this.coats.of(material);
          if (coat.kind !== kind) throw new Error(`${objects[i]!.name} is drawn with another kind of material than it is made of`);
          const { bits, channels, manner, far, cut, visible, yields, called, plain, single } = coat;
          // Whatever is only like itself is asked for its numbers when it is drawn.
          const groups =
            kind < 0
              ? []
              : (material as MeshPhysicalMaterial).isMeshPhysicalMaterial
                ? [0, 1, 2, 3, 4]
                : material.type === "MeshStandardMaterial"
                  ? [0, 1, 2, 3]
                  : [0, 2];
          const said = groups.map((group) => this.numbers.subarray(coats[i]! * 32 + group * 4, coats[i]! * 32 + group * 4 + 4).join());
          return [objects[i]!.name, material.id, bits, channels, manner, far, cut, visible, yields, called, plain, single, ...said].join(" ");
        }),
      )
      .sort();
  }
}

test.each(Array.from({ length: 60 }, (_, seed) => seed))("a scene that changes is drawn as if it had been built that way (%i)", (seed) => {
  const play = new Play(seed);
  const often = new Witness(play);
  // Another renderer, or the same with another camera, that looks at the scene only now and then.
  const seldom = new Witness(play);
  for (let step = 0; step < 60; step++) {
    for (let i = play.roll() * 6; i > 0; i--) play.happen();
    const looker = step % 5 === 4 ? seldom : often;
    const drawn = looker.look();
    const shadows = looker.shadows(play.sun);
    const fresh = new Witness(play);
    const expected = fresh.look();
    const after = play.said.slice(-24).join(", ");
    expect([after, looker.facts]).toEqual([after, fresh.facts]);
    expect([after, sorted(drawn.slice(0, looker.solid))]).toEqual([after, sorted(expected.slice(0, fresh.solid))]);
    expect([after, drawn.slice(looker.solid)]).toEqual([after, expected.slice(fresh.solid)]);
    expect([after, sorted(shadows)]).toEqual([after, sorted(fresh.shadows(play.sun))]);
    const { all } = play;
    for (const [object, { elements: e }] of worlds(all)) {
      const n = places.numbers.subarray(object._line * PLACE, object._line * PLACE + PLACE);
      const w = places.worlds.subarray(object._line * WORLD, object._line * WORLD + WORLD);
      const [x, y, z] = [n[3]! + n[12]!, n[7]! + n[13]!, n[11]! + n[14]!];
      const seen = object._drawn ? [n[0]!, n[1]!, n[2]!, n[4]!, n[5]!, n[6]!, n[8]!, n[9]!, n[10]!, x, y, z] : [...w];
      const off = Math.max(...seen.map((value, i) => Math.abs(value - e[i + Math.floor(i / 3)]!)));
      if (!(off < 1e-4)) throw new Error(`${object.name} is ${off} away from where it should be after: ${after}`);
    }
  }
  // Whoever asks for a matrix gets the right one, even if nobody has ever asked before.
  for (const [object, world] of worlds(play.all)) {
    const { elements } = object.matrixWorld;
    for (let i = 0; i < 16; i++) expect(elements[i]).toBeCloseTo(world.elements[i]!, 9);
  }
});

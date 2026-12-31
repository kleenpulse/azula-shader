import { brought } from "../brought.ts";
import type { BufferGeometry, InstancedBufferGeometry } from "../geometry/geometry.ts";
import { twins } from "../geometry/twins.ts";
import type { Material } from "../materials/material.ts";
import { Drawable } from "../objects/drawable.ts";
import type { InstancedMesh } from "../objects/instancedmesh.ts";
import type { Light } from "../objects/lights.ts";
import { isCalled, type Object3D } from "../objects/object3d.ts";
import { places, SQUEEZED } from "../objects/places.ts";
import type { SkinnedMesh } from "../objects/skinnedmesh.ts";
import type { Reader, Watch } from "../objects/watch.ts";
import { isTwofold, type Coat, type Coats } from "./coats.ts";
import { Crowd, mannerOf, shapeOf, type AnyDrawable, type Bond } from "./crowd.ts";
import type { Depths } from "./depths.ts";
import { Doubts } from "./doubts.ts";
import { Seats } from "./seats.ts";
import { isFlat } from "./shapes.ts";
import { Stirs } from "./stirs.ts";
import type { Stock } from "./stock.ts";
import { isBatch, isDrawable, isGroup, isLight, isSkinned, isWired } from "./who.ts";

const { intersectsFrustum } = Drawable.prototype;

const bond: Bond = { kind: 0, shape: 0, part: -1, manner: 0, order: 0, renderOrder: 0, layers: 0 };
/** So many shapes are looked at for every picture, to see whether somebody has changed them without a word. */
const LOOKS = 256;

/**
 * Everything in a scene that is to be drawn, and what of it can be drawn together. It is made once. After that the watch says who has
 * come, gone or changed, and only they are looked at again. So a scene in which nothing happens costs next to nothing, however large
 * it is.
 */
export class Roster implements Reader {
  heard = 0;
  last = 0;
  /** What the camera may see, and what throws shadows. */
  readonly seen: Crowd[] = [];
  readonly casters: Crowd[] = [];
  readonly lamps: Light[] = [];
  /** Crowds that nobody has seen yet, until whoever draws them takes them out. */
  readonly fresh: Crowd[] = [];
  /** Another number whenever anybody comes or goes. */
  turn = 0;
  /** Where something has changed that throws a shadow. Whoever makes use of it empties it. */
  readonly stirs = new Stirs();

  private watch: Watch | null = null;
  private readonly seats = new Seats();
  private readonly all = new Map<number, Crowd[]>();
  private known = 0;
  private size = 0;
  /** Neighbours in a scene are often of one kind. */
  private latest: Crowd | null = null;
  private readonly doubts = new Doubts();
  /** Until when it has heard of materials. */
  private coated = -1;
  /** Those that change without a word. Some of them may be gone: with more than so many all things are gone through again to find out. */
  private readonly restless = new Set<Coat>();
  private most = 0;
  private readonly again: AnyDrawable[] = [];
  /** Things that somebody has put into a list of children by hand, so that they do not know where they are themselves. */
  private readonly strays = new Set<Object3D>();
  private lost = false;
  /** A lamp has come or gone. */
  private dim = false;
  /** Until when it has heard of shapes that have changed, and where the looking goes on: at which crowd, and at whom in it. */
  private shapes = -1;
  private crowd = 0;
  private member = 0;

  constructor(
    private readonly coats: Coats,
    private readonly depths: Depths,
    private readonly stock: Stock,
    private readonly root: Object3D,
    /** The layers of the camera. */
    readonly mask: number,
    /** What takes the place of every material that allows it. */
    readonly instead: Material | null = null,
    /** Takes in what is hidden as well, to find out what will be needed one day. */
    private readonly everything = false,
  ) {}

  /** Brings it up to date. The matrices have to be so already. */
  update(watch: Watch | null): void {
    const same = watch !== null && this.watch === watch;
    this.watch = watch;
    const news = watch?.since(this);
    if (!same || !news || news.length > 64 + this.size / 4) this.build();
    else if (news.length) {
      for (const object of news) this.forget(object);
      for (const object of news) this.meet(object);
    }
    this.check();
    if (this.lost) this.build();
    if (this.dim) this.light();
  }

  /** Lets go of everything, as long as nobody needs it. */
  rest(): void {
    this.watch = null;
    this.clear();
  }
  private clear(): void {
    this.turn++;
    this.size = 0;
    this.seats.clear();
    this.all.clear();
    this.latest = null;
    this.lost = false;
    this.strays.clear();
    this.doubts.clear();
    this.restless.clear();
    this.seen.length = this.casters.length = this.lamps.length = this.fresh.length = 0;
    this.stirs.everywhere = true;
  }

  private build(): void {
    this.clear();
    this.dim = true;
    // Whatever is taken in now is looked at closely.
    this.shapes = twins.turn;
    this.coated = this.coats.turn;
    this.walk(this.root, 0);
    this.count();
  }

  /** Takes in a thing and all that is in it. `order` is that of the group it is in. */
  private walk(object: Object3D, order: number): void {
    if (!object.visible && !this.everything) return;
    this.watch?.take(object);
    if (isDrawable(object)) this.take(object, order);
    else if (isLight(object)) this.dim = true;
    else if (isGroup(object) && object.layers.mask & this.mask) order = object.renderOrder;
    const { children } = object;
    for (let i = 0; i < children.length; i++) {
      const child = children[i]!;
      if (child.parent !== object) this.strays.add(child);
      this.walk(child, order);
    }
  }

  private light(): void {
    this.dim = false;
    this.lamps.length = 0;
    const look = (object: Object3D): void => {
      if (!object.visible && !this.everything) return;
      if (isLight(object) && object.layers.mask & this.mask) this.lamps.push(object);
      for (const child of object.children) look(child);
    };
    look(this.root);
  }

  /** The same for something that has changed, if it is to be seen at all. */
  private meet(object: Object3D): void {
    let order: number | null = null;
    const changed = this.watch?.changed;
    for (let above = object; ;) {
      if (!above.visible && !this.everything) return;
      if (above === this.root) break;
      if (this.strays.size > 0 && this.strays.has(above)) {
        this.lost = true;
        return;
      }
      const { parent } = above;
      if (parent === null || (changed && changed.size > 0 && changed.has(parent) && !parent.children.includes(above))) return;
      above = parent;
      if (order === null && isGroup(above) && above.layers.mask & this.mask) order = above.renderOrder;
    }
    this.walk(object, order ?? 0);
  }
  private forget(object: Object3D): void {
    const { _line: line } = object;
    if (line >= 0 && this.seats.has(line)) {
      this.seats.leave(line, this.left);
      this.turn++;
      this.size--;
    }
    if (isLight(object)) this.dim = true;
    this.doubts.delete(object);
    for (const child of object.children) this.forget(child);
  }
  private readonly left = (crowd: Crowd): void => {
    if (crowd.count) return;
    const list = crowd.casts ? this.casters : this.seen;
    const last = list.pop()!;
    if (last !== crowd) {
      list[crowd.at] = last;
      last.at = crowd.at;
    }
    if (this.latest === crowd) this.latest = null;
    const key = keyOf(crowd);
    const near = this.all.get(key)?.filter((other) => other !== crowd);
    if (near?.length) this.all.set(key, near);
    else this.all.delete(key);
  };

  private take(object: AnyDrawable, order: number): void {
    if (isBatch(object)) return;
    const line = places.of(object);
    if (this.seats.has(line)) return;
    const sees = (object.layers.mask & this.mask) !== 0;
    if (!sees && !object.castShadow) return;
    const { material } = object;
    if (Array.isArray(material)) {
      this.doubts.add(object);
      const { groups } = object.geometry;
      for (let i = 0; i < groups.length; i++) this.part(object, line, material[groups[i]!.materialIndex ?? 0], i, order, sees);
    } else if (material.visible) this.part(object, line, material, -1, order, sees);
    else this.doubts.add(object);
    if (this.seats.has(line)) this.size++;
  }
  /** What is known about a material. From now on it is heard here when that is not so any more. */
  private look(material: Material): Coat {
    const coat = this.coats.of(material);
    if (coat.restless) this.restless.add(coat);
    return coat;
  }
  private count(): void {
    this.most = this.restless.size * 2 + 64;
    this.turn += this.depths.news();
  }

  /** One part of a thing: all of it, or one group of its geometry. */
  private part(object: AnyDrawable, line: number, own: Material | undefined, part: number, order: number, sees: boolean): void {
    if (!own?.visible) return;
    const mine = this.look(own);
    const { geometry } = object;
    const mark = places.marks[line]!;
    const alone =
      (mark & SQUEEZED) !== 0 ||
      // Copies of its own, or other shapes to grow into.
      (object as InstancedMesh).isInstancedMesh === true ||
      ((object as InstancedMesh).morphTargetInfluences?.length ?? 0) > 0 ||
      (geometry as InstancedBufferGeometry).isInstancedBufferGeometry === true ||
      object.intersectsFrustum !== intersectsFrustum;
    if (sees) {
      const drawn = this.stand(own, mine);
      const coat = drawn === own ? mine : this.look(drawn);
      const wired = isWired(object, drawn);
      bond.manner = mannerOf(object, drawn.side, mark, false, wired);
      bond.order = order;
      bond.renderOrder = object.renderOrder;
      bond.layers = 0;
      // Of something flat one sees either the one side or the other. It need not be drawn twice.
      const twice = isTwofold(drawn) && !(coat.plain && !wired && isFlat(geometry) && !isSkinned(object));
      const solo = alone || coat.called || coat.single || isCalled(object);
      this.join(object, own, drawn, coat, line, mark, part, solo || twice).twice = twice && !solo;
    }
    if (object.castShadow) {
      const { customDepthMaterial: custom } = object;
      const drawn = this.depths.of(own, mine, custom);
      const coat = custom ? this.coats.share(custom) : this.coats.of(drawn);
      bond.manner = mannerOf(object, mine.far, mark, true, isWired(object, own));
      bond.order = bond.renderOrder = 0;
      bond.layers = object.layers.mask;
      // A shader of one's own may move the points of each thing in another way.
      this.join(object, own, drawn, coat, line, mark, part, alone || custom !== undefined);
    }
  }
  private stand(own: Material, { yields }: Coat): Material {
    return this.instead !== null && yields ? this.instead : own;
  }

  private join(object: AnyDrawable, own: Material, drawn: Material, coat: Coat, line: number, mark: number, part: number, alone: boolean): Crowd {
    const { stock } = this;
    const geometry = shapeOf(object, bond.manner);
    const piece = alone ? -1 : stock.find(geometry, part);
    bond.kind = coat.kind;
    // No page has the number of a shape.
    bond.shape = piece < 0 ? geometry.id * 2 : stock.pageOf(piece).number * 2 + 1;
    bond.part = piece < 0 ? part : -1;
    let crowd = this.latest;
    if (alone || crowd === null || !crowd.is(bond)) {
      crowd = (alone ? null : this.find()) ?? this.open(geometry, piece, alone, mark);
      if (!alone) this.latest = crowd;
    }
    crowd.join(object, own, drawn, line, coat.row, Math.max(piece, 0), this.seats.take(line, crowd));
    this.turn++;
    return crowd;
  }
  private find(): Crowd | null {
    const near = this.all.get(keyOf(bond));
    if (near) for (const crowd of near) if (!crowd.alone && crowd.is(bond)) return crowd;
    return null;
  }
  private open(geometry: BufferGeometry, piece: number, alone: boolean, mark: number): Crowd {
    const { stock } = this;
    const crowd = new Crowd(bond, this.known++, piece < 0 ? geometry : stock.pageOf(piece).shape, piece < 0 ? null : stock, alone, mark);
    const list = crowd.casts ? this.casters : this.seen;
    crowd.at = list.length;
    list.push(crowd);
    if (crowd.casts) crowd.stirs = this.stirs;
    else this.fresh.push(crowd);
    if (alone) return crowd;
    const key = keyOf(bond);
    const near = this.all.get(key);
    if (near) near.push(crowd);
    else this.all.set(key, [crowd]);
    return crowd;
  }

  /** Looks at everything that changes without a word: materials, the size of shapes, and where things are. */
  private check(): void {
    const { again, seen, casters, restless } = this;
    brought.skins?.begin();
    for (let i = 0; i < seen.length; i++) if (seen[i]!.skinned) this.hold(seen[i]!);
    for (let i = 0; i < casters.length; i++) if (casters[i]!.skinned) this.hold(casters[i]!);
    const now = places.look();
    this.doubts.look(again);
    this.compare();
    const turn = this.coats.hear(restless);
    const turned = turn !== this.coated || restless.size > this.most;
    this.coated = turn;
    if (turned) restless.clear();
    for (let i = 0; i < seen.length; i++) this.inspect(seen[i]!, now, turned);
    for (let i = 0; i < casters.length; i++) this.inspect(casters[i]!, now, turned);
    if (turned) this.count();
    if (!again.length) return;
    for (const object of again) this.forget(object);
    for (const object of again) this.meet(object);
    again.length = 0;
  }

  /** Brings their skins to where their bones are now. */
  private hold({ objects, count }: Crowd): void {
    for (let i = 0; i < count; i++) brought.skins!.follow(objects[i] as SkinnedMesh);
  }

  /** Whoever says that a shape has changed is heard at once. Then all of them are looked at, and otherwise a few, one after the other. */
  private compare(): void {
    const { seen, casters } = this;
    if (this.shapes !== twins.turn) {
      for (const crowd of seen) for (let i = 0; crowd.stock && i < crowd.count; i++) this.same(crowd, i);
      for (const crowd of casters) for (let i = 0; crowd.stock && i < crowd.count; i++) this.same(crowd, i);
      this.shapes = twins.turn;
      return;
    }
    // The end of the list counts as well, and the crowd in which this begins may have to be gone through in two parts.
    const all = seen.length + casters.length + 2;
    for (let passed = 0, looks = LOOKS; passed < all && looks > 0;) {
      const crowd = seen[this.crowd] ?? casters[this.crowd - seen.length];
      if (crowd?.stock && this.member < crowd.count) {
        this.same(crowd, this.member++);
        looks--;
      } else {
        this.crowd = crowd ? this.crowd + 1 : 0;
        this.member = 0;
        passed++;
      }
    }
  }
  private same({ objects, pieces, manner }: Crowd, i: number): void {
    if (!this.stock.holds(shapeOf(objects[i]!, manner), pieces[i]!)) this.again.push(objects[i]!);
  }

  private inspect(crowd: Crowd, now: number, turned: boolean): void {
    const { twice, alone, casts, stock, objects, count, wired } = crowd;
    if (wired && !stock) shapeOf(objects[0]!, crowd.manner);
    // It may have been bent since then, or has been made flat again.
    const flat = !crowd.skinned && !wired && isFlat(crowd.geometry);
    let fits = twice ? !flat : flat || alone || casts || stock !== null || !isTwofold(crowd.material);
    const custom = casts && alone ? objects[0]!.customDepthMaterial : undefined;
    if ((turned || custom) && !this.suits(crowd, custom)) fits = false;
    if (!fits) for (let i = 0; i < count; i++) this.again.push(objects[i]!);
    crowd.follow(now, this.again);
  }
  /** Some material is not what it was. Whoever has one that does not belong in this crowd any more has to go. False if that is everybody. */
  private suits(crowd: Crowd, custom: Material | undefined): boolean {
    const { coats } = this;
    const { materials, objects, drawn, casts, kind, side, count, coats: rows, motley } = crowd;
    for (let i = 0; i < (motley ? count : 1); i++) {
      const own = materials[i]!;
      let coat = this.look(own);
      let good = coat.visible && (!casts || coat.far === side);
      let now = own;
      if (casts) {
        now = this.depths.of(own, coat, custom);
        coat = custom ? coats.share(custom) : coats.of(now);
      } else if (this.instead !== null) coat = this.look((now = this.stand(own, coat)));
      if (coat.kind !== kind) good = false;
      if (drawn[i] !== now) {
        if (motley) drawn[i] = now;
        else drawn.fill(now);
      }
      if (!good && !motley) return false;
      if (!good) this.again.push(objects[i]!);
      else if (motley) rows[i] = coat.row;
      else if (crowd.row !== coat.row) rows.fill((crowd.row = coat.row), 0, count);
    }
    return true;
  }
}

/** Both numbers are small enough for this to be a number of its own for every two of them. */
const keyOf = ({ kind, shape }: Bond): number => (kind + 0x4000000) * 0x4000000 + shape;

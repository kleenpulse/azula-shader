/** Finds out what would be drawn of a scene, without a graphics card. */
import { Coats } from "../core/gl/coats.ts";
import { Depths } from "../core/gl/depths.ts";
import type { Stroke } from "../core/gl/ledger.ts";
import { Queue } from "../core/gl/queue.ts";
import { Roster } from "../core/gl/roster.ts";
import type { State } from "../core/gl/state.ts";
import { Stock } from "../core/gl/stock.ts";
import { Table } from "../core/gl/table.ts";
import type { BufferGeometry, Camera, Object3D } from "../core/index.ts";
import { watchOf } from "../core/objects/watch.ts";

/** Nothing is sent to a card here, so none is needed. */
const gl = {} as WebGL2RenderingContext;
const state = {} as State;

/** What is drawn of a shape, corner by corner, each with all that is known about it. */
function corners({ index, attributes, drawRange, groups }: BufferGeometry, part: number): string {
  const names = Object.keys(attributes).sort();
  const group = groups[part] ?? { start: 0, count: Infinity };
  const from = Math.max(drawRange.start, group.start);
  const to = Math.min(drawRange.start + drawRange.count, group.start + group.count, (index ?? attributes.position!).count);
  const said: (string | number)[] = [];
  for (let i = from; i < to; i++) {
    const point = index ? index.getX(i) : i;
    for (const name of names) for (let k = 0; k < attributes[name]!.itemSize; k++) said.push(attributes[name]!.getComponent(point, k));
  }
  return said.join();
}

/** Looks at one scene again and again, as a renderer does. */
export class Looker {
  readonly coats = new Coats(gl, state, () => {});
  readonly queue = new Queue();
  readonly list = new Table(gl, state, Uint32Array, 2);
  readonly stock = new Stock(gl, state, () => {});
  readonly roster: Roster;
  /** For every number in the stock what the shape looked like that got it. */
  private readonly shapes = new Map<number, string>();
  /** How many of the strokes in the last answer were solid. The others are seen through. */
  solid = 0;

  constructor(
    readonly scene: Object3D,
    readonly camera: Camera,
  ) {
    this.roster = new Roster(this.coats, new Depths(), this.stock, scene, camera.layers.mask);
  }

  /** Brings everything up to date, and says what is drawn: first what is solid, then what one can see through. Each list inside is drawn in one go. */
  look(): string[][] {
    const { scene, camera, roster, queue, coats } = this;
    const watch = watchOf(scene);
    watch.settle();
    camera.updateMatrixWorld();
    coats.begin();
    roster.update(watch);
    queue.look(camera);
    queue.gather(roster.seen, this.list);
    this.solid = queue.solid.length;
    return this.names([...queue.solid, ...queue.sheer]);
  }
  /** The same for the shadows of a light whose camera this is. */
  shadows(camera: Camera): string[][] {
    this.queue.look(camera);
    this.queue.gather(this.roster.casters, this.list, camera.layers.mask, true);
    return this.names(this.queue.solid);
  }

  private names(strokes: readonly Stroke[]): string[][] {
    const { numbers } = this.list;
    const names = strokes.map((stroke) => {
      const { crowd, first, count, who } = stroke;
      this.count(stroke);
      return Array.from({ length: count }, (_, k) => {
        const member = who[first + k]!;
        const { name, geometry } = crowd.objects[member]!;
        const coat = this.coats.of(crowd.drawn[member]!);
        if (numbers[(first + k) * 2] !== crowd.lines[member]) throw new Error(`${name} is drawn in the place of another`);
        if (numbers[(first + k) * 2 + 1] !== coat.row >>> 0) throw new Error(`${name} is drawn with the numbers of another material`);
        const part = crowd.partOf(member);
        if (crowd.stock) this.compare(name, geometry, crowd.pieces[member]!, part);
        else if (crowd.geometry !== geometry) throw new Error(`${name} is drawn with the shape of another`);
        return name + (part >= 0 ? `#${geometry.groups[part]!.materialIndex}` : "");
      });
    });
    this.queue.empty();
    return names;
  }

  /** Every shape in a stroke has its own things behind it, and all of them together are the whole stroke. */
  private count({ crowd, runs, run, shapes, first, count, who }: Stroke): void {
    let at = first;
    for (let r = run; r < run + shapes; r++) {
      if (runs.firsts[r] !== at || this.list.numbers[(first + count + r - run) * 2] !== at) throw new Error("a shape does not begin where it is said to");
      for (let k = 0; k < runs.times[r]!; k++, at++)
        if (crowd.stock && crowd.stock.starts[crowd.pieces[who[at]!]!] !== runs.starts[r]) throw new Error("something is drawn with the shape of another");
    }
    if (at !== first + count) throw new Error(`${at - first} of ${count} things are drawn`);
  }

  /** The first who has a number shows what it stands for, because nothing is on a card here. */
  private compare(name: string, geometry: BufferGeometry, piece: number, part: number): void {
    const { stock, shapes } = this;
    const said = `${stock.starts[piece]}|${corners(geometry, part)}`;
    if (shapes.has(piece) && shapes.get(piece) !== said && !stock.holds(geometry, piece)) throw new Error(`${name} is drawn with an old shape`);
    const other = shapes.get(piece);
    if (other !== undefined && other !== said) throw new Error(`${name} is drawn with a shape that is not like its own`);
    shapes.set(piece, said);
  }
}

export const strokes = (scene: Object3D, camera: Camera): string[][] => new Looker(scene, camera).look();

import { brought } from "../brought.ts";
import { BackSide, FrontSide, type Side } from "../constants.ts";
import type { BufferGeometry, GeometryGroup } from "../geometry/geometry.ts";
import { wiresOf } from "../geometry/wires.ts";
import { Material, type IUniform } from "../materials/material.ts";
import type { ShaderMaterial } from "../materials/shader.ts";
import { Vector3 } from "../math/vector3.ts";
import type { OrthographicCamera } from "../objects/camera.ts";
import type { Mesh } from "../objects/mesh.ts";
import { isCalled } from "../objects/object3d.ts";
import { worldOf } from "../objects/place.ts";
import { places } from "../objects/places.ts";
import type { Scene } from "../objects/scene.ts";
import type { Around } from "./around.ts";
import type { Brush } from "./brush.ts";
import { isTwofold, type Coats } from "./coats.ts";
import { Crowd, mannerOf, type AnyDrawable } from "./crowd.ts";
import type { Groups } from "./groups.ts";
import { isMorphed, type Morphs } from "./morphs.ts";
import type { Program } from "./programs.ts";
import type { Stroke } from "./ledger.ts";
import type { WebGLRenderer } from "./renderer.ts";
import type { State } from "./state.ts";
import { COATED, CROWD, SKINNED, TINTED, type Surface, type Surfaces } from "./surfaces.ts";
import type { Textures } from "./textures.ts";
import type { Tables } from "./uniforms.ts";
import type { Vertices } from "./vertices.ts";
import { isWired } from "./who.ts";

/** From so many points on, a thing that is alone is worth a shader of its own that need not look up where it is for every one of them. */
const LARGE = 4096;
/** What only a shader for crowds can look up: what the bones of a thing do, or a colour of its own. */
const lookedUp = ({ skinned, tinted }: Crowd): number => (skinned ? SKINNED : tinted ? TINTED : 0);

/** Draws what a queue has put in order: finds the shader for each stroke, and tells the card whatever is not as it was for the last one. */
export class Painter {
  /** What the last stroke was drawn with, as long as nobody has had a chance to change anything since. */
  private groups: Groups | null = null;
  private last: Surface | null = null;
  private side: Side = FrontSide;
  private mirrored = false;
  /** Whose camera is in `own`. */
  private around: Around | null = null;
  /** What every shader is told about the thing and the camera. */
  private readonly own = {
    modelMatrix: { value: null },
    modelViewMatrix: { value: null },
    normalMatrix: { value: null },
    receiveShadow: { value: false },
    projectionMatrix: { value: null },
    viewMatrix: { value: null },
    cameraPosition: { value: new Vector3() },
    /** What a card leaves of it, whose numbers are less exact. */
    cameraRest: { value: new Vector3() },
    isOrthographic: { value: false },
    toneMappingExposure: { value: 1 },
    /** So that the depth of the farthest point is 1. */
    logDepthBufFC: { value: 1 },
  } satisfies Record<string, IUniform>;

  constructor(
    private readonly renderer: WebGLRenderer,
    private readonly state: State,
    private readonly coats: Coats,
    private readonly surfaces: Surfaces,
    private readonly vertices: Vertices,
    private readonly textures: Textures,
    /** Where the shaders find their tables. */
    private readonly shelf: Tables,
    private readonly brush: Brush,
    private readonly morphs: Morphs,
  ) {
    Object.assign(this.own, morphs.values);
  }

  /** Somebody else has drawn, or has changed something. */
  forget(): void {
    this.last = this.around = null;
  }
  private stir(): void {
    this.coats.stir();
    this.forget();
  }

  /** With `only`, nothing is drawn but that side of it. */
  stroke(around: Around, stroke: Stroke, only: Side | null = null): void {
    const { crowd, object } = stroke;
    if (around.tiled) this.tiled(around, stroke);
    else if (!crowd.alone) this.crowd(around, stroke, only);
    else if (around.dark) this.paint(around, object, crowd.material, crowd.side, stroke);
    else this.alone(around, stroke, only);
  }

  /** Something that wants to know when it is drawn, or cannot be drawn with others. */
  private alone(around: Around, stroke: Stroke, only: Side | null): void {
    const { crowd, object } = stroke;
    const { material, part } = crowd;
    const { geometry } = object;
    const group = part < 0 ? null : geometry.groups[part]!;
    const { root, camera } = around;
    const called = isCalled(object);
    const scene = root as Scene;
    object.onBeforeRender(this.renderer, scene, camera, geometry, material, group);
    object.modelViewMatrix.multiplyMatrices(camera.matrixWorldInverse, worldOf(object));
    object.normalMatrix.getNormalMatrix(object.modelViewMatrix);
    material.onBeforeRender(this.renderer, scene, camera, geometry, object, group);
    // Whoever is called here may change any material, or draw a picture of their own.
    if (called || material.onBeforeRender !== Material.prototype.onBeforeRender) this.stir();
    if (only === null && isTwofold(material)) {
      this.paint(around, object, material, BackSide, stroke);
      this.paint(around, object, material, FrontSide, stroke);
    } else this.paint(around, object, material, only ?? material.side, stroke);
    object.onAfterRender(this.renderer, scene, camera, geometry, material, group);
    if (called) this.stir();
  }

  private paint(around: Around, object: AnyDrawable, material: Material, side: Side, stroke: Stroke): void {
    const { crowd } = stroke;
    const coat = this.coats.of(material);
    if (isMorphed(object as Mesh)) {
      this.morphs.take(object as Mesh);
      // Its shapes are in a table that no other mesh has.
      this.last = null;
    }
    const more = lookedUp(crowd);
    const best = more ? this.surfaces.find(around, coat, object, crowd.geometry, material, side, CROWD | more) : null;
    if (best?.program.works) return this.go(around, stroke, best, material, side);
    const surface = this.surfaces.find(around, coat, object, crowd.geometry, material, side, 0);
    if (surface) this.single(around, surface, object, material, side, crowd);
  }

  /** One shape with one material, at once. Nobody is asked whether it is in sight, and no hook is called. */
  direct(around: Around, object: AnyDrawable, geometry: BufferGeometry, material: Material, group: GeometryGroup | null): void {
    // Whoever draws like this changes the values of the shader in between.
    this.stir();
    const { side } = material;
    const coat = this.coats.of(material);
    const mark = places.marks[places.of(object)]!;
    const wired = isWired(object, material);
    const bond = { kind: coat.kind, shape: -1, part: -1, manner: mannerOf(object, side, mark, false, wired), order: 0, renderOrder: 0, layers: 0 };
    if (wired) geometry = wiresOf(geometry);
    // Three lines have twice as many ends as a triangle has corners.
    if (wired && group) group = { ...group, start: group.start * 2, count: group.count * 2 };
    const crowd: Crowd = Object.assign(new Crowd(bond, -1, geometry, null, true, mark), { group });
    const surface = this.surfaces.find(around, coat, object, geometry, material, side);
    if (surface) this.single(around, surface, object, material, side, crowd);
  }

  /** One thing that is told by uniforms where it is. `member` is its number in a crowd whose shapes are in the stock. */
  private single(around: Around, surface: Surface, object: AnyDrawable, material: Material, side: Side, crowd: Crowd, member = 0): void {
    if (!surface.program.works) return;
    const { geometry } = crowd;
    this.dress(around, surface, material, side, crowd.mirrored);
    const { uniforms } = surface.program;
    const own = this.own as Record<keyof typeof this.own, IUniform>;
    const { modelViewMatrix, normalMatrix } = object;
    const matrixWorld = worldOf(object);
    modelViewMatrix.multiplyMatrices(around.camera.matrixWorldInverse, matrixWorld);
    normalMatrix.getNormalMatrix(modelViewMatrix);
    own.modelMatrix.value = matrixWorld;
    own.modelViewMatrix.value = modelViewMatrix;
    own.normalMatrix.value = normalMatrix;
    own.receiveShadow.value = object.receiveShadow;
    uniforms.place(own, around.picture);
    const wiring = this.vertices.bind(object, geometry, surface.program);
    if (crowd.stock) this.brush.piece(crowd, crowd.pieces[member]!);
    else this.brush.thing(object, geometry, crowd, wiring);
  }

  /** Many things in one go, or a few of them. */
  private crowd(around: Around, stroke: Stroke, only: Side | null): void {
    const { crowd, object, member } = stroke;
    const { material } = crowd;
    const side = only ?? crowd.side;
    const surface =
      only === null
        ? this.together(around, crowd, object)
        : this.surfaces.find(around, this.coats.of(material), object, crowd.geometry, material, only, this.want(crowd));
    if (!surface) return this.oneByOne(around, stroke);
    if (!surface.program.works) return this.broken(around, stroke, surface);
    if (!(surface.bits & CROWD)) return this.single(around, surface, object, crowd.drawn[member] ?? material, side, crowd, member);
    this.go(around, stroke, surface, material, side);
  }
  /** Many things, each in some tile. Only a shader for crowds can do that. */
  private tiled(around: Around, stroke: Stroke): void {
    const { crowd, object } = stroke;
    const surface = this.find(around, crowd, object, this.want(crowd) | CROWD, false);
    if (surface?.program.works) this.go(around, stroke, surface, crowd.material, crowd.side);
  }
  /** With a shader for crowds. */
  private go(around: Around, stroke: Stroke, surface: Surface, material: Material, side: Side): void {
    const { crowd, object } = stroke;
    around.list.settle();
    this.dress(around, surface, material, side, crowd.mirrored);
    const { uniforms } = surface.program;
    this.own.receiveShadow.value = crowd.receives as false;
    uniforms.place(this.own, around.picture);
    this.brush.stroke(stroke, this.vertices.bind(object, crowd.geometry, surface.program), uniforms);
  }

  /**
   * With what a crowd can be drawn in one go. Null as long as the shader for that is still being built and another one can stand in,
   * so that a picture need not wait when a second thing of a kind turns up. Shaders that will be needed are begun here.
   */
  private together(around: Around, crowd: Crowd, object: AnyDrawable): Surface | null {
    const best = this.find(around, crowd, object, this.want(crowd), true);
    if (best?.program.finished) return best;
    const more = lookedUp(crowd);
    // One that can do more than is needed will do.
    for (const how of [CROWD, CROWD | COATED]) {
      if (crowd.mixed && how === CROWD) continue;
      const other = this.find(around, crowd, object, how | more, true);
      if (other?.program.finished) return other;
    }
    const spare = crowd.many && !more ? this.find(around, crowd, object, 0, true) : null;
    if (!spare?.program.finished) return best ?? this.find(around, crowd, object, this.want(crowd), false);
    if (!best) this.find(around, crowd, object, this.want(crowd), false);
    return null;
  }

  /** What a shader has to be able to do for a crowd. */
  private want(crowd: Crowd): number {
    const { mixed, many, material, geometry, stock, pieces } = crowd;
    const more = lookedUp(crowd);
    if (mixed) return CROWD | COATED | more;
    if (many || more) return CROWD | more;
    const points = stock ? stock.points[pieces[0]!]! : (geometry.attributes.position?.count ?? 0);
    return this.coats.of(material).plain && points <= LARGE ? CROWD : 0;
  }

  private find(around: Around, { material, geometry, side }: Crowd, object: AnyDrawable, how: number, only: boolean): Surface | null {
    return this.surfaces.find(around, this.coats.of(material), object, geometry, material, side, how, only);
  }

  /** The same without a shader for crowds. */
  private oneByOne(around: Around, { crowd, first, count, who }: Stroke): void {
    const { side, lines, geometry } = crowd;
    const { numbers } = around.list;
    for (let k = first; k < first + count; k++) {
      const member = who[k]!;
      // Somebody who was called in the meantime may have taken it away.
      if (member >= crowd.count || lines[member] !== numbers[k * 2]) continue;
      const object = crowd.objects[member]!;
      const material = crowd.drawn[member]!;
      const surface = this.surfaces.find(around, this.coats.of(material), object, geometry, material, side, 0);
      if (surface) this.single(around, surface, object, material, side, crowd, member);
    }
  }

  /** A shader that somebody has written may not be made for being drawn many times. Then it gets what it is used to. */
  private broken(around: Around, stroke: Stroke, { bits }: Surface): void {
    const coat = this.coats.of(stroke.crowd.material);
    if (coat.plain || !(bits & CROWD)) return;
    this.coats.part(coat);
    this.oneByOne(around, stroke);
  }

  /** Sets up everything that is the same for all things with one surface, unless it is set up already. */
  private dress(around: Around, surface: Surface, material: Material, side: Side, mirrored: boolean): void {
    const { state, own, renderer } = this;
    if (this.around !== around) {
      const { camera } = around;
      (own.projectionMatrix as IUniform).value = camera.projectionMatrix;
      (own.viewMatrix as IUniform).value = camera.matrixWorldInverse;
      const { x, y, z } = own.cameraPosition.value.setFromMatrixPosition(camera.matrixWorld);
      own.cameraRest.value.set(x - Math.fround(x), y - Math.fround(y), z - Math.fround(z));
      (own.isOrthographic as IUniform).value = (camera as OrthographicCamera).isOrthographicCamera === true;
      own.toneMappingExposure.value = renderer.toneMappingExposure;
      own.logDepthBufFC.value = 2 / Math.log2((camera as OrthographicCamera).far + 1);
      this.shelf.crowdList = around.list;
      if (around.lights.lamps) {
        this.shelf.lampTable = around.lights.lamps.table;
        this.shelf.lampList = around.lights.lamps.list;
      }
      this.around = around;
      this.last = null;
    }
    const same = this.last === surface;
    if (!same) {
      state.use(surface.program.gl);
      this.surfaces.fill(surface, around, material, side, renderer.tall, renderer.getPixelRatio());
      if (surface.lit && surface.whole) around.lights.complete();
      surface.program.uniforms.dress(surface.values, surface.lit ? around.lights : null, this.textures);
      const { uniformsGroups } = material as ShaderMaterial;
      if (uniformsGroups?.length) (this.groups ??= new brought.Groups!(renderer.getContext())).lend(surface.program.gl, uniformsGroups);
      this.last = surface;
    }
    if (same && mirrored === this.mirrored && side === this.side) return;
    this.mirrored = mirrored;
    this.side = side;
    state.material(material, side, mirrored);
  }

  /** Has the shaders of new crowds begun before anything is drawn. So the card can build them side by side, and nobody waits for one after the other. */
  begin(around: Around, crowds: Crowd[]): void {
    for (const crowd of crowds) if (crowd.count > 0) for (const _ of this.need(around, crowd));
    crowds.length = 0;
  }

  /** Has everything built that a crowd will need, and says what that is. */
  *need(around: Around, crowd: Crowd, only: Side | null = null): Generator<Program> {
    const object = crowd.objects[0]!;
    const { material, side } = crowd;
    const sides = only !== null ? [only] : crowd.alone && !around.dark && isTwofold(material) ? [BackSide, FrontSide] : [side];
    for (const from of sides) {
      if (around.tiled && crowd.alone) return;
      const how = crowd.alone && !lookedUp(crowd) ? 0 : this.want(crowd) | (around.tiled ? CROWD : 0);
      const find = (how: number) => this.surfaces.find(around, this.coats.of(material), object, crowd.geometry, material, from as Side, how);
      const surface = find(how) ?? find(0);
      if (surface) yield surface.program;
    }
  }
}

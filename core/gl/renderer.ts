import {
  BackSide,
  BasicShadowMap,
  LinearSRGBColorSpace,
  NoToneMapping,
  PCFSoftShadowMap,
  type ShadowMapType,
  type Side,
  type ToneMapping,
} from "../constants.ts";
import type { BufferGeometry, GeometryGroup } from "../geometry/geometry.ts";
import type { Material } from "../materials/material.ts";
import { Color } from "../math/color.ts";
import type { ArrayCamera } from "../objects/arraycamera.ts";
import type { Camera } from "../objects/camera.ts";
import type { Light } from "../objects/lights.ts";
import type { Object3D } from "../objects/object3d.ts";
import type { Scene } from "../objects/scene.ts";
import { watchOf } from "../objects/watch.ts";
import type { Texture } from "../textures/texture.ts";
import type { Around } from "./around.ts";
import type { Sky } from "./backdrop.ts";
import { look } from "./facts.ts";
import type { Stroke } from "./ledger.ts";
import type { Lights } from "./lights.ts";
import { isTwoSided } from "./panes.ts";
import type { Program } from "./programs.ts";
import { Roster } from "./roster.ts";
import { Studio } from "./studio.ts";
import type { Table } from "./table.ts";
import { isDrawable } from "./who.ts";

const white = new Color(0xffffff);

/** Draws scenes, on a canvas or into textures. */
export class WebGLRenderer extends Studio {
  /** Whether each `render` begins with an empty picture, and what of it is emptied then. */
  autoClear = true;
  autoClearColor = true;
  autoClearDepth = true;
  autoClearStencil = true;
  /** Without it, what one can see through is drawn in the order in which it was made, and not from the back to the front. */
  sortObjects = true;
  /** How bright light is brought into what the canvas can show. Pictures that are drawn into textures keep all of it. */
  toneMapping: ToneMapping = NoToneMapping;
  toneMappingExposure = 1;
  /** Without `autoUpdate` the shadows stay as they are until `needsUpdate` is set. */
  readonly shadowMap = { enabled: true, autoUpdate: true, needsUpdate: false, type: PCFSoftShadowMap as ShadowMapType };

  private depth = 0;
  /** What is being drawn at the moment. */
  private now: Around | null = null;

  render(scene: Object3D, camera: Camera): void {
    if (this.lost) return;
    if ((camera as ArrayCamera).isArrayCamera) return this.several(scene, camera as ArrayCamera);
    const watch = watchOf(scene);
    if (scene.matrixWorldAutoUpdate) watch.settle();
    else watch.accept();
    if (!camera.parent && camera.matrixWorldAutoUpdate) camera.updateMatrixWorld();
    watch.view(camera);
    const { info, shadowMap } = this;
    info.render.frame++;
    if (info.autoReset) info.reset();
    const room = (this.rooms[this.depth] ??= this.room());
    const { queue, lights, list } = room;
    const { now } = this;
    queue.sorted = this.sortObjects;
    queue.own = this.sortObjects ? this.order : null;
    if (this.depth++ === 0) this.coats.begin();
    else this.coats.stir();
    try {
      const around = this.look(scene, camera, lights, list);
      const sky = around.scene && this.backdrop.ready(around.scene);
      const roster = this.roster(scene, camera, around.scene?.overrideMaterial ?? null);
      this.stock.busy = this.depth > 1;
      roster.update(watch);
      this.stock.send();
      for (const lamp of roster.lamps) lights.add(lamp);
      for (const atlas of this.atlases) atlas.send();
      const { casters, lanterns } = lights;
      const shaded = shadowMap.enabled && casters.length + lanterns.length > 0;
      if (shaded) around.shadows = shadowMap.type === BasicShadowMap ? "hard" : "soft";
      if (roster.fresh.length) {
        lights.count();
        this.painter.begin(around, roster.fresh);
      }
      if (shaded) {
        const again = shadowMap.autoUpdate || shadowMap.needsUpdate;
        if (again) look(roster.casters, this.localClippingEnabled);
        if (again) this.shadows.draw(casters, roster, camera);
        if (lanterns.length && (again || !this.tiles.map.side))
          this.tiles.draw(lanterns, roster, camera, Math.abs(camera.projectionMatrix.elements[5]! * this.view.w) / 2);
        shadowMap.needsUpdate = false;
      }
      lights.lamps!.shadowOf = shaded && lanterns.length > 0 ? this.tiles.rowOf : null;
      lights.finish(camera);
      lights.lamps!.send();
      info.render.lamps = lights.inTables;
      queue.look(camera);
      queue.gather(roster.seen, list);
      list.owe(queue.total * 2);
      this.coats.send();
      if (queue.glass.length) {
        const { z, w } = this.view;
        const scale = this.transmissionResolutionScale;
        this.now = this.plain(around);
        around.behind = this.panes.draw(this.now, queue, z * scale, w * scale, () => this.ground(this.now!, sky, true));
      }
      this.enter();
      this.now = around;
      this.ground(around, sky);
      for (const strokes of [queue.solid, queue.glass, queue.sheer]) for (const stroke of strokes) this.painter.stroke(around, stroke);
      if (this.target && this.level === 0) this.targets.finish(this.target);
    } finally {
      this.depth--;
      this.now = now;
      queue.empty();
      lights.begin();
      this.painter.forget();
    }
  }

  /** The scene once for each of several cameras, each in a part of the picture of its own. */
  private several(scene: Object3D, { cameras }: ArrayCamera): void {
    const { info, background, backgroundAlpha } = this;
    const { autoReset } = info;
    if (autoReset) info.reset();
    info.autoReset = false;
    const colour = (scene as Scene).background as Partial<Color> | null | undefined;
    this.enter();
    if (this.autoClear) this.wipe(colour?.isColor ? (colour as Color) : background, colour?.isColor ? 1 : backgroundAlpha, true, true, true);
    for (const camera of cameras) this.within(camera.viewport ?? this.view, () => this.render(scene, camera));
    info.autoReset = autoReset;
  }

  /** Empties what is drawn on, as far as that is wanted, and paints what is behind everything. */
  private ground({ scene, camera, space, tone }: Around, sky: Sky | null, glass = false): void {
    const { background, backgroundAlpha: alpha, autoClearColor, autoClearDepth, autoClearStencil } = this;
    const colour = scene?.background as Partial<Color> | null | undefined;
    // Where the page can be seen behind the canvas, glass takes it for half a sheet of white paper.
    if (glass) this.wipe(colour?.isColor ? (colour as Color) : alpha < 1 ? white : background, colour?.isColor || alpha === 1 ? 1 : 0.5, true, true, true);
    else if (colour?.isColor) this.wipe(colour as Color, 1, autoClearColor, autoClearDepth, autoClearStencil);
    else if (this.autoClear) this.wipe(background, alpha, autoClearColor, autoClearDepth, autoClearStencil);
    if (sky) this.backdrop.draw(scene!, camera, sky, space, tone, this.toneMappingExposure);
  }

  /** The same in plain amounts of light, as it is drawn into textures. */
  private plain(around: Around): Around {
    return { ...around, picture: ++this.pictures, space: LinearSRGBColorSpace, tone: NoToneMapping };
  }

  /** Draws one shape at once, beside everything else that is in the scene. Made for calling it in an `onBeforeRender`. */
  renderBufferDirect(
    camera: Camera,
    scene: Object3D | null,
    geometry: BufferGeometry,
    material: Material,
    object: Object3D,
    group: GeometryGroup | null,
  ): void {
    if (this.lost || !isDrawable(object)) return;
    const { lights, list } = (this.rooms[this.depth] ??= this.room());
    const around = this.now?.camera === camera ? this.now : this.look(scene ?? camera, camera, lights, list);
    this.enter();
    this.painter.direct(around, object, geometry, material, group);
    this.painter.forget();
  }

  private look(root: Object3D, camera: Camera, lights: Lights, list: Table<Uint32Array>): Around {
    const scene = (root as Scene).isScene ? (root as Scene) : null;
    return {
      picture: ++this.pictures,
      root,
      scene,
      camera,
      lights,
      environment: this.surroundings.get(scene?.environment ?? null),
      space: this.target ? LinearSRGBColorSpace : this.outputColorSpace,
      tone: this.target ? NoToneMapping : this.toneMapping,
      shadows: "none",
      list,
      planes: this.clippingPlanes,
      local: this.localClippingEnabled,
      logDepth: this.capabilities.logarithmicDepthBuffer,
      behind: null,
      dark: false,
      tiled: false,
    };
  }

  /** Has all shaders of a scene built that are missing. With `targetScene`, as they will be in there. */
  compile(scene: Object3D, camera: Camera, targetScene: Object3D | null = null): Set<Material> {
    return this.prepare(scene, camera, targetScene).materials;
  }

  /** The same without holding anything up: resolves when they are ready to be used. */
  async compileAsync(scene: Object3D, camera: Camera, targetScene: Object3D | null = null): Promise<Object3D> {
    const { programs } = this.prepare(scene, camera, targetScene);
    while ([...programs].some((program) => !program.finished)) await new Promise((next) => setTimeout(next, 10));
    return scene;
  }

  private prepare(scene: Object3D, camera: Camera, targetScene: Object3D | null): { materials: Set<Material>; programs: Set<Program> } {
    const materials = new Set<Material>();
    const programs = new Set<Program>();
    if (this.lost) return { materials, programs };
    scene.traverse((object) => {
      if (isDrawable(object)) for (const material of [object.material].flat()) materials.add(material);
    });
    const { queue, lights, list } = this.room();
    for (const root of new Set([targetScene ?? scene, scene]))
      root.traverseVisible((object) => {
        if ((object as Light).isLight && object.layers.test(camera.layers)) lights.add(object as Light);
      });
    lights.finish(camera);
    this.coats.stir();
    const around = this.look(targetScene ?? scene, camera, lights, list);
    const sky = around.scene && this.backdrop.ready(around.scene);
    if (sky) programs.add(this.backdrop.program(around.scene!.background as Texture, sky.kind, around.space, around.tone));
    if (this.shadowMap.enabled && lights.casters.length + lights.lanterns.length) around.shadows = this.shadowMap.type === BasicShadowMap ? "hard" : "soft";
    const roster = new Roster(this.coats, this.depths, this.stock, scene, camera.layers.mask, around.scene?.overrideMaterial, true);
    roster.update(null);
    queue.everything = true;
    const need = (around: Around, strokes: readonly Stroke[], only: Side | null = null): void => {
      for (const { crowd } of strokes) for (const program of this.painter.need(around, crowd, only)) programs.add(program);
    };
    queue.gather(roster.seen, list);
    need(around, [...queue.solid, ...queue.glass, ...queue.sheer]);
    if (queue.glass.length) {
      const plain = this.plain(around);
      if (sky) programs.add(this.backdrop.program(around.scene!.background as Texture, sky.kind, plain.space, plain.tone));
      need(plain, queue.solid);
      need(plain, queue.glass.filter(isTwoSided), BackSide);
    }
    queue.empty();
    if (around.shadows === "none") return { materials, programs };
    for (const tiled of lights.lanterns.length ? [false, true] : [false]) {
      queue.gather(roster.casters, list, 0, true);
      need(this.dark(camera, list, tiled), queue.solid);
      queue.empty();
    }
    return { materials, programs };
  }
}

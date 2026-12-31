import { brought } from "../brought.ts";
import type { Material } from "../materials/material.ts";
import { Color } from "../math/color.ts";
import type { Camera } from "../objects/camera.ts";
import type { Object3D } from "../objects/object3d.ts";
import { places, ROW } from "../objects/places.ts";
import { TINTS, tints } from "../objects/tints.ts";
import { darkness, type Around } from "./around.ts";
import { Backdrop } from "./backdrop.ts";
import { Brush } from "./brush.ts";
import { Coats } from "./coats.ts";
import { capabilitiesOf, type Capabilities, type WebGLRendererParameters } from "./context.ts";
import { Copies } from "./copies.ts";
import { Depths } from "./depths.ts";
import { infoOf } from "./info.ts";
import { Lamps } from "./lamps.ts";
import type { Stroke } from "./ledger.ts";
import { Lights } from "./lights.ts";
import { Morphs } from "./morphs.ts";
import { Painter } from "./painter.ts";
import { Panes } from "./panes.ts";
import { Programs, type Debug, type Program } from "./programs.ts";
import { Queue } from "./queue.ts";
import type { WebGLRenderer } from "./renderer.ts";
import { Roster } from "./roster.ts";
import { Shadows } from "./shadows.ts";
import { State } from "./state.ts";
import { Stock } from "./stock.ts";
import { Surfaces } from "./surfaces.ts";
import { Surroundings } from "./surroundings.ts";
import { Atlas, BONES, Table, type Shared } from "./table.ts";
import { Targets } from "./targets.ts";
import { Textures } from "./textures.ts";
import type { Tiles } from "./tiles.ts";
import type { Tables } from "./uniforms.ts";
import { Vertices } from "./vertices.ts";
import { Workbench } from "./workbench.ts";

const black = new Color(0x000000);
/** So many ways to look at one scene are remembered: with other layers, or with another material for everything. */
const VIEWS = 8;
/** What all bones do, as soon as there are any. */
const bones: Shared = {
  get numbers() {
    return brought.skins!.numbers;
  },
  get rows() {
    return brought.skins!.rows;
  },
  get count() {
    return brought.skins?.count ?? 0;
  },
};

/** What is in one picture. */
export interface Room {
  queue: Queue;
  lights: Lights;
  /** Who is drawn, one after the other. */
  list: Table<Uint32Array>;
}

/** The half of a renderer that has the parts it is made of: puts them together, and once more when the card has lost everything. */
export abstract class Studio extends Workbench {
  /** What has been drawn since the last `reset`, which every `render` begins with unless `autoReset` is off. */
  readonly info = infoOf(() => this.own.geometries + this.stock.size);
  readonly capabilities: Capabilities;
  readonly debug: Debug = { checkShaderErrors: true, onShaderError: null };

  private vertices!: Vertices;
  private programs!: Programs;
  protected surroundings!: Surroundings;
  protected backdrop!: Backdrop;
  protected coats!: Coats;
  private surfaces!: Surfaces;
  protected shadows!: Shadows;
  private lanterns: Tiles | null = null;
  protected painter!: Painter;
  protected panes!: Panes;
  private shelf!: Tables;
  /** Whether the card can cut things off along planes. */
  private clips = false;
  /** The long lists that all renderers share. */
  protected atlases!: Atlas[];
  protected stock!: Stock;
  /** How many shapes have arrays of their own on the card. */
  private readonly own = { geometries: 0 };
  protected readonly depths = new Depths();
  /** For each scene, what is in it and what of that can be drawn together. */
  private rosters = new WeakMap<Object3D, Roster[]>();

  /** What the shadow is drawn in that is being drawn. */
  private shade!: Around;
  protected pictures = 0;
  /** One for each picture that is drawn while another one is, and so on. */
  protected rooms: Room[] = [];

  constructor(o: WebGLRendererParameters = {}) {
    super(o);
    const { gl, domElement: canvas } = this;
    canvas.addEventListener("webglcontextlost", this.onLost);
    canvas.addEventListener("webglcontextrestored", this.onRestored);
    this.build();
    this.capabilities = capabilitiesOf(gl, this.textures.maxAnisotropy, o);
  }

  private build(): void {
    const { gl, info } = this;
    const renderer = this as Studio as WebGLRenderer;
    // To draw into pictures with more than eight bits, to blend there, and to read such pictures smoothly.
    for (const name of ["EXT_color_buffer_float", "EXT_color_buffer_half_float", "EXT_float_blend"]) gl.getExtension(name);
    this.state = new State(gl);
    this.textures = new Textures(gl, this.state, info.memory);
    this.vertices = new Vertices(gl, this.state, this.own);
    this.stock = new Stock(gl, this.state, (page, attribute, buffer) => this.vertices.adopt(page, attribute, buffer));
    this.coats = new Coats(gl, this.state, (coat) => this.surfaces.release(coat));
    const atlases = {
      placeTable: new Atlas(gl, this.state, places, ROW),
      boneTable: new Atlas(gl, this.state, bones, BONES),
      tintTable: new Atlas(gl, this.state, tints, TINTS),
    };
    this.atlases = Object.values(atlases);
    const none = { texture: null };
    const morphs = new Morphs(gl, this.state);
    const shelf: Tables = (this.shelf = {
      ...atlases,
      morphTable: morphs,
      coatTable: this.coats.table,
      crowdList: none,
      lampTable: none,
      lampList: none,
      lampShadows: none,
      tileTable: none,
    });
    this.programs = new Programs(gl, this.state, info, shelf, this.debug);
    this.targets = new Targets(gl, this.state, this.textures);
    this.copies = new Copies(gl, this.state, this.textures, this.targets);
    this.surroundings = new Surroundings(renderer);
    this.backdrop = new Backdrop(gl, this.state, this.programs, this.textures, this.surroundings);
    const brush = new Brush(gl, info.render);
    const clips = (this.clips = gl.getExtension("WEBGL_clip_cull_distance") !== null);
    this.surfaces = new Surfaces(renderer, this.programs, this.surroundings, (coat) => this.coats.part(coat), brush.many !== null, clips);
    this.painter = new Painter(renderer, this.state, this.coats, this.surfaces, this.vertices, this.textures, shelf, brush, morphs);
    this.panes = new Panes(renderer, this.targets, this.painter);
    this.shadows = new Shadows(
      gl,
      this.state,
      this.coats,
      (map, part, camera, list) => {
        this.state.into(this.targets.open(map, 0, 0));
        this.state.viewport(part);
        this.state.scissor(part !== map.viewport, part);
        this.wipe(black, 0, false, true, false);
        this.shade = this.dark(camera, list);
      },
      (stroke) => this.painter.stroke(this.shade, stroke),
      gl.getParameter(gl.MAX_TEXTURE_SIZE),
    );
    this.lanterns = null;
    this.rooms = [];
    this.rosters = new WeakMap();
    this.own.geometries = info.memory.textures = info.programs.length = 0;
  }

  private readonly onLost = (event: Event): void => {
    // Without this the browser would not give the context back.
    event.preventDefault();
    this.lost = true;
  };
  private readonly onRestored = (): void => {
    this.lost = false;
    this.build();
  };

  /** The shadows of all lamps. Their map is made for the first one that throws a shadow. */
  protected get tiles(): Tiles {
    if (this.lanterns) return this.lanterns;
    const { gl, state, programs, coats, shelf, clips } = this;
    const hand = {
      around: (camera: Camera, list: Table<Uint32Array>, tiled: boolean) => void (this.shade = this.dark(camera, list, tiled)),
      stroke: (stroke: Stroke) => this.painter.stroke(this.shade, stroke),
      dress: ({ uniforms }: Program) => uniforms.dress({}, null, this.textures),
    };
    const tiles = (this.lanterns = brought.tilesOf!(gl, state, programs, coats, hand, clips));
    shelf.lampShadows = tiles.map;
    shelf.tileTable = tiles.map.cameras;
    return tiles;
  }

  protected room(): Room {
    const { gl, state } = this;
    return { queue: new Queue(), lights: new Lights(new Lamps(gl, state)), list: new Table(gl, state, Uint32Array, 2) };
  }
  protected roster(root: Object3D, camera: Camera, instead: Material | null): Roster {
    const { mask } = camera.layers;
    let views = this.rosters.get(root);
    if (!views) this.rosters.set(root, (views = []));
    let roster = views.find((r) => r.mask === mask && r.instead === instead);
    if (!roster) {
      if (views.length === VIEWS) views.shift();
      views.push((roster = new Roster(this.coats, this.depths, this.stock, root, mask, instead)));
    }
    return roster;
  }

  /** What is only drawn for its shadow. */
  protected dark(camera: Camera, list: Table<Uint32Array>, tiled = false): Around {
    return darkness(++this.pictures, camera, list, this.localClippingEnabled, tiled);
  }

  /** Lets go of the canvas. The graphics card gets everything back when the canvas is thrown away. */
  dispose(): void {
    this.setAnimationLoop(null);
    this.surroundings.dispose();
    this.domElement.removeEventListener("webglcontextlost", this.onLost);
    this.domElement.removeEventListener("webglcontextrestored", this.onRestored);
  }
}

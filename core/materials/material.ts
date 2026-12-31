import {
  AddEquation,
  FrontSide,
  LessEqualDepth,
  NormalBlending,
  OneMinusSrcAlphaFactor,
  SrcAlphaFactor,
  type Blending,
  type BlendingDstFactor,
  type BlendingEquation,
  type BlendingSrcFactor,
  type DepthModes,
  type Side,
} from "../constants.ts";
import { EventDispatcher } from "../events.ts";
import type { BufferGeometry, GeometryGroup } from "../geometry/geometry.ts";
import type { Coat } from "../gl/coats.ts";
import type { WebGLRenderer } from "../gl/renderer.ts";
import { Color, type ColorRepresentation } from "../math/color.ts";
import { generateUUID } from "../math/mathutils.ts";
import type { Plane } from "../math/plane.ts";
import { Vector2 } from "../math/vector2.ts";
import { NAME } from "../name.ts";
import type { Camera } from "../objects/camera.ts";
import type { Object3D } from "../objects/object3d.ts";
import type { Scene } from "../objects/scene.ts";
import type { Meta, Plain } from "../stock.ts";
import type { Texture } from "../textures/texture.ts";
import { readMaterial, writeMaterial } from "./json.ts";
import { fieldOf, tells } from "./settings.ts";

/** A value that a shader reads. Change `value`, and the next picture has it. */
// biome-ignore lint/suspicious/noExplicitAny: what fits depends on the shader that reads it
export interface IUniform<T = any> {
  value: T;
}

/** What `onBeforeCompile` may change: the two shaders, before their `#include` lines are filled in, and their values. */
export interface ShaderParts {
  uniforms: Record<string, IUniform>;
  vertexShader: string;
  fragmentShader: string;
  defines: Record<string, unknown>;
  name: string;
}
/** The name by which three.js knows the same thing. */
export type WebGLProgramParametersWithUniforms = ShaderParts;

export interface MaterialParameters {
  name?: string;
  blending?: Blending;
  side?: Side;
  vertexColors?: boolean;
  opacity?: number;
  transparent?: boolean;
  blendSrc?: BlendingSrcFactor;
  blendDst?: BlendingDstFactor;
  blendEquation?: BlendingEquation;
  blendSrcAlpha?: BlendingSrcFactor | null;
  blendDstAlpha?: BlendingDstFactor | null;
  blendEquationAlpha?: BlendingEquation | null;
  blendColor?: ColorRepresentation;
  blendAlpha?: number;
  depthFunc?: DepthModes;
  depthTest?: boolean;
  depthWrite?: boolean;
  colorWrite?: boolean;
  stencilWrite?: boolean;
  stencilWriteMask?: number;
  stencilFunc?: number;
  stencilRef?: number;
  stencilFuncMask?: number;
  stencilFail?: number;
  stencilZFail?: number;
  stencilZPass?: number;
  clippingPlanes?: Plane[] | null;
  clipIntersection?: boolean;
  clipShadows?: boolean;
  shadowSide?: Side | null;
  polygonOffset?: boolean;
  polygonOffsetFactor?: number;
  polygonOffsetUnits?: number;
  alphaTest?: number;
  alphaHash?: boolean;
  alphaToCoverage?: boolean;
  premultipliedAlpha?: boolean;
  dithering?: boolean;
  precision?: Precision | null;
  forceSinglePass?: boolean;
  allowOverride?: boolean;
  visible?: boolean;
  toneMapped?: boolean;
  userData?: Record<string, unknown>;
}

/** How exactly a shader counts. */
export type Precision = "highp" | "mediump" | "lowp";

let count = 0;

/** How a surface answers to light, and how it is laid over what has already been drawn. */
export class Material extends EventDispatcher {
  static {
    const { onBeforeRender } = this.prototype;
    // prettier-ignore
    tells(
      this, "blending", "side", "vertexColors", "opacity", "transparent", "depthFunc", "depthTest", "depthWrite", "colorWrite", "shadowSide", "polygonOffset",
      "stencilWrite", "alphaTest", "alphaToCoverage", "premultipliedAlpha", "forceSinglePass", "allowOverride", "visible", "toneMapped", "version", "onBeforeRender",
      "alphaHash", "dithering", "clippingPlanes", "clipIntersection", "clipShadows",
    );
    this.prototype._onBeforeRender = onBeforeRender;
  }

  readonly isMaterial = true;
  readonly id = count++;
  readonly type: string = "Material";
  name = "";

  // What is only declared is kept under the name with a dash in front: see settings.ts.
  declare blending: Blending;
  protected _blending: Blending = NormalBlending;
  declare side: Side;
  protected _side: Side = FrontSide;
  declare vertexColors: boolean;
  protected _vertexColors = false;
  declare opacity: number;
  protected _opacity = 1;
  declare transparent: boolean;
  protected _transparent = false;
  blendSrc: BlendingSrcFactor = SrcAlphaFactor;
  blendDst: BlendingDstFactor = OneMinusSrcAlphaFactor;
  blendEquation: BlendingEquation = AddEquation;
  blendSrcAlpha: BlendingSrcFactor | null = null;
  blendDstAlpha: BlendingDstFactor | null = null;
  blendEquationAlpha: BlendingEquation | null = null;
  /** What the factors with a constant colour or alpha in their names stand for. */
  blendColor = new Color(0, 0, 0);
  blendAlpha = 0;

  declare depthFunc: DepthModes;
  protected _depthFunc: DepthModes = LessEqualDepth;
  declare depthTest: boolean;
  protected _depthTest = true;
  declare depthWrite: boolean;
  protected _depthWrite = true;
  declare colorWrite: boolean;
  protected _colorWrite = true;
  /** Which faces throw a shadow. Left at null, those that look away from the light. */
  declare shadowSide: Side | null;
  protected _shadowSide: Side | null = null;
  declare polygonOffset: boolean;
  protected _polygonOffset = false;
  polygonOffsetFactor = 0;
  polygonOffsetUnits = 0;

  /** Whether the marks in the stencil are compared, and new ones made. Only a canvas or a target with a stencil has any. */
  declare stencilWrite: boolean;
  protected _stencilWrite = false;
  stencilWriteMask = 0xff;
  /** `AlwaysStencilFunc`: whatever the mark is, it is drawn. */
  stencilFunc = 519;
  stencilRef = 0;
  stencilFuncMask = 0xff;
  /** What becomes of the mark where the marks do not let it be drawn, where something nearer hides it, and where it is drawn. `KeepStencilOp`: nothing. */
  stencilFail = 7680;
  stencilZFail = 7680;
  stencilZPass = 7680;

  /**
   * Whatever lies behind one of these planes is not drawn, or with `clipIntersection` what lies behind all of them. The renderer's
   * `localClippingEnabled` switches them on.
   */
  declare clippingPlanes: Plane[] | null;
  protected _clippingPlanes: Plane[] | null = null;
  declare clipIntersection: boolean;
  protected _clipIntersection = false;
  /** Whether they cut its shadow as well. */
  declare clipShadows: boolean;
  protected _clipShadows = false;

  /** Points with less alpha than this are left out. 0 keeps them all. */
  declare alphaTest: number;
  protected _alphaTest = 0;
  /** Where it is only half there, chance decides which points are drawn. So it need not be sorted, but it is a little grainy. */
  declare alphaHash: boolean;
  protected _alphaHash = false;
  declare alphaToCoverage: boolean;
  protected _alphaToCoverage = false;
  declare premultipliedAlpha: boolean;
  protected _premultipliedAlpha = false;
  /** Shakes its colours by less than one step of the screen, so that nobody sees bands in a soft gradient. */
  declare dithering: boolean;
  protected _dithering = false;
  precision: Precision | null = null;
  /** A see-through surface with two sides is drawn twice, its far side first. With this it is drawn once. */
  declare forceSinglePass: boolean;
  protected _forceSinglePass = false;
  /** Whether `scene.overrideMaterial` may take its place. */
  declare allowOverride: boolean;
  protected _allowOverride = true;
  declare visible: boolean;
  protected _visible = true;
  declare toneMapped: boolean;
  protected _toneMapped = true;
  defines?: Record<string, unknown>;
  userData: Record<string, unknown> = {};
  declare version: number;
  protected _version = 0;
  declare protected _onBeforeRender: Material["onBeforeRender"];
  private ownUuid: string | undefined = undefined;
  /** What a renderer knows about it that has drawn something with it, and behind that what others know. */
  _coat: Coat | null = null;

  /** A name that nothing else has, made when it is asked for the first time. */
  get uuid(): string {
    return (this.ownUuid ??= generateUUID());
  }
  set uuid(uuid: string) {
    this.ownUuid = uuid;
  }

  /** It is to be drawn in another way from now on. */
  _stir(): void {
    for (let coat = this._coat; coat !== null; coat = coat.next) coat.stir();
  }
  /** Nothing but a number of it is another one. `group` says which: see settings.ts. */
  _touch(group: number): void {
    for (let coat = this._coat; coat !== null; coat = coat.next) coat.touch(group);
  }

  /**
   * Say so after changing `defines`, the text of a shader or what `onBeforeCompile` does to it. For every other setting
   * the right shader is found by itself.
   */
  set needsUpdate(yes: boolean) {
    if (yes) this.version++;
  }

  /** Called right before something is drawn with it. */
  onBeforeRender(_renderer: WebGLRenderer, _scene: Scene, _camera: Camera, _geometry: BufferGeometry, _object: Object3D, _group: GeometryGroup | null): void {}

  /** Called once for every shader that is built for this material. Give each kind of change its own `customProgramCacheKey`. */
  onBeforeCompile(_shader: ShaderParts, _renderer: WebGLRenderer): void {}

  /** Two materials that change the shader in different ways must answer differently here. */
  customProgramCacheKey(): string {
    return this.onBeforeCompile === Material.prototype.onBeforeCompile ? "" : this.onBeforeCompile.toString();
  }

  setValues(values: object | undefined): void {
    if (!values) return;
    const mine = this as unknown as Record<string, unknown>;
    const field = fieldOf(this);
    for (const name of Object.keys(values)) {
      const value = (values as Record<string, unknown>)[name];
      // Somebody may hand over everything that another material has.
      if (value === undefined || OWN.has(name)) continue;
      const key = field(name);
      if (!(key in mine)) {
        console.warn(`${NAME}: a ${this.type} has no "${name}".`);
        continue;
      }
      const now = mine[key];
      if (now instanceof Color) now.set(value as ColorRepresentation);
      else if (now instanceof Vector2 && value instanceof Vector2) now.copy(value);
      else mine[key] = value;
    }
    this._stir();
  }

  clone(): this {
    return new (this.constructor as new () => this)().copy(this);
  }

  /** Takes over every setting, but not what belongs to one material alone: its number, its version and its shader hooks. */
  copy(from: this): this {
    const mine = this as unknown as Record<string, unknown>;
    const theirs = from as unknown as Record<string, unknown>;
    for (const key of Object.keys(theirs)) {
      const [value, now] = [theirs[key], mine[key]];
      // Of most settings both have what everybody begins with.
      if (value === now && (value === null || typeof value !== "object")) continue;
      if (OWN.has(key) || HOOKS.has(key) || !(key in mine)) continue;
      if (now instanceof Color) now.copy(value as Color);
      else if (now instanceof Vector2) now.copy(value as Vector2);
      else if (key === "userData") this.userData = structuredClone(from.userData);
      else if (key === "defines") this.defines = value ? { ...(value as object) } : undefined;
      else if (key === "_clippingPlanes") this.clippingPlanes = from.clippingPlanes?.map((plane) => plane.clone()) ?? null;
      else mine[key] = value;
    }
    // Most of them have been written straight into the fields.
    this._stir();
    return this;
  }

  /** As plain data, for a file. In a scene its pictures go into the stock. */
  toJSON(meta?: Meta): Plain {
    return writeMaterial(this, meta);
  }
  /** Takes over what `toJSON` has written. `textures` has the pictures by their uuids. */
  fromJSON(json: Plain, textures?: Record<string, Texture>): this {
    readMaterial(this, json, textures);
    return this;
  }

  dispose(): void {
    for (let coat = this._coat; coat !== null; coat = coat.next) coat.home.forget(coat);
    this.dispatchEvent({ type: "dispose" });
  }
}

/** What belongs to one material alone. */
const OWN = new Set(["id", "type", "_heard", "uuid", "ownUuid", "_coat"]);
const HOOKS = new Set(["_version", "onBeforeCompile", "customProgramCacheKey", "_onBeforeRender"]);

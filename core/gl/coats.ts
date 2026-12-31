import { BackSide, CustomBlending, DoubleSide, FrontSide, NormalBlending, type Side } from "../constants.ts";
import { Material, type IUniform } from "../materials/material.ts";
import type { Plane } from "../math/plane.ts";
import { ask, BUMPS, COLOUR, FILM, GLOW, isOdd, rumours, SHEEN, SHINE, type Stored } from "../materials/settings.ts";
import type { ShaderMaterial } from "../materials/shader.ts";
import type { Tint } from "../materials/tint.ts";
import { mind, type Texture } from "../textures/texture.ts";
import { DEFINES, LIBRARY, type AnyMaterial } from "./library.ts";
import { Palette } from "./palette.ts";
import { seek, type Rare } from "./rare.ts";
import type { State } from "./state.ts";
import type { Surface } from "./surfaces.ts";
import type { Atlas } from "./table.ts";

export type { AnyMaterial } from "./library.ts";

// Every fact that decides which shader is needed is one bit, so that comparing them all is comparing two numbers. The first
// seven stand for the maps, in the order of MAPS.
export const MAPS = ["map", "alphaMap", "aoMap", "emissiveMap", "normalMap", "roughnessMap", "metalnessMap"] as const;
export const CLEARCOAT = 1 << 7;
export const FLAT = 1 << 14;
export const CUTOUT = 1 << 17;
export const COVERAGE = 1 << 18;
export const OPAQUE = 1 << 19;
export const PREMULTIPLIED = 1 << 20;
export const ATTENUATED = 1 << 21;
export const DITHERED = 1 << 30;
export const HASHED = 1 << 31;

/** A shadow is drawn from the sides that look away from the light, so that no lit surface can throw one on itself. */
const FAR: Record<Side, Side> = { [FrontSide]: BackSide, [BackSide]: FrontSide, [DoubleSide]: DoubleSide };

/** Beyond the settings that a surface is laid over the picture with. */
const SPECIAL = 1 << 18;
const CALLED = 1 << 19;
const { onBeforeRender } = Material.prototype;

type Picture = Texture | null | undefined;
const bit = (picture: Picture, i: number): number => (picture ? 1 << i : 0);
const channel = (picture: Picture, i: number): number => (picture ? picture.channel << (2 * i) : 0);
/** Remembers which picture it is, and says whether that is another one. */
function put(coat: Coat, picture: Picture, i: number): boolean {
  const number = picture ? picture.id + 1 : 0;
  if (coat.pictures[i] === number) return false;
  coat.pictures[i] = number;
  if (picture && !mind(picture)) coat.silent |= 1 << i;
  else coat.silent &= ~(1 << i);
  return true;
}
/** Whether a material hears of it when somebody changes a colour of it. Not if it stands in the place of its own, or belongs to another one. */
const hears = (material: Material, part: object | undefined, group: number): boolean => !part || (part as Tint)._tells?.(material, group) === true;

/** What a renderer knows about one material. */
export class Coat {
  /** Something about the material may be another one than when it was last looked at. */
  stale = true;
  /** Materials with the same number here differ in nothing but the numbers in the table. It is another one whenever anything else changes. */
  kind = 0;
  /** Its place in the table. */
  row = -1;
  /** What another renderer knows about it. */
  next: Coat | null = null;

  /** Something about it changes without a word. So it is always stale, and is looked at once for every picture. For which is the number. */
  restless = false;
  moment = 0;
  /** Why it is restless: others write into it, it has fields of its own in the place of settings, or pictures that say nothing. */
  shared = false;
  odd = false;
  silent = 0;
  mute = false;
  /** Until when it has heard of what nobody could say whom it is about: see `rumours`. */
  heard = 0;

  version = -1;
  /** One of the engine's own, and nobody has changed its shader. Things with such materials can be drawn together. */
  plain = false;
  /** Has a hook that wants to be called for every single thing. */
  called = false;
  /** Its shader only knows how to draw one thing at a time. */
  single = false;
  /** Its shader asks for every lamp by its number, and so cannot do with a table. */
  whole = false;
  visible = true;
  /** Whether another material may take its place for a whole scene. */
  yields = true;
  /** From which side its shadow is drawn, and from how much alpha on something throws one. 0 if it has no holes. */
  far: Side = BackSide;
  cut = 0;
  /** How far a picture lifts its points off the surface, at the most and at the least. */
  high = 0;
  low = 0;
  /** The planes that cut its shadow, and whether they only do so together. */
  planes: Plane[] | null = null;
  crossed = false;
  bits = 0;
  /** Two bits for each map: which set of coordinates it is read with. */
  channels = 0;
  /** How it is laid over the picture. */
  manner = 0;
  readonly pictures = [0, 0, 0, 0, 0, 0, 0];
  /** Whatever few materials have, and the numbers of the pictures for that. */
  rare: Rare | null = null;
  rareIds = "";
  surfaces: Surface[] = [];
  /** Shared by all of its surfaces, so whoever kept it from `onBeforeCompile` keeps the right one. */
  values: Record<string, IUniform> | null = null;

  constructor(
    readonly material: Material,
    readonly home: Coats,
  ) {}

  stir(): void {
    if (this.stale) return;
    this.stale = true;
    this.home.news.push(this);
  }
  /** Nothing but a number of the material is another one. That can be put down at once, unless it will be looked at anyway. */
  touch(group: number): void {
    if (!this.stale && this.kind >= 0) this.home.palette.put(this.row, group, this.material as unknown as Stored);
  }
  /** What is written down of a material does not say what a renderer knows of it. */
  toJSON(): undefined {}
}

/** A shader that asks for the number of a copy or of a shape, or for a matrix under its usual name where only a uniform can be meant, wants to be alone. */
export const isSingle = ({ vertexShader, fragmentShader }: { vertexShader: string; fragmentShader: string }): boolean =>
  /\bgl_(?:Instance|Draw)ID\b|\buniform\s+(?:(?:high|medium|low)p\s+)?mat[34]\s+(?:model|modelView|normal)Matrix\b/.test(vertexShader + fragmentShader);

/** So does one that knows the lamps by name have to be told of each of them. */
export const isWhole = ({ vertexShader, fragmentShader }: { vertexShader: string; fragmentShader: string }): boolean =>
  /\b(?:pointLights|spotLights|NUM_(?:POINT|SPOT)_LIGHTS|(?:Point|Spot)Light|get(?:Point|Spot)LightInfo)\b/.test(vertexShader + fragmentShader);

/**
 * Whether this is known about that material, or about one that it is wrapped around. It may also have come along when another one was
 * copied field by field.
 */
function isAbout(coat: Coat, material: Material): boolean {
  if (coat.material === material) return true;
  const known = material._coat;
  material._coat = undefined as never;
  const same = coat.material._coat === undefined;
  material._coat = known;
  return same;
}

/** When there are so many kinds of material, most of them are likely to be gone. */
const MANY = 1024;
let count = 0;

/**
 * Looks at the materials: at each of them once, and then again when it says that something about it is another one. What decides who can be
 * drawn together with whom is kept with each of them, and the numbers in which those may differ stand in one table. So ten thousand
 * materials that nobody touches cost nothing.
 */
export class Coats {
  /** Whoever wraps a material into something else has wrapped this as well. Its number is still the same then. */
  readonly id = count++;
  readonly palette: Palette;
  /** Another number whenever something about a material is new that is more than a number in the table. */
  turn = 0;
  /** Whoever has said that something about them is another one. */
  readonly news: Coat[] = [];
  private moment = 1;
  private heard = rumours.turn;
  /** The numbers of all kinds, by what makes them out. With more than so many of them, those are forgotten that nobody is of. */
  private readonly kinds = new Map<string, number>();
  private limit = MANY;
  private last = { type: "", bits: 0, manner: 0, kind: 0 };
  private known = 0;
  private others = 0;

  constructor(
    gl: WebGL2RenderingContext,
    state: State,
    /** Called when the shaders of a material are not needed any more. */
    private readonly release: (coat: Coat) => void,
  ) {
    this.palette = new Palette(gl, state);
  }
  get table(): Atlas {
    return this.palette.table;
  }

  /** From now on whoever changes without a word is looked at again. */
  stir(): void {
    this.moment++;
  }
  /** Before a new picture, and not while another one is being drawn. */
  begin(): void {
    this.moment++;
  }

  /** Looks at whoever has changed, and at those who would not say so. The answer is `turn`. */
  hear(restless: Iterable<Coat>): number {
    const { news } = this;
    if (this.heard !== rumours.turn) {
      this.heard = rumours.turn;
      this.turn++;
    }
    for (let i = 0; i < news.length; i++) if (news[i]!.stale) this.look(news[i]!);
    news.length = 0;
    for (const coat of restless) if (coat.stale) this.look(coat);
    return this.turn;
  }

  /** Brings to the card what the shaders of crowds look up. */
  send(): void {
    this.palette.send();
  }

  of(material: Material): Coat {
    let coat = material._coat;
    if (coat === null || coat.material !== material || coat.home.id !== this.id) coat = this.find(material);
    if (coat.stale || coat.heard !== this.heard) this.look(coat);
    return coat;
  }
  /** The same for one that is written into for each thing that is drawn with it. It is as the first one wants it, or it would never come to rest. */
  share(material: Material): Coat {
    const coat = this.find(material);
    coat.shared = coat.stale = true;
    this.look(coat);
    return coat;
  }

  private find(material: Material): Coat {
    const known = material._coat && isAbout(material._coat, material) ? material._coat : null;
    for (let coat = known; coat; coat = coat.next) if (coat.home.id === this.id) return coat;
    const coat = new Coat(material, this);
    coat.next = known;
    material._coat = coat;
    return coat;
  }

  private look(coat: Coat): void {
    const { material, restless, kind, far, cut, yields, high, low, planes, crossed } = coat;
    if (restless && coat.moment === this.moment) return;
    coat.moment = this.moment;
    coat.heard = this.heard;
    const met = coat.version >= 0;
    let changed = coat.version !== material.version;
    if (changed) this.renew(coat, material as AnyMaterial);
    const m = coat.odd ? ask(material) : (material as unknown as Stored);

    const { _map: map, _alphaMap: alphaMap, _aoMap: aoMap, _emissiveMap: emissiveMap, _normalMap: normalMap } = m;
    const { _roughnessMap: roughnessMap, _metalnessMap: metalnessMap } = m;
    let bits = bit(map, 0) | bit(alphaMap, 1) | bit(aoMap, 2) | bit(emissiveMap, 3) | bit(normalMap, 4) | bit(roughnessMap, 5) | bit(metalnessMap, 6);
    const pictures = bits | coat.bits;
    let channels = 0;
    // Most surfaces have no pictures at all.
    if (pictures & 127) {
      if (put(coat, map, 0)) changed = true;
      if (put(coat, alphaMap, 1)) changed = true;
      if (put(coat, aoMap, 2)) changed = true;
      if (put(coat, emissiveMap, 3)) changed = true;
      if (put(coat, normalMap, 4)) changed = true;
      if (put(coat, roughnessMap, 5)) changed = true;
      if (put(coat, metalnessMap, 6)) changed = true;
      channels = channel(map, 0) | channel(alphaMap, 1) | channel(aoMap, 2) | channel(emissiveMap, 3);
      channels |= channel(normalMap, 4) | channel(roughnessMap, 5) | channel(metalnessMap, 6);
    }
    if (seek(coat, m)) changed = true;

    const { _transparent: transparent, _blending: blending, _alphaToCoverage: alphaToCoverage, _alphaTest: alphaTest, _side: side } = m;
    if (m._clearcoat! > 0) bits |= CLEARCOAT;
    // What is only lines has no faces.
    if (m._flatShading && !m._wireframe) bits |= FLAT;
    if (alphaTest > 0) bits |= CUTOUT;
    if (alphaToCoverage) bits |= COVERAGE;
    else if (!transparent && blending === NormalBlending) bits |= OPAQUE;
    if (m._premultipliedAlpha) bits |= PREMULTIPLIED;
    if (m._sizeAttenuation) bits |= ATTENUATED;
    if (m._dithering) bits |= DITHERED;
    if (m._alphaHash) bits |= HASHED;
    // What has settings that are not in the table is only like itself.
    const special =
      m._envMap || m._clippingPlanes
        ? true
        : m._polygonOffset ||
          m._stencilWrite ||
          blending === CustomBlending ||
          coat.rare?.alone === true ||
          (material as AnyMaterial).isPointsMaterial === true;
    const manner =
      side |
      (blending << 2) |
      (m._depthFunc << 5) |
      (m._depthTest ? 1 << 8 : 0) |
      (m._depthWrite ? 1 << 9 : 0) |
      (m._colorWrite ? 1 << 10 : 0) |
      (transparent ? 1 << 11 : 0) |
      (m._fog === true ? 1 << 12 : 0) |
      (m._vertexColors ? 1 << 13 : 0) |
      (m._forceSinglePass ? 1 << 14 : 0) |
      (m._visible ? 1 << 15 : 0) |
      (m._toneMapped ? 1 << 16 : 0) |
      (m._wireframe ? 1 << 17 : 0) |
      (special ? SPECIAL : 0) |
      (m._onBeforeRender !== onBeforeRender ? CALLED : 0);
    coat.far = m._shadowSide ?? FAR[side];
    // What is only half there counts as a hole or as solid.
    coat.cut = alphaToCoverage ? 0.5 : alphaTest;
    coat.yields = m._allowOverride;
    coat.low = m._displacementMap ? m._displacementBias! : 0;
    coat.high = m._displacementMap ? m._displacementScale! : 0;
    coat.planes = m._clipShadows ? m._clippingPlanes : null;
    coat.crossed = coat.planes !== null && m._clipIntersection;
    if (coat.bits !== bits || coat.channels !== channels || coat.manner !== manner) {
      coat.bits = bits;
      coat.channels = channels;
      coat.manner = manner;
      coat.visible = m._visible;
      coat.called = manner >= CALLED;
      changed = true;
    }
    if (changed) coat.kind = coat.plain && manner < SPECIAL ? this.kindOf(coat) : ~this.others++;
    coat.restless = coat.shared || coat.odd || coat.mute || coat.silent !== 0;
    if (coat.kind >= 0) {
      if (coat.row < 0) coat.row = this.palette.take(coat);
      this.palette.write(coat.row, m, coat.rare !== null);
      if (!hears(material, m._color, COLOUR) || !hears(material, m._emissive, GLOW)) coat.restless = true;
      if (!hears(material, m._normalScale, BUMPS) || !hears(material, m._specularColor ?? m._specular, SHINE)) coat.restless = true;
      if (!hears(material, m._sheenColor, SHEEN) || !hears(material, m._clearcoatNormalScale, FILM)) coat.restless = true;
    }
    if (coat.row >= 0) this.palette.kinds[coat.row] = coat.kind;
    coat.stale = coat.restless;
    if (!met) return;
    if (coat.kind !== kind || coat.far !== far || coat.cut !== cut || coat.yields !== yields || coat.restless !== restless) this.turn++;
    else if (coat.high !== high || coat.low !== low || coat.planes !== planes || coat.crossed !== crossed) this.turn++;
  }

  /** Somebody has said that a material needs another shader, or it is new. */
  private renew(coat: Coat, m: AnyMaterial): void {
    coat.version = m.version;
    coat.odd = isOdd(m);
    this.release(coat);
    coat.surfaces = [];
    coat.values = null;
    coat.plain =
      LIBRARY[m.type] !== undefined &&
      m.onBeforeCompile === Material.prototype.onBeforeCompile &&
      Object.keys(m.defines ?? {}).length === (DEFINES[m.type] ?? 0);
    coat.single = m.isRawShaderMaterial === true || (m.isShaderMaterial === true && isSingle(m as unknown as ShaderMaterial));
    coat.whole = m.isRawShaderMaterial === true || (m.isShaderMaterial === true && isWhole(m as unknown as ShaderMaterial));
  }
  /** It has turned out that its shader can only draw one thing at a time. */
  part(coat: Coat): void {
    coat.single = true;
    // Then it is another kind of material from the next picture on.
    coat.manner = -1;
    coat.stir();
  }

  private kindOf({ material: { type }, bits, channels, manner, pictures, rare, rareIds }: Coat): number {
    const { kinds, last } = this;
    // Neighbours are often of one kind, and to put the key together takes longer than all the rest.
    const bare = (bits & 127) === 0 && rare === null;
    if (bare && last.bits === bits && last.manner === manner && last.type === type) return last.kind;
    const key = `${type}|${bits}|${channels}|${manner}|${pictures.join()}|${rare?.number}|${rareIds}`;
    let kind = kinds.get(key);
    if (kind === undefined) {
      if (kinds.size === this.limit) {
        const alive = new Set(this.palette.kinds);
        for (const [old, number] of kinds) if (!alive.has(number)) kinds.delete(old);
        last.type = "";
        this.limit = Math.max(MANY, kinds.size * 2);
      }
      kinds.set(key, (kind = this.known++));
    }
    if (bare) this.last = { type, bits, manner, kind };
    return kind;
  }

  /** Whoever throws a material away does not need what was made for it. If somebody goes on drawing with it, it is as if it were new. */
  forget(coat: Coat): void {
    const { material } = coat;
    if (material._coat === coat) material._coat = coat.next;
    else for (let other = material._coat; other; other = other.next) if (other.next === coat) other.next = coat.next;
    this.release(coat);
    if (coat.row >= 0) this.palette.give(coat.row);
    // It may still be in some list, but nobody need look at it any more.
    coat.stale = false;
    this.turn++;
  }
}

/** Where one can see through to the far side, that has to be there first: such a surface is drawn twice. */
export const isTwofold = (m: Material): boolean => m.transparent && m.side === DoubleSide && !m.forceSinglePass;

import { AnimationClip, type AnimationClipJSON } from "../animation/clip.ts";
import * as drawn from "../geometry/drawn.ts";
import { EdgesGeometry, WireframeGeometry } from "../geometry/edges.ts";
import * as flat from "../geometry/flat.ts";
import type { BufferGeometry } from "../geometry/geometry.ts";
import { Shape } from "../geometry/path.ts";
import * as round from "../geometry/round.ts";
import * as solid from "../geometry/solid.ts";
import type { Material } from "../materials/material.ts";
import { Matrix4 } from "../math/matrix4.ts";
import { Vector3 } from "../math/vector3.ts";
import { Bone } from "../objects/bone.ts";
import type { LightShadow, SpotLight } from "../objects/lights.ts";
import type { LOD } from "../objects/lod.ts";
import { Object3D } from "../objects/object3d.ts";
import { Skeleton } from "../objects/skeleton.ts";
import type { SkinnedMesh } from "../objects/skinnedmesh.ts";
import type { Plain } from "../stock.ts";
import { warn } from "../tell.ts";
import type { TextureSource } from "../textures/source.ts";
import type { Texture, TextureImage } from "../textures/texture.ts";
import { BufferGeometryLoader, limit, remember } from "./geometry.ts";
import { ImageLoader } from "./image.ts";
import { Loader, type OnErrorCallback, type OnProgressCallback } from "./loader.ts";
import { MaterialLoader } from "./material.ts";
import { find, KINDS, type Parts } from "./objectkinds.ts";
import { sourcesFrom, texturesFrom } from "./pictures.ts";
import { beside } from "./read.ts";
import { readJSON } from "./readjson.ts";
import { LoaderUtils } from "./utils.ts";

/** A geometry that can be made again from what it was made with. */
interface GeometryClass {
  fromJSON(json: Plain, shapes: Record<string, Shape>): BufferGeometry;
}
const geometries: Record<string, unknown> = { ...flat, ...solid, ...round, ...drawn };
const pointByPoint = new BufferGeometryLoader();

const scratch = new Matrix4();
/** What is written as it is, for every kind of object. */
const PLAIN = ["visible", "castShadow", "receiveShadow", "frustumCulled", "renderOrder", "matrixWorldAutoUpdate"];
const SHADOW = ["intensity", "bias", "normalBias", "radius", "autoUpdate", "blurSamples", "mapType", "focus", "aspect", "cascades", "distance"];

/** Reads what `toJSON` of an object has written, here or in three.js: a thing, or a whole scene with everything in it. */
export class ObjectLoader extends Loader<Object3D> {
  /** What a lamp shines at and what a skin hangs on is found by its uuid when everything is there. */
  private readonly targets = new WeakMap<Object3D, Plain>();
  private readonly skins = new WeakMap<Object3D, string>();
  /** The folder of the file that is being read, for the pictures that it only names. */
  private folder = "";

  /** Has files name a geometry of your own, too. It needs a static `fromJSON`. */
  static registerGeometry(type: string, geometryClass: GeometryClass): void {
    geometries[type] = geometryClass;
  }

  /** Hands the object over when all of its pictures are there. One that cannot be loaded is left out, and `onError` of the manager hears of it. */
  load(url: string, onLoad?: (object: Object3D) => void, onProgress?: OnProgressCallback, onError?: OnErrorCallback): void {
    const read = (json: Plain, address: string): Promise<Object3D> => {
      if (!json.metadata?.type || !json.object) throw new Error("this is no object that was written by toJSON.");
      this.folder = LoaderUtils.extractUrlBase(address);
      return this.parseAsync(json);
    };
    readJSON(this, url, read, onLoad, onProgress, onError);
  }

  /** The object is there at once, and `onLoad` is called when its pictures are, too. */
  parse(json: Plain, onLoad?: (object: Object3D) => void): Object3D {
    let object: Object3D | undefined;
    const sources = this.parseImages(json.images, () => onLoad?.(object!));
    const textures = this.parseTextures(json.textures, sources);
    const materials = this.parseMaterials(json.materials, textures);
    const known = this.parseGeometries(json.geometries, this.parseShapes(json.shapes));
    object = this.parseObject(json.object, known, materials, textures, this.parseAnimations(json.animations));
    this.bindSkeletons(object, this.parseSkeletons(json.skeletons, object));
    this.bindLightTargets(object);
    return object;
  }
  parseAsync(json: Plain): Promise<Object3D> {
    return new Promise((done) => this.parse(json, done));
  }

  parseShapes(json: Plain[] = []): Record<string, Shape> {
    return Object.fromEntries(json.map((shape) => [shape.uuid, new Shape().fromJSON(shape)]));
  }

  parseGeometries(json: Plain[] = [], shapes: Record<string, Shape> = {}): Record<string, BufferGeometry> {
    const made = json.map((data) => [data.uuid, this.geometry(data, shapes)] as const);
    return Object.fromEntries(made.filter((entry): entry is [string, BufferGeometry] => entry[1] !== null));
  }
  private geometry(json: Plain, shapes: Record<string, Shape>): BufferGeometry | null {
    if (json.data) return pointByPoint.parse(json);
    // Three.js writes these two, but cannot read them.
    if (json.type === "EdgesGeometry" || json.type === "WireframeGeometry") {
      const of = json.geometry && this.geometry(json.geometry, shapes);
      return remember(json.type === "EdgesGeometry" ? new EdgesGeometry(of, json.thresholdAngle) : new WireframeGeometry(of), json);
    }
    const Kind = geometries[json.type] as GeometryClass | undefined;
    if (Kind?.fromJSON) return limit(remember(Kind.fromJSON(json, shapes), json), json);
    warn(`nobody knows a geometry called "${json.type}", so it is left out. ObjectLoader.registerGeometry makes it known.`);
    return null;
  }

  parseMaterials(json: Plain[] = [], textures: Record<string, Texture> = {}): Record<string, Material> {
    const loader = new MaterialLoader().setTextures(textures);
    return Object.fromEntries(json.map((material) => [material.uuid, loader.parse(material)]));
  }

  parseAnimations(json: AnimationClipJSON[] = []): Record<string, AnimationClip> {
    return Object.fromEntries(json.map((clip) => AnimationClip.parse(clip)).map((clip) => [clip.uuid, clip]));
  }

  /** `onLoad` is called when all of them are there or have failed. */
  parseImages(json: Plain[] = [], onLoad?: () => void): Record<string, TextureSource> {
    // One for this file itself, which is done a moment later.
    let missing = 1;
    const done = (): void => {
      if (--missing === 0) onLoad?.();
    };
    const loader = this._instruct(new ImageLoader(this.manager)).setPath("");
    const sources = sourcesFrom(json, (name): TextureImage => {
      const address = beside(this.resourcePath || this.folder, name);
      // Where there are no pictures, it stays what it is, so that it can be written again.
      if (typeof Image === "undefined") return { src: address, width: 0, height: 0 };
      missing++;
      return loader.load(address, done, undefined, (error) => {
        console.error(error);
        done();
      });
    });
    queueMicrotask(done);
    return sources;
  }
  parseImagesAsync(json?: Plain[]): Promise<Record<string, TextureSource>> {
    return new Promise((done) => {
      const sources = this.parseImages(json, () => done(sources));
    });
  }
  parseTextures(json: Plain[] | undefined, images: Record<string, TextureSource>): Record<string, Texture> {
    return texturesFrom(json, images);
  }

  parseObject(
    json: Plain,
    geometries: Record<string, BufferGeometry> = {},
    materials: Record<string, Material> = {},
    textures: Record<string, Texture> = {},
    animations: Record<string, AnimationClip> = {},
  ): Object3D {
    const parts: Parts = { geometries, materials, textures, animations };
    const object = KINDS[json.type]?.(json, parts) ?? new Object3D();
    const mine = object as unknown as Plain;
    remember(object, json);
    stand(object, json);
    for (const name of PLAIN) if (json[name] !== undefined) mine[name] = json[name];
    if (json.static) object.static = true;
    if (json.layers !== undefined) object.layers.mask = json.layers;
    if (json.up) object.up.fromArray(json.up);
    if (json.morphTargetDictionary) mine.morphTargetDictionary = { ...json.morphTargetDictionary };
    if (json.morphTargetInfluences) mine.morphTargetInfluences = [...json.morphTargetInfluences];
    for (const name of ["customDepthMaterial", "customDistanceMaterial"]) if (json[name]) mine[name] = find(materials, json[name], "material");
    if (json.shadow && mine.shadow) this.shade(mine.shadow, json.shadow);
    if (json.map && "isSpotLight" in object) (object as SpotLight).map = find(textures, json.map, "texture") ?? null;
    if (json.target) this.targets.set(object, json);
    if (json.skeleton) this.skins.set(object, json.skeleton);
    for (const child of json.children ?? []) object.add(this.parseObject(child, geometries, materials, textures, animations));
    if (json.animations) object.animations = json.animations.map((uuid: string) => find(animations, uuid, "clip")).filter(Boolean);
    if (json.levels && "isLOD" in object) this.grade(object as LOD, json);
    return object;
  }

  private shade(shadow: LightShadow, json: Plain): void {
    for (const name of SHADOW) if (json[name] !== undefined && name in shadow) (shadow as Plain)[name] = json[name];
    if (json.mapSize) shadow.mapSize.fromArray(json.mapSize);
    if (json.camera) shadow.camera = this.parseObject(json.camera) as LightShadow["camera"];
  }
  private grade(lod: LOD, { levels, autoUpdate = true, transition = false }: Plain): void {
    Object.assign(lod, { autoUpdate, transition });
    for (const { object: uuid, distance, hysteresis } of levels) {
      const child = lod.children.find((one) => one.uuid === uuid);
      if (child) lod.addLevel(child, distance, hysteresis);
    }
  }

  parseSkeletons(json: Plain[] = [], object: Object3D): Record<string, Skeleton> {
    if (!json.length) return {};
    const bones: Record<string, Bone> = {};
    object.traverse((child) => "isBone" in child && (bones[child.uuid] = child as Bone));
    for (const uuid of json.flatMap((skeleton) => skeleton.bones as string[])) {
      if (bones[uuid]) continue;
      warn(`the bone ${uuid} of a skeleton is not in the file, so what hangs on it stays where it is.`);
      bones[uuid] = Object.assign(new Bone(), { uuid });
    }
    return Object.fromEntries(json.map((skeleton) => [skeleton.uuid, new Skeleton().fromJSON(skeleton, bones)]));
  }
  bindSkeletons(object: Object3D, skeletons: Record<string, Skeleton>): void {
    object.traverse((child) => {
      const uuid = this.skins.get(child);
      const skeleton = find(skeletons, uuid, "skeleton");
      if (skeleton) (child as SkinnedMesh).bind(skeleton, (child as SkinnedMesh).bindMatrix);
    });
  }
  bindLightTargets(object: Object3D): void {
    const aims: [Object3D, Plain][] = [];
    object.traverse((child) => this.targets.has(child) && aims.push([child, this.targets.get(child)!]));
    if (!aims.length) return;
    const all = new Map<string, Object3D>();
    object.traverse((child) => all.set(child.uuid, child));
    for (const [light, { target: uuid, targetPosition }] of aims) {
      const target = all.get(uuid) ?? Object.assign(new Object3D(), { uuid });
      if (!all.has(uuid) && targetPosition) target.position.fromArray(targetPosition);
      (light as SpotLight).target = target;
    }
  }
}

/** Puts an object where the file says it is. */
function stand(object: Object3D, json: Plain): void {
  const { position, rotation, quaternion, scale } = object;
  if (json.rotationOrder) rotation.order = json.rotationOrder;
  if (json.pivot) object.pivot = new Vector3().fromArray(json.pivot);
  if (json.matrix) {
    scratch.fromArray(json.matrix).decompose(position, quaternion, scale);
    if (object.pivot) position.copy(object.pivot).applyMatrix4(scratch).sub(object.pivot);
  }
  // Older files have these in the place of a matrix. Next to one, they say how it is to be taken apart.
  if (json.position) position.fromArray(json.position);
  if (json.rotation) rotation.fromArray(json.rotation);
  if (json.quaternion) quaternion.fromArray(json.quaternion);
  if (json.scale) scale.fromArray(json.scale);
  if (json.matrixAutoUpdate !== false) return;
  object.matrixAutoUpdate = false;
  if (json.matrix) object.matrix.fromArray(json.matrix);
}

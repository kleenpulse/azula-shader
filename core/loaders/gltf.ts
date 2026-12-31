import type { AnimationClip } from "../animation/clip.ts";
import { sanitizeNodeName } from "../animation/property.ts";
import type { BufferGeometry } from "../geometry/geometry.ts";
import type { Material } from "../materials/material.ts";
import { Color } from "../math/color.ts";
import { RAD2DEG } from "../math/mathutils.ts";
import { Matrix4 } from "../math/matrix4.ts";
import { NAME } from "../name.ts";
import { Bone } from "../objects/bone.ts";
import { OrthographicCamera, PerspectiveCamera, type Camera } from "../objects/camera.ts";
import { pair, reskin, type Twins } from "../objects/cloneskinned.ts";
import { Group } from "../objects/group.ts";
import { DirectionalLight, PointLight, SpotLight } from "../objects/lights.ts";
import { Line, LineLoop, LineSegments } from "../objects/line.ts";
import { Mesh } from "../objects/mesh.ts";
import { Object3D } from "../objects/object3d.ts";
import { Points } from "../objects/points.ts";
import { SkinnedMesh } from "../objects/skinnedmesh.ts";
import type { Texture } from "../textures/texture.ts";
import { multiply, readCopies } from "./gltfcopies.ts";
import { createData, once, type Outside } from "./gltfdata.ts";
import { createGeometries, MORE_BONES } from "./gltfgeometry.ts";
import { note, pick, unwrap, type CameraJson, type GLTFAsset, type LightJson, type MeshJson, type PrimitiveJson } from "./gltfjson.ts";
import { createMaterials } from "./gltfmaterial.ts";
import { createClips, createSkeletons, readMoves } from "./gltfmoves.ts";
import { prepare, type DracoReader, type KTX2Reader } from "./gltfpacked.ts";
import { Loader } from "./loader.ts";
import { MeshoptDecoder, type MeshoptCoding } from "./meshopt.ts";
import { beside, count, make, read, type Forms, type OnErrorCallback, type OnProgressCallback } from "./read.ts";

export type { DracoReader, KTX2Reader } from "./gltfpacked.ts";

/** What comes out of a glTF file. */
export interface GLTF {
  /** The scene that the file wants to be shown. */
  scene: Group;
  scenes: Group[];
  cameras: Camera[];
  /** What the things in it can do. An `AnimationMixer` on the scene plays them, or one on a copy that `cloneSkinned` has made of it. */
  animations: AnimationClip[];
  /** Which version of glTF it is, and what made it. */
  asset: GLTFAsset;
}

/**
 * Models with their materials, their bones and their movements, from .glb and .gltf files, packed or not. Extensions that are not
 * known are left out; one line on the console says so. A file that cannot do without one is an error.
 */
export class GLTFLoader extends Loader<GLTF> {
  private meshopt = MeshoptDecoder;
  private draco: DracoReader | null = null;
  private ktx2: KTX2Reader | null = null;

  /** Another decoder for packed files than the one that comes with the engine. */
  setMeshoptDecoder(decoder: MeshoptCoding | null): this {
    this.meshopt = decoder ?? MeshoptDecoder;
    return this;
  }
  /** For files that are packed with Draco (KHR_draco_mesh_compression). One for all loaders is enough, and it stays yours to dispose of. */
  setDRACOLoader(loader: DracoReader | null): this {
    this.draco = loader;
    return this;
  }
  /** For pictures that stay packed on the graphics card (KHR_texture_basisu). Tell it first what the card can read: `detectSupport(renderer)`. */
  setKTX2Loader(loader: KTX2Reader | null): this {
    this.ktx2 = loader;
    return this;
  }

  load(url: string, onLoad?: (gltf: GLTF) => void, onProgress?: OnProgressCallback, onError?: OnErrorCallback): void {
    const from = this.path + url;
    const address = this.manager.resolveURL(from);
    const outside = this.outside(this.resourcePath || from.slice(0, from.lastIndexOf("/") + 1));
    make(address, (file) => build(file, outside, from), onProgress, this._request()).then(...count(this.manager, address, onLoad, onError));
  }

  /** For a file that is here already. `path` is the folder of the files that it names. */
  parse(file: ArrayBuffer | string, path: string, onLoad: (gltf: GLTF) => void, onError: OnErrorCallback = console.error): void {
    this.parseAsync(file, path).then(onLoad, onError);
  }
  parseAsync(file: ArrayBuffer | string, path = ""): Promise<GLTF> {
    return build(file, this.outside(path));
  }

  private outside(folder: string): Outside {
    const { manager, meshopt, draco, ktx2 } = this;
    const how = this._request();
    const take = <F extends keyof Forms>(name: string, form: F) =>
      new Promise<Forms[F]>((done, fail) => {
        const address = manager.resolveURL(beside(folder, name));
        read(address, form, how).then(...count<Forms[F]>(manager, address, done, fail));
      });
    return {
      bytes: (name) => take(name, "arrayBuffer"),
      picture: (name) => {
        const handler = manager.getHandler(name) as Loader<Texture> | null;
        return handler ? handler.loadAsync(beside(folder, name)) : take(name, "blob");
      },
      address: (name) => beside(folder, name),
      meshopt,
      draco,
      ktx2,
    };
  }
}

/** What draws a primitive, by the number of its mode. Strips and fans have become plain triangles by then. */
const MODES: (new (geometry: BufferGeometry, material: Material) => Mesh | Line | Points)[] = [Points, LineSegments, LineLoop, Line, Mesh, Mesh, Mesh];
const NOWHERE = new Matrix4();

async function build(file: ArrayBuffer | string, outside: Outside, title = "a glTF file"): Promise<GLTF> {
  const { json, body, skipped } = unwrap(file);
  prepare(json, outside);
  const data = createData(json, body, outside);
  const geometry = createGeometries(json, data, outside.draco);
  const material = createMaterials(json, data, outside, skipped);

  const unique = createNames();
  const camera = once((i: number) => {
    const def = pick(json.cameras, i, "camera");
    const made = createCamera(def);
    if (def.name) made.name = unique(def.name);
    note(made, def);
    return made;
  });
  const light = once((i: number) => {
    const def = pick(json.extensions?.KHR_lights_punctual?.lights, i, "light");
    const made = createLight(def);
    made.name = unique(def.name || `light_${i}`);
    note(made, def);
    return made;
  });

  // First the names, from the top of each scene downwards: when there are two of one name, the thing further up keeps it.
  const nodes = json.nodes ?? [];
  const lightOf = nodes.map((def) => def.extensions?.KHR_lights_punctual?.light);
  const names = new Map<number, string>();
  const walk = (i: number) => {
    if (names.has(i)) return;
    const def = pick(nodes, i, "node");
    names.set(i, def.name ? unique(def.name) : "");
    if (def.camera !== undefined) camera(def.camera);
    if (lightOf[i] !== undefined) light(lightOf[i]);
    for (const child of def.children ?? []) walk(child);
  };
  const scenes = (json.scenes ?? []).map((def) => {
    const scene = new Group();
    if (def.name) scene.name = unique(def.name);
    note(scene, def);
    def.nodes?.forEach((i) => walk(i));
    return scene;
  });
  // Bones and what is animated have to be there even if no scene shows them.
  const { skins = [], animations = [] } = json;
  const joints = new Set(skins.flatMap((skin) => skin.joints));
  const moving = new Set([...joints, ...animations.flatMap(({ channels }) => channels.flatMap(({ target }) => target.node ?? []))]);
  for (const i of moving) walk(i);
  const cameras = (json.cameras ?? []).map((_, i) => camera(i));

  // Then the meshes that are in a scene, all at once, because most of the time goes into waiting for pictures.
  const draw = async (def: PrimitiveJson, hasSkin: boolean) => {
    const { mode = 4, attributes, targets } = def;
    let Kind = MODES[mode];
    if (!Kind) throw new Error(`this glTF file has a mesh of mode ${mode}, which does not exist.`);
    const drawnAs = mode === 0 ? "points" : mode < 4 ? "lines" : "surface";
    if (drawnAs !== "surface" && targets) skipped.add("morph targets of points and lines");
    if (hasSkin && Object.keys(attributes).some((name) => MORE_BONES.test(name))) skipped.add("more than four bones for a point");
    if (hasSkin && drawnAs === "surface") {
      if (attributes.JOINTS_0 !== undefined && attributes.WEIGHTS_0 !== undefined) Kind = SkinnedMesh;
      else console.warn(`${NAME}: a mesh in ${title} has a skin, but its points do not say on which bones they hang. It will not follow them.`);
    }
    const points = geometry(drawnAs === "surface" ? def : { ...def, targets: undefined });
    const part = new Kind(...(await Promise.all([points, material(def.material, { drawnAs, attributes })])));
    if (part instanceof SkinnedMesh) part.normalizeSkinWeights();
    return part;
  };
  const used = [...new Set([...names.keys()].map((i) => nodes[i]!.mesh))].filter((i) => i !== undefined);
  const skinned = new Set(nodes.map((def) => (def.skin === undefined ? undefined : def.mesh)));
  const [moves, copies, ...drawn] = await Promise.all([
    readMoves(json, data),
    readCopies(json, data, names.keys(), skipped),
    ...used.map((i) => Promise.all(pick(json.meshes, i, "mesh").primitives.map((def) => draw(def, skinned.has(i))))),
  ]);
  const meshes = new Map<number, Object3D>();
  used.forEach((i, k) => {
    const def = json.meshes![i]!;
    const { name, extras, extensions, primitives } = def;
    const parts = drawn[k]!;
    parts.forEach((part, p) => {
      part.name = unique(name || `mesh_${i}`);
      note(part, { extras, extensions: primitives[p]!.extensions });
      if (part instanceof Mesh) nameShapes(part, def, title);
    });
    const whole = parts.length === 1 ? parts[0]! : new Group().add(...parts);
    note(whole, { extensions });
    meshes.set(i, whole);
  });

  // Last the nodes, and the scenes that they are in.
  const shareMesh = share(nodes.map((def) => def.mesh));
  const shareCamera = share(nodes.map((def) => def.camera));
  const shareLight = share(lightOf);
  const objects = new Map<number, Object3D>();
  /** What is drawn in each node. */
  const bodies = new Map<number, Mesh[]>();
  for (const [i, name] of names) {
    const def = nodes[i]!;
    const parts: Object3D[] = [];
    if (def.mesh !== undefined) {
      const one = shareMesh(def.mesh, meshes.get(def.mesh)!);
      const told = copies.get(i);
      const whole = told ? multiply(one, told) : one;
      const body = [whole, ...whole.children].filter((part) => part instanceof Mesh);
      for (const mesh of body) influence(mesh, def.weights ?? json.meshes![def.mesh]!.weights);
      bodies.set(i, body);
      parts.push(whole);
    }
    if (def.camera !== undefined) parts.push(shareCamera(def.camera, camera(def.camera)));
    if (lightOf[i] !== undefined) parts.push(shareLight(lightOf[i], light(lightOf[i])));
    // A node with one thing in it is that thing. With several, it holds them together, and so does a bone.
    const object = joints.has(i) ? new Bone() : parts.length === 1 ? parts[0]! : parts.length ? new Group() : new Object3D();
    if (object !== parts[0]) object.add(...parts);
    if (def.name) {
      object.name = name;
      object.userData.name = def.name;
    }
    // Clips find what they move by its name.
    if (!object.name && moving.has(i)) object.name = unique(`node_${i}`);
    note(object, def);
    if (def.matrix) object.applyMatrix4(new Matrix4().fromArray(def.matrix));
    else {
      if (def.translation) object.position.fromArray(def.translation);
      if (def.rotation) object.quaternion.fromArray(def.rotation);
      if (def.scale) object.scale.fromArray(def.scale);
    }
    objects.set(i, object);
  }
  const skeleton = createSkeletons(json, moves, objects);
  for (const [i, object] of objects) {
    const { children = [], skin } = nodes[i]!;
    for (const child of children) object.add(objects.get(child)!);
    if (skin !== undefined) for (const mesh of bodies.get(i) ?? []) if (mesh instanceof SkinnedMesh) mesh.bind(skeleton(skin), NOWHERE);
  }
  scenes.forEach((scene, k) => {
    const twins: Twins = new Map();
    for (const i of json.scenes![k]!.nodes ?? []) {
      const object = objects.get(i)!;
      // A thing can only be in one place, so the next scene gets a copy.
      const own = object.parent ? copyOf(object) : object;
      pair(object, own, twins);
      scene.add(own);
    }
    reskin(twins);
    scene.updateMatrixWorld();
  });
  const clips = createClips(json, moves, objects, (i) => (bodies.get(i) ?? []).filter((mesh) => mesh.morphTargetInfluences));

  if (skipped.size) console.info(`${NAME}: not everything in ${title} is read. Left out: ${[...skipped].join(", ")}.`);
  return { scene: scenes[json.scene ?? 0] ?? new Group(), scenes, cameras, animations: clips, asset: json.asset! };
}

/** How much a mesh has of each of its other shapes to begin with. */
function influence({ morphTargetInfluences: influences }: Mesh, weights: number[] = []): void {
  influences?.forEach((_, i) => (influences[i] = weights[i] ?? 0));
}

/** glTF has no place for the names of the other shapes. Everybody writes them to the same one. */
function nameShapes(mesh: Mesh, { extras }: MeshJson, title: string): void {
  const { morphTargetInfluences: influences } = mesh;
  const { targetNames } = (extras ?? {}) as { targetNames?: unknown };
  if (!influences || !Array.isArray(targetNames)) return;
  if (targetNames.length === influences.length) mesh.morphTargetDictionary = Object.fromEntries(targetNames.map((name, i) => [name, i]));
  else
    console.warn(`${NAME}: in ${title}, "${mesh.name}" has ${influences.length} morph targets but ${targetNames.length} names for them, which are not used.`);
}

/** Gives out names under which things can be found: without blanks and signs that mean something elsewhere, and none of them twice. */
function createNames(): (name: string) => string {
  const used = new Map<string, number>();
  return (name) => {
    const plain = sanitizeNodeName(name);
    const n = used.get(plain) ?? 0;
    used.set(plain, n + 1);
    return n ? `${plain}_${n}` : plain;
  };
}

/** What several nodes name can only be in one of them, so each gets a copy. `named` holds what every node names. */
function share(named: (number | undefined)[]): <T extends Object3D>(index: number, object: T) => T {
  const times = new Map<number | undefined, number>();
  const copies = new Map<number, number>();
  for (const i of named) times.set(i, (times.get(i) ?? 0) + 1);
  return (index, object) => {
    if (times.get(index) === 1) return object;
    const n = copies.get(index) ?? 0;
    copies.set(index, n + 1);
    const copy = copyOf(object);
    copy.name += `_instance_${n}`;
    return copy;
  };
}

function copyOf<T extends Object3D>(object: T): T {
  const copy = object.clone();
  // A light shines towards what hangs on it. Its copy would go on aiming at what hangs on the first one.
  copy.traverse((o) => {
    if (o instanceof DirectionalLight || o instanceof SpotLight) o.target = o.children[0]!;
  });
  return copy;
}

function createCamera({ type, perspective: p, orthographic: o }: CameraJson): PerspectiveCamera | OrthographicCamera {
  if (type === "perspective" && p) return new PerspectiveCamera(p.yfov * RAD2DEG, p.aspectRatio || 1, p.znear || 1, p.zfar || 2e6);
  if (type === "orthographic" && o) return new OrthographicCamera(-o.xmag, o.xmag, o.ymag, -o.ymag, o.znear, o.zfar);
  throw new Error(`this glTF file has a camera that does not say how it sees (${type}).`);
}

function createLight({ type, color = [1, 1, 1], intensity, range, spot = {} }: LightJson): DirectionalLight | PointLight | SpotLight {
  const { innerConeAngle: inner = 0, outerConeAngle: outer = Math.PI / 4 } = spot;
  const shade = new Color(...color);
  if (type === "point") return new PointLight(shade, intensity, range);
  if (type !== "directional" && type !== "spot") throw new Error(`this glTF file has a light of the kind "${type}", which does not exist.`);
  const light = type === "spot" ? new SpotLight(shade, intensity, range, outer, 1 - inner / outer) : new DirectionalLight(shade, intensity);
  // It shines along the −z of its node, wherever that is taken.
  light.position.set(0, 0, 0);
  light.target.position.set(0, 0, -1);
  light.add(light.target);
  return light;
}

import type { AnimationClip } from "../animation/clip.ts";
import type { InstancedBufferAttribute } from "../geometry/attribute.ts";
import type { BufferGeometry } from "../geometry/geometry.ts";
import type { Material } from "../materials/material.ts";
import { Color } from "../math/color.ts";
import { SphericalHarmonics3 } from "../math/harmonics.ts";
import { Bone } from "../objects/bone.ts";
import { OrthographicCamera, PerspectiveCamera } from "../objects/camera.ts";
import type { Materials } from "../objects/drawable.ts";
import { Fog, FogExp2 } from "../objects/fog.ts";
import { Group } from "../objects/group.ts";
import { InstancedMesh } from "../objects/instancedmesh.ts";
import { AmbientLight, DirectionalLight, HemisphereLight, LightProbe, PointLight, RectAreaLight, SpotLight } from "../objects/lights.ts";
import { Line, LineLoop, LineSegments } from "../objects/line.ts";
import { LOD } from "../objects/lod.ts";
import { Mesh } from "../objects/mesh.ts";
import type { Object3D } from "../objects/object3d.ts";
import { Points } from "../objects/points.ts";
import { Scene } from "../objects/scene.ts";
import { SkinnedMesh } from "../objects/skinnedmesh.ts";
import { Sprite } from "../objects/sprite.ts";
import type { Plain } from "../stock.ts";
import { warn } from "../tell.ts";
import type { Texture } from "../textures/texture.ts";
import { batchFrom } from "./batch.ts";
import { attributeFrom } from "./geometry.ts";

/** What the objects of a file have in common, by their uuids. */
export interface Parts {
  geometries: Record<string, BufferGeometry>;
  materials: Record<string, Material>;
  textures: Record<string, Texture>;
  animations: Record<string, AnimationClip>;
}

/** What a file names, or nothing with a word about it. */
export function find<T>(shelf: Record<string, T>, uuid: string | undefined, what: string): T | undefined {
  if (uuid !== undefined && !shelf[uuid]) warn(`the file has no ${what} "${uuid}".`);
  return uuid === undefined ? undefined : shelf[uuid];
}
const materialOf = (json: Plain, { materials }: Parts): Materials | undefined => {
  const { material } = json;
  return Array.isArray(material) ? material.map((uuid) => find(materials, uuid, "material")!) : find(materials, material, "material");
};
type Drawn = new (geometry?: BufferGeometry, material?: Materials) => Object3D;
const drawn =
  (Kind: Drawn): Maker =>
  (json, parts) =>
    new Kind(find(parts.geometries, json.geometry, "geometry"), materialOf(json, parts));

const take = (thing: object, json: Plain, names: string[]): void => {
  for (const name of names) if (json[name] !== undefined) (thing as Plain)[name] = json[name];
};

/** Makes an object of some kind, with everything that only this kind has. */
export type Maker = (json: Plain, parts: Parts) => Object3D;

function camera(made: PerspectiveCamera | OrthographicCamera, json: Plain): Object3D {
  take(made, json, ["fov", "aspect", "focus", "filmGauge", "filmOffset", "left", "right", "top", "bottom", "near", "far", "zoom"]);
  if (json.view) made.view = { ...json.view };
  made.updateProjectionMatrix();
  return made;
}

function scene(json: Plain, { textures, materials }: Parts): Object3D {
  const made = new Scene();
  const { background, environment, fog, overrideMaterial } = json;
  if (background !== undefined) made.background = typeof background === "number" ? new Color(background) : (find(textures, background, "texture") ?? null);
  if (environment !== undefined) made.environment = find(textures, environment, "texture") ?? null;
  if (fog) {
    made.fog = fog.type === "FogExp2" ? new FogExp2(fog.color, fog.density) : new Fog(fog.color, fog.near, fog.far);
    made.fog.name = fog.name ?? "";
  }
  if (overrideMaterial) made.overrideMaterial = find(materials, overrideMaterial, "material") ?? null;
  take(made, json, ["backgroundBlurriness", "backgroundIntensity", "environmentIntensity"]);
  if (json.backgroundRotation) made.backgroundRotation.fromArray(json.backgroundRotation);
  if (json.environmentRotation) made.environmentRotation.fromArray(json.environmentRotation);
  return made;
}

function copies(json: Plain, parts: Parts): Object3D {
  // Room for none of them at first, because they bring their places along.
  const made = new InstancedMesh(find(parts.geometries, json.geometry, "geometry"), materialOf(json, parts), 0);
  made.instanceMatrix = attributeFrom({ ...json.instanceMatrix, isInstancedBufferAttribute: true }) as InstancedBufferAttribute;
  if (json.instanceColor) made.instanceColor = attributeFrom({ ...json.instanceColor, isInstancedBufferAttribute: true }) as InstancedBufferAttribute;
  made.count = json.count;
  if (json.morphTexture) warn("the copies of an InstancedMesh cannot each have a shape of their own here.");
  return made;
}

/** All kinds that can be read, by the name that a file has for them. Whatever has another name comes back as a plain Object3D. */
export const KINDS: Record<string, Maker> = {
  Scene: scene,
  Group: () => new Group(),
  Bone: () => new Bone(),
  LOD: () => new LOD(),
  PerspectiveCamera: (json) => camera(new PerspectiveCamera(), json),
  OrthographicCamera: (json) => camera(new OrthographicCamera(), json),
  AmbientLight: ({ color, intensity }) => new AmbientLight(color, intensity),
  HemisphereLight: ({ color, groundColor, intensity }) => new HemisphereLight(color, groundColor, intensity),
  DirectionalLight: ({ color, intensity }) => new DirectionalLight(color, intensity),
  PointLight: ({ color, intensity, distance, decay }) => new PointLight(color, intensity, distance, decay),
  SpotLight: ({ color, intensity, distance, angle, penumbra, decay }) => new SpotLight(color, intensity, distance, angle, penumbra, decay),
  RectAreaLight: ({ color, intensity, width, height }) => new RectAreaLight(color, intensity, width, height),
  LightProbe: ({ sh, intensity }) => new LightProbe(sh && new SphericalHarmonics3().fromArray(sh), intensity),
  Mesh: drawn(Mesh as Drawn),
  Line: drawn(Line as Drawn),
  LineLoop: drawn(LineLoop as Drawn),
  LineSegments: drawn(LineSegments as Drawn),
  Points: drawn(Points as Drawn),
  PointCloud: drawn(Points as Drawn),
  InstancedMesh: copies,
  BatchedMesh: (json, parts) =>
    batchFrom(json, find(parts.geometries, json.geometry, "geometry"), materialOf(json, parts) as Material | undefined, parts.textures),
  Sprite: (json, parts) => {
    const made = new Sprite(materialOf(json, parts) as ConstructorParameters<typeof Sprite>[0]);
    if (json.center) made.center.fromArray(json.center);
    return made;
  },
  SkinnedMesh: (json, parts) => {
    const made = new SkinnedMesh(find(parts.geometries, json.geometry, "geometry"), materialOf(json, parts));
    take(made, json, ["bindMode"]);
    if (json.bindMatrix) made.bindMatrix.fromArray(json.bindMatrix);
    return made;
  },
};

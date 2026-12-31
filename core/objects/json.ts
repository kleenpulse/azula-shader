import type { AnimationClip } from "../animation/clip.ts";
import type { BufferGeometry } from "../geometry/geometry.ts";
import type { Material } from "../materials/material.ts";
import { Matrix4 } from "../math/matrix4.ts";
import { about, isAlone, lists, once, openStock, remembered, type Meta, type Plain, type Stock } from "../stock.ts";
import type { DirectionalLightShadow, LightShadow } from "./lightshadow.ts";
import type { Object3D } from "./object3d.ts";
import type { Skeleton } from "./skeleton.ts";

/** What everybody can make again who reads a file. The more special ones come first, because they are of the simpler kinds as well. */
// prettier-ignore
const KINDS = [
  "Scene", "PerspectiveCamera", "OrthographicCamera", "AmbientLight", "HemisphereLight", "DirectionalLight", "PointLight", "SpotLight", "RectAreaLight",
  "LightProbe", "SkinnedMesh", "InstancedMesh", "BatchedMesh", "Mesh", "LineSegments", "LineLoop", "Line", "Points", "Sprite", "LOD", "Bone", "Group",
];
/** Helpers and classes of your own are written as what they are made of. By their own names nobody could make them again. */
const typeOf = (object: Object3D): string => KINDS.find((kind) => `is${kind}` in object) ?? object.type;

const scratch = new Matrix4();
/** Where it is now, whether anybody has asked for its matrix or not. */
function matrixOf(object: Object3D): Matrix4 {
  if (object._isSimple()) return scratch.compose(object.position, object.quaternion, object.scale);
  if (object.matrixAutoUpdate) object.updateMatrix();
  return object.matrix;
}

/** What `toJSON` gives back: the object, and what it has in common with others, if it is written by itself. */
export interface ObjectJSON extends Plain {
  object: Plain;
}

export function writeObject(object: Object3D, meta?: Meta): ObjectJSON {
  const stock = isAlone(meta) ? openStock() : meta;
  const json = own(object);
  const mine: Plain = object;
  if (mine.isMesh || mine.isLine || mine.isPoints || mine.isSprite) writeDrawn(mine, json, stock);
  else if (mine.isScene) writeScene(mine, json, stock);
  else if (mine.isCamera) writeCamera(mine, json);
  else if (mine.isLight) writeLight(mine, json, stock);
  for (const name of ["customDepthMaterial", "customDistanceMaterial"]) if (mine[name]) json[name] = shelve(mine[name], stock);
  // What stands in the hall of a batch is written by the batch.
  const children = object.children.filter((child) => !("isHall" in child));
  if (children.length) json.children = children.map((child) => child.toJSON(stock).object);
  const clips = (mine._clips ?? []) as AnimationClip[];
  if (clips.length) json.animations = clips.map((clip) => once(stock.animations, clip, () => ({ ...clip.toJSON() })));
  if (mine.isLOD) {
    const levels = mine.levels.map(({ object: { uuid }, distance, hysteresis }: Plain) => ({ object: uuid, distance, hysteresis }));
    Object.assign(json, { autoUpdate: mine.autoUpdate, transition: mine.transition, levels });
  }
  return isAlone(meta) ? { metadata: about("Object", "Object3D"), ...lists(stock), object: json } : { object: json };
}

/** What every object has. */
function own(object: Object3D): Plain {
  const { uuid, name, castShadow, receiveShadow, visible, frustumCulled, renderOrder, matrixAutoUpdate, matrixWorldAutoUpdate, up, pivot, layers } = object;
  const json: Plain = { uuid, type: typeOf(object), name, castShadow, receiveShadow, visible, frustumCulled, renderOrder, static: object.static };
  Object.assign(json, { matrixAutoUpdate, matrixWorldAutoUpdate }, remembered(object.userData));
  Object.assign(json, { layers: layers.mask, matrix: matrixOf(object).toArray(), up: up.toArray() });
  if (pivot) json.pivot = pivot.toArray();
  // A matrix does not tell in which order it was turned. Three.js has no word for that.
  if (object.rotation.order !== "XYZ") json.rotationOrder = object.rotation.order;
  // Nor can it be taken apart the same way again if it turns things inside out, or makes nothing of them.
  const { scale, quaternion } = object;
  if (!(scale.x > 0 && scale.y > 0 && scale.z > 0)) Object.assign(json, { quaternion: quaternion.toArray(), scale: scale.toArray() });
  return json;
}

const shelve = (material: Material, stock: Stock): string => once(stock.materials, material, () => material.toJSON(stock));

function writeDrawn(object: Plain, json: Plain, stock: Stock): void {
  const { geometry, material, morphTargetInfluences, morphTargetDictionary, count = 1 } = object;
  if (morphTargetDictionary) json.morphTargetDictionary = { ...morphTargetDictionary };
  if (morphTargetInfluences) json.morphTargetInfluences = [...morphTargetInfluences];
  if (object.isMesh || object.isSprite) json.count = count;
  if (object.isSprite) json.center = object.center.toArray();
  else json.geometry = once(stock.geometries, geometry as BufferGeometry, () => geometry.toJSON(stock));
  json.material = Array.isArray(material) ? material.map((one) => shelve(one, stock)) : shelve(material, stock);
  if (object.isInstancedMesh) {
    json.instanceMatrix = object.instanceMatrix.toJSON();
    if (object.instanceColor) json.instanceColor = object.instanceColor.toJSON();
  }
  if (object.isSkinnedMesh) {
    json.bindMode = object.bindMode;
    json.bindMatrix = object.bindMatrix.toArray();
    const skeleton = object.skeleton as Skeleton;
    if (skeleton.bones.length) json.skeleton = once(stock.skeletons, skeleton, () => skeleton.toJSON());
  }
  // What only a `BatchedMesh` keeps it writes itself, and puts its pictures into the stock.
  object._write?.(json, stock);
}

function writeScene(scene: Plain, json: Plain, stock: Stock): void {
  const { background, environment, fog, overrideMaterial } = scene;
  if (background) json.background = background.isColor ? background.getHex() : background.toJSON(stock).uuid;
  // What the graphics card has drawn itself is not in the memory of the computer.
  if (environment && !environment.isRenderTargetTexture) json.environment = environment.toJSON(stock).uuid;
  if (fog) json.fog = fog.toJSON();
  if (overrideMaterial) json.overrideMaterial = shelve(overrideMaterial, stock);
  json.backgroundBlurriness = scene.backgroundBlurriness;
  json.backgroundIntensity = scene.backgroundIntensity;
  json.backgroundRotation = scene.backgroundRotation.toArray();
  json.environmentIntensity = scene.environmentIntensity;
  json.environmentRotation = scene.environmentRotation.toArray();
}

const pick = (thing: Plain, names: string[], json: Plain): Plain => {
  for (const name of names) if (thing[name] !== undefined) json[name] = thing[name];
  return json;
};

function writeCamera(camera: Plain, json: Plain): void {
  if (camera.isPerspectiveCamera) pick(camera, ["fov", "zoom", "near", "far", "focus", "aspect", "filmGauge", "filmOffset"], json);
  else pick(camera, ["zoom", "left", "right", "top", "bottom", "near", "far"], json);
  if (camera.view) json.view = { ...camera.view };
}

function writeLight(light: Plain, json: Plain, stock: Stock): void {
  json.color = light.color.getHex();
  pick(light, ["intensity", "distance", "decay", "angle", "penumbra", "width", "height"], json);
  if (light.groundColor) json.groundColor = light.groundColor.getHex();
  if (light.map?.isTexture) json.map = light.map.toJSON(stock).uuid;
  if (light.sh) json.sh = light.sh.toArray();
  if (light.target) {
    json.target = light.target.uuid;
    // It need not be in the scene, and then nobody else says where it is.
    if (!light.target.parent && light.target.position.length()) json.targetPosition = light.target.position.toArray();
  }
  // A lamp only makes one when it is asked for it, so that is not done here.
  const shadow = light.isPointLight ? light._shadow : light.shadow;
  if (shadow) json.shadow = writeShadow(shadow);
}

export function writeShadow(shadow: LightShadow): Plain {
  const { matrix: _, ...camera } = shadow.camera.toJSON().object;
  const names = ["intensity", "bias", "normalBias", "radius", "autoUpdate", "blurSamples", "mapType", "focus", "aspect"];
  const { cascades = 0, distance } = shadow as LightShadow & Partial<Pick<DirectionalLightShadow, "cascades" | "distance">>;
  return { ...pick(shadow, names, {}), ...(cascades ? { cascades, distance } : {}), mapSize: shadow.mapSize.toArray(), camera };
}

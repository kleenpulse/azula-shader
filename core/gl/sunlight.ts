import type { OrthographicCamera } from "../objects/camera.ts";
import { DirectionalLight, type Light, type LightShadow } from "../objects/lights.ts";
import { worldOf } from "../objects/place.ts";

/**
 * `SunLight` of three.js (examples/jsm/lights) is an add-on, but one that its renderer has to know. It shines from where it stands towards the
 * middle of the world, and its shadow follows whoever looks, on two maps.
 */
export interface SunLight extends Light {
  readonly isSunLight: true;
  shadow: LightShadow<OrthographicCamera>;
}

const doubles = new WeakMap<SunLight, DirectionalLight>();

/** A sun of our own that does the same. */
export function doubleOf(light: SunLight): DirectionalLight {
  let own = doubles.get(light);
  if (!own) doubles.set(light, (own = new DirectionalLight()));
  const { intensity, bias, normalBias, radius, autoUpdate, needsUpdate, mapSize, camera } = light.shadow;
  const { shadow } = own;
  own.color.copy(light.color);
  own.intensity = light.intensity;
  own.castShadow = light.castShadow;
  own.position.setFromMatrixPosition(worldOf(light));
  own.updateMatrixWorld();
  Object.assign(shadow, { intensity, bias, normalBias, radius, autoUpdate, cascades: 2, distance: camera.far });
  shadow.needsUpdate ||= needsUpdate;
  shadow.mapSize.copy(mapSize);
  shadow.camera.far = camera.far;
  shadow.camera.layers.mask = camera.layers.mask;
  // Whoever is done with the light gets rid of the map as well.
  light.shadow.map = shadow.map;
  light.shadow.needsUpdate = false;
  return own;
}

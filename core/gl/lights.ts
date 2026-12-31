import { brought } from "../brought.ts";
import type { IUniform } from "../materials/material.ts";
import { Color } from "../math/color.ts";
import { Matrix4 } from "../math/matrix4.ts";
import { Vector2 } from "../math/vector2.ts";
import { Vector3 } from "../math/vector3.ts";
import type { Camera } from "../objects/camera.ts";
import type {
  AmbientLight,
  DirectionalLight,
  DirectionalLightShadow,
  HemisphereLight,
  Light,
  LightProbe,
  LightShadow,
  PointLight,
  RectAreaLight,
  SpotLight,
} from "../objects/lights.ts";
import type { Object3D } from "../objects/object3d.ts";
import { worldOf } from "../objects/place.ts";
import type { Texture } from "../textures/texture.ts";
import { cascadesOf } from "./cascades.ts";
import type { Lamp as Bulb, Lamps } from "./lamps.ts";
import { doubleOf, type SunLight } from "./sunlight.ts";

interface Lamp {
  color: Color;
  position: Vector3;
  direction: Vector3;
  distance: number;
  decay: number;
  coneCos: number;
  penumbraCos: number;
  skyColor: Color;
  groundColor: Color;
  halfWidth: Vector3;
  halfHeight: Vector3;
}
interface Shade {
  shadowIntensity: number;
  shadowBias: number;
  shadowNormalBias: number;
  shadowRadius: number;
  shadowMapSize: Vector2;
}
type Caster = DirectionalLight | SpotLight;

const at = new Vector3();
const turned = new Matrix4();
/** From the thing that a light is aimed at towards the light, as the camera sees it. */
const towards = (into: Vector3, light: Light, target: Object3D, view: Matrix4): Vector3 =>
  into
    .setFromMatrixPosition(worldOf(light))
    .sub(at.setFromMatrixPosition(worldOf(target)))
    .transformDirection(view);

/** The next entry of a list, reused from picture to picture. */
const take = <T>(list: T[], n: number, make: () => T): T => (list[n] ??= make());
const lamp = (): Lamp => ({
  color: new Color(),
  position: new Vector3(),
  direction: new Vector3(),
  distance: 0,
  decay: 0,
  coneCos: 0,
  penumbraCos: 0,
  skyColor: new Color(),
  groundColor: new Color(),
  halfWidth: new Vector3(),
  halfHeight: new Vector3(),
});
const shade = (): Shade => ({ shadowIntensity: 1, shadowBias: 0, shadowNormalBias: 0, shadowRadius: 1, shadowMapSize: new Vector2() });

class Group {
  readonly lamps: Lamp[] = [];
  readonly shades: Shade[] = [];
  readonly maps: (Texture | null)[] = [];
  readonly matrices: Matrix4[] = [];
  /** The pictures that some of them throw. */
  readonly slides: Texture[] = [];
  count = 0;
  shadows = 0;

  empty(): void {
    this.count = this.shadows = this.slides.length = 0;
  }
  next(): Lamp {
    return take(this.lamps, this.count++, lamp);
  }
  /** Those that throw shadows come first, so a lamp and its shadow have the same number. */
  shadow(of: LightShadow): void {
    const n = this.shadows++;
    const s = take(this.shades, n, shade);
    s.shadowIntensity = of.intensity;
    s.shadowBias = of.bias;
    s.shadowNormalBias = of.normalBias;
    s.shadowRadius = of.radius;
    s.shadowMapSize.copy(of.mapSize);
    this.maps[n] = of.map?.depthTexture ?? null;
  }
}

/** The names by which shaders know them. */
export const LAMPS: ReadonlySet<string> = new Set([
  "ambientLightColor",
  "directionalLights",
  "directionalLightShadows",
  "directionalShadowMap",
  "directionalShadowMatrix",
  "sunSizes",
  "sunPlaces",
  "spotLights",
  "spotLightShadows",
  "spotShadowMap",
  "spotLightMatrix",
  "spotLightMap",
  "pointLights",
  "hemisphereLights",
  "rectAreaLights",
  "lobeTable",
  "lightProbe",
  "lampView",
  "lampDepth",
  "lampCells",
]);

let states = 0;
/** A number for every way in which the lamps can be counted. */
const codes = new Map<string, number>();
/** That of no lamps at all, as in every pass of an effect. */
let darkness = -1;

/** The lamps of a scene, as the numbers that shaders read. */
export class Lights {
  /** Those that have a map of their own for their shadow, and those that share one. */
  readonly casters: Caster[] = [];
  readonly lanterns: PointLight[] = [];
  private readonly suns: DirectionalLight[] = [];
  private readonly skies: HemisphereLight[] = [];
  private readonly glows: AmbientLight[] = [];
  private readonly areas: RectAreaLight[] = [];
  private readonly probes: LightProbe[] = [];
  /** Those that throw a picture but no shadow. */
  private readonly projectors: SpotLight[] = [];
  /** Whatever shines from one place and has no map of its own. */
  private readonly bulbs: Bulb[] = [];
  private readonly directional = new Group();
  /** What the maps of suns are like that follow the camera. The others have none of it. */
  private readonly sunSizes: number[] = [];
  private readonly sunPlaces: number[] = [];
  private readonly spot = new Group();
  private readonly point = new Group();
  private readonly hemisphere = new Group();
  private readonly area = new Group();
  private readonly waves = Array.from({ length: 9 }, () => new Vector3());
  private readonly ambient = new Color();
  private view: Matrix4 | null = null;
  private readonly all = [this.casters, this.lanterns, this.suns, this.skies, this.glows, this.areas, this.probes, this.projectors, this.bulbs];
  /** There was no lamp at all when the numbers were worked out last. */
  private dark = false;
  /** Whether `spot` and `point` hold all lamps, and not only those with a shadow. */
  private whole = false;
  readonly values: Record<string, IUniform> = {
    ambientLightColor: { value: this.ambient },
    directionalLights: { value: this.directional.lamps },
    directionalLightShadows: { value: this.directional.shades },
    directionalShadowMap: { value: this.directional.maps },
    directionalShadowMatrix: { value: this.directional.matrices },
    sunSizes: { value: this.sunSizes },
    sunPlaces: { value: this.sunPlaces },
    spotLights: { value: this.spot.lamps },
    spotLightShadows: { value: this.spot.shades },
    spotShadowMap: { value: this.spot.maps },
    spotLightMatrix: { value: this.spot.matrices },
    spotLightMap: { value: this.spot.slides },
    pointLights: { value: this.point.lamps },
    hemisphereLights: { value: this.hemisphere.lamps },
    rectAreaLights: { value: this.area.lamps },
    lobeTable: { value: null },
    lightProbe: { value: this.waves },
  };

  /** Without tables every lamp has to be told to every shader by itself. */
  constructor(readonly lamps: Lamps | null = null) {
    if (!lamps) return;
    this.values.lampView = { value: lamps.view };
    this.values.lampDepth = { value: lamps.depth };
    this.values.lampCells = { value: lamps.cells };
  }

  /** How many stand in tables. */
  get inTables(): number {
    return this.lamps ? this.bulbs.length : 0;
  }

  begin(): void {
    for (const list of this.all) if (list.length > 0) list.length = 0;
  }
  private isDark(): boolean {
    for (const list of this.all) if (list.length > 0) return false;
    return true;
  }

  add(light: Light): void {
    const { castShadow } = light;
    if ((light as DirectionalLight).isDirectionalLight) {
      if (castShadow) this.casters.push(light as DirectionalLight);
      this.suns.push(light as DirectionalLight);
    } else if ((light as PointLight).isPointLight) {
      if (castShadow) this.lanterns.push(light as PointLight);
      this.bulbs.push(light as PointLight);
    } else if ((light as SpotLight).isSpotLight) {
      if (castShadow) this.casters.push(light as SpotLight);
      else ((light as SpotLight).map ? this.projectors : this.bulbs).push(light as SpotLight);
    } else if ((light as HemisphereLight).isHemisphereLight) this.skies.push(light as HemisphereLight);
    else if ((light as AmbientLight).isAmbientLight) this.glows.push(light as AmbientLight);
    else if ((light as RectAreaLight).isRectAreaLight) this.areas.push(light as RectAreaLight);
    else if ((light as LightProbe).isLightProbe) this.probes.push(light as LightProbe);
    else if ((light as SunLight).isSunLight) this.add(doubleOf(light as SunLight));
  }

  /**
   * How many of each kind there are. A shader is built for exactly so many. Those without a map of their own are in tables, however many
   * they are, unless `whole` says that a shader wants to know each of them by its number. Then they throw no shadow.
   */
  countsOf(whole: boolean) {
    const { suns, skies, casters, lanterns, projectors, bulbs, areas, probes, lamps } = this;
    const inTables = lamps !== null && !whole;
    const spots = casters.reduce((sum, caster) => sum + ("isSpotLight" in caster ? 1 : 0), 0);
    const both = casters.reduce((sum, caster) => sum + ((caster as SpotLight).map ? 1 : 0), 0);
    const known = spots + projectors.length;
    const points = inTables ? 0 : bulbs.reduce((sum, bulb) => sum + ("isPointLight" in bulb ? 1 : 0), 0);
    return {
      dirLights: suns.length,
      dirLightShadows: casters.length - spots,
      cascades: casters.some(({ shadow }) => (shadow as DirectionalLightShadow).cascades > 0),
      spotLights: inTables ? known : known + bulbs.length - points,
      spotLightShadows: spots,
      spotLightMaps: both + projectors.length,
      spotLightShadowsWithMaps: both,
      pointLights: points,
      hemiLights: skies.length,
      areaLights: areas.length,
      probes: probes.length > 0,
      lamps: inTables && bulbs.length > 0,
      lampShadows: inTables && lanterns.length > 0,
    };
  }
  /** The same in one number. */
  codeOf(whole: boolean): number {
    return whole ? (this.wholeCode ??= this.coded(true)) : this.code;
  }
  private code = 0;
  private wholeCode: number | null = null;
  /** All of them have been added. From now on it is known which shaders are needed. */
  count(): void {
    this.wholeCode = null;
    this.code = this.coded(false);
  }
  private coded(whole: boolean): number {
    const dark = this.isDark();
    if (dark && darkness >= 0) return darkness;
    const key = Object.values(this.countsOf(whole)).join();
    let code = codes.get(key);
    if (code === undefined) codes.set(key, (code = codes.size));
    if (dark) darkness = code;
    return code;
  }
  /** Another number whenever `finish` has worked out the values, of whichever lamps. */
  state = 0;

  /** Works out the numbers, as seen from a camera. The shadows must have been drawn by then. */
  finish(camera: Camera): void {
    const before = this.dark;
    this.dark = this.isDark();
    if (this.dark && before) return this.count();
    this.state = ++states;
    for (const group of [this.directional, this.spot, this.point, this.hemisphere, this.area]) group.empty();
    this.sunSizes.length = this.sunPlaces.length = 0;
    this.ambient.setRGB(0, 0, 0);
    for (const { color, intensity } of this.glows) {
      this.ambient.r += color.r * intensity;
      this.ambient.g += color.g * intensity;
      this.ambient.b += color.b * intensity;
    }
    const view = (this.view = camera.matrixWorldInverse);
    // Those with a shadow come first: a list of shadows goes with the first lights of its kind.
    for (const sun of this.suns) if (sun.castShadow) this.sun(sun, view);
    for (const sun of this.suns) if (!sun.castShadow) this.sun(sun, view);
    // And among them those with a picture, which are followed by those that have only a picture.
    for (const pictures of [true, false])
      for (const caster of this.casters as SpotLight[]) if (caster.isSpotLight && (caster.map !== null) === pictures) this.cone(caster, view);
    for (const projector of this.projectors) this.cone(projector, view);
    for (const sky of this.skies) {
      const l = this.hemisphere.next();
      l.skyColor.copy(sky.color).multiplyScalar(sky.intensity);
      l.groundColor.copy(sky.groundColor).multiplyScalar(sky.intensity);
      l.direction.setFromMatrixPosition(worldOf(sky)).transformDirection(view);
    }
    for (const area of this.areas) this.rectangle(area, view);
    if (this.areas.length) this.values.lobeTable!.value ??= brought.lobeTable!();
    for (const wave of this.waves) wave.set(0, 0, 0);
    for (const { sh, intensity } of this.probes) this.waves.forEach((wave, i) => wave.addScaledVector(sh.coefficients[i]!, intensity));
    this.whole = false;
    if (this.lamps) this.lamps.sort(this.bulbs, camera);
    else this.complete();
    this.count();
  }

  /** For a shader that wants to know every lamp by its number. */
  complete(): void {
    if (this.whole) return;
    this.whole = true;
    for (const bulb of this.bulbs) {
      if ("isSpotLight" in bulb) this.cone(bulb, this.view!);
      else this.bulb(bulb, this.view!);
    }
  }

  private sun(sun: DirectionalLight, view: Matrix4): void {
    const { color, intensity, target, shadow } = sun;
    this.directional.matrices[this.directional.count] = shadow.matrix;
    const l = this.directional.next();
    l.color.copy(color).multiplyScalar(intensity);
    towards(l.direction, sun, target, view);
    if (!sun.castShadow) return;
    this.directional.shadow(shadow);
    const { sizes, places } = cascadesOf(shadow);
    this.sunSizes.push(shadow.cascades > 0 ? sizes.x : 0, sizes.y, sizes.z, sizes.w);
    this.sunPlaces.push(...places);
  }
  private rectangle(light: RectAreaLight, view: Matrix4): void {
    const { color, intensity, width, height } = light;
    const l = this.area.next();
    l.color.copy(color).multiplyScalar(intensity);
    turned.multiplyMatrices(view, worldOf(light));
    l.position.setFromMatrixPosition(turned);
    // How large it is, only the light itself says.
    l.halfWidth.setFromMatrixColumn(turned, 0).setLength(width / 2);
    l.halfHeight.setFromMatrixColumn(turned, 1).setLength(height / 2);
  }
  private cone(light: SpotLight, view: Matrix4): void {
    const { color, intensity, target, shadow, angle, penumbra, map } = light;
    if (map) {
      this.spot.slides.push(map);
      shadow.updateMatrices(light);
    }
    this.spot.matrices[this.spot.count] = shadow.matrix;
    const l = this.spot.next();
    l.color.copy(color).multiplyScalar(intensity);
    l.position.setFromMatrixPosition(worldOf(light)).applyMatrix4(view);
    towards(l.direction, light, target, view);
    l.distance = light.distance;
    l.decay = light.decay;
    l.coneCos = Math.cos(angle);
    l.penumbraCos = Math.cos(angle * (1 - penumbra));
    if (light.castShadow) this.spot.shadow(shadow);
  }
  private bulb(light: PointLight, view: Matrix4): void {
    const l = this.point.next();
    l.color.copy(light.color).multiplyScalar(light.intensity);
    l.position.setFromMatrixPosition(worldOf(light)).applyMatrix4(view);
    l.distance = light.distance;
    l.decay = light.decay;
  }
}

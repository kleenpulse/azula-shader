import {
  BackSide,
  CubeRefractionMapping,
  DoubleSide,
  EquirectangularRefractionMapping,
  LinearSRGBColorSpace,
  NoToneMapping,
  SRGBColorSpace,
  type Side,
} from "../constants.ts";
import type { BufferGeometry } from "../geometry/geometry.ts";
import type { IUniform, Material, ShaderParts } from "../materials/material.ts";
import { cloneUniforms, type ShaderMaterial } from "../materials/shader.ts";
import type { Color } from "../math/color.ts";
import type { Euler } from "../math/euler.ts";
import type { Matrix3 } from "../math/matrix3.ts";
import { Matrix4 } from "../math/matrix4.ts";
import type { Vector2 } from "../math/vector2.ts";
import type { Fog, FogExp2 } from "../objects/fog.ts";
import type { InstancedMesh } from "../objects/instancedmesh.ts";
import type { Mesh } from "../objects/mesh.ts";
import type { Object3D } from "../objects/object3d.ts";
import type { Points } from "../objects/points.ts";
import { dfgTable } from "../shaders/dfg.ts";
import { ShaderLib } from "../shaders/lib.ts";
import { assemble } from "../shaders/program.ts";
import type { CubeTexture } from "../textures/kinds.ts";
import type { Texture } from "../textures/texture.ts";
import type { Around } from "./around.ts";
import { ATTENUATED, CLEARCOAT, COVERAGE, CUTOUT, DITHERED, FLAT, HASHED, isSingle, isWhole, MAPS, OPAQUE, PREMULTIPLIED, type Coat } from "./coats.ts";
import { LIBRARY, type AnyMaterial } from "./library.ts";
import { hasNormals, isMorphed } from "./morphs.ts";
import { crossedIn, cutsOf, planesIn, writePlanes } from "./planes.ts";
import type { Program, Programs } from "./programs.ts";
import { fillKind, fillRare, UVS, type Rare } from "./rare.ts";
import type { WebGLRenderer } from "./renderer.ts";
import { Surroundings } from "./surroundings.ts";
import type { MapUv, Variant } from "./variant.ts";

/** A material as it is on one kind of thing in one kind of scene: with the program that was built for it. */
export interface Surface {
  program: Program;
  values: Record<string, IUniform>;
  lit: boolean;
  /** It has to be told of every lamp by itself: see `Coat.whole`. */
  whole: boolean;
  environment: Texture | null;
  // What it was built for. See `find`.
  bits: number;
  channels: number;
  rare: Rare | null;
  air: number;
  lamps: number;
  cuts: number;
}

const TRANSFORMS = MAPS.map((name) => `${name}Transform`);
/** There are never so many copies of the surroundings. It means one picture that is mirrored as it is. */
const MIRRORED = 28;
/** Added to that: it is seen through the surface, or it has blurred copies all the same. */
const SEEN_THROUGH = 1;
const SHARP = 2;

// What the thing and the scene add to the bits of the material, which are in coats.ts.
const NORMALS = 1 << 8;
const TANGENTS = 1 << 9;
const COLOURS = 1 << 10;
const ALPHAS = 1 << 11;
const INSTANCES = 1 << 12;
const INSTANCE_COLOURS = 1 << 13;
const DOUBLE = 1 << 15;
const FLIPPED = 1 << 16;
const POINT_UVS = 1 << 22;
const LINEAR = 1 << 23;
/** Many things are drawn in one go, each with its own place, and perhaps each with its own numbers for the surface. */
export const CROWD = 1 << 24;
export const COATED = 1 << 25;
/** Its points hang on bones. */
export const SKINNED = 1 << 26;
/** Each of many things has a colour of its own. Copies have the same in an attribute, and nothing is both. */
export const TINTED = INSTANCE_COLOURS;
/** It takes on other shapes, which may have normals of their own. */
const MORPHED = 1 << 27;
const MORPHED_NORMALS = 1 << 28;
const TILED = 1 << 29;

const DARK = { dirLights: 0, dirLightShadows: 0, spotLights: 0, spotLightShadows: 0, pointLights: 0, hemiLights: 0, lamps: false, lampShadows: false };
const rotation = new Matrix4();

const set = (values: Record<string, IUniform>, name: string, value: unknown): void => {
  const uniform = values[name];
  if (uniform) uniform.value = value;
};

/** Finds the right program for every material on every thing, and fills in what it reads. */
export class Surfaces {
  /** The programs of materials that nobody has changed, by what they were built for: then not even their text has to be put together again. */
  private readonly common = new Map<string, Program>();

  constructor(
    private readonly renderer: WebGLRenderer,
    private readonly programs: Programs,
    private readonly surroundings: Surroundings,
    /** Called when the shader of a material turns out to draw only one thing at a time. */
    private readonly part: (coat: Coat) => void,
    /** Whether the card can draw many shapes with one order, and cut things off where the shader wants it. */
    private readonly shapes: boolean,
    private readonly clips: boolean,
  ) {}

  /**
   * Looks at everything that decides which shader is needed, every time anew. So a material may get a map, a scene a lamp or a
   * geometry colours at any time without a word to the renderer. `crowd` is 0, `CROWD`, or that and `COATED`, `SKINNED` or `TINTED`. Null when a shader that
   * somebody has written cannot draw many things at once, and with `only` also when nothing of the kind has been built yet.
   */
  find(around: Around, coat: Coat, object: Object3D, geometry: BufferGeometry, material: Material, side: Side, crowd = 0, only = false): Surface | null {
    const m = material as AnyMaterial;
    const { attributes } = geometry;
    const shaded = m.isMeshStandardMaterial === true || m.isMeshLambertMaterial === true || m.isMeshPhongMaterial === true;
    const lit = shaded || m.isMeshToonMaterial === true || m.isShadowMaterial === true || m.lights === true;
    // Whoever knows nothing of roughness mirrors its own surroundings as they are.
    const mirror = (m.combine !== undefined && m.envMap) || null;
    const environment = mirror ? this.cube(mirror) : !shaded ? null : m.envMap ? this.surroundings.get(m.envMap) : around.environment;

    let bits = coat.bits | crowd;
    if (attributes.normal) bits |= NORMALS;
    // Without normals the faces themselves say which way they look.
    else if (!m.normalMap && !m.wireframe && (shaded || m.isMeshToonMaterial || m.isMeshNormalMaterial || m.isMeshMatcapMaterial)) bits |= FLAT;
    if ((m.normalMap || m.anisotropy! > 0) && attributes.tangent) bits |= TANGENTS;
    if (m.vertexColors) bits |= attributes.color?.itemSize === 4 ? COLOURS | ALPHAS : COLOURS;
    if (isMorphed(object as Mesh)) bits |= hasNormals(geometry) ? MORPHED | MORPHED_NORMALS : MORPHED;
    if ((object as InstancedMesh).isInstancedMesh) bits |= (object as InstancedMesh).instanceColor ? INSTANCES | INSTANCE_COLOURS : INSTANCES;
    if (side === DoubleSide) bits |= DOUBLE;
    else if (side === BackSide) bits |= FLIPPED;
    if ((object as Points).isPoints && attributes.uv && (m.map || m.alphaMap)) bits |= POINT_UVS;
    if (around.space === LinearSRGBColorSpace) bits |= LINEAR;
    if (around.tiled) bits |= TILED;

    const fog = m.fog ? around.scene?.fog : null;
    let copies = !environment ? 0 : mirror ? MIRRORED : environment.mipmaps.length;
    if (mirror && environment) copies |= (isSeenThrough(mirror) ? SEEN_THROUGH : 0) | (environment.isPMREMTexture ? SHARP : 0);
    const air = (copies * 4 + (fog ? ((fog as Fog).isFog ? 1 : 2) : 0)) * 8 + (m.toneMapped ? around.tone : NoToneMapping);
    const { surfaces, channels, rare, whole } = coat;
    const lamps = lit ? around.lights.codeOf(whole) * 4 + (around.shadows === "none" ? 0 : around.shadows === "hard" ? 1 : 2) : 0;
    const cuts = cutsOf(around, m);

    for (let i = 0; i < surfaces.length; i++) {
      const s = surfaces[i]!;
      if (s.bits !== bits || s.channels !== channels || s.rare !== rare || s.air !== air || s.lamps !== lamps || s.cuts !== cuts) continue;
      s.environment = environment;
      return s;
    }
    // Nobody but plain materials can have a shader that was built for another one.
    if (only && !coat.plain) return null;
    const surface: Surface = { program: undefined!, values: undefined!, lit, whole, environment, bits, channels, rare, air, lamps, cuts };
    const program = this.program(around, coat, m, surface, fog, only);
    // Somebody has cut words into the shader that want to know of every lamp.
    if (coat.whole !== whole) return this.find(around, coat, object, geometry, material, side, crowd, only);
    if (!program) return null;
    surface.program = program;
    surface.values = coat.values!;
    surfaces.push(surface);
    return surface;
  }

  /** What is mirrored as it is. Only a picture that shows the world like a globe has to be put on a cube first. */
  private cube(picture: Texture): Texture | null {
    if (!(picture as CubeTexture).isCubeTexture) return this.surroundings.get(picture);
    return picture.isRenderTargetTexture || Surroundings.isRound(picture) ? picture : null;
  }

  private program(around: Around, coat: Coat, m: AnyMaterial, surface: Surface, fog: Fog | FogExp2 | null | undefined, only: boolean): Program | null {
    const library = LIBRARY[m.type];
    const { bits, channels, rare, air, lamps, cuts } = surface;
    const key = coat.plain ? `${m.type}|${bits}|${channels}|${rare?.number}|${air}|${lamps}|${cuts}` : "";
    const there = key ? this.common.get(key) : undefined;
    const alive = there !== undefined && there.users > 0;
    if (only && !alive) return null;
    coat.values ??= library ? cloneUniforms(ShaderLib[library].uniforms) : (m.uniforms ?? {});
    if (alive) {
      there.users++;
      return there;
    }
    const program = this.build(m, this.variant(around, m, surface, fog), coat);
    if (key && program) this.common.set(key, program);
    return program;
  }

  private variant(around: Around, m: AnyMaterial, { bits, channels, rare, air, lit, whole, cuts }: Surface, fog: Fog | FogExp2 | null | undefined): Variant {
    const has = (fact: number): boolean => (bits & fact) !== 0;
    const uv = (i: number): MapUv => (has(1 << i) ? UVS[(channels >> (2 * i)) & 3]! : false);
    const shadows = lit && around.shadows !== "none";
    const counts = lit ? around.lights.countsOf(whole) : DARK;
    const copies = air >> 5;
    return {
      name: m.name || m.type,
      raw: m.isRawShaderMaterial === true,
      glslVersion: m.glslVersion ?? null,
      defines: undefined,
      map: uv(0),
      alphaMap: uv(1),
      aoMap: uv(2),
      emissiveMap: uv(3),
      normalMap: uv(4),
      roughnessMap: uv(5),
      metalnessMap: uv(6),
      envMap: copies < MIRRORED ? copies : 0,
      mirror: copies >= MIRRORED && (copies & SEEN_THROUGH ? "refraction" : "reflection"),
      sharp: copies >= MIRRORED && (copies & SHARP) > 0,
      ...rare?.extras,
      planes: planesIn(cuts),
      crossed: crossedIn(cuts),
      hashed: has(HASHED),
      dithering: has(DITHERED),
      logDepth: around.logDepth,
      clearcoat: has(CLEARCOAT),
      normals: has(NORMALS),
      tangents: has(TANGENTS),
      vertexColors: has(COLOURS),
      vertexAlphas: has(ALPHAS),
      instancing: has(INSTANCES),
      instancingColor: has(INSTANCES) && has(INSTANCE_COLOURS),
      tinted: !has(INSTANCES) && has(TINTED),
      crowd: has(CROWD),
      coated: has(COATED),
      shapes: has(CROWD) && this.shapes,
      tiles: has(TILED),
      clips: has(TILED) && this.clips,
      skinning: has(SKINNED),
      morphing: has(MORPHED),
      morphNormals: has(MORPHED_NORMALS),
      flatShading: has(FLAT),
      doubleSided: has(DOUBLE),
      flipSided: has(FLIPPED),
      fog: fog ? ((fog as Fog).isFog ? "linear" : "exp2") : false,
      alphaTest: has(CUTOUT),
      alphaToCoverage: has(COVERAGE),
      opaque: has(OPAQUE),
      premultipliedAlpha: has(PREMULTIPLIED),
      sizeAttenuation: has(ATTENUATED),
      pointsUvs: has(POINT_UVS),
      shadows,
      hardShadows: shadows && around.shadows === "hard",
      ...counts,
      lampShadows: shadows && counts.lampShadows,
      toneMapping: m.toneMapped ? around.tone : NoToneMapping,
      outputColorSpace: around.space,
    };
  }

  private build(m: AnyMaterial, variant: Variant, coat: Coat): Program | null {
    const library = LIBRARY[m.type];
    const { vertexShader, fragmentShader } = library ? ShaderLib[library] : (m as unknown as ShaderMaterial);
    const parts: ShaderParts = { uniforms: coat.values!, vertexShader, fragmentShader, defines: m.defines ?? {}, name: variant.name };
    m.onBeforeCompile(parts, this.renderer);
    coat.values = parts.uniforms;
    if (!coat.whole && isWhole(parts)) {
      coat.whole = true;
      return null;
    }
    if (variant.crowd && !coat.plain && isSingle(parts)) {
      this.part(coat);
      return null;
    }
    variant.defines = parts.defines;
    const { vertex, fragment } = assemble(variant, parts.vertexShader, parts.fragmentShader);
    return this.programs.get(variant.name, vertex, fragment, variant.crowd && !coat.plain);
  }

  /** Writes the settings of a material into the values that its shader reads. `height` and `ratio` are those of the canvas. */
  fill({ values, environment, rare, cuts }: Surface, around: Around, material: Material, side: Side, height: number, ratio: number): void {
    const { scene, space } = around;
    const m = material as AnyMaterial;
    if (cuts) (values.clippingPlanes ??= { value: null }).value = writePlanes(around, m, around.tiled ? null : around.camera);
    if (m.fog && scene?.fog) {
      const fog = scene.fog as Fog & FogExp2;
      const colour = (values.fogColor?.value as Color | undefined)?.copy(fog.color);
      // Fog is laid over colours that have already been written as the screen wants them.
      if (space === SRGBColorSpace) colour?.convertLinearToSRGB();
      set(values, "fogNear", fog.near);
      set(values, "fogFar", fog.far);
      set(values, "fogDensity", fog.density);
    }
    if (m.isShaderMaterial) return;
    set(values, "opacity", m.opacity);
    set(values, "alphaTest", m.alphaTest);
    set(values, "rotation", m.rotation);
    if (m.color) ((values.diffuse ?? values.color)!.value as Color).copy(m.color);
    if (rare) fillRare(values, m, rare, side);
    if (rare?.extras.transmission) set(values, "transmissionSamplerMap", around.behind);
    fillKind(values, m);
    for (let i = 0; i < MAPS.length; i++) {
      const map = m[MAPS[i]!];
      if (!map) continue;
      if (map.matrixAutoUpdate) map.updateMatrix();
      set(values, MAPS[i]!, map);
      set(values, m.isPointsMaterial && i === 0 ? "uvTransform" : TRANSFORMS[i]!, map.matrix);
    }
    if (m.isPointsMaterial) {
      set(values, "size", m.size! * ratio);
      set(values, "scale", height * 0.5);
    }
    if (m.emissive) (values.emissive!.value as Color).copy(m.emissive).multiplyScalar(m.emissiveIntensity!);
    set(values, "aoMapIntensity", m.aoMapIntensity);
    if (m.normalMap) {
      const scale = (values.normalScale!.value as Vector2).copy(m.normalScale!);
      // Seen from behind, bumps are hollows.
      if (side === BackSide) scale.negate();
    }
    if (environment) {
      const own = m.envMap ? m : null;
      set(values, "envMap", environment);
      set(values, "envMapIntensity", own ? own.envMapIntensity : scene!.environmentIntensity);
      const turned = values.envMapRotation!.value as Matrix3;
      turn(own ? own.envMapRotation! : scene!.environmentRotation, turned);
      set(values, "reflectivity", m.reflectivity);
      set(values, "refractionRatio", m.refractionRatio);
      // Six pictures are taken from inside, but a cube on the card is seen from outside.
      if ((environment as CubeTexture).isCubeTexture && !environment.isRenderTargetTexture) for (const i of [0, 3, 6]) turned.elements[i]! *= -1;
    }
    if (!m.isMeshStandardMaterial) return;
    set(values, "roughness", m.roughness);
    set(values, "metalness", m.metalness);
    set(values, "dfgLUT", dfgTable());
    if (!m.isMeshPhysicalMaterial) return;
    set(values, "ior", m.ior);
    set(values, "specularIntensity", m.specularIntensity);
    (values.specularColor!.value as Color).copy(m.specularColor!);
    set(values, "clearcoat", m.clearcoat);
    set(values, "clearcoatRoughness", m.clearcoatRoughness);
  }

  /** What was built for a material is not needed any more. */
  readonly release = ({ surfaces }: Coat): void => {
    for (const { program } of surfaces) this.programs.release(program);
  };
}

const isSeenThrough = ({ mapping }: Texture): boolean => mapping === CubeRefractionMapping || mapping === EquirectangularRefractionMapping;

/** The surroundings are turned by looking at them the other way round. */
const turn = (by: Euler, into: Matrix3): void => {
  into.setFromMatrix4(rotation.makeRotationFromEuler(by)).transpose();
};

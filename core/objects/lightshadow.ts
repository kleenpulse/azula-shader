import { Frustum } from "../math/frustum.ts";
import { Matrix4 } from "../math/matrix4.ts";
import { Vector2 } from "../math/vector2.ts";
import { Vector3 } from "../math/vector3.ts";
import { Vector4 } from "../math/vector4.ts";
import type { WebGLRenderTarget } from "../textures/rendertarget.ts";
import { OrthographicCamera, type Camera } from "./camera.ts";
import { writeShadow } from "./json.ts";
import type { DirectionalLight, Light, SpotLight } from "./lights.ts";
import { worldOf } from "./place.ts";

const aim = new Vector3();
const m = new Matrix4();

/** What a light sees of the scene. Whatever it does not see lies in its shadow. */
export abstract class LightShadow<TCamera extends Camera = Camera> {
  /** Goes where the light goes. How much it sees is up to you: the less, the finer the shadow. */
  camera: TCamera;
  /** How dark the shadow is, from 0 to 1. */
  intensity = 1;
  /** Added to the distance from the light before it is compared. A very small number below 0 takes stripes off lit surfaces. */
  bias = 0;
  /** Works against the same stripes: the shadow is looked up a little above the surface. */
  normalBias = 0;
  /** The size of the light: 1 is a hard sun, 6 a window. */
  radius = 1;
  mapSize = new Vector2(512, 512);
  /** What the light has seen, as distances in its `depthTexture`. The renderer makes it. */
  map: WebGLRenderTarget | null = null;
  /** Changes a place in the world into one on the map, from 0 to 1 in every direction. */
  matrix = new Matrix4();
  /** Whether the map is drawn again for every picture. If not, it is drawn when `needsUpdate` is set. */
  autoUpdate = true;
  needsUpdate = false;
  private readonly frustum = new Frustum();
  /** These three are for add-ons of three.js that build a shadow of their own on this one. The renderer does not read them. */
  _frameExtents = new Vector2(1, 1);
  _viewportCount = 1;
  _viewports = [new Vector4(0, 0, 1, 1)];

  constructor(camera: TCamera) {
    this.camera = camera;
  }

  /** The space that the light sees, in the world. */
  getFrustum(): Frustum {
    return this.frustum;
  }

  /** Puts the camera where the light is. The renderer does so before it draws the map. */
  updateMatrices(light: Light): void {
    const { camera } = this;
    camera.position.setFromMatrixPosition(worldOf(light));
    camera.lookAt(aim.setFromMatrixPosition(worldOf((light as DirectionalLight | SpotLight).target)));
    camera.updateMatrixWorld();
    m.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    this.frustum.setFromProjectionMatrix(m);
    this.matrix.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(m);
  }

  dispose(): void {
    this.map?.dispose();
  }

  clone(): this {
    return new (this.constructor as new () => this)().copy(this);
  }
  /** Takes over the settings, not the map. */
  copy(source: LightShadow): this {
    this.camera = source.camera.clone() as TCamera;
    this.intensity = source.intensity;
    this.bias = source.bias;
    this.normalBias = source.normalBias;
    this.radius = source.radius;
    this.mapSize.copy(source.mapSize);
    this.autoUpdate = source.autoUpdate;
    this.needsUpdate = source.needsUpdate;
    return this;
  }
  /** As plain data, for a file. */
  toJSON(): Record<string, unknown> {
    return writeShadow(this);
  }
}

/** Sees a box, as large as `left`, `right`, `top`, `bottom`, `near` and `far` of its camera say, or follows whoever looks: see `cascades`. */
export class DirectionalLightShadow extends LightShadow<OrthographicCamera> {
  readonly isDirectionalLightShadow = true;
  /**
   * With 1 to 4 nobody has to say how large a box it sees and where. There are so many maps of `mapSize` then, and they go where the camera goes that
   * looks at the scene: a fine one for what is near, and coarser ones for what is farther away. So a shadow is sharp at one's feet and still
   * there at the horizon. With 0 there is only the box, as in three.js.
   */
  cascades = 0;
  /** How far from the camera those maps reach. The nearer that is, the finer they are. `camera.far` says how far towards the sun something still counts. */
  distance = 100;

  constructor() {
    super(new OrthographicCamera(-5, 5, 5, -5, 0.5, 500));
  }

  override copy(source: DirectionalLightShadow): this {
    super.copy(source);
    this.cascades = source.cascades;
    this.distance = source.distance;
    return this;
  }
}
